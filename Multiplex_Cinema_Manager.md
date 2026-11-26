# 🎬 Multiplex Cinema Ticket & Screen Manager

A Database Management System (DBMS) project built on **MySQL** to manage 100+ movie shows, screen timings, seat layouts and ticket bookings. The dashboard shows live seat availability, blocks already-booked seats, and updates show schedules.

---

## 📑 Table of Contents
1. [Project Overview](#1-project-overview)
2. [Features](#2-features)
3. [Tech Stack](#3-tech-stack)
4. [Database Design (ER Model)](#4-database-design-er-model)
5. [MySQL Schema](#5-mysql-schema)
6. [Triggers, Procedures & Views](#6-triggers-procedures--views)
7. [Sample Data (100+ Shows)](#7-sample-data-100-shows)
8. [Important Queries](#8-important-queries)
9. [UI Design](#9-ui-design)
10. [Backend API](#10-backend-api)
11. [Setup Guide](#11-setup-guide)
12. [Folder Structure](#12-folder-structure)
13. [Future Scope](#13-future-scope)

---

## 1. Project Overview

| Item | Details |
|------|---------|
| **Project Name** | Multiplex Cinema Ticket & Screen Manager |
| **Domain** | Entertainment / Ticketing |
| **Database** | MySQL 8.x |
| **Scale** | 5 screens, 10+ movies, 100+ shows, ~800 seats |
| **Goal** | Prevent double booking, manage show timings, give admins a clear dashboard |

**Problem solved:** Manual ticket booking causes double-booked seats, overlapping show timings and no live view of occupancy. This system enforces all of that **inside the database** (constraints, triggers, transactions) so data stays correct no matter which UI is used.

---

## 2. Features

### Admin Dashboard
- 📊 Live stats: shows today, tickets sold, revenue, occupancy %
- 🎞️ Add / edit / cancel shows (overlap on the same screen is automatically rejected)
- 🕒 Update show schedules (date, time, price)
- 🪑 View seat layout of any show with **booked seats blocked**
- 📋 Recent bookings table

### Customer Booking
- Browse movies and filter by language / genre
- Choose a show (date + time + screen type)
- Pick seats on an interactive seat map
- Confirm booking and get a booking ID
- Cancel booking (seats are released instantly)

### Database-level Rules
- A seat **cannot be booked twice** for the same show (`UNIQUE(show_id, seat_id)`)
- Two shows **cannot overlap** on the same screen (trigger)
- Booking is **transactional** (all or nothing)

---

## 3. Tech Stack

| Layer | Technology |
|-------|-----------|
| Database | **MySQL 8** (Workbench / CLI) |
| Backend | Node.js + Express + `mysql2` |
| Frontend | HTML5, CSS3, JavaScript (or React) |
| Charts | Chart.js |
| Icons / Fonts | Lucide Icons, Google Fonts (Inter) |

> Since MySQL is already installed on your laptop, you only need Node.js additionally.

---

## 4. Database Design (ER Model)

```
 MOVIES ──────< SHOWS >────── SCREENS ──────< SEATS
                  │                              │
                  │                              │
                  ▼                              ▼
              BOOKINGS ───────< BOOKING_SEATS >──┘
                  │
                  ▼
              CUSTOMERS
```

| Relationship | Type |
|--------------|------|
| Movie → Shows | One-to-Many |
| Screen → Shows | One-to-Many |
| Screen → Seats | One-to-Many |
| Customer → Bookings | One-to-Many |
| Show → Bookings | One-to-Many |
| Booking ↔ Seats | Many-to-Many (via `booking_seats`) |

### Tables
`movies`, `screens`, `seats`, `shows`, `customers`, `bookings`, `booking_seats`

---

## 5. MySQL Schema

```sql
DROP DATABASE IF EXISTS multiplex_db;
CREATE DATABASE multiplex_db;
USE multiplex_db;

-- 1. MOVIES
CREATE TABLE movies (
    movie_id      INT AUTO_INCREMENT PRIMARY KEY,
    title         VARCHAR(150) NOT NULL,
    genre         VARCHAR(50)  NOT NULL,
    language      VARCHAR(30)  NOT NULL,
    duration_min  INT NOT NULL CHECK (duration_min BETWEEN 30 AND 240),
    rating        VARCHAR(5)   DEFAULT 'U/A',
    release_date  DATE,
    poster_url    VARCHAR(255)
);

-- 2. SCREENS
CREATE TABLE screens (
    screen_id    INT AUTO_INCREMENT PRIMARY KEY,
    screen_name  VARCHAR(50) NOT NULL UNIQUE,
    screen_type  ENUM('Standard','IMAX','4DX','Gold') DEFAULT 'Standard',
    total_rows   INT NOT NULL,
    seats_per_row INT NOT NULL
);

-- 3. SEATS (layout of each screen)
CREATE TABLE seats (
    seat_id       INT AUTO_INCREMENT PRIMARY KEY,
    screen_id     INT NOT NULL,
    row_label     CHAR(1) NOT NULL,
    seat_number   INT NOT NULL,
    seat_category ENUM('Regular','Premium','Recliner') DEFAULT 'Regular',
    UNIQUE (screen_id, row_label, seat_number),
    FOREIGN KEY (screen_id) REFERENCES screens(screen_id) ON DELETE CASCADE
);

-- 4. SHOWS
CREATE TABLE shows (
    show_id    INT AUTO_INCREMENT PRIMARY KEY,
    movie_id   INT NOT NULL,
    screen_id  INT NOT NULL,
    show_date  DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time   TIME NOT NULL,
    base_price DECIMAL(8,2) NOT NULL CHECK (base_price > 0),
    status     ENUM('Scheduled','Running','Completed','Cancelled') DEFAULT 'Scheduled',
    FOREIGN KEY (movie_id)  REFERENCES movies(movie_id),
    FOREIGN KEY (screen_id) REFERENCES screens(screen_id),
    INDEX idx_show_date (show_date)
);

-- 5. CUSTOMERS
CREATE TABLE customers (
    customer_id INT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    email       VARCHAR(120) UNIQUE,
    phone       VARCHAR(15)  NOT NULL
);

-- 6. BOOKINGS
CREATE TABLE bookings (
    booking_id    INT AUTO_INCREMENT PRIMARY KEY,
    customer_id   INT NOT NULL,
    show_id       INT NOT NULL,
    booking_time  DATETIME DEFAULT CURRENT_TIMESTAMP,
    total_amount  DECIMAL(10,2) DEFAULT 0,
    status        ENUM('Confirmed','Cancelled') DEFAULT 'Confirmed',
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
    FOREIGN KEY (show_id)     REFERENCES shows(show_id)
);

-- 7. BOOKING_SEATS (this table blocks double booking)
CREATE TABLE booking_seats (
    booking_seat_id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL,
    show_id    INT NOT NULL,
    seat_id    INT NOT NULL,
    price      DECIMAL(8,2) NOT NULL,
    UNIQUE (show_id, seat_id),          -- ⭐ same seat can't be sold twice for a show
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
    FOREIGN KEY (show_id)    REFERENCES shows(show_id),
    FOREIGN KEY (seat_id)    REFERENCES seats(seat_id)
);
```

---

## 6. Triggers, Procedures & Views

### 6.1 Trigger: prevent overlapping shows on a screen

```sql
DELIMITER $$

CREATE TRIGGER trg_show_overlap
BEFORE INSERT ON shows
FOR EACH ROW
BEGIN
    IF EXISTS (
        SELECT 1 FROM shows
        WHERE screen_id = NEW.screen_id
          AND show_date = NEW.show_date
          AND status <> 'Cancelled'
          AND NEW.start_time < end_time
          AND NEW.end_time   > start_time
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Screen already booked for this time slot';
    END IF;
END$$

-- Same rule when a schedule is UPDATED
CREATE TRIGGER trg_show_overlap_upd
BEFORE UPDATE ON shows
FOR EACH ROW
BEGIN
    IF EXISTS (
        SELECT 1 FROM shows
        WHERE screen_id = NEW.screen_id
          AND show_date = NEW.show_date
          AND show_id <> NEW.show_id
          AND status <> 'Cancelled'
          AND NEW.start_time < end_time
          AND NEW.end_time   > start_time
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Updated timing clashes with another show';
    END IF;
END$$
```

### 6.2 Procedures: generate seat layout

```sql
CREATE PROCEDURE sp_generate_seats(IN p_screen INT)
BEGIN
    DECLARE v_rows INT;
    DECLARE v_cols INT;
    DECLARE r INT DEFAULT 1;
    DECLARE c INT;
    DECLARE cat VARCHAR(10);

    SELECT total_rows, seats_per_row INTO v_rows, v_cols
    FROM screens WHERE screen_id = p_screen;

    WHILE r <= v_rows DO
        SET cat = CASE
            WHEN r <= v_rows * 0.5  THEN 'Regular'
            WHEN r <  v_rows        THEN 'Premium'
            ELSE 'Recliner' END;
        SET c = 1;
        WHILE c <= v_cols DO
            INSERT INTO seats (screen_id, row_label, seat_number, seat_category)
            VALUES (p_screen, CHAR(64 + r), c, cat);
            SET c = c + 1;
        END WHILE;
        SET r = r + 1;
    END WHILE;
END$$
```

### 6.3 Procedures: booking flow (transaction safe)

```sql
-- Step 1: create booking
CREATE PROCEDURE sp_create_booking(IN p_customer INT, IN p_show INT, OUT p_booking INT)
BEGIN
    INSERT INTO bookings (customer_id, show_id) VALUES (p_customer, p_show);
    SET p_booking = LAST_INSERT_ID();
END$$

-- Step 2: add one seat (price depends on seat category)
CREATE PROCEDURE sp_add_seat(IN p_booking INT, IN p_seat INT)
BEGIN
    DECLARE v_show INT;
    DECLARE v_base DECIMAL(8,2);
    DECLARE v_cat  VARCHAR(10);
    DECLARE v_price DECIMAL(8,2);

    SELECT b.show_id, s.base_price INTO v_show, v_base
    FROM bookings b JOIN shows s ON s.show_id = b.show_id
    WHERE b.booking_id = p_booking;

    SELECT seat_category INTO v_cat FROM seats WHERE seat_id = p_seat;

    SET v_price = CASE v_cat
        WHEN 'Regular'  THEN v_base
        WHEN 'Premium'  THEN v_base * 1.30
        WHEN 'Recliner' THEN v_base * 1.80 END;

    INSERT INTO booking_seats (booking_id, show_id, seat_id, price)
    VALUES (p_booking, v_show, p_seat, v_price);  -- fails if seat already booked

    UPDATE bookings SET total_amount = total_amount + v_price
    WHERE booking_id = p_booking;
END$$

-- Cancel booking: seats become free again
CREATE PROCEDURE sp_cancel_booking(IN p_booking INT)
BEGIN
    DELETE FROM booking_seats WHERE booking_id = p_booking;
    UPDATE bookings SET status = 'Cancelled', total_amount = 0
    WHERE booking_id = p_booking;
END$$

DELIMITER ;
```

**Usage example:**
```sql
START TRANSACTION;
CALL sp_create_booking(1, 10, @bid);
CALL sp_add_seat(@bid, 45);
CALL sp_add_seat(@bid, 46);
COMMIT;
```
If any seat is already booked, MySQL throws a duplicate-key error → run `ROLLBACK;` and nothing is saved.

### 6.4 Views (used by the dashboard)

```sql
-- Seat map of every show: Available / Booked
CREATE VIEW v_seat_status AS
SELECT sh.show_id, se.seat_id, se.row_label, se.seat_number, se.seat_category,
       IF(bs.seat_id IS NULL, 'Available', 'Booked') AS seat_status
FROM shows sh
JOIN seats se ON se.screen_id = sh.screen_id
LEFT JOIN booking_seats bs ON bs.show_id = sh.show_id AND bs.seat_id = se.seat_id;

-- Show list with occupancy
CREATE VIEW v_show_summary AS
SELECT sh.show_id, m.title, m.language, sc.screen_name, sc.screen_type,
       sh.show_date, sh.start_time, sh.end_time, sh.base_price, sh.status,
       COUNT(bs.seat_id)                       AS seats_booked,
       sc.total_rows * sc.seats_per_row        AS total_seats,
       ROUND(COUNT(bs.seat_id) * 100 / (sc.total_rows * sc.seats_per_row), 1) AS occupancy_pct
FROM shows sh
JOIN movies  m  ON m.movie_id   = sh.movie_id
JOIN screens sc ON sc.screen_id = sh.screen_id
LEFT JOIN booking_seats bs ON bs.show_id = sh.show_id
GROUP BY sh.show_id;
```

---

## 7. Sample Data (100+ Shows)

```sql
-- Screens
INSERT INTO screens (screen_name, screen_type, total_rows, seats_per_row) VALUES
('Screen 1','Standard',8,12),
('Screen 2','Standard',8,12),
('Screen 3','IMAX',10,16),
('Screen 4','4DX',6,10),
('Screen 5','Gold',5,8);

CALL sp_generate_seats(1);
CALL sp_generate_seats(2);
CALL sp_generate_seats(3);
CALL sp_generate_seats(4);
CALL sp_generate_seats(5);

-- Movies (keep duration <= 165 min so the last show ends before midnight)
INSERT INTO movies (title, genre, language, duration_min, rating, release_date) VALUES
('Stellar Odyssey','Sci-Fi','English',148,'U/A','2026-10-01'),
('Dil Ka Safar','Romance','Hindi',135,'U','2026-10-10'),
('Shadow Strike','Action','Hindi',150,'A','2026-10-15'),
('The Last Kingdom','Drama','English',140,'U/A','2026-09-20'),
('Maaya','Thriller','Telugu',128,'U/A','2026-10-18'),
('Laugh Riot','Comedy','Hindi',120,'U','2026-11-01'),
('Ghost Manor','Horror','English',110,'A','2026-11-05'),
('Rangeela Raat','Musical','Hindi',142,'U','2026-11-08'),
('Iron Pulse','Action','Tamil',155,'U/A','2026-11-12'),
('Little Wonders','Animation','English',98,'U','2026-11-15');

-- Customers
INSERT INTO customers (name, email, phone) VALUES
('Aarav Sharma','aarav@mail.com','9876500001'),
('Diya Patel','diya@mail.com','9876500002'),
('Rohan Verma','rohan@mail.com','9876500003');

-- Generate shows: 14 days x 5 screens x 4 slots = 280 shows
DELIMITER $$
CREATE PROCEDURE sp_generate_shows()
BEGIN
    DECLARE d INT DEFAULT 0;
    DECLARE s INT;
    DECLARE t INT;
    DECLARE v_movie INT;
    DECLARE v_dur INT;
    DECLARE v_start TIME;
    DECLARE v_total INT;

    SELECT COUNT(*) INTO v_total FROM movies;

    WHILE d < 14 DO
        SET s = 1;
        WHILE s <= 5 DO
            SET t = 0;
            WHILE t < 4 DO
                SET v_start = ELT(t + 1, '10:00:00','13:30:00','17:00:00','20:30:00');
                SET v_movie = ((d + s + t) MOD v_total) + 1;
                SELECT duration_min INTO v_dur FROM movies WHERE movie_id = v_movie;

                INSERT INTO shows (movie_id, screen_id, show_date, start_time, end_time, base_price)
                VALUES (v_movie, s, DATE_ADD(CURDATE(), INTERVAL d DAY), v_start,
                        ADDTIME(v_start, SEC_TO_TIME((v_dur + 15) * 60)),
                        CASE s WHEN 3 THEN 350 WHEN 4 THEN 400 WHEN 5 THEN 500 ELSE 220 END);
                SET t = t + 1;
            END WHILE;
            SET s = s + 1;
        END WHILE;
        SET d = d + 1;
    END WHILE;
END$$
DELIMITER ;

CALL sp_generate_shows();
SELECT COUNT(*) AS total_shows FROM shows;   -- 280
```

---

## 8. Important Queries

```sql
-- 1. Today's schedule
SELECT * FROM v_show_summary WHERE show_date = CURDATE() ORDER BY start_time;

-- 2. Seat map for show 10 (blocked seats show as Booked)
SELECT row_label, seat_number, seat_category, seat_status
FROM v_seat_status WHERE show_id = 10 ORDER BY row_label, seat_number;

-- 3. Revenue per movie
SELECT m.title, SUM(b.total_amount) AS revenue, COUNT(DISTINCT b.booking_id) AS bookings
FROM bookings b
JOIN shows sh ON sh.show_id = b.show_id
JOIN movies m ON m.movie_id = sh.movie_id
WHERE b.status = 'Confirmed'
GROUP BY m.movie_id ORDER BY revenue DESC;

-- 4. Top 5 busiest shows
SELECT * FROM v_show_summary ORDER BY occupancy_pct DESC LIMIT 5;

-- 5. Today's dashboard numbers
SELECT
  (SELECT COUNT(*) FROM shows WHERE show_date = CURDATE())                       AS shows_today,
  (SELECT COUNT(*) FROM booking_seats bs JOIN shows s ON s.show_id = bs.show_id
    WHERE s.show_date = CURDATE())                                               AS tickets_today,
  (SELECT IFNULL(SUM(price),0) FROM booking_seats bs JOIN shows s ON s.show_id = bs.show_id
    WHERE s.show_date = CURDATE())                                               AS revenue_today;

-- 6. Reschedule a show (trigger blocks clashes)
UPDATE shows SET start_time = '14:00:00', end_time = '16:45:00' WHERE show_id = 12;

-- 7. Cancel a show
UPDATE shows SET status = 'Cancelled' WHERE show_id = 15;

-- 8. Screens with no show tomorrow (free for maintenance/private events)
SELECT screen_name FROM screens
WHERE screen_id NOT IN (SELECT screen_id FROM shows WHERE show_date = CURDATE() + INTERVAL 1 DAY);
```

---

## 9. UI Design

### 9.1 Design Language

| Element | Choice |
|---------|--------|
| **Theme** | Dark "cinema" theme (easy on eyes, makes the seat map pop) |
| **Background** | `#0F1117` |
| **Card / Surface** | `#1A1D27` |
| **Primary (accent)** | `#E50914` (cinema red) |
| **Secondary** | `#F5C518` (gold, for prices / premium) |
| **Text** | `#F1F1F1` main, `#9AA0AE` muted |
| **Font** | Inter (400 / 500 / 700) |
| **Corners** | 12px radius, soft shadows |
| **Layout** | Left sidebar + top bar + content grid (fully responsive) |

### 9.2 Seat Colour Legend (most important UI element)

| State | Colour | Clickable? |
|-------|--------|-----------|
| 🟩 Available – Regular | `#2D3142` with border | ✅ |
| 🟨 Available – Premium | `#3A3320` gold border | ✅ |
| 🟪 Available – Recliner | `#2E2340` purple border | ✅ |
| 🟥 **Booked (blocked)** | `#E50914` dim + 🔒 | ❌ disabled |
| 🟦 Selected by you | `#1E90FF` | ✅ (toggle) |

### 9.3 Page 1 – Admin Dashboard

```
┌───────────┬──────────────────────────────────────────────────────────┐
│ 🎬 CINEMAX │  Dashboard                         🔍 Search    👤 Admin │
│           ├──────────────────────────────────────────────────────────┤
│ ▸ Dashboard│ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐          │
│   Shows    │ │Shows    │ │Tickets  │ │Revenue  │ │Occupancy│          │
│   Movies   │ │Today 20 │ │Sold 312 │ │₹84,500  │ │ 68 %    │          │
│   Screens  │ └─────────┘ └─────────┘ └─────────┘ └─────────┘          │
│   Bookings │                                                          │
│   Customers│ ┌── Revenue (last 7 days) ──┐ ┌── Occupancy by Screen ─┐ │
│            │ │   📈 line chart           │ │   📊 bar chart         │ │
│            │ └───────────────────────────┘ └────────────────────────┘ │
│            │                                                          │
│            │ Today's Shows                              [+ Add Show]  │
│            │ ┌─────────────────────────────────────────────────────┐  │
│            │ │ Time   Movie           Screen  Booked   Status  ⋮   │  │
│            │ │ 10:00  Stellar Odyssey  S1     ▓▓▓▓░ 82%  Running ✏️❌│  │
│            │ │ 13:30  Dil Ka Safar     S2     ▓▓░░░ 40%  Scheduled  │  │
│            │ └─────────────────────────────────────────────────────┘  │
└───────────┴──────────────────────────────────────────────────────────┘
```

**Components:** 4 KPI cards, 2 Chart.js charts, today's shows table with progress bar for occupancy, coloured status badges (Scheduled = blue, Running = green, Completed = grey, Cancelled = red).

### 9.4 Page 2 – Show Scheduler

```
 Date: [◀ 26 Nov 2026 ▶]        Filter: [All Screens ▾]  [+ Add Show]

 Timeline view (one row per screen)
 Screen 1 │ ██ 10:00 Stellar ██  ██ 13:30 Dil Ka ██  ██ 17:00 Maaya ██ ...
 Screen 2 │ ██ 10:00 Laugh   ██  ██ 13:30 Ghost  ██  ...
 Screen 3 │ (IMAX) ...
```
- Drag/click a block → **Edit Show** modal (movie, screen, date, time, price)
- If timings clash, the MySQL trigger message appears as a red toast: *"Screen already booked for this time slot"*

### 9.5 Page 3 – Seat Layout & Booking

```
                 STELLAR ODYSSEY • Screen 3 (IMAX) • 17:00 • ₹350
 ─────────────────────────────────────────────────────────────
                 ▔▔▔▔▔▔▔▔▔▔▔  S C R E E N  ▔▔▔▔▔▔▔▔▔▔▔
 
  A  [01][02][03][🔒][🔒][06][07][08] ... [16]      Regular
  B  [01][02][🔒][04][05][06][07][08] ... [16]
  ...
  I  [01][02][03][04] ... [16]                       Premium
  J  [🛋][🛋][🛋][🛋] ... [🛋]                         Recliner

  ■ Available  ■ Selected  ■ Booked  ■ Premium  ■ Recliner
 ─────────────────────────────────────────────────────────────
  Selected: C4, C5      Total: ₹700          [ Confirm Booking ]
```
- Aisle gap after the middle seat for realism
- Hover tooltip: *"Row C • Seat 4 • Regular • ₹350"*
- Booked seats are **disabled** and un-clickable
- Sticky bottom bar updates the total instantly

### 9.6 Page 4 – Bookings & Cancellation
Table of bookings with search by booking ID / phone, status badge, and a **Cancel** button (calls `sp_cancel_booking`; seats turn available again).

### 9.7 UX Polish Checklist
- ✅ Skeleton loaders while data fetches
- ✅ Toast notifications for success / error
- ✅ Confirm dialog before cancelling
- ✅ Keyboard accessible, `aria-label` on seats
- ✅ Mobile layout: sidebar collapses to bottom nav, seat map scrolls horizontally
- ✅ Auto-refresh the seat map every 10 s so two users never see stale seats

### 9.8 Seat Map – Starter Code (HTML/CSS/JS)

```html
<div id="seatMap"></div>
<div class="bar">Selected: <span id="sel">-</span> | Total: ₹<span id="total">0</span></div>

<style>
  body { background:#0F1117; color:#F1F1F1; font-family:Inter,sans-serif; }
  .row { display:flex; gap:6px; justify-content:center; margin:6px 0; }
  .lbl { width:24px; color:#9AA0AE; align-self:center; }
  .seat { width:30px; height:30px; border-radius:6px 6px 3px 3px; border:1px solid #444;
          background:#2D3142; color:#fff; font-size:11px; cursor:pointer; }
  .seat.Premium  { border-color:#F5C518; background:#3A3320; }
  .seat.Recliner { border-color:#9b59b6; background:#2E2340; }
  .seat.Booked   { background:#5a1a1d; border-color:#E50914; cursor:not-allowed; opacity:.6; }
  .seat.Selected { background:#1E90FF; border-color:#1E90FF; }
  .bar { position:sticky; bottom:0; padding:14px; background:#1A1D27; text-align:center; }
</style>

<script>
const SHOW_ID = 10, selected = new Map();

async function loadSeats() {
  const seats = await (await fetch(`/api/shows/${SHOW_ID}/seats`)).json();
  const map = document.getElementById('seatMap'); map.innerHTML = '';
  const rows = [...new Set(seats.map(s => s.row_label))];
  rows.forEach(r => {
    const div = document.createElement('div'); div.className = 'row';
    div.innerHTML = `<span class="lbl">${r}</span>`;
    seats.filter(s => s.row_label === r).forEach(s => {
      const b = document.createElement('button');
      b.className = 'seat ' + (s.seat_status === 'Booked' ? 'Booked' : s.seat_category);
      b.textContent = s.seat_number;
      b.disabled = s.seat_status === 'Booked';
      b.onclick = () => toggle(b, s);
      if (selected.has(s.seat_id)) b.classList.add('Selected');
      div.appendChild(b);
    });
    map.appendChild(div);
  });
}
function toggle(btn, s) {
  if (selected.has(s.seat_id)) { selected.delete(s.seat_id); btn.classList.remove('Selected'); }
  else { selected.set(s.seat_id, s); btn.classList.add('Selected'); }
  document.getElementById('sel').textContent =
    [...selected.values()].map(x => x.row_label + x.seat_number).join(', ') || '-';
}
loadSeats(); setInterval(loadSeats, 10000);
</script>
```

---

## 10. Backend API

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/dashboard` | KPI numbers |
| GET | `/api/shows?date=YYYY-MM-DD` | Shows for a day (`v_show_summary`) |
| POST | `/api/shows` | Add show (trigger checks overlap) |
| PUT | `/api/shows/:id` | Update schedule |
| DELETE | `/api/shows/:id` | Cancel show |
| GET | `/api/shows/:id/seats` | Seat map (`v_seat_status`) |
| POST | `/api/bookings` | Book seats `{customerId, showId, seatIds[]}` |
| DELETE | `/api/bookings/:id` | Cancel booking |

**`server.js` (core parts):**

```js
const express = require('express');
const mysql = require('mysql2/promise');
const app = express();
app.use(express.json());
app.use(express.static('public'));

const pool = mysql.createPool({
  host: 'localhost', user: 'root', password: 'YOUR_PASSWORD',
  database: 'multiplex_db', waitForConnections: true, connectionLimit: 10
});

app.get('/api/shows/:id/seats', async (req, res) => {
  const [rows] = await pool.query(
    'SELECT * FROM v_seat_status WHERE show_id = ? ORDER BY row_label, seat_number',
    [req.params.id]);
  res.json(rows);
});

app.post('/api/bookings', async (req, res) => {
  const { customerId, showId, seatIds } = req.body;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('CALL sp_create_booking(?, ?, @bid)', [customerId, showId]);
    const [[{ bid }]] = await conn.query('SELECT @bid AS bid');
    for (const seat of seatIds) await conn.query('CALL sp_add_seat(?, ?)', [bid, seat]);
    await conn.commit();
    res.json({ success: true, bookingId: bid });
  } catch (err) {
    await conn.rollback();
    res.status(409).json({ success: false, message: 'Seat already booked or invalid request' });
  } finally { conn.release(); }
});

app.listen(3000, () => console.log('Running on http://localhost:3000'));
```

---

## 11. Setup Guide

1. **Open MySQL** (Workbench or command line) and run the SQL from sections 5, 6 and 7 in order.
2. Verify: `SELECT COUNT(*) FROM shows;` → should show **280**.
3. Install **Node.js**, then in the project folder:
   ```bash
   npm init -y
   npm install express mysql2
   ```
4. Put your MySQL password in `server.js`.
5. Run:
   ```bash
   node server.js
   ```
6. Open **http://localhost:3000** in your browser.

---

## 12. Folder Structure

```
multiplex-cinema-manager/
├── database/
│   ├── 01_schema.sql
│   ├── 02_triggers_procedures_views.sql
│   └── 03_sample_data.sql
├── public/
│   ├── index.html        (dashboard)
│   ├── shows.html        (scheduler)
│   ├── booking.html      (seat map)
│   ├── css/style.css
│   └── js/app.js
├── server.js
├── package.json
└── README.md
```

---

## 13. Future Scope
- Login (admin / customer roles) with hashed passwords
- Online payment + QR-code e-tickets
- Food & beverage combo ordering
- Dynamic pricing for weekends and blockbusters
- Email / SMS confirmations
- Seat-hold timer (e.g., 5 min lock while paying)

---

## ✅ DBMS Concepts Demonstrated
Primary & foreign keys • Normalization (3NF) • UNIQUE & CHECK constraints • Joins • Views • Triggers • Stored procedures • Transactions (COMMIT / ROLLBACK) • Aggregate functions • Indexing

---
*Made with MySQL 🐬 for the DBMS course project.*
