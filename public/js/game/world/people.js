import * as THREE from 'three';
import { Sculpt } from './sculpt.js';

/** What a piece is made of: a fixed colour, or one that differs from person to person. */
const FIXED = 0;
const SHIRT = 1;
const TROUSERS = 2;
const SKIN = 3;
const HAIR = 4;

/** Which joint a piece hangs from. */
const BODY = 0;
const LEGS = [1, 2];
const ARMS = [3, 4];
const SHINS = [5, 6];

const SIGHT = 24;
const HIP = 0.046;
const KNEE = 0.025;
const SHOULDER = 0.078;

const SHIRTS = [0xf2efe6, 0x2f5f8f, 0xb8443a, 0xe0a13c, 0x3f7f5a, 0x7a4f86, 0x8fb4c9, 0xd9772e, 0x2b3138, 0xd65f7f, 0x5f7f3a];
const PANTS = [0x2b3542, 0x1f2226, 0x5a5348, 0x7f745f, 0x34495e, 0x3d3029];
const SKINS = [0x8d5a3b, 0xa56b45, 0x6f452c, 0xc28a62, 0x7d4e33, 0xd9a883];
const HAIRS = [0x15110f, 0x1d1714, 0x0f0d0d, 0x3a2a20, 0x8f8b86];

function person(woman) {
    const s = new Sculpt();
    const flat = { axis: 'y', square: 2.5, around: 10 };
    s.limb = BODY;
    if (woman) { // a long tunic over trousers
        s.loft([[0.03, 0.0145, -0.0105, 0.011], [0.046, 0.0125, -0.009, 0.0095], [0.06, 0.0095, -0.007, 0.008], [0.073, 0.012, -0.0075, 0.0095], [0.081, 0.0105, -0.006, 0.0065], [0.085, 0.004, -0.0035, 0.0035]], SHIRT, 0xffffff, flat);
        s.ball(0.0075, 0.011, 0.0055, 0, 0.0885, -0.0055, HAIR, 0xffffff, 9); // long hair
        s.loft([[0.066, 0.0058, -0.0125, -0.0055], [0.088, 0.0068, -0.0125, -0.004]], HAIR, 0xffffff, flat);
    } else {
        s.loft([[0.043, 0.0108, -0.007, 0.0075], [0.055, 0.0105, -0.007, 0.0078], [0.071, 0.0135, -0.0075, 0.009], [0.08, 0.0125, -0.0065, 0.0072], [0.0845, 0.0045, -0.0035, 0.004]], SHIRT, 0xffffff, flat);
        s.loft([[0.041, 0.0106, -0.0068, 0.0072], [0.046, 0.0109, -0.0071, 0.0076]], TROUSERS, 0xffffff, flat);
    }
    s.loft([[0.083, 0.0036, -0.0034, 0.0034], [0.09, 0.0036, -0.0034, 0.0036]], SKIN, 0xffffff, flat);
    s.ball(0.0066, 0.0082, 0.0074, 0, 0.0965, 0.0008, SKIN, 0xffffff, 12);
    s.ball(0.0014, 0.0018, 0.002, 0, 0.0958, 0.0084, SKIN, 0xe8d8cc, 6);
    s.ball(0.0072, 0.0066, 0.0078, 0, 0.1005, -0.0012, HAIR, 0xffffff, 11);
    [-1, 1].forEach((side, i) => {
        s.limb = LEGS[i];
        s.loft([[KNEE, 0.0042, -0.0045, 0.0045], [0.036, 0.0052, -0.0055, 0.0056], [HIP + 0.002, 0.0056, -0.0062, 0.0062]], TROUSERS, 0xffffff, { ...flat, x: side * 0.0056 });
        s.limb = SHINS[i];
        s.loft([[0.004, 0.0034, -0.0036, 0.0036], [0.015, 0.0041, -0.0045, 0.004], [KNEE + 0.001, 0.0042, -0.0045, 0.0045]], TROUSERS, 0xffffff, { ...flat, x: side * 0.0056 });
        s.loft([[-0.005, 0.0036, 0.0002, 0.004], [0.002, 0.004, 0, 0.0055], [0.0105, 0.003, 0, 0.0032]], FIXED, 0x211c19, { square: 3, around: 8, x: side * 0.0056 });
        s.limb = ARMS[i];
        s.loft([[0.0655, 0.0033, -0.0036, 0.0036], [SHOULDER - 0.003, 0.0041, -0.0044, 0.0044], [SHOULDER + 0.001, 0.0036, -0.0036, 0.0036], [SHOULDER + 0.0032, 0.0014, -0.0014, 0.0014]], SHIRT, 0xffffff, { ...flat, x: side * (woman ? 0.0128 : 0.0148) });
        s.loft([[0.045, 0.0024, -0.001, 0.0045], [0.055, 0.0026, -0.0022, 0.0032], [0.067, 0.003, -0.003, 0.003]], SKIN, 0xffffff, { ...flat, x: side * (woman ? 0.0131 : 0.0151) });
        s.ball(0.0027, 0.0034, 0.003, side * (woman ? 0.0131 : 0.0151), 0.0425, 0.0024, SKIN, 0xffffff, 6);
    });
    if (woman) {
        s.limb = BODY;
        s.box(0.004, 0.011, 0.012, 0.0165, 0.052, 0, FIXED, 0x6b3f2a).bar([0.0155, 0.058, 0], [-0.006, 0.083, 0.001], 0.0016, FIXED, 0x6b3f2a);
    }
    return s.finish();
}

