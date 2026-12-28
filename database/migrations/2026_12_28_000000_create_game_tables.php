<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The game's tables. A database that already has them, from before the game
 * moved to Laravel, is adopted as it is.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->createUnlessExists('users', function (Blueprint $table) {
            $table->increments('id');
            $table->string('name', 100);
            $table->string('email', 150)->unique();
            $table->string('password_hash');
            $table->boolean('is_admin')->default(false);
            $table->dateTime('created_at')->useCurrent();
        });

        $this->createUnlessExists('cities', function (Blueprint $table) {
            $table->increments('id');
            $table->unsignedInteger('user_id')->unique();
            $table->string('name', 100);
            $table->decimal('budget', 15, 2)->default(0);
            $table->decimal('tax_rate', 5, 4)->default(0.1);
            $table->integer('population')->default(0);
            $table->integer('happiness')->default(50);
            $table->integer('score')->default(0);
            $table->dateTime('last_ticked_at')->useCurrent();
            $table->dateTime('created_at')->useCurrent();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });

        $this->createUnlessExists('city_tiles', function (Blueprint $table) {
            $table->increments('id');
            $table->unsignedInteger('city_id');
            $table->integer('tile_x');
            $table->integer('tile_y');
            $table->unique(['city_id', 'tile_x', 'tile_y']);
            $table->foreign('city_id')->references('id')->on('cities')->cascadeOnDelete();
        });

        $this->createUnlessExists('building_types', function (Blueprint $table) {
            $table->increments('id');
            $table->string('code', 50)->unique();
            $table->string('name', 100);
            $table->string('category', 30);
            $table->string('model_key', 50);
            $table->decimal('cost', 12, 2);
            $table->decimal('upkeep', 12, 2)->default(0);
            $table->decimal('income', 12, 2)->default(0);
            $table->integer('capacity')->default(0);
            $table->integer('happiness_effect')->default(0);
            $table->integer('tile_width')->default(1);
            $table->integer('tile_height')->default(1);
        });

        $this->createUnlessExists('placed_buildings', function (Blueprint $table) {
            $table->increments('id');
            $table->unsignedInteger('city_id');
            $table->integer('tile_x');
            $table->integer('tile_y');
            $table->unsignedInteger('building_type_id');
            $table->tinyInteger('level')->default(1);
            $table->smallInteger('rotation')->default(0);
            $table->dateTime('created_at')->useCurrent();
            $table->unique(['city_id', 'tile_x', 'tile_y']);
            $table->foreign('city_id')->references('id')->on('cities')->cascadeOnDelete();
            $table->foreign('building_type_id')->references('id')->on('building_types');
        });

        $this->createUnlessExists('game_config', function (Blueprint $table) {
            $table->string('config_key', 64)->primary();
            $table->string('config_value');
        });
    }

    // There is no down(): rolling back would delete every player's city.

    private function createUnlessExists(string $table, Closure $definition): void
    {
        if (! Schema::hasTable($table)) {
            Schema::create($table, $definition);
        }
    }
};
