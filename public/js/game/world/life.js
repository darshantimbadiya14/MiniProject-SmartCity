import * as THREE from 'three';
import { Builder } from './builder.js';
import { SIDES, laneCount } from './roads.js';
import { tileCenter } from './shape.js';

const dummy = new THREE.Object3D();
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const CLOTHES = [0xb8443a, 0x2f6f8f, 0xe0a13c, 0x4f7a4a, 0x7a4f86, 0xe7e1d3, 0x33424d, 0xd9772e];

function wheels(b, x, z, r = 0.021) {
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => b.cyl('paint', r, r, 0.014, sx * x, r - 0.007, sz * z, 0x1b1e20, 10, { rz: Math.PI / 2 }));
}

/** Vehicles point along +z. "body" is the part that takes a paint colour. */
const VEHICLES = {
    car(b, body) {
        body.box('paint', 0.092, 0.034, 0.2, 0, 0.018, 0).box('paint', 0.08, 0.012, 0.09, 0, 0.082, -0.012);
        b.box('glass', 0.08, 0.032, 0.115, 0, 0.051, -0.01, 0x55666f);
        b.box('lamp', 0.022, 0.011, 0.004, -0.03, 0.034, 0.1).box('lamp', 0.022, 0.011, 0.004, 0.03, 0.034, 0.1);
        b.box('paint', 0.022, 0.01, 0.004, -0.032, 0.036, -0.1, 0xc22f22).box('paint', 0.022, 0.01, 0.004, 0.032, 0.036, -0.1, 0xc22f22);
        wheels(b, 0.042, 0.062);
    },
    rickshaw(b, body) {
        body.box('paint', 0.072, 0.035, 0.12, 0, 0.018, -0.01);
        b.box('paint', 0.074, 0.02, 0.1, 0, 0.1, -0.022, 0xe9b824).box('paint', 0.05, 0.03, 0.04, 0, 0.02, 0.06, 0x2f7a4a);
        b.box('glass', 0.06, 0.042, 0.004, 0, 0.054, 0.05, 0x7d929b).box('paint', 0.07, 0.05, 0.006, 0, 0.052, -0.068, 0x23282a);
        [[-1, 0.046], [1, 0.046], [-1, -0.02], [1, -0.02]].forEach(([s, z]) => b.box('paint', 0.005, 0.05, 0.005, s * 0.033, 0.052, z, 0x23282a));
        b.box('lamp', 0.016, 0.012, 0.004, 0, 0.034, 0.081);
        b.cyl('paint', 0.017, 0.017, 0.01, 0, 0.012, 0.064, 0x1b1e20, 10, { rz: Math.PI / 2 });
        [-0.036, 0.036].forEach((x) => b.cyl('paint', 0.017, 0.017, 0.01, x, 0.012, -0.045, 0x1b1e20, 10, { rz: Math.PI / 2 }));
    },
    bus(b, body) {
        body.box('paint', 0.1, 0.045, 0.34, 0, 0.022, 0).box('paint', 0.1, 0.022, 0.34, 0, 0.108, 0);
        b.box('window', 0.099, 0.042, 0.336, 0, 0.067, 0).box('paint', 0.102, 0.006, 0.342, 0, 0.05, 0, 0xf4efe4);
        b.box('lamp', 0.02, 0.012, 0.004, -0.034, 0.036, 0.171).box('lamp', 0.02, 0.012, 0.004, 0.034, 0.036, 0.171);
        wheels(b, 0.045, 0.1, 0.024);
    },
};
const PAINTS = { car: [0xf2f1ec, 0xc9ced1, 0x2d3438, 0x9c2f2a, 0x2f5f8f, 0xd9a441, 0x6e7f58], rickshaw: [0x2f7a4a], bus: [0xb8382c, 0x2a6f9c] };

function personParts() {
    const b = new Builder();
    b.box('paint', 0.022, 0.045, 0.014, 0, 0, 0, 0x2f3a44).ball('paint', 0.0125, 0, 0.1, 0, 0x8d5a3b).box('paint', 0.024, 0.008, 0.02, 0, 0.106, -0.003, 0x1c1714);
    const shirt = new Builder();
    shirt.box('paint', 0.03, 0.043, 0.018, 0, 0.045, 0);
    return [b.finish().geometries, shirt.finish().geometries];
}

/** A crowd of one kind of thing that travels along the streets. */
class Travellers {
    constructor(scene, materials, plain, painted, max, options) {
        this.items = [];
        this.max = max;
        this.options = options;
        this.painted = [];
        this.meshes = [];
        [[plain, false], [painted, true]].forEach(([geometries, colour]) => Object.entries(geometries).forEach(([surface, geometry]) => {
            const mesh = new THREE.InstancedMesh(geometry, materials[surface], max);
            mesh.count = 0;
            mesh.frustumCulled = false;
            scene.add(mesh);
            this.meshes.push(mesh);
            if (colour) {
                this.painted.push(mesh);
            }
        }));
    }

