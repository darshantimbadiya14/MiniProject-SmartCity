<header class="site-nav">
    <a class="brand sign" href="{{ route('home') }}">Smart City</a>
    <nav aria-label="Main">
        @auth
            <a href="{{ route('leaderboard') }}" @if(request()->routeIs('leaderboard')) aria-current="page" @endif>Leaderboard</a>
            <a href="{{ route('account') }}" @if(request()->routeIs('account')) aria-current="page" @endif>Account</a>
            <a class="btn" href="{{ route('play') }}">Play</a>
        @else
            <a href="{{ route('login') }}">Sign in</a>
            <a class="btn" href="{{ route('register') }}">Found a city</a>
        @endauth
    </nav>
</header>
