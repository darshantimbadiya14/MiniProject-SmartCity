<?php

namespace App\Services;

use App\Exceptions\GameException;
use App\Game\Footprint;
use App\Game\Levels;
use App\Models\BuildingType;
use App\Models\City;
use App\Models\GameConfig;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Every move that changes the map. Each one runs in a transaction with the city
 * row locked, so prices and tiles are checked against the state being written.
 */
class BuildService
{
    public function place(City $city, BuildingType $type, int $x, int $y, int $rotation): array
    {
        return $this->locked($city, function (City $city) use ($type, $x, $y, $rotation) {
            $gridSize = (int) GameConfig::values()['grid_size'];
            $territory = $city->territory();
            $occupied = $city->occupied();

            foreach (Footprint::tiles($x, $y, $type->tile_width, $type->tile_height, $rotation) as $tile) {
                $key = Footprint::key($tile['x'], $tile['y']);

                if (! $this->inGrid($tile['x'], $tile['y'], $gridSize)) {
                    throw new GameException('This building does not fit within the grid here.');
                }
                if (! isset($territory[$key])) {
                    throw new GameException('Unlock this land first.');
                }
                if (isset($occupied[$key])) {
                    throw new GameException('This tile already has a building.', 409);
                }
            }

            $this->spend($city, $type->cost, 'Not enough budget to place this building.');

            $building = $city->buildings()->create([
                'tile_x' => $x, 'tile_y' => $y, 'building_type_id' => $type->id, 'rotation' => $rotation,
            ]);

            return ['building' => $building->setRelation('type', $type)->toGame()];
        });
    }

    public function upgrade(City $city, int $x, int $y): array
    {
        return $this->locked($city, function (City $city) use ($x, $y) {
            $building = $city->occupied()[Footprint::key($x, $y)]
                ?? throw new GameException('There is no building on this tile.', 404);
            $type = $building->type;

            if (! Levels::isUpgradable($type->category)) {
                throw new GameException('Roads cannot be upgraded. Place a wider road instead.');
            }

            $cost = Levels::upgradeCost($type->cost, $building->level)
                ?? throw new GameException($type->name.' is already at its maximum level.', 409);

            $this->spend($city, $cost, 'Not enough budget to upgrade this building.');
            $building->update(['level' => Levels::clamp($building->level) + 1]);

            return ['building' => $building->toGame(), 'cost' => $cost];
        });
    }

    /** Demolishes whatever stands on the tiles. Large structures go whole. */
    public function demolish(City $city, array $tiles, string $emptyMessage): array
    {
        return $this->locked($city, function (City $city) use ($tiles, $emptyMessage) {
            $occupied = $city->occupied();
            $targets = [];

            foreach ($tiles as $tile) {
                if ($building = $occupied[Footprint::key($tile['x'], $tile['y'])] ?? null) {
                    $targets[$building->id] = $building;
                }
            }

            if ($targets === []) {
                throw new GameException($emptyMessage, 404);
            }

            $refund = 0.0;
            $removed = [];
            foreach ($targets as $building) {
                $refund += Levels::refund($building->type->cost, $building->level);
                $removed[] = $building->toGame();
            }

            $city->buildings()->whereKey(array_keys($targets))->delete();
            $city->budget += $refund;
            $city->save();

            return ['removed' => $removed, 'removed_count' => count($removed), 'refund' => $refund];
        });
    }

