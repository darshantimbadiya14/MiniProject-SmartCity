<x-admin title="Overview" room="wall">
    <h1 class="wall-line">
        <b>{{ number_format($totals['cities']) }}</b> {{ Str::plural('city', $totals['cities']) }},
        <b>{{ number_format($totals['population']) }}</b> {{ Str::plural('resident', $totals['population']) }},
        <b>{{ number_format($totals['structures']) }}</b> {{ Str::plural('structure', $totals['structures']) }}
    </h1>
    <p class="wall-sub">{{ number_format($totals['players']) }} {{ Str::plural('account', $totals['players']) }}, {{ $totals['admins'] }} of them admin. ₹{{ number_format($totals['budget']) }} in all the city banks, {{ number_format($totals['tiles']) }} tiles of land owned, and an average score of {{ number_format($totals['score']) }}.</p>

    <section aria-labelledby="wall-cities">
        <h2 id="wall-cities">Leading cities</h2>
        <div class="screens">
            @forelse ($topCities as $city)
                <a href="{{ route('admin.city', $city) }}">
                    <x-city-map :city="$city"/>
                    <span><b>{{ $city->name }}</b> <i>{{ $city->score }}</i></span>
                </a>
            @empty
                <p>No cities yet.</p>
            @endforelse
        </div>
    </section>

    <div class="wall-split">
        <section aria-labelledby="wall-built">
            <h2 id="wall-built">What players build</h2>
            @php($most = max(1, $types->max('placed_count')))
            <ul class="census">
                @foreach ($types as $type)
                    <li>
                        <img src="{{ $type->image() }}" alt="" width="60" height="45" loading="lazy">
                        <span>{{ $type->name }}</span>
                        <span class="census-bar"><i style="width: {{ round($type->placed_count / $most * 100, 1) }}%"></i></span>
                        <b>{{ $type->placed_count }}</b>
                    </li>
                @endforeach
            </ul>
        </section>
        <section aria-labelledby="wall-new">
            <h2 id="wall-new">Newest players</h2>
            <ul class="arrivals">
                @foreach ($newest as $user)
                    <li><a href="{{ route('admin.user', $user) }}"><b>{{ $user->name }}</b><span>{{ $user->email }}</span><time>{{ $user->created_at?->format('j M Y') }}</time></a></li>
                @endforeach
            </ul>
        </section>
    </div>
</x-admin>
