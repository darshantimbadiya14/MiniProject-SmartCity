-- Smart City Simulator: database schema and starting data.
-- Reconstructed from the queries in the PHP code. Building stats and game_config
-- values are chosen defaults, not the original balance numbers.
-- Contains no user accounts. Import on a server with no `smartcity` database:
--   mysql -u root < database/schema.sql

CREATE DATABASE smartcity CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smartcity;
CREATE TABLE users (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(100) NOT NULL, email VARCHAR(150) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL, is_admin TINYINT(1) NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB;
CREATE TABLE cities (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL, budget DECIMAL(15,2) NOT NULL DEFAULT 0,
 tax_rate DECIMAL(5,4) NOT NULL DEFAULT 0.1000, population INT NOT NULL DEFAULT 0,
 happiness INT NOT NULL DEFAULT 50, score INT NOT NULL DEFAULT 0,
 last_ticked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB;
CREATE TABLE city_tiles (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, city_id INT UNSIGNED NOT NULL,
 tile_x INT NOT NULL, tile_y INT NOT NULL, UNIQUE KEY (city_id,tile_x,tile_y),
 FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE CASCADE) ENGINE=InnoDB;
CREATE TABLE building_types (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, code VARCHAR(50) NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL, category VARCHAR(30) NOT NULL, model_key VARCHAR(50) NOT NULL,
 cost DECIMAL(12,2) NOT NULL, upkeep DECIMAL(12,2) NOT NULL DEFAULT 0, income DECIMAL(12,2) NOT NULL DEFAULT 0,
 capacity INT NOT NULL DEFAULT 0, happiness_effect INT NOT NULL DEFAULT 0,
 tile_width INT NOT NULL DEFAULT 1, tile_height INT NOT NULL DEFAULT 1) ENGINE=InnoDB;
CREATE TABLE placed_buildings (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, city_id INT UNSIGNED NOT NULL,
 tile_x INT NOT NULL, tile_y INT NOT NULL, building_type_id INT UNSIGNED NOT NULL,
 level TINYINT NOT NULL DEFAULT 1, rotation SMALLINT NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY (city_id,tile_x,tile_y),
 FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE CASCADE,
 FOREIGN KEY (building_type_id) REFERENCES building_types(id)) ENGINE=InnoDB;
CREATE TABLE game_config (config_key VARCHAR(64) PRIMARY KEY, config_value VARCHAR(255) NOT NULL) ENGINE=InnoDB;
INSERT INTO game_config VALUES ('starting_budget','50000'),('grid_size','20'),('starting_unlock_radius','2'),
 ('tile_unlock_cost','500'),('tick_interval_seconds','60'),('tax_rate','0.10'),('happiness_base','50');
INSERT INTO building_types (code,name,category,model_key,cost,upkeep,income,capacity,happiness_effect,tile_width,tile_height) VALUES
('road','Road (2-Lane)','road','road',100,0,0,0,0,1,1),
('road_4lane','Road (4-Lane)','road','road_4lane',250,0,0,0,0,1,1),
('road_6lane','Road (6-Lane)','road','road_6lane',450,0,0,0,0,1,1),
('house','House','residential','house',1000,1,0,10,0,1,1),
('apartment','Apartment','residential','apartment',4000,6,0,50,-1,1,1),
('shop','Shop','commercial','shop',2000,10,40,0,1,1,1),
('cafe','Cafe','commercial','cafe',1500,8,30,0,2,1,1),
('office','Office','commercial','office',6000,30,120,0,0,1,1),
('factory','Factory','industrial','factory',8000,50,200,0,-8,1,1),
('school','School','service','school',5000,40,0,0,6,1,1),
('hospital','Hospital','service','hospital',8000,60,0,0,8,1,1),
('police','Police Station','service','police',5000,40,0,0,5,1,1),
('park','Park','other','park',1200,5,0,0,5,1,1),
('stadium','Stadium','other','stadium',20000,100,250,0,12,2,2);
