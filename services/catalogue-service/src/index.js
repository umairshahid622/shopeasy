const express = require('express');
const cors = require('cors');
const os = require('os');
const { Pool } = require('pg');

const app = express();
const PORT = Number(process.env.PORT || 3001);
const INSTANCE_NAME = process.env.INSTANCE_NAME || os.hostname();
const APP_VERSION = process.env.APP_VERSION || 'v1';
const SIMULATE_BUG = String(process.env.SIMULATE_BUG || 'false').toLowerCase() === 'true';

const pool = new Pool({
  host: process.env.DB_HOST || 'postgres',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'shopeasy',
  user: process.env.DB_USER || 'shopeasy',
  password: process.env.DB_PASSWORD || 'shopeasy_secret_pass',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

let requestCount = 0;

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  requestCount += 1;
  res.setHeader('X-Served-By', INSTANCE_NAME);
  res.setHeader('X-App-Version', APP_VERSION);
  next();
});

// Health endpoint used by Docker HEALTHCHECK and monitoring
app.get('/health', async (req, res) => {
  if (SIMULATE_BUG) {
    return res.status(503).json({
      status: 'unhealthy',
      service: 'catalogue-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      error: 'Simulated bad release regression (v2-broken)'
    });
  }

  try {
    await pool.query('SELECT 1');
    return res.json({
      status: 'healthy',
      service: 'catalogue-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      requestsServed: requestCount
    });
  } catch (err) {
    return res.status(503).json({
      status: 'unhealthy',
      service: 'catalogue-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      error: err.message
    });
  }
});

// List products with optional category and search filtering
app.get('/api/products', async (req, res) => {
  if (SIMULATE_BUG) {
    return res.status(500).json({
      error: 'Internal Server Error: Faulty catalogue release (v2-broken) failed to query products',
      servedBy: INSTANCE_NAME,
      version: APP_VERSION
    });
  }

  try {
    const { category, q } = req.query;
    const conditions = [];
    const params = [];

    if (category && category !== 'All') {
      params.push(category);
      conditions.push(`LOWER(category) = LOWER($${params.length})`);
    }

    if (q && String(q).trim() !== '') {
      params.push(`%${String(q).trim()}%`);
      conditions.push(`(name ILIKE $${params.length} OR description ILIKE $${params.length} OR sku ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT id, sku, name, category, description, price::float AS price, stock, badge, created_at
      FROM products
      ${whereClause}
      ORDER BY id ASC
    `;

    const result = await pool.query(sql, params);

    // v2 feature enhancement: applies a 10% Flash Sale discount metadata
    const isV2Feature = APP_VERSION === 'v2';
    const products = result.rows.map((product) => {
      if (!isV2Feature) return product;
      return {
        ...product,
        originalPrice: product.price,
        price: Number((product.price * 0.9).toFixed(2)),
        promoTag: 'v2 Flash Sale (-10%)'
      };
    });

    const categoriesResult = await pool.query(
      'SELECT DISTINCT category FROM products ORDER BY category ASC'
    );

    return res.json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      count: products.length,
      categories: categoriesResult.rows.map((r) => r.category),
      products
    });
  } catch (err) {
    console.error(`[${INSTANCE_NAME}] Error fetching products:`, err);
    return res.status(500).json({
      error: 'Failed to load products',
      servedBy: INSTANCE_NAME,
      version: APP_VERSION
    });
  }
});

// Get single product by ID
app.get('/api/products/:id', async (req, res) => {
  if (SIMULATE_BUG) {
    return res.status(500).json({
      error: 'Internal Server Error: Faulty catalogue release (v2-broken)',
      servedBy: INSTANCE_NAME,
      version: APP_VERSION
    });
  }

  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  try {
    const result = await pool.query(
      `SELECT id, sku, name, category, description, price::float AS price, stock, badge, created_at
       FROM products WHERE id = $1`,
      [productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    return res.json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      product: result.rows[0]
    });
  } catch (err) {
    console.error(`[${INSTANCE_NAME}] Error fetching product ${productId}:`, err);
    return res.status(500).json({ error: 'Failed to load product' });
  }
});

// Create a new product (useful for demonstrating persistence across container restarts)
app.post('/api/products', async (req, res) => {
  if (SIMULATE_BUG) {
    return res.status(500).json({ error: 'Faulty release v2-broken' });
  }

  const { sku, name, category, description, price, stock, badge } = req.body || {};
  if (!sku || !name || !category || !description || price === undefined || stock === undefined) {
    return res.status(400).json({
      error: 'sku, name, category, description, price, and stock are required'
    });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (sku, name, category, description, price, stock, badge)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, sku, name, category, description, price::float AS price, stock, badge, created_at`,
      [sku, name, category, description, Number(price), Number(stock), badge || null]
    );

    return res.status(201).json({
      servedBy: INSTANCE_NAME,
      version: APP_VERSION,
      product: result.rows[0]
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A product with this SKU already exists' });
    }
    console.error(`[${INSTANCE_NAME}] Error creating product:`, err);
    return res.status(500).json({ error: 'Failed to create product' });
  }
});

// Controlled crash trigger for fault-tolerance & Docker auto-recovery demos
app.post('/api/products/simulate-crash', (req, res) => {
  console.warn(`[${INSTANCE_NAME}] Crash simulation triggered — terminating process with exit code 1`);
  res.json({
    message: `Replica ${INSTANCE_NAME} is crashing now. Nginx will route traffic to healthy replicas while Docker restarts it.`,
    crashedInstance: INSTANCE_NAME,
    version: APP_VERSION
  });

  setTimeout(() => {
    process.exit(1);
  }, 100);
});

const server = app.listen(PORT, () => {
  console.log(
    `[catalogue-service] instance=${INSTANCE_NAME} version=${APP_VERSION} simulateBug=${SIMULATE_BUG} listening on port ${PORT}`
  );
});

process.on('SIGTERM', () => {
  console.log(`[${INSTANCE_NAME}] Received SIGTERM, shutting down gracefully...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
});
