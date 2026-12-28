<?php

namespace Tests\Feature;

use App\Game\Land;
use App\Models\City;
use App\Models\User;
use Tests\TestCase;

class BuildTest extends TestCase
{
    private function place(string $code, int $x, int $y, int $rotation = 0)
    {
        return $this->postJson('api/buildings', [
            'building_type_id' => $this->typeId($code), 'tile_x' => $x, 'tile_y' => $y, 'rotation' => $rotation,
        ]);
    }

    private function area(int $x1, int $y1, int $x2, int $y2): array
    {
        $tiles = [];
        for ($x = $x1; $x <= $x2; $x++) {
            for ($y = $y1; $y <= $y2; $y++) {
                $tiles[] = ['x' => $x, 'y' => $y];
            }
        }

        return $tiles;
    }

    public function test_placing_a_building_costs_money(): void
    {
        $this->player();

        $this->place('house', 10, 10)->assertOk()
            ->assertJsonPath('data.budget', 49000)
            ->assertJsonPath('data.building.level', 1)
            ->assertJsonPath('data.building.next_upgrade_cost', 1600);
    }

    public function test_illegal_placements_are_refused_and_cost_nothing(): void
    {
        $user = $this->player();
        $this->place('stadium', 9, 9)->assertOk();

        $this->place('house', 10, 10)->assertStatus(409)->assertJsonPath('message', 'This tile already has a building.');
        $this->place('house', ...$this->water())->assertStatus(422)->assertJsonPath('message', 'Only roads can cross the river.');
        $this->place('house', 8, 8, 45)->assertStatus(422);
        $this->place('house', Land::LIMIT + 1, 25)->assertStatus(422);
        $this->postJson('api/buildings', ['building_type_id' => 999, 'tile_x' => 8, 'tile_y' => 8])->assertStatus(404);

        $this->assertEquals(30000, $this->cityOf($user)->budget);
        $this->assertDatabaseCount('placed_buildings', 1);
    }

    public function test_an_empty_treasury_blocks_every_purchase(): void
    {
        $this->player(['budget' => 50]);

        $this->place('house', 10, 10)->assertStatus(422)->assertJsonPath('message', 'Not enough budget to place this building.');
        $this->postJson('api/land', ['tile_x' => 7, 'tile_y' => 10])->assertStatus(422);
        $this->postJson('api/area/land', ['tiles' => $this->area(6, 8, 7, 9)])->assertStatus(422);
        $this->postJson('api/area/roads', ['tiles' => $this->area(8, 8, 9, 8), 'building_type_id' => $this->typeId('road')])->assertStatus(422);
    }

    public function test_upgrades_stop_at_level_three(): void
    {
        $this->player();
        $this->place('house', 10, 10);
        $tile = ['tile_x' => 10, 'tile_y' => 10];

        $this->postJson('api/buildings/upgrade', $tile)->assertJsonPath('data.budget', 47400);
        $this->postJson('api/buildings/upgrade', $tile)->assertJsonPath('data.building.level', 3)->assertJsonPath('data.building.next_upgrade_cost', null);
        $this->postJson('api/buildings/upgrade', $tile)->assertStatus(409);

    }

    public function test_upgrading_a_road_makes_it_wider(): void
    {
        $this->player();
        $this->place('road', 9, 9)->assertJsonPath('data.building.next_upgrade_cost', 150)->assertJsonPath('data.building.upgradable', false);
        $tile = ['tile_x' => 9, 'tile_y' => 9];

        $this->postJson('api/buildings/upgrade', $tile)->assertOk()->assertJsonPath('data.building.code', 'road_4lane')->assertJsonPath('data.cost', 150);
        $this->postJson('api/buildings/upgrade', $tile)->assertJsonPath('data.building.code', 'road_6lane')->assertJsonPath('data.building.next_upgrade_cost', null);
        $this->postJson('api/buildings/upgrade', $tile)->assertStatus(409);
        $this->postJson('api/buildings/demolish', $tile)->assertJsonPath('data.budget', 50000);
    }

    public function test_demolishing_by_any_tile_returns_everything_spent(): void
    {
        $this->player();
        $this->place('stadium', 9, 9);
        $this->place('house', 8, 8);
        $this->postJson('api/buildings/upgrade', ['tile_x' => 8, 'tile_y' => 8]);

        $this->postJson('api/buildings/demolish', ['tile_x' => 10, 'tile_y' => 10])->assertOk()->assertJsonPath('data.removed.0.code', 'stadium');
        $this->postJson('api/buildings/demolish', ['tile_x' => 8, 'tile_y' => 8])->assertJsonPath('data.budget', 50000);
        $this->postJson('api/buildings/demolish', ['tile_x' => 8, 'tile_y' => 8])->assertStatus(404);
    }

    public function test_land_can_be_bought_anywhere(): void
    {
        $this->player();

        foreach ([[7, 10], [2, 2], [-340, 512], [90000, -90000]] as $i => [$x, $y]) {
            $this->postJson('api/land', ['tile_x' => $x, 'tile_y' => $y])->assertOk()->assertJsonPath('data.budget', 49500 - $i * 500);
        }
        $this->postJson('api/land', ['tile_x' => 2, 'tile_y' => 2])->assertStatus(409);
    }

