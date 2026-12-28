import { Engine } from './world/engine.js';
import { footprintTiles, isWater, tileKey } from './world/shape.js';
import { isRoad, laneCount } from './world/roads.js';
import { opposite } from './world/network.js';
import { api } from './api.js';
import { sound } from './sound.js';
import { $, $$, el, plural, recall, remember, rupees } from './store.js';
import { CityHall, Hud, Inspector, showStandings } from './hud.js';

const REFRESH_MS = 25000;
const CLICK_SLOP = 6;
const MOST_TILES = 1600; // in one move, the same limit the server has
const HOURS = { day: 11, sunset: 17.9, night: 21.5 };

const types = new Map(JSON.parse($('#building-types').textContent).map((type) => [type.id, type]));
const touchFirst = window.matchMedia('(pointer: coarse)').matches;
// Phones and small laptops start one step down; the player can always change it.
const quality = recall('quality', touchFirst ? 'low' : 'medium');
const daylight = recall('daylight', 'auto');

let state = null;
let tool = null; // building type being placed
let rotation = 0;
let turned = false; // the player chose the rotation, so leave it alone
let hovered = null;
let selected = null; // tile whose panel is open
let area = null; // finished area selection
let drag = null; // { kind: 'area' | 'road', from, to }
let areaTool = false;
let press = null;
let busy = false;

let engine;
try {
    engine = new Engine($('#world'), { quality, hour: HOURS[daylight] ?? 9, running: daylight === 'auto' });
} catch (error) {
    console.error(error);
    $('#loading-text').textContent = 'This browser cannot show 3D graphics. Turn on hardware acceleration or try another browser.';
    throw error;
}
window.smartCity = { engine }; // handy when debugging from the console
const hud = new Hud();
const inspector = new Inspector(act);
const hall = new CityHall(async (changes) => {
    Object.assign(state, await api.saveCity(changes));
    showFigures();
    hud.toast('City settings saved.');
});

// ---- State ----------------------------------------------------------------

const owns = (tile) => engine.terrain.owned.has(tileKey(tile.x, tile.y));
const landPrice = (tiles) => tiles.filter((tile) => !owns(tile)).length * state.tile_unlock_cost;
const roads = [...types.values()].filter((type) => isRoad(type.model_key)).sort((a, b) => laneCount(a.model_key) - laneCount(b.model_key));
const lanesAt = (tile) => {
    const record = engine.city.at(tile.x, tile.y);
    return record && isRoad(record.model_key) ? laneCount(record.model_key) : 0;
};
const nextWider = (lanes) => roads.find((type) => laneCount(type.model_key) > lanes);

/** What a road type costs on one tile, or null where it cannot go or changes nothing. */
function roadPrice(tile, type) {
    const record = engine.city.at(tile.x, tile.y);
    const factor = isWater(tile.x, tile.y) ? state.bridge_factor : 1;
    if (!record) {
        return type.cost * factor + landPrice([tile]);
    }
    const lanes = lanesAt(tile);
    return lanes && lanes < laneCount(type.model_key) ? Math.max(0, type.cost - types.get(record.building_type_id).cost) * factor : null;
}
const roadsPrice = (tiles, type) => tiles.reduce((sum, tile) => sum + (roadPrice(tile, type) || 0), 0);

function showFigures() {
    hud.show(state);
    hud.goal(state);
    engine.setFigures(state.city.population, state.traffic_loads);
    $$('.lot').forEach((lot) => lot.classList.toggle('too-dear', types.get(Number(lot.dataset.type)).cost > state.city.budget));
    if (hall.dialog.open) {
        hall.figures(state);
    }
}

