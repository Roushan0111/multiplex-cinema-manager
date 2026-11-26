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
