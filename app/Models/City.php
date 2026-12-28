<?php

namespace App\Models;

use App\Game\Footprint;
use App\Game\Land;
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

    /**
     * The square of map worth drawing: all the land, or the busiest part of it when
     * the city has outposts too far away to share one picture.
     *
     * @return array{x: int, y: int, size: int, water: list<array{x: int, y: int, length: int}>}
     */
    public function plan(): array
    {
        $span = function (string $axis): array {
            $values = $this->tiles->pluck($axis)->sort()->values();
            $middle = $values->get(intdiv($values->count(), 2), Land::START);
            $near = $values->filter(fn (int $v) => abs($v - $middle) <= 60);

            return [$near->min() ?? $middle, $near->max() ?? $middle];
        };
        [$left, $right] = $span('tile_x');
        [$top, $bottom] = $span('tile_y');
        $size = max(20, $right - $left + 5, $bottom - $top + 5);
        $x = intdiv($left + $right + 1 - $size, 2);
        $y = intdiv($top + $bottom + 1 - $size, 2);

        // Runs of water along each row, so a river is dozens of shapes, not thousands.
        $water = [];
        for ($row = $y; $row < $y + $size; $row++) {
            $start = null;
            for ($column = $x; $column <= $x + $size; $column++) {
                $wet = $column < $x + $size && Land::isWater($column, $row);
                if ($wet) {
                    $start ??= $column;
                } elseif ($start !== null) {
                    $water[] = ['x' => $start, 'y' => $row, 'length' => $column - $start];
                    $start = null;
                }
            }
        }

        return ['x' => $x, 'y' => $y, 'size' => $size, 'water' => $water];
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
