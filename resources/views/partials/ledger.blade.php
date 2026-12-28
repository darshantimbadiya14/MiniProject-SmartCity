{{-- A city's books, from figures the economy itself produced. --}}
<dl class="ledger-lines">
    <div><dt>Business income</dt><dd>+₹{{ number_format($economy['building_income'], 2) }}</dd></div>
    <div><dt>Taxes at {{ round($economy['tax_rate'] * 100) }}%</dt><dd>+₹{{ number_format($economy['tax_revenue'], 2) }}</dd></div>
    <div><dt>Upkeep</dt><dd>−₹{{ number_format($economy['upkeep'], 2) }}</dd></div>
    <div class="total"><dt>Net each tick</dt><dd @class(['tone-bad' => $economy['net_per_tick'] < 0])>{{ $economy['net_per_tick'] < 0 ? '−' : '+' }}₹{{ number_format(abs($economy['net_per_tick']), 2) }}</dd></div>
    <div><dt>Homes for</dt><dd>{{ number_format($economy['housing_capacity']) }}</dd></div>
    <div><dt>Population heading for</dt><dd>{{ number_format($economy['population_target']) }}</dd></div>
</dl>
