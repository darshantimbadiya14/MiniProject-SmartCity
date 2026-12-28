<?php

namespace App\Services;

use App\Game\Footprint;
use App\Game\Roads;
use App\Game\Traffic;
use App\Models\City;
use App\Models\PlacedBuilding;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/** Turns a city's structures into roads, homes and destinations for the model. */
class TrafficService
{
    /** Pull of places people visit rather than work in, next to income for the rest. */
    private const VISITS = ['service' => 45, 'other' => 25];

    /**
     * @param  Collection<int, PlacedBuilding>  $buildings
     * @return array{flow: int, trips: int, stranded: int, congested: int, loads: array<string, int>, unserved: array<int, true>}
     */
    public function measure(City $city, Collection $buildings, int $population): array
    {
        // Small changes in population barely move the queues, so they are ignored.
        $step = max(1, intdiv($population, 40));
        $population = intdiv($population, $step) * $step;
        $signature = md5($population.'|'.$buildings->map(
            fn (PlacedBuilding $b) => "{$b->tile_x},{$b->tile_y},{$b->building_type_id},{$b->level},{$b->rotation}"
        )->sort()->implode('|').'|'.$buildings->unique('building_type_id')->map(
            fn (PlacedBuilding $b) => $b->type->income.'/'.$b->type->capacity
        )->implode('|'));

        $known = Cache::get("traffic:{$city->id}");
        if (($known['signature'] ?? null) === $signature) {
            return $known['result'];
        }

        $result = $this->simulate($buildings, $population);
        Cache::put("traffic:{$city->id}", ['signature' => $signature, 'result' => $result], 3600);

        return $result;
    }

    private function simulate(Collection $buildings, int $population): array
    {
        $roads = [];
        $capacity = 0;
        foreach ($buildings as $building) {
            if ($building->type->category === 'road') {
                $roads[Footprint::key($building->tile_x, $building->tile_y)] = Roads::lanes($building->type->model_key);
            } elseif ($building->type->category === 'residential') {
                $capacity += $building->stats()['capacity'];
            }
        }

        $places = [];
        $unserved = [];
        foreach ($buildings as $building) {
            $category = $building->type->category;
            if ($category === 'road') {
                continue;
            }

            $tiles = array_map(fn (array $t) => Footprint::key($t['x'], $t['y']), $building->footprint());
            if (Traffic::access($tiles, $roads) === []) {
                $unserved[$building->id] = true;
            }

            $stats = $building->stats();
            $places[] = [
                'tiles' => $tiles,
                'trips' => $category === 'residential' && $capacity > 0
                    ? Traffic::trips($population * $stats['capacity'] / $capacity) : 0.0,
                'pull' => $category === 'residential' ? 0.0
                    : max($stats['income'], (self::VISITS[$category] ?? 0) * $building->level),
            ];
        }

        return Traffic::simulate($roads, $places) + ['unserved' => $unserved];
    }
}