let refreshing = 0;
async function refresh() {
    const ticket = ++refreshing;
    const fresh = await api.city();
    // A newer request or a move in progress has fresher news than this one.
    if (ticket === refreshing && !busy) {
        // Catch up with moves made in another tab or on another device.
        if (fresh.placed_buildings.length !== engine.city.records.size || fresh.unlocked_tiles.length !== engine.terrain.owned.size) {
            engine.load(fresh);
        }
        state = fresh;
        showFigures();
    }
}
const refreshQuietly = () => refresh().catch(() => {});

const line = []; // moves waiting for the one before them to be saved

/** Runs moves against the server one at a time, in the order they were made. */
async function move(request, apply) {
    if (busy) {
        if (line.length < 20) {
            line.push([request, apply]);
        }
        return;
    }
    busy = true;
    inspector.busy(true);
    document.body.classList.add('working');
    try {
        const result = await request();
        hud.budget(result.budget);
        state.city.budget = result.budget;
        apply(result);
    } catch (error) {
        hud.refuse(error.message);
        renderPanel();
    } finally {
        busy = false;
        inspector.node.classList.remove('busy');
        document.body.classList.remove('working');
    }
    if (line.length) {
        move(...line.shift());
    } else {
        refreshQuietly();
    }
}

// ---- Building -------------------------------------------------------------

function choose(type, { keepSelection = false } = {}) {
    tool = type;
    rotation = 0;
    turned = false;
    if (type) {
        setAreaTool(false);
        openCategory(type.category);
    }
    engine.setGhost(type);
    engine.showPath([]);
    if (type && !keepSelection) {
        deselect();
    }
    // With a road in hand, dragging lays road instead of turning the view.
    lockCamera(isRoad(type?.model_key));

    $$('.lot').forEach((lot) => lot.setAttribute('aria-pressed', String(Number(lot.dataset.type) === type?.id)));
    $('#placing').hidden = !type;
    $('#placing-confirm').hidden = true;
    if (type) {
        $('#placing-name').textContent = type.name;
        showHint();
    }
    if (area) {
        renderPanel();
    }
    showGhost();
}

function lockCamera(locked) {
    engine.controls.mouseButtons.LEFT = locked ? null : 0;
    engine.controls.touches.ONE = locked ? null : 1;
}

const footprint = (tile, turn = rotation) => footprintTiles(tile.x, tile.y, tool.tile_width, tool.tile_height, turn);

function canPlace(tile) {
    const road = isRoad(tool.model_key);
    return footprint(tile).every((t) => !engine.city.at(t.x, t.y) && (road || !isWater(t.x, t.y))) && placePrice(tile) <= state.city.budget;
}

const placePrice = (tile) => (isRoad(tool.model_key) ? roadPrice(tile, tool) || 0 : tool.cost + landPrice(footprint(tile)));

/** Turns a building so its front door opens onto a road, if there is one beside it. */
function faceRoad(tile) {
    if (turned || isRoad(tool.model_key)) {
        return;
    }
    const front = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };
    const facing = [rotation, 0, 90, 180, 270].find((turn) => {
        const [dx, dy] = front[turn];
        return footprint(tile, turn).some((t) => lanesAt({ x: t.x + dx, y: t.y + dy }));
    });
    rotation = facing ?? rotation;
}

function showGhost() {
    // Over an existing structure a click selects it, so there is nothing to preview.
    const spot = tool && hovered && !engine.city.at(hovered.x, hovered.y) ? hovered : null;
    if (spot) {
        faceRoad(spot);
    }
    engine.moveGhost(spot, rotation, Boolean(spot && canPlace(spot)));
    if (tool && !drag) {
        showHint(spot);
    }
}

/** What a click would do and cost, next to the name of the thing in hand. */
function showHint(spot = null) {
    let text = isRoad(tool.model_key) ? 'Drag to lay it. Drag over a narrower road to widen it.' : touchFirst ? 'Tap a tile to position it' : 'Click a tile to build';
    if (spot && state) {
        const tiles = footprint(spot);
        const land = landPrice(tiles);
        const wet = tiles.some((t) => isWater(t.x, t.y));
        if (wet && !isRoad(tool.model_key)) {
            text = 'Only roads can cross water';
        } else {
            text = [rupees(placePrice(spot)), wet && 'as a bridge', land && 'with the land'].filter(Boolean).join(' ');
        }
    }
    $('#placing-hint').textContent = text;
}

