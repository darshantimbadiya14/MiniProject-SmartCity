<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\GameException;
use App\Game\Footprint;
use App\Game\Land;
use App\Http\Controllers\Controller;
use App\Models\BuildingType;
use App\Models\City;
use App\Services\BuildService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BuildController extends Controller
{
    private const MAX_AREA = 1600;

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

        return $this->success($result, $building['upgradable']
            ? "{$building['name']} upgraded to level {$building['level']}."
            : "Widened to {$building['name']}.");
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

        $tiles = fn (int $count) => $count.($count === 1 ? ' road tile' : ' road tiles');

        $done = array_filter([
            $result['built_count'] > 0 ? 'Built '.$tiles($result['built_count']).'.' : null,
            $result['widened_count'] > 0 ? 'Widened '.$tiles($result['widened_count']).'.' : null,
        ]);

        return $this->success($result, implode(' ', $done)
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
        return array_fill_keys(['tile_x', 'tile_y'], ['required', 'integer', 'between:'.-Land::LIMIT.','.Land::LIMIT]);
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
        // Checked by hand: the validator takes seconds over a thousand tiles.
        $tiles = $request->input('tiles');
        $refusal = new GameException('Select between 1 and '.self::MAX_AREA.' tiles at a time.');
        if (! is_array($tiles) || $tiles === [] || count($tiles) > self::MAX_AREA) {
            throw $refusal;
        }

        $unique = [];
        foreach ($tiles as $tile) {
            $x = filter_var($tile['x'] ?? null, FILTER_VALIDATE_INT);
            $y = filter_var($tile['y'] ?? null, FILTER_VALIDATE_INT);
            if ($x === false || $y === false || max(abs($x), abs($y)) > Land::LIMIT) {
                throw $refusal;
            }
            $unique[Footprint::key($x, $y)] = ['x' => $x, 'y' => $y];
        }

        return array_values($unique);
    }
}
