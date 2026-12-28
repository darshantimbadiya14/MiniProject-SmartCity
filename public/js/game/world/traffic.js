import { clash, deckHeight, line, opposite, pointOn } from './network.js';

/**
 * Traffic that behaves. Every vehicle has somewhere to go, keeps to its lane on
 * the left, holds its distance, and enters a junction only once its way through is
 * clear and there is room on the far side. No rendering, so it can be tested alone.
 */

const STEP = 1 / 30;
const SPEED = { 2: 0.55, 4: 0.72, 6: 0.98 };
const ACCELERATE = 0.55;
const BRAKE = 0.8;
const GAP = 0.055; // bumper to bumper when standing
const HEADWAY = 0.45; // seconds kept behind the vehicle in front
const LOOK_AHEAD = 2.4;
const GREEN = 8;
const GREEN_LEAST = 2.5;
const AMBER = 1;
const CLEAR = 0.5;
const PATIENCE = 6; // seconds of waiting before others must hold back
const STUCK = 75;

/** Length, share of traffic and pace of each kind of vehicle. */
export const KINDS = {
    hatchback: { length: 0.185, share: 26, pace: 1 },
    sedan: { length: 0.215, share: 24, pace: 1.03 },
    suv: { length: 0.215, share: 15, pace: 1 },
    taxi: { length: 0.21, share: 8, pace: 1 },
    rickshaw: { length: 0.14, share: 13, pace: 0.86 },
    motorbike: { length: 0.105, share: 11, pace: 1.06 },
    van: { length: 0.25, share: 7, pace: 0.94 },
    truck: { length: 0.36, share: 5, pace: 0.86 },
    bus: { length: 0.42, share: 5, pace: 0.86 },
};
const TOTAL_SHARE = Object.values(KINDS).reduce((sum, kind) => sum + kind.share, 0);

export class Traffic {
    constructor({ random = Math.random } = {}) {
        this.random = random;
        this.network = null;
        this.cars = [];
        this.places = [];
        this.routes = new Map();
        this.time = 0;
        this.owed = 0;
        this.nextId = 1;
        this.arrived = 0;
    }

    /** Swaps in a new road layout. Vehicles whose road is still there carry on. */
    setNetwork(network, places = [], loads = {}) {
        const old = this.cars;
        const signals = new Map((this.network?.list || []).filter((n) => n.light).map((n) => [n.key, n.light]));
        this.network = network;
        this.places = places.filter((place) => place.nodes.length);
        this.weight = this.places.reduce((sum, place) => sum + place.weight, 0);
        this.loads = loads;
        this.routes.clear();
        this.around = null; // where new vehicles may appear, if not everywhere
        this.junctions = network.list.filter((node) => node.signals);
        this.junctions.forEach((node) => {
            node.light = signals.get(node.key) || { phase: (node.x + node.y) & 1, stage: 'green', age: this.random() * GREEN };
        });
        this.cars = [];
        old.forEach((car) => {
            const leg = car.legs[0];
            const node = network.nodes.get(leg.node.key);
            const same = node && node.next[leg.from] && node.next[leg.to] && !node.junction
                && node.lanes === leg.node.lanes && node.edgeLanes[leg.from] === leg.node.edgeLanes[leg.from] && node.edgeLanes[leg.to] === leg.node.edgeLanes[leg.to];
            if (same) {
                car.legs = [{ ...leg, node }];
                car.held = [];
                car.goal = null;
                this.plan(car);
                node.cars.push(car);
                this.cars.push(car);
            }
        });
    }

    /** Adds or removes vehicles until there are about this many. */
    resize(count) {
        while (this.cars.length > count) {
            this.remove(this.cars[Math.floor(this.random() * this.cars.length)]);
        }
        this.wanted = count;
        for (let tries = 0; this.cars.length < count && tries < count * 3; tries++) {
            this.spawn();
        }
    }

    remove(car) {
        this.cars.splice(this.cars.indexOf(car), 1);
        const { cars } = car.legs[0].node;
        cars.splice(cars.indexOf(car), 1);
        this.release(car);
    }

    release(car) {
        car.held.forEach((node) => {
            node.held = node.held.filter((hold) => hold.car !== car);
        });
        car.held = [];
        this.unlock(car);
    }

