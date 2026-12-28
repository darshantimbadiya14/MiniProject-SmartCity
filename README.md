# Smart City Simulator

A city-building game that runs in the browser. Players sign up, get a plot of land and a starting budget, and grow a 3D city by placing buildings, laying roads and buying more land. Every choice affects the city's budget, population, happiness and score.

## Features

- **3D city view** built with Three.js on a 20×20 tile map
- **14 building types**: homes, shops, offices, a factory, roads, services, a park and a stadium
- **Building upgrades** through three levels, plus rotation and removal
- **Area selection** (hold Shift and drag) to build roads, buy land or clear several tiles at once
- **Live economy**: income, upkeep, housing capacity and a tax rate that each player sets
- **Leaderboard** ranking cities by score
- **Admin panel** for managing players, cities, building stats and game settings

## Built with

- PHP 8 (no framework) with PDO
- MySQL
- HTML, CSS and JavaScript
- Three.js, loaded from a CDN, so the game needs an internet connection

## Getting started

You need PHP 8.0 or newer, MySQL and Apache. [Laragon](https://laragon.org/) and XAMPP both include all three.

1. **Clone the project** into your web root (`C:\laragon\www` for Laragon, `htdocs` for XAMPP):

   ```
   git clone https://github.com/darshantimbadiya14/MiniProject-SmartCity.git smartcity
   cd smartcity
   ```

2. **Create the database.** Run this in Command Prompt or a Bash terminal (add `-p` if your MySQL user has a password):

   ```
   mysql -u root < database/schema.sql
   ```

   This creates a database named `smartcity` with its tables, building types and game settings. You can also import the file with HeidiSQL or phpMyAdmin.

3. **Create your settings file.** Copy `.env.example` to `.env` and change the values if your MySQL login is different:

   ```
   DB_HOST=127.0.0.1
   DB_NAME=smartcity
   DB_USER=root
   DB_PASS=
   ```

4. **Open the game** at `http://localhost/smartcity/`, or `http://smartcity.test/` if you use Laragon's automatic virtual hosts.

To check the database connection, open `api/health.php`. It should return `{"status":"ok","db":"connected"}`.

## Creating an admin

Sign up in the game, then run this with your own email:

```sql
UPDATE smartcity.users SET is_admin = 1 WHERE email = 'you@example.com';
```

Log in at `admin/login.php`. After that, you can make other accounts admins from the **Users** page.

## How to play

1. Choose a building from the Build Menu, then click a tile on your land to place it. Press **Q** or **E** to rotate it first.
2. Build homes to add housing. Residents move in gradually, faster or slower depending on tax and happiness.
3. Add shops, offices and factories for income. Parks and services raise happiness.
4. Buy neighbouring tiles to expand, and upgrade buildings to get more from them.

The economy updates once per tick, which is 60 seconds by default.

## Project structure

```
admin/       Admin panel pages
api/         JSON endpoints used by the game
assets/      Stylesheets and JavaScript, including the 3D scene
database/    Database schema and starting data
includes/    Shared PHP: database, sessions, economy and level rules
index.php    Landing page
game.php     The game
```

## Before putting it online

- Use a MySQL user with a strong password instead of `root`.
- Keep the included `.htaccess`, which stops browsers from opening `.env`. It only works on Apache with `AllowOverride` enabled.
- Remove the `database/` folder from the server or block access to it.
