<?php

namespace App\Game;

/** Tile geometry shared by every action that touches the map. */
final class Footprint
{
    public const ROTATIONS = [0, 90, 180, 270];

    public static function key(int $x, int $y): string
    {
        return $x.','.$y;
    }

    /**
     * Tiles covered by a structure anchored at ($x, $y). Width and height swap
     * when it is rotated a quarter turn.
     *
     * @return list<array{x: int, y: int}>
     */
    public static function tiles(int $x, int $y, int $width, int $height, int $rotation): array
    {
        if ($rotation === 90 || $rotation === 270) {
            [$width, $height] = [$height, $width];
        }

        $tiles = [];
        for ($dx = 0; $dx < $width; $dx++) {
            for ($dy = 0; $dy < $height; $dy++) {
                $tiles[] = ['x' => $x + $dx, 'y' => $y + $dy];
            }
        }

        return $tiles;
    }

    /** @param array<string, mixed> $territory keyed by "x,y" */
    public static function touches(int $x, int $y, array $territory): bool
    {
        return isset($territory[self::key($x - 1, $y)])
            || isset($territory[self::key($x + 1, $y)])
            || isset($territory[self::key($x, $y - 1)])
            || isset($territory[self::key($x, $y + 1)]);
    }

    /**
     * The requested tiles that can be reached from owned land, in an order where
     * each one touches territory already reached. A partial purchase therefore
     * still leaves a connected city.
     *
     * @param  list<array{x: int, y: int}>  $requested
     * @param  array<string, mixed>  $owned
     * @return list<array{x: int, y: int}>
     */
    public static function reachable(array $requested, array $owned): array
    {
        $pending = [];
        foreach ($requested as $tile) {
            $key = self::key($tile['x'], $tile['y']);
            if (! isset($owned[$key])) {
                $pending[$key] = $tile;
            }
        }

        $ordered = [];
        do {
            $grew = false;
            foreach ($pending as $key => $tile) {
                if (self::touches($tile['x'], $tile['y'], $owned)) {
                    $ordered[] = $tile;
                    $owned[$key] = true;
                    unset($pending[$key]);
                    $grew = true;
                }
            }
        } while ($grew && $pending !== []);

        return $ordered;
    }
}
