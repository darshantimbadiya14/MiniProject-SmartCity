<?php

namespace Tests\Unit;

use App\Game\Land;
use PHPUnit\Framework\TestCase;

class LandTest extends TestCase
{
    public function test_every_city_starts_on_dry_land_with_room_to_grow(): void
    {
        for ($x = -2; $x <= 21; $x++) {
            for ($y = -2; $y <= 21; $y++) {
                $this->assertFalse(Land::isWater($x, $y), "{$x},{$y} is under water");
            }
        }
    }

    public function test_there_are_rivers_in_every_direction_but_mostly_land(): void
    {
        foreach ([[-1, 0], [1, 0], [0, -1], [0, 1]] as [$dx, $dy]) {
            $wet = 0;
            for ($i = 1; $i <= 4000; $i++) {
                $wet += Land::isWater(10 + $dx * $i, 10 + $dy * $i) ? 1 : 0;
            }
            $this->assertGreaterThan(100, $wet);
            $this->assertLessThan(1200, $wet);
        }
    }

    /**
     * The client draws the river with its own copy of this formula. If this
     * fingerprint changes, shape.js must change with it, and every bridge that
     * players have built may end up on dry land.
     */
    public function test_the_rivers_have_not_moved(): void
    {
        $bits = '';
        for ($x = -150; $x < 150; $x += 3) {
            for ($y = -150; $y < 150; $y += 3) {
                $bits .= Land::isWater($x, $y) ? '1' : '0';
            }
        }

        $this->assertSame('ade841710c2210bd62cc0aea9414e64c', md5($bits));
    }
}