/** Swings each limb about its joint, so a whole crowd walks in a single draw. */
function peopleMaterial() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.6 });
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = `
            attribute float part; attribute float limb; attribute vec3 iShirt; attribute vec3 iTrousers; attribute vec3 iSkin; attribute vec3 iHair; attribute vec4 iMove;
            vec3 swing(vec3 p, float pivot, float angle) {
                float c = cos(angle); float s = sin(angle); p.y -= pivot;
                return vec3(p.x, p.y * c - p.z * s + pivot, p.y * s + p.z * c);
            }
            vec3 pose(vec3 p, float on) {
                float sit = iMove.z;
                float walk = iMove.y * (1.0 - sit);
                float side = limb < 0.5 ? 0.0 : (mod(limb, 2.0) > 0.5 ? 0.0 : 3.14159);
                float beat = sin(iMove.x + side);
                if (limb > 4.5) {
                    float knee = walk * (0.25 + 0.75 * max(0.0, -cos(iMove.x + side))) * 0.95 + sit * 1.5;
                    p = swing(p, ${KNEE.toFixed(4)} * on, knee);
                }
                if ((limb > 0.5 && limb < 2.5) || limb > 4.5) p = swing(p, ${HIP.toFixed(4)} * on, -beat * walk * 0.55 - sit * 1.5);
                if (limb > 2.5 && limb < 4.5) p = swing(p, ${SHOULDER.toFixed(4)} * on, beat * walk * 0.5 - sit * 0.5 - iMove.w * (limb > 3.5 ? 1.0 : 0.0) * (0.9 + 0.35 * sin(iMove.x * 0.7)));
                p.y += on * (abs(cos(iMove.x)) * 0.0022 * walk - sit * 0.016);
                return p;
            }
            ${shader.vertexShader
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = pose(objectNormal, 0.0);')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = pose(transformed, 1.0);')
                .replace('#include <color_vertex>', `#include <color_vertex>
                    vColor.rgb *= part < 0.5 ? vec3(1.0) : part < 1.5 ? iShirt : part < 2.5 ? iTrousers : part < 3.5 ? iSkin : iHair;`)}`;
    };
    return material;
}

/** Draws whatever the crowd simulation says people are doing. */
export class People {
    constructor(scene, max) {
        const material = peopleMaterial();
        this.groups = [false, true].map((woman) => {
            const geometry = person(woman);
            const extra = Object.fromEntries([['iShirt', 3], ['iTrousers', 3], ['iSkin', 3], ['iHair', 3], ['iMove', 4]].map(([name, size]) => {
                const attribute = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size);
                geometry.setAttribute(name, attribute);
                return [name, attribute];
            }));
            const mesh = new THREE.InstancedMesh(geometry, material, max);
            mesh.frustumCulled = false;
            mesh.receiveShadow = true;
            mesh.count = 0;
            scene.add(mesh);
            return { mesh, extra };
        });
        this.shadows = new THREE.InstancedMesh(new THREE.CircleGeometry(0.02, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.22, depthWrite: false }), max);
        this.shadows.frustumCulled = false;
        this.shadows.count = 0;
        this.shadows.renderOrder = 1;
        scene.add(this.shadows);
        this.pose = new THREE.Object3D();
        const palette = (list) => list.map((hex) => new THREE.Color(hex));
        this.palettes = { iShirt: palette(SHIRTS), iTrousers: palette(PANTS), iSkin: palette(SKINS), iHair: palette(HAIRS) };
    }

    draw(people, time, camera) {
        const { pose } = this;
        const eye = camera.position;
        const used = [0, 0];
        let shadows = 0;
        people.forEach((one) => {
            const away = Math.hypot(one.x - eye.x, one.y - eye.y, one.z - eye.z);
            // Too small to see beyond this, so not worth drawing.
            if (one.fade < 0.02 || away > SIGHT) {
                return;
            }
            const which = one.look > 0.5 ? 1 : 0;
            const { mesh, extra } = this.groups[which];
            const i = used[which]++;
            pose.position.set(one.x, one.y, one.z);
            pose.rotation.set(0, one.heading, 0);
            pose.scale.setScalar(one.size * one.fade);
            pose.updateMatrix();
            mesh.setMatrixAt(i, pose.matrix);
            Object.entries(this.palettes).forEach(([name, colours], k) => {
                const c = colours[Math.floor(((one.paint * (k * 7 + 3) + one.look * 5) % 1) * colours.length)];
                extra[name].setXYZ(i, c.r, c.g, c.b);
            });
            const talking = one.state === 'talk';
            // One full stride covers about six hundredths of a tile.
            extra.iMove.setXYZW(i, talking ? time * 4 + one.look * 9 : one.stride * 105, one.moving, one.sitting ? 1 : 0, talking ? 1 : 0);
            pose.position.y = one.y + 0.002;
            pose.updateMatrix();
            this.shadows.setMatrixAt(shadows++, pose.matrix);
        });
        this.groups.forEach(({ mesh, extra }, i) => {
            mesh.count = used[i];
            mesh.instanceMatrix.needsUpdate = true;
            Object.values(extra).forEach((attribute) => { attribute.needsUpdate = true; });
        });
        this.shadows.count = shadows;
        this.shadows.instanceMatrix.needsUpdate = true;
    }
}

export { person };
