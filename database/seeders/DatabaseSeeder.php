<?php

namespace Database\Seeders;

use App\Models\GameConfig;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/** Building types and settings. Safe to run again: existing rows are kept. */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $columns = ['code', 'name', 'category', 'cost', 'upkeep', 'income', 'capacity', 'happiness_effect', 'tile_width', 'tile_height'];

        $types = [
            ['road', 'Road (2-Lane)', 'road', 100, 0, 0, 0, 0, 1, 1],
            ['road_4lane', 'Road (4-Lane)', 'road', 250, 0, 0, 0, 0, 1, 1],
            ['road_6lane', 'Highway (6-Lane)', 'road', 450, 0, 0, 0, 0, 1, 1],
            ['house', 'House', 'residential', 1000, 1, 0, 10, 0, 1, 1],
            ['apartment', 'Apartment', 'residential', 4000, 6, 0, 50, -1, 1, 1],
            ['shop', 'Shop', 'commercial', 2000, 10, 40, 0, 1, 1, 1],
            ['cafe', 'Cafe', 'commercial', 1500, 8, 30, 0, 2, 1, 1],
            ['office', 'Office', 'commercial', 6000, 30, 120, 0, 0, 1, 1],
            ['factory', 'Factory', 'industrial', 8000, 50, 200, 0, -8, 1, 1],
            ['school', 'School', 'service', 5000, 40, 0, 0, 6, 1, 1],
            ['hospital', 'Hospital', 'service', 8000, 60, 0, 0, 8, 2, 1],
            ['police', 'Police Station', 'service', 5000, 40, 0, 0, 5, 1, 1],
            ['park', 'Park', 'other', 1200, 5, 0, 0, 5, 1, 1],
            ['stadium', 'Stadium', 'other', 20000, 100, 250, 0, 12, 2, 2],
        ];

        foreach ($types as $type) {
            $row = array_combine($columns, $type);
            DB::table('building_types')->insertOrIgnore($row + ['model_key' => $row['code']]);
        }

        foreach (GameConfig::DEFAULTS as $key => $value) {
            DB::table('game_config')->insertOrIgnore(['config_key' => $key, 'config_value' => $value]);
        }
    }
}