    /** Lays as much road over the area as the budget allows. */
    public function pave(City $city, BuildingType $type, array $tiles, int $rotation): array
    {
        if ($type->category !== 'road' || $type->tile_width !== 1 || $type->tile_height !== 1) {
            throw new GameException('Only roads can be drawn across an area.');
        }

        return $this->locked($city, function (City $city) use ($type, $tiles, $rotation) {
            $territory = $city->territory();
            $occupied = $city->occupied();
            $free = [];
            $lockedCount = 0;

            foreach ($tiles as $tile) {
                $key = Footprint::key($tile['x'], $tile['y']);
                if (! isset($territory[$key])) {
                    $lockedCount++;
                } elseif (! isset($occupied[$key])) {
                    $free[] = $tile;
                }
            }

            if ($free === []) {
                throw new GameException($lockedCount === count($tiles)
                    ? 'Unlock this land before building roads on it.'
                    : 'Every tile in this selection is already built on.');
            }

            $free = $this->affordable($city, $free, $type->cost, 'Not enough budget to build any road here.');
            $total = $type->cost * count($free);
            $this->spend($city, $total, 'Not enough budget to build this road.');

            $placed = $city->buildings()->createMany(array_map(fn (array $tile) => [
                'tile_x' => $tile['x'], 'tile_y' => $tile['y'],
                'building_type_id' => $type->id, 'rotation' => $rotation,
            ], $free));

            return [
                'placed' => $placed->map(fn ($road) => $road->setRelation('type', $type)->toGame())->all(),
                'placed_count' => count($free),
                'skipped_count' => count($tiles) - count($free),
                'total_cost' => $total,
            ];
        });
    }

    public function unlock(City $city, int $x, int $y): array
    {
        return $this->locked($city, function (City $city) use ($x, $y) {
            $config = GameConfig::values();
            $territory = $city->territory();

            if (! $this->inGrid($x, $y, (int) $config['grid_size'])) {
                throw new GameException('Tile coordinates are out of range.');
            }
            if (isset($territory[Footprint::key($x, $y)])) {
                throw new GameException('This tile is already unlocked.', 409);
            }
            if (! Footprint::touches($x, $y, $territory)) {
                throw new GameException('Unlock land next to your existing city first.');
            }

            $this->spend($city, (float) $config['tile_unlock_cost'], 'Not enough budget to unlock this tile.');
            $city->tiles()->create(['tile_x' => $x, 'tile_y' => $y]);

            return ['tile' => ['x' => $x, 'y' => $y]];
        });
    }

    /** Buys as much of the area as is reachable and affordable. */
    public function unlockArea(City $city, array $tiles): array
    {
        return $this->locked($city, function (City $city) use ($tiles) {
            $price = (float) GameConfig::values()['tile_unlock_cost'];
            $reachable = Footprint::reachable($tiles, $city->territory());

            if ($reachable === []) {
                throw new GameException('None of the selected tiles touch your city. Select land next to what you already own.');
            }

            $bought = $this->affordable($city, $reachable, $price, 'Not enough budget to unlock any of these tiles.');
            $total = $price * count($bought);
            $this->spend($city, $total, 'Not enough budget to unlock these tiles.');
            $city->tiles()->createMany(array_map(fn ($t) => ['tile_x' => $t['x'], 'tile_y' => $t['y']], $bought));

            return [
                'unlocked' => $bought,
                'unlocked_count' => count($bought),
                'skipped_count' => count($tiles) - count($bought),
                'total_cost' => $total,
            ];
        });
    }

    /** @param Closure(City): array $move */
    private function locked(City $city, Closure $move): array
    {
        return DB::transaction(function () use ($city, $move) {
            $city = City::query()->whereKey($city->id)->lockForUpdate()->firstOrFail();
            $result = $move($city);

            return ['budget' => $city->budget, 'population' => $city->population] + $result;
        });
    }

    private function spend(City $city, float $cost, string $refusal): void
    {
        if ($city->budget < $cost) {
            throw new GameException($refusal);
        }

        $city->budget = round($city->budget - $cost, 2);
        $city->save();
    }

    private function affordable(City $city, array $tiles, float $price, string $refusal): array
    {
        $count = $price > 0 ? (int) floor($city->budget / $price) : count($tiles);

        if ($count <= 0) {
            throw new GameException($refusal);
        }

        return array_slice($tiles, 0, $count);
    }

    private function inGrid(int $x, int $y, int $gridSize): bool
    {
        return $x >= 0 && $x < $gridSize && $y >= 0 && $y < $gridSize;
    }
}
