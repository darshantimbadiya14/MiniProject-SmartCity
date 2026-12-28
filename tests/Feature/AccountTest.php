<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountTest extends TestCase
{
    public function test_every_public_page_opens(): void
    {
        $this->get('/')->assertOk()->assertSee('Smart City');
        $this->get('login')->assertOk();
        $this->get('register')->assertOk();
        $this->get('admin/login')->assertOk();
        $this->get('nowhere')->assertNotFound();
    }

    public function test_pages_for_players(): void
    {
        foreach (['play', 'leaderboard', 'account'] as $page) {
            $this->get($page)->assertRedirect('login');
        }

        $this->player(['name' => 'Rajkot <script>']);
        foreach (['play', 'leaderboard', 'account'] as $page) {
            $this->get($page)->assertOk()->assertDontSee('Rajkot <script>', false);
        }
    }

    public function test_registering_founds_the_named_city_and_signs_in(): void
    {
        $this->post('register', ['name' => 'Asha', 'city_name' => 'Gir', 'email' => 'asha@example.com', 'password' => 'secret1'])
            ->assertRedirect('play');

        $this->assertAuthenticated();
        $this->assertDatabaseHas('cities', ['name' => 'Gir']);
        $this->assertFalse(User::first()->is_admin);
    }

    public function test_registration_rules(): void
    {
        User::factory()->create(['email' => 'taken@example.com']);
        $good = ['name' => 'A', 'email' => 'new@example.com', 'password' => 'secret1'];

        $this->post('register', ['email' => 'taken@example.com'] + $good)->assertSessionHasErrors('email');
        $this->post('register', ['password' => 'short'] + $good)->assertSessionHasErrors('password');
        $this->post('register', ['name' => ''] + $good)->assertSessionHasErrors('name');
        $this->post('register', ['is_admin' => 1] + $good)->assertRedirect('play');
        $this->assertFalse(User::where('email', 'new@example.com')->first()->is_admin);
    }

    public function test_accounts_from_the_old_site_can_still_sign_in(): void
    {
        DB::table('users')->insert([
            'name' => 'Old', 'email' => 'old@example.com', 'password_hash' => password_hash('from-before', PASSWORD_DEFAULT),
        ]);

        $this->post('login', ['email' => 'old@example.com', 'password' => 'wrong'])->assertSessionHasErrors('email');
        $this->assertGuest();
        $this->post('login', ['email' => 'old@example.com', 'password' => 'from-before'])->assertRedirect('play');
        $this->post('logout')->assertRedirect('login');
        $this->assertGuest();
    }

    public function test_changing_profile_and_password(): void
    {
        User::factory()->create(['email' => 'taken@example.com']);
        $user = $this->player();

        $this->put('account/profile', ['name' => 'New', 'email' => 'taken@example.com'])->assertSessionHasErrorsIn('profile', 'email');
        $this->put('account/profile', ['name' => 'New', 'email' => 'new@example.com'])->assertSessionHasNoErrors();

        $change = fn ($old, $new, $again) => $this->put('account/password', [
            'current_password' => $old, 'new_password' => $new, 'new_password_confirmation' => $again,
        ]);
        $change('wrong', 'brand-new', 'brand-new')->assertSessionHasErrorsIn('password', 'current_password');
        $change('password', 'brand-new', 'different')->assertSessionHasErrorsIn('password', 'new_password');
        $change('password', 'password', 'password')->assertSessionHasErrorsIn('password', 'new_password');
        $change('password', 'brand-new', 'brand-new')->assertSessionHasNoErrors();

        $this->assertSame('New', $user->fresh()->name);
        $this->assertTrue(Hash::check('brand-new', $user->fresh()->password_hash));
    }

    public function test_leaderboard_ranks_players_and_hides_staff(): void
    {
        $this->player(['score' => 300]);
        $admin = $this->player(['score' => 999]);
        $admin->forceFill(['is_admin' => true])->save();
        $this->player(['score' => 500]);

        $rows = $this->getJson('api/leaderboard')->assertOk()->json('data.leaderboard');

        $this->assertSame([500, 300], array_column($rows, 'score'));
        $this->assertTrue($rows[0]['is_you']);
    }

    public function test_a_player_outside_the_top_twenty_still_sees_their_rank(): void
    {
        for ($i = 0; $i < 22; $i++) {
            $this->player(['score' => 500 - $i]);
        }

        $rows = $this->getJson('api/leaderboard')->json('data.leaderboard');

        $this->assertCount(21, $rows);
        $this->assertSame(22, $rows[20]['rank']);
    }

    public function test_old_addresses_lead_to_the_new_pages(): void
    {
        $this->get('game.php')->assertRedirect('play');
        $this->get('game.php?auth=register')->assertRedirect('register');
        $this->get('admin/config.php')->assertRedirect('admin/settings');
    }
}
