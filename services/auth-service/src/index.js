const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const os = require('os');
const { Pool } = require('pg');

const app = express();
const PORT = Number(process.env.PORT || 3002);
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

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      fullName: user.full_name
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

async function seedDemoUser() {
  const demoEmail = 'demo@shopeasy.local';
  const demoPassword = 'Password123!';

  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [demoEmail]);
    if (existing.rows.length === 0) {
      const passwordHash = await bcrypt.hash(demoPassword, 10);
      await pool.query(
        'INSERT INTO users (full_name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING',
        ['Demo Shopper', demoEmail, passwordHash]
      );
      console.log(`[auth-service] Seeded demo account: ${demoEmail} / ${demoPassword}`);
    }
  } catch (err) {
    console.warn('[auth-service] Demo user seeding deferred:', err.message);
  }
}

app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      status: 'healthy',
      service: 'auth-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime())
    });
  } catch (err) {
    return res.status(503).json({
      status: 'unhealthy',
      service: 'auth-service',
      instance: INSTANCE_NAME,
      version: APP_VERSION,
      error: err.message
    });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const { fullName, email, password } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!fullName || !normalizedEmail || !password) {
    return res.status(400).json({ error: 'fullName, email, and password are required' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const passwordHash = await bcrypt.hash(String(password), 10);
    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, full_name, email, created_at`,
      [String(fullName).trim(), normalizedEmail, passwordHash]
    );

    const user = result.rows[0];
    const token = signToken(user);

    return res.status(201).json({
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        createdAt: user.created_at
      }
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    console.error('[auth-service] Register error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!normalizedEmail || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  try {
    const result = await pool.query(
      'SELECT id, full_name, email, password_hash, created_at FROM users WHERE email = $1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];
    const valid = await bcrypt.compare(String(password), user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);

    return res.json({
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        createdAt: user.created_at
      }
    });
  } catch (err) {
    console.error('[auth-service] Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization Bearer token' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const result = await pool.query(
      'SELECT id, full_name, email, created_at FROM users WHERE id = $1',
      [payload.sub]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'User no longer exists' });
    }

    const user = result.rows[0];
    return res.json({
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        createdAt: user.created_at
      }
    });
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
});

const server = app.listen(PORT, async () => {
  console.log(`[auth-service] instance=${INSTANCE_NAME} version=${APP_VERSION} listening on port ${PORT}`);
  await seedDemoUser();
});

process.on('SIGTERM', () => {
  console.log('[auth-service] Received SIGTERM, shutting down gracefully...');
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
});
