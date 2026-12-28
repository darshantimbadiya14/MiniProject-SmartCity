<?php

namespace App\Http\Controllers;

use App\Models\BuildingType;
use App\Models\City;
use Illuminate\Http\Request;
use Illuminate\View\View;

class PlayController extends Controller
{
    public function play(): View
    {
        return view('play', ['types' => BuildingType::orderBy('id')->get()]);
    }

    public function leaderboard(Request $request): View
    {
        return view('leaderboard', [
            'standings' => self::standings($request->user()->id),
            'worldCount' => City::whereRelation('user', 'is_admin', false)->count(),
        ]);
    }

    /**
     * The top 20 cities, plus the player's own if it ranks lower. Admin accounts
     * are staff, so their cities stay off the board.
     */
    public static function standings(int $userId): array
    {
        $players = fn () => City::with('user')->whereRelation('user', 'is_admin', false);

        $row = fn (City $city, int $rank) => [
            'rank' => $rank,
            'city_name' => $city->name,
            'owner_name' => $city->user->name,
            'title' => $city->rank(),
            'score' => $city->score,
            'population' => $city->population,
            'is_you' => $city->user_id === $userId,
        ];

        $rows = $players()->orderByDesc('score')->orderBy('id')->limit(20)->get()
            ->values()->map(fn (City $city, int $i) => $row($city, $i + 1));

        $mine = City::with('user')->where('user_id', $userId)->first();

        if ($mine && ! $rows->contains('is_you', true)) {
            $ahead = $players()->where(fn ($q) => $q
                ->where('score', '>', $mine->score)
                ->orWhere(fn ($q) => $q->where('score', $mine->score)->where('id', '<', $mine->id)))
                ->count();
            $rows->push($row($mine, $ahead + 1));
        }

        return $rows->all();
    }
}
