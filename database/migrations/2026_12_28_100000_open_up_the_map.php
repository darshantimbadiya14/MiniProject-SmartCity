<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/** The map no longer has a size, and the widest road is now a highway. */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('game_config')->where('config_key', 'grid_size')->delete();
        DB::table('building_types')->where('code', 'road_6lane')->where('name', 'Road (6-Lane)')
            ->update(['name' => 'Highway (6-Lane)']);
    }

    public function down(): void
    {
        DB::table('game_config')->insertOrIgnore(['config_key' => 'grid_size', 'config_value' => '20']);
        DB::table('building_types')->where('code', 'road_6lane')->where('name', 'Highway (6-Lane)')
            ->update(['name' => 'Road (6-Lane)']);
    }
};
