import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createMaterials, texturesReady } from './materials.js';
import { Sky } from './sky.js';
import { Terrain } from './terrain.js';
import { CityModel } from './city.js';
import { Life } from './life.js';
import { GRID_SIZE, footprintCenter, footprintSize, tileCenter } from './shape.js';
import { isRoad } from './roads.js';

export const QUALITY = {
    low: { pixels: 0.8, detail: 0.45, shadows: 1024, effects: false },
    medium: { pixels: 1, detail: 0.8, shadows: 2048, effects: false },
    high: { pixels: 2, detail: 1, shadows: 4096, effects: true },
};

/** Real seconds for one full day when the clock is running. */
const DAY_LENGTH = 600;
const PAN_KEYS = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

/** The 3D world: camera, light, land and city. Knows nothing about the rules. */
export class Engine {
    constructor(container, { quality = 'medium', hour = 10, running = false, still = false } = {}) {
        this.container = container;
        this.settings = QUALITY[quality] || QUALITY.medium;
        this.hour = hour;
        this.running = running;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.uniforms = { uTime: { value: 0 } };
        this.pixelScale = 1;
        this.listeners = {};

        this.renderer = new THREE.WebGLRenderer({ antialias: !this.settings.effects, powerPreference: 'high-performance', preserveDrawingBuffer: still });
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.shadowMap.autoUpdate = false; // redrawn only when something moves
        this.renderer.domElement.setAttribute('aria-label', 'Your city, seen from above');
        container.prepend(this.renderer.domElement);

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(38, 1, 0.3, 420);
        this.camera.position.set(11, 11.5, 14.5);
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        Object.assign(this.controls, {
            enableDamping: true, dampingFactor: 0.09, rotateSpeed: 0.55, zoomSpeed: 0.9, zoomToCursor: true, screenSpacePanning: false,
            minPolarAngle: 0.12, maxPolarAngle: 1.42, minDistance: 3.2, maxDistance: 46,
        });
        this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

        this.materials = createMaterials(this.uniforms);
        this.sky = new Sky(this.scene, this.renderer, this.uniforms);
        this.sky.sun.shadow.mapSize.set(this.settings.shadows, this.settings.shadows);
        this.terrain = new Terrain(this.scene, this.materials, this.uniforms, this.settings.detail);
        this.city = new CityModel(this.scene, this.materials);
        this.life = new Life(this.scene, this.materials, this.settings.detail);
        this.buildCursors();

        this.keys = new Set();
        window.addEventListener('keydown', (event) => {
            const typing = event.target.closest?.('input, textarea, select, [contenteditable], dialog');
            if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey && PAN_KEYS[event.key.toLowerCase()]) {
                this.keys.add(event.key.toLowerCase());
                if (event.key.startsWith('Arrow')) {
                    event.preventDefault();
                }
            }
        });
        window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
        window.addEventListener('blur', () => this.keys.clear());

