<?php

namespace Tests\Unit;

use App\Game\Traffic;
use PHPUnit\Framework\TestCase;

class TrafficTest extends TestCase
{
    /** A straight street from "0,0" to "$length,0". */
    private function street(int $length, int $lanes, int $y = 0): array
    {
        $roads = [];
        for ($x = 0; $x <= $length; $x++) {
            $roads[$x.','.$y] = $lanes;
        }

        return $roads;
    }

    private function homes(string $tile, float $trips): array
    {
        return ['tiles' => [$tile], 'trips' => $trips, 'pull' => 0.0];
    }

    private function work(string $tile, float $pull = 100): array
    {
        return ['tiles' => [$tile], 'trips' => 0.0, 'pull' => $pull];
    }

    public function test_an_empty_city_flows_freely(): void
    {
        $this->assertSame(['flow' => 100, 'trips' => 0, 'stranded' => 0, 'congested' => 0, 'loads' => []], Traffic::simulate([], []));
        $this->assertSame(100, Traffic::simulate($this->street(5, 2), [$this->homes('0,1', 0)])['flow']);
    }

    public function test_every_trip_reaches_the_far_end(): void
    {
        $result = Traffic::simulate($this->street(9, 2), [$this->homes('0,1', 60), $this->work('9,1')]);

        $this->assertSame(60, $result['trips']);
        $this->assertSame(50, $result['loads']['5,0']);
        $this->assertGreaterThan(90, $result['flow']);
    }

    public function test_more_lanes_always_flow_better(): void
    {
        $flow = array_map(fn (int $lanes) => Traffic::simulate(
            $this->street(9, $lanes), [$this->homes('0,1', 260), $this->work('9,1')]
        )['flow'], [2, 4, 6]);

        $this->assertLessThan(20, $flow[0]);
        $this->assertGreaterThan($flow[0], $flow[1]);
        $this->assertGreaterThan($flow[1], $flow[2]);
        $this->assertGreaterThan(90, $flow[2]);
    }

    public function test_drivers_spread_over_a_second_street(): void
    {
        $ladder = $this->street(9, 2) + $this->street(9, 2, 3) + ['0,1' => 2, '0,2' => 2, '9,1' => 2, '9,2' => 2];
        $places = [$this->homes('-1,0', 200), $this->work('10,0')];

        $one = Traffic::simulate($this->street(9, 2), $places);
        $two = Traffic::simulate($ladder, $places);

        $this->assertGreaterThan($one['flow'], $two['flow']);
        $this->assertGreaterThan(20, $two['loads']['5,3']);
    }

    public function test_people_without_a_way_to_work_are_stranded(): void
    {
        $result = Traffic::simulate($this->street(3, 2), [$this->homes('0,1', 40), $this->homes('50,50', 7), $this->work('80,80')]);

        $this->assertSame(47, $result['stranded']);
        $this->assertSame(100, $result['flow']);
    }

    public function test_a_big_city_is_worked_out_quickly(): void
    {
        $roads = [];
        for ($x = 0; $x < 100; $x++) {
            for ($y = 0; $y < 60; $y++) {
                if ($x % 4 === 0 || $y % 4 === 0) {
                    $roads["{$x},{$y}"] = 2;
                }
            }
        }
        $places = [];
        for ($x = 1; $x < 100; $x += 4) {
            for ($y = 1; $y < 60; $y += 4) {
                $places[] = ($x + $y) % 8 === 2 ? $this->homes("{$x},{$y}", 30) : $this->work("{$x},{$y}");
            }
        }

        $start = hrtime(true);
        $this->assertGreaterThan(1000, Traffic::simulate($roads, $places)['trips']);
        $this->assertLessThan(3, (hrtime(true) - $start) / 1e9);
    }

    public function test_jams_cost_happiness_and_income(): void
    {
        $this->assertSame(0, Traffic::moodCost(100));
        $this->assertSame(14, Traffic::moodCost(50));
        $this->assertSame(20, Traffic::moodCost(0));
        $this->assertSame(1.0, Traffic::incomeShare(100, true));
        $this->assertSame(0.75, Traffic::incomeShare(100, false));
        $this->assertEqualsWithDelta(0.8, Traffic::incomeShare(50, true), 1e-9);
    }
}
