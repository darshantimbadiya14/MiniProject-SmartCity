import { isWater, tileCenter, tileKey } from './shape.js';

/**
 * Streets as a network: which tiles join, how wide each join is, and the line a
 * vehicle takes across a tile. No rendering, so it can be tested on its own.
 */

/** Neighbouring tiles, clockwise from north. Bit i of a mask is SIDES[i]. */
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Corner i lies between side i and side i + 1. */
export const CORNERS = [[1, -1], [1, 1], [-1, 1], [-1, -1]];

const LANES = { road: 2, road_4lane: 4, road_6lane: 6 };
/** From the middle of the road to the kerb. */
export const HALF_WIDTH = { 2: 0.29, 4: 0.365, 6: 0.425 };
export const isRoad = (key) => key in LANES;
export const laneCount = (key) => LANES[key];
export const opposite = (side) => (side + 2) % 4;

/** Height of a bridge deck out over the water. */
const BRIDGE_RISE = 0.12;

const ease = (t) => t * t * (3 - 2 * t);

export class Network {
    /** @param {{x: number, y: number, lanes: number}[]} roads */
    constructor(roads) {
        this.nodes = new Map();
        this.list = roads.map(({ x, y, lanes }, index) => {
            const node = {
                index, x, y, key: tileKey(x, y), lanes, half: HALF_WIDTH[lanes], centre: tileCenter(x, y), bridge: isWater(x, y),
                next: [null, null, null, null], cars: [], held: [], walkers: [0, 0, 0, 0], wanting: [0, 0, 0, 0], cleared: [-9, -9, -9, -9],
            };
            this.nodes.set(node.key, node);
            return node;
        });
        this.list.forEach((node) => {
            node.next = SIDES.map(([dx, dy]) => this.at(node.x + dx, node.y + dy));
            node.arms = [0, 1, 2, 3].filter((i) => node.next[i]);
            node.junction = node.arms.length > 2;
        });
        this.list.forEach((node) => {
            node.edge = node.next.map((other) => Math.min(node.half, other ? other.half : node.half));
            node.edgeLanes = node.next.map((other) => Math.min(node.lanes, other ? other.lanes : node.lanes) / 2);
            node.open = CORNERS.map(([dx, dy], i) => Boolean(node.next[i] && node.next[(i + 1) % 4] && this.at(node.x + dx, node.y + dy)));
            // Lights where wide roads cross. A side street joining one has to find a gap.
            node.signals = node.junction && node.lanes >= 4 && !node.open.some(Boolean)
                && node.arms.filter((i) => node.next[i].lanes >= 4).length > 2;
            node.deck = node.bridge ? node.next.map((other) => (!other || other.bridge ? BRIDGE_RISE : 0)) : null;
        });
    }

    at(x, y) {
        return this.nodes.get(tileKey(x, y)) || null;
    }
}

/** Which sides a road tile is drawn toward: loose ends are carried straight on. */
export function drawnSides(node, rotation = 0) {
    if (node.arms.length === 0) {
        return rotation % 180 === 0 ? [0, 2] : [1, 3];
    }
    return node.arms.length === 1 ? [node.arms[0], opposite(node.arms[0])].sort() : node.arms;
}

/** Height of a bridge deck at a point on its tile, 0 on land. */
export function deckHeight(node, dx, dz) {
    if (!node?.deck) {
        return 0;
    }
    let sum = 0;
    let total = 0;
    const sides = node.arms.length > 1 ? node.arms : drawnSides(node);
    for (const i of sides) {
        const away = Math.max(0.001, 0.5 - dx * SIDES[i][0] - dz * SIDES[i][1]);
        const weight = 1 / (away * away);
        sum += node.deck[i] * weight;
        total += weight;
    }
    return sum / total;
}

const lines = new Map();

/**
 * The line across a tile from one side to another. Lanes count outward from the
 * middle of the road, on the left of the direction of travel.
 */
