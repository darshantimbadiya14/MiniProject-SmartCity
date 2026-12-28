import * as THREE from 'three';
import { Traffic } from './traffic.js';
import { Crowd } from './crowd.js';
import { Fleet } from './vehicles.js';
import { People } from './people.js';
import { SIDES, isRoad, opposite } from './network.js';
import { tileCenter } from './shape.js';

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

/** How strongly a place draws people and cars, per level. */
const PULL = { house: 6, apartment: 16, shop: 14, cafe: 10, office: 20, factory: 14, school: 12, hospital: 14, police: 5, park: 6, stadium: 24 };

/** Everything that moves once a city has people in it. */
export class Life {
    constructor(scene, uniforms, detail) {
        this.most = { cars: Math.round(60 + detail * 160), people: Math.round(50 + detail * 150) };
        this.traffic = new Traffic();
        this.crowd = new Crowd();
        this.fleet = new Fleet(scene, uniforms, this.most.cars);
        this.people = new People(scene, this.most.people);
        this.puffs = new Puffs(scene, 320);
        this.chimneys = [];
        this.smokeClock = 0;
        this.lightClock = 0;
        this.gatherClock = 0;
    }

    setNight(amount) {
        this.fleet.setNight(amount);
    }

    /** Takes in the streets, what stands beside them and how busy they are. */
    setCity(roads, records, population, chimneys, loads = {}) {
        this.chimneys = chimneys;
        this.roads = roads;
        const { network } = roads;
        if (network !== this.network || records.length !== this.known) {
            this.network = network;
            this.known = records.length;
            const { places, doors } = streetLife(network, records);
            this.traffic.setNetwork(network, places, loads);
            this.crowd.setNetwork(network, doors);
        }
        this.traffic.loads = loads;
        this.loads = loads;
        this.population = population;
        this.gather();
        roads.showSignals(this.traffic);
    }

    /**
     * Fills the streets as full as the server says they are. In a large city only the
     * part around the camera is peopled, so that no street in view stands empty.
     */
    gather() {
        const { network, loads } = this;
        if (!network) {
            return;
        }
        let list = network.list;
        let share = 1;
        if (list.length > 130 && this.view) {
            const { x, z, reach } = this.view;
            const near = (at, extra = 0) => Math.hypot(at.x - x, at.z - z) < reach + extra;
            const around = list.filter((node) => near(node.centre));
            if (around.length > 8) {
                this.traffic.cars.filter((car) => !near(car, 5)).forEach((car) => this.traffic.remove(car));
                this.crowd.people = this.crowd.people.filter((person) => near(person, 5));
                share = around.length / list.length;
                list = around;
            }
        }
        this.traffic.around = this.crowd.around = share < 1 ? list : null;
        const population = this.population * share;
        const usable = network.list.length > 1;
        const busy = list.reduce((sum, node) => sum + Math.min(1.3, (loads[node.key] || 0) / 100) * node.lanes * 0.55, 0);
        const cars = Math.min(this.most.cars, list.length * 1.7, busy * 1.25 + list.length * 0.35 + population / 30 + 1);
        this.traffic.resize(usable ? Math.round(cars) : 0);
        this.crowd.resize(usable ? Math.round(Math.min(this.most.people, list.length * 3, 2 + population / 4)) : 0);
    }

    dust(x, z, w, d, amount = 26, y = 0.05) {
        for (let i = 0; i < amount; i++) {
            const a = (i / amount) * Math.PI * 2;
            const shade = 0.62 + Math.random() * 0.16;
            this.puffs.emit({
                x: x + Math.cos(a) * w * 0.42, y, z: z + Math.sin(a) * d * 0.42, vx: Math.cos(a) * (0.5 + Math.random() * 0.5),
                vy: 0.12 + Math.random() * 0.3, vz: Math.sin(a) * (0.5 + Math.random() * 0.5), drag: 2.4, life: 0.7 + Math.random() * 0.6,
                size: 0.34, r: shade, g: shade * 0.92, b: shade * 0.78, alpha: 0.5,
            });
        }
    }

    update(delta, time, light, camera, target) {
        this.gatherClock += delta;
        if (this.gatherClock > 0.8) {
            this.gatherClock = 0;
            const reach = Math.min(34, Math.max(12, camera.position.distanceTo(target) * 0.75));
            const { view } = this;
            if (!view || Math.hypot(view.x - target.x, view.z - target.z) > 2 || Math.abs(view.reach - reach) > 2) {
                this.view = { x: target.x, z: target.z, reach };
                this.gather();
            }
        }
        this.traffic.update(delta);
        this.crowd.update(delta);
        this.fleet.draw(this.traffic.cars, this.traffic.between, camera);
        this.people.draw(this.crowd.people, time, camera);
        this.lightClock += delta;
        if (this.lightClock > 0.15 && this.roads) {
            this.lightClock = 0;
            this.roads.showSignals(this.traffic);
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

/** Where cars are bound for, and which doors people can use from which pavement. */
function streetLife(network, records) {
    const places = [];
    const doors = new Map();
    records.forEach((record) => {
        if (isRoad(record.model_key)) {
            return;
        }
        const nodes = new Set();
        const front = [2, 1, 0, 3][record.rotation / 90];
        const open = record.model_key === 'park';
        record.tiles.forEach((tile) => {
            const centre = tileCenter(tile.x, tile.y);
            SIDES.forEach(([dx, dz], side) => {
                const node = network.at(tile.x + dx, tile.y + dz);
                if (!node) {
                    return;
                }
                nodes.add(node);
                if (side === front || open) {
                    const inside = open ? 0 : 0.2;
                    doors.set(node.x + ',' + node.y + ',' + opposite(side), {
                        kind: open ? 'park' : 'building', x: centre.x + dx * 0.47, z: centre.z + dz * 0.47, inX: centre.x + dx * inside, inZ: centre.z + dz * inside,
                    });
                }
            });
        });
        places.push({ nodes: [...nodes], weight: (PULL[record.model_key] || 8) * record.level });
    });
    return { places, doors };
}
