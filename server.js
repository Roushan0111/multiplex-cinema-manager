require('dotenv').config();
const express = require('express');
const mysql   = require('mysql2/promise');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const pool = mysql.createPool({
  host            : process.env.DB_HOST || 'localhost',
  user            : process.env.DB_USER || 'root',
  password        : process.env.DB_PASS || '',
  database        : process.env.DB_NAME || 'multiplex_db',
  port            : process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  waitForConnections: true,
  connectionLimit : 10,
  dateStrings     : true,   // return DATE/DATETIME as strings, not JS Date objects
  ssl             : process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

// ─── Health ────────────────────────────────────────────────────────────────
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ─── Dashboard ─────────────────────────────────────────────────────────────
app.get('/api/dashboard', async (_req, res) => {
  try {
    const [[kpi]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM shows WHERE show_date = CURDATE())                                                          AS shows_today,
        (SELECT COUNT(*) FROM booking_seats bs JOIN shows s ON s.show_id = bs.show_id WHERE s.show_date = CURDATE())      AS tickets_today,
        (SELECT IFNULL(SUM(bs.price),0) FROM booking_seats bs JOIN shows s ON s.show_id = bs.show_id WHERE s.show_date = CURDATE()) AS revenue_today,
        (SELECT IFNULL(ROUND(AVG(occupancy_pct),1),0) FROM v_show_summary WHERE show_date = CURDATE())                   AS avg_occupancy
    `);

    const [revenue7] = await pool.query(`
      SELECT DATE_FORMAT(s.show_date,'%Y-%m-%d') AS date, IFNULL(SUM(bs.price),0) AS revenue
      FROM shows s
      LEFT JOIN booking_seats bs ON bs.show_id = s.show_id
      WHERE s.show_date BETWEEN DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND CURDATE()
      GROUP BY s.show_date ORDER BY s.show_date
    `);

    const [screenOcc] = await pool.query(`
      SELECT screen_name, IFNULL(ROUND(AVG(occupancy_pct),1),0) AS avg_occ
      FROM v_show_summary
      WHERE show_date = CURDATE()
      GROUP BY screen_name
    `);

    const [todayShows] = await pool.query(`
      SELECT * FROM v_show_summary WHERE show_date = CURDATE() ORDER BY start_time
    `);

    res.json({ kpi, revenue7, screenOcc, todayShows });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Shows ─────────────────────────────────────────────────────────────────
app.get('/api/shows', async (req, res) => {
  try {
    const date     = req.query.date || new Date().toISOString().slice(0, 10);
    const screenId = req.query.screen_id;
    let sql    = 'SELECT * FROM v_show_summary WHERE show_date = ?';
    const params = [date];
    if (screenId) {
      sql += ' AND screen_name = (SELECT screen_name FROM screens WHERE screen_id = ?)';
      params.push(screenId);
    }
    sql += ' ORDER BY start_time';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/shows/:id/seats', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM v_seat_status WHERE show_id = ? ORDER BY row_label, seat_number',
      [req.params.id]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/shows/:id', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM v_show_summary WHERE show_id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Show not found' });
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/shows', async (req, res) => {
  const { movie_id, screen_id, show_date, start_time, end_time, base_price } = req.body;
  try {
    const [r] = await pool.query(
      'INSERT INTO shows (movie_id,screen_id,show_date,start_time,end_time,base_price) VALUES (?,?,?,?,?,?)',
      [movie_id, screen_id, show_date, start_time, end_time, base_price]
    );
    res.json({ success: true, show_id: r.insertId });
  } catch (e) {
    const code = e.sqlState === '45000' ? 409 : 500;
    res.status(code).json({ success: false, message: e.message });
  }
});

app.put('/api/shows/:id', async (req, res) => {
  const { movie_id, screen_id, show_date, start_time, end_time, base_price, status } = req.body;
  try {
    await pool.query(
      'UPDATE shows SET movie_id=?,screen_id=?,show_date=?,start_time=?,end_time=?,base_price=?,status=? WHERE show_id=?',
      [movie_id, screen_id, show_date, start_time, end_time, base_price, status, req.params.id]
    );
    res.json({ success: true });
  } catch (e) {
    const code = e.sqlState === '45000' ? 409 : 500;
    res.status(code).json({ success: false, message: e.message });
  }
});

app.delete('/api/shows/:id', async (req, res) => {
  try {
    await pool.query("UPDATE shows SET status='Cancelled' WHERE show_id=?", [req.params.id]);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Bookings ──────────────────────────────────────────────────────────────
app.get('/api/bookings', async (req, res) => {
  try {
    const q = req.query.q ? `%${req.query.q}%` : '%';
    const [rows] = await pool.query(`
      SELECT b.booking_id, c.name, c.phone, c.email,
             m.title, sc.screen_name,
             DATE_FORMAT(sh.show_date,'%Y-%m-%d') AS show_date,
             TIME_FORMAT(sh.start_time,'%H:%i')   AS start_time,
             b.booking_time, b.total_amount, b.status,
             COUNT(bs.seat_id) AS seats
      FROM bookings b
      JOIN customers c   ON c.customer_id = b.customer_id
      JOIN shows sh       ON sh.show_id    = b.show_id
      JOIN movies m       ON m.movie_id    = sh.movie_id
      JOIN screens sc     ON sc.screen_id  = sh.screen_id
      LEFT JOIN booking_seats bs ON bs.booking_id = b.booking_id
      WHERE c.name LIKE ? OR c.phone LIKE ? OR CAST(b.booking_id AS CHAR) LIKE ?
      GROUP BY b.booking_id
      ORDER BY b.booking_time DESC
    `, [q, q, q]);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/bookings', async (req, res) => {
  const { customerId, showId, seatIds } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('CALL sp_create_booking(?,?,@bid)', [customerId, showId]);
    const [[{ bid }]] = await conn.query('SELECT @bid AS bid');
    for (const seat of seatIds) await conn.query('CALL sp_add_seat(?,?)', [bid, seat]);
    await conn.commit();
    res.json({ success: true, bookingId: bid });
  } catch (e) {
    await conn.rollback();
    res.status(409).json({ success: false, message: e.message || 'Seat already booked or invalid request' });
  } finally { conn.release(); }
});

app.delete('/api/bookings/:id', async (req, res) => {
  try {
    await pool.query('CALL sp_cancel_booking(?)', [req.params.id]);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Movies ────────────────────────────────────────────────────────────────
app.get('/api/movies', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM movies ORDER BY title');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Screens ───────────────────────────────────────────────────────────────
app.get('/api/screens', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM screens ORDER BY screen_id');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Customers ─────────────────────────────────────────────────────────────
app.get('/api/customers', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM customers ORDER BY name');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/customers', async (req, res) => {
  const { name, email, phone } = req.body;
  try {
    const [exist] = await pool.query('SELECT * FROM customers WHERE phone = ?', [phone]);
    if (exist.length) return res.json({ success: true, customer: exist[0] });
    const [r] = await pool.query(
      'INSERT INTO customers (name,email,phone) VALUES (?,?,?)',
      [name, email || null, phone]
    );
    const [cust] = await pool.query('SELECT * FROM customers WHERE customer_id = ?', [r.insertId]);
    res.json({ success: true, customer: cust[0] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Start ─────────────────────────────────────────────────────────────────
app.listen(PORT, () =>
  console.log(`\n🎬  Multiplex Cinema Manager\n    → http://localhost:${PORT}\n`)
);
