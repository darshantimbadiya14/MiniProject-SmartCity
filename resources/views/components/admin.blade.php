@props(['title', 'room'])
<x-layout :title="$title.' · Admin'" :css="['site', 'admin']" :class="'admin room-'.$room">
    <header class="admin-bar">
        <a class="brand sign" href="{{ route('home') }}">Smart City</a>
        <nav aria-label="Admin">
            @foreach (['overview' => 'Overview', 'users' => 'Players', 'cities' => 'Cities', 'buildings' => 'Buildings', 'settings' => 'Settings'] as $route => $label)
                @php($here = request()->routeIs('admin.'.$route, 'admin.'.Str::singular($route)))
                <a href="{{ route('admin.'.$route) }}" @if ($here) aria-current="page" @endif>{{ $label }}</a>
            @endforeach
        </nav>
        <div class="admin-you">
            <a href="{{ route('play') }}">Play</a>
            <form method="post" action="{{ route('logout') }}">@csrf<button type="submit">Sign out</button></form>
        </div>
    </header>
    <main class="admin-main">
        <x-flash/>
        {{ $slot }}
    </main>
</x-layout>
