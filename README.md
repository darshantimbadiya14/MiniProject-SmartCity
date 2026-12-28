# Smart City Simulator

A 3D city-building game that runs in the browser. Players found a city, get a plot of land and a starting budget, and grow it by laying roads, placing buildings and buying more land. Every choice affects the budget, population, happiness and score.

## Features

- **3D world** on a 20×20 map, with a river valley, day and night, moving traffic and lit windows
- **14 building types** with three upgrade levels each
- **Roads that join up** into bends, junctions and squares. Drag to lay them
- **Area selection** to buy, pave or clear many tiles at once
- **Live economy**: income, upkeep, housing and a tax rate each player sets
- **Leaderboard** drawn as a skyline
- **Admin pages** for players, cities, building prices and game settings
- Works with mouse, keyboard and touch, on desktop, tablet and phone

## Built with

- PHP 8.3 and Laravel 13
- MySQL
- Three.js, plain CSS and JavaScript modules

There is no front-end build step. Everything the browser needs is in `public/`, so the game also runs without an internet connection.

## Getting started

You need PHP 8.3 or newer, Composer, MySQL and Apache. [Laragon](https://laragon.org/) can provide all of them.

1. Clone the project into your web root and install the PHP packages:

   ```
   git clone https://github.com/darshantimbadiya14/MiniProject-SmartCity.git smartcity
   cd smartcity
   composer install
   ```

2. Copy `.env.example` to `.env`. Change the `DB_` values if your MySQL login is different.

3. Create the key, the tables and the building types. Answer yes if you are asked to create the database:

   ```
   php artisan key:generate
   php artisan migrate --seed
   ```

4. Open `http://smartcity.test/` with Laragon, or run `php artisan serve` and open the address it shows.

A database from the older, non-Laravel version keeps its players and cities. Point `.env` at it and run step 3 as normal.

## Creating an admin

Sign up in the game, then run this with your own email:

```sql
UPDATE smartcity.users SET is_admin = 1 WHERE email = 'you@example.com';
```

Sign in at `/admin/login`. After that, you can make other players admins from their page.

## Controls

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Turn the view | Drag | Two fingers |
| Move around | Right-drag, WASD or arrow keys | One finger |
| Zoom | Scroll | Pinch |
| Lay a road | Pick a road, then drag | The same |
| Rotate a building | Q and E | Rotate buttons |
| Select an area | Shift and drag | **Select area**, then drag |
| Cancel | Esc | Close button |

If the game runs slowly, choose **Fast** under Graphics in the menu.

## Project structure

```
app/Game/          Rules: levels, economy, footprints
app/Services/      Building, land and city updates
app/Http/          Pages, game API and admin
database/          Tables, building types and settings
resources/views/   Pages
public/js/game/    The game: interface in the root, 3D engine in world/
public/css/        Styles
tests/             Automated tests
```

## Tests

```
php artisan test
```

The tests use a temporary in-memory database and never touch your cities.

## Before putting it online

- Set `APP_ENV=production` and `APP_DEBUG=false` in `.env`.
- Use a MySQL user with a strong password instead of `root`.
- Point the web server at the `public/` folder. If you cannot, keep the root `.htaccess`, which does the same job on Apache.

## Credits

- [Three.js](https://threejs.org/), MIT licence
- Textures from [Poly Haven](https://polyhaven.com/), CC0
- [Overpass](https://github.com/RedHatOfficial/Overpass) typeface, SIL Open Font Licence
