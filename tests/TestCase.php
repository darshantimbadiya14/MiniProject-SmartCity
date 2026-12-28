<?php

namespace Tests;

use App\Models\BuildingType;
use App\Models\City;
use App\Models\User;
use App\Services\CityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    /** Signs in a player who already has a fresh city. */
    protected function player(array $city = []): User
    {
        $user = User::factory()->create();
        app(CityService::class)->found($user)->update($city);
        $this->actingAs($user);

        return $user;
    }

    protected function cityOf(User $user): City
    {
        return City::where('user_id', $user->id)->firstOrFail();
    }

    protected function typeId(string $code): int
    {
        return BuildingType::where('code', $code)->firstOrFail()->id;
    }
}