    public function test_building_on_new_land_buys_it_too(): void
    {
        $user = $this->player();

        // The stadium covers four tiles, one of them already owned.
        $this->place('stadium', 12, 12)->assertOk()
            ->assertJsonCount(3, 'data.unlocked')->assertJsonPath('data.total_cost', 21500)->assertJsonPath('data.budget', 28500);
        $this->place('house', -200, 60)->assertOk()->assertJsonPath('data.budget', 27000);
        $this->assertSame(29, $this->cityOf($user)->tiles()->count());
    }

    public function test_buying_an_area_stops_when_the_money_runs_out(): void
    {
        $user = $this->player(['budget' => 1700]);

        $this->postJson('api/area/land', ['tiles' => $this->area(5, 10, 8, 11)])->assertOk()
            ->assertJsonPath('data.unlocked_count', 3)
            ->assertJsonPath('data.skipped_count', 3)
            ->assertJsonPath('data.budget', 200);

        $this->assertSame(28, $this->cityOf($user)->tiles()->count());
    }

    public function test_paving_buys_land_and_goes_round_buildings(): void
    {
        $this->player();
        $this->place('house', 9, 8);

        // Five tiles: one new, one built on, three owned and empty.
        $this->postJson('api/area/roads', ['tiles' => $this->area(7, 8, 11, 8), 'building_type_id' => $this->typeId('road'), 'rotation' => 90])
            ->assertOk()->assertJsonPath('data.placed_count', 4)->assertJsonPath('data.skipped_count', 1)
            ->assertJsonPath('data.total_cost', 900)->assertJsonCount(1, 'data.unlocked');
        $this->postJson('api/area/roads', ['tiles' => $this->area(8, 9, 9, 9), 'building_type_id' => $this->typeId('house')])->assertStatus(422);
    }

    public function test_paving_a_wider_road_widens_what_is_there(): void
    {
        $user = $this->player();
        $pave = fn (string $code, array $tiles) => $this->postJson('api/area/roads', ['tiles' => $tiles, 'building_type_id' => $this->typeId($code)]);

        $pave('road', $this->area(8, 8, 10, 8))->assertOk();
        $pave('road_6lane', $this->area(8, 8, 11, 8))->assertOk()
            ->assertJsonPath('data.widened_count', 3)->assertJsonPath('data.built_count', 1)
            ->assertJsonPath('data.total_cost', 3 * 350 + 450)
            ->assertJsonPath('message', 'Built 1 road tile. Widened 3 road tiles.');
        // A narrower road never replaces a wider one.
        $pave('road_4lane', $this->area(8, 8, 11, 8))->assertStatus(422);

        $this->assertSame(4, $this->cityOf($user)->buildings()->count());
        $this->postJson('api/area/demolish', ['tiles' => $this->area(8, 8, 11, 8)])->assertJsonPath('data.budget', 50000);
    }

    public function test_a_road_stops_where_the_money_does(): void
    {
        $this->player(['budget' => 350]);

        $this->postJson('api/area/roads', ['tiles' => $this->area(8, 8, 12, 8), 'building_type_id' => $this->typeId('road')])
            ->assertOk()->assertJsonPath('data.built_count', 3)->assertJsonPath('data.placed.2.tile_x', 10)->assertJsonPath('data.budget', 50);
    }

    public function test_roads_become_bridges_over_water(): void
    {
        $this->player();
        [$x, $y] = $this->water();

        $this->place('road', $x, $y)->assertOk()
            ->assertJsonPath('data.building.bridge', true)
            ->assertJsonPath('data.building.next_upgrade_cost', 600)
            ->assertJsonPath('data.total_cost', 900);
        $this->postJson('api/buildings/upgrade', ['tile_x' => $x, 'tile_y' => $y])->assertJsonPath('data.cost', 600);
        // Everything but the land comes back.
        $this->postJson('api/buildings/demolish', ['tile_x' => $x, 'tile_y' => $y])->assertJsonPath('data.budget', 49500);
    }

    /** @return array{int, int} a river tile near the starting land */
    private function water(): array
    {
        for ($x = 0; $x > -40; $x--) {
            if (Land::isWater($x, 10)) {
                return [$x, 10];
            }
        }
        $this->fail('There should be a river west of the starting land.');
    }

    public function test_clearing_an_area_removes_each_structure_once(): void
    {
        $this->player();
        $this->place('stadium', 9, 9);
        $this->place('road', 8, 9);

        $this->postJson('api/area/demolish', ['tiles' => $this->area(8, 9, 10, 10)])->assertOk()
            ->assertJsonPath('data.removed_count', 2)->assertJsonPath('data.budget', 50000);
        $this->postJson('api/area/demolish', ['tiles' => $this->area(8, 9, 10, 10)])->assertStatus(404);
    }

    public function test_bad_area_requests_are_rejected(): void
    {
        $this->player();

        foreach ([[], 'nope', [['x' => 1]], ['x', 7], [['x' => Land::LIMIT + 1, 'y' => 1]], array_fill(0, 1601, ['x' => 1, 'y' => 1])] as $tiles) {
            $this->postJson('api/area/land', ['tiles' => $tiles])->assertStatus(422)
                ->assertJsonPath('message', 'Select between 1 and 1600 tiles at a time.');
        }
    }

    public function test_players_only_ever_change_their_own_city(): void
    {
        $first = $this->player();
        $this->place('house', 10, 10);
        $this->player();

        $this->postJson('api/buildings/demolish', ['tile_x' => 10, 'tile_y' => 10])->assertStatus(404);
        $this->assertSame(1, $this->cityOf($first)->buildings()->count());
        $this->assertSame(2, City::count());
        $this->assertSame(2, User::count());
    }
}
