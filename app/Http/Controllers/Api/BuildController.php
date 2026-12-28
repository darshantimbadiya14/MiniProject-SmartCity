<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\GameException;
use App\Game\Footprint;
use App\Http\Controllers\Controller;
use App\Models\BuildingType;
use App\Models\City;
use App\Models\GameConfig;
use App\Services\BuildService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BuildController extends Controller
{
    public function __construct(private readonly BuildService $build) {}

    public function place(Request $request): JsonResponse
    {
        $input = $request->validate($this->tileRules() + $this->typeRules());

        return $this->success($this->build->place(
            $this->city($request), $this->type($input), (int) $input['tile_x'], (int) $input['tile_y'],
            (int) ($input['rotation'] ?? 0)
        ));
    }

    public function upgrade(Request $request): JsonResponse
    {
        $input = $request->validate($this->tileRules());
        $result = $this->build->upgrade($this->city($request), (int) $input['tile_x'], (int) $input['tile_y']);
        $building = $result['building'];

        return $this->success($result, "{$building['name']} upgraded to level {$building['level']}.");
    }

    public function demolish(Request $request): JsonResponse
    {
        $input = $request->validate($this->tileRules());

        return $this->success($this->build->demolish(
            $this->city($request),
            [['x' => (int) $input['tile_x'], 'y' => (int) $input['tile_y']]],
            'There is no building on this tile.'
        ));
    }

    public function unlock(Request $request): JsonResponse
    {
        $input = $request->validate($this->tileRules());

        return $this->success($this->build->unlock(
            $this->city($request), (int) $input['tile_x'], (int) $input['tile_y']
        ));
    }

    public function demolishArea(Request $request): JsonResponse
    {
        $result = $this->build->demolish(
            $this->city($request), $this->area($request), 'There are no buildings in the selected area.'
        );
        $count = $result['removed_count'];

        return $this->success($result, "Removed {$count} ".($count === 1 ? 'structure.' : 'structures.'));
    }

    public function paveArea(Request $request): JsonResponse
    {
        $input = $request->validate($this->typeRules());
        $result = $this->build->pave(
            $this->city($request), $this->type($input), $this->area($request), (int) ($input['rotation'] ?? 0)
        );
        $skipped = $result['skipped_count'];

        return $this->success($result, "Built {$result['placed_count']} road tiles."
            .($skipped > 0 ? " {$skipped} skipped." : ''));
    }

    public function unlockArea(Request $request): JsonResponse
    {
        $result = $this->build->unlockArea($this->city($request), $this->area($request));
        $skipped = $result['skipped_count'];

        return $this->success($result, "Unlocked {$result['unlocked_count']} tiles."
            .($skipped > 0 ? " {$skipped} could not be bought." : ''));
    }

    private function city(Request $request): City
    {
        return $request->user()->city
            ?? throw new GameException('City not found. Load your city first.', 404);
    }

    private function type(array $input): BuildingType
    {
        return BuildingType::find((int) $input['building_type_id'])
            ?? throw new GameException('Building type not found.', 404);
    }

    private function tileRules(): array
    {
        return ['tile_x' => ['required', 'integer'], 'tile_y' => ['required', 'integer']];
    }

    private function typeRules(): array
    {
        return [
            'building_type_id' => ['required', 'integer'],
            'rotation' => ['sometimes', 'integer', Rule::in(Footprint::ROTATIONS)],
        ];
    }

    /** @return list<array{x: int, y: int}> the unique tiles of an area request */
    private function area(Request $request): array
    {
        $max = (int) GameConfig::values()['grid_size'] - 1;
        $message = 'Provide between 1 and 400 valid tiles inside the grid.';

        $input = $request->validate([
            'tiles' => ['required', 'array', 'max:400'],
            'tiles.*.x' => ['required', 'integer', "between:0,{$max}"],
            'tiles.*.y' => ['required', 'integer', "between:0,{$max}"],
        ], array_fill_keys([
            'tiles.required', 'tiles.array', 'tiles.max', 'tiles.*.x.required', 'tiles.*.x.integer',
            'tiles.*.x.between', 'tiles.*.y.required', 'tiles.*.y.integer', 'tiles.*.y.between',
        ], $message));

        $unique = [];
        foreach ($input['tiles'] as $tile) {
            $unique[Footprint::key((int) $tile['x'], (int) $tile['y'])] = ['x' => (int) $tile['x'], 'y' => (int) $tile['y']];
        }

        return array_values($unique);
    }
}
