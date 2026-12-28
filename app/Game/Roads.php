<?php

namespace App\Game;

/** What each kind of road is: how wide, how much it carries, how fast it flows. */
final class Roads
{
    /** Lanes in both directions together. */
    public const LANES = ['road' => 2, 'road_4lane' => 4, 'road_6lane' => 6];

    /** Building over water costs this many times the price on land. */
    public const BRIDGE_FACTOR = 4;

    /** Trips a tile can carry each tick before it starts to jam. */
    private const CAPACITY = [2 => 120, 4 => 280, 6 => 520];

    private const SPEED = [2 => 1.0, 4 => 1.3, 6 => 1.7];

    /** Share of the capacity left where three or more roads meet. */
    private const JUNCTION = 0.8;

    public static function lanes(string $key): int
    {
        return self::LANES[$key] ?? 2;
    }

    public static function capacity(int $lanes, bool $junction = false): float
    {
        return self::CAPACITY[$lanes] * ($junction ? self::JUNCTION : 1);
    }

    /** Time to cross one tile of empty road. */
    public static function crossing(int $lanes): float
    {
        return 1 / self::SPEED[$lanes];
    }

    public static function price(float $cost, int $x, int $y): float
    {
        return Land::isWater($x, $y) ? $cost * self::BRIDGE_FACTOR : $cost;
    }
}
