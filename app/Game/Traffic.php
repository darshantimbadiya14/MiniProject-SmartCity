<?php

namespace App\Game;

use SplPriorityQueue;

/**
 * Where everybody goes, and how badly it jams.
 *
 *   homes -> trips to workplaces, shops and services, nearer ones first
 *   trips -> the quickest route, counting the queues other trips cause
 *   load against capacity -> delay on every road tile
 *   delay -> "flow" from 0 to 100, which moves happiness and business income
 *
 * Routes are worked out in rounds: each sees the queues of the ones before, so
 * drivers spread over parallel streets and use a wide road when there is one.
 */
final class Traffic
{
    private const ROUNDS = 4;

    /** Homes that are close together leave as one group, to keep this quick. */
    private const MAX_ORIGINS = 24;

    /** Trips each resident makes in a tick. */
    private const TRIPS = 1.0;

    /** A place this many tiles further away is about a third as tempting. */
    private const REACH = 14.0;

    /** Happiness lost and income lost at a complete standstill. */
    private const MOOD_COST = 28;

    private const MOOD_COST_MAX = 20;

    private const INCOME_COST = 0.4;

    /** What a business earns without a road to its door. */
    public const NO_ROAD_INCOME = 0.75;

    /**
     * @param  array<string, int>  $roads  lanes keyed by "x,y"
     * @param  list<array{tiles: list<string>, trips: float, pull: float}>  $places
     * @return array{flow: int, trips: int, stranded: int, congested: int, loads: array<string, int>}
     */
    public static function simulate(array $roads, array $places): array
    {
        $keys = array_keys($roads);
        $index = array_flip($keys);
        $next = [];
        $capacity = [];
        $free = [];

        foreach ($keys as $i => $key) {
            $next[$i] = [];
            foreach (self::around($key) as $side) {
                if (isset($index[$side])) {
                    $next[$i][] = $index[$side];
                }
            }
            $capacity[$i] = Roads::capacity($roads[$key], count($next[$i]) > 2);
            $free[$i] = Roads::crossing($roads[$key]);
        }

        [$origins, $pulls, $stranded] = self::demand($places, $index);
        $load = array_fill(0, count($keys), 0.0);
        $spent = $ideal = 0.0;
        $moved = 0.0;

        if ($origins !== [] && $pulls !== []) {
            for ($round = 1; $round <= self::ROUNDS; $round++) {
                $cost = self::delays($load, $capacity, $free);
                $added = array_fill(0, count($keys), 0.0);
                foreach ($origins as $origin => $trips) {
                    self::send($origin, $trips, $pulls, $next, $cost, $added);
                }
                foreach ($added as $i => $amount) {
                    $load[$i] += ($amount - $load[$i]) / $round;
                }
            }

            $cost = self::delays($load, $capacity, $free);
            foreach ($origins as $origin => $trips) {
                $moved += self::reaches($origin, $pulls, $next) ? $trips : 0;
            }
            $stranded += array_sum($origins) - $moved;
            foreach ($load as $i => $amount) {
                $spent += $amount * $cost[$i];
                $ideal += $amount * $free[$i];
            }
        } else {
            $stranded += array_sum($origins);
        }

        $loads = [];
        $congested = 0;
        foreach ($load as $i => $amount) {
            if ($amount >= 0.5) {
                $loads[$keys[$i]] = $percent = (int) round($amount / $capacity[$i] * 100);
                $congested += $percent >= 100 ? 1 : 0;
            }
        }

        return [
            'flow' => $spent > 0 ? (int) round($ideal / $spent * 100) : 100,
            'trips' => (int) round($moved),
            'stranded' => (int) round($stranded),
            'congested' => $congested,
            'loads' => $loads,
        ];
    }

    public static function moodCost(int $flow): int
    {
        return min(self::MOOD_COST_MAX, (int) round((100 - $flow) / 100 * self::MOOD_COST));
    }

    /** How much of its income a business keeps when customers sit in traffic. */
    public static function incomeShare(int $flow, bool $onRoad): float
    {
        return $onRoad ? 1 - (100 - $flow) / 100 * self::INCOME_COST : self::NO_ROAD_INCOME;
    }

    /** Trips a resident makes, on top of how strongly a place attracts them. */
    public static function trips(float $residents): float
    {
        return $residents * self::TRIPS;
    }

