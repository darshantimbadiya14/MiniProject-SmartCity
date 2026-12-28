# Smart City Simulator

A 3D city-building game that runs in the browser. Players found a city, get a plot of land and a starting budget, and grow it as far as they like in every direction. Every choice affects the budget, population, traffic, happiness and score.

## Features

- **Endless 3D world** with rivers, hills, woods, day and night. Buy land and build anywhere on it
- **Working traffic**: vehicles have destinations, keep to their lanes, hold their distance and wait at junctions. People use the pavements and zebra crossings
- **Congestion that matters**: jams cost income and happiness. Widen a street from 2 to 4 or 6 lanes to clear them, and see the difference in the traffic view
- **Bridges**: any road drawn over water becomes one
- **11 building types** with three upgrade levels each, and three widths of road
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
| Widen a road | Drag a wider road over it, or click it | The same |
| See the traffic | T, or the traffic figure at the top | The traffic figure |
| Rotate a building | Q and E. It faces the nearest road by itself | Rotate buttons |
| Select an area | Shift and drag | **Select area**, then drag |
| Cancel | Esc | Close button |

If the game runs slowly, choose **Fast** under Graphics in the menu.

## Project structure

```
app/Game/          Rules: levels, economy, footprints, land, roads, traffic
app/Services/      Building, land and city updates
app/Http/          Pages, game API and admin
database/          Tables, building types and settings
resources/views/   Pages
public/js/game/    The game: interface in the root, 3D engine and street life in world/
public/css/        Styles
tests/             Automated tests
```

## How traffic works

Each resident makes trips to workplaces, shops and services, nearer ones first. The server (`app/Game/Traffic.php`) sends those trips along the quickest roads, compares the load on every tile with what it can carry, and turns the delay into one figure, the traffic flow. Below 100%, businesses earn less and people are less happy. A business with no road beside it earns 25% less.

The vehicles on screen (`public/js/game/world/traffic.js`) follow the same roads and gather where the server reports queues.

The river is worked out by the same formula in `app/Game/Land.php` and `public/js/game/world/shape.js`. If you change one, change the other: `tests/Unit/LandTest.php` will remind you.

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
