<?php

namespace App\Game;

/**
 * The lie of the land. There is no map: rivers come from a formula, so the world
 * goes on for ever in every direction and is the same for every player.
 *
 * public/js/game/world/shape.js has the same formula for drawing. Only whole
 * numbers and + - * / sqrt are used, so both languages agree to the last bit.
 */
final class Land
{
    /** Furthest tile the game accepts, to keep coordinates sensible. */
    public const LIMIT = 1000000;

    /** The middle of the free land every new city starts with. */
    public const START = 10;

    /** A tile whose centre is closer than this to the middle of a river is water. */
    public const RIVER_REACH = 2.3;

    private const PRIME = 10007;

    private const OFFSET_X = 117;

    private const OFFSET_Y = 546;

    public static function isWater(int $x, int $y): bool
    {
        return self::riverDistance($x, $y) < self::RIVER_REACH;
    }

    /** Rough distance, in tiles, from a point to the middle of the nearest river. */
    public static function riverDistance(float $x, float $y): float
    {
        $x += self::OFFSET_X;
        $y += self::OFFSET_Y;
        [$a, $ax, $ay] = self::noise($x / 46, $y / 46, 0);
        [$b, $bx, $by] = self::noise($x / 17, $y / 17, 5000);

        $value = $a + 0.35 * $b;
        $dx = $ax / 46 + 0.35 * $bx / 17;
        $dy = $ay / 46 + 0.35 * $by / 17;

        return abs($value) / max(0.012, sqrt($dx * $dx + $dy * $dy));
    }

    /** Smooth noise between -1 and 1, with its slope: [value, d/dx, d/dy]. */
    private static function noise(float $x, float $y, int $seed): array
    {
        $ix = (int) floor($x);
        $iy = (int) floor($y);
        $fx = $x - $ix;
        $fy = $y - $iy;
        $u = $fx * $fx * $fx * ($fx * ($fx * 6 - 15) + 10);
        $v = $fy * $fy * $fy * ($fy * ($fy * 6 - 15) + 10);
        $du = 30 * $fx * $fx * ($fx * ($fx - 2) + 1);
        $dv = 30 * $fy * $fy * ($fy * ($fy - 2) + 1);

        $a = self::lattice($ix, $iy, $seed);
        $b = self::lattice($ix + 1, $iy, $seed);
        $c = self::lattice($ix, $iy + 1, $seed);
        $d = self::lattice($ix + 1, $iy + 1, $seed);
        $k1 = $b - $a;
        $k2 = $c - $a;
        $k3 = $a - $b - $c + $d;

        return [$a + $k1 * $u + $k2 * $v + $k3 * $u * $v, $du * ($k1 + $k3 * $v), $dv * ($k2 + $k3 * $u)];
    }

    /** A fixed, random-looking value between -1 and 1 for each whole point. */
    private static function lattice(int $x, int $y, int $seed): float
    {
        $n = ($x * 73 + $y * 179 + 1013 + $seed) % self::PRIME;
        $n = $n < 0 ? $n + self::PRIME : $n;
        $n = ($n * $n * 7 + $n * 131 + 17) % self::PRIME;
        $n = ($n * $n * 3 + $n * 4177 + 911) % self::PRIME;
        $n = ($n * $n * 11 + $n * 59 + 6353) % self::PRIME;

        return $n / 5003 - 1;
    }
}
