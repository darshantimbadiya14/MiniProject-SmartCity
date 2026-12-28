<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BuildingType extends Model
{
    public const CATEGORIES = [
        'residential' => 'Homes',
        'commercial' => 'Business',
        'industrial' => 'Industry',
        'road' => 'Roads',
        'service' => 'Services',
        'other' => 'Leisure',
    ];

    public $timestamps = false;

    protected $fillable = ['cost', 'upkeep', 'income', 'capacity', 'happiness_effect'];

    protected function casts(): array
    {
        return [
            'cost' => 'float',
            'upkeep' => 'float',
            'income' => 'float',
            'capacity' => 'integer',
            'happiness_effect' => 'integer',
            'tile_width' => 'integer',
            'tile_height' => 'integer',
        ];
    }

    public function placed(): HasMany
    {
        return $this->hasMany(PlacedBuilding::class);
    }

    public function categoryLabel(): string
    {
        return self::CATEGORIES[$this->category] ?? ucfirst($this->category);
    }

    public function image(int $level = 1): string
    {
        return asset('img/buildings/'.$this->model_key.'-'.$level.'.webp');
    }
}