        this.raycaster = new THREE.Raycaster();
        this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        new ResizeObserver(() => this.resize()).observe(container);
        this.resize();
        this.ready = Promise.all([texturesReady(), this.city.roads.images, this.settings.effects ? this.enableEffects() : null]).then(() => {
            this.shadowsDirty = true;
        });
        this.setHour(hour);
        this.clock = performance.now();
        if (!still) {
            this.renderer.setAnimationLoop(() => this.frame());
        }
    }

    on(name, handler) {
        (this.listeners[name] ||= []).push(handler);
    }

    emit(name, value) {
        (this.listeners[name] || []).forEach((handler) => handler(value));
    }

    async enableEffects() {
        const load = (path) => import(`three/addons/postprocessing/${path}.js`);
        const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all(
            ['EffectComposer', 'RenderPass', 'GTAOPass', 'UnrealBloomPass', 'OutputPass'].map(load));
        const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
        this.composer = new EffectComposer(this.renderer, target);
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.occlusion = new GTAOPass(this.scene, this.camera, 1, 1);
        this.occlusion.updateGtaoMaterial({ radius: 0.28, distanceExponent: 1.4, thickness: 0.6, scale: 1.1, samples: 12 });
        this.occlusion.blendIntensity = 0.85;
        this.composer.addPass(this.occlusion);
        this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.5, 1);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
        this.resize();
    }

    resize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!width || !height) {
            return;
        }
        const ratio = Math.min(window.devicePixelRatio || 1, this.settings.pixels) * this.pixelScale;
        this.camera.aspect = width / height;
        this.camera.fov = width < height ? 52 : 38;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(width, height);
        this.composer?.setPixelRatio(ratio);
        this.composer?.setSize(width, height);
        this.life.puffs.uniforms.uScale.value = (height * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    }

    setHour(hour) {
        this.hour = ((hour % 24) + 24) % 24;
        if (this.sky.setHour(this.hour)) {
            this.shadowsDirty = true;
        }
        const night = this.sky.night;
        if (night !== this.lastNight) {
            this.lastNight = night;
            this.materials.setNight(night);
            this.city.roads.setNight(night);
            if (this.bloom) {
                this.bloom.strength = 0.12 + night * 0.4;
            }
        }
    }

    /** Glides the clock to an hour, always moving forward through the day. */
    glideTo(hour) {
        this.glide = this.reducedMotion ? null : { from: this.hour, by: (hour - this.hour + 24) % 24, age: 0 };
        if (!this.glide) {
            this.setHour(hour);
        }
    }

    frame() {
        const now = performance.now();
        const delta = Math.min(0.1, (now - this.clock) / 1000);
        this.clock = now;
        this.measure(delta);
        this.advance(delta);
        this.render();
    }

    advance(delta) {
        this.uniforms.uTime.value += this.reducedMotion ? 0 : delta;
        const time = this.uniforms.uTime.value;

        if (this.glide) {
            this.glide.age += delta;
            const t = Math.min(1, this.glide.age / 2.2);
            this.setHour(this.glide.from + this.glide.by * (t * t * (3 - 2 * t)));
            this.glide = t < 1 ? this.glide : null;
        } else if (this.running) {
            // Nights pass faster than days.
            this.setHour(this.hour + (delta * 24 / DAY_LENGTH) * (1 + this.sky.night * 1.5));
        }

        this.pan(delta);
        this.controls.update();
        this.controls.target.y = 0;

        const building = this.city.update(delta);
        const falling = this.terrain.update(delta, time);
        if (building || falling) {
            this.shadowsDirty = true;
        }
        if (building && !this.city.moving.length) {
            this.refreshLife();
        }
        this.life.update(this.reducedMotion ? 0 : delta, time, 0.25 + (1 - this.sky.night) * 0.75);
        if (this.selection.visible) {
            this.selection.material.opacity = 0.7 + Math.sin(performance.now() / 250) * 0.2;
        }
        const wanted = this.planning ? 1 : 0;
        this.planLevel += (wanted - this.planLevel) * Math.min(1, delta * 7);
        this.grid.material.opacity = this.planLevel * 0.28;
        this.grid.visible = this.planLevel > 0.01;
        this.terrain.borderMaterial.opacity = 0.3 + this.planLevel * 0.55;
    }

    render() {
        this.sky.refreshReflections();
        if (this.shadowsDirty) {
            this.renderer.shadowMap.needsUpdate = true;
            this.shadowsDirty = false;
        }
        if (this.composer) {
            this.composer.render();
        } else {
            this.renderer.render(this.scene, this.camera);
        }
        this.emit('frame');
    }

    /** Drops resolution a step whenever the computer cannot keep up. */
    measure(delta) {
        this.samples = (this.samples || 0) + 1;
        this.sampled = (this.sampled || 0) + delta;
        if (this.sampled < 2) {
            return;
        }
        this.fps = this.samples / this.sampled;
        this.samples = this.sampled = 0;
        this.measured = (this.measured || 0) + 1;
        if (this.measured > 1 && this.fps < 27 && this.pixelScale > 0.6 && document.visibilityState === 'visible') {
            this.pixelScale -= 0.15;
            this.resize();
        }
    }

    pan(delta) {
        const { target } = this.controls;
        const forward = new THREE.Vector3().subVectors(target, this.camera.position).setY(0).normalize();
        const move = new THREE.Vector3();
        this.keys.forEach((key) => {
            const [side, back] = PAN_KEYS[key];
            move.addScaledVector(forward, -back).add(new THREE.Vector3(-forward.z, 0, forward.x).multiplyScalar(side));
        });
        if (move.lengthSq() > 0) {
            this.shift(move.normalize().multiplyScalar(delta * this.camera.position.distanceTo(target) * 0.75));
        }
        // Keep the city in reach.
        const limit = 15;
        const over = new THREE.Vector3(THREE.MathUtils.clamp(target.x, -limit, limit) - target.x, 0, THREE.MathUtils.clamp(target.z, -limit, limit) - target.z);
        if (over.lengthSq() > 0) {
            this.shift(over);
        }
    }

    shift(by) {
        this.controls.target.add(by);
        this.camera.position.add(by);
    }

    zoom(factor) {
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance));
        this.camera.position.copy(this.controls.target).add(offset);
    }

    turn(radians) {
        const offset = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), radians);
        this.camera.position.copy(this.controls.target).add(offset);
    }

    /** Frames the land the player owns. */
    frameCity() {
        const tiles = [...this.terrain.owned].map((key) => tileCenter(...key.split(',').map(Number)));
        if (!tiles.length) {
            return;
        }
        const xs = tiles.map((t) => t.x);
        const zs = tiles.map((t) => t.z);
        const centre = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2);
        const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 2;
        const reach = span * (this.camera.aspect < 1 ? 1.85 : 1.4) + 1.5;
        this.controls.target.copy(centre);
        this.camera.position.copy(centre).add(new THREE.Vector3(0.52, 0.6, 0.72).normalize().multiplyScalar(Math.min(reach, 40)));
        this.controls.update();
    }

    // ---- City -------------------------------------------------------------

    load(state) {
        this.population = state.city.population;
        this.terrain.setOwned(state.unlocked_tiles);
        const wanted = new Set(state.placed_buildings.map((b) => `${b.tile_x},${b.tile_y}`));
        this.city.list().filter((r) => !wanted.has(`${r.tile_x},${r.tile_y}`)).forEach((r) => this.city.remove(r.tile_x, r.tile_y, false));
        state.placed_buildings.forEach((building) => {
            const current = this.city.at(building.tile_x, building.tile_y);
            if (!current || current.level !== building.level || current.building_type_id !== building.building_type_id || current.rotation !== building.rotation) {
                this.city.add(building);
            }
        });
        this.changed();
    }

    changed() {
        this.city.sync();
        this.refreshLife();
        this.shadowsDirty = true;
    }

    refreshLife() {
        this.life.setCity(this.city.roads, this.population || 0, this.city.chimneys || []);
    }

    setPopulation(population) {
        if (population !== this.population) {
            this.population = population;
            this.refreshLife();
        }
    }

    build(buildings) {
        buildings.forEach((building) => {
            const record = this.city.add(building, !this.reducedMotion);
            const size = footprintSize(record.tile_width, record.tile_height, record.rotation);
            this.life.dust(record.centre.x, record.centre.z, size.w, size.h, buildings.length > 4 ? 6 : 26);
        });
        this.changed();
    }

    demolish(buildings) {
        buildings.forEach((building) => {
            const record = this.city.remove(building.tile_x, building.tile_y, !this.reducedMotion);
            if (record) {
                const size = footprintSize(record.tile_width, record.tile_height, record.rotation);
                this.life.dust(record.centre.x, record.centre.z, size.w, size.h, buildings.length > 4 ? 10 : 34);
            }
        });
        this.changed();
    }

    unlock(tiles) {
        this.terrain.setOwned(tiles, !this.reducedMotion);
        tiles.slice(0, 12).forEach((tile) => {
            const c = tileCenter(tile.x, tile.y);
            this.life.dust(c.x, c.z, 1, 1, 10);
        });
        this.shadowsDirty = true;
    }

    // ---- Cursors and picking ----------------------------------------------

    buildCursors() {
        const flat = (color, opacity) => {
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
            mesh.visible = false;
            mesh.renderOrder = 3;
            this.scene.add(mesh);
            return mesh;
        };
        const frame = (color) => {
            const shape = new THREE.Shape([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
            shape.holes.push(new THREE.Path([[-0.46, -0.46], [-0.46, 0.46], [0.46, 0.46], [0.46, -0.46]].map(([x, y]) => new THREE.Vector2(x, y))));
            const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
                new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
            mesh.visible = false;
            mesh.renderOrder = 4;
            this.scene.add(mesh);
            return mesh;
        };
        this.hover = frame(0xffffff);
        this.selection = frame(0xf6b93b);
        this.footprint = flat(0x63c174, 0.42);
        this.area = flat(0xf6b93b, 0.24);
        this.areaFrame = frame(0xf6b93b);
        this.path = [];
        this.grid = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, 0xffffff, 0xffffff);
        Object.assign(this.grid.material, { transparent: true, opacity: 0, depthWrite: false });
        this.grid.position.y = 0.024;
        this.scene.add(this.grid);
        this.planning = false;
        this.planLevel = 0;
    }

    place(mesh, x, y, w, h, rotation, height) {
        const centre = footprintCenter(x, y, w, h, rotation);
        const size = footprintSize(w, h, rotation);
        mesh.position.set(centre.x, height, centre.z);
        mesh.scale.set(size.w, 1, size.h);
        mesh.visible = true;
    }

    showHover(tile) {
        const record = tile && this.city.at(tile.x, tile.y);
        this.hover.visible = false;
        if (record) {
            this.place(this.hover, record.tile_x, record.tile_y, record.tile_width, record.tile_height, record.rotation, 0.034);
        } else if (tile) {
            this.place(this.hover, tile.x, tile.y, 1, 1, 0, 0.034);
        }
    }

    select(tile) {
        this.selection.visible = false;
        const record = tile && this.city.at(tile.x, tile.y);
        if (record) {
            this.place(this.selection, record.tile_x, record.tile_y, record.tile_width, record.tile_height, record.rotation, 0.036);
        } else if (tile) {
            this.place(this.selection, tile.x, tile.y, 1, 1, 0, 0.036);
        }
    }

    /** The see-through building under the pointer while placing. */
    setGhost(type) {
        if (this.ghost) {
            this.scene.remove(this.ghost);
            this.ghost = null;
        }
        this.footprint.visible = false;
        this.ghostType = type;
        this.planning = Boolean(type);
        if (type && !isRoad(type.model_key)) {
            this.ghost = this.city.standalone(type.model_key, 1, this.city.ghostMaterial);
            this.ghost.visible = false;
            this.scene.add(this.ghost);
        }
    }

    moveGhost(tile, rotation, valid) {
        const type = this.ghostType;
        if (this.ghost) {
            this.ghost.visible = Boolean(tile);
        }
        this.footprint.visible = false;
        if (!tile || !type) {
            return;
        }
        this.place(this.footprint, tile.x, tile.y, type.tile_width, type.tile_height, rotation, 0.032);
        this.footprint.material.color.set(valid ? 0x63c174 : 0xe2574c);
        this.city.ghostMaterial.color.set(valid ? 0xe4f7e6 : 0xf09a90);
        if (this.ghost) {
            this.city.pose(this.ghost, { ...type, rotation, centre: footprintCenter(tile.x, tile.y, type.tile_width, type.tile_height, rotation) });
        }
    }

    showArea(rect) {
        this.area.visible = this.areaFrame.visible = false;
        if (rect) {
            const w = rect.maxX - rect.minX + 1;
            const h = rect.maxY - rect.minY + 1;
            this.place(this.area, rect.minX, rect.minY, w, h, 0, 0.033);
            this.place(this.areaFrame, rect.minX, rect.minY, w, h, 0, 0.037);
        }
    }

    /** Highlights the tiles a dragged road would cover. */
    showPath(tiles, isValid = () => true) {
        tiles.forEach((tile, i) => {
            if (!this.path[i]) {
                const mesh = this.footprint.clone();
                mesh.material = this.footprint.material.clone();
                this.scene.add(mesh);
                this.path.push(mesh);
            }
            this.place(this.path[i], tile.x, tile.y, 1, 1, 0, 0.034);
            this.path[i].scale.set(0.94, 1, 0.94);
            this.path[i].material.color.set(isValid(tile) ? 0x63c174 : 0xe2574c);
        });
        this.path.slice(tiles.length).forEach((mesh) => { mesh.visible = false; });
    }

    /** The tile under a pointer event. Off the grid it is null, or the nearest. */
    pick(event, clamp = false) {
        const box = this.renderer.domElement.getBoundingClientRect();
        const point = new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
        this.raycaster.setFromCamera(point, this.camera);
        const hit = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
        if (!hit) {
            return null;
        }
        const x = Math.floor(hit.x + GRID_SIZE / 2);
        const y = Math.floor(hit.z + GRID_SIZE / 2);
        if (clamp) {
            return { x: THREE.MathUtils.clamp(x, 0, GRID_SIZE - 1), y: THREE.MathUtils.clamp(y, 0, GRID_SIZE - 1) };
        }
        return x < 0 || y < 0 || x >= GRID_SIZE || y >= GRID_SIZE ? null : { x, y };
    }

    /** Where a tile appears on screen, for labels that float over the city. */
    project(tile, height = 0.6) {
        const c = tileCenter(tile.x, tile.y);
        const v = new THREE.Vector3(c.x, height, c.z).project(this.camera);
        return { x: (v.x * 0.5 + 0.5) * this.container.clientWidth, y: (-v.y * 0.5 + 0.5) * this.container.clientHeight };
    }
}

