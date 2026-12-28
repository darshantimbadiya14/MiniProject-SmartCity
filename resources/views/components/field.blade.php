@props(['name', 'label', 'type' => 'text', 'value' => null, 'help' => null, 'bag' => 'default'])
@php($error = $errors->getBag($bag)->first($name))
@php($id = 'f-'.$bag.'-'.$name)
<div class="field">
    <label for="{{ $id }}">{{ $label }}</label>
    <input id="{{ $id }}" name="{{ $name }}" type="{{ $type }}"
        @if ($type !== 'password') value="{{ $error || $errors->getBag($bag)->any() ? old($name, $value) : $value ?? old($name) }}" @endif
        @if ($error || $help) aria-describedby="{{ $id }}-note" @endif
        @if ($error) aria-invalid="true" @endif
        {{ $attributes }}>
    @if ($error)
        <p class="field-error" id="{{ $id }}-note">{{ $error }}</p>
    @elseif ($help)
        <p class="field-help" id="{{ $id }}-note">{{ $help }}</p>
    @endif
</div>
