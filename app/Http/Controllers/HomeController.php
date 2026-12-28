<?php

namespace App\Http\Controllers;

use App\Models\BuildingType;
use App\Models\City;
use App\Models\PlacedBuilding;
use Illuminate\View\View;
use Throwable;

class HomeController extends Controller
{
    public function __invoke(): View
    {
        // The front page must still open when the database is unreachable.
        try {
            $stats = [
                'cities' => City::count(),
                'buildings' => PlacedBuilding::count(),
                'population' => (int) City::sum('population'),
            ];
            $types = BuildingType::orderBy('id')->get();
        } catch (Throwable $e) {
            report($e);
            $stats = null;
            $types = collect();
        }

        return view('home', compact('stats', 'types'));
    }
}