function rotate(by) {
    if (tool) {
        rotation = (rotation + by + 360) % 360;
        turned = true;
        sound.play('click');
        showGhost();
    }
}

function place(tile) {
    const type = tool;
    if (!type) {
        return;
    }
    faceRoad(tile);
    const price = placePrice(tile);
    if (price > state.city.budget) {
        hud.refuse(`You need ${rupees(price - state.city.budget)} more to build here.`);
        return;
    }
    move(() => api.place(tile, type, rotation), ({ building, unlocked, total_cost: cost }) => {
        engine.unlock(unlocked);
        engine.build([building]);
        sound.play(isRoad(type.model_key) ? 'road' : 'build');
        hud.float(engine.project(tile), -cost);
        $('#placing-confirm').hidden = true;
        showGhost();
    });
}

/** Straight along the longer side, then across: the way streets are laid. */
function roadPath(from, to) {
    const path = [];
    const along = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
    const walk = (a, b, tile) => {
        for (let i = a; i !== b; i += Math.sign(b - a)) {
            path.push(tile(i));
        }
    };
    if (along) {
        walk(from.x, to.x, (x) => ({ x, y: from.y }));
        walk(from.y, to.y, (y) => ({ x: to.x, y }));
    } else {
        walk(from.y, to.y, (y) => ({ x: from.x, y }));
        walk(from.x, to.x, (x) => ({ x, y: to.y }));
    }
    path.push(to);
    return path;
}

function pave(tiles, type = tool) {
    if (tiles.length > MOST_TILES) {
        hud.refuse(`Up to ${MOST_TILES} tiles at a time, please.`);
        return;
    }
    const horizontal = tiles.length > 1 && tiles[0].y === tiles[1].y;
    move(() => api.pave(tiles, type, tiles.length > 1 ? (horizontal ? 90 : 0) : rotation), (result) => {
        engine.unlock(result.unlocked);
        engine.build(result.placed);
        sound.play('road');
        hud.float(engine.project(tiles[tiles.length - 1]), -result.total_cost);
        if (result.skipped_count > 0 || result.widened_count > 0) {
            hud.toast(result.message, 'road');
        }
        if (selected) {
            renderPanel();
        } else {
            clearArea();
        }
    });
}

// ---- Selecting ------------------------------------------------------------

function deselect() {
    selected = null;
    engine.select(null);
    clearArea();
    inspector.close();
}

function clearArea() {
    area = null;
    engine.showArea(null);
    if (!selected) {
        inspector.close();
    }
}

function select(tile) {
    clearArea();
    selected = tile;
    engine.select(tile);
    sound.play('click');
    renderPanel();
}

function renderPanel() {
    if (!state) {
        return;
    }
    if (area) {
        inspector.area(area.tiles.length, describeArea());
        return;
    }
    if (!selected) {
        return;
    }
    const record = engine.city.at(selected.x, selected.y);
    if (record && isRoad(record.model_key)) {
        inspector.road(record, describeRoad(selected, record), state.city.budget);
    } else if (record) {
        inspector.building(record, types.get(record.building_type_id), state.max_building_level, state.city.budget);
    } else if (!owns(selected)) {
        inspector.land(state.tile_unlock_cost, state.city.budget, isWater(selected.x, selected.y));
    } else {
        deselect();
    }
}

