const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const os = require('os');
const { Pool } = require('pg');

const app = express();
const PORT = Number(process.env.PORT || 3003);
const INSTANCE_NAME = process.env.INSTANCE_NAME || os.hostname();
const APP_VERSION = process.env.APP_VERSION || 'v1';
const JWT_SECRET = process.env.JWT_SECRET || 'shopeasy-super-secret-jwt-key-change-in-prod';

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'shopeasy',
  user: process.env.DB_USER || 'shopeasy',
  password: process.env.DB_PASSWORD || 'shopeasy_secret_pass',
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('X-Served-By', INSTANCE_NAME);
  res.setHeader('X-App-Version', APP_VERSION);
  next();
});

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in first.' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      status: 'healthy',
      service: 'order-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime())
    });
  } catch (err) {
    return res.status(503).json({
      status: 'unhealthy',
      service: 'order-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      error: err.message
    });
  }
});

// Public cluster stats for dashboard
app.get('/api/orders/stats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)::int AS total_orders,
        COALESCE(SUM(total_amount), 0)::float AS total_revenue
      FROM orders
    `);
    return res.json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      totalOrders: result.rows[0].total_orders,
      totalRevenue: Number(result.rows[0].total_revenue.toFixed(2))
    });
  } catch (err) {
    console.error('[order-service] Stats error:', err);
    return res.status(500).json({ error: 'Failed to load order stats' });
  }
});

// Place a new order inside an atomic PostgreSQL transaction
app.post('/api/orders', requireAuth, async (req, res) => {
  const { items, shippingAddress } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Order must contain at least one item' });
  }
  if (!shippingAddress || String(shippingAddress).trim().length < 5) {
    return res.status(400).json({ error: 'A valid shipping address is required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let totalAmount = 0;
    const validatedItems = [];

    for (const item of items) {
      const productId = Number(item.productId);
      const quantity = Number(item.quantity);

      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity <= 0) {
        throw Object.assign(new Error('Each item requires a valid productId and positive quantity'), {
          statusCode: 400
        });
      }

      // Row-level lock prevents overselling under concurrent order traffic
      const productRes = await client.query(
        'SELECT id, name, price::float AS price, stock FROM products WHERE id = $1 FOR UPDATE',
        [productId]
      );

      if (productRes.rows.length === 0) {
        throw Object.assign(new Error(`Product #${productId} not found`), { statusCode: 404 });
      }

      const product = productRes.rows[0];
      if (product.stock < quantity) {
        throw Object.assign(
          new Error(`Insufficient stock for ${product.name} (available: ${product.stock})`),
          { statusCode: 409 }
        );
      }

      await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [quantity, productId]);

      totalAmount += product.price * quantity;
      validatedItems.push({
        productId: product.id,
        productName: product.name,
        quantity,
        unitPrice: product.price
      });
    }

    totalAmount = Number(totalAmount.toFixed(2));

    const orderRes = await client.query(
      `INSERT INTO orders (user_id, status, total_amount, shipping_address)
       VALUES ($1, 'CONFIRMED', $2, $3)
       RETURNING id, user_id, status, total_amount::float AS total_amount, shipping_address, created_at`,
      [req.user.sub, totalAmount, String(shippingAddress).trim()]
    );

    const order = orderRes.rows[0];

    for (const item of validatedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [order.id, item.productId, item.productName, item.quantity, item.unitPrice]
      );
    }

    await client.query('COMMIT');

    return res.status(201).json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      order: {
        id: order.id,
        status: order.status,
        totalAmount: order.total_amount,
        shippingAddress: order.shipping_address,
        createdAt: order.created_at,
        items: validatedItems
      }
    });
  } catch (err) {
    await client.query('ROLLBACK');
    const status = err.statusCode || 500;
    if (status === 500) {
      console.error('[order-service] Create order error:', err);
    }
    return res.status(status).json({ error: err.message || 'Failed to place order' });
  } finally {
    client.release();
  }
});

// Get authenticated user's order history
app.get('/api/orders', requireAuth, async (req, res) => {
  try {
    const ordersRes = await pool.query(
      `SELECT id, status, total_amount::float AS total_amount, shipping_address, created_at
       FROM orders
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user.sub]
    );

    const orders = [];
    for (const order of ordersRes.rows) {
      const itemsRes = await pool.query(
        `SELECT product_id, product_name, quantity, unit_price::float AS unit_price
         FROM order_items
         WHERE order_id = $1
         ORDER BY id ASC`,
        [order.id]
      );
      orders.push({
        id: order.id,
        status: order.status,
        totalAmount: order.total_amount,
        shippingAddress: order.shipping_address,
        createdAt: order.created_at,
        items: itemsRes.rows.map((r) => ({
          productId: r.product_id,
          productName: r.product_name,
          quantity: r.quantity,
          unitPrice: r.unit_price
        }))
      });
    }

    return res.json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      orders
    });
  } catch (err) {
    console.error('[order-service] List orders error:', err);
    return res.status(500).json({ error: 'Failed to load orders' });
  }
});

const server = app.listen(PORT, () => {
  console.log(`[order-service] instance=${INSTANCE_NAME} version=${APP_VERSION} listening on port ${PORT}`);
});

process.on('SIGTERM', () => {
  console.log('[order-service] Received SIGTERM, shutting down gracefully...');
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
});
