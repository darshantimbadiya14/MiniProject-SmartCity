const token = document.querySelector('meta[name="csrf-token"]').content;
const base = document.querySelector('meta[name="base-url"]').content;

/** Calls the game API and returns its data, or throws an Error to show the player. */
async function call(method, path, body) {
    let response;
    try {
        response = await fetch(`${base}/api/${path}`, {
            method,
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
            body: body && JSON.stringify(body),
        });
    } catch {
        throw new Error('No connection to the server. Your last move was not saved.');
    }
    const reply = await response.json().catch(() => null);
    if (response.status === 401 || response.status === 419) {
        document.dispatchEvent(new Event('session:ended'));
    }
    if (!response.ok || reply?.status !== 'success') {
        throw new Error(reply?.message || 'Something went wrong. Please try again.');
    }
    return { ...reply.data, message: reply.message };
}

export const api = {
    city: () => call('GET', 'city'),
    saveCity: (changes) => call('PATCH', 'city', changes),
    leaderboard: () => call('GET', 'leaderboard'),
    place: (tile, type, rotation) => call('POST', 'buildings', { tile_x: tile.x, tile_y: tile.y, building_type_id: type.id, rotation }),
    upgrade: (tile) => call('POST', 'buildings/upgrade', { tile_x: tile.x, tile_y: tile.y }),
    demolish: (tile) => call('POST', 'buildings/demolish', { tile_x: tile.x, tile_y: tile.y }),
    unlock: (tile) => call('POST', 'land', { tile_x: tile.x, tile_y: tile.y }),
    pave: (tiles, type, rotation) => call('POST', 'area/roads', { tiles, building_type_id: type.id, rotation }),
    demolishArea: (tiles) => call('POST', 'area/demolish', { tiles }),
    unlockArea: (tiles) => call('POST', 'area/land', { tiles }),
};
