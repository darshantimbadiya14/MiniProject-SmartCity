<?php

namespace App\Services;

use App\Exceptions\GameException;
use App\Game\Footprint;
use App\Game\Land;
use App\Game\Levels;
use App\Game\Roads;
use App\Models\BuildingType;
use App\Models\City;
use App\Models\GameConfig;
use Closure;
use Illuminate\Support\Facades\DB;

/**
 * Every move that changes the map. Each one runs in a transaction with the city
 * row locked, so prices and tiles are checked against the state being written.
 *
 * Land can be bought anywhere. Building on land the city does not own yet buys
 * it in the same move.
 */
class BuildService
{
    public function place(City $city, BuildingType $type, int $x, int $y, int $rotation): array
    {
        return $this->locked($city, function (City $city) use ($type, $x, $y, $rotation) {
            $territory = $city->territory();
            $occupied = $city->occupied();
            $isRoad = $type->category === 'road';
            $land = [];

            foreach (Footprint::tiles($x, $y, $type->tile_width, $type->tile_height, $rotation) as $tile) {
                $key = Footprint::key($tile['x'], $tile['y']);

                if (isset($occupied[$key])) {
                    throw new GameException('This tile already has a building.', 409);
                }
                if (! $isRoad && Land::isWater($tile['x'], $tile['y'])) {
                    throw new GameException('Only roads can cross the river.');
                }
                if (! isset($territory[$key])) {
                    $land[] = $tile;
                }
            }

            $cost = ($isRoad ? Roads::price($type->cost, $x, $y) : $type->cost) + $this->landPrice() * count($land);
            $this->spend($city, $cost, 'Not enough budget to place this building.');
            $this->addLand($city, $land);

            $building = $city->buildings()->create([
                'tile_x' => $x, 'tile_y' => $y, 'building_type_id' => $type->id, 'rotation' => $rotation,
            ]);

            return ['building' => $building->setRelation('type', $type)->toGame(), 'unlocked' => $land, 'total_cost' => $cost];
        });
    }

    /** One level up for a building, one size wider for a road. */
    public function upgrade(City $city, int $x, int $y): array
    {
        return $this->locked($city, function (City $city) use ($x, $y) {
            $building = $city->occupied()[Footprint::key($x, $y)]
                ?? throw new GameException('There is no building on this tile.', 404);
            $type = $building->type;

            if ($type->category === 'road') {
                $wider = $type->widerRoad() ?? throw new GameException('This is already the widest road.', 409);
                $cost = $building->wideningCost($wider);
                $this->spend($city, $cost, 'Not enough budget to widen this road.');
                $building->update(['building_type_id' => $wider->id]);
                $building->setRelation('type', $wider);

                return ['building' => $building->toGame(), 'cost' => $cost];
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
                $refund += $building->refund();
                $removed[] = $building->toGame();
            }

            $city->buildings()->whereKey(array_keys($targets))->delete();
            $city->budget += $refund;
            $city->save();

            return ['removed' => $removed, 'removed_count' => count($removed), 'refund' => $refund];
        });
    }

