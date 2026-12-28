<ul class="map-key">
    @foreach (App\Models\BuildingType::CATEGORIES as $key => $label)
        <li><svg viewBox="0 0 10 10" aria-hidden="true"><rect class="map-{{ $key }}" x=".5" y=".5" width="9" height="9"/></svg>{{ $label }}</li>
    @endforeach
    <li><svg viewBox="0 0 10 10" aria-hidden="true"><rect class="map-water" x=".5" y=".5" width="9" height="9"/></svg>Water</li>
</ul>