    /** @return list<string> the four tiles beside "x,y" */
    public static function around(string $key): array
    {
        [$x, $y] = array_map('intval', explode(',', $key));

        return [$x.','.($y - 1), ($x + 1).','.$y, $x.','.($y + 1), ($x - 1).','.$y];
    }

    /**
     * The road tiles a structure opens onto.
     *
     * @param  list<string>  $tiles
     * @param  array<string, mixed>  $roads
     * @return list<string>
     */
    public static function access(array $tiles, array $roads): array
    {
        $doors = [];
        foreach ($tiles as $tile) {
            foreach (self::around($tile) as $side) {
                if (isset($roads[$side])) {
                    $doors[$side] = true;
                }
            }
        }

        return array_map('strval', array_keys($doors));
    }

    private static function demand(array $places, array $index): array
    {
        $origins = $pulls = [];
        $stranded = 0.0;

        foreach ($places as $place) {
            $doors = self::access($place['tiles'], $index);
            if ($doors === []) {
                $stranded += $place['trips'];

                continue;
            }
            foreach ($doors as $door) {
                $node = $index[$door];
                if ($place['trips'] > 0) {
                    $origins[$node] = ($origins[$node] ?? 0) + $place['trips'] / count($doors);
                }
                if ($place['pull'] > 0) {
                    $pulls[$node] = ($pulls[$node] ?? 0) + $place['pull'] / count($doors);
                }
            }
        }

        return [self::grouped($origins, array_keys($index)), $pulls, $stranded];
    }

    /** Merges neighbouring origins, on a coarser and coarser grid, until few are left. */
    private static function grouped(array $origins, array $keys): array
    {
        for ($size = 2; count($origins) > self::MAX_ORIGINS; $size *= 2) {
            $blocks = [];
            foreach ($origins as $node => $trips) {
                [$x, $y] = array_map('intval', explode(',', (string) $keys[$node]));
                $block = floor($x / $size).','.floor($y / $size);
                $blocks[$block][$node] = $trips;
            }
            $origins = [];
            foreach ($blocks as $members) {
                arsort($members);
                $origins[array_key_first($members)] = array_sum($members);
            }
            if ($size > 4096) {
                break;
            }
        }

        return $origins;
    }

    /** Queues grow slowly at first and then very fast once a road is full. */
    private static function delays(array $load, array $capacity, array $free): array
    {
        $cost = [];
        foreach ($load as $i => $amount) {
            $ratio = min(3.0, $amount / $capacity[$i]);
            $cost[$i] = $free[$i] * (1 + 0.55 * $ratio ** 4);
        }

        return $cost;
    }

    /** Quickest routes from one origin, then its trips shared out along them. */
    private static function send(int $origin, float $trips, array $pulls, array $next, array $cost, array &$added): void
    {
        $time = [$origin => 0.0];
        $from = [$origin => -1];
        $order = [];
        $done = [];
        $queue = new SplPriorityQueue;
        $queue->insert($origin, 0.0);

        while (! $queue->isEmpty()) {
            $node = $queue->extract();
            if (isset($done[$node])) {
                continue;
            }
            $done[$node] = true;
            $order[] = $node;
            foreach ($next[$node] as $other) {
                $arrive = $time[$node] + $cost[$other];
                if (! isset($done[$other]) && (! isset($time[$other]) || $arrive < $time[$other])) {
                    $time[$other] = $arrive;
                    $from[$other] = $node;
                    $queue->insert($other, -$arrive);
                }
            }
        }

        $weights = [];
        foreach ($pulls as $node => $pull) {
            if (isset($done[$node])) {
                $weights[$node] = $pull * exp(-$time[$node] / self::REACH);
            }
        }
        $total = array_sum($weights);
        if ($total <= 0) {
            return;
        }

        $through = [];
        foreach (array_reverse($order) as $node) {
            $passing = ($through[$node] ?? 0) + ($weights[$node] ?? 0) / $total * $trips;
            if ($passing > 0) {
                $added[$node] += $passing;
                if ($from[$node] >= 0) {
                    $through[$from[$node]] = ($through[$from[$node]] ?? 0) + $passing;
                }
            }
        }
    }

    private static function reaches(int $origin, array $pulls, array $next): bool
    {
        $seen = [$origin => true];
        $stack = [$origin];
        while ($stack !== []) {
            $node = array_pop($stack);
            if (isset($pulls[$node])) {
                return true;
            }
            foreach ($next[$node] as $other) {
                if (! isset($seen[$other])) {
                    $seen[$other] = true;
                    $stack[] = $other;
                }
            }
        }

        return false;
    }
}
