<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BuildingType;
use App\Models\City;
use App\Models\CityTile;
use App\Models\GameConfig;
use App\Models\PlacedBuilding;
use App\Models\User;
use App\Services\CityService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class AdminController extends Controller
{
    private const CITY_SORTS = [
        'score' => 'Score',
        'population' => 'Population',
        'budget' => 'Budget',
        'buildings_count' => 'Structures',
        'created_at' => 'Newest',
    ];

    /** Settings that can be edited: label, help, type, minimum, maximum. */
    private const SETTINGS = [
        'starting_budget' => ['Starting budget', 'Money a brand new city begins with.', 'numeric', 0, 10000000],
        'starting_unlock_radius' => ['Starting land radius', 'Half-width of the free starting patch. 2 gives a 5×5 area.', 'integer', 0, 10],
        'tile_unlock_cost' => ['Land price', 'Price of buying one tile of land.', 'numeric', 0, 1000000],
        'tick_interval_seconds' => ['Tick length (seconds)', 'Real time that makes up one economy tick.', 'numeric', 1, 86400],
        'tax_rate' => ['Default tax rate', 'Rate a new city starts with, from 0 to 0.30. Players then set their own.', 'numeric', 0, 0.30],
        'happiness_base' => ['Base happiness', 'Happiness a city starts from before building effects.', 'integer', 0, 100],
    ];

    /** Settings that are shown but not editable, and why. */
    private const LOCKED_SETTINGS = [
        'grid_size' => 'Fixed at 20, because the 3D world is built around this size.',
        'pop_per_house' => 'Not used by the game. Housing comes from each building type.',
    ];

    public function overview(): View
    {
        return view('admin.overview', [
            'totals' => [
                'players' => User::count(),
                'admins' => User::where('is_admin', true)->count(),
                'cities' => City::count(),
                'tiles' => CityTile::count(),
                'structures' => PlacedBuilding::count(),
                'population' => (int) City::sum('population'),
                'budget' => (float) City::sum('budget'),
                'score' => (float) City::avg('score'),
            ],
            'topCities' => City::with(['user', 'tiles', 'buildings.type'])->orderByDesc('score')->orderBy('id')->limit(10)->get(),
            'newest' => User::latest()->latest('id')->limit(8)->get(),
            'types' => BuildingType::withCount('placed')->orderByDesc('placed_count')->orderBy('id')->get(),
        ]);
    }

    public function users(Request $request): View
    {
        $search = trim((string) $request->string('q'));

        return view('admin.users', [
            'search' => $search,
            'users' => User::with(['city' => fn ($q) => $q->withCount('buildings')])
                ->when($search !== '', fn ($q) => $q->where(fn ($q) => $q
                    ->whereLike('name', "%{$search}%")->orWhereLike('email', "%{$search}%")))
                ->orderBy('id')->paginate(50)->withQueryString(),
        ]);
    }

    public function user(User $user, CityService $cities): View
    {
        $city = $user->city?->load(['tiles', 'buildings.type']);

        return view('admin.user', [
            'user' => $user,
            'city' => $city,
            'economy' => $city ? $cities->economy($city) : null,
            'breakdown' => $city ? $this->breakdown($city) : [],
        ]);
    }

    public function updateRole(Request $request, User $user): RedirectResponse
    {
        $admin = $request->validate(['is_admin' => ['required', 'boolean']])['is_admin'];

        if ($user->is($request->user())) {
            return back()->with('problem', 'You cannot change admin access on your own account.');
        }

        $user->forceFill(['is_admin' => (bool) $admin])->save();

        return back()->with('notice', $admin ? 'Admin access granted.' : 'Admin access removed.');
    }

    public function destroyUser(Request $request, User $user): RedirectResponse
    {
        if ($user->is($request->user())) {
            return back()->with('problem', 'You cannot delete the account you are signed in with.');
        }

        $user->delete(); // City, land and buildings go with it (foreign keys cascade).

        return redirect()->route('admin.users')->with('notice', "{$user->name} was deleted along with their city.");
    }

    public function cities(Request $request): View
    {
        $sort = (string) $request->string('sort', 'score');
        $sort = isset(self::CITY_SORTS[$sort]) ? $sort : 'score';

        return view('admin.cities', [
            'sort' => $sort,
            'sorts' => self::CITY_SORTS,
            'cities' => City::with(['user', 'tiles', 'buildings.type'])->withCount('buildings')
                ->orderByDesc($sort)->orderBy('id')->paginate(24)->withQueryString(),
        ]);
    }

    public function city(City $city, CityService $cities): View
    {
        $city->load(['user', 'tiles', 'buildings.type']);

        return view('admin.city', [
            'city' => $city,
            'economy' => $cities->economy($city),
            'breakdown' => $this->breakdown($city),
        ]);
    }

    public function buildings(): View
    {
        return view('admin.buildings', [
            'types' => BuildingType::withCount('placed')->orderBy('id')->get()->groupBy('category'),
        ]);
    }

    public function updateBuilding(Request $request, BuildingType $type): RedirectResponse
    {
        $money = ['required', 'numeric', 'min:0', 'max:9999999999'];

        $type->update($request->validateWithBag('building'.$type->id, [
            'cost' => $money,
            'upkeep' => $money,
            'income' => $money,
            'capacity' => ['required', 'integer', 'between:0,1000000'],
            'happiness_effect' => ['required', 'integer', 'between:-100,100'],
        ]));

        return redirect()->to(route('admin.buildings').'#'.$type->code)
            ->with('notice', "{$type->name} updated. Players see the change the next time they open the game.");
    }

    public function settings(): View
    {
        $values = GameConfig::values();

        return view('admin.settings', [
            'values' => $values,
            'settings' => self::SETTINGS,
            'locked' => array_intersect_key(self::LOCKED_SETTINGS, $values),
        ]);
    }

    public function updateSettings(Request $request): RedirectResponse
    {
        $input = $request->validate(
            array_map(fn ($s) => ['sometimes', 'required', $s[2], "between:{$s[3]},{$s[4]}"], self::SETTINGS),
            [],
            array_map(fn ($s) => strtolower($s[0]), self::SETTINGS)
        );

        foreach ($input as $key => $value) {
            GameConfig::updateOrCreate(['config_key' => $key], ['config_value' => (string) $value]);
        }

        return back()->with('notice', 'Settings saved.');
    }

    /** Structures grouped by type and level, since level scales every figure. */
    private function breakdown(City $city): array
    {
        return $city->buildings
            ->groupBy(fn (PlacedBuilding $b) => $b->building_type_id.':'.$b->level)
            ->map(fn ($group) => [
                'type' => $group[0]->type,
                'level' => $group[0]->level,
                'count' => $group->count(),
                'stats' => array_map(fn ($stat) => $stat * $group->count(), $group[0]->stats()),
            ])
            ->sortBy(fn ($row) => [$row['type']->category, $row['type']->name, $row['level']])
            ->values()->all();
    }
}
