<x-admin title="Players" room="register">
    <div class="book">
        <header>
            <h1>Register of players</h1>
            <form role="search">
                <label class="sr" for="q">Search by name or email</label>
                <input id="q" name="q" type="search" value="{{ $search }}" placeholder="Name or email">
                <button class="key" title="Search"><x-icon name="search"/><span class="sr">Search</span></button>
            </form>
        </header>
        @if ($search !== '')
            <p>{{ $users->total() }} {{ Str::plural('match', $users->total()) }} for “{{ $search }}”. <a href="{{ route('admin.users') }}">Show everyone</a></p>
        @endif
        <div class="scroll">
            <table class="lines">
                <thead><tr><th class="n">No.</th><th>Player</th><th>Email</th><th>City</th><th class="n">Score</th><th class="n">Structures</th><th>Joined</th></tr></thead>
                <tbody>
                    @forelse ($users as $user)
                        <tr>
                            <td class="n">{{ $user->id }}</td>
                            <td><a href="{{ route('admin.user', $user) }}"><b>{{ $user->name }}</b></a>@if ($user->is_admin) <span class="badge">Admin</span>@endif</td>
                            <td>{{ $user->email }}</td>
                            <td>@if ($user->city)<a href="{{ route('admin.city', $user->city) }}">{{ $user->city->name }}</a>@else<span class="muted">No city</span>@endif</td>
                            <td class="n">{{ $user->city?->score }}</td>
                            <td class="n">{{ $user->city?->buildings_count }}</td>
                            <td>{{ $user->created_at?->format('j M Y') }}</td>
                        </tr>
                    @empty
                        <tr><td colspan="7">Nobody matches.</td></tr>
                    @endforelse
                </tbody>
            </table>
        </div>
        {{ $users->links('partials.pages') }}
    </div>
</x-admin>