export function line(node, from, to, laneIn, laneOut) {
    const enter = node.edge[from] * (laneIn + 0.5) / node.edgeLanes[from];
    const leave = node.edge[to] * (laneOut + 0.5) / node.edgeLanes[to];
    const key = `${from}${to}:${enter.toFixed(4)}:${leave.toFixed(4)}`;
    if (!lines.has(key)) {
        lines.set(key, measure(key, from, to, enter, leave));
    }
    return lines.get(key);
}

function measure(key, from, to, enter, leave) {
    const [fx, fz] = SIDES[from];
    const [tx, tz] = SIDES[to];
    // Travelling away from "from", with "left" to the driver's left.
    const left = [-fz, fx];
    const xs = [];
    const zs = [];
    let bend = Infinity;
    if (from === to) { // turning round at a dead end
        const radius = (enter + leave) / 2;
        const middle = (enter - leave) / 2;
        bend = radius;
        const depth = 0.12;
        for (let i = 0; i <= 4; i++) {
            const along = 0.5 - (0.5 - depth) * (i / 4);
            xs.push(fx * along + left[0] * enter);
            zs.push(fz * along + left[1] * enter);
        }
        for (let i = 1; i < 12; i++) {
            const a = (i / 12) * Math.PI;
            const along = depth - Math.sin(a) * radius;
            const side = middle + Math.cos(a) * radius;
            xs.push(fx * along + left[0] * side);
            zs.push(fz * along + left[1] * side);
        }
        for (let i = 0; i <= 4; i++) {
            const along = depth + (0.5 - depth) * (i / 4);
            xs.push(fx * along - left[0] * leave);
            zs.push(fz * along - left[1] * leave);
        }
    } else if (to === opposite(from)) {
        for (let i = 0; i <= 12; i++) {
            const t = i / 12;
            const side = enter + (leave - enter) * ease(Math.min(1, t / 0.6));
            xs.push(fx * (0.5 - t) + left[0] * side);
            zs.push(fz * (0.5 - t) + left[1] * side);
        }
    } else {
        const near = left[0] === tx && left[1] === tz;
        for (let i = 0; i <= 14; i++) {
            const a = (i / 14) * Math.PI / 2;
            const offset = enter + (leave - enter) * ease(i / 14);
            const radius = near ? 0.5 - offset : 0.5 + offset;
            bend = Math.min(bend, radius);
            xs.push((fx + tx) / 2 - radius * (Math.cos(a) * tx + Math.sin(a) * fx));
            zs.push((fz + tz) / 2 - radius * (Math.cos(a) * tz + Math.sin(a) * fz));
        }
    }
    const lengths = [0];
    for (let i = 1; i < xs.length; i++) {
        lengths.push(lengths[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]));
    }
    return { key, xs, zs, lengths, length: lengths[lengths.length - 1], bend };
}

/** Point and heading a distance along a line, relative to the middle of the tile. */
export function pointOn(path, distance, out) {
    const { xs, zs, lengths } = path;
    const last = lengths.length - 1;
    let i = Math.min(last - 1, Math.max(0, Math.floor((distance / path.length) * last)));
    while (i > 0 && lengths[i] > distance) { i--; }
    while (i < last - 1 && lengths[i + 1] < distance) { i++; }
    const t = (distance - lengths[i]) / (lengths[i + 1] - lengths[i]);
    out.x = xs[i] + (xs[i + 1] - xs[i]) * t;
    out.z = zs[i] + (zs[i + 1] - zs[i]) * t;
    return out;
}

const clashes = new Map();

/**
 * How far along line b a vehicle must be before line a is safe to use: 0 if the
 * two never come close, otherwise the end of the stretch they share.
 */
export function clash(a, b) {
    const key = a.key + '|' + b.key;
    let result = clashes.get(key);
    if (result === undefined) {
        result = 0;
        const p = {};
        const q = {};
        for (let i = 0; i <= 16; i++) {
            pointOn(a, a.length * i / 16, p);
            for (let j = 0; j <= 16; j++) {
                pointOn(b, b.length * j / 16, q);
                if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 0.0121) {
                    result = Math.max(result, b.length * (j + 0.5) / 16);
                }
            }
        }
        clashes.set(key, result);
    }
    return result;
}