/** The rest of the street a road tile belongs to: straight on, and round bends. */
function streetOf(tile) {
    const { network } = engine.city.roads;
    const start = network.at(tile.x, tile.y);
    const alike = (node, side) => (node.next[side]?.lanes === start.lanes ? node.next[side] : null);
    // From a junction, the street is whichever way carries on straight.
    const first = start.arms.length === 2 ? start.arms : [0, 1].map((side) => [side, side + 2])
        .sort((a, b) => b.filter((s) => alike(start, s)).length - a.filter((s) => alike(start, s)).length)[0];
    const found = new Set([start]);
    first.forEach((side) => {
        let node = start;
        let heading = side;
        while (found.size < 400) {
            node = alike(node, heading);
            if (!node || found.has(node)) {
                break;
            }
            found.add(node);
            if (!alike(node, heading) && node.arms.length === 2) {
                heading = node.arms.find((arm) => arm !== opposite(heading));
            }
        }
    });
    return [...found].map(({ x, y }) => ({ x, y }));
}

function describeRoad(tile, record) {
    const lanes = laneCount(record.model_key);
    const wider = nextWider(lanes);
    const street = streetOf(tile);
    return {
        lanes,
        load: state.traffic_loads[tileKey(tile.x, tile.y)] || 0,
        bridge: record.bridge,
        wider,
        street,
        price: wider ? roadPrice(tile, wider) : 0,
        streetPrice: wider ? roadsPrice(street, wider) : 0,
        jammed: street.filter((t) => (state.traffic_loads[tileKey(t.x, t.y)] || 0) >= 100).length,
    };
}

function describeArea() {
    const { tiles } = area;
    const structures = new Set(tiles.map((tile) => engine.city.at(tile.x, tile.y)).filter(Boolean));
    const narrowest = Math.min(...tiles.map(lanesAt).filter(Boolean));
    const wider = Number.isFinite(narrowest) ? nextWider(narrowest) : null;
    const type = isRoad(tool?.model_key) ? tool : null;
    const paved = type ? tiles.filter((tile) => roadPrice(tile, type) !== null) : [];
    return {
        land: tiles.filter((tile) => !owns(tile)).length,
        price: state.tile_unlock_cost,
        free: tiles.some((tile) => !engine.city.at(tile.x, tile.y)),
        road: paved.length,
        roadPrice: type ? roadsPrice(paved, type) : 0,
        roadType: type,
        wider,
        widen: wider ? tiles.filter((tile) => lanesAt(tile) && lanesAt(tile) < laneCount(wider.model_key)).length : 0,
        widenPrice: wider ? roadsPrice(tiles.filter(lanesAt), wider) : 0,
        structures: structures.size,
        refund: [...structures].reduce((sum, record) => sum + record.refund_value, 0),
    };
}

function act(name) {
    const tile = selected;
    const record = tile && engine.city.at(tile.x, tile.y);
    const middle = area && area.tiles[Math.floor(area.tiles.length / 2)];
    ({
        close: () => deselect(),
        upgrade: () => move(() => api.upgrade(tile), ({ building, cost, message }) => {
            engine.build([building]);
            sound.play('upgrade');
            hud.float(engine.project(tile, 1.2), -cost);
            hud.toast(message, 'up');
            renderPanel();
        }),
        demolish: () => move(() => api.demolish(tile), ({ removed, refund }) => {
            engine.demolish(removed);
            sound.play('demolish');
            hud.float(engine.project(tile), refund);
            deselect();
            // Ready to put the same thing somewhere else.
            choose(types.get(record.building_type_id));
        }),
        unlock: () => move(() => api.unlock(tile), () => {
            engine.unlock([tile]);
            sound.play('land');
            hud.float(engine.project(tile), -state.tile_unlock_cost);
            deselect();
        }),
        'area-land': () => move(() => api.unlockArea(area.tiles), ({ unlocked, total_cost: cost, message }) => {
            engine.unlock(unlocked);
            sound.play('land');
            hud.float(engine.project(middle), -cost);
            hud.toast(message, 'land');
            clearArea();
        }),
        'road-widen': () => pave([tile], nextWider(lanesAt(tile))),
        'street-widen': () => pave(streetOf(tile), nextWider(lanesAt(tile))),
        'area-roads': () => pave(area.tiles),
        'area-widen': () => {
            const { wider } = describeArea();
            pave(area.tiles.filter(lanesAt), wider);
        },
        'area-demolish': () => move(() => api.demolishArea(area.tiles), ({ removed, refund, message }) => {
            engine.demolish(removed);
            sound.play('demolish');
            hud.float(engine.project(middle), refund);
            hud.toast(message, 'demolish');
            clearArea();
        }),
    })[name]?.();
}

