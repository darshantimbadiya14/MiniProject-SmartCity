import * as THREE from 'three';
import { canvasTexture, photo } from './materials.js';
import { Builder } from './builder.js';
import { CORNERS, Network, SIDES, deckHeight, drawnSides, isRoad, laneCount, opposite } from './network.js';
import { WATER_LEVEL, riverDistance, seededRandom, tileAt, tileKey } from './shape.js';

export { isRoad, laneCount };

const PX = 256;
const ROAD = 0.012;
const PAVED = 0.028;
const DECK = 0.06; // thickness of a bridge

const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/**
 * Streets that join themselves up. Each tile looks at its neighbours and becomes
 * the matching straight, curve or junction, narrowing where it meets a narrower
 * road, and turning into a bridge where the tile is water.
 */
export class Roads {
    constructor(scene, materials) {
        this.materials = materials;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.network = new Network([]);
        this.records = new Map();
        this.pieces = new Map();
        this.batches = [];
        this.signals = null;
        this.images = Promise.all(['asphalt', 'paving'].map((name) => new Promise((resolve) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = new URL(`../../../textures/${name}.jpg`, import.meta.url).href;
        }))).then(([asphalt, paving]) => {
            this.asphalt = asphalt;
            this.paving = paving;
            this.pieces.clear();
            this.rebuild();
        });
        this.kerb = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.9, side: THREE.DoubleSide });
        this.buildFurniture();
        this.overlay = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
            vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false, toneMapped: false, fog: false,
        }));
        this.overlay.renderOrder = 3;
        this.overlay.visible = false;
        scene.add(this.overlay);
    }

    buildFurniture() {
        const lamp = new Builder();
        lamp.cyl('steel', 0.006, 0.01, 0.4, 0, 0, 0, 0x4b5457, 8);
        lamp.box('steel', 0.13, 0.007, 0.01, 0.06, 0.395, 0, 0x4b5457);
        lamp.box('lamp', 0.05, 0.007, 0.02, 0.105, 0.388, 0, 0xffffff);
        this.lampParts = lamp.finish().geometries;

        // Signal heads face the drivers who have to obey them.
        const signal = new Builder();
        signal.cyl('steel', 0.005, 0.007, 0.21, 0, 0, 0, 0x3a4144, 8);
        signal.box('steel', 0.12, 0.006, 0.006, -0.055, 0.203, 0, 0x3a4144);
        [[0, 0.115], [-0.105, 0.145]].forEach(([x, y]) => signal.box('paint', 0.03, 0.078, 0.02, x, y, 0.004, 0x1d2224));
        this.signalParts = signal.finish().geometries;
        this.bulb = new THREE.CircleGeometry(0.0105, 12);
        this.bulbMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });

        const glow = canvasTexture(64, 64, (ctx) => {
            const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            g.addColorStop(0, 'rgba(255,214,150,.85)');
            g.addColorStop(0.4, 'rgba(255,196,120,.3)');
            g.addColorStop(1, 'rgba(255,180,100,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, 64, 64);
        }, { repeat: false });
        this.pool = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        this.poolGeometry = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
    }

    setNight(amount) {
        this.pool.opacity = amount * 0.55;
    }

    set(list) {
        this.records = new Map(list.map((road) => [tileKey(road.tile_x, road.tile_y), road]));
        this.network = new Network(list.map((road) => ({ x: road.tile_x, y: road.tile_y, lanes: laneCount(road.model_key) })));
        this.rebuild();
    }

    /** Height of a bridge deck under a point, or 0 anywhere else. */
    deckAt(x, z) {
        const tile = tileAt(x, z);
        const node = this.network.at(tile.x, tile.y);
        return node?.deck ? deckHeight(node, x - node.centre.x, z - node.centre.z) : 0;
    }

    // ---- Putting the tiles down ---------------------------------------------

    rebuild() {
        this.batches.forEach((mesh) => {
            this.group.remove(mesh);
            if (mesh.isInstancedMesh) {
                mesh.dispose();
            } else {
                mesh.geometry.dispose();
            }
        });
        this.batches = [];
        const groups = new Map();
        const bridges = [];
        const lamps = [];
        const trees = [];
        const heads = [];
        const { list } = this.network;
        list.forEach((node) => {
            const piece = this.piece(node);
            if (node.bridge) {
                bridges.push([node, piece]);
            } else {
                if (!groups.has(piece)) {
                    groups.set(piece, []);
                }
                groups.get(piece).push(node);
            }
            const closed = [0, 1, 2, 3].filter((i) => !node.open[i]);
            const even = (node.x + node.y) % 2 === 0;
            // Lamps stand on alternate sides along the street, trees between them.
            const corner = closed.find((i) => (Math.abs(node.x) % 4 < 2 ? true : i > 1)) ?? closed[0];
            if (corner !== undefined && (even || node.bridge)) {
                lamps.push([node, corner]);
            } else if (corner !== undefined && node.lanes === 2 && !node.junction && seededRandom(node.x, node.y, 77) < 0.75) {
                trees.push([node, corner]);
            }
            if (node.signals) {
                node.arms.forEach((side) => heads.push([node, side]));
            }
        });

        groups.forEach((nodes, piece) => {
            const place = (i) => {
                dummy.position.set(nodes[i].centre.x, 0, nodes[i].centre.z);
                dummy.rotation.set(0, 0, 0);
            };
            this.batch(piece.top, piece.material, nodes.length, place);
            this.batch(piece.edges, this.kerb, nodes.length, place);
        });
        this.buildBridges(bridges);
        this.placeLamps(lamps);
        this.placeTrees(trees);
        this.placeSignals(heads);
        this.showLoads(this.loads);
    }

    batch(geometry, material, count, place, { shadow = false } = {}) {
        const mesh = new THREE.InstancedMesh(geometry, material, count);
        dummy.scale.setScalar(1);
        for (let i = 0; i < count; i++) {
            place(i);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
        }
        dummy.scale.setScalar(1);
        mesh.receiveShadow = true;
        mesh.castShadow = shadow;
        mesh.computeBoundingSphere();
        this.group.add(mesh);
        this.batches.push(mesh);
        return mesh;
    }

    single(geometry, material, shadow = false) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
        mesh.castShadow = shadow;
        this.group.add(mesh);
        this.batches.push(mesh);
        return mesh;
    }

    placeLamps(lamps) {
        if (!lamps.length) {
            return;
        }
        const place = (i) => {
            const [node, corner] = lamps[i];
            const [dx, dz] = CORNERS[corner];
            const at = node.bridge ? 0.462 : 0.47;
            dummy.position.set(node.centre.x + dx * at, PAVED - 0.004 + deckHeight(node, dx * at, dz * at), node.centre.z + dz * at);
            // Lean out over the nearest carriageway.
            const across = drawnSides(node)[0] % 2 === 0;
            dummy.rotation.set(0, node.junction ? Math.atan2(dz, -dx) : across ? (dx > 0 ? Math.PI : 0) : (dz > 0 ? Math.PI / 2 : -Math.PI / 2), 0);
        };
        Object.entries(this.lampParts).forEach(([surface, geometry]) => {
            this.batch(geometry, this.materials[surface], lamps.length, place, { shadow: surface === 'steel' });
        });
        this.batch(this.poolGeometry, this.pool, lamps.length, (i) => {
            place(i);
            const [, corner] = lamps[i];
            dummy.position.x -= CORNERS[corner][0] * 0.12;
            dummy.position.z -= CORNERS[corner][1] * 0.12;
            dummy.position.y += 0.012;
        }).renderOrder = 2;
    }

    placeTrees(trees) {
        if (!trees.length) {
            return;
        }
        if (!this.treeParts) {
            const b = new Builder();
            b.box('paint', 0.05, 0.004, 0.05, 0, -0.002, 0, 0x4d3d2c).tree(0, 0, 1.25, 3);
            this.treeParts = b.finish().geometries;
        }
        Object.entries(this.treeParts).forEach(([surface, geometry]) => this.batch(geometry, this.materials[surface], trees.length, (i) => {
            const [node, corner] = trees[i];
            const turn = seededRandom(node.x, node.y, 5);
            dummy.position.set(node.centre.x + CORNERS[corner][0] * 0.462, PAVED, node.centre.z + CORNERS[corner][1] * 0.462);
            dummy.rotation.set(0, turn * 6.3, 0);
            dummy.scale.setScalar(0.85 + turn * 0.4);
        }, { shadow: true }));
    }

    placeSignals(heads) {
        this.signals = null;
        if (!heads.length) {
            return;
        }
        // On the near side, to the left of the stop line.
        const place = (i) => {
            const [node, side] = heads[i];
            const [sx, sz] = SIDES[side];
            const reach = node.edge[side] + 0.035;
            dummy.position.set(node.centre.x + sx * 0.485 - sz * reach, PAVED, node.centre.z + sz * 0.485 + sx * reach);
            dummy.rotation.set(0, Math.atan2(sx, sz), 0);
        };
        Object.entries(this.signalParts).forEach(([surface, geometry]) => this.batch(geometry, this.materials[surface], heads.length, place, { shadow: true }));
        const spots = [];
        heads.forEach((head, i) => [[0, 0.115], [-0.105, 0.145]].forEach(([x, y]) => ['red', 'amber', 'green'].forEach((colour, row) => {
            spots.push({ head, i, x, y: y + 0.063 - row * 0.024, colour });
        })));
        const mesh = this.batch(this.bulb, this.bulbMaterial, spots.length, (k) => {
            const { i, x, y } = spots[k];
            place(i);
            const angle = dummy.rotation.y;
            dummy.position.x += Math.cos(angle) * x + Math.sin(angle) * 0.0155;
            dummy.position.z += -Math.sin(angle) * x + Math.cos(angle) * 0.0155;
            dummy.position.y += y;
        });
        this.signals = { mesh, spots };
        spots.forEach((_, k) => mesh.setColorAt(k, tint.set(0x222222)));
    }

    /** Lights the right lamp on every signal head. */
    showSignals(traffic) {
        if (!this.signals) {
            return;
        }
        const { mesh, spots } = this.signals;
        spots.forEach(({ head: [node, side], colour }, k) => {
            const on = traffic.light(node, side) === colour;
            tint.set({ red: on ? 0xff3b28 : 0x3a100c, amber: on ? 0xffb21f : 0x3a2a08, green: on ? 0x35e07a : 0x0c3318 }[colour]);
            mesh.setColorAt(k, tint);
        });
        mesh.instanceColor.needsUpdate = true;
    }

    // ---- Bridges ---------------------------------------------------------------

    buildBridges(bridges) {
        const structure = new Builder();
        bridges.forEach(([node, piece]) => {
            const { x, z } = node.centre;
            const lift = (geometry) => {
                const raised = geometry.clone();
                const { position } = raised.attributes;
                for (let i = 0; i < position.count; i++) {
                    position.setY(i, position.getY(i) + deckHeight(node, position.getX(i), position.getZ(i)));
                }
                raised.translate(x, 0, z);
                raised.computeVertexNormals();
                return raised;
            };
            this.single(lift(piece.fineTop), piece.material);
            this.single(lift(piece.fineEdges), this.kerb);
            this.bridgeSides(structure, node);
        });
        this.arches(structure, bridges.map(([node]) => node));
        const { geometries } = structure.finish();
        Object.entries(geometries).forEach(([surface, geometry]) => this.single(geometry, this.materials[surface], true));
    }

    /** A strip with a square section that follows the deck between two points. */
    ribbon(b, surface, node, from, to, { width, low, high, colour, steps = 6 }) {
        const { x, z } = node.centre;
        const across = [-(to[1] - from[1]), to[0] - from[0]];
        const half = width / 2;
        const points = [];
        const at = (t, side, y) => {
            const px = lerp(from[0], to[0], t);
            const pz = lerp(from[1], to[1], t);
            return [x + px + across[0] * half * side, deckHeight(node, px, pz) + y, z + pz + across[1] * half * side];
        };
        const quad = (p, q, r, s) => points.push(...p, ...q, ...r, ...p, ...r, ...s);
        for (let i = 0; i < steps; i++) {
            const [s, t] = [i / steps, (i + 1) / steps];
            quad(at(s, -1, high), at(s, 1, high), at(t, 1, high), at(t, -1, high));
            quad(at(s, 1, low), at(s, -1, low), at(t, -1, low), at(t, 1, low));
            quad(at(s, 1, high), at(s, 1, low), at(t, 1, low), at(t, 1, high));
            quad(at(s, -1, low), at(s, -1, high), at(t, -1, high), at(t, -1, low));
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        geometry.computeVertexNormals();
        b.add(surface, geometry, 0, 0, 0, colour);
    }

    bridgeSides(b, node) {
        const sides = drawnSides(node, this.records.get(node.key)?.rotation);
        const { x, z } = node.centre;
        const grand = node.lanes >= 4;
        [0, 1, 2, 3].filter((i) => !sides.includes(i)).forEach((i) => {
            const [sx, sz] = SIDES[i];
            const from = [sx * 0.485 - sz * 0.5, sz * 0.485 + sx * 0.5];
            const to = [sx * 0.485 + sz * 0.5, sz * 0.485 - sx * 0.5];
            const strip = (surface, options) => this.ribbon(b, surface, node, from, to, options);
            strip('concrete', { width: 0.04, low: -DECK, high: 0.034, colour: 0xe2ddd2 });
            if (grand) {
                strip('steel', { width: 0.01, low: 0.086, high: 0.096, colour: 0xd3d9dc });
                strip('steel', { width: 0.007, low: 0.06, high: 0.066, colour: 0xaab3b7 });
                for (let k = 0; k < 6; k++) {
                    const t = (k + 0.5) / 6;
                    const px = lerp(from[0], to[0], t);
                    const pz = lerp(from[1], to[1], t);
                    b.box('steel', 0.008, 0.064, 0.008, x + px, deckHeight(node, px, pz) + 0.03, z + pz, 0xaab3b7);
                }
            } else { // a low stone wall with a capping
                strip('brick', { width: 0.026, low: 0.03, high: 0.078, colour: 0xd9cdbb });
                strip('concrete', { width: 0.036, low: 0.078, high: 0.088, colour: 0xf0ebe0 });
            }
        });

        // Underside, and piers wherever the water is deep.
        const under = [];
        const n = 4;
        const h = (px, pz) => [x + px, deckHeight(node, px, pz) - DECK + 0.004, z + pz];
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < n; j++) {
                const [x1, x2, z1, z2] = [i / n - 0.5, (i + 1) / n - 0.5, j / n - 0.5, (j + 1) / n - 0.5];
                under.push(...h(x1, z1), ...h(x2, z1), ...h(x2, z2), ...h(x1, z1), ...h(x2, z2), ...h(x1, z2));
            }
        }
        const plate = new THREE.BufferGeometry();
        plate.setAttribute('position', new THREE.Float32BufferAttribute(under, 3));
        plate.computeVertexNormals();
        b.add('concrete', plate, 0, 0, 0, 0xb9b3a7);

        if (riverDistance(x, z) < 1.7) {
            const top = deckHeight(node, 0, 0) - DECK;
            const across = sides[0] % 2 === 0; // the road runs north to south
            const [w, d] = across ? [0.88, 0.1] : [0.1, 0.88];
            b.box('concrete', w, 0.035, d, x, top - 0.03, z, 0xcfc9bc);
            [-0.3, 0.3].forEach((off) => {
                b.cyl('concrete', 0.042, 0.05, top + 1, x + (across ? off : 0), -1.02, z + (across ? 0 : off), 0xcfc9bc, 12);
                b.cyl('concrete', 0.075, 0.08, 0.06, x + (across ? off : 0), WATER_LEVEL - 0.035, z + (across ? 0 : off), 0xbdb6a8, 12);
            });
        }
    }

    /** Wide bridges with a long enough straight are carried by steel arches. */
    arches(b, nodes) {
        const seen = new Set();
        const straight = (node, axis) => node && node.bridge && node.lanes >= 4 && !node.junction && drawnSides(node)[0] % 2 === axis && drawnSides(node)[1] % 2 === axis;
        nodes.forEach((start) => [0, 1].forEach((axis) => {
            const back = axis === 0 ? 0 : 3;
            if (!straight(start, axis) || straight(start.next[back], axis)) {
                return;
            }
            const run = [];
            for (let node = start; straight(node, axis) && !seen.has(node); node = node.next[opposite(back)]) {
                run.push(node);
                seen.add(node);
            }
            if (run.length < 3) {
                return;
            }
            const length = run.length;
            const rise = Math.min(1.05, 0.2 + length * 0.12);
            const colour = 0xc4523a;
            const segments = length * 5;
            [-0.487, 0.487].forEach((side) => {
                const point = (t) => {
                    const node = run[Math.min(length - 1, Math.floor(t * length))];
                    const along = t * length - 0.5;
                    const local = along - run.indexOf(node);
                    const deck = axis === 0 ? deckHeight(node, side, local) : deckHeight(node, local, side);
                    const arch = 4 * t * (1 - t) * rise;
                    return axis === 0 ? [start.centre.x + side, deck, start.centre.z + along, arch] : [start.centre.x + along, deck, start.centre.z + side, arch];
                };
                for (let i = 0; i < segments; i++) {
                    const p = point(i / segments);
                    const q = point(Math.min(0.9999, (i + 1) / segments));
                    const from = new THREE.Vector3(p[0], p[1] + p[3] + 0.02, p[2]);
                    const to = new THREE.Vector3(q[0], q[1] + q[3] + 0.02, q[2]);
                    const beam = new THREE.BoxGeometry(0.03, 0.042, from.distanceTo(to) + 0.012);
                    dummy.position.copy(from).add(to).multiplyScalar(0.5);
                    dummy.lookAt(to);
                    dummy.scale.setScalar(1);
                    dummy.updateMatrix();
                    b.add('paint', beam.applyMatrix4(dummy.matrix), 0, 0, 0, colour);
                    if (i > 0 && p[3] > 0.1 && i % 2 === 0) {
                        b.box('steel', 0.007, p[3], 0.007, p[0], p[1] + 0.03, p[2], 0xd8dde0);
                    }
                    // Braces overhead, high enough for a bus.
                    if (side > 0 && p[3] > 0.42 && i % 3 === 0) {
                        const [w, d] = axis === 0 ? [0.974, 0.018] : [0.018, 0.974];
                        b.box('paint', w, 0.022, d, p[0] - (axis === 0 ? 0.487 : 0), p[1] + p[3] + 0.01, p[2] - (axis === 1 ? 0.487 : 0), colour);
                    }
                }
            });
        }));
    }

    // ---- Drawing one tile --------------------------------------------------------

    /** The outline of a tile: pavement shapes, kerb lines, and lines along the lanes. */
    outline(node, sides) {
        const { half, edge, open } = node;
        const slabs = []; // closed shapes
        const kerbs = []; // open lines between road and pavement
        const bend = sides.length === 2 && (sides[1] - sides[0]) % 2 === 1;
        let along = null; // (t, offset 0..1 of half width, side) -> point, for tiles with two ends

        if (bend) {
            const [p, q] = sides[0] === 0 && sides[1] === 3 ? [3, 0] : sides;
            const [px, pz] = SIDES[p];
            const [qx, qz] = SIDES[q];
            const width = (t) => lerp(edge[p], edge[q], ease(t));
            // Measured from the inside corner of the bend; "off" is outward.
            const at = (t, off) => {
                const radius = 0.5 + off;
                const a = t * Math.PI / 2;
                return [(px + qx) / 2 - radius * (Math.cos(a) * qx + Math.sin(a) * px), (pz + qz) / 2 - radius * (Math.cos(a) * qz + Math.sin(a) * pz)];
            };
            const arc = (sign) => Array.from({ length: 15 }, (_, i) => at(i / 14, width(i / 14) * sign));
            const inner = arc(-1);
            const outer = arc(1);
            slabs.push([[(px + qx) / 2, (pz + qz) / 2], ...inner]);
            slabs.push([...outer, [(qx - px) / 2, (qz - pz) / 2], [(-px - qx) / 2, (-pz - qz) / 2], [(px - qx) / 2, (pz - qz) / 2]]);
            kerbs.push(inner, outer);
            along = (t, share) => at(t, width(t) * share);
        } else {
            CORNERS.forEach((_, i) => {
                if (open[i]) {
                    return;
                }
                const a = SIDES[i];
                const b = SIDES[(i + 1) % 4];
                const point = (u, v) => [a[0] * u + b[0] * v, a[1] * u + b[1] * v];
                const hasA = sides.includes(i);
                const hasB = sides.includes((i + 1) % 4);
                const line = [];
                if (hasA && hasB) { // a rounded street corner
                    const e = edge[i];
                    const f = edge[(i + 1) % 4];
                    const r = half + (0.5 - half) * 0.72;
                    line.push(point(0.5, e));
                    for (let k = 0; k <= 8; k++) {
                        const t = k / 8;
                        const u = (1 - t) ** 2 * r + 2 * t * (1 - t) * half + t * t * half;
                        const v = (1 - t) ** 2 * half + 2 * t * (1 - t) * half + t * t * r;
                        line.push(point(u, v));
                    }
                    line.push(point(f, 0.5));
                    slabs.push([point(0.5, 0.5), ...line]);
                } else if (hasA) {
                    for (let k = 0; k <= 6; k++) {
                        line.push(point(0.5 - k / 12, lerp(edge[i], half, ease(k / 6))));
                    }
                    slabs.push([point(0.5, 0.5), ...line, point(0, 0.5)]);
                } else if (hasB) {
                    for (let k = 0; k <= 6; k++) {
                        line.push(point(lerp(half, edge[(i + 1) % 4], ease(k / 6)), k / 12));
                    }
                    slabs.push([point(0.5, 0.5), point(0.5, 0), ...line]);
                }
                kerbs.push(line);
            });
            // A street that stops is closed off by pavement, so people can walk round it.
            sides.filter((i) => !node.arms.includes(i)).forEach((i) => {
                const [dx, dz] = SIDES[i];
                const point = (u, v) => [dx * u - dz * v, dz * u + dx * v];
                const line = [-1, -0.5, 0, 0.5, 1].map((v) => point(0.36, v * half));
                slabs.push([point(0.5, half), point(0.5, -half), ...line]);
                kerbs.push(line);
            });
            if (sides.length === 2) {
                const [p, q] = sides;
                const [px, pz] = SIDES[p];
                const width = (t) => (t < 0.5 ? lerp(edge[p], half, ease(t * 2)) : lerp(half, edge[q], ease(t * 2 - 1)));
                along = (t, share) => {
                    const w = width(t) * share;
                    return [px * (0.5 - t) - pz * w, pz * (0.5 - t) + px * w];
                };
            }
        }
        return { slabs, kerbs, bend, along };
    }

    piece(node) {
        const sides = drawnSides(node, this.records.get(node.key)?.rotation);
        const id = `${node.lanes}:${sides}:${node.open.map(Number).join('')}:${node.edge.map((e) => e.toFixed(3))}:${node.arms.length < 2 ? node.arms : ''}`;
        if (this.pieces.has(id)) {
            return this.pieces.get(id);
        }
        const shape = this.outline(node, sides);
        const top = [];
        const edges = [];
        const flat = (outline, y) => {
            const points = outline.map(([x, z]) => new THREE.Vector2(x, z));
            const clockwise = THREE.ShapeUtils.isClockWise(points);
            THREE.ShapeUtils.triangulateShape(points, []).forEach((face) => {
                (clockwise ? face : [...face].reverse()).forEach((i) => top.push(outline[i][0], y, outline[i][1]));
            });
        };
        flat([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], ROAD);
        shape.slabs.forEach((slab) => flat(slab, PAVED));
        const wall = (line, low, high) => {
            for (let i = 1; i < line.length; i++) {
                const [ax, az] = line[i - 1];
                const [bx, bz] = line[i];
                edges.push(ax, low, az, bx, low, bz, bx, high, bz, ax, low, az, bx, high, bz, ax, high, az);
            }
        };
        shape.kerbs.forEach((line) => wall(line, ROAD - 0.004, PAVED));
        [0, 1, 2, 3].filter((i) => !node.arms.includes(i)).forEach((i) => {
            const [sx, sz] = SIDES[i];
            wall([[sx / 2 - sz / 2, sz / 2 + sx / 2], [sx / 2 + sz / 2, sz / 2 - sx / 2]], -0.02, PAVED);
        });
        // A barrier down the middle of a highway, where nobody needs to cross it.
        if (node.lanes === 6 && node.arms.length === 2 && !shape.bend && node.arms.every((i) => node.next[i].lanes === 6)) {
            const [px, pz] = SIDES[sides[0]];
            const p = (u, v) => [px * u - pz * v, pz * u + px * v];
            const rail = [p(0.5, -0.008), p(-0.5, -0.008), p(-0.5, 0.008), p(0.5, 0.008)];
            wall([rail[0], rail[1]], ROAD, 0.05);
            wall([rail[2], rail[3]], ROAD, 0.05);
            const [a, b, c, d] = rail;
            [a, b, c, a, c, d].forEach(([x, z]) => edges.push(x, 0.05, z));
        }

        const build = (points) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(
                Array.from({ length: points.length / 3 }, (_, i) => [points[i * 3] + 0.5, 0.5 - points[i * 3 + 2]]).flat(), 2));
            geometry.computeVertexNormals();
            return geometry;
        };
        const map = canvasTexture(PX, PX, (ctx) => this.paint(ctx, node, sides, shape), { repeat: false });
        map.anisotropy = 8;
        const piece = { top: build(top), edges: build(edges), material: new THREE.MeshStandardMaterial({ map, roughness: 0.88, envMapIntensity: 0.6 }) };
        // Bridges bend this shape over the water, so they need it cut finer.
        Object.defineProperties(piece, {
            fineTop: { get() { return this.cutTop ||= build(cut(cut(top))); } },
            fineEdges: { get() { return this.cutEdges ||= build(cut(cut(edges))); } },
        });
        this.pieces.set(id, piece);
        return piece;
    }

    paint(ctx, node, sides, { slabs, kerbs, bend, along }) {
        const { half, lanes, edge } = node;
        const p = (v) => (v + 0.5) * PX;
        const fill = (image, colour, repeat, shade) => {
            ctx.fillStyle = colour;
            ctx.fillRect(0, 0, PX, PX);
            if (image) {
                const size = PX / repeat;
                for (let x = 0; x < repeat; x++) {
                    for (let y = 0; y < repeat; y++) {
                        ctx.drawImage(image, x * size, y * size, size, size);
                    }
                }
                ctx.fillStyle = shade;
                ctx.fillRect(0, 0, PX, PX);
            }
        };
        const trace = (points, close) => {
            ctx.beginPath();
            points.forEach(([x, z], i) => (i ? ctx.lineTo(p(x), p(z)) : ctx.moveTo(p(x), p(z))));
            if (close) {
                ctx.closePath();
            }
        };

        fill(this.asphalt, '#4a4d4f', 1, 'rgba(24,26,28,.12)');
        for (let i = 0; i < 70; i++) { // tar patches and wear
            ctx.fillStyle = seededRandom(i, 4, 2) > 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.03)';
            ctx.fillRect(seededRandom(i, 1, 2) * PX, seededRandom(i, 2, 2) * PX, 4 + seededRandom(i, 3, 2) * 22, 3 + seededRandom(i, 5, 2) * 14);
        }
        const white = 'rgba(238,236,226,.88)';
        const yellow = 'rgba(236,184,64,.9)';
        const stroke = (points, colour, width, dash = []) => {
            ctx.strokeStyle = colour;
            ctx.lineWidth = width;
            ctx.setLineDash(dash);
            trace(points);
            ctx.stroke();
            ctx.setLineDash([]);
        };

        if (along) {
            const curve = (share, from = 0, to = 1) => Array.from({ length: 21 }, (_, i) => along(lerp(from, to, i / 20), share));
            const wear = 'rgba(0,0,0,.09)'; // tyres darken the lanes
            for (let lane = 0; lane < lanes / 2; lane++) {
                [-1, 1].forEach((side) => stroke(curve(side * (lane + 0.5) / (lanes / 2)), wear, 13));
            }
            if (lanes === 2) {
                stroke(curve(0), white, 4, [26, 17]);
            } else {
                [-0.03, 0.03].forEach((share) => stroke(curve(share), yellow, 2.6));
                // Lane lines fade out where the road narrows.
                const from = edge[sides[0]] < half && !bend ? 0.45 : 0;
                const to = edge[sides[1]] < half && !bend ? 0.55 : 1;
                for (let lane = 1; lane < lanes / 2; lane++) {
                    [-1, 1].forEach((side) => stroke(curve(side * lane / (lanes / 2), from, to), white, 2.8, [22, 21]));
                }
            }
            [-0.93, 0.93].forEach((share) => stroke(curve(share), 'rgba(238,236,226,.55)', 2));
        } else if (!node.open.some(Boolean)) {
            // Zebra crossings line up with where people walk.
            const middle = half + (0.5 - half) * 0.52;
            sides.forEach((i) => {
                const [dx, dz] = SIDES[i];
                const mark = (a1, a2, c, width, colour) => {
                    ctx.fillStyle = colour;
                    const across = [c - width / 2, c + width / 2];
                    const [x1, x2] = dx ? [dx * a1, dx * a2] : across;
                    const [z1, z2] = dx ? across : [dz * a1, dz * a2];
                    ctx.fillRect(p(Math.min(x1, x2)), p(Math.min(z1, z2)), Math.abs(x2 - x1) * PX, Math.abs(z2 - z1) * PX);
                };
                const width = half + 0.03;
                const bars = Math.round(width * 2 / 0.072);
                for (let bar = 0; bar < bars; bar++) {
                    mark(middle - 0.044, middle + 0.034, -width + (bar + 0.5) * (width * 2 / bars), 0.034, white);
                }
                if (middle < 0.44) { // stop line, across the side that arrives
                    const e = edge[i];
                    const left = dx ? dx * e / 2 : -dz * e / 2;
                    mark(0.464, 0.482, left, e - 0.02, white);
                }
            });
        }

        slabs.forEach((slab) => {
            ctx.save();
            trace(slab, true);
            ctx.clip();
            fill(this.paving, '#a39d92', 2, 'rgba(235,230,220,.22)');
            ctx.restore();
        });
        kerbs.forEach((line) => stroke(line, 'rgba(214,209,198,.95)', 7));
        kerbs.forEach((line) => stroke(line, 'rgba(70,68,64,.35)', 1.5));
    }

    // ---- Traffic picture -------------------------------------------------------------

    /** Colours every road by how full it is. */
    showLoads(loads) {
        this.loads = loads || {};
        const positions = [];
        const colours = [];
        const free = new THREE.Color(0x2fae62);
        const busy = new THREE.Color(0xf2b632);
        const full = new THREE.Color(0xdc3b2a);
        this.network.list.forEach((node) => {
            const load = this.loads[node.key] || 0;
            tint.lerpColors(free, busy, Math.min(1, load / 75));
            if (load > 75) {
                tint.lerpColors(busy, full, Math.min(1, (load - 75) / 45));
            }
            const w = node.half * 0.72;
            const bar = (x1, z1, x2, z2) => {
                const y = (x, z) => 0.03 + deckHeight(node, x, z);
                [[x1, z1], [x1, z2], [x2, z2], [x1, z1], [x2, z2], [x2, z1]].forEach(([x, z]) => {
                    positions.push(node.centre.x + x, y(x, z), node.centre.z + z);
                    colours.push(tint.r, tint.g, tint.b);
                });
            };
            bar(-w, -w, w, w);
            node.arms.forEach((i) => {
                const [dx, dz] = SIDES[i];
                const e = Math.min(w, node.edge[i] * 0.72);
                bar(...(dx ? [Math.min(dx * w, dx / 2), -e, Math.max(dx * w, dx / 2), e] : [-e, Math.min(dz * w, dz / 2), e, Math.max(dz * w, dz / 2)]));
            });
        });
        this.overlay.geometry.dispose();
        this.overlay.geometry = new THREE.BufferGeometry();
        this.overlay.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        this.overlay.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    }
}

/** Splits every triangle in four. */
function cut(points) {
    const out = [];
    for (let i = 0; i < points.length; i += 9) {
        const [a, b, c] = [0, 3, 6].map((k) => points.slice(i + k, i + k + 3));
        const mid = (p, q) => p.map((v, k) => (v + q[k]) / 2);
        const [ab, bc, ca] = [mid(a, b), mid(b, c), mid(c, a)];
        [a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca].forEach((p) => out.push(...p));
    }
    return out;
}
