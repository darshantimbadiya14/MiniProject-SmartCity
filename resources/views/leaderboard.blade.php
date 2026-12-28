<x-layout title="Leaderboard" :css="['site']" class="skyline-page">
    <x-site-nav/>
    <main>
        <header class="skyline-head">
            <h1>The skyline</h1>
            <p>{{ $worldCount === 1 ? 'One city' : number_format($worldCount).' cities' }}, one tower each. The better the city, the taller it stands.</p>
        </header>

        @if ($standings === [])
            <p class="skyline-empty">No cities yet. <a href="{{ route('play') }}">Build the first one</a>.</p>
        @else
            @php($best = max(1, max(array_column($standings, 'score'))))
            <div class="skyline" aria-hidden="true">
                @foreach ($standings as $row)
                    <div class="tower {{ $row['is_you'] ? 'tower-you' : '' }}" style="--h: {{ round($row['score'] / $best, 3) }}; --i: {{ $loop->index }}">
                        <span class="tower-score">{{ $row['score'] }}</span>
                        <span class="tower-block"></span>
                    </div>
                @endforeach
            </div>

            <ol class="roll">
                @foreach ($standings as $row)
                    <li @class(['you' => $row['is_you']])>
                        <b class="roll-rank">{{ $row['rank'] }}</b>
                        <span class="roll-city"><strong>{{ $row['city_name'] }}</strong> <small>{{ $row['title'] }}, led by {{ $row['is_you'] ? 'you' : $row['owner_name'] }}</small></span>
                        <span class="roll-pop">{{ number_format($row['population']) }} {{ Str::plural('resident', $row['population']) }}</span>
                        <b class="roll-score">{{ $row['score'] }}</b>
                    </li>
                @endforeach
            </ol>
        @endif
    </main>
</x-layout>
