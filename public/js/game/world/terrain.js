import * as THREE from 'three';
import { canvasTexture, photo } from './materials.js';
import { crownGeometry, Builder } from './builder.js';
import {
    GRID_SIZE, RIVER_BANK_WIDTH, RIVER_HALF_WIDTH, RIVER_SAMPLES, distanceToRiver, riverSurfaceHeight,
    seededRandom, smoothstep, terrainHeight, tileCenter, tileKey,
} from './shape.js';

const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/** The valley: ground, river, forests, and the land the player owns. */
export class Terrain {
    constructor(scene, materials, uniforms, detail) {
        this.scene = scene;
        this.materials = materials;
        this.uniforms = uniforms;
        this.owned = new Set();
        this.grass = photo('grass');
        this.rock = photo('rock');

        this.buildGround();
        this.buildRiver();
        this.buildTrees(detail);
        this.buildUndergrowth(detail);

        this.landGroup = new THREE.Group();
        scene.add(this.landGroup);
        this.lawnMaterial = this.blend(new THREE.MeshStandardMaterial({ roughness: 1, color: 0x6e7f49, envMapIntensity: 0.4 }), false);
        this.borderMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: 0.35, depthWrite: false });
    }

    /** Multiplies a colour by photographed grass, turning to rock on slopes. */
    blend(material, withRock = true) {
        material.onBeforeCompile = (shader) => {
            shader.uniforms.tGrass = { value: this.grass };
            shader.uniforms.tRock = { value: this.rock };
            shader.vertexShader = 'varying vec3 vGround; varying vec3 vUp;\n' + shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
            shader.fragmentShader = 'varying vec3 vGround; varying vec3 vUp; uniform sampler2D tGrass; uniform sampler2D tRock;\n'
                + shader.fragmentShader.replace('#include <color_fragment>', `
                #include <color_fragment>
                vec3 fine = texture2D(tGrass, vGround.xz * 0.42).rgb;
                vec3 broad = texture2D(tGrass, vGround.zx * 0.057 + 0.3).rgb;
                float lumaFine = dot(fine, vec3(0.3, 0.6, 0.1)); float lumaBroad = dot(broad, vec3(0.3, 0.6, 0.1));
                vec3 blade = mix(vec3(lumaFine), fine, 0.35) / 0.19;
                vec3 turf = diffuseColor.rgb * mix(vec3(1.0), blade, 0.7) * (0.5 + lumaBroad * 1.7);
                ${withRock ? `
                vec3 stone = mix(texture2D(tRock, vGround.xz * 0.11).rgb, texture2D(tRock, vGround.xy * vec2(0.11, 0.16)).rgb, 0.5);
                float steep = smoothstep(0.86, 0.66, vUp.y) + smoothstep(7.0, 11.0, vGround.y) * 0.75;
                stone *= vec3(1.0, 1.36, 2.3);
                vec3 bare = diffuseColor.rgb * 0.4 + stone * 0.8;
                diffuseColor.rgb = mix(turf, mix(bare, vec3(0.9, 0.93, 0.97), smoothstep(12.5, 16.5, vGround.y + stone.r * 5.0)), clamp(steep, 0.0, 1.0));`
                    : 'diffuseColor.rgb = turf * (0.97 + 0.05 * step(0.5, fract(vGround.x * 2.0)));'}`);
        };
        return material;
    }

    buildGround() {
        const geometry = new THREE.PlaneGeometry(320, 320, 240, 240).rotateX(-Math.PI / 2);
        const position = geometry.attributes.position;
        const colors = new Float32Array(position.count * 3);
        const meadow = new THREE.Color(0x6c7f42);
        const lush = new THREE.Color(0x566f3a);
        const dry = new THREE.Color(0x8c8a50);
        const sand = new THREE.Color(0xc9b78a);
        const mud = new THREE.Color(0x7d6f52);
        for (let i = 0; i < position.count; i++) {
            const x = position.getX(i);
            const z = position.getZ(i);
            position.setY(i, terrainHeight(x, z));
            const patch = Math.sin(x * 0.11 + 1) * Math.cos(z * 0.09) * 0.5 + 0.5;
            tint.lerpColors(meadow, lush, patch).lerp(dry, smoothstep(0.55, 1, Math.sin(x * 0.047 - z * 0.06) * 0.5 + 0.5) * 0.45);
            const river = distanceToRiver(x, z);
            tint.lerp(sand, (1 - smoothstep(RIVER_HALF_WIDTH * 0.8, RIVER_BANK_WIDTH * 1.25, river)) * 0.85);
            tint.lerp(mud, (1 - smoothstep(0, RIVER_HALF_WIDTH * 1.1, river)) * 0.8);
            colors.set([tint.r, tint.g, tint.b], i * 3);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        const ground = new THREE.Mesh(geometry, this.blend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0.4 })));
        ground.receiveShadow = true;
        this.scene.add(ground);
    }

    buildRiver() {
        const positions = [];
        const uvs = [];
        const indices = [];
        RIVER_SAMPLES.forEach((point, i) => {
            const next = RIVER_SAMPLES[Math.min(i + 1, RIVER_SAMPLES.length - 1)];
            const previous = RIVER_SAMPLES[Math.max(i - 1, 0)];
            const dx = next.x - previous.x;
            const dz = next.z - previous.z;
            const length = Math.hypot(dx, dz) || 1;
            const half = RIVER_BANK_WIDTH * 0.92;
            const y = riverSurfaceHeight(point.x, point.z);
            // Behind the hills the course climbs too steeply to draw, and is out of sight.
            const steep = y > 1.2;
            [-1, 1].forEach((side) => {
                positions.push(point.x - (dz / length) * half * side, y, point.z + (dx / length) * half * side);
                uvs.push((point.x - (dz / length) * half * side) * 0.13, (point.z + (dx / length) * half * side) * 0.13);
            });
            if (!steep && i < RIVER_SAMPLES.length - 1) {
                const a = i * 2;
                indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
        geometry.setIndex(indices);
        this.water = new THREE.MeshStandardMaterial({
            color: 0x2c6d74, roughness: 0.07, metalness: 0.15, transparent: true, opacity: 0.88, side: THREE.DoubleSide,
            normalMap: this.materials.water.normalMap.clone(), normalScale: new THREE.Vector2(0.16, 0.16), envMapIntensity: 1.4,
        });
        const river = new THREE.Mesh(geometry, this.water);
        river.receiveShadow = true;
        this.scene.add(river);
    }

    buildTrees(detail) {
        const kinds = [this.broadleaf(20, 1), this.conifer(), this.broadleaf(16, 4)];
        const lists = kinds.map(() => []);
        this.treesByTile = new Map();

        // Forest on land nobody owns yet. Noise makes clumps and clearings.
        for (let x = 0; x < GRID_SIZE; x++) {
            for (let y = 0; y < GRID_SIZE; y++) {
                const clump = Math.sin(x * 0.75 + 1.3) * Math.cos(y * 0.62 - 0.4) + seededRandom(x, y, 40) * 1.3;
                const count = clump > 1.1 ? 3 : clump > 0.55 ? 2 : clump > 0.2 ? 1 : 0;
                const centre = tileCenter(x, y);
                for (let i = 0; i < count; i++) {
                    this.plant(lists, centre.x + (seededRandom(x, y, 50 + i) - 0.5) * 0.85, centre.z + (seededRandom(x, y, 60 + i) - 0.5) * 0.85,
                        x * 31 + y * 7 + i, tileKey(x, y));
                }
            }
        }
        const wild = Math.round(1500 * detail);
        for (let i = 0; i < wild; i++) {
            const angle = seededRandom(i, 700, 1) * Math.PI * 2;
            const radius = 12 + Math.pow(seededRandom(i, 700, 2), 1.5) * 66;
            const x = Math.cos(angle) * radius;
            const z = Math.sin(angle) * radius;
            const grove = Math.sin(x * 0.16) * Math.cos(z * 0.14 + 2) + seededRandom(i, 700, 3);
            if (Math.max(Math.abs(x), Math.abs(z)) < 10.4 || distanceToRiver(x, z) < RIVER_BANK_WIDTH * 1.05 || grove < 0.25 || terrainHeight(x, z) > 4.5) {
                continue;
            }
            this.plant(lists, x, z, i + 5000, null);
        }

        this.treeMeshes = kinds.map((parts, kind) => parts.map(([geometry, material]) => {
            const mesh = new THREE.InstancedMesh(geometry, material, lists[kind].length);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            lists[kind].forEach((tree, i) => {
                mesh.setMatrixAt(i, this.treeMatrix(tree, 1));
                mesh.setColorAt(i, tint.setHSL(0.2 + tree.shade * 0.06, 0.1 + tree.shade * 0.18, 0.66 + tree.shade * 0.26));
            });
            mesh.computeBoundingSphere();
            this.scene.add(mesh);
            return mesh;
        }));
        this.treeLists = lists;
    }

    plant(lists, x, z, seed, tile) {
        const height = terrainHeight(x, z);
        const pick = seededRandom(seed, 3, 9) + Math.min(height, 6) * 0.07;
        const kind = pick > 0.72 ? 1 : pick > 0.36 ? 0 : 2;
        const tree = {
            x, z, y: height - 0.01, kind, index: lists[kind].length, turn: seededRandom(seed, 5, 1) * 6.3,
            scale: (tile ? 0.5 : 0.7) + seededRandom(seed, 5, 2) * 0.38, shade: seededRandom(seed, 5, 3), phase: 1,
        };
        lists[kind].push(tree);
        if (tile) {
            if (!this.treesByTile.has(tile)) {
                this.treesByTile.set(tile, []);
            }
            this.treesByTile.get(tile).push(tree);
        }
    }

    treeMatrix(tree, size, lean = 0) {
        if (size <= 0) {
            return hidden;
        }
        dummy.position.set(tree.x, tree.y, tree.z);
        dummy.rotation.set(lean, tree.turn, 0);
        dummy.scale.setScalar(tree.scale * size);
        dummy.updateMatrix();
        return dummy.matrix;
    }

    broadleaf(cards, seed) {
        const b = new Builder();
        b.cyl('paint', 0.018, 0.042, 0.4, 0, 0, 0, 0x5b4632, 7);
        b.cyl('paint', 0.008, 0.016, 0.2, 0.05, 0.27, 0, 0x5b4632, 5, { rz: -0.6 });
        const trunk = b.finish().geometries.paint;
        const crown = crownGeometry(0.29, 0.32, cards * 2, 0.34, seed).translate(0, 0.62, 0);
        this.paintCrown(crown, 0.3, 0.95);
        return [[trunk, this.materials.paint], [crown, this.materials.leaves]];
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
        return [[trunk, this.materials.paint], [crown, this.materials.needles]];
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

    /** Grass tufts and stones, thickest near the city where they are seen. */
    buildUndergrowth(detail) {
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
        const tuft = new THREE.BufferGeometry();
        ['position', 'uv'].forEach((name) => {
            tuft.setAttribute(name, new THREE.Float32BufferAttribute(pair.flatMap((g) => [...g.toNonIndexed().attributes[name].array]), name === 'uv' ? 2 : 3));
        });
        const vertices = tuft.attributes.position.count;
        tuft.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: vertices }, () => [0, 1, 0]).flat(), 3));
        const material = new THREE.MeshStandardMaterial({ map: blades, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.4 });
        material.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
                THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0'));
        };

        const spots = [];
        const count = Math.round(5200 * detail);
        for (let i = 0; i < count; i++) {
            const x = (seededRandom(i, 80, 1) - 0.5) * 34;
            const z = (seededRandom(i, 80, 2) - 0.5) * 34;
            if (distanceToRiver(x, z) > RIVER_BANK_WIDTH) {
                spots.push({ x, z, tile: tileKey(Math.floor(x + GRID_SIZE / 2), Math.floor(z + GRID_SIZE / 2)), scale: 0.6 + seededRandom(i, 80, 3) * 0.8 });
            }
        }
        this.tufts = new THREE.InstancedMesh(tuft, material, spots.length);
        spots.forEach((spot, i) => {
            dummy.position.set(spot.x, terrainHeight(spot.x, spot.z), spot.z);
            dummy.rotation.set(0, i, 0);
            dummy.scale.setScalar(spot.scale);
            dummy.updateMatrix();
            this.tufts.setMatrixAt(i, dummy.matrix);
        });
        this.tuftSpots = spots;
        this.scene.add(this.tufts);

        const stone = new THREE.IcosahedronGeometry(0.16, 1);
        const points = stone.attributes.position;
        for (let i = 0; i < points.count; i++) {
            const bump = 0.78 + seededRandom(Math.round(points.getX(i) * 90), Math.round(points.getZ(i) * 90), Math.round(points.getY(i) * 90)) * 0.4;
            points.setXYZ(i, points.getX(i) * bump, points.getY(i) * bump * 0.7, points.getZ(i) * bump);
        }
        stone.computeVertexNormals();
        const stones = new THREE.InstancedMesh(stone, new THREE.MeshStandardMaterial({ map: this.rock, color: 0xd9d6cf, roughness: 0.95 }), 130);
        for (let i = 0; i < 130; i++) {
            const inRiver = i < 70;
            const sample = RIVER_SAMPLES[Math.floor(seededRandom(i, 610, 1) * RIVER_SAMPLES.length)];
            const angle = seededRandom(i, 610, 2) * 6.3;
            const radius = 15 + seededRandom(i, 610, 3) * 30;
            const x = inRiver ? sample.x + (seededRandom(i, 610, 2) - 0.5) * 9 : Math.cos(angle) * radius;
            const z = inRiver ? sample.z + (seededRandom(i, 610, 4) - 0.5) * 9 : Math.sin(angle) * radius;
            dummy.position.set(x, terrainHeight(x, z), z);
            dummy.rotation.set(0, angle * 3, 0);
            dummy.scale.setScalar(0.7 + seededRandom(i, 610, 5) * 2.4);
            dummy.updateMatrix();
            stones.setMatrixAt(i, dummy.matrix);
        }
        stones.castShadow = stones.receiveShadow = true;
        this.scene.add(stones);
    }

    /** Clears newly owned tiles and redraws the city limits. */
    setOwned(tiles, animate = false) {
        const added = tiles.filter((tile) => !this.owned.has(tileKey(tile.x, tile.y)));
        added.forEach((tile) => this.owned.add(tileKey(tile.x, tile.y)));
        if (!added.length) {
            return;
        }
        added.forEach((tile) => (this.treesByTile.get(tileKey(tile.x, tile.y)) || []).forEach((tree) => {
            if (animate) {
                (this.falling ||= []).push({ tree, age: -seededRandom(tree.index, 1, 5) * 0.25 });
            } else {
                this.setTree(tree, 0);
            }
        }));
        this.tuftSpots.forEach((spot, i) => {
            if (this.owned.has(spot.tile)) {
                this.tufts.setMatrixAt(i, hidden);
            }
        });
        this.tufts.instanceMatrix.needsUpdate = true;
        this.drawLand();
    }

    setTree(tree, size, lean = 0) {
        this.treeMeshes[tree.kind].forEach((mesh) => {
            mesh.setMatrixAt(tree.index, this.treeMatrix(tree, size, lean));
            mesh.instanceMatrix.needsUpdate = true;
        });
    }

    drawLand() {
        this.landGroup.children.forEach((child) => child.geometry.dispose());
        this.landGroup.clear();
        const lawn = [];
        const border = [];
        const quad = (list, x1, z1, x2, z2, y) => list.push(x1, y, z1, x1, y, z2, x2, y, z2, x1, y, z1, x2, y, z2, x2, y, z1);
        this.owned.forEach((key) => {
            const [x, y] = key.split(',').map(Number);
            const { x: cx, z: cz } = tileCenter(x, y);
            quad(lawn, cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, 0.006);
            const t = 0.022;
            if (!this.owned.has(tileKey(x - 1, y))) { quad(border, cx - 0.5 - t, cz - 0.5 - t, cx - 0.5 + t, cz + 0.5 + t, 0.02); }
            if (!this.owned.has(tileKey(x + 1, y))) { quad(border, cx + 0.5 - t, cz - 0.5 - t, cx + 0.5 + t, cz + 0.5 + t, 0.02); }
            if (!this.owned.has(tileKey(x, y - 1))) { quad(border, cx - 0.5, cz - 0.5 - t, cx + 0.5, cz - 0.5 + t, 0.02); }
            if (!this.owned.has(tileKey(x, y + 1))) { quad(border, cx - 0.5, cz + 0.5 - t, cx + 0.5, cz + 0.5 + t, 0.02); }
        });
        [[lawn, this.lawnMaterial], [border, this.borderMaterial]].forEach(([points, material]) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
            const mesh = new THREE.Mesh(geometry, material);
            mesh.receiveShadow = material === this.lawnMaterial;
            this.landGroup.add(mesh);
        });
    }

    /** Returns true while trees are still coming down. */
    update(delta, time) {
        this.water.normalMap.offset.set(Math.sin(time * 0.2) * 0.02, -time * 0.025);
        if (!this.falling?.length) {
            return false;
        }
        this.falling = this.falling.filter((item) => {
            item.age += delta;
            const t = Math.max(0, Math.min(1, item.age / 0.7));
            this.setTree(item.tree, 1 - smoothstep(0.6, 1, t), t * t * 1.5);
            if (t >= 1) {
                this.setTree(item.tree, 0);
            }
            return t < 1;
        });
        return true;
    }
}