function click(tile, isTouch) {
    if (!state) {
        return;
    }
    if (area) { // a plain click dismisses a standing selection
        clearArea();
        return;
    }
    if (!tile) {
        deselect();
        return;
    }
    const record = engine.city.at(tile.x, tile.y);
    if (record) {
        if (isRoad(tool?.model_key) && roadPrice(tile, tool) !== null) {
            pave([tile]); // a wider road in hand widens the one clicked
        } else {
            select(tile);
        }
    } else if (!tool) {
        if (owns(tile)) {
            deselect();
            hud.toast('Pick something from the bar below to build here.', 'home');
        } else {
            select(tile);
        }
    } else if (isWater(tile.x, tile.y) && !isRoad(tool.model_key)) {
        hud.refuse('Only roads can cross the river.');
    } else if (isTouch && !(hovered && hovered.x === tile.x && hovered.y === tile.y)) {
        // Touch has no hover, so the first tap shows where it will stand.
        hovered = tile;
        showGhost();
        $('#placing-confirm').hidden = false;
    } else {
        place(tile);
    }
}

// ---- Pointer --------------------------------------------------------------

const canvas = engine.renderer.domElement;

canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) { // a second finger always means the camera
        cancelDrag();
        press = null;
        return;
    }
    const wantsArea = event.button === 0 && (event.shiftKey || areaTool);
    const wantsRoad = event.button === 0 && !wantsArea && isRoad(tool?.model_key);
    const tile = engine.pick(event);
    if (state && tile && (wantsArea || wantsRoad)) {
        drag = { kind: wantsArea ? 'area' : 'road', from: tile, to: tile };
        engine.controls.enabled = event.pointerType === 'touch' && wantsRoad;
        showDrag();
    }
    press = { x: event.clientX, y: event.clientY, button: event.button };
}, { capture: true }); // before the camera sees it

canvas.addEventListener('pointermove', (event) => {
    if (!event.isPrimary) {
        return;
    }
    const tile = engine.pick(event);
    if (drag) {
        if (tile && (tile.x !== drag.to.x || tile.y !== drag.to.y)) {
            drag.to = tile;
            showDrag();
        }
        return;
    }
    if (event.pointerType === 'touch') {
        return;
    }
    hovered = tile;
    engine.showHover(tool ? null : tile);
    showGhost();
    canvas.style.cursor = tile && !tool && (engine.city.at(tile.x, tile.y) || !owns(tile)) ? 'pointer' : '';
});

window.addEventListener('pointerup', (event) => {
    if (!press || !event.isPrimary) {
        return;
    }
    const still = Math.hypot(event.clientX - press.x, event.clientY - press.y) < CLICK_SLOP;
    const { button } = press;
    press = null;
    if (drag) {
        const { kind, from, to } = drag;
        const wasClick = still && from.x === to.x && from.y === to.y;
        cancelDrag();
        if (kind === 'area') {
            finishArea(from, to);
        } else if (wasClick) {
            hovered = from; // a road tile needs no second tap
            click(from, false);
        } else {
            pave(roadPath(from, to));
        }
    } else if (still && button === 0 && event.target === canvas) {
        click(engine.pick(event), event.pointerType === 'touch');
    }
});

window.addEventListener('pointercancel', () => {
    cancelDrag();
    press = null;
});
canvas.addEventListener('pointerleave', () => {
    if (!drag && !touchFirst) {
        hovered = null;
        engine.showHover(null);
        showGhost();
    }
});

