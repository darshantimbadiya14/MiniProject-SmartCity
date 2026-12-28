<x-layout title="Found a city" :css="['site']" class="survey">
    <a class="brand sign" href="{{ route('home') }}">Smart City</a>
    <main class="deed">
        <div class="deed-plot" aria-hidden="true">
            <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice">
                <path class="contour" d="M-5 40C30 20 60 62 100 40S170 8 205 34M-5 62C34 44 58 86 104 62S172 32 205 58M-5 170c40-22 62 10 104-6s70-34 106-10M-5 190c40-22 62 10 104-6s70-34 106-10"/>
                <path class="stream" d="M160-5c-14 40 14 60-4 100s6 70 14 110"/>
                <g class="plot">
                    @for ($i = 0; $i < 25; $i++)
                        <rect x="{{ 50 + ($i % 5) * 18 }}" y="{{ 58 + intdiv($i, 5) * 18 }}" width="18" height="18"/>
                    @endfor
                </g>
                <rect class="limits" x="50" y="58" width="90" height="90"/>
                <text x="95" y="107" id="plot-name">Your city</text>
                <text class="small" x="95" y="160">Plot granted to the mayor</text>
            </svg>
        </div>
        <form class="deed-form" method="post" action="{{ route('register') }}">
            @csrf
            <h1>Found a city</h1>
            <p class="muted">Sign for the land and the first plot is yours, with a starting budget to build on it.</p>
            <x-field name="city_name" label="Name of the city" maxlength="100" placeholder="My City" help="You can change this later." autocomplete="off"/>
            <x-field name="name" label="Your name" maxlength="100" autocomplete="name" required/>
            <x-field name="email" type="email" label="Email" maxlength="150" autocomplete="email" required/>
            <x-field name="password" type="password" label="Password" minlength="6" autocomplete="new-password" help="At least 6 characters." required/>
            <button class="btn btn-big">Sign the deed</button>
            <p>Already a mayor? <a href="{{ route('login') }}">Sign in</a></p>
        </form>
    </main>
    <script>
        const plot = document.getElementById('plot-name');
        const name = document.querySelector('[name=city_name]');
        const show = () => { const text = name.value.trim() || 'Your city'; plot.textContent = text.length > 16 ? text.slice(0, 15) + '…' : text; };
        name.addEventListener('input', show);
        show();
    </script>
</x-layout>
