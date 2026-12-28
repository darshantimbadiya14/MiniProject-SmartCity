@props(['code', 'title'])
<x-layout :title="$title" :css="['site']" class="roadblock">
    <main>
        <div class="diamond" aria-hidden="true"><b>{{ $code }}</b></div>
        <h1>{{ $title }}</h1>
        <p>{{ $slot }}</p>
        <a class="btn btn-big" href="{{ url('/') }}">Back to the main road</a>
    </main>
</x-layout>
