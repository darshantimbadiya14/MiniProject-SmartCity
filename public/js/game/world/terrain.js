import * as THREE from 'three';
import { canvasTexture, photo } from './materials.js';
import { crownGeometry, Builder } from './builder.js';
import { shadowOnly, treePictures } from './pictures.js';
import {
    RIVER_REACH, WATER_LEVEL, isWater, meadow, riverDistance, seededRandom, smoothstep, tileAt, tileCenter, tileKey, wildHeight, woodland,
} from './shape.js';

/** The land near the camera is drawn in fine squares, and everything beyond in coarse ones. */
const NEAR = { size: 16, steps: 32 };
const FAR = { size: 64, steps: 24, reach: 3 };
const LEVELLED = 4; // tiles over which a hill eases down to city ground

const dummy = new THREE.Object3D();
const tint = new THREE.Color();
const frustum = new THREE.Frustum();
const sphere = new THREE.Sphere();
const projection = new THREE.Matrix4();

const COLOURS = Object.fromEntries(Object.entries({
    grass: 0x6c7f42, lush: 0x55703a, dry: 0x8c8a50, wood: 0x4b5f33, sand: 0xc2b184, mud: 0x74684e, lawn: 0x71844a,
}).map(([name, hex]) => [name, new THREE.Color(hex)]));

/** Instances of one thing, refilled whenever the camera has moved far enough. */
class Pool {
    constructor(scene, parts, max, { shadow = true, tinted = false } = {}) {
        this.max = max;
        this.used = 0;
        this.meshes = parts.map(([geometry, material]) => {
            const mesh = new THREE.InstancedMesh(geometry, material, max);
            mesh.castShadow = shadow;
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            mesh.count = 0;
            if (tinted) {
                mesh.setColorAt(0, tint.set(0xffffff));
            }
            scene.add(mesh);
            return mesh;
        });
    }

    add(item, size = 1, lean = 0, turn = item.turn) {
        if (this.used >= this.max) {
            return;
        }
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(lean, turn, 0);
        dummy.scale.set(item.scale * size, item.scale * size * (item.tall || 1), item.scale * size);
        dummy.updateMatrix();
        this.meshes.forEach((mesh) => {
            mesh.setMatrixAt(this.used, dummy.matrix);
            if (mesh.instanceColor) {
                mesh.setColorAt(this.used, item.colour);
            }
        });
        this.used++;
    }

    finish() {
        this.meshes.forEach((mesh) => {
            mesh.count = mesh.wanted = this.used;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) {
                mesh.instanceColor.needsUpdate = true;
            }
        });
        this.used = 0;
    }
}

