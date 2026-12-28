<?php

namespace App\Models;

use App\Game\Footprint;
use App\Game\Levels;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlacedBuilding extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['tile_x', 'tile_y', 'building_type_id', 'level', 'rotation'];

    protected $attributes = ['level' => 1, 'rotation' => 0];

    protected function casts(): array
    {
        return [
            'tile_x' => 'integer',
            'tile_y' => 'integer',
            'building_type_id' => 'integer',
            'level' => 'integer',
            'rotation' => 'integer',
        ];
    }

    public function type(): BelongsTo
    {
        return $this->belongsTo(BuildingType::class, 'building_type_id');
    }

    /** @return list<array{x: int, y: int}> */
    public function footprint(): array
    {
        return Footprint::tiles(
            $this->tile_x, $this->tile_y, $this->type->tile_width, $this->type->tile_height, $this->rotation
        );
    }

    /** @return array{income: float, upkeep: float, capacity: int, happiness: int} */
    public function stats(?int $level = null): array
    {
        $level ??= $this->level;

        return [
            'income' => Levels::income($this->type->income, $level),
            'upkeep' => Levels::upkeep($this->type->upkeep, $level),
            'capacity' => Levels::capacity($this->type->capacity, $level),
            'happiness' => Levels::happiness($this->type->happiness_effect, $level),
        ];
    }

    /** What the game client needs to draw and describe this structure. */
    public function toGame(): array
    {
        $level = Levels::clamp($this->level);
        $upgradable = Levels::isUpgradable($this->type->category);
        $nextCost = $upgradable ? Levels::upgradeCost($this->type->cost, $level) : null;

        return [
            'tile_x' => $this->tile_x,
            'tile_y' => $this->tile_y,
            'building_type_id' => $this->building_type_id,
            'level' => $level,
            'rotation' => $this->rotation,
            'code' => $this->type->code,
            'model_key' => $this->type->model_key,
            'name' => $this->type->name,
            'category' => $this->type->category,
            'tile_width' => $this->type->tile_width,
            'tile_height' => $this->type->tile_height,
            'upgradable' => $upgradable,
            'next_upgrade_cost' => $nextCost,
            'refund_value' => Levels::refund($this->type->cost, $level),
            'stats' => $this->stats(),
            'next_stats' => $nextCost === null ? null : $this->stats($level + 1),
        ];
    }
}
