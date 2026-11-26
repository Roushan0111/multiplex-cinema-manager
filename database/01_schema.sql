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
