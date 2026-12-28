<x-admin title="Cities" room="gallery">
    <header class="gallery-head">
        <h1>City plans</h1>
        <nav aria-label="Sort cities">
            <span>Sort by</span>
            @foreach ($sorts as $key => $label)
                <a href="{{ route('admin.cities', ['sort' => $key]) }}" @if ($sort === $key) aria-current="true" @endif>{{ $label }}</a>
            @endforeach
        </nav>
    </header>
    <div class="plans">
        @forelse ($cities as $city)
            <a class="plan" href="{{ route('admin.city', $city) }}">
                <x-city-map :city="$city"/>
                <strong>{{ $city->name }}</strong>
                <span>{{ $city->user->name }}</span>
                <span class="plan-fact">
                    {{ match ($sort) {
                        'population' => number_format($city->population).' '.Str::plural('resident', $city->population),
                        'budget' => '₹'.number_format($city->budget),
                        'buildings_count' => $city->buildings_count.' '.Str::plural('structure', $city->buildings_count),
                        'created_at' => 'Founded '.($city->created_at ? \Illuminate\Support\Carbon::parse($city->created_at)->format('j M Y') : ''),
                        default => 'Score '.$city->score,
                    } }}
                </span>
            </a>
        @empty
            <p>No cities yet.</p>
        @endforelse
    </div>
    {{ $cities->links('partials.pages') }}
</x-admin>
