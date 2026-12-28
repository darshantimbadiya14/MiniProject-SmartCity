<?php

namespace Tests\Feature;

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
        $this->place('house', 7, 8)->assertStatus(422)->assertJsonPath('message', 'Unlock this land first.');
        $this->place('stadium', 12, 12)->assertStatus(422);
        $this->place('house', 8, 8, 45)->assertStatus(422);
        $this->place('house', 19, 25)->assertStatus(422);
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

        $this->place('road', 9, 9);
        $this->postJson('api/buildings/upgrade', ['tile_x' => 9, 'tile_y' => 9])->assertStatus(422);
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

    public function test_land_must_touch_the_city(): void
    {
        $this->player();

        $this->postJson('api/land', ['tile_x' => 7, 'tile_y' => 10])->assertOk()->assertJsonPath('data.budget', 49500);
        $this->postJson('api/land', ['tile_x' => 7, 'tile_y' => 10])->assertStatus(409);
        $this->postJson('api/land', ['tile_x' => 2, 'tile_y' => 2])->assertStatus(422);
        $this->postJson('api/land', ['tile_x' => 25, 'tile_y' => 2])->assertStatus(422);
    }

    public function test_buying_an_area_stops_when_the_money_runs_out(): void
    {
        $user = $this->player(['budget' => 1700]);

        $this->postJson('api/area/land', ['tiles' => $this->area(5, 10, 7, 11)])->assertOk()
            ->assertJsonPath('data.unlocked_count', 3)
            ->assertJsonPath('data.skipped_count', 3)
            ->assertJsonPath('data.budget', 200);

        $this->assertSame(28, $this->cityOf($user)->tiles()->count());
    }

    public function test_paving_skips_built_and_locked_tiles(): void
    {
        $this->player();
        $this->place('house', 9, 8);

        $this->postJson('api/area/roads', ['tiles' => $this->area(7, 8, 11, 8), 'building_type_id' => $this->typeId('road'), 'rotation' => 90])
            ->assertOk()->assertJsonPath('data.placed_count', 3)->assertJsonPath('data.skipped_count', 2);
        $this->postJson('api/area/roads', ['tiles' => $this->area(8, 9, 9, 9), 'building_type_id' => $this->typeId('house')])->assertStatus(422);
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

        foreach ([[], 'nope', [['x' => 1]], [['x' => 50, 'y' => 1]], array_fill(0, 401, ['x' => 1, 'y' => 1])] as $tiles) {
            $this->postJson('api/area/land', ['tiles' => $tiles])->assertStatus(422)
                ->assertJsonPath('message', 'Provide between 1 and 400 valid tiles inside the grid.');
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
