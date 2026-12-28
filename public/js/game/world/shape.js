/**
 * The shape of the land: pure maths, no rendering. The world has no edge. Every
 * height and river comes from a formula, so it is the same on every visit.
 */

/** Tile 0,0 sits this far from the middle of the scene. */
const ORIGIN = 9.5;

/** Furthest tile the server accepts. */
export const LIMIT = 1000000;

export const tileKey = (x, y) => x + ',' + y;

export function tileCenter(x, y) {
    return { x: x - ORIGIN, z: y - ORIGIN };
}

export function tileAt(x, z) {
    return { x: Math.floor(x + ORIGIN + 0.5), y: Math.floor(z + ORIGIN + 0.5) };
}

/** Width and height swap when a structure is rotated a quarter turn. */
export function footprintSize(width, height, rotation) {
    return rotation === 90 || rotation === 270 ? { w: height, h: width } : { w: width, h: height };
}

export function footprintTiles(x, y, width, height, rotation) {
    const size = footprintSize(width, height, rotation);
    const tiles = [];
    for (let dx = 0; dx < size.w; dx++) {
        for (let dy = 0; dy < size.h; dy++) {
            tiles.push({ x: x + dx, y: y + dy });
        }
    }
    return tiles;
}

export function footprintCenter(x, y, width, height, rotation) {
    const size = footprintSize(width, height, rotation);
    return tileCenter(x + (size.w - 1) / 2, y + (size.h - 1) / 2);
}

export function seededRandom(x, y, salt) {
    let seed = (x * 374761393 + y * 668265263 + (salt || 0) * 2147483647) | 0;
    seed = Math.imul(seed ^ (seed >>> 13), 1274126177);
    seed ^= seed >>> 16;
    return ((seed >>> 0) % 100000) / 100000;
}

export function smoothstep(edge0, edge1, value) {
    const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
}

// ---- Rivers ---------------------------------------------------------------
// The same formula as App\Game\Land. The server decides what is water, so the two
// must stay identical: only whole numbers and + - * / sqrt.

const PRIME = 10007;

function lattice(x, y, seed) {
    let n = (x * 73 + y * 179 + 1013 + seed) % PRIME;
    n = n < 0 ? n + PRIME : n;
    n = (n * n * 7 + n * 131 + 17) % PRIME;
    n = (n * n * 3 + n * 4177 + 911) % PRIME;
    n = (n * n * 11 + n * 59 + 6353) % PRIME;
    return n / 5003 - 1;
}

const slope = [0, 0];

/** Smooth noise between -1 and 1. Its slope is left in `slope`. */
function noise(x, y, seed) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = lattice(ix, iy, seed);
    const k1 = lattice(ix + 1, iy, seed) - a;
    const c = lattice(ix, iy + 1, seed);
    const k2 = c - a;
    const k3 = a - (k1 + a) - c + lattice(ix + 1, iy + 1, seed);
    slope[0] = 30 * fx * fx * (fx * (fx - 2) + 1) * (k1 + k3 * v);
    slope[1] = 30 * fy * fy * (fy * (fy - 2) + 1) * (k2 + k3 * u);
    return a + k1 * u + k2 * v + k3 * u * v;
}

/** A tile whose centre is closer than this to the middle of a river is water. */
export const RIVER_REACH = 2.3;
export const WATER_LEVEL = -0.2;
const RIVER_BED = 0.85;

function distanceInTiles(tx, ty) {
    const x = tx + 117;
    const y = ty + 546;
    const a = noise(x / 46, y / 46, 0);
    const ax = slope[0];
    const ay = slope[1];
    const b = noise(x / 17, y / 17, 5000);
    const dx = ax / 46 + 0.35 * slope[0] / 17;
    const dy = ay / 46 + 0.35 * slope[1] / 17;
    return Math.abs(a + 0.35 * b) / Math.max(0.012, Math.sqrt(dx * dx + dy * dy));
}

/** Rough distance from a point in the scene to the middle of the nearest river. */
export const riverDistance = (x, z) => distanceInTiles(x + ORIGIN, z + ORIGIN);

export const isWater = (x, y) => distanceInTiles(x, y) < RIVER_REACH;

// ---- Hills ----------------------------------------------------------------

/**
 * Height of untouched land. Never below zero except in a river bed, and flat for
 * a while beside water, so valleys make natural places to build.
 */
export function wildHeight(x, z, river = riverDistance(x, z)) {
    if (river < RIVER_REACH - 0.45) {
        return -RIVER_BED * (1 - smoothstep(0.7, RIVER_REACH - 0.45, river));
    }
    const away = smoothstep(4, 15, river);
    if (away === 0) {
        return 0;
    }
    const broad = noise(x / 31 + 3.7, z / 31 - 8.2, 2100) + 0.12;
    if (broad <= 0) {
        return 0;
    }
    const knolls = noise(x / 11, z / 11, 3300) * 0.28 + noise(x / 4.3, z / 4.3, 4100) * 0.06;
    return Math.max(0, broad * broad * (3.4 + knolls * 3) + knolls * smoothstep(0, 0.4, broad)) * away;
}

/** 0 to 1: how wooded a place is. */
export function woodland(x, z) {
    return smoothstep(-0.25, 0.55, noise(x / 13 + 40, z / 13 + 11, 6100) + noise(x / 5, z / 5, 7300) * 0.45);
}

/** 0 to 1: patches of greener and drier grass. */
export const meadow = (x, z) => noise(x / 9 - 5, z / 9 + 21, 8200) * 0.5 + 0.5;
