<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class CityTile extends Model
{
    public $timestamps = false;

    protected $fillable = ['tile_x', 'tile_y'];

    protected function casts(): array
    {
        return ['tile_x' => 'integer', 'tile_y' => 'integer'];
    }
}