    resize(count, roads) {
        const wanted = Math.min(this.max, count);
        while (this.items.length > wanted) {
            this.items.pop();
        }
        while (this.items.length < wanted) {
            const item = { lane: Math.random(), pace: 0.8 + Math.random() * 0.45, size: this.options.size?.() ?? 1, slow: 1, colour: new THREE.Color(pick(this.options.colours)) };
            this.spawn(item, roads);
            this.items.push(item);
        }
        this.items.forEach((item, i) => {
            this.painted.forEach((mesh) => mesh.setColorAt(i, item.colour));
            if (!roads.has(item.x, item.y)) {
                this.spawn(item, roads);
            }
        });
        this.painted.forEach((mesh) => { if (mesh.instanceColor) { mesh.instanceColor.needsUpdate = true; } });
        this.meshes.forEach((mesh) => { mesh.count = this.items.length; });
    }

    spawn(item, roads) {
        const road = pick([...roads.tiles.values()]);
        item.x = road.tile_x;
        item.y = road.tile_y;
        item.lanes = laneCount(road.model_key);
        item.t = Math.random();
        item.from = pick(this.exits(item, roads));
        this.route(item, roads);
    }

    exits(item, roads) {
        const open = [0, 1, 2, 3].filter((i) => roads.has(item.x + SIDES[i][0], item.y + SIDES[i][1]));
        return open.length ? open : [0];
    }

    route(item, roads) {
        const ways = this.exits(item, roads);
        const onward = ways.filter((i) => i !== item.from);
        const straight = (item.from + 2) % 4;
        item.to = onward.includes(straight) && Math.random() < 0.6 ? straight : pick(onward.length ? onward : [item.from]);
        const road = roads.tiles.get(item.x + ',' + item.y);
        item.lanes = laneCount(road.model_key);
    }

