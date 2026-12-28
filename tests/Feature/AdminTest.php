<?php

namespace Tests\Feature;

use App\Models\BuildingType;
use App\Models\GameConfig;
use App\Models\User;
use Tests\TestCase;

class AdminTest extends TestCase
{
    private function admin(): User
    {
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin);

        return $admin;
    }

    public function test_only_admins_get_in(): void
    {
        $this->get('admin')->assertRedirect('admin/login');

        $player = $this->player();
        foreach (['admin', 'admin/users', 'admin/cities', 'admin/buildings', 'admin/settings'] as $page) {
            $this->get($page)->assertRedirect('admin/login');
        }
        $this->put("admin/users/{$player->id}/role", ['is_admin' => 1])->assertRedirect('admin/login');
        $this->assertFalse($player->fresh()->is_admin);

        $this->post('admin/login', ['email' => $player->email, 'password' => 'password'])->assertSessionHasErrors('email');
    }

    public function test_every_admin_page_opens(): void
    {
        $player = $this->player();
        $city = $this->cityOf($player);
        foreach (['house' => 8, 'road' => 9, 'factory' => 10] as $code => $x) {
            $city->buildings()->create(['tile_x' => $x, 'tile_y' => 10, 'building_type_id' => $this->typeId($code)]);
        }
        $admin = $this->admin();

        foreach (['admin', 'admin/users', 'admin/users?q='.urlencode($player->email), "admin/users/{$player->id}",
            "admin/users/{$admin->id}", 'admin/cities', 'admin/cities?sort=budget', 'admin/cities?sort=nonsense',
            "admin/cities/{$city->id}", 'admin/buildings', 'admin/settings'] as $page) {
            $this->get($page)->assertOk();
        }
        $this->get('admin/users/999')->assertNotFound();
        $this->get('admin/login')->assertRedirect('admin');
    }

    public function test_managing_users(): void
    {
        $player = $this->player();
        $admin = $this->admin();

        $this->put("admin/users/{$player->id}/role", ['is_admin' => 1]);
        $this->assertTrue($player->fresh()->is_admin);
        $this->put("admin/users/{$admin->id}/role", ['is_admin' => 0])->assertSessionHas('problem');
        $this->delete("admin/users/{$admin->id}")->assertSessionHas('problem');
        $this->assertTrue($admin->fresh()->is_admin);

        $this->delete("admin/users/{$player->id}")->assertRedirect('admin/users');
        $this->assertDatabaseMissing('users', ['id' => $player->id]);
        $this->assertDatabaseCount('cities', 0);
        $this->assertDatabaseCount('city_tiles', 0);
    }

    public function test_balancing_buildings(): void
    {
        $this->admin();
        $shop = BuildingType::firstWhere('code', 'shop');
        $values = ['cost' => 2500, 'upkeep' => 5.5, 'income' => 60, 'capacity' => 0, 'happiness_effect' => -2];

        $this->put("admin/buildings/{$shop->id}", $values)->assertSessionHasNoErrors();
        $this->put("admin/buildings/{$shop->id}", ['cost' => -1] + $values)->assertSessionHasErrorsIn('building'.$shop->id, 'cost');

        $this->assertEquals(2500, $shop->fresh()->cost);
        $this->assertSame(-2, $shop->fresh()->happiness_effect);
    }

    public function test_changing_settings(): void
    {
        $this->admin();

        $this->put('admin/settings', ['tile_unlock_cost' => 750, 'grid_size' => 99])->assertSessionHasNoErrors();
        $this->put('admin/settings', ['tax_rate' => 0.9])->assertSessionHasErrors('tax_rate');

        $this->assertSame('750', GameConfig::values()['tile_unlock_cost']);
        $this->assertSame('20', GameConfig::values()['grid_size']);
        $this->assertSame('0.10', GameConfig::values()['tax_rate']);
    }
}