/** Ground, rivers, woods and hills without end, and the land the player owns. */
export class Terrain {
    constructor(scene, materials, uniforms, detail, renderer) {
        this.scene = scene;
        this.materials = materials;
        this.detail = detail;
        this.close = 5 + detail * 7; // trees nearer the camera than this are full models
        this.reach = detail < 0.6 ? 3 : 4; // how many near squares to draw each way
        this.owned = new Set();
        this.near = new Map();
        this.far = new Map();
        this.falling = [];
        this.grass = photo('grass');
        this.rock = photo('rock');
        this.hole = { value: new THREE.Vector4(1, 1, -1, -1) };

        const ground = () => new THREE.MeshLambertMaterial({ vertexColors: true });
        this.nearMaterial = this.blend(ground());
        this.farMaterial = this.blend(ground(), true);

        this.buildWater();
        this.buildMountains();
        this.buildScatter(renderer);

        this.borderMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: 0, depthWrite: false });
        this.border = new THREE.Mesh(new THREE.BufferGeometry(), this.borderMaterial);
        this.border.renderOrder = 2;
        scene.add(this.border);
    }

    /** Multiplies the vertex colour by photographed grass, turning to rock on slopes. */
    blend(material, isFar = false) {
        material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, { tGrass: { value: this.grass }, tRock: { value: this.rock }, uHole: this.hole });
            shader.vertexShader = 'varying vec3 vGround; varying vec3 vUp;\n' + shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
            shader.fragmentShader = 'varying vec3 vGround; varying vec3 vUp; uniform sampler2D tGrass; uniform sampler2D tRock; uniform vec4 uHole;\n'
                + shader.fragmentShader.replace('#include <clipping_planes_fragment>', isFar
                    ? 'if (vGround.x > uHole.x && vGround.z > uHole.y && vGround.x < uHole.z && vGround.z < uHole.w) discard;' : '')
                    .replace('#include <color_fragment>', `
                #include <color_fragment>
                vec3 fine = texture2D(tGrass, vGround.xz * 0.42).rgb;
                vec3 broad = texture2D(tGrass, vGround.zx * 0.057 + 0.3).rgb;
                float lumaFine = dot(fine, vec3(0.3, 0.6, 0.1)); float lumaBroad = dot(broad, vec3(0.3, 0.6, 0.1));
                vec3 blade = mix(vec3(lumaFine), fine, 0.35) / 0.19;
                vec3 turf = diffuseColor.rgb * mix(vec3(1.0), blade, 0.7) * (0.5 + lumaBroad * 1.7);
                vec3 stone = texture2D(tRock, vec2(vGround.x + vGround.z * 0.3, vGround.z * 0.8 + vGround.y) * 0.11).rgb * vec3(1.0, 1.36, 2.3);
                float steep = smoothstep(0.84, 0.66, vUp.y) * step(0.0, vGround.y);
                float bed = smoothstep(-0.02, -0.3, vGround.y);
                vec3 bare = diffuseColor.rgb * 0.4 + stone * 0.8;
                diffuseColor.rgb = mix(mix(turf, bare, steep), diffuseColor.rgb * (0.7 + stone.r), bed);`);
        };
        material.customProgramCacheKey = () => (isFar ? 'ground-far' : 'ground-near');
        return material;
    }

    // ---- Ground -----------------------------------------------------------

    /**
     * Height grid for one square, with a margin so its edges are lit like its
     * neighbours'. City ground is level; hills ease down to meet it.
     */
    heights(left, top, size, steps) {
        const step = size / steps;
        const side = steps + 3;
        const heights = new Float32Array(side * side);
        const rivers = new Float32Array(side * side);
        const level = this.levelled(left - step, top - step, step, side);
        for (let row = 0; row < side; row++) {
            for (let column = 0; column < side; column++) {
                const i = row * side + column;
                const x = left + (column - 1) * step;
                const z = top + (row - 1) * step;
                const river = rivers[i] = riverDistance(x, z);
                heights[i] = this.settle(wildHeight(x, z, river), level ? level[i] : LEVELLED);
            }
        }
        return { heights, rivers, level, step, side };
    }

    settle(wild, distance) {
        if (wild < 0) {
            return distance < 0.01 ? 0 : wild; // the bank is built up under dry city land
        }
        return wild * smoothstep(0.2, LEVELLED, distance);
    }

    /** Distance from every point of a grid to dry city land, or null if there is none near. */
    levelled(left, top, step, side) {
        const size = (side - 1) * step;
        const from = tileAt(left - LEVELLED, top - LEVELLED);
        const to = tileAt(left + size + LEVELLED, top + size + LEVELLED);
        const count = (to.x - from.x + 1) * (to.y - from.y + 1);
        const tiles = [];
        const consider = (x, y) => {
            if (!isWater(x, y)) {
                tiles.push(tileCenter(x, y));
            }
        };
        if (this.owned.size < count) {
            this.owned.forEach((key) => {
                const [x, y] = key.split(',').map(Number);
                if (x >= from.x && x <= to.x && y >= from.y && y <= to.y) {
                    consider(x, y);
                }
            });
        } else {
            for (let x = from.x; x <= to.x; x++) {
                for (let y = from.y; y <= to.y; y++) {
                    if (this.owned.has(tileKey(x, y))) {
                        consider(x, y);
                    }
                }
            }
        }
        if (!tiles.length) {
            return null;
        }
        const field = new Float32Array(side * side).fill(LEVELLED);
        const reach = Math.ceil((LEVELLED + 0.5) / step);
        tiles.forEach((tile) => {
            const column = Math.round((tile.x - left) / step);
            const row = Math.round((tile.z - top) / step);
            for (let r = Math.max(0, row - reach); r <= Math.min(side - 1, row + reach); r++) {
                const dz = Math.max(0, Math.abs(top + r * step - tile.z) - 0.5);
                for (let c = Math.max(0, column - reach); c <= Math.min(side - 1, column + reach); c++) {
                    const dx = Math.max(0, Math.abs(left + c * step - tile.x) - 0.5);
                    const i = r * side + c;
                    if (dx < field[i] && dz < field[i]) {
                        field[i] = Math.min(field[i], Math.sqrt(dx * dx + dz * dz));
                    }
                }
            }
        });
        return field;
    }

    square(cx, cz, { size, steps }, material, drop) {
        const left = cx * size;
        const top = cz * size;
        const grid = this.heights(left, top, size, steps);
        const { heights, rivers, level, step, side } = grid;
        const count = (steps + 1) ** 2;
        const positions = new Float32Array(count * 3);
        const normals = new Float32Array(count * 3);
        const colours = new Float32Array(count * 3);
        let low = 0;
        let high = 0;
        for (let row = 0, at = 0; row <= steps; row++) {
            for (let column = 0; column <= steps; column++, at += 3) {
                const i = (row + 1) * side + column + 1;
                const y = heights[i];
                low = Math.min(low, y);
                high = Math.max(high, y);
                const x = left + column * step;
                const z = top + row * step;
                positions[at] = x;
                positions[at + 1] = y - drop;
                positions[at + 2] = z;
                const nx = heights[i - 1] - heights[i + 1];
                const nz = heights[i - side] - heights[i + side];
                const length = Math.sqrt(nx * nx + nz * nz + 4 * step * step);
                normals[at] = nx / length;
                normals[at + 1] = 2 * step / length;
                normals[at + 2] = nz / length;

                const river = rivers[i];
                const patch = meadow(x, z);
                tint.lerpColors(COLOURS.lush, COLOURS.grass, patch).lerp(COLOURS.dry, smoothstep(0.62, 0.95, patch) * 0.45)
                    .lerp(COLOURS.wood, woodland(x, z) * (drop ? 0.75 : 0.4));
                if (level) {
                    tint.lerp(COLOURS.lawn, 1 - smoothstep(0, 1.1, level[i]));
                }
                if (river < 4.5) {
                    const bank = y < 0 || !level || level[i] > 0.01 ? 1 : 0.15;
                    tint.lerp(COLOURS.sand, (1 - smoothstep(RIVER_REACH - 0.5, RIVER_REACH + 0.5, river)) * 0.8 * bank);
                    tint.lerp(COLOURS.mud, (1 - smoothstep(0.4, RIVER_REACH - 0.7, river)) * 0.85 * bank);
                }
                colours[at] = tint.r;
                colours[at + 1] = tint.g;
                colours[at + 2] = tint.b;
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        geometry.setIndex(this.indices(steps));
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(left + size / 2, (low + high) / 2, top + size / 2), size * 0.7072 + (high - low) / 2);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        return { cx, cz, mesh, heights, side, step, left, top };
    }

    indices(steps) {
        const cache = this.indexCache ||= {};
        if (!cache[steps]) {
            const list = [];
            for (let row = 0; row < steps; row++) {
                for (let column = 0; column < steps; column++) {
                    const a = row * (steps + 1) + column;
                    list.push(a, a + steps + 1, a + 1, a + 1, a + steps + 1, a + steps + 2);
                }
            }
            cache[steps] = new THREE.Uint16BufferAttribute(list, 1);
        }
        return cache[steps];
    }

    /** Height of the ground at a point, the same as it is drawn. */
    heightAt(x, z) {
        const square = this.near.get(tileKey(Math.floor(x / NEAR.size), Math.floor(z / NEAR.size)));
        if (!square) {
            const distance = this.levelled(x, z, 1, 1);
            return this.settle(wildHeight(x, z), distance ? distance[0] : LEVELLED);
        }
        const { heights, side, step } = square;
        const u = (x - square.left) / step + 1;
        const v = (z - square.top) / step + 1;
        const column = Math.floor(u);
        const row = Math.floor(v);
        const i = row * side + column;
        const fu = u - column;
        const fv = v - row;
        return (heights[i] * (1 - fu) + heights[i + 1] * fu) * (1 - fv) + (heights[i + side] * (1 - fu) + heights[i + side + 1] * fu) * fv;
    }

    // ---- Water and horizon -------------------------------------------------

    buildWater() {
        this.water = new THREE.MeshStandardMaterial({
            color: 0x2c6d74, roughness: 0.07, metalness: 0.15, transparent: true, opacity: 0.86,
            normalMap: this.materials.water.normalMap.clone(), normalScale: new THREE.Vector2(0.16, 0.16), envMapIntensity: 1.4,
        });
        // The ripples stay with the river while the sheet follows the camera.
        this.drift = { value: new THREE.Vector2() };
        this.water.onBeforeCompile = (shader) => {
            shader.uniforms.uDrift = this.drift;
            shader.vertexShader = 'uniform vec2 uDrift;\n' + shader.vertexShader.replace('#include <uv_vertex>',
                '#include <uv_vertex>\nvNormalMapUv = (modelMatrix * vec4(position, 1.0)).xz * 0.13 + uDrift;');
        };
        this.sheet = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), this.water);
        this.sheet.position.y = WATER_LEVEL;
        this.sheet.receiveShadow = true;
        this.scene.add(this.sheet);
    }

    /** Distant ranges, always on the horizon wherever the city spreads. */
    buildMountains() {
        const around = 360;
        const positions = [];
        const colours = [];
        const indices = [];
        const rings = [[150, 0], [166, 0.35], [180, 1], [196, 0.55], [212, 0]];
        for (let i = 0; i <= around; i++) {
            const a = (i / around) * Math.PI * 2;
            const ridge = 0.5 + 0.28 * Math.sin(a * 5 + 1) + 0.2 * Math.sin(a * 11 + 2.6) + 0.13 * Math.sin(a * 23) + 0.09 * Math.sin(a * 41 + 1.4) + 0.04 * Math.sin(a * 87);
            rings.forEach(([radius, share], ring) => {
                const jag = ring === 2 ? 1 : 1 + 0.22 * Math.sin(a * 60 + ring * 2) * Math.sin(a * 17 + ring);
                const y = Math.max(0, ridge) * 25 * share * jag - (share ? 0 : 3);
                positions.push(Math.cos(a) * radius, y, Math.sin(a) * radius);
                const light = 0.85 + 0.15 * Math.sin(a * 90 + ring * 1.7);
                tint.set(y > 16 ? 0xd9dee2 : y > 7 ? 0x70776d : 0x58683f).multiplyScalar(light);
                colours.push(tint.r, tint.g, tint.b);
                if (i < around && ring < rings.length - 1) {
                    const at = i * rings.length + ring;
                    indices.push(at, at + 1, at + rings.length, at + 1, at + rings.length + 1, at + rings.length);
                }
            });
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        this.mountains = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.4 }));
        this.mountains.frustumCulled = false;
        // Far-off peaks turn blue and sink into the haze, rather than going plain grey.
        this.mountains.material.onBeforeCompile = (shader) => {
            shader.vertexShader = 'varying float vPeak;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPeak = position.y;');
            shader.fragmentShader = 'varying float vPeak;\n' + shader.fragmentShader.replace('#include <fog_fragment>', `
                float haze = mix(1.0, 0.62, smoothstep(1.0, 17.0, vPeak));
                vec3 far = mix(fogColor, vec3(0.62, 0.84, 1.3) * dot(fogColor, vec3(0.333)), 0.55 * smoothstep(0.0, 9.0, vPeak));
                gl_FragColor.rgb = mix(gl_FragColor.rgb, far, haze);`);
        };
        this.scene.add(this.mountains);
    }

    // ---- Trees, grass and stones --------------------------------------------

    buildScatter(renderer) {
        const kinds = [this.broadleaf(20, 1), this.conifer(), this.broadleaf(16, 4)];
        const trees = Math.round(1700 * this.detail);
        this.trees = kinds.map((parts) => new Pool(this.scene, parts, 420, { tinted: true }));
        this.pictures = treePictures(renderer, kinds).map((part) => new Pool(this.scene, [part], trees, { shadow: false, tinted: true }));
        // Otherwise the stand-in crowns below would shade the pictures themselves.
        this.pictures.forEach((pool) => { pool.meshes[0].receiveShadow = false; });
        const round = new THREE.IcosahedronGeometry(0.31, 0).scale(1, 1.05, 1).translate(0, 0.62, 0);
        const pointed = new THREE.ConeGeometry(0.26, 0.95, 6, 1, true).translate(0, 0.66, 0);
        this.shades = [round, pointed, round].map((shape) => {
            const pool = new Pool(this.scene, [[shape, new THREE.MeshBasicMaterial()]], trees);
            shadowOnly(pool.meshes[0]);
            return pool;
        });
        this.tufts = new Pool(this.scene, [this.tuft()], Math.round(5000 * this.detail), { shadow: false });
        const stone = new THREE.IcosahedronGeometry(0.16, 1);
        const points = stone.attributes.position;
        for (let i = 0; i < points.count; i++) {
            const bump = 0.78 + seededRandom(Math.round(points.getX(i) * 90), Math.round(points.getZ(i) * 90), Math.round(points.getY(i) * 90)) * 0.4;
            points.setXYZ(i, points.getX(i) * bump, points.getY(i) * bump * 0.7, points.getZ(i) * bump);
        }
        stone.computeVertexNormals();
        this.stones = new Pool(this.scene, [[stone, new THREE.MeshStandardMaterial({ map: this.rock, color: 0xd9d6cf, roughness: 0.95 })]], 400);
    }

    broadleaf(cards, seed) {
        const b = new Builder();
        b.cyl('paint', 0.018, 0.042, 0.4, 0, 0, 0, 0x5b4632, 7);
        b.cyl('paint', 0.008, 0.016, 0.2, 0.05, 0.27, 0, 0x5b4632, 5, { rz: -0.6 });
        const trunk = b.finish().geometries.paint;
        const crown = crownGeometry(0.29, 0.32, cards * 2, 0.34, seed).translate(0, 0.62, 0);
        this.paintCrown(crown, 0.3, 0.95);
        return [[crown, this.materials.leaves], [trunk, this.materials.paint]];
    }

    conifer() {
        const b = new Builder();
        b.cyl('paint', 0.012, 0.034, 0.7, 0, 0, 0, 0x4a3a2b, 6);
        const trunk = b.finish().geometries.paint;
        const layers = [];
        for (let i = 0; i < 6; i++) {
            const reach = 0.25 * (1 - i / 6.6);
            layers.push(crownGeometry(reach, 0.1, 9, 0.26 * (1 - i * 0.1), i * 3 + 1).translate(0, 0.24 + i * 0.135, 0));
        }
        const count = layers.reduce((sum, g) => sum + g.attributes.position.count, 0);
        const crown = new THREE.BufferGeometry();
        ['position', 'normal', 'uv'].forEach((name) => {
            const size = layers[0].attributes[name].itemSize;
            const merged = new Float32Array(count * size);
            let at = 0;
            layers.forEach((g) => { merged.set(g.attributes[name].array, at); at += g.attributes[name].array.length; });
            crown.setAttribute(name, new THREE.BufferAttribute(merged, size));
        });
        this.paintCrown(crown, 0.15, 1.1);
        return [[crown, this.materials.needles], [trunk, this.materials.paint]];
    }

    /** Darkens the underside of a crown, where light does not reach. */
    paintCrown(geometry, low, high) {
        const position = geometry.attributes.position;
        const colors = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i++) {
            const light = 0.55 + 0.6 * smoothstep(low, high, position.getY(i));
            colors.set([light, light, light * 0.94], i * 3);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    tuft() {
        const blades = canvasTexture(128, 64, (ctx, w, h) => {
            for (let i = 0; i < 46; i++) {
                const x = seededRandom(i, 1, 90) * w;
                const lean = (seededRandom(i, 2, 90) - 0.5) * 22;
                const top = h * (0.05 + seededRandom(i, 3, 90) * 0.5);
                ctx.fillStyle = ['#71813f', '#87954f', '#5e713a', '#a09c5c'][i % 4];
                ctx.beginPath();
                ctx.moveTo(x - 2, h);
                ctx.quadraticCurveTo(x, h * 0.5, x + lean, top);
                ctx.quadraticCurveTo(x + 2, h * 0.5, x + 2.5, h);
                ctx.fill();
            }
        }, { repeat: false });
        const card = (turn) => new THREE.PlaneGeometry(0.2, 0.1).translate(0, 0.045, 0).rotateY(turn);
        const pair = [card(0), card(Math.PI / 2)];
        const geometry = new THREE.BufferGeometry();
        ['position', 'uv'].forEach((name) => {
            geometry.setAttribute(name, new THREE.Float32BufferAttribute(pair.flatMap((g) => [...g.toNonIndexed().attributes[name].array]), name === 'uv' ? 2 : 3));
        });
        const vertices = geometry.attributes.position.count;
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: vertices }, () => [0, 1, 0]).flat(), 3));
        const material = new THREE.MeshStandardMaterial({ map: blades, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.4 });
        material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
                THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0'));
        };
        return [geometry, material];
    }

    /** What grows on one square. "rank" decides how far away it is still drawn. */
    plant(square) {
        const trees = [];
        const tufts = [];
        const stones = [];
        for (let row = 0; row < NEAR.size; row++) {
            for (let column = 0; column < NEAR.size; column++) {
                const tile = tileAt(square.left + column + 0.5, square.top + row + 0.5);
                const { x: tx, y: ty } = tile;
                const centre = tileCenter(tx, ty);
                const river = riverDistance(centre.x, centre.z);
                const key = tileKey(tx, ty);
                if (this.owned.has(key)) {
                    continue;
                }
                const spot = (salt, spread = 0.95) => {
                    const x = centre.x + (seededRandom(tx, ty, salt) - 0.5) * spread;
                    const z = centre.z + (seededRandom(ty, tx, salt + 1) - 0.5) * spread;
                    return { x, z, y: this.heightAt(x, z) - 0.01, turn: seededRandom(tx, ty, salt + 2) * 6.3, rank: seededRandom(ty, tx, salt + 3), key };
                };
                if (river > RIVER_REACH + 0.35) {
                    const wood = woodland(centre.x, centre.z);
                    for (let i = 0; i < 3; i++) {
                        if (seededRandom(tx, ty, 40 + i) > wood * (0.95 - i * 0.2) + 0.03) {
                            continue;
                        }
                        const tree = spot(50 + i * 5);
                        const pick = seededRandom(tx, ty, 80 + i) + Math.min(tree.y, 3) * 0.12;
                        const shade = seededRandom(ty, tx, 90 + i);
                        tree.kind = pick > 0.74 ? 1 : pick > 0.37 ? 0 : 2;
                        tree.scale = 0.62 + seededRandom(tx, ty, 100 + i) * 0.45;
                        tree.colour = new THREE.Color().setHSL(0.2 + shade * 0.06, 0.1 + shade * 0.18, 0.66 + shade * 0.26);
                        trees.push(tree);
                    }
                }
                for (let i = 0; i < 6; i++) {
                    const tuft = spot(200 + i * 4, 1);
                    const reed = river < RIVER_REACH + 0.6 && river > RIVER_REACH - 0.9;
                    if (tuft.y > WATER_LEVEL - 0.06 && (reed || i < 5)) {
                        tuft.scale = 0.6 + seededRandom(tx, ty, 230 + i) * 0.8;
                        tuft.tall = reed ? 1.6 + tuft.rank * 1.6 : 1;
                        tufts.push(tuft);
                    }
                }
                const rocky = river > 0.8 && river < RIVER_REACH + 0.3 ? 0.3 : 0.018;
                if (seededRandom(tx, ty, 300) < rocky) {
                    const stone = spot(310);
                    stone.scale = 0.5 + seededRandom(tx, ty, 320) ** 2 * 2.2;
                    stones.push(stone);
                }
            }
        }
        Object.assign(square, { trees, tufts, stones });
    }

    /** Refills the instance pools with what can be seen from here. */
    scatter(camera, target) {
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projection);
        const distance = camera.position.distanceTo(target);
        const span = (this.reach + 0.5) * NEAR.size;
        // Zoomed far out, grass is invisible and can be left out altogether.
        const grassReach = distance > 34 ? 0 : Math.min(26, 12 + distance * 0.6);
        this.window((square) => {
            sphere.copy(square.mesh.geometry.boundingSphere).radius += 7;
            if (!frustum.intersectsSphere(sphere)) {
                return;
            }
            square.trees.forEach((tree) => {
                const away = Math.hypot(tree.x - target.x, tree.z - target.z) / span;
                const keep = 1.05 - smoothstep(0.18, 0.95, away) * 0.86;
                const size = Math.min(1, (keep - tree.rank) * 8) * (1 - smoothstep(0.92, 1.05, away));
                if (size > 0.05) {
                    const full = size * (1 + away * 0.25);
                    if (Math.hypot(tree.x - camera.position.x, tree.y - camera.position.y, tree.z - camera.position.z) < this.close) {
                        this.trees[tree.kind].add(tree, full);
                    } else {
                        this.pictures[tree.kind].add(tree, full, 0, 0);
                        this.shades[tree.kind].add(tree, full);
                    }
                }
            });
            square.stones.forEach((stone) => this.stones.add(stone));
            if (grassReach && square.left < target.x + grassReach && square.left + NEAR.size > target.x - grassReach
                && square.top < target.z + grassReach && square.top + NEAR.size > target.z - grassReach) {
                square.tufts.forEach((tuft) => {
                    const keep = 1.1 - Math.hypot(tuft.x - target.x, tuft.z - target.z) / grassReach;
                    if (keep > tuft.rank) {
                        this.tufts.add(tuft, Math.min(1, (keep - tuft.rank) * 5));
                    }
                });
            }
        });
        this.falling.forEach(({ tree, age }) => {
            const t = Math.max(0, Math.min(1, age / 0.7));
            this.trees[tree.kind].add(tree, 1 - smoothstep(0.6, 1, t), t * t * 1.5);
        });
        [this.trees, this.pictures, this.shades].forEach((pools) => pools.forEach((pool) => pool.finish()));
        this.stones.finish();
        this.tufts.finish();
    }

    // ---- Following the camera ----------------------------------------------

    window(visit) {
        this.near.forEach((square) => {
            if (Math.abs(square.cx - this.centre.x) <= this.reach && Math.abs(square.cz - this.centre.z) <= this.reach) {
                visit(square);
            }
        });
    }

    raise(cx, cz) {
        const square = this.square(cx, cz, NEAR, this.nearMaterial, 0);
        this.near.set(tileKey(cx, cz), square);
        this.plant(square);
        return square;
    }

    drop(list, key, square) {
        this.scene.remove(square.mesh);
        square.mesh.geometry.index = null; // shared, so not thrown away with the rest
        square.mesh.geometry.dispose();
        list.delete(key);
    }

    /** Makes sure there is land around the target. Returns true if anything changed. */
    follow(target) {
        const cx = Math.floor(target.x / NEAR.size);
        const cz = Math.floor(target.z / NEAR.size);
        const moved = !this.centre || cx !== this.centre.x || cz !== this.centre.z;
        if (moved) {
            this.centre = { x: cx, z: cz };
            for (let x = cx - this.reach; x <= cx + this.reach; x++) {
                for (let z = cz - this.reach; z <= cz + this.reach; z++) {
                    if (!this.near.has(tileKey(x, z))) {
                        this.raise(x, z);
                    }
                }
            }
            this.near.forEach((square, key) => {
                const away = Math.max(Math.abs(square.cx - cx), Math.abs(square.cz - cz));
                square.mesh.visible = away <= this.reach;
                if (away > this.reach + 2) {
                    this.drop(this.near, key, square);
                }
            });
            this.hole.value.set((cx - this.reach) * NEAR.size + 0.8, (cz - this.reach) * NEAR.size + 0.8,
                (cx + this.reach + 1) * NEAR.size - 0.8, (cz + this.reach + 1) * NEAR.size - 0.8);
            this.waiting = this.ring(cx, cz);
        } else if (this.waiting?.length) {
            const [x, z] = this.waiting.pop(); // one a frame, before they are needed
            if (!this.near.has(tileKey(x, z))) {
                this.raise(x, z).mesh.visible = false;
            }
        }

        const fx = Math.floor(target.x / FAR.size);
        const fz = Math.floor(target.z / FAR.size);
        if (!this.farCentre || fx !== this.farCentre.x || fz !== this.farCentre.z) {
            const first = !this.farCentre;
            this.farCentre = { x: fx, z: fz };
            this.farWaiting = [];
            for (let x = fx - FAR.reach; x <= fx + FAR.reach; x++) {
                for (let z = fz - FAR.reach; z <= fz + FAR.reach; z++) {
                    if (!this.far.has(tileKey(x, z))) {
                        this.farWaiting.push([x, z]);
                    }
                }
            }
            this.farWaiting.sort((a, b) => Math.hypot(b[0] - fx, b[1] - fz) - Math.hypot(a[0] - fx, a[1] - fz));
            this.far.forEach((square, key) => {
                if (Math.max(Math.abs(square.cx - fx), Math.abs(square.cz - fz)) > FAR.reach + 1) {
                    this.drop(this.far, key, square);
                }
            });
            if (first) {
                this.farWaiting.splice(0).forEach(([x, z]) => this.raiseFar(x, z));
            }
        } else if (this.farWaiting.length) {
            this.raiseFar(...this.farWaiting.pop());
        }

        this.sheet.position.x = this.mountains.position.x = target.x;
        this.sheet.position.z = this.mountains.position.z = target.z;
        return moved;
    }

    raiseFar(x, z) {
        this.far.set(tileKey(x, z), this.square(x, z, FAR, this.farMaterial, 0.07));
    }

    ring(cx, cz) {
        const list = [];
        const r = this.reach + 1;
        for (let i = -r; i <= r; i++) {
            list.push([cx + i, cz - r], [cx + i, cz + r], [cx - r, cz + i], [cx + r, cz + i]);
        }
        return list;
    }

    // ---- The player's land --------------------------------------------------

    /** Levels and clears newly owned tiles and redraws the city limits. */
    setOwned(tiles, animate = false) {
        const added = tiles.filter((tile) => !this.owned.has(tileKey(tile.x, tile.y)));
        if (!added.length) {
            return;
        }
        const keys = new Set(added.map((tile) => tileKey(tile.x, tile.y)));
        keys.forEach((key) => this.owned.add(key));

        const touched = new Set();
        const mark = (list, { size }) => added.forEach((tile) => {
            const c = tileCenter(tile.x, tile.y);
            const reach = LEVELLED + 1.5;
            for (let x = Math.floor((c.x - reach) / size); x <= Math.floor((c.x + reach) / size); x++) {
                for (let z = Math.floor((c.z - reach) / size); z <= Math.floor((c.z + reach) / size); z++) {
                    const square = list.get(tileKey(x, z));
                    if (square) {
                        touched.add(square);
                    }
                }
            }
        });
        mark(this.near, NEAR);
        touched.forEach((square) => {
            if (animate) {
                square.trees.filter((tree) => keys.has(tree.key)).slice(0, 60)
                    .forEach((tree) => this.falling.push({ tree, age: -tree.rank * 0.25 }));
            }
            const { visible } = square.mesh;
            this.drop(this.near, tileKey(square.cx, square.cz), square);
            this.raise(square.cx, square.cz).mesh.visible = visible;
        });
        touched.clear();
        mark(this.far, FAR);
        touched.forEach((square) => {
            this.drop(this.far, tileKey(square.cx, square.cz), square);
            this.raiseFar(square.cx, square.cz);
        });
        this.stale = true;
        this.drawBorder();
    }

    drawBorder() {
        const points = [];
        const strip = (x1, z1, x2, z2) => points.push(x1, 0.02, z1, x1, 0.02, z2, x2, 0.02, z2, x1, 0.02, z1, x2, 0.02, z2, x2, 0.02, z1);
        const t = 0.022;
        this.owned.forEach((key) => {
            const [x, y] = key.split(',').map(Number);
            const { x: cx, z: cz } = tileCenter(x, y);
            if (!this.owned.has(tileKey(x - 1, y))) { strip(cx - 0.5 - t, cz - 0.5 - t, cx - 0.5 + t, cz + 0.5 + t); }
            if (!this.owned.has(tileKey(x + 1, y))) { strip(cx + 0.5 - t, cz - 0.5 - t, cx + 0.5 + t, cz + 0.5 + t); }
            if (!this.owned.has(tileKey(x, y - 1))) { strip(cx - 0.5, cz - 0.5 - t, cx + 0.5, cz - 0.5 + t); }
            if (!this.owned.has(tileKey(x, y + 1))) { strip(cx - 0.5, cz + 0.5 - t, cx + 0.5, cz + 0.5 + t); }
        });
        this.border.geometry.dispose();
        this.border.geometry = new THREE.BufferGeometry();
        this.border.geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    }

    /** Returns true when shadows need redrawing: new land in view, or trees coming down. */
    update(delta, time, camera, target) {
        this.drift.value.set(Math.sin(time * 0.2) * 0.02, -time * 0.025);
        const moved = this.follow(target);
        const falling = this.falling.length > 0;
        this.falling = this.falling.filter((item) => (item.age += delta) < 0.7);

        const facing = camera.getWorldDirection(new THREE.Vector3());
        const seen = this.seen;
        const shifted = !seen || seen.at.distanceTo(camera.position) > Math.max(1.5, camera.position.distanceTo(target) * 0.06) || seen.facing.dot(facing) < 0.995;
        if (moved || falling || shifted || this.stale) {
            this.stale = false;
            this.seen = { at: camera.position.clone(), facing };
            camera.updateMatrixWorld();
            this.scatter(camera, target);
        }
        return moved || falling;
    }
}
