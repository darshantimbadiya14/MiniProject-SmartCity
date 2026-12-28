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
}
