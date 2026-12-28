import { CORNERS, SIDES, deckHeight } from './network.js';
import { tileKey } from './shape.js';

/**
 * People on foot. They keep to the pavement, cross only at zebra crossings and
 * only when it is safe, call at buildings, rest in parks and stop to talk. While
 * somebody is on a crossing, traffic waits. No rendering, so it can be tested alone.
 */

const WALK = 0.095;
const HURRY = 0.17;
const TURN = 5; // seconds vehicles get once a crossing has cleared
const PAVEMENT = 0.025;

export class Crowd {
    constructor({ random = Math.random } = {}) {
        this.random = random;
        this.people = [];
        this.network = null;
        this.doors = new Map();
        this.time = 0;
        this.checked = 0;
    }

    /** @param doors Map of "x,y,side" of a road tile to { kind, x, z, inX, inZ } */
    setNetwork(network, doors = new Map()) {
        this.network = network;
        this.doors = doors;
        this.around = null;
        this.people = this.people.filter((person) => {
            const node = network.nodes.get(person.node.key);
            if (!node || node.open[person.corner]) {
                return false;
            }
            person.node = node;
            // Whatever they were doing may be gone, so everyone sets off afresh.
            person.state = 'walk';
            person.inside = false;
            person.sitting = false;
            person.visit = null;
            person.crossing = null;
            this.head(person, node, person.corner);
            return true;
        });
    }

    resize(count) {
        while (this.people.length > count) {
            this.people.pop();
        }
        for (let tries = 0; this.people.length < count && tries < count * 3; tries++) {
            this.spawn();
        }
    }

    spawn() {
        const list = this.around || this.network.list;
        const node = list[Math.floor(this.random() * list.length)];
        const corner = Math.floor(this.random() * 4);
        if (!node || node.open[corner]) {
            return;
        }
        const person = {
            node, corner, state: 'walk', timer: 0, came: -1, pace: 0.85 + this.random() * 0.35, stride: this.random() * 9, moving: 1, sitting: false,
            inside: false, visit: null, crossing: null, side: this.random() - 0.5, look: this.random(), paint: this.random(), size: 0.92 + this.random() * 0.16,
            heading: 0, x: 0, y: 0, z: 0, fade: 0,
        };
        const spot = this.corner(node, corner, person);
        person.x = spot.x;
        person.z = spot.z;
        person.y = this.ground(node, person);
        person.tx = spot.x;
        person.tz = spot.z;
        this.people.push(person);
    }

    /** Where someone stands at a corner of a tile, a little to one side of the rest. */
    corner(node, corner, person) {
        const [cx, cz] = CORNERS[corner];
        const width = 0.5 - node.half;
        const middle = node.half + width * (0.52 + person.side * 0.34);
        return { x: node.centre.x + cx * middle, z: node.centre.z + cz * middle };
    }

    ground(node, person) {
        return PAVEMENT + deckHeight(node, Math.max(-0.5, Math.min(0.5, person.x - node.centre.x)), Math.max(-0.5, Math.min(0.5, person.z - node.centre.z)));
    }

    head(person, node, corner) {
        const spot = this.corner(node, corner, person);
        person.next = { node, corner };
        person.tx = spot.x;
        person.tz = spot.z;
    }

    /** Every way on from a corner: along the pavement, round the tile, or over a crossing. */
    ways({ node, corner }) {
        const list = [];
        const first = corner;
        const second = (corner + 1) % 4;
        const along = (side, toCorner) => {
            const other = node.next[side];
            if (other && !other.open[toCorner]) {
                list.push({ node: other, corner: toCorner, direction: side });
            }
        };
        along(first, second);
        along(second, (corner + 3) % 4);
        // Round this tile, over side "second" to the next corner and "first" to the last.
        [[second, second, first], [first, (corner + 3) % 4, second]].forEach(([side, toCorner, away]) => {
            if (node.open[toCorner]) {
                return;
            }
            const direction = (away + 2) % 4;
            if (!node.next[side]) {
                list.push({ node, corner: toCorner, direction, door: side });
            } else if (node.junction) {
                list.push({ node, corner: toCorner, direction, cross: side });
            }
        });
        return list;
    }

