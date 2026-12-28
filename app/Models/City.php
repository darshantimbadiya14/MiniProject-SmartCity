<?php

namespace App\Models;

use App\Game\Footprint;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class City extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['name', 'budget', 'tax_rate', 'population', 'happiness', 'score', 'last_ticked_at'];

    protected function casts(): array
    {
        return [
            'budget' => 'float',
            'tax_rate' => 'float',
            'population' => 'integer',
            'happiness' => 'integer',
            'score' => 'integer',
            'last_ticked_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function tiles(): HasMany
    {
        return $this->hasMany(CityTile::class);
    }

    public function buildings(): HasMany
    {
        return $this->hasMany(PlacedBuilding::class);
    }

    /** @return array<string, true> owned tiles keyed by "x,y" */
    public function territory(): array
    {
        return $this->tiles->mapWithKeys(
            fn (CityTile $tile) => [Footprint::key($tile->tile_x, $tile->tile_y) => true]
        )->all();
    }

    /** @return array<string, PlacedBuilding> every built-on tile, keyed by "x,y" */
    public function occupied(): array
    {
        $map = [];
        foreach ($this->buildings()->with('type')->get() as $building) {
            foreach ($building->footprint() as $tile) {
                $map[Footprint::key($tile['x'], $tile['y'])] = $building;
            }
        }

        return $map;
    }

    /** What the city has grown into, judged by its score. */
    public function rank(): string
    {
        return match (true) {
            $this->score >= 850 => 'Metropolis',
            $this->score >= 650 => 'City',
            $this->score >= 450 => 'Town',
            $this->score >= 250 => 'Village',
            default => 'Hamlet',
        };
    }
}
