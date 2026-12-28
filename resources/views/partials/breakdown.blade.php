<div class="scroll">
    <table class="lines">
        <thead><tr><th>Structure</th><th>Level</th><th class="n">Count</th><th class="n">Income</th><th class="n">Upkeep</th><th class="n">Residents</th><th class="n">Mood</th></tr></thead>
        <tbody>
            @forelse ($breakdown as $row)
                <tr>
                    <td><img src="{{ $row['type']->image($row['type']->category === 'road' ? 1 : $row['level']) }}" alt="" width="48" height="36" loading="lazy"> {{ $row['type']->name }}</td>
                    <td>{{ $row['type']->category === 'road' ? '' : $row['level'] }}</td>
                    <td class="n">{{ $row['count'] }}</td>
                    <td class="n">{{ $row['stats']['income'] ? '₹'.number_format($row['stats']['income'], 2) : '' }}</td>
                    <td class="n">{{ $row['stats']['upkeep'] ? '₹'.number_format($row['stats']['upkeep'], 2) : '' }}</td>
                    <td class="n">{{ $row['stats']['capacity'] ?: '' }}</td>
                    <td class="n">{{ $row['stats']['happiness'] ?: '' }}</td>
                </tr>
            @empty
                <tr><td colspan="7" class="muted">Nothing built yet.</td></tr>
            @endforelse
        </tbody>
    </table>
</div>
