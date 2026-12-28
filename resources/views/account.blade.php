<x-layout title="Account" :css="['site']" class="desk">
    <x-site-nav/>
    <main>
        <div class="id-card">
            <div class="id-map">
                @if ($city)
                    <x-city-map :city="$city"/>
                @else
                    <p>No city founded yet</p>
                @endif
            </div>
            <div class="id-body">
                <p class="id-kind">{{ $user->is_admin ? 'Administrator' : 'Mayor' }}</p>
                <h1>{{ $user->name }}</h1>
                @if ($city)
                    <dl>
                        <div><dt>City</dt><dd>{{ $city->name }}</dd></div>
                        <div><dt>Standing</dt><dd>{{ $city->rank() }}</dd></div>
                        <div><dt>Score</dt><dd>{{ $city->score }}</dd></div>
                        <div><dt>Residents</dt><dd>{{ number_format($city->population) }}</dd></div>
                    </dl>
                @endif
                <p class="id-since">In office since {{ $user->created_at?->format('j F Y') ?? 'the beginning' }}</p>
            </div>
        </div>

        <x-flash/>

        <div class="papers">
            <form class="paper" method="post" action="{{ route('account.profile') }}">
                @csrf @method('put')
                <h2>Your details</h2>
                <x-field bag="profile" name="name" label="Name" :value="$user->name" maxlength="100" autocomplete="name" required/>
                <x-field bag="profile" name="email" type="email" label="Email" :value="$user->email" maxlength="150" autocomplete="email" help="You sign in with this address." required/>
                <button class="btn">Save details</button>
            </form>
            <form class="paper" method="post" action="{{ route('account.password') }}">
                @csrf @method('put')
                <h2>Change password</h2>
                <x-field bag="password" name="current_password" type="password" label="Current password" autocomplete="current-password" required/>
                <x-field bag="password" name="new_password" type="password" label="New password" minlength="6" autocomplete="new-password" help="At least 6 characters." required/>
                <x-field bag="password" name="new_password_confirmation" type="password" label="New password again" minlength="6" autocomplete="new-password" required/>
                <button class="btn">Change password</button>
            </form>
        </div>

        <form class="leave" method="post" action="{{ route('logout') }}">
            @csrf
            <button class="btn btn-quiet"><x-icon name="door"/> Sign out</button>
        </form>
    </main>
</x-layout>