function rectangle(from, to) {
    return { minX: Math.min(from.x, to.x), maxX: Math.max(from.x, to.x), minY: Math.min(from.y, to.y), maxY: Math.max(from.y, to.y) };
}

function showDrag() {
    engine.showHover(null);
    if (drag.kind === 'area') {
        engine.moveGhost(null);
        engine.showArea(rectangle(drag.from, drag.to));
    } else {
        engine.moveGhost(null);
        const path = roadPath(drag.from, drag.to);
        let left = state.city.budget;
        engine.showPath(path, (tile) => {
            left -= roadPrice(tile, tool) || 0;
            return left >= 0 && (lanesAt(tile) > 0 || roadPrice(tile, tool) !== null);
        });
        const bridges = path.filter((tile) => isWater(tile.x, tile.y) && roadPrice(tile, tool) !== null).length;
        $('#placing-hint').textContent = `${plural(path.length, 'tile')}${bridges ? `, ${bridges} over water` : ''}: ${rupees(roadsPrice(path, tool))}`;
    }
}

function cancelDrag() {
    engine.controls.enabled = true;
    engine.showPath([]);
    if (drag?.kind === 'area') {
        engine.showArea(null);
    }
    if (drag?.kind === 'road') {
        showHint();
    }
    drag = null;
}

function finishArea(from, to) {
    const rect = rectangle(from, to);
    if ((rect.maxX - rect.minX + 1) * (rect.maxY - rect.minY + 1) > MOST_TILES) {
        engine.showArea(null);
        hud.refuse(`That area is too large. Select up to ${MOST_TILES} tiles.`);
        return;
    }
    const tiles = [];
    for (let y = rect.minY; y <= rect.maxY; y++) {
        for (let x = rect.minX; x <= rect.maxX; x++) {
            tiles.push({ x, y });
        }
    }
    selected = null;
    engine.select(null);
    area = { tiles, rect };
    engine.showArea(rect);
    setAreaTool(false);
    renderPanel();
}

function setAreaTool(on) {
    areaTool = on;
    $('#area-tool').setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('selecting', on);
}

// ---- Dock and panels ------------------------------------------------------

function openCategory(category) {
    $$('.tab[data-category]').forEach((tab) => tab.setAttribute('aria-selected', String(tab.dataset.category === category)));
    $$('.lot').forEach((lot) => { lot.hidden = lot.dataset.category !== category; });
    $('#shelf').hidden = !category;
    if (category) {
        $('#shelf').setAttribute('aria-labelledby', `tab-${category}`);
    }
}

$$('.tab[data-category]').forEach((tab) => tab.addEventListener('click', () => {
    sound.play('click');
    const closing = tab.getAttribute('aria-selected') === 'true';
    if (closing || (tool && tool.category !== tab.dataset.category)) {
        choose(null);
    }
    openCategory(closing ? null : tab.dataset.category);
}));
$$('.lot').forEach((lot) => lot.addEventListener('click', () => {
    sound.play('click');
    const type = types.get(Number(lot.dataset.type));
    choose(tool === type ? null : type, { keepSelection: Boolean(area) });
}));
$('#area-tool').addEventListener('click', () => {
    const on = !areaTool;
    // A chosen road stays in hand, so the area can be paved with it.
    if (on && tool && !isRoad(tool.model_key)) {
        choose(null);
    }
    deselect();
    setAreaTool(on);
    if (on) {
        hud.toast('Drag over the tiles you want.', 'area');
    }
});
$('#rotate-left').addEventListener('click', () => rotate(-90));
$('#rotate-right').addEventListener('click', () => rotate(90));
$('#placing-cancel').addEventListener('click', () => choose(null));
$('#placing-confirm').addEventListener('click', () => hovered && place(hovered));

