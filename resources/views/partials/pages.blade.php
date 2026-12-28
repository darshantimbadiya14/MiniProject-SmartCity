@if ($paginator->hasPages())
    <nav class="pages" aria-label="Pages">
        @if ($paginator->previousPageUrl())<a class="btn btn-quiet" href="{{ $paginator->previousPageUrl() }}">Previous</a>@endif
        <span>Page {{ $paginator->currentPage() }} of {{ $paginator->lastPage() }}</span>
        @if ($paginator->nextPageUrl())<a class="btn btn-quiet" href="{{ $paginator->nextPageUrl() }}">Next</a>@endif
    </nav>
@endif
