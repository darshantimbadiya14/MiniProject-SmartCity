<x-layout title="Play" :css="['game']" class="game">
    <x-slot:head>
        <script type="importmap">
            {!! json_encode(['imports' => [
                'three' => asset('vendor/three/three.module.min.js'),
                'three/addons/' => asset('vendor/three/addons').'/',
            ]], JSON_UNESCAPED_SLASHES) !!}
        </script>
    </x-slot>

    <div id="world"></div>

    <div id="loading" class="loading">
        <p class="loading-sign"><strong>Smart City</strong><span id="loading-text">Opening the roads…</span></p>
    </div>

    <header class="hud">
        <button class="plate nameplate" id="open-hall" type="button" title="City Hall">
            <span class="nameplate-rank" id="hud-rank">Hamlet</span>
            <strong id="hud-name">Your city</strong>
        </button>

        <div class="plate stats" aria-label="City figures">
            <div class="stat" title="Money in the bank, and what each tick adds">
                <x-icon name="coin" class="tone-money"/>
                <div><b id="hud-budget">₹0</b><small><span id="hud-net">₹0</span> a tick</small></div>
            </div>
            <div class="stat" title="Residents, out of the homes you have built">
                <x-icon name="people" class="tone-people"/>
                <div><b id="hud-population">0</b><small>room for <span id="hud-capacity">0</span></small></div>
            </div>
            <div class="stat" title="How content residents are, out of 100">
                <x-icon name="smile" class="tone-mood"/>
                <div><b id="hud-happiness">0</b><small>happiness</small></div>
            </div>
            <button class="stat stat-traffic" type="button" id="toggle-traffic" aria-pressed="false" title="How freely traffic moves. Click to see which roads are busy (T)">
                <x-icon name="traffic" class="tone-traffic"/>
                <div><b id="hud-flow">100%</b><small id="hud-jams">traffic flow</small></div>
            </button>
            <div class="stat" title="Your score out of 1000">
                <x-icon name="star" class="tone-score"/>
                <div><b id="hud-score">0</b><small id="hud-next">score</small></div>
            </div>
            <button class="stat stat-tax" type="button" id="open-tax" title="Change the tax rate">
                <div><b id="hud-tax">10%</b><small>tax</small></div>
            </button>
        </div>

        <nav class="hud-buttons" aria-label="Game menu">
            <button class="key" type="button" id="open-standings" title="Leaderboard"><x-icon name="trophy"/><span class="sr">Leaderboard</span></button>
            <button class="key" type="button" id="toggle-sound" title="Sound"><x-icon name="sound"/><span class="sr">Sound</span></button>
            <button class="key" type="button" id="open-menu" title="Menu"><x-icon name="menu"/><span class="sr">Menu</span></button>
        </nav>
    </header>

    <button class="goal" id="goal" type="button" hidden>
        <x-icon name="flag"/><span><small>Next goal</small><b id="goal-text"></b></span>
    </button>

    <p class="traffic-key" id="traffic-key" hidden><span>Clear</span><i></i><span>Jammed</span></p>

    <div id="toasts" class="toasts" role="status" aria-live="polite"></div>
    <div id="floats" aria-hidden="true"></div>

    <aside id="inspector" class="panel inspector" aria-label="Selected tile" hidden></aside>

    <div class="view-tools" role="group" aria-label="Camera">
        <button class="key" type="button" data-view="in" title="Zoom in"><x-icon name="plus"/><span class="sr">Zoom in</span></button>
        <button class="key" type="button" data-view="out" title="Zoom out"><x-icon name="minus"/><span class="sr">Zoom out</span></button>
        <button class="key" type="button" data-view="left" title="Turn the view left"><x-icon name="turn-left"/><span class="sr">Turn left</span></button>
        <button class="key" type="button" data-view="right" title="Turn the view right"><x-icon name="turn-right"/><span class="sr">Turn right</span></button>
        <button class="key" type="button" data-view="home" title="Show the whole city"><x-icon name="target"/><span class="sr">Show the whole city</span></button>
    </div>

    <footer class="dock">
        <div class="placing panel" id="placing" hidden>
            <span class="placing-what"><b id="placing-name"></b><small id="placing-hint"></small></span>
            <button class="key" type="button" id="rotate-left" title="Rotate left (Q)"><x-icon name="turn-left"/><span class="sr">Rotate left</span></button>
            <button class="key" type="button" id="rotate-right" title="Rotate right (E)"><x-icon name="turn-right"/><span class="sr">Rotate right</span></button>
            <button class="btn" type="button" id="placing-confirm" hidden>Build here</button>
            <button class="key" type="button" id="placing-cancel" title="Stop building (Esc)"><x-icon name="close"/><span class="sr">Stop building</span></button>
        </div>

        <div class="dock-bar">
            <div class="dock-tabs" role="tablist" aria-label="Building categories">
                @php($icons = ['residential' => 'home', 'commercial' => 'shop', 'industrial' => 'factory', 'road' => 'road', 'service' => 'service', 'other' => 'tree'])
                @foreach (App\Models\BuildingType::CATEGORIES as $key => $label)
                    @if ($types->contains('category', $key))
                        <button class="tab" type="button" role="tab" id="tab-{{ $key }}" data-category="{{ $key }}" aria-controls="shelf" aria-selected="false">
                            <x-icon :name="$icons[$key]"/><span>{{ $label }}</span>
                        </button>
                    @endif
                @endforeach
                <button class="tab tab-tool" type="button" id="area-tool" aria-pressed="false" title="Drag over tiles to buy, pave or clear them together (or hold Shift)">
                    <x-icon name="area"/><span>Select area</span>
                </button>
            </div>

            <div class="shelf" id="shelf" role="tabpanel" hidden>
                @foreach ($types as $type)
                    <button class="lot" type="button" data-type="{{ $type->id }}" data-category="{{ $type->category }}" aria-pressed="false">
                        <img src="{{ $type->image() }}" alt="" width="112" height="84" loading="lazy">
                        <span class="lot-name">{{ $type->name }}</span>
                        <span class="lot-facts">
                            @if ($type->capacity > 0)<i class="tone-people">{{ $type->capacity }} residents</i>@endif
                            @if ($type->income > 0)<i class="tone-money">+₹{{ number_format($type->income) }}</i>@endif
                            @if ($type->happiness_effect)<i class="{{ $type->happiness_effect > 0 ? 'tone-mood' : 'tone-bad' }}">{{ $type->happiness_effect > 0 ? '+' : '−' }}{{ abs($type->happiness_effect) }} mood</i>@endif
                            @if ($type->category === 'road')<i>{{ ['road' => 2, 'road_4lane' => 4, 'road_6lane' => 6][$type->model_key] ?? 2 }} lanes</i>@endif
                            @if ($type->tile_width * $type->tile_height > 1)<i>{{ $type->tile_width }}×{{ $type->tile_height }} tiles</i>@endif
                        </span>
                        <span class="price">₹{{ number_format($type->cost) }}</span>
                    </button>
                @endforeach
            </div>
        </div>
    </footer>

    <dialog id="hall" class="sheet hall" aria-labelledby="hall-title">
        <form id="hall-form" method="dialog">
            <header class="sheet-head">
                <h2 id="hall-title" tabindex="-1" autofocus>City Hall</h2>
                <button class="key" type="button" data-close><x-icon name="close"/><span class="sr">Close</span></button>
            </header>
            <div class="hall-grid">
                <div>
                    <div class="field">
                        <label for="hall-name">City name</label>
                        <input id="hall-name" maxlength="100" required autocomplete="off">
                    </div>
                    <div class="field">
                        <label for="hall-tax">Tax rate <output id="hall-tax-value" for="hall-tax">10%</output></label>
                        <input id="hall-tax" type="range" min="0" max="30" step="1">
                        <p class="field-help" id="hall-tax-note"></p>
                    </div>
                    <h3>Score <span id="hall-score"></span></h3>
                    <ul class="bars" id="hall-bars"></ul>
                </div>
                <div class="ledger">
                    <h3>Each tick</h3>
                    <dl id="hall-money"></dl>
                    <h3>Housing</h3>
                    <dl id="hall-people"></dl>
                    <h3>Traffic</h3>
                    <dl id="hall-traffic"></dl>
                </div>
            </div>
            <p class="form-error" id="hall-error" role="alert"></p>
            <footer class="sheet-foot"><button class="btn" type="submit">Save changes</button></footer>
        </form>
    </dialog>

    <dialog id="standings" class="sheet standings" aria-labelledby="standings-title">
        <header class="sheet-head">
            <h2 id="standings-title">Leaderboard</h2>
            <button class="key" type="button" data-close><x-icon name="close"/><span class="sr">Close</span></button>
        </header>
        <ol id="standings-list" class="standings-list"></ol>
        <footer class="sheet-foot"><a class="btn btn-quiet" href="{{ route('leaderboard') }}">See the full skyline</a></footer>
    </dialog>

    <dialog id="menu" class="sheet menu" aria-labelledby="menu-title">
        <header class="sheet-head">
            <h2 id="menu-title">Menu</h2>
            <button class="key" type="button" data-close><x-icon name="close"/><span class="sr">Close</span></button>
        </header>
        <fieldset class="choice" id="daylight">
            <legend>Time of day</legend>
            @foreach (['auto' => ['clock', 'Passing'], 'day' => ['sun', 'Day'], 'sunset' => ['sunset', 'Sunset'], 'night' => ['moon', 'Night']] as $value => [$glyph, $label])
                <label><input type="radio" name="daylight" value="{{ $value }}"><span><x-icon :name="$glyph"/>{{ $label }}</span></label>
            @endforeach
        </fieldset>
        <fieldset class="choice" id="quality">
            <legend>Graphics</legend>
            @foreach (['low' => 'Fast', 'medium' => 'Balanced', 'high' => 'Best'] as $value => $label)
                <label><input type="radio" name="quality" value="{{ $value }}"><span>{{ $label }}</span></label>
            @endforeach
        </fieldset>
        <details class="controls">
            <summary><x-icon name="help"/> Controls</summary>
            <dl>
                <dt>Turn the view</dt><dd>Drag, or two fingers</dd>
                <dt>Move around</dt><dd>Right-drag, WASD or arrow keys, one finger</dd>
                <dt>Zoom</dt><dd>Scroll or pinch</dd>
                <dt>Lay a road</dt><dd>Pick a road, then drag. Over water it becomes a bridge</dd>
                <dt>Widen a road</dt><dd>Drag a wider road over it, or click it</dd>
                <dt>See the traffic</dt><dd>T, or the traffic figure at the top</dd>
                <dt>Expand the city</dt><dd>Build on any land. The price of the land is added</dd>
                <dt>Rotate a building</dt><dd>Q and E</dd>
                <dt>Select an area</dt><dd>Shift and drag</dd>
                <dt>Cancel</dt><dd>Esc</dd>
            </dl>
        </details>
        <nav class="menu-links">
            <a href="{{ route('account') }}"><x-icon name="user"/> Account</a>
            @if (auth()->user()->is_admin)
                <a href="{{ route('admin.overview') }}"><x-icon name="shield"/> Admin</a>
            @endif
            <a href="{{ route('home') }}"><x-icon name="home"/> Front page</a>
            <form method="post" action="{{ route('logout') }}">@csrf<button type="submit"><x-icon name="door"/> Sign out</button></form>
        </nav>
    </dialog>

    <script id="building-types" type="application/json">@json($types)</script>
    <script type="module" src="{{ asset('js/game/main.js') }}"></script>
</x-layout>
