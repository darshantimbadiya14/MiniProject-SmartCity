<x-admin :title="$user->name" room="dossier">
    <article class="folder">
        <p class="folder-tab">File {{ $user->id }}</p>
        <div class="folder-page">
            <header>
                <h1>{{ $user->name }} @if ($user->is_admin)<span class="badge">Admin</span>@endif</h1>
                <p>{{ $user->email }}. Joined {{ $user->created_at?->format('j F Y') ?? 'before records began' }}.</p>
            </header>

            @if ($city)
                <div class="folder-city">
                    <a class="photo" href="{{ route('admin.city', $city) }}"><x-city-map :city="$city"/><span>{{ $city->name }}</span></a>
                    <div>
                        <p class="folder-facts">{{ $city->rank() }} with a score of <b>{{ $city->score }}</b>, <b>{{ number_format($city->population) }}</b> {{ Str::plural('resident', $city->population) }}, happiness at <b>{{ $city->happiness }}</b> and <b>₹{{ number_format($city->budget) }}</b> in the bank.</p>
                        @include('partials.ledger')
                    </div>
                </div>
                <h2>Structures</h2>
                @include('partials.breakdown')
            @else
                <p class="muted">This player has not founded a city.</p>
            @endif
        </div>

        @if ($user->is(auth()->user()))
            <p class="folder-note">This is your own account, so its access cannot be changed here.</p>
        @else
            <div class="folder-actions">
                <form method="post" action="{{ route('admin.user.role', $user) }}">
                    @csrf @method('put')
                    <input type="hidden" name="is_admin" value="{{ $user->is_admin ? 0 : 1 }}">
                    <button class="btn btn-sign"><x-icon name="shield"/> {{ $user->is_admin ? 'Remove admin access' : 'Make admin' }}</button>
                </form>
                <details>
                    <summary class="btn btn-quiet"><x-icon name="demolish"/> Delete account</summary>
                    <form method="post" action="{{ route('admin.user.destroy', $user) }}">
                        @csrf @method('delete')
                        <p>This deletes {{ $user->name }}{{ $city ? " and everything in {$city->name}" : '' }}. It cannot be undone.</p>
                        <button class="btn btn-danger">Delete for good</button>
                    </form>
                </details>
            </div>
        @endif
    </article>
</x-admin>
