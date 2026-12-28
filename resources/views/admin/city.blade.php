<x-admin :title="$city->name" room="atlas">
    <div class="atlas">
        <div class="atlas-map">
            <x-city-map :city="$city" labels/>
            @include('partials.map-key')
        </div>
        <div class="atlas-notes">
            <h1>{{ $city->name }}</h1>
            <p>{{ $city->rank() }}, run by <a href="{{ route('admin.user', $city->user) }}">{{ $city->user->name }}</a></p>
            <dl class="atlas-facts">
                <div><dt>Budget</dt><dd>₹{{ number_format($city->budget) }}</dd></div>
                <div><dt>Residents</dt><dd>{{ number_format($city->population) }}</dd></div>
                <div><dt>Happiness</dt><dd>{{ $city->happiness }}</dd></div>
                <div><dt>Score</dt><dd>{{ $city->score }}</dd></div>
                <div><dt>Land</dt><dd>{{ number_format($city->tiles->count()) }} tiles</dd></div>
            </dl>
            <h2>The books</h2>
            @include('partials.ledger')
        </div>
    </div>
    <section class="atlas-index">
        <h2>Index of structures</h2>
        @include('partials.breakdown')
    </section>
</x-admin>
