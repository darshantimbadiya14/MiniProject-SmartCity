<?php

namespace Tests\Unit;

use App\Game\Economy;
use App\Game\Footprint;
use App\Game\Levels;
use PHPUnit\Framework\TestCase;

class RulesTest extends TestCase
{
    public function test_demolishing_refunds_exactly_what_was_paid(): void
    {
        $paid = 1000 + Levels::upgradeCost(1000, 1) + Levels::upgradeCost(1000, 2);

        $this->assertSame($paid, Levels::refund(1000, 3));
        $this->assertNull(Levels::upgradeCost(1000, 3));
    }

    public function test_negative_happiness_also_grows_with_level(): void
    {
        $this->assertSame(-8, Levels::happiness(-8, 1));
        $this->assertSame(-15, Levels::happiness(-8, 3));
    }

    public function test_higher_tax_fills_less_housing(): void
    {
        $this->assertGreaterThan(Economy::targetPopulation(100, 0.25, 60), Economy::targetPopulation(100, 0.05, 60));
    }

    public function test_population_reaches_its_target_and_stops(): void
    {
        $this->assertSame(100, Economy::settlePopulation(99, 100, 0.1));
        $this->assertSame(100, Economy::settlePopulation(100, 100, 50));
        $this->assertSame(40, Economy::settlePopulation(41, 40, 0.1));
    }

    public function test_a_quarter_turn_swaps_the_footprint(): void
    {
        $this->assertSame([['x' => 3, 'y' => 4], ['x' => 4, 'y' => 4]], Footprint::tiles(3, 4, 2, 1, 0));
        $this->assertSame([['x' => 3, 'y' => 4], ['x' => 3, 'y' => 5]], Footprint::tiles(3, 4, 2, 1, 90));
    }

    public function test_land_is_bought_outward_from_owned_tiles(): void
    {
        $order = Footprint::reachable([['x' => 3, 'y' => 0], ['x' => 1, 'y' => 0], ['x' => 2, 'y' => 0], ['x' => 9, 'y' => 9]], ['0,0' => true]);

        $this->assertSame([1, 2, 3], array_column($order, 'x'));
    }
}