    unlock(car) {
        if (car.queued) {
            if (car.queued.lock === car) {
                car.queued.lock = null;
            }
            car.queued = null;
        }
    }

    // ---- Where to go -------------------------------------------------------

    /** Somewhere to drive to, busier places more often. */
    pickGoal(not) {
        if (this.weight > 0 && this.places.length > 1) {
            for (let tries = 0; tries < 4; tries++) {
                let left = this.random() * this.weight;
                const place = this.places.find((p) => (left -= p.weight) <= 0) || this.places[0];
                const node = place.nodes[Math.floor(this.random() * place.nodes.length)];
                if (node !== not) {
                    return node;
                }
            }
        }
        return this.network.list[Math.floor(this.random() * this.network.list.length)];
    }

    /** For every tile, the side to leave by to reach the goal soonest. */
    routesTo(goal) {
        let route = this.routes.get(goal);
        if (route) {
            return route;
        }
        const { list } = this.network;
        const time = new Float32Array(list.length).fill(Infinity);
        route = new Int8Array(list.length).fill(-1);
        time[goal.index] = 0;
        const heap = [[0, goal]];
        const push = (item) => {
            let i = heap.push(item) - 1;
            while (i > 0) {
                const up = (i - 1) >> 1;
                if (heap[up][0] <= item[0]) { break; }
                heap[i] = heap[up];
                i = up;
            }
            heap[i] = item;
        };
        const pop = () => {
            const top = heap[0];
            const item = heap.pop();
            if (heap.length) {
                let i = 0;
                for (;;) {
                    let child = i * 2 + 1;
                    if (child >= heap.length) { break; }
                    if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) { child++; }
                    if (heap[child][0] >= item[0]) { break; }
                    heap[i] = heap[child];
                    i = child;
                }
                heap[i] = item;
            }
            return top;
        };
        while (heap.length) {
            const [at, node] = pop();
            if (at > time[node.index]) {
                continue;
            }
            const jam = Math.min(2, (this.loads[node.key] || 0) / 100);
            const cost = (1 / SPEED[node.lanes]) * (1 + 0.5 * jam ** 3) + (node.junction ? 0.8 : 0);
            node.arms.forEach((side) => {
                const other = node.next[side];
                if (at + cost < time[other.index]) {
                    time[other.index] = at + cost;
                    route[other.index] = opposite(side);
                    push([at + cost, other]);
                }
            });
        }
        if (this.routes.size > 80) {
            this.routes.delete(this.routes.keys().next().value);
        }
        this.routes.set(goal, route);
        return route;
    }

    exit(car, node, from) {
        if (!car.goal || node === car.goal) {
            if (node === car.goal) {
                this.arrived++;
            }
            car.goal = this.pickGoal(node);
        }
        const side = this.routesTo(car.goal)[node.index];
        if (side >= 0 && side !== from) {
            return side;
        }
        const onward = node.arms.filter((arm) => arm !== from);
        return onward.length ? onward[Math.floor(this.random() * onward.length)] : from;
    }

    /** Keeps a few tiles of the journey decided: where to turn and in which lane. */
    plan(car) {
        const { legs } = car;
        while (legs.length < 6) {
            const last = legs[legs.length - 1];
            const node = last.node.next[last.to];
            const from = opposite(last.to);
            legs.push({ node, from, to: this.exit(car, node, from), laneIn: last.laneOut, laneOut: 0, path: null });
        }
        this.lanes(car);
    }

    /** Chooses lanes for the journey ahead. The last leg waits for the turn after it. */
    lanes(car) {
        const { legs } = car;
        for (let i = 0; i < legs.length - 1; i++) {
            const leg = legs[i];
            if (leg.path) {
                continue;
            }
            const lanes = leg.node.edgeLanes[leg.to];
            const target = Math.min(lanes - 1, this.laneFor(car, legs, i, lanes));
            // One lane at a time, except where the road itself changes width.
            const limited = lanes === leg.node.edgeLanes[leg.from] && !leg.node.junction;
            leg.laneOut = limited ? Math.max(leg.laneIn - 1, Math.min(leg.laneIn + 1, target)) : target;
            leg.path = line(leg.node, leg.from, leg.to, leg.laneIn, leg.laneOut);
            legs[i + 1].laneIn = leg.laneOut;
        }
    }

    /** Moves over only into a gap. Otherwise carries on in the same lane. */
    changeLane(car) {
        const [leg, after] = car.legs;
        const lanes = leg.node.edgeLanes[leg.to];
        if (leg.laneOut === leg.laneIn || leg.laneIn >= lanes || leg.node.junction || lanes !== leg.node.edgeLanes[leg.from]) {
            return;
        }
        const target = leg.laneOut;
        const beside = leg.node.cars.some((other) => {
            const theirs = other.legs[0];
            return other !== car && theirs.from === leg.from && (theirs.laneOut === target || theirs.laneIn === target)
                && (Math.abs(other.at - car.at) < (other.length + car.length) / 2 + 0.12
                    || (theirs.laneIn === target && theirs.laneOut === leg.laneIn)); // never swap places
        });
        const behind = leg.node.next[leg.from];
        const closing = !beside && behind.cars.some((other) => {
            const theirs = other.legs[0];
            return theirs.to === opposite(leg.from) && theirs.laneOut === target
                && theirs.path.length - other.at + car.at < (other.length + car.length) / 2 + 0.1 + other.speed * 0.4;
        });
        if (beside || closing) {
            leg.laneOut = after.laneIn = leg.laneIn;
            leg.path = line(leg.node, leg.from, leg.to, leg.laneIn, leg.laneOut);
            car.legs.slice(1).forEach((later) => { later.path = null; });
            this.lanes(car);
        }
    }

    laneFor(car, legs, i, lanes) {
        if (lanes === 1) {
            return 0;
        }
        for (let k = i + 1; k < Math.min(legs.length, i + 4); k++) {
            const { node, from, to } = legs[k];
            if (node.junction) {
                const turn = (to - from + 4) % 4;
                if (turn === 1) { return lanes - 1; } // near side
                if (turn === 3 || turn === 0) { return 0; } // across the road
                break;
            }
        }
        if (car.length > 0.3) {
            return lanes - 1; // heavy vehicles keep to the outside
        }
        return Math.floor(car.habit * lanes);
    }

    spawn() {
        const list = this.around || this.network.list;
        const node = list[Math.floor(this.random() * list.length)];
        if (!node || node.junction || !node.arms.length) {
            return;
        }
        let pick = this.random() * TOTAL_SHARE;
        const kind = Object.keys(KINDS).find((name) => (pick -= KINDS[name].share) <= 0) || 'sedan';
        const from = node.arms[Math.floor(this.random() * node.arms.length)];
        const { length, pace } = KINDS[kind];
        const car = {
            id: this.nextId++, kind, length, pace: pace * (0.92 + this.random() * 0.16), habit: this.random(), paint: this.random(),
            speed: 0, braking: 0, held: [], waited: 0, still: 0, age: 0, goal: null, x: 0, z: 0, heading: 0, y: 0, pitch: 0, turning: 0,
        };
        const laneIn = Math.floor(this.random() * node.edgeLanes[from]);
        car.legs = [{ node, from, to: this.exit(car, node, from), laneIn, laneOut: 0, path: null }];
        car.at = 0.2 + this.random() * 0.6;
        this.plan(car);
        car.at = Math.min(car.at, car.legs[0].path.length - 0.01);
        this.locate(car);
        const crowded = [node, ...node.next].some((near) => near?.cars.some((other) => {
            const inLine = other.legs[0].from === from || near !== node;
            return Math.hypot(other.x - car.x, other.z - car.z) < (inLine ? (length + other.length) / 2 + 0.09 : 0.11);
        }));
        if (!crowded) {
            Object.assign(car, { px: car.x, py: car.y, pz: car.z, ph: car.heading });
            node.cars.push(car);
            this.cars.push(car);
        }
    }

    // ---- Junctions -----------------------------------------------------------

    light(node, side) {
        const { light } = node;
        return !light ? 'none' : side % 2 === light.phase ? light.stage : 'red';
    }

    runLights(delta) {
        this.junctions.forEach((node) => {
            const { light } = node;
            light.age += delta;
            if (light.stage === 'green') {
                // Stays green until somebody is waiting on the other road.
                const waiting = node.arms.some((side) => side % 2 !== light.phase && (node.wanting[side] > 0
                    || node.next[side].cars.some((car) => car.legs[0].to === opposite(side))))
                    || node.arms.some((side) => side % 2 === light.phase && node.wanting[side] > 0);
                // Cut short when nobody is using it.
                const busy = light.age < GREEN && node.arms.some((side) => side % 2 === light.phase
                    && node.next[side].cars.some((car) => car.legs[0].to === opposite(side) && car.at > 0.15));
                if (waiting && light.age > GREEN_LEAST && !busy) {
                    light.stage = 'amber';
                    light.age = 0;
                }
            } else if (light.stage === 'amber' && light.age > AMBER) {
                light.stage = 'red';
                light.age = 0;
            } else if (light.stage === 'red' && light.age > CLEAR) {
                light.phase = 1 - light.phase;
                light.stage = 'green';
                light.age = 0;
            }
        });
    }

    /**
     * Asks to cross the junction ahead. Junctions that touch are taken together, so
     * nobody ever waits in the middle of one.
     */
    enter(car, first) {
        const { legs } = car;
        this.full = false;
        const taken = [];
        for (let i = first; i < legs.length - 1; i++) {
            const { node, from, to, path, laneIn } = legs[i];
            if (!node.junction) {
                if (!this.roomIn(car, legs[i], taken)) {
                    this.full = true;
                    return false;
                }
                taken.forEach((leg) => {
                    leg.node.held.push({ car, leg });
                    car.held.push(leg.node);
                });
                return true;
            }
            if (i === first && this.light(node, from) !== 'none' && this.light(node, from) !== 'green') {
                return false;
            }
            if (node.lock && node.lock !== car) {
                return false;
            }
            if (node.walkers[from] || node.walkers[to] || node.wanting[from] > 4 || node.wanting[to] > 4) {
                return false;
            }
            const blocked = node.held.some(({ car: other, leg }) => {
                if (other === car || (leg.from === from && leg.laneIn === laneIn)) {
                    return false;
                }
                const shared = clash(path, leg.path);
                const current = other.legs[0];
                const past = current === leg ? other.at : current.node === node || !other.legs.includes(leg) ? Infinity : 0;
                return shared > 0 && past - other.length / 2 < shared + 0.03 && (past < Infinity || other.at < other.length / 2 + 0.03);
            });
            if (blocked) {
                return false;
            }
            taken.push(legs[i]);
            if (node.open.some(Boolean)) {
                break; // a paved square: cross it a tile at a time, there is no far side to wait for
            }
        }
        if (taken.length === 1 && taken[0].node.open.some(Boolean)) {
            const [leg] = taken;
            leg.node.held.push({ car, leg });
            car.held.push(leg.node);
            return true;
        }
        // Nothing but junctions as far as is planned: cross them one at a time.
        const { node } = legs[first];
        if (node.held.some((hold) => hold.car !== car)) {
            return false;
        }
        node.held.push({ car, leg: legs[first] });
        car.held.push(node);
        return true;
    }

    /** Only the first in the queue may ask, or it would claim a way it cannot use. */
    behindOthers(car, junction) {
        const [leg] = car.legs;
        return leg.node.cars.some((other) => other !== car && other.legs[0].from === leg.from && other.legs[0].to === leg.to
            && other.legs[0].laneOut === leg.laneOut && other.at > car.at && !other.held.includes(junction));
    }

    /** Whether the road beyond has space for this car and everyone already on their way. */
    roomIn(car, leg, taken) {
        let free = 1;
        leg.node.cars.forEach((other) => {
            const theirs = other.legs[0];
            if (theirs.from === leg.from && (theirs.laneIn === leg.laneIn || theirs.laneOut === leg.laneIn)) {
                free = Math.min(free, other.at - other.length / 2 + (other.speed > 0.25 ? 0.12 : 0));
            }
        });
        const last = taken[taken.length - 1];
        last.node.held.forEach(({ car: other, leg: theirs }) => {
            if (other !== car && theirs.to === last.to && theirs.laneOut === last.laneOut && other.legs[0].node !== leg.node) {
                free -= other.length + GAP;
            }
        });
        return free > car.length + GAP;
    }

    // ---- Driving -------------------------------------------------------------

    update(delta) {
        if (!this.network) {
            return;
        }
        // Never tries to catch up on more than a few steps after a pause.
        this.owed = Math.min(this.owed + delta, STEP * 4);
        while (this.owed >= STEP) {
            this.owed -= STEP;
            this.time += STEP;
            this.runLights(STEP);
            this.cars.forEach((car) => {
                car.px = car.x;
                car.py = car.y;
                car.pz = car.z;
                car.ph = car.heading;
            });
            this.cars.forEach((car) => this.think(car));
            [...this.cars].forEach((car) => this.drive(car));
            if (this.cars.length < (this.wanted || 0) && this.random() < 0.4) {
                this.spawn();
            }
        }
    }

    /** How far the clock is between the last step and the next, for smooth drawing. */
    get between() {
        return Math.min(1, this.owed / STEP);
    }

    /** Distance to, and speed of, whatever is in front in this lane. */
    ahead(car) {
        let before = 0;
        for (let i = 0; i < car.legs.length - 1; i++) {
            const leg = car.legs[i];
            let best = null;
            let gap = Infinity;
            for (const other of leg.node.cars) {
                const theirs = other.legs[0];
                if (other === car || theirs.from !== leg.from) {
                    continue;
                }
                const sameWay = theirs.to === leg.to && theirs.laneOut === leg.laneOut;
                // Parting ways: in the way only until it has cleared this lane.
                const sameStart = theirs.laneIn === leg.laneIn && other.at - other.length / 2 < (theirs.to === leg.to ? 0.46 : 0.35);
                if (!sameWay && !sameStart) {
                    continue;
                }
                // Lines through a bend differ in length, so compare progress, not distance.
                const scale = theirs.to === leg.to ? leg.path.length / theirs.path.length : 1;
                const lead = before + other.at * scale - car.at;
                if (lead < 0 || (lead === 0 && other.id > car.id)) {
                    continue;
                }
                const space = lead - (other.length + car.length) / 2;
                if (space < gap) {
                    gap = space;
                    best = other;
                }
            }
            if (best) {
                return { gap, speed: best.speed };
            }
            before += leg.path.length;
            if (before - car.at > LOOK_AHEAD) {
                break;
            }
        }
        return { gap: Infinity, speed: 0 };
    }

    think(car) {
        const { legs } = car;
        const { node, path } = legs[0];
        let limit = SPEED[node.lanes] * car.pace;
        limit = Math.min(limit, Math.sqrt(0.36 * path.bend));

        // Slow in good time for the next bend, and stop short of a busy junction.
        let distance = path.length - car.at;
        let wall = Infinity;
        car.turning = turnOf(legs[0]);
        for (let i = 1; i < legs.length - 1 && distance < LOOK_AHEAD; i++) {
            const leg = legs[i];
            const corner = Math.sqrt(0.36 * leg.path.bend);
            if (corner < limit) {
                limit = Math.min(limit, Math.sqrt(corner * corner + 2 * BRAKE * 0.6 * Math.max(0, distance - 0.05)));
            }
            if (leg.node.junction && !car.held.includes(leg.node)) {
                const room = distance - car.length / 2 - 0.02;
                const stopping = (car.speed * car.speed) / (2 * BRAKE) + 0.3;
                const asked = i === 1 && room <= stopping;
                this.full = false;
                if (!asked || this.behindOthers(car, leg.node) || !this.enter(car, i)) {
                    wall = Math.min(wall, room);
                    const light = this.light(leg.node, leg.from);
                    if (this.full || light === 'red' || light === 'amber') {
                        this.unlock(car); // no use holding others up while it cannot go anyway
                    } else if (room < 0.12 && car.speed < 0.05) {
                        car.queued = leg.node;
                        car.waited += STEP;
                        if (car.waited > PATIENCE && !leg.node.lock) {
                            leg.node.lock = car;
                        }
                    }
                } else {
                    car.waited = 0;
                    this.unlock(car);
                }
                if (!car.turning) { car.turning = turnOf(leg); }
                break;
            }
            if (!car.turning && distance < 0.9) { car.turning = turnOf(leg); }
            distance += leg.path.length;
        }

        const front = this.ahead(car);
        let push = 1 - (car.speed / Math.max(0.05, limit)) ** 4;
        const hold = (gap, speed) => {
            const closing = car.speed - speed;
            const want = GAP + Math.max(0, car.speed * HEADWAY + (car.speed * closing) / (2 * Math.sqrt(ACCELERATE * BRAKE)));
            return (want / Math.max(0.006, gap)) ** 2;
        };
        let pull = front.gap < Infinity ? hold(front.gap, front.speed) : 0;
        if (wall < Infinity) {
            pull = Math.max(pull, hold(wall + GAP * 0.8, 0));
        }
        push = Math.max(-5, push - pull);
        car.force = push * ACCELERATE;
        // Never close the last of the gap, whatever the arithmetic says.
        car.reach = Math.max(0, Math.min(front.gap - GAP * 0.35 + front.speed * STEP, wall));
    }

    drive(car) {
        const speed = Math.max(0, Math.min(car.speed + car.force * STEP, car.reach / STEP));
        const slowing = car.speed - speed;
        car.braking += ((slowing > 0.004 || speed < 0.02 ? 1 : 0) - car.braking) * 0.25;
        car.speed = speed < 0.002 ? 0 : speed;
        car.at += car.speed * STEP;
        car.age += STEP;
        car.still = car.speed < 0.02 ? car.still + STEP : 0;

        while (car.at >= car.legs[0].path.length) {
            const done = car.legs.shift();
            car.at -= done.path.length;
            done.node.cars.splice(done.node.cars.indexOf(car), 1);
            car.legs[0].node.cars.push(car);
            this.plan(car);
            this.changeLane(car);
        }
        if (car.held.length && car.at > car.length / 2 + 0.02) {
            const current = car.legs[0].node;
            car.held = car.held.filter((node) => {
                // Kept until the tail is out, and for junctions still to come.
                if (node === current || car.legs.some((leg, i) => i > 0 && i < 5 && leg.node === node && leg.node.held.some((h) => h.car === car && h.leg === leg))) {
                    return true;
                }
                node.held = node.held.filter((hold) => hold.car !== car);
                return false;
            });
        }
        if (car.still > (car.legs[1].node.open.some(Boolean) ? STUCK / 6 : STUCK) && this.light(car.legs[1].node, car.legs[1].from) !== 'red') {
            this.unstuck = (this.unstuck || 0) + 1;
            this.remove(car); // a tow truck would take it from here
            return;
        }
        this.locate(car);
    }

    /** Works out where on the ground a vehicle is, from its front and back axles. */
    locate(car) {
        const reach = car.length * 0.3;
        const front = this.spot(car, car.at + reach, a);
        const back = this.spot(car, car.at - reach, b);
        car.x = (front.x + back.x) / 2;
        car.z = (front.z + back.z) / 2;
        car.y = (front.y + back.y) / 2;
        car.heading = Math.atan2(front.x - back.x, front.z - back.z);
        car.pitch = Math.atan2(back.y - front.y, reach * 2);
    }

    spot(car, at, out) {
        let leg = car.legs[0];
        if (at > leg.path.length && car.legs[1].path) {
            at -= leg.path.length;
            leg = car.legs[1];
        }
        if (at < 0) { // the tail is still on the tile before: carry the line straight back
            pointOn(leg.path, 0, out);
            const x = out.x;
            const z = out.z;
            pointOn(leg.path, 0.04, out);
            const k = at / 0.04;
            out.x = x + (out.x - x) * k;
            out.z = z + (out.z - z) * k;
        } else {
            pointOn(leg.path, at, out);
        }
        out.y = deckHeight(leg.node, Math.max(-0.5, Math.min(0.5, out.x)), Math.max(-0.5, Math.min(0.5, out.z)));
        out.x += leg.node.centre.x;
        out.z += leg.node.centre.z;
        return out;
    }
}

const a = {};
const b = {};

/** 1 for a left turn, -1 for a right turn, 0 for straight on or a bend in the road. */
function turnOf({ node, from, to }) {
    const turn = (to - from + 4) % 4;
    return !node.junction ? 0 : turn === 1 ? 1 : turn === 3 ? -1 : 0;
}