    choose(person) {
        const ways = this.ways(person).filter((way) => way.direction !== (person.came + 2) % 4 || person.came < 0);
        const onward = ways.length ? ways : this.ways(person);
        if (!onward.length) {
            person.state = 'stand';
            person.timer = 4;
            return;
        }
        const straight = onward.find((way) => way.direction === person.came);
        const way = straight && this.random() < 0.62 ? straight : onward[Math.floor(this.random() * onward.length)];
        person.came = way.direction;

        const door = way.door !== undefined && this.doors.get(tileKey(person.node.x, person.node.y) + ',' + way.door);
        if (door && this.random() < (door.kind === 'park' ? 0.6 : 0.3)) {
            person.state = 'enter';
            person.visit = { ...door, way };
            person.tx = door.x + person.side * 0.05;
            person.tz = door.z + person.side * 0.05;
            return;
        }
        if (way.cross !== undefined) {
            person.state = 'wait';
            person.timer = 0;
            person.crossing = { node: way.node, side: way.cross, on: false };
            person.way = way;
            return;
        }
        this.head(person, way.node, way.corner);
    }

    /** Safe to step out: no vehicle has claimed a line over this crossing. */
    clear({ node, side }) {
        if (!node.walkers[side] && this.time - node.cleared[side] < TURN) {
            return false;
        }
        if (node.light && side % 2 === node.light.phase && node.light.stage !== 'red') {
            return false;
        }
        return !node.held.some(({ leg }) => leg.from === side || leg.to === side)
            && !node.next[side]?.cars.some((car) => car.legs[0].from === (side + 2) % 4 && car.at < car.length / 2 + 0.12);
    }

    /** Counts who is on, or waiting for, each crossing, so that nobody is ever missed. */
    count(delta) {
        const waiting = new Set();
        this.people.forEach(({ crossing }) => {
            if (!crossing) { return; }
            const { node, side, on } = crossing;
            if (on) {
                node.walkers[side] = this.time;
            } else if (!waiting.has(node.key + side)) {
                waiting.add(node.key + side);
                node.wanting[side] += delta;
            }
        });
        this.network.list.forEach((node) => {
            if (!node.junction) { return; }
            for (let side = 0; side < 4; side++) {
                if (node.walkers[side] && node.walkers[side] !== this.time) {
                    node.walkers[side] = 0;
                    node.cleared[side] = this.time;
                }
                if (node.wanting[side] && !waiting.has(node.key + side)) { node.wanting[side] = 0; }
            }
        });
    }

    update(delta) {
        if (!this.network) {
            return;
        }
        this.time += delta;
        this.count(delta);
        this.people.forEach((person) => this.live(person, delta));
        this.checked += delta;
        if (this.checked > 1.5) {
            this.checked = 0;
            this.meet();
        }
    }

