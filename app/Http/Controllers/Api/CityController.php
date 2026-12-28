<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\GameException;
use App\Game\Economy;
use App\Http\Controllers\Controller;
use App\Http\Controllers\PlayController;
use App\Models\BuildingType;
use App\Services\CityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CityController extends Controller
{
    public function __construct(private readonly CityService $cities) {}

    public function show(Request $request): JsonResponse
    {
        $city = $this->cities->tick($this->cities->cityFor($request->user()));

        return $this->success($this->cities->state($city));
    }

    public function update(Request $request): JsonResponse
    {
        $city = $request->user()->city
            ?? throw new GameException('City not found. Load your city first.', 404);

        $input = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100'],
            'tax_rate' => ['sometimes', 'required', 'numeric', 'between:'.Economy::TAX_MIN.','.Economy::TAX_MAX],
        ], [
            'name.required' => 'City name cannot be empty.',
            'name.max' => 'City name must be 100 characters or fewer.',
            'tax_rate.between' => 'Tax rate must be between 0% and 30%.',
        ]);

        if (isset($input['tax_rate'])) {
            // Settle the books at the old rate before the new one applies.
            $city = $this->cities->tick($city);
            $input['tax_rate'] = Economy::clampTax((float) $input['tax_rate']);
        }

        $city->update($input);

        return $this->success([
            'city' => $this->cities->summary($city),
            'economy' => $this->cities->economy($city),
        ], 'City settings saved.');
    }

    public function buildingTypes(): JsonResponse
    {
        return $this->success(['building_types' => BuildingType::orderBy('id')->get()]);
    }

    public function leaderboard(Request $request): JsonResponse
    {
        return $this->success(['leaderboard' => PlayController::standings($request->user()->id)]);
    }
}
