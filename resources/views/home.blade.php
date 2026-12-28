<x-layout :css="['site']" class="home" description="A city-building game in your browser. Lay roads, bridge rivers, keep the traffic moving, and grow an empty valley into a metropolis with no limits.">
    <section class="hero" data-time="day">
        @foreach (['day' => 'The city in the morning', 'dusk' => '', 'night' => ''] as $time => $alt)
            <img class="hero-scene" data-scene="{{ $time }}" alt="{{ $alt }}" width="2000" height="1125"
                @if ($time === 'day') src="{{ asset('img/scene-day.webp') }}" fetchpriority="high" @else data-src="{{ asset("img/scene-{$time}.webp") }}" @endif>
        @endforeach
        <x-site-nav/>

        <div class="gantry">
            <div class="gantry-board sign">
                <h1>Smart City Simulator</h1>
                <p>Land without end. Lay the roads, bridge the rivers, keep the traffic moving, and see how far your city grows.</p>
                <div class="gantry-actions">
                    @auth
                        <a class="btn btn-big" href="{{ route('play') }}">Return to your city</a>
                    @else
                        <a class="btn btn-big" href="{{ route('register') }}">Found your city</a>
                        <a class="gantry-link" href="{{ route('login') }}">I already have one</a>
                    @endauth
                </div>
            </div>
        </div>

        <div class="daylight" role="group" aria-label="Time of day">
            @foreach (['day' => ['sun', 'Morning'], 'dusk' => ['sunset', 'Dusk'], 'night' => ['moon', 'Night']] as $time => [$glyph, $label])
                <button type="button" data-time="{{ $time }}" aria-pressed="{{ $time === 'day' ? 'true' : 'false' }}"><x-icon :name="$glyph"/> {{ $label }}</button>
            @endforeach
        </div>
    </section>

    @if ($types->isNotEmpty())
        <section class="street" aria-labelledby="street-title">
            <div class="street-head">
                <div>
                    <h2 id="street-title">Everything on the street is yours to build</h2>
                    <p>Each building pays its way, or keeps people happy. Upgrade it and it grows.</p>
                </div>
                <div class="level-switch" role="group" aria-label="Building level">
                    @foreach ([1, 2, 3] as $level)
                        <button type="button" data-level="{{ $level }}" aria-pressed="{{ $level === 1 ? 'true' : 'false' }}">Level {{ $level }}</button>
                    @endforeach
                </div>
            </div>
            <ul class="street-row" tabindex="0" aria-label="Buildings">
                @foreach ($types->where('category', '!=', 'road') as $type)
                    <li>
                        <img src="{{ $type->image() }}" data-image="{{ $type->image(9) }}" alt="" width="240" height="180" loading="lazy">
                        <h3>{{ $type->name }}</h3>
                        <p>
                            @if ($type->capacity > 0) Room for {{ $type->capacity }} residents
                            @elseif ($type->income > 0) Earns ₹{{ number_format($type->income) }} a tick
                            @elseif ($type->happiness_effect > 0) Lifts happiness by {{ $type->happiness_effect }}
                            @endif
                        </p>
                        <b>₹{{ number_format($type->cost) }}</b>
                    </li>
                @endforeach
            </ul>
        </section>
    @endif

    <section class="tour" aria-labelledby="tour-title">
        <h2 id="tour-title">A city is one big balancing act</h2>
        <div class="tour-map">
            <img src="{{ asset('img/scene-above.webp') }}" alt="A city seen from above" width="2000" height="1125" loading="lazy">
            <ol>
                <li style="--x: 37.5%; --y: 80%"><b>Homes</b> decide how many people can move in.</li>
                <li style="--x: 55%; --y: 34%"><b>Business</b> brings in money, but nobody loves living beside a factory.</li>
                <li style="--x: 56%; --y: 65%"><b>Parks and stadiums</b> lift the mood, and happy cities fill up faster.</li>
                <li style="--x: 79%; --y: 55%"><b>Taxes</b> are yours to set. Push too hard and people pack their bags.</li>
                <li style="--x: 19%; --y: 25%"><b>Roads and bridges</b> carry it all. Widen them before jams cost you.</li>
            </ol>
        </div>
    </section>

    <section class="valley">
        <img src="{{ asset('img/scene-night.webp') }}" alt="" width="2000" height="1125" loading="lazy">
        <div>
            @if ($stats && $stats['cities'] > 0)
                <h2>{{ number_format($stats['cities']) }} {{ Str::plural('city', $stats['cities']) }} already on the map</h2>
                <p>Between them they have {{ number_format($stats['buildings']) }} {{ Str::plural('structure', $stats['buildings']) }} and {{ number_format($stats['population']) }} {{ Str::plural('resident', $stats['population']) }}. There is room for yours.</p>
            @else
                <h2>The first city could be yours</h2>
                <p>Nobody has broken ground yet. There is land in every direction.</p>
            @endif
            <a class="btn btn-big" href="{{ route(auth()->check() ? 'play' : 'register') }}">{{ auth()->check() ? 'Back to work' : 'Break ground' }}</a>
        </div>
    </section>

    <script src="{{ asset('js/home.js') }}" defer></script>
</x-layout>