const views = {
    in: () => engine.zoom(0.8), out: () => engine.zoom(1.25), left: () => engine.turn(-Math.PI / 6), right: () => engine.turn(Math.PI / 6), home: () => engine.frameCity(),
};
$$('[data-view]').forEach((button) => button.addEventListener('click', () => views[button.dataset.view]()));

/** Colours the roads by how busy they are. */
function showTraffic(on) {
    engine.showTraffic(on);
    $('#toggle-traffic').setAttribute('aria-pressed', String(on));
    $('#traffic-key').hidden = !on;
}
$('#toggle-traffic').addEventListener('click', () => {
    sound.play('click');
    showTraffic($('#toggle-traffic').getAttribute('aria-pressed') !== 'true');
});

$('#open-hall').addEventListener('click', () => state && hall.open(state));
$('#open-tax').addEventListener('click', () => state && hall.open(state, true));
$('#goal').addEventListener('click', () => {
    const { target } = $('#goal').dataset;
    if (target === 'hall') {
        hall.open(state);
    } else if (target === 'traffic') {
        showTraffic(true);
    } else if (target) {
        openCategory(target);
    }
});
$('#open-standings').addEventListener('click', async () => {
    $('#standings-list').replaceChildren(el('li.muted', 'Counting votes…'));
    $('#standings').showModal();
    try {
        showStandings((await api.leaderboard()).leaderboard);
    } catch (error) {
        $('#standings-list').replaceChildren(el('li.muted', error.message));
    }
});
$('#open-menu').addEventListener('click', () => $('#menu').showModal());
$$('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) {
        dialog.close();
    }
}));

function showSound() {
    $('#toggle-sound use').setAttribute('href', sound.muted ? '#i-mute' : '#i-sound');
    $('#toggle-sound .sr').textContent = sound.muted ? 'Turn sound on' : 'Turn sound off';
}
showSound();
$('#toggle-sound').addEventListener('click', () => {
    sound.toggle();
    showSound();
});

$(`#daylight [value="${daylight}"]`).checked = true;
$('#daylight').addEventListener('change', ({ target }) => {
    remember('daylight', target.value);
    engine.running = target.value === 'auto';
    if (!engine.running) {
        engine.glideTo(HOURS[target.value]);
    }
});
$(`#quality [value="${quality}"]`).checked = true;
$('#quality').addEventListener('change', ({ target }) => {
    remember('quality', target.value);
    location.reload(); // the scene is built for one quality level
});

window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('input, textarea, select, dialog') || event.ctrlKey || event.metaKey || event.altKey) {
        return;
    }
    const key = event.key.toLowerCase();
    if (key === 'q') {
        rotate(-90);
    } else if (key === 'e') {
        rotate(90);
    } else if (key === 't') {
        $('#toggle-traffic').click();
    } else if (key === 'escape') {
        if (drag) {
            cancelDrag();
            press = null;
        } else if (areaTool) {
            setAreaTool(false);
        } else if (area || selected) {
            deselect();
        } else if (tool) {
            choose(null);
        } else {
            openCategory(null);
        }
    }
});

document.addEventListener('session:ended', () => {
    hud.refuse('You have been signed out. Taking you to the sign-in page…');
    setTimeout(() => location.reload(), 1800);
});

// ---- Start ----------------------------------------------------------------

try {
    [state] = await Promise.all([api.city(), engine.ready]);
    engine.load(state);
    engine.frameCity();
    showFigures();
    openCategory(null);
    $('#loading').classList.add('done');
    setTimeout(() => $('#loading').remove(), 700);
    setInterval(() => document.visibilityState === 'visible' && refreshQuietly(), REFRESH_MS);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refreshQuietly());
} catch (error) {
    console.error(error);
    $('#loading-text').textContent = error.message;
    const retry = el('button.btn', 'Try again');
    retry.addEventListener('click', () => location.reload());
    $('.loading-sign').append(retry);
}
