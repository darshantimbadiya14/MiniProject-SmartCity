import * as THREE from 'three';
import { TINTS, model, nativeFootprint } from './models.js';
import { Roads, isRoad } from './roads.js';
import { footprintCenter, footprintTiles, seededRandom, tileKey } from './shape.js';

const dummy = new THREE.Object3D();
const tint = new THREE.Color();
const frustum = new THREE.Frustum();
const sphere = new THREE.Sphere();
const projection = new THREE.Matrix4();
const FAR = 36; // beyond this, window frames and other trim are too small to see
const TRIM = new Set(['paint', 'steel', 'lamp', 'lawn']);
const KEEPS_TRIM = new Set(['stadium', 'park']);

/**
 * The structures standing in the city. Identical buildings share one instanced
 * batch, so a full map still draws in a few dozen calls.
 */
export class CityModel {
    constructor(scene, materials) {
        this.scene = scene;
        this.materials = materials;
        this.records = new Map(); // anchor tile -> structure
        this.byTile = new Map(); // any covered tile -> structure
        this.batches = new Map();
        this.moving = [];
        this.roads = new Roads(scene, materials);
        this.ghostMaterial = new THREE.MeshStandardMaterial({ color: 0xeaf6ee, transparent: true, opacity: 0.72, roughness: 0.6, depthWrite: true });
    }

    at(x, y) {
        return this.byTile.get(tileKey(x, y)) || null;
    }

    list() {
        return [...this.records.values()];
    }

    add(building, animate = false) {
        const key = tileKey(building.tile_x, building.tile_y);
        this.remove(building.tile_x, building.tile_y, false);
        const record = { ...building };
        record.tiles = footprintTiles(building.tile_x, building.tile_y, building.tile_width, building.tile_height, building.rotation);
        record.centre = footprintCenter(building.tile_x, building.tile_y, building.tile_width, building.tile_height, building.rotation);
        this.records.set(key, record);
        record.tiles.forEach((tile) => this.byTile.set(tileKey(tile.x, tile.y), record));
        if (animate && !isRoad(record.model_key)) {
            this.animate(record, 'rise');
        }
        return record;
    }

    remove(x, y, animate = true) {
        const record = this.records.get(tileKey(x, y));
        if (!record) {
            return null;
        }
        this.records.delete(tileKey(x, y));
        record.tiles.forEach((tile) => this.byTile.delete(tileKey(tile.x, tile.y)));
        if (animate && !isRoad(record.model_key)) {
            this.animate(record, 'fall');
        }
        return record;
    }

    /** Rebuilds the batches after structures were added, removed or upgraded. */
    sync() {
        const groups = new Map();
        const roads = [];
        this.chimneys = [];
        this.records.forEach((record) => {
            if (isRoad(record.model_key)) {
                roads.push(record);
                return;
            }
            const { chimneys } = model(record.model_key, record.level);
            chimneys.forEach(([x, y, z]) => {
                const a = THREE.MathUtils.degToRad(record.rotation);
                this.chimneys.push([record.centre.x + x * Math.cos(a) + z * Math.sin(a), y, record.centre.z - x * Math.sin(a) + z * Math.cos(a)]);
            });
            if (record.busy) {
                return;
            }
            const id = record.model_key + record.level;
            if (!groups.has(id)) {
                groups.set(id, []);
            }
            groups.get(id).push(record);
        });

        this.batches.forEach((batch, id) => {
            if (batch.signature !== signature(groups.get(id))) {
                batch.meshes.forEach((mesh) => { this.scene.remove(mesh); mesh.dispose(); });
                this.batches.delete(id);
            }
        });
        groups.forEach((records, id) => {
            if (!this.batches.has(id)) {
                this.batches.set(id, { signature: signature(records), ...this.batch(records) });
            }
        });
        this.seen = null;

        const roadSignature = signature(roads);
        if (roadSignature !== this.roadSignature) {
            this.roadSignature = roadSignature;
            this.roads.set(roads);
        }
    }

