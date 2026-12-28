import * as THREE from 'three';
import { canvasTexture, photo } from './materials.js';
import { Builder } from './builder.js';
import { seededRandom, tileCenter, tileKey } from './shape.js';

/** Neighbouring tiles, clockwise from north. Bit i of a mask is SIDES[i]. */
export const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CORNERS = [[1, -1], [1, 1], [-1, 1], [-1, -1]]; // between side i and side i+1

const LANES = { road: 2, road_4lane: 4, road_6lane: 6 };
const HALF_WIDTH = { 2: 0.29, 4: 0.365, 6: 0.425 };
export const isRoad = (key) => key in LANES;
export const laneCount = (key) => LANES[key];

const PX = 256;
const PAVED = 0.016;

/**
 * Streets that join themselves up. Each tile looks at its neighbours and draws
 * the matching straight, bend, junction or square. A road with no neighbours
 * keeps the direction the player gave it.
 */
export class Roads {
    constructor(scene, materials, { withTextures = true } = {}) {
        this.materials = materials;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.tiles = new Map();
        this.pieces = new Map();
        this.batches = [];
        this.images = withTextures ? Promise.all(['asphalt', 'paving'].map((name) => new Promise((resolve) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => resolve(null);
            image.src = new URL(`../../../textures/${name}.jpg`, import.meta.url).href;
        }))) : Promise.resolve([null, null]);
        this.images.then(([asphalt, paving]) => {
            this.asphalt = asphalt;
            this.paving = paving;
            this.pieces.clear();
            this.rebuild();
        });
        this.kerb = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.9 });
        this.normal = photo('paving-normal', { srgb: false });
        this.buildLamps();
    }

    buildLamps() {
        const b = new Builder();
        b.cyl('steel', 0.006, 0.01, 0.4, 0, 0, 0, 0x4b5457, 8);
        b.box('steel', 0.13, 0.007, 0.01, 0.06, 0.395, 0, 0x4b5457);
        b.box('lamp', 0.05, 0.007, 0.02, 0.105, 0.388, 0, 0xffffff);
        this.lampParts = b.finish().geometries;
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

    has(x, y) {
        return this.tiles.has(tileKey(x, y));
    }

    set(list) {
        this.tiles = new Map(list.map((road) => [tileKey(road.tile_x, road.tile_y), road]));
        this.rebuild();
    }

    mask(x, y) {
        return SIDES.reduce((mask, [dx, dy], i) => (this.has(x + dx, y + dy) ? mask | (1 << i) : mask), 0);
    }

    /** Mask with loose ends straightened, plus which corners are open square. */
    shape(road) {
        let mask = this.mask(road.tile_x, road.tile_y);
        if (mask === 0) {
            mask = road.rotation % 180 === 0 ? 5 : 10;
        } else if ((mask & (mask - 1)) === 0) {
            mask |= mask === 1 || mask === 4 ? 5 : 10;
        }
        let open = 0;
        CORNERS.forEach(([dx, dy], i) => {
            if (mask & (1 << i) && mask & (1 << ((i + 1) % 4)) && this.has(road.tile_x + dx, road.tile_y + dy)
                && this.has(road.tile_x + SIDES[i][0], road.tile_y + SIDES[i][1])
                && this.has(road.tile_x + SIDES[(i + 1) % 4][0], road.tile_y + SIDES[(i + 1) % 4][1])) {
                open |= 1 << i;
            }
        });
        return { mask, open };
    }

    rebuild() {
        this.batches.forEach((mesh) => { this.group.remove(mesh); mesh.dispose(); });
        this.batches = [];
        const groups = new Map();
        const lamps = [];
        this.tiles.forEach((road) => {
            const lanes = laneCount(road.model_key);
            const { mask, open } = this.shape(road);
            const id = `${lanes}:${mask}:${open}`;
            if (!groups.has(id)) {
                groups.set(id, { lanes, mask, open, at: [] });
            }
            groups.get(id).at.push(road);
            if ((road.tile_x + road.tile_y) % 2 === 0) {
                const corner = [0, 1, 2, 3].find((i) => !(open & (1 << i)) && (road.tile_x % 2 === 0 ? true : i !== 0));
                if (corner !== undefined) {
                    lamps.push({ road, corner });
                }
            }
        });

        const dummy = new THREE.Object3D();
        const batch = (geometry, material, count, place) => {
            const mesh = new THREE.InstancedMesh(geometry, material, count);
            for (let i = 0; i < count; i++) {
                place(i);
                dummy.updateMatrix();
                mesh.setMatrixAt(i, dummy.matrix);
            }
            mesh.receiveShadow = true;
            this.group.add(mesh);
            this.batches.push(mesh);
            return mesh;
        };
        groups.forEach((group) => {
            const piece = this.piece(group);
            dummy.rotation.set(0, 0, 0);
            const place = (i) => {
                const c = tileCenter(group.at[i].tile_x, group.at[i].tile_y);
                dummy.position.set(c.x, 0, c.z);
            };
            batch(piece.top, piece.material, group.at.length, place);
            if (piece.edges) {
                batch(piece.edges, this.kerb, group.at.length, place);
            }
        });
        if (lamps.length) {
            const placeLamp = (i) => {
                const { road, corner } = lamps[i];
                const c = tileCenter(road.tile_x, road.tile_y);
                const [dx, dz] = CORNERS[corner];
                dummy.position.set(c.x + dx * 0.46, PAVED, c.z + dz * 0.46);
                dummy.rotation.set(0, Math.atan2(dz, -dx), 0);
            };
            Object.entries(this.lampParts).forEach(([surface, geometry]) => {
                batch(geometry, this.materials[surface], lamps.length, placeLamp).castShadow = surface === 'steel';
            });
            batch(this.poolGeometry, this.pool, lamps.length, (i) => {
                placeLamp(i);
                const { corner } = lamps[i];
                dummy.position.x -= CORNERS[corner][0] * 0.12;
                dummy.position.z -= CORNERS[corner][1] * 0.12;
                dummy.position.y = 0.024;
            }).renderOrder = 2;
        }
    }

    piece({ lanes, mask, open }) {
        const id = `${lanes}:${mask}:${open}`;
        if (this.pieces.has(id)) {
            return this.pieces.get(id);
        }
        const hw = HALF_WIDTH[lanes];
        const arm = (i) => Boolean(mask & (1 << i));

        // Raised pavement: the four corners, and any side with no road beyond.
        const slabs = [];
        CORNERS.forEach(([dx, dz], i) => {
            if (!(open & (1 << i))) {
                slabs.push([dx > 0 ? hw : -0.5, dz > 0 ? hw : -0.5, dx > 0 ? 0.5 : -hw, dz > 0 ? 0.5 : -hw]);
            }
        });
        SIDES.forEach(([dx, dz], i) => {
            if (!arm(i)) {
                slabs.push(dx === 0 ? [-hw, dz > 0 ? hw : -0.5, hw, dz > 0 ? 0.5 : -hw] : [dx > 0 ? hw : -0.5, -hw, dx > 0 ? 0.5 : -hw, hw]);
            }
        });

        const top = [];
        const edges = [];
        const flat = (x1, z1, x2, z2, y) => top.push(x1, y, z1, x1, y, z2, x2, y, z2, x1, y, z1, x2, y, z2, x2, y, z1);
        flat(-0.5, -0.5, 0.5, 0.5, 0.009);
        slabs.forEach(([x1, z1, x2, z2]) => {
            flat(x1, z1, x2, z2, PAVED + 0.009);
            const y = PAVED + 0.009;
            const wall = (ax, az, bx, bz) => edges.push(ax, 0, az, bx, 0, bz, bx, y, bz, ax, 0, az, bx, y, bz, ax, y, az);
            wall(x1, z2, x2, z2);
            wall(x2, z1, x1, z1);
            wall(x2, z2, x2, z1);
            wall(x1, z1, x1, z2);
        });
        const build = (points) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(
                Array.from({ length: points.length / 3 }, (_, i) => [points[i * 3] + 0.5, 0.5 - points[i * 3 + 2]]).flat(), 2));
            geometry.computeVertexNormals();
            return geometry;
        };

        const map = canvasTexture(PX, PX, (ctx) => this.paint(ctx, { hw, lanes, mask, open, arm }), { repeat: false });
        map.anisotropy = 8;
        const piece = {
            top: build(top),
            edges: slabs.length ? build(edges) : null,
            material: new THREE.MeshStandardMaterial({ map, roughness: 0.88, envMapIntensity: 0.6 }),
        };
        this.pieces.set(id, piece);
        return piece;
    }

    paint(ctx, { hw, lanes, mask, open, arm }) {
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
        const p = (v) => (v + 0.5) * PX;
        const rect = (x1, z1, x2, z2) => ctx.fillRect(p(Math.min(x1, x2)), p(Math.min(z1, z2)), Math.abs(x2 - x1) * PX, Math.abs(z2 - z1) * PX);

        fill(this.paving, '#a39d92', 2, 'rgba(235,230,220,.22)');
        ctx.save();
        ctx.beginPath();
        ctx.rect(p(-hw), p(-hw), hw * 2 * PX, hw * 2 * PX);
        SIDES.forEach(([dx, dz], i) => {
            if (arm(i)) {
                ctx.rect(p(dx ? Math.min(dx * hw, dx * 0.5) : -hw), p(dz ? Math.min(dz * hw, dz * 0.5) : -hw),
                    (dx ? 0.5 - hw : hw * 2) * PX, (dz ? 0.5 - hw : hw * 2) * PX);
            }
        });
        CORNERS.forEach(([dx, dz], i) => {
            if (open & (1 << i)) {
                ctx.rect(p(dx > 0 ? hw : -0.5), p(dz > 0 ? hw : -0.5), (0.5 - hw) * PX, (0.5 - hw) * PX);
            }
        });
        ctx.clip();
        fill(this.asphalt, '#4a4d4f', 1, 'rgba(24,26,28,.12)');
        for (let i = 0; i < 70; i++) { // tar patches and wear
            ctx.fillStyle = seededRandom(i, 4, 2) > 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,255,255,.03)';
            ctx.fillRect(seededRandom(i, 1, 2) * PX, seededRandom(i, 2, 2) * PX, 4 + seededRandom(i, 3, 2) * 22, 3 + seededRandom(i, 5, 2) * 14);
        }
        ctx.restore();
        if (open) {
            return;
        }

        const white = 'rgba(238,236,226,.88)';
        const yellow = 'rgba(236,184,64,.9)';
        const arms = [0, 1, 2, 3].filter(arm);
        const junction = arms.length > 2;
        const bend = arms.length === 2 && (arms[1] - arms[0]) % 2 === 1;

        if (bend) {
            const [dx, dz] = [SIDES[arms[0]][0] + SIDES[arms[1]][0], SIDES[arms[0]][1] + SIDES[arms[1]][1]];
            const arc = (radius, colour, width, dash) => {
                ctx.strokeStyle = colour;
                ctx.lineWidth = width;
                ctx.setLineDash(dash);
                ctx.beginPath();
                ctx.arc(p(dx * 0.5), p(dz * 0.5), radius * PX, 0, Math.PI * 2);
                ctx.stroke();
            };
            ctx.save();
            ctx.beginPath();
            ctx.rect(dx > 0 ? p(-hw) : 0, dz > 0 ? p(-hw) : 0, (hw + 0.5) * PX, (hw + 0.5) * PX);
            ctx.clip();
            arc(0.5, lanes === 2 ? white : yellow, 4, lanes === 2 ? [22, 16] : []);
            for (let lane = 1; lane < lanes / 2; lane++) {
                const gap = (hw / (lanes / 2)) * lane;
                arc(0.5 - gap, white, 3, [16, 14]);
                arc(0.5 + gap, white, 3, [16, 14]);
            }
            ctx.restore();
            return;
        }

        arms.forEach((i) => {
            const [dx, dz] = SIDES[i];
            const start = junction ? hw + 0.02 : 0;
            // "along" runs outward from the middle, "across" is to its side.
            const mark = (a1, a2, c, width, colour) => {
                ctx.fillStyle = colour;
                if (dx) {
                    rect(dx * a1, c - width / 2, dx * a2, c + width / 2);
                } else {
                    rect(c - width / 2, dz * a1, c + width / 2, dz * a2);
                }
            };
            if (junction) {
                const bars = Math.round(hw * 2 / 0.075);
                for (let bar = 0; bar < bars; bar++) {
                    mark(hw - 0.055, hw + 0.03, -hw + (bar + 0.5) * (hw * 2 / bars), 0.036, white);
                }
                return;
            }
            if (lanes === 2) {
                [0.03, 0.2, 0.37].forEach((a) => mark(a, a + 0.1, 0, 0.016, white));
            } else {
                mark(start, 0.5, -0.012, 0.01, yellow);
                mark(start, 0.5, 0.012, 0.01, yellow);
                for (let lane = 1; lane < lanes / 2; lane++) {
                    const gap = (hw / (lanes / 2)) * lane;
                    [0.03, 0.28].forEach((a) => [-gap, gap].forEach((c) => mark(a, a + 0.12, c, 0.011, white)));
                }
            }
            [-hw + 0.022, hw - 0.022].forEach((c) => mark(start, 0.5, c, 0.008, 'rgba(238,236,226,.55)'));
        });
    }
}
