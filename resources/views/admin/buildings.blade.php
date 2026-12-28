<x-admin title="Buildings" room="blueprint">
    <header>
        <h1>Building plans</h1>
        <p>Prices and effects at level 1. Higher levels scale up from these.</p>
    </header>
    @foreach ($types as $category => $group)
        <h2>{{ $group[0]->categoryLabel() }}</h2>
        <div class="specs">
            @foreach ($group as $type)
                @php($bag = 'building'.$type->id)
                @php($bad = $errors->getBag($bag))
                <form class="spec" id="{{ $type->code }}" method="post" action="{{ route('admin.building.update', $type) }}">
                    @csrf @method('put')
                    <div class="spec-art">
                        <img src="{{ $type->image() }}" alt="" width="200" height="150" loading="lazy">
                        <h3>{{ $type->name }}</h3>
                        <small>{{ $type->tile_width }}×{{ $type->tile_height }} {{ Str::plural('tile', $type->tile_width * $type->tile_height) }}, {{ $type->placed_count }} built</small>
                    </div>
                    <div class="spec-fields">
                        @foreach (['cost' => 'Price ₹', 'income' => 'Income ₹', 'upkeep' => 'Upkeep ₹', 'capacity' => 'Homes for', 'happiness_effect' => 'Mood'] as $key => $label)
                            <label>{{ $label }}
                                <input name="{{ $key }}" type="number" step="{{ in_array($key, ['capacity', 'happiness_effect']) ? 1 : 0.01 }}" @if ($key !== 'happiness_effect') min="0" @else min="-100" max="100" @endif
                                    value="{{ $bad->any() ? old($key) : $type->$key }}" required @if ($bad->has($key)) aria-invalid="true" @endif>
                            </label>
                        @endforeach
                    </div>
                    @if ($bad->any())<p class="field-error">{{ $bad->first() }}</p>@endif
                    <button class="btn">Save</button>
                </form>
            @endforeach
        </div>
    @endforeach
</x-admin>
