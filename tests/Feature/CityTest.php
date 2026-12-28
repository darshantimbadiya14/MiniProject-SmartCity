<?php

namespace Tests\Feature;

use App\Models\City;
use App\Models\User;
use Tests\TestCase;

class CityTest extends TestCase
{
    public function test_opening_the_game_founds_a_city(): void
    {
        $this->actingAs(User::factory()->create());

        $this->getJson('api/city')->assertOk()
            ->assertJsonPath('data.city.budget', 50000)
            ->assertJsonPath('data.city.happiness', 50)
            ->assertJsonCount(25, 'data.unlocked_tiles')
            ->assertJsonPath('data.economy.traffic.flow', 100)
            ->assertJsonMissingPath('data.grid_size');

        $this->getJson('api/city');
        $this->assertDatabaseCount('cities', 1);
    }

    public function test_income_accrues_with_time(): void
    {
        $city = $this->cityOf($this->player());
        $this->openShop($city);

        $this->travel(10)->minutes();

        // Ten ticks of 40 income less 10 upkeep.
        $this->getJson('api/city')->assertJsonPath('data.city.budget', 50300);
    }

    public function test_time_away_is_capped_at_sixty_ticks(): void
    {
        $city = $this->cityOf($this->player());
        $this->openShop($city);

        $this->travel(3)->days();

        $this->getJson('api/city')->assertJsonPath('data.city.budget', 50000 + 60 * 30);
    }

    public function test_a_business_without_a_road_earns_less(): void
    {
        $city = $this->cityOf($this->player());
        $city->buildings()->create(['tile_x' => 10, 'tile_y' => 10, 'building_type_id' => $this->typeId('shop')]);

        $this->getJson('api/city')
            ->assertJsonPath('data.economy.building_income', 30)
            ->assertJsonPath('data.economy.traffic.unserved', 1)
            ->assertJsonPath('data.economy.traffic.income_cost', 10);
    }

    public function test_traffic_jams_cost_money_and_wider_roads_fix_them(): void
    {
        $city = $this->cityOf($this->player(['population' => 420]));
        foreach (range(0, 11) as $x) {
            $this->build($city, 'road', $x, 10);
        }
        foreach (range(0, 5) as $x) {
            $this->build($city, 'apartment', $x, 9, 3);
        }
        foreach (range(8, 11) as $x) {
            $this->build($city, 'office', $x, 11, 1);
        }
        $this->freezeTime();

        $before = $this->getJson('api/city')->assertOk()->json('data');
        $this->assertLessThan(60, $before['economy']['traffic']['flow']);
        $this->assertGreaterThan(3, $before['economy']['traffic']['congested']);
        $this->assertGreaterThan(100, $before['traffic_loads']['6,10']);
        $this->assertGreaterThan(0, $before['economy']['traffic']['income_cost']);

        $tiles = array_map(fn (int $x) => ['x' => $x, 'y' => 10], range(0, 11));
        $this->postJson('api/area/roads', ['tiles' => $tiles, 'building_type_id' => $this->typeId('road_6lane')])->assertOk();

        $after = $this->getJson('api/city')->json('data');
        $this->assertGreaterThan($before['economy']['traffic']['flow'] + 20, $after['economy']['traffic']['flow']);
        $this->assertLessThan($before['economy']['traffic']['congested'], $after['economy']['traffic']['congested']);
        $this->assertGreaterThan($before['economy']['building_income'], $after['economy']['building_income']);
        $this->assertGreaterThan($before['city']['happiness'], $after['city']['happiness']);
    }

    private function build(City $city, string $code, int $x, int $y, int $level = 1): void
    {
        $city->buildings()->create(['tile_x' => $x, 'tile_y' => $y, 'building_type_id' => $this->typeId($code), 'level' => $level]);
    }

    private function openShop(City $city): void
    {
        $this->build($city, 'shop', 10, 10);
        $this->build($city, 'road', 10, 11);
    }

    public function test_refreshing_does_not_speed_up_growth(): void
    {
        $user = $this->player();
        $this->cityOf($user)->buildings()->create(['tile_x' => 10, 'tile_y' => 10, 'building_type_id' => $this->typeId('house')]);
        $this->freezeTime();

        for ($i = 0; $i < 5; $i++) {
            $this->travel(1)->seconds();
            $this->getJson('api/city');
        }

        $this->assertLessThanOrEqual(1, $this->cityOf($user)->population);
    }

    public function test_demolished_homes_empty_at_once(): void
    {
        $this->player(['population' => 40]);

        $this->getJson('api/city')->assertJsonPath('data.city.population', 0);
    }

    public function test_happiness_and_score_follow_the_buildings(): void
    {
        $city = $this->cityOf($this->player());
        $city->buildings()->create(['tile_x' => 10, 'tile_y' => 10, 'building_type_id' => $this->typeId('park')]);

        // 1 building: 4*.3, 1 park: 20*.1, happiness 55*.15, times ten.
        $this->getJson('api/city')
            ->assertJsonPath('data.city.happiness', 55)
            ->assertJsonPath('data.city.score', 115)
            ->assertJsonPath('data.economy.score_parts.environment', 20);
    }

    public function test_city_settings(): void
    {
        $user = $this->player();

        $this->patchJson('api/city', ['name' => 'Rajkot', 'tax_rate' => 0.2])->assertOk()
            ->assertJsonPath('data.city.name', 'Rajkot')
            ->assertJsonPath('data.economy.tax_rate', 0.2);
        $this->patchJson('api/city', ['tax_rate' => 0.5])->assertStatus(422)
            ->assertJsonPath('message', 'Tax rate must be between 0% and 30%.');
        $this->patchJson('api/city', ['name' => '  '])->assertStatus(422);

        $this->assertSame('Rajkot', $this->cityOf($user)->name);
    }

    public function test_the_api_needs_a_signed_in_player(): void
    {
        $this->getJson('api/city')->assertStatus(401)->assertJson(['status' => 'error', 'message' => 'Not authenticated.']);
        $this->postJson('api/land', ['tile_x' => 1, 'tile_y' => 1])->assertStatus(401);
    }
}