    batch(records) {
        const { model_key: key, level } = records[0];
        const { geometries } = model(key, level);
        const items = records.map((record) => {
            this.pose(dummy, record);
            dummy.updateMatrix();
            return { matrix: dummy.matrix.clone(), x: record.centre.x, z: record.centre.z, record };
        });
        // Every surface of a building stands in the same place, so they share one list.
        const places = new THREE.InstancedBufferAttribute(new Float32Array(records.length * 16), 16);
        const meshes = Object.entries(geometries).map(([surface, geometry]) => {
            const mesh = new THREE.InstancedMesh(geometry, this.materials[surface], records.length);
            mesh.instanceMatrix = places;
            const [tinted, colours] = TINTS[key] || [];
            if (tinted === surface) {
                items.forEach((item, i) => {
                    item.colour = new THREE.Color(colours[Math.floor(seededRandom(item.record.tile_x, item.record.tile_y, 70) * colours.length)]);
                    mesh.setColorAt(i, item.colour);
                });
            }
            mesh.castShadow = surface !== 'lawn' && surface !== 'water';
            mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            mesh.userData = { shown: records.length, trim: TRIM.has(surface) && !KEEPS_TRIM.has(key) };
            // Buildings out of view are still there to cast their shadows into it.
            mesh.onBeforeShadow = () => { mesh.count = items.length; };
            mesh.onBeforeRender = () => { mesh.count = mesh.userData.shown; };
            mesh.onAfterRender = () => { mesh.count = items.length; };
            this.scene.add(mesh);
            return mesh;
        });
        return { meshes, items, places };
    }

    /** Sorts each batch so that what can be seen comes first and the rest is skipped. */
    cull(camera) {
        const { position } = camera;
        const facing = camera.getWorldDirection(new THREE.Vector3());
        if (this.seen && this.seen.at.distanceTo(position) < 0.6 && this.seen.facing.dot(facing) > 0.998) {
            return;
        }
        this.seen = { at: position.clone(), facing };
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        this.batches.forEach(({ meshes, items, places }) => {
            const near = [];
            const far = [];
            const hidden = [];
            items.forEach((item) => {
                sphere.center.set(item.x, 1, item.z);
                sphere.radius = 2.9; // generous, as the camera may move a little before the next sort
                const away = Math.hypot(item.x - position.x, position.y, item.z - position.z);
                (!frustum.intersectsSphere(sphere) ? hidden : away < FAR ? near : far).push(item);
            });
            const order = [...near, ...far, ...hidden];
            order.forEach((item, i) => item.matrix.toArray(places.array, i * 16));
            places.needsUpdate = true;
            meshes.forEach((mesh) => {
                mesh.userData.shown = near.length + (mesh.userData.trim ? 0 : far.length);
                if (mesh.instanceColor) {
                    order.forEach((item, i) => mesh.setColorAt(i, item.colour));
                    mesh.instanceColor.needsUpdate = true;
                }
            });
        });
    }

    pose(object, record) {
        const [w, d] = nativeFootprint(record.model_key);
        object.position.set(record.centre.x, 0.008, record.centre.z);
        object.rotation.set(0, THREE.MathUtils.degToRad(record.rotation), 0);
        object.scale.set(record.tile_width / w, 1, record.tile_height / d);
    }

    /** A single, unbatched copy: for animation and for the placement ghost. */
    standalone(key, level, material = null) {
        const group = new THREE.Group();
        Object.entries(model(key, level).geometries).forEach(([surface, geometry]) => {
            const mesh = new THREE.Mesh(geometry, material || this.materials[surface]);
            mesh.castShadow = !material;
            mesh.receiveShadow = !material;
            group.add(mesh);
        });
        return group;
    }

    animate(record, kind) {
        const group = this.standalone(record.model_key, record.level);
        this.pose(group, record);
        this.scene.add(group);
        record.busy = kind === 'rise';
        this.moving.push({ record, group, kind, age: 0, height: group.scale.y });
    }

    /** Returns true while something is going up or coming down. */
    update(delta) {
        if (!this.moving.length) {
            return false;
        }
        let settled = false;
        this.moving = this.moving.filter((item) => {
            item.age += delta;
            const t = Math.min(1, item.age / (item.kind === 'rise' ? 0.75 : 0.45));
            if (item.kind === 'rise') {
                const eased = 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2; // slight overshoot
                item.group.scale.y = Math.max(0.01, item.height * eased);
            } else {
                item.group.position.y = -t * t * 0.9;
                item.group.scale.y = Math.max(0.01, item.height * (1 - t * t));
                item.group.rotation.z = t * t * 0.05;
            }
            if (t < 1) {
                return true;
            }
            this.scene.remove(item.group);
            item.record.busy = false;
            settled = true;
            return false;
        });
        if (settled) {
            this.sync();
        }
        return true;
    }
}

function signature(records) {
    return records ? records.map((r) => `${r.model_key}${r.level}@${r.tile_x},${r.tile_y},${r.rotation}`).join('|') : null;
}