    live(person, delta) {
        person.fade += ((person.inside ? 0 : 1) - person.fade) * Math.min(1, delta * 6);
        person.timer += person.state === 'wait' ? delta : -delta;
        const still = () => { person.moving += (0 - person.moving) * Math.min(1, delta * 9); };

        switch (person.state) {
            case 'walk':
                if (this.step(person, delta, person.crossing ? HURRY : WALK)) {
                    person.crossing = null;
                    if (person.next) {
                        person.node = person.next.node;
                        person.corner = person.next.corner;
                    }
                    this.choose(person);
                }
                break;
            case 'wait':
                still();
                this.face(person, person.node.centre.x + CORNERS[person.way.corner][0] * 0.4, person.node.centre.z + CORNERS[person.way.corner][1] * 0.4, delta);
                if (person.timer > 0.35 && this.clear(person.crossing)) {
                    person.crossing.on = true;
                    person.crossing.node.walkers[person.crossing.side] = this.time;
                    person.state = 'walk';
                    this.head(person, person.way.node, person.way.corner);
                } else if (person.timer > 25) { // tired of waiting
                    person.crossing = null;
                    person.came = -1;
                    this.choose(person);
                }
                break;
            case 'enter':
                if (this.step(person, delta, WALK)) {
                    const { visit } = person;
                    if (visit.stage === undefined) {
                        visit.stage = 1;
                        person.tx = visit.inX + (visit.kind === 'park' ? (this.random() - 0.5) * 0.3 : 0);
                        person.tz = visit.inZ + (visit.kind === 'park' ? (this.random() - 0.5) * 0.3 : 0);
                    } else if (visit.kind === 'park') {
                        person.state = 'rest';
                        person.sitting = this.random() < 0.6 && !visit.moves;
                        person.timer = 5 + this.random() * 10;
                    } else {
                        person.state = 'inside';
                        person.inside = true;
                        person.timer = 4 + this.random() * 12;
                    }
                }
                break;
            case 'rest':
                still();
                if (person.timer <= 0) {
                    person.sitting = false;
                    if (person.visit.moves || this.random() < 0.5) {
                        this.comeOut(person);
                    } else { // a stroll to another corner of the park
                        person.visit.moves = 1;
                        person.state = 'enter';
                        person.tx = person.visit.inX + (this.random() - 0.5) * 0.5;
                        person.tz = person.visit.inZ + (this.random() - 0.5) * 0.5;
                    }
                }
                break;
            case 'inside':
                person.moving = 0;
                if (person.timer <= 0) {
                    person.inside = false;
                    this.comeOut(person);
                }
                break;
            case 'leave':
                if (this.step(person, delta, WALK)) {
                    const { way } = person.visit;
                    person.visit = null;
                    person.state = 'walk';
                    this.head(person, way.node, way.corner);
                }
                break;
            default: // standing or talking
                still();
                if (person.talkTo) {
                    this.face(person, person.talkTo.x, person.talkTo.z, delta);
                }
                if (person.timer <= 0) {
                    person.state = 'walk';
                    person.talkTo = null;
                    person.quiet = this.time + 25;
                }
        }
        if (person.state !== 'inside') {
            const wanted = person.visit?.stage ? 0.018 : this.ground(person.node, person);
            const onRoad = person.crossing?.on && Math.hypot(person.x - person.tx, person.z - person.tz) > 0.04 ? 0.014 : 0;
            person.y += (wanted - onRoad - person.y) * Math.min(1, delta * 14);
        }
    }

    comeOut(person) {
        person.state = 'leave';
        person.visit.stage = undefined;
        person.tx = person.visit.x;
        person.tz = person.visit.z;
    }

    face(person, x, z, delta) {
        let turn = Math.atan2(x - person.x, z - person.z) - person.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        person.heading += turn * Math.min(1, delta * 9);
    }

    /** Walks toward the target. Returns true on arrival. */
    step(person, delta, speed) {
        const dx = person.tx - person.x;
        const dz = person.tz - person.z;
        const left = Math.hypot(dx, dz);
        const pace = speed * person.pace;
        const move = pace * delta;
        person.moving += (1 - person.moving) * Math.min(1, delta * 8);
        person.stride += move;
        if (left <= move) {
            person.x = person.tx;
            person.z = person.tz;
            return true;
        }
        this.face(person, person.tx, person.tz, delta);
        person.x += (dx / left) * move;
        person.z += (dz / left) * move;
        return false;
    }

    /** Now and then two people who pass each other stop for a word. */
    meet() {
        const free = this.people.filter((p) => p.state === 'walk' && !p.crossing && (p.quiet || 0) < this.time);
        const cells = new Map();
        free.forEach((person) => {
            const key = tileKey(Math.floor(person.x * 4), Math.floor(person.z * 4));
            const other = cells.get(key);
            if (other && other.state === 'walk' && Math.hypot(other.x - person.x, other.z - person.z) < 0.14 && this.random() < 0.35) {
                const timer = 4 + this.random() * 5;
                [[person, other], [other, person]].forEach(([one, two]) => {
                    one.state = 'talk';
                    one.talkTo = two;
                    one.timer = timer;
                });
            } else {
                cells.set(key, person);
            }
        });
    }
}

/** The walking directions, for anything that needs to line up with a side. */
export const sideAngle = (side) => Math.atan2(SIDES[side][0], SIDES[side][1]);