    /** Position and heading along the current tile, keeping to the left. */
    locate(item) {
        const centre = tileCenter(item.x, item.y);
        const offset = this.options.offset(item);
        const [fx, fz] = SIDES[item.from];
        const [tx, tz] = SIDES[item.to];
        // Heading in is away from "from"; heading out is toward "to".
        const start = [fx * 0.5 - fz * offset, fz * 0.5 + fx * offset];
        const end = [tx * 0.5 + tz * offset, tz * 0.5 - tx * offset];
        const uTurn = item.from === item.to;
        const mid = uTurn ? [-fx * 0.12, -fz * 0.12]
            : item.to === (item.from + 2) % 4 ? [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
                : [fx === 0 ? start[0] : end[0], fz === 0 ? start[1] : end[1]];
        const t = item.t;
        const k = 1 - t;
        return {
            x: centre.x + k * k * start[0] + 2 * k * t * mid[0] + t * t * end[0],
            z: centre.z + k * k * start[1] + 2 * k * t * mid[1] + t * t * end[1],
            dx: 2 * k * (mid[0] - start[0]) + 2 * t * (end[0] - mid[0]),
            dz: 2 * k * (mid[1] - start[1]) + 2 * t * (end[1] - mid[1]),
        };
    }

    update(delta, roads, time) {
        this.items.forEach((item, i) => {
            // Ease off behind whatever is ahead on the same stretch.
            const blocked = this.options.queue && this.items.some((other) => other !== item && other.x === item.x && other.y === item.y
                && other.from === item.from && Math.abs(other.lane - item.lane) < 0.5 && other.t > item.t && other.t - item.t < 0.34);
            item.slow += ((blocked ? 0.15 : 1) - item.slow) * Math.min(1, delta * 5);
            const speed = this.options.speed * item.pace * item.slow * (item.to === (item.from + 2) % 4 ? 1 : 0.75);
            item.t += delta * speed;
            if (item.t >= 1) {
                item.t -= 1;
                const [dx, dy] = SIDES[item.to];
                if (roads.has(item.x + dx, item.y + dy)) {
                    item.x += dx;
                    item.y += dy;
                    item.from = (item.to + 2) % 4;
                    this.route(item, roads);
                } else {
                    this.spawn(item, roads);
                }
            }
            const at = this.locate(item);
            const bob = this.options.bob ? Math.abs(Math.sin(time * 7 * item.pace + i)) * 0.004 : 0;
            const angle = Math.atan2(at.dx, at.dz);
            dummy.position.set(at.x, this.options.height + bob, at.z);
            dummy.rotation.set(0, angle, 0);
            dummy.scale.setScalar(item.size);
            dummy.updateMatrix();
            this.meshes.forEach((mesh) => mesh.setMatrixAt(i, dummy.matrix));
        });
        this.meshes.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
    }
}

const puffShader = {
    vertexShader: `
        attribute float size; attribute vec4 tint; uniform float uScale; varying vec4 vTint;
        void main() {
            vTint = tint;
            vec4 view = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = size * uScale / -view.z;
            gl_Position = projectionMatrix * view;
        }`,
    fragmentShader: `
        varying vec4 vTint;
        void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float soft = smoothstep(1.0, 0.1, d);
            gl_FragColor = vec4(vTint.rgb * (1.08 - 0.3 * gl_PointCoord.y), vTint.a * soft * soft);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
};

/** Smoke from chimneys and dust from building sites. */
class Puffs {
    constructor(scene, max) {
        this.max = max;
        this.items = [];
        this.geometry = new THREE.BufferGeometry();
        this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3));
        this.geometry.setAttribute('size', new THREE.BufferAttribute(new Float32Array(max), 1));
        this.geometry.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(max * 4), 4));
        this.uniforms = { uScale: { value: 600 } };
        this.points = new THREE.Points(this.geometry, new THREE.ShaderMaterial({ ...puffShader, uniforms: this.uniforms, transparent: true, depthWrite: false }));
        this.points.frustumCulled = false;
        scene.add(this.points);
    }

    emit(puff) {
        if (this.items.length < this.max) {
            this.items.push({ age: 0, ...puff });
        }
    }

    update(delta, light) {
        const { position, size, tint } = this.geometry.attributes;
        this.items = this.items.filter((p) => (p.age += delta) < p.life);
        this.items.forEach((p, i) => {
            const t = p.age / p.life;
            p.x += p.vx * delta;
            p.y += p.vy * delta;
            p.z += p.vz * delta;
            p.vx *= 1 - delta * p.drag;
            p.vz *= 1 - delta * p.drag;
            position.setXYZ(i, p.x, p.y, p.z);
            size.setX(i, p.size * (0.4 + t * 1.6));
            tint.setXYZW(i, p.r * light, p.g * light, p.b * light, p.alpha * Math.min(1, t * 6) * (1 - t));
        });
        this.geometry.setDrawRange(0, this.items.length);
        position.needsUpdate = size.needsUpdate = tint.needsUpdate = true;
    }
}

/** Everything that moves once a city has people in it. */
export class Life {
    constructor(scene, materials, detail) {
        this.roads = null;
        this.detail = detail;
        const lane = (item) => {
            const half = item.lanes === 2 ? 1 : item.lanes / 2;
            const width = { 2: 0.29, 4: 0.365, 6: 0.425 }[item.lanes];
            return width * ((Math.floor(item.lane * half) + 0.5) / half);
        };
        this.traffic = Object.entries(VEHICLES).map(([name, make]) => {
            const plain = new Builder();
            const body = new Builder();
            make(plain, body);
            const crowd = new Travellers(scene, materials, plain.finish().geometries, body.finish().geometries, { car: 34, rickshaw: 12, bus: 6 }[name],
                { colours: PAINTS[name], speed: { car: 0.62, rickshaw: 0.5, bus: 0.45 }[name], offset: lane, height: 0.01, queue: true });
            crowd.share = { car: 1, rickshaw: 0.35, bus: 0.12 }[name];
            return crowd;
        });
        this.people = new Travellers(scene, materials, ...personParts(), 90, {
            colours: CLOTHES, speed: 0.1, height: 0.025, bob: true, size: () => 0.85 + Math.random() * 0.25,
            offset: (item) => (item.lane > 0.5 ? 1 : -1) * ({ 2: 0.36, 4: 0.415, 6: 0.455 }[item.lanes] + (item.lane % 0.5) * 0.1),
        });
        this.puffs = new Puffs(scene, 260);
        this.chimneys = [];
        this.smokeClock = 0;
    }

    setCity(roads, population, chimneys) {
        this.roads = roads;
        this.chimneys = chimneys;
        const usable = roads.tiles.size > 1;
        const cars = usable ? Math.min(roads.tiles.size * 1.1, 2 + population / 14) * this.detail : 0;
        this.traffic.forEach((crowd) => crowd.resize(Math.round(cars * crowd.share), roads));
        this.people.resize(usable ? Math.round(Math.min(roads.tiles.size * 3, population / 4) * this.detail) : 0, roads);
    }

    dust(x, z, w, d, amount = 26) {
        for (let i = 0; i < amount; i++) {
            const a = (i / amount) * Math.PI * 2;
            const shade = 0.62 + Math.random() * 0.16;
            this.puffs.emit({
                x: x + Math.cos(a) * w * 0.42, y: 0.05, z: z + Math.sin(a) * d * 0.42, vx: Math.cos(a) * (0.5 + Math.random() * 0.5),
                vy: 0.12 + Math.random() * 0.3, vz: Math.sin(a) * (0.5 + Math.random() * 0.5), drag: 2.4, life: 0.7 + Math.random() * 0.6,
                size: 0.34, r: shade, g: shade * 0.92, b: shade * 0.78, alpha: 0.5,
            });
        }
    }

    update(delta, time, light) {
        if (this.roads?.tiles.size > 1) {
            this.traffic.forEach((crowd) => crowd.update(delta, this.roads, time));
            this.people.update(delta, this.roads, time);
        }
        this.smokeClock += delta;
        if (this.smokeClock > 0.22) {
            this.smokeClock = 0;
            this.chimneys.slice(0, 24).forEach(([x, y, z]) => {
                const shade = 0.72 + Math.random() * 0.14;
                this.puffs.emit({ x, y, z, vx: 0.1 + Math.random() * 0.05, vy: 0.2 + Math.random() * 0.06, vz: -0.03, drag: 0, life: 3 + Math.random(), size: 0.17, r: shade, g: shade, b: shade, alpha: 0.42 });
            });
        }
        this.puffs.update(delta, light);
    }
}
