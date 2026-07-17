require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool, initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// --- Health checks (used by Kubernetes probes) ---
app.get('/health/live', (req, res) => {
  res.status(200).json({ status: 'alive' });
});

app.get('/health/ready', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready', db: 'connected' });
  } catch (err) {
    res.status(503).json({ status: 'not ready', db: 'disconnected', error: err.message });
  }
});

// --- API routes ---

// List items, with optional search + category filter
// e.g. /api/items?search=cable&category=Electronics
app.get('/api/items', async (req, res) => {
  const { search, category } = req.query;
  const conditions = [];
  const values = [];

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(name ILIKE $${values.length} OR description ILIKE $${values.length})`);
  }
  if (category) {
    values.push(category);
    conditions.push(`category = $${values.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const result = await pool.query(
      `SELECT *,
        CASE
          WHEN quantity = 0 THEN 'out'
          WHEN quantity <= low_stock_threshold THEN 'low'
          ELSE 'ok'
        END AS status
       FROM items ${whereClause} ORDER BY id DESC`,
      values
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch items' });
  }
});

// Summary stats for a dashboard header
app.get('/api/items/stats', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*)::int AS total_items,
        COALESCE(SUM(quantity), 0)::int AS total_units,
        COUNT(*) FILTER (WHERE quantity = 0)::int AS out_of_stock,
        COUNT(*) FILTER (WHERE quantity > 0 AND quantity <= low_stock_threshold)::int AS low_stock
      FROM items
    `);
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Distinct categories, for filter dropdowns
app.get('/api/categories', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT category FROM items WHERE category IS NOT NULL ORDER BY category`
    );
    res.json(result.rows.map((r) => r.category));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

app.post('/api/items', async (req, res) => {
  const { name, description, category, location, quantity, low_stock_threshold } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const result = await pool.query(
      `INSERT INTO items (name, description, category, location, quantity, low_stock_threshold)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [
        name,
        description || null,
        category || 'Uncategorized',
        location || null,
        Number.isFinite(quantity) ? quantity : 0,
        Number.isFinite(low_stock_threshold) ? low_stock_threshold : 5
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create item' });
  }
});

// Adjust quantity up/down (e.g. { delta: -1 } for "used one", { delta: 10 } for "restocked")
app.patch('/api/items/:id/quantity', async (req, res) => {
  const { delta } = req.body;
  if (!Number.isFinite(delta)) return res.status(400).json({ error: 'delta must be a number' });
  try {
    const result = await pool.query(
      `UPDATE items
       SET quantity = GREATEST(quantity + $1, 0), updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [delta, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Item not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update quantity' });
  }
});

app.delete('/api/items/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM items WHERE id = $1', [req.params.id]);
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

app.get('/api/info', (req, res) => {
  res.json({
    hostname: require('os').hostname(),
    message: 'Backend pod serving this request'
  });
});

// --- Startup ---
async function start() {
  try {
    await initDb();
    app.listen(PORT, () => {
      console.log(`Backend server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
