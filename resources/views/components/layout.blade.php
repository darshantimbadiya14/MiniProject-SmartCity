@props(['title' => null, 'css' => [], 'description' => null])
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="base-url" content="{{ rtrim(url('/'), '/') }}">
    <meta name="theme-color" content="#0b2620">
    @if ($description)
        <meta name="description" content="{{ $description }}">
    @endif
    <title>{{ $title ? $title.' · Smart City Simulator' : 'Smart City Simulator' }}</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    <link rel="preload" href="{{ asset('fonts/overpass-latin-wght-normal.woff2') }}" as="font" type="font/woff2" crossorigin>
    @foreach (['base', ...$css] as $sheet)
        <link rel="stylesheet" href="{{ asset("css/{$sheet}.css") }}?v={{ @filemtime(public_path("css/{$sheet}.css")) }}">
    @endforeach
    {{ $head ?? '' }}
</head>
<body {{ $attributes }}>
    @include('partials.icons')
    {{ $slot }}
</body>
</html>
