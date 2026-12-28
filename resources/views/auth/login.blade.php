<x-layout title="Sign in" :css="['site']" class="gate">
    <a class="brand sign" href="{{ route('home') }}">Smart City</a>
    <main class="gate-booth">
        <h1>Welcome back, Mayor</h1>
        <p class="muted">The lights are on. Your city has been waiting.</p>
        <x-flash/>
        <form method="post" action="{{ route('login') }}">
            @csrf
            <x-field name="email" type="email" label="Email" autocomplete="email" required autofocus/>
            <x-field name="password" type="password" label="Password" autocomplete="current-password" required/>
            <button class="btn btn-big">Enter the city</button>
        </form>
        <p>New here? <a href="{{ route('register') }}">Found your first city</a></p>
    </main>
</x-layout>
