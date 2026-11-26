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
