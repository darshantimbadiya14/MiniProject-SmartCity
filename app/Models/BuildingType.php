<?php

namespace App\Models;

use App\Game\Roads;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BuildingType extends Model
{
    /** @var array{0: ?self}|null the next wider road, once worked out */
    private ?array $wider = null;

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

    /** The next wider kind of road, or null if this is the widest. */
    public function widerRoad(): ?self
    {
        if ($this->category !== 'road') {
            return null;
        }

        // Asked for every road tile of a city, so the answer is kept.
        return ($this->wider ??= [self::where('category', 'road')->get()
            ->filter(fn (self $road) => $road->lanes() > $this->lanes())
            ->sortBy(fn (self $road) => $road->lanes())
            ->first()])[0];
    }

    public function lanes(): int
    {
        return Roads::lanes($this->model_key);
    }

    public function image(int $level = 1): string
    {
        return asset('img/buildings/'.$this->model_key.'-'.$level.'.webp');
    }
}
