@props(['city', 'labels' => false])
{{-- A plan of the city drawn from its tiles: land, roads, and buildings by kind. --}}
<svg {{ $attributes->class('city-map') }} viewBox="0 0 20 20" role="img" aria-label="Map of {{ $city->name }}">
    <rect class="map-wild" width="20" height="20"/>
    @foreach ($city->tiles as $tile)
        <rect class="map-land" x="{{ $tile->tile_x }}" y="{{ $tile->tile_y }}" width="1.02" height="1.02"/>
    @endforeach
    @foreach ($city->buildings as $building)
        @php($tiles = collect($building->footprint()))
        @php($gap = $building->type->category === 'road' ? 0 : .12)
        <rect class="map-{{ $building->type->category }}" x="{{ $tiles->min('x') + $gap }}" y="{{ $tiles->min('y') + $gap }}"
            width="{{ $tiles->max('x') - $tiles->min('x') + 1.02 - 2 * $gap }}" height="{{ $tiles->max('y') - $tiles->min('y') + 1.02 - 2 * $gap }}">
            @if ($labels)<title>{{ $building->type->name }}, level {{ $building->level }} ({{ $building->tile_x }}, {{ $building->tile_y }})</title>@endif
        </rect>
    @endforeach
</svg>
