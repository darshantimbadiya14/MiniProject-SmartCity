@if (session('notice'))
    <p class="flash" role="status"><x-icon name="check"/> {{ session('notice') }}</p>
@endif
@if (session('problem'))
    <p class="flash flash-bad" role="alert"><x-icon name="alert"/> {{ session('problem') }}</p>
@endif