    /**
     * Lays road along the tiles, in order, for as long as the money lasts. Land is
     * bought where needed, bridges go over water, and narrower roads are widened
     * for the difference in price.
     */
    public function pave(City $city, BuildingType $type, array $tiles, int $rotation): array
    {
        if ($type->category !== 'road' || $type->tile_width !== 1 || $type->tile_height !== 1) {
            throw new GameException('Only roads can be drawn across an area.');
        }

        return $this->locked($city, function (City $city) use ($type, $tiles, $rotation) {
            $territory = $city->territory();
            $occupied = $city->occupied();
            $landPrice = $this->landPrice();
            $total = 0.0;
            $wanted = 0;
            $new = $land = $widen = [];

            foreach ($tiles as $tile) {
                $key = Footprint::key($tile['x'], $tile['y']);
                $standing = $occupied[$key] ?? null;

                if ($standing && ($standing->type->category !== 'road' || $standing->type->lanes() >= $type->lanes())) {
                    continue;
                }

                $wanted++;
                $owned = isset($territory[$key]);
                $cost = $standing ? $standing->wideningCost($type)
                    : Roads::price($type->cost, $tile['x'], $tile['y']) + ($owned ? 0 : $landPrice);
                if ($total + $cost > $city->budget) {
                    break; // a road with holes in it is no use, so stop here
                }

                $total += $cost;
                if ($standing) {
                    $widen[$standing->id] = $standing;
                } else {
                    $new[] = $tile;
                    if (! $owned) {
                        $land[] = $tile;
                    }
                }
            }

            if ($wanted === 0) {
                throw new GameException('Every tile in this selection is already built on.');
            }
            if ($new === [] && $widen === []) {
                throw new GameException('Not enough budget to build any road here.');
            }

            $this->spend($city, $total, 'Not enough budget to build this road.');
            $this->addLand($city, $land);
            $city->buildings()->whereKey(array_keys($widen))->update(['building_type_id' => $type->id]);

            $rows = array_map(fn (array $tile) => [
                'city_id' => $city->id, 'tile_x' => $tile['x'], 'tile_y' => $tile['y'],
                'building_type_id' => $type->id, 'rotation' => $rotation,
            ], $new);
            foreach (array_chunk($rows, 200) as $chunk) {
                DB::table('placed_buildings')->insert($chunk);
            }

            $placed = collect($rows)->map(fn (array $row) => $city->buildings()->make($row))
                ->concat(collect($widen)->each->fill(['building_type_id' => $type->id]));

            return [
                'placed' => $placed->map(fn ($road) => $road->setRelation('type', $type)->toGame())->all(),
                'unlocked' => $land,
                'built_count' => count($new),
                'widened_count' => count($widen),
                'placed_count' => count($placed),
                'skipped_count' => count($tiles) - count($placed),
                'total_cost' => $total,
            ];
        });
    }

    public function unlock(City $city, int $x, int $y): array
    {
        return $this->locked($city, function (City $city) use ($x, $y) {
            if ($city->tiles()->where(['tile_x' => $x, 'tile_y' => $y])->exists()) {
                throw new GameException('This tile is already unlocked.', 409);
            }

            $tile = ['x' => $x, 'y' => $y];
            $this->spend($city, $this->landPrice(), 'Not enough budget to unlock this tile.');
            $this->addLand($city, [$tile]);

            return ['tile' => $tile];
        });
    }

    /** Buys as much of the area as the budget allows. */
    public function unlockArea(City $city, array $tiles): array
    {
        return $this->locked($city, function (City $city) use ($tiles) {
            $territory = $city->territory();
            $free = array_values(array_filter($tiles, fn (array $t) => ! isset($territory[Footprint::key($t['x'], $t['y'])])));

            if ($free === []) {
                throw new GameException('You already own all of this land.');
            }

            $price = $this->landPrice();
            $count = $price > 0 ? (int) floor($city->budget / $price) : count($free);
            if ($count <= 0) {
                throw new GameException('Not enough budget to unlock any of these tiles.');
            }

            $bought = array_slice($free, 0, $count);
            $total = $price * count($bought);
            $this->spend($city, $total, 'Not enough budget to unlock these tiles.');
            $this->addLand($city, $bought);

            return [
                'unlocked' => $bought,
                'unlocked_count' => count($bought),
                'skipped_count' => count($free) - count($bought),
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

    private function landPrice(): float
    {
        return (float) GameConfig::values()['tile_unlock_cost'];
    }

    /** @param list<array{x: int, y: int}> $tiles */
    private function addLand(City $city, array $tiles): void
    {
        foreach (array_chunk($tiles, 200) as $chunk) {
            DB::table('city_tiles')->insert(array_map(fn (array $tile) => [
                'city_id' => $city->id, 'tile_x' => $tile['x'], 'tile_y' => $tile['y'],
            ], $chunk));
        }
    }
}
