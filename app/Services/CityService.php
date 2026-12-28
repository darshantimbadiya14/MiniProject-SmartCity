<?php

namespace App\Services;

use App\Game\Economy;
use App\Game\Land;
use App\Game\Levels;
use App\Game\Roads;
use App\Game\Traffic;
use App\Models\City;
use App\Models\GameConfig;
use App\Models\PlacedBuilding;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class CityService
{
    /**
     * Shortest real time that counts as progress. The game refreshes after every
     * move, and without this each refresh would move in an extra resident.
     */
    private const MIN_TICK_SECONDS = 5;

    public function __construct(private readonly TrafficService $traffic) {}

    /** The player's city, founded on the spot if they do not have one yet. */
    public function cityFor(User $user): City
    {
        return $user->city()->first() ?? $this->found($user);
    }

    public function found(User $user, string $name = 'My City'): City
    {
        $config = GameConfig::values();

        return DB::transaction(function () use ($user, $name, $config) {
            // Two tabs opening at once must not both found a city.
            User::query()->whereKey($user->id)->lockForUpdate()->first();

            if ($existing = $user->city()->first()) {
                return $existing;
            }

            $city = $user->city()->create([
                'name' => $name,
                'budget' => (float) $config['starting_budget'],
                'tax_rate' => Economy::clampTax((float) $config['tax_rate']),
                'population' => 0,
                'happiness' => (int) $config['happiness_base'],
                'score' => 0,
                'last_ticked_at' => now(),
            ]);

            $radius = (int) $config['starting_unlock_radius'];
            $tiles = [];

            for ($x = Land::START - $radius; $x <= Land::START + $radius; $x++) {
                for ($y = Land::START - $radius; $y <= Land::START + $radius; $y++) {
                    $tiles[] = ['tile_x' => $x, 'tile_y' => $y];
                }
            }

            $city->tiles()->createMany($tiles);

            return $city;
        });
    }

    /** Applies the time that has passed since the last visit, then saves. */
    public function tick(City $city): City
    {
        $config = GameConfig::values();

        return DB::transaction(function () use ($city, $config) {
            $city = City::query()->whereKey($city->id)->lockForUpdate()->firstOrFail();
            $totals = $this->totals($city, (int) $config['happiness_base']);

            $elapsed = max(0, (int) $city->last_ticked_at->diffInSeconds(now()));
            $interval = (float) $config['tick_interval_seconds'];
            $advance = $elapsed >= self::MIN_TICK_SECONDS;
            $ticks = $advance && $interval > 0 ? min($elapsed / $interval, Economy::MAX_OFFLINE_TICKS) : 0.0;

            $before = $city->population;
            $target = Economy::targetPopulation($totals['capacity'], $city->tax_rate, $totals['happiness']);

            // Nobody can live in housing that no longer exists.
            $after = min(Economy::settlePopulation($before, $target, $ticks), $totals['capacity']);

            // Taxed on the average, so a big migration is not over- or under-charged.
            $tax = Economy::taxRevenue((int) round(($before + $after) / 2), $city->tax_rate);
            $profit = ($totals['income'] + $tax - $totals['upkeep']) * $ticks;

            $city->budget = max(0, round($city->budget + $profit, 2));
            $city->population = $after;
            $city->happiness = $totals['happiness'];
            $city->score = $this->score($totals, $after)['total'];

            if ($advance) {
                $city->last_ticked_at = now();
            }

            $city->save();

            return $city;
        });
    }

    /** A city's finances as they stand, without moving time forward. */
    public function economy(City $city, ?Collection $buildings = null): array
    {
        $config = GameConfig::values();
        $totals = $this->totals($city, (int) $config['happiness_base'], $buildings);
        $tax = Economy::taxRevenue($city->population, $city->tax_rate);
        $score = $this->score($totals, $city->population);

        return [
            'tax_rate' => Economy::clampTax($city->tax_rate),
            'tax_rate_min' => Economy::TAX_MIN,
            'tax_rate_max' => Economy::TAX_MAX,
            'tax_label' => Economy::taxLabel($city->tax_rate),
            'housing_capacity' => $totals['capacity'],
            'population_target' => Economy::targetPopulation($totals['capacity'], $city->tax_rate, $totals['happiness']),
            'occupancy' => round(Economy::targetOccupancy($city->tax_rate, $totals['happiness']), 4),
            'building_income' => round($totals['income'], 2),
            'tax_revenue' => round($tax, 2),
            'upkeep' => round($totals['upkeep'], 2),
            'net_per_tick' => round($totals['income'] + $tax - $totals['upkeep'], 2),
            'tick_interval_seconds' => (float) $config['tick_interval_seconds'],
            'score_parts' => $score['parts'],
            'traffic' => [
                'flow' => $totals['traffic']['flow'],
                'trips' => $totals['traffic']['trips'],
                'stranded' => $totals['traffic']['stranded'],
                'congested' => $totals['traffic']['congested'],
                'happiness_cost' => $totals['mood_cost'],
                'income_cost' => round($totals['potential'] - $totals['income'], 2),
                'unserved' => $totals['unserved'],
            ],
        ];
    }

    /** Everything the game client needs to draw the city. */
    public function state(City $city): array
    {
        $config = GameConfig::values();

        $buildings = $city->buildings()->with('type')->get();
        $traffic = $this->traffic->measure($city, $buildings, $city->population);

        return [
            'city' => $this->summary($city),
            'economy' => $this->economy($city, $buildings),
            'unlocked_tiles' => $city->tiles()->get()->map(fn ($t) => ['x' => $t->tile_x, 'y' => $t->tile_y])->all(),
            'placed_buildings' => $buildings->map->toGame()->all(),
            // An object even when empty, so the client can always look tiles up.
            'traffic_loads' => (object) $traffic['loads'],
            'tile_unlock_cost' => (float) $config['tile_unlock_cost'],
            'bridge_factor' => Roads::BRIDGE_FACTOR,
            'max_building_level' => Levels::MAX,
        ];
    }

    public function summary(City $city): array
    {
        return [
            'id' => $city->id,
            'name' => $city->name,
            'rank' => $city->rank(),
            'budget' => $city->budget,
            'population' => $city->population,
            'happiness' => $city->happiness,
            'score' => $city->score,
            'tax_rate' => $city->tax_rate,
        ];
    }

    /** @param  Collection<int, PlacedBuilding>|null  $buildings  when they are already loaded */
    private function totals(City $city, int $happinessBase, ?Collection $buildings = null): array
    {
        $buildings ??= $city->buildings()->with('type')->get();
        $traffic = $this->traffic->measure($city, $buildings, $city->population);
        $totals = ['income' => 0.0, 'potential' => 0.0, 'upkeep' => 0.0, 'capacity' => 0, 'parks' => 0, 'count' => $buildings->count()];
        $happiness = $happinessBase;
        $unserved = 0;

        foreach ($buildings as $building) {
            $stats = $building->stats();
            $onRoad = ! isset($traffic['unserved'][$building->id]);
            $totals['potential'] += $stats['income'];
            $totals['income'] += $stats['income'] * Traffic::incomeShare($traffic['flow'], $onRoad);
            $totals['upkeep'] += $stats['upkeep'];
            $happiness += $stats['happiness'];
            $unserved += $stats['income'] > 0 && ! $onRoad ? 1 : 0;

            if ($building->type->category === 'residential') {
                $totals['capacity'] += $stats['capacity'];
            }
            if ($building->type->code === 'park') {
                $totals['parks']++;
            }
        }

        $moodCost = Traffic::moodCost($traffic['flow']);

        return $totals + [
            'traffic' => $traffic,
            'mood_cost' => $moodCost,
            'unserved' => $unserved,
            'happiness' => max(0, min(100, $happiness - $moodCost)),
        ];
    }

    /** Five measures out of 100, weighted into a score out of 1000. */
    private function score(array $totals, int $population): array
    {
        $parts = [
            'infrastructure' => min(100, $totals['count'] * 4),
            'population' => min(100, $population / 3),
            'economy' => min(100, $totals['income'] / 8),
            'environment' => min(100, $totals['parks'] * 20),
            'happiness' => $totals['happiness'],
        ];

        $weighted = $parts['infrastructure'] * 0.30
            + $parts['population'] * 0.20
            + $parts['economy'] * 0.25
            + $parts['environment'] * 0.10
            + $parts['happiness'] * 0.15;

        return [
            'total' => max(0, min(1000, (int) round($weighted * 10))),
            'parts' => array_map(fn ($part) => (int) round($part), $parts),
        ];
    }
}
