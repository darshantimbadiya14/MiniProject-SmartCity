<x-layout title="Admin sign in" :css="['site', 'admin']" class="vault">
    <main>
        <x-icon name="shield"/>
        <h1>Control room</h1>
        <p>For administrators only.</p>
        <x-flash/>
        <form method="post" action="{{ route('admin.login') }}">
            @csrf
            <x-field name="email" type="email" label="Email" autocomplete="email" required autofocus/>
            <x-field name="password" type="password" label="Password" autocomplete="current-password" required/>
            <button class="btn">Unlock</button>
        </form>
        <a href="{{ route('home') }}">Back to the front page</a>
    </main>
</x-layout>
