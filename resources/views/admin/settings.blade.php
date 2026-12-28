<x-admin title="Settings" room="panel">
    <form class="console" method="post" action="{{ route('admin.settings.update') }}">
        @csrf @method('put')
        <header>
            <h1>Game settings</h1>
            <p>Changes apply to every city from its next refresh. Starting values only affect new cities.</p>
        </header>
        <div class="console-grid">
            @foreach ($settings as $key => [$label, $help, $type, $min, $max])
                <div class="console-unit">
                    <x-field :name="$key" type="number" :label="$label" :value="$values[$key] ?? ''" :help="$help" :min="$min" :max="$max" :step="$type === 'integer' ? 1 : 0.01" required/>
                </div>
            @endforeach
            @foreach ($locked as $key => $why)
                <div class="console-unit console-fixed">
                    <b>{{ Str::headline($key) }}</b>
                    <output>{{ $values[$key] }}</output>
                    <p>{{ $why }}</p>
                </div>
            @endforeach
        </div>
        <button class="btn btn-big">Save settings</button>
    </form>
</x-admin>
