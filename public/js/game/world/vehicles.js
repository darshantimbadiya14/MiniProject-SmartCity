import * as THREE from 'three';
import { canvasTexture } from './materials.js';
import { Sculpt } from './sculpt.js';
import { KINDS } from './traffic.js';

/** What a piece is made of. The shader below reads these numbers. */
const PLAIN = 0;
const PAINT = 1;
const GLASS = 2;
const HEAD = 3;
const TAIL = 4;
const METAL = 5;
const LEFT = 6;
const RIGHT = 7;

const TYRE = 0x15171a;
const TRIM = 0x23272a;

const PAINTS = {
    hatchback: [0xf0efe9, 0xc3c8cb, 0xa3232a, 0x1d5fa8, 0xd87a1f, 0x8c9196, 0x3f7f5a, 0xf0efe9],
    sedan: [0xf0efe9, 0xb9bec2, 0x1c2126, 0x243a5c, 0x6e1f26, 0x8c9196, 0xf0efe9, 0x5a4a3a],
    suv: [0xf0efe9, 0x23292d, 0x5c3a2a, 0x37536e, 0xaeb4b7, 0x4f5a45, 0x8e1f20],
    taxi: [0xf2b51d], rickshaw: [0x1f7a45], motorbike: [0xb3262a, 0x1c2126, 0x1d5fa8, 0x3a3f43],
    van: [0xf0efe9, 0xd9dcd9, 0x2c6f9e, 0xe0a22e], truck: [0xc65a28, 0x1f6f8b, 0xb3262a, 0xe0a22e, 0x3b6b45], bus: [0xb8382c, 0x1f6fa3, 0x2f7d55],
};

function wheels(s, x, axles, r, width = 0.013) {
    if (s.rough) {
        axles.forEach((z) => s.add(new THREE.CylinderGeometry(r, r, x * 2 + width, 8).rotateZ(Math.PI / 2).translate(0, r, z), PLAIN, TYRE));
        return;
    }
    axles.forEach((z) => s.both((side) => {
        s.add(new THREE.CylinderGeometry(r, r, width, 14).rotateZ(Math.PI / 2).translate(side * x, r, z), PLAIN, TYRE);
        s.add(new THREE.CylinderGeometry(r * 0.58, r * 0.58, width + 0.0012, 10).rotateZ(Math.PI / 2).translate(side * x, r, z), METAL, 0xb9bec1);
        // The dark of the wheel arch, set into the body.
        s.add(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 0.003, 14).rotateZ(Math.PI / 2).translate(side * (x - 0.0015), r * 1.02, z), PLAIN, 0x0d0f10);
    }));
}

/** Glasshouse: windows all round under a painted roof, with pillars between them. */
function cabin(s, { low, high, back, front, topBack, topFront, half, topHalf, middle = [], roof = PAINT, roofColour }) {
    s.loft([[low, half, back, front], [high, topHalf, topBack, topFront]], GLASS, 0x1d2a31, { axis: 'y', square: 9 });
    s.loft([[high - 0.001, topHalf + 0.0012, topBack - 0.001, topFront + 0.001], [high + 0.004, topHalf * 0.97, topBack + 0.003, topFront - 0.004],
        [high + 0.006, topHalf * 0.8, topBack + 0.012, topFront - 0.014]], roof, roofColour, { axis: 'y', square: 6 });
    s.both((side) => {
        const pillar = (z, topZ) => s.bar([side * half * 0.965, low, z], [side * topHalf * 0.985, high, topZ], 0.0045, roof, roofColour);
        pillar(front - 0.004, topFront - 0.002);
        pillar(back + 0.004, topBack + 0.002);
        middle.forEach((t) => pillar(back + (front - back) * t, topBack + (topFront - topBack) * t));
    });
}

function lights(s, x, y, front, back, { w = 0.017, h = 0.008, tall = 0.009 } = {}) {
    s.both((side) => {
        s.box(w, h, 0.006, side * x, y, front, HEAD, 0xf4f6f2);
        s.box(w * 0.4, h * 0.8, 0.006, side * (x + w * 0.55), y - 0.001, front - 0.004, side > 0 ? LEFT : RIGHT, 0xd98a2b);
        s.box(w, tall, 0.006, side * x, y + 0.004, back, TAIL, 0x9c1711);
        s.box(w * 0.4, tall * 0.6, 0.006, side * (x + w * 0.5), y - 0.002, back + 0.002, side > 0 ? LEFT : RIGHT, 0xd98a2b);
    });
}

function car(s, { length, width = 0.043, bonnet, boot, waist, roof, cab, ride = 0.011, wheel = 0.0165, trim = false }) {
    const l = length / 2;
    s.loft([
        [-l, width * 0.8, ride + 0.008, boot - 0.008], [-l + 0.006, width * 0.96, ride + 0.002, boot - 0.001], [-l * 0.62, width, ride, waist],
        [0, width, ride, waist], [l * 0.42, width, ride, waist - 0.001], [l * 0.62, width * 0.99, ride, bonnet + 0.002],
        [l - 0.012, width * 0.95, ride + 0.001, bonnet - 0.003], [l, width * 0.78, ride + 0.007, bonnet - 0.012],
    ], PAINT, 0xffffff, { square: 5, around: 20 });
    cabin(s, { low: waist - 0.003, high: roof, half: width * 0.93, topHalf: width * 0.76, ...cab });
    s.box(width * 1.1, 0.008, 0.006, 0, ride + 0.013, l - 0.002, PLAIN, 0x121416); // grille
    s.box(width * 1.75, 0.006, 0.008, 0, ride + 0.004, l - 0.005, PLAIN, TRIM);
    s.box(width * 1.75, 0.006, 0.008, 0, ride + 0.004, -l + 0.005, PLAIN, TRIM);
    s.box(0.02, 0.0055, 0.003, 0, ride + 0.013, -l - 0.0005, PLAIN, 0xeceae0);
    s.both((side) => {
        s.box(0.007, 0.005, 0.005, side * (width + 0.003), waist + 0.002, cab.front - 0.012, PAINT, 0xffffff);
        s.box(0.001, 0.0015, l * 1.05, side * (width + 0.0002), waist - 0.009, -l * 0.08, PLAIN, 0x4a4d50); // door line
        s.box(0.0012, 0.002, 0.008, side * (width + 0.0004), waist - 0.006, -l * 0.3, METAL, 0xd0d4d6);
        s.box(0.0012, 0.002, 0.008, side * (width + 0.0004), waist - 0.006, l * 0.08, METAL, 0xd0d4d6);
    });
    if (trim) {
        s.both((side) => s.box(0.003, 0.007, length * 0.8, side * width, ride + 0.004, 0, PLAIN, TRIM).bar([side * width * 0.68, roof + 0.009, cab.topBack + 0.008], [side * width * 0.68, roof + 0.009, cab.topFront - 0.008], 0.003, METAL, 0xb0b5b8));
    }
    lights(s, width * 0.7, (bonnet + ride) / 2 + 0.006, l - 0.004, -l + 0.0015);
    wheels(s, width - 0.004, [-l * 0.6, l * 0.62], wheel);
}

/** Every vehicle points along +z with its wheels on the ground. */
const MODELS = {
    hatchback(s) {
        car(s, { length: 0.185, bonnet: 0.041, boot: 0.05, waist: 0.047, roof: 0.073, cab: { back: -0.088, front: 0.046, topBack: -0.072, topFront: 0.014, middle: [0.5] } });
    },
    sedan(s) {
        car(s, { length: 0.215, bonnet: 0.04, boot: 0.046, waist: 0.046, roof: 0.07, cab: { back: -0.074, front: 0.048, topBack: -0.044, topFront: 0.012, middle: [0.5] } });
    },
    suv(s) {
        car(s, { length: 0.215, width: 0.046, bonnet: 0.051, boot: 0.057, waist: 0.055, roof: 0.085, ride: 0.016, wheel: 0.0195, trim: true, cab: { back: -0.102, front: 0.05, topBack: -0.09, topFront: 0.022, middle: [0.36, 0.68] } });
    },
    taxi(s) {
        car(s, { length: 0.21, bonnet: 0.041, boot: 0.047, waist: 0.047, roof: 0.073, cab: { back: -0.078, front: 0.05, topBack: -0.052, topFront: 0.014, middle: [0.5], roof: PLAIN, roofColour: 0x1b1d1f } });
        s.box(0.03, 0.009, 0.01, 0, 0.083, -0.018, HEAD, 0xfff0c0);
        s.both((side) => s.box(0.0012, 0.005, 0.15, side * 0.0434, 0.028, 0, PLAIN, 0x1b1d1f));
    },
    rickshaw(s) {
        s.loft([[-0.062, 0.03, 0.014, 0.036], [-0.054, 0.034, 0.011, 0.042], [0.0, 0.034, 0.011, 0.034], [0.034, 0.027, 0.012, 0.036], [0.058, 0.014, 0.018, 0.037], [0.066, 0.008, 0.022, 0.033]], PAINT, 0xffffff, { square: 4 });
        s.loft([[0.036, 0.018, 0.034, 0.052], [0.062, 0.027, 0.026, 0.036]], GLASS, 0x3a4a52, { axis: 'y', square: 8 }); // windscreen
        s.loft([[0.066, 0.032, -0.062, 0.04], [0.079, 0.032, -0.06, 0.036], [0.084, 0.024, -0.05, 0.026]], PLAIN, 0xe8b21c, { axis: 'y', square: 6 });
        s.box(0.062, 0.03, 0.004, 0, 0.053, -0.058, PLAIN, 0x15181a);
        s.box(0.054, 0.018, 0.016, 0, 0.044, -0.04, PLAIN, 0x4a2a22); // seat
        s.both((side) => s.bar([side * 0.031, 0.034, -0.056], [side * 0.031, 0.068, -0.056], 0.004, PLAIN, 0x15181a).bar([side * 0.031, 0.032, -0.008], [side * 0.031, 0.068, -0.006], 0.003, PLAIN, 0x15181a)
            .bar([side * 0.019, 0.034, 0.05], [side * 0.027, 0.066, 0.032], 0.003, PLAIN, 0x15181a).box(0.011, 0.006, 0.004, side * 0.024, 0.028, -0.063, TAIL, 0x9c1711));
        s.ball(0.0055, 0.0055, 0.004, 0, 0.03, 0.066, HEAD, 0xf4f6f2, 8);
        rider(s, -0.0, 0.034, 0.012, 0xb9a26a);
        s.add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.008, 12).rotateZ(Math.PI / 2).translate(0, 0.0125, 0.052), PLAIN, TYRE);
        wheels(s, 0.031, [-0.04], 0.0135, 0.009);
    },
    motorbike(s) {
        [-0.033, 0.034].forEach((z) => s.add(new THREE.CylinderGeometry(0.0155, 0.0155, 0.006, 14).rotateZ(Math.PI / 2).translate(0, 0.0155, z), PLAIN, TYRE)
            .add(new THREE.CylinderGeometry(0.009, 0.009, 0.0068, 10).rotateZ(Math.PI / 2).translate(0, 0.0155, z), METAL, 0xa9aeb1));
        s.loft([[-0.036, 0.004, 0.032, 0.038], [-0.018, 0.007, 0.028, 0.038], [0.004, 0.008, 0.024, 0.043], [0.018, 0.006, 0.026, 0.044], [0.026, 0.003, 0.034, 0.04]], PAINT, 0xffffff, { square: 2.6, around: 10 });
        s.box(0.013, 0.016, 0.02, 0, 0.02, 0.002, METAL, 0x6e7478).box(0.012, 0.004, 0.034, 0, 0.0405, -0.018, PLAIN, 0x17191b);
        s.bar([0, 0.0155, 0.034], [0, 0.05, 0.024], 0.004, METAL, 0x8f9598).bar([-0.017, 0.052, 0.02], [0.017, 0.052, 0.02], 0.003, PLAIN, 0x17191b);
        s.ball(0.005, 0.005, 0.004, 0, 0.044, 0.03, HEAD, 0xf4f6f2, 8).box(0.008, 0.004, 0.003, 0, 0.036, -0.038, TAIL, 0x9c1711);
        rider(s, 0, 0.042, -0.01, 0x3f5f7f, true);
    },
    van(s) {
        s.loft([[-0.125, 0.042, 0.018, 0.094], [-0.119, 0.045, 0.014, 0.1], [0.04, 0.045, 0.014, 0.1], [0.072, 0.044, 0.014, 0.088], [0.1, 0.044, 0.014, 0.056], [0.119, 0.042, 0.015, 0.048], [0.125, 0.036, 0.02, 0.04]], PAINT, 0xffffff, { square: 6, around: 20 });
        s.box(0.078, 0.03, 0.002, 0, 0.0735, 0.0868, GLASS, 0x1d2a31, { rx: -0.72 });
        s.both((side) => s.box(0.002, 0.024, 0.036, side * 0.0447, 0.073, 0.05, GLASS, 0x1d2a31).box(0.0015, 0.046, 0.0015, side * 0.0455, 0.054, 0.026, PLAIN, 0x5a5e61)
            .box(0.008, 0.01, 0.005, side * 0.05, 0.062, 0.078, PLAIN, TRIM));
        s.box(0.08, 0.007, 0.007, 0, 0.018, 0.122, PLAIN, TRIM).box(0.05, 0.008, 0.004, 0, 0.034, 0.1245, PLAIN, 0x121416);
        lights(s, 0.031, 0.038, 0.1205, -0.1235, { tall: 0.018, w: 0.012 });
        wheels(s, 0.041, [-0.075, 0.078], 0.0175);
    },
    truck(s) {
        s.loft([[0.098, 0.044, 0.018, 0.102], [0.104, 0.046, 0.016, 0.106], [0.15, 0.046, 0.016, 0.106], [0.172, 0.045, 0.016, 0.09], [0.18, 0.043, 0.018, 0.05]], PAINT, 0xffffff, { square: 7, around: 20 });
        s.box(0.08, 0.034, 0.002, 0, 0.079, 0.1735, GLASS, 0x1d2a31, { rx: -0.22 });
        s.both((side) => s.box(0.002, 0.026, 0.03, side * 0.0458, 0.08, 0.145, GLASS, 0x1d2a31).box(0.006, 0.02, 0.005, side * 0.054, 0.076, 0.17, PLAIN, TRIM));
        s.loft([[-0.18, 0.047, 0.032, 0.136], [0.088, 0.047, 0.032, 0.136]], PLAIN, 0xe9e6dc, { square: 14, around: 20 });
        for (let i = 0; i < 9; i++) {
            s.both((side) => s.box(0.0015, 0.096, 0.003, side * 0.0475, 0.084, -0.165 + i * 0.03, PLAIN, 0xc9c5b8));
        }
        s.box(0.003, 0.098, 0.003, 0, 0.084, -0.181, PLAIN, 0x9a978c).box(0.06, 0.012, 0.34, 0, 0.026, -0.01, PLAIN, 0x24282b);
        s.box(0.088, 0.01, 0.008, 0, 0.02, 0.178, PLAIN, TRIM).box(0.056, 0.014, 0.003, 0, 0.042, 0.1795, PLAIN, 0x121416);
        lights(s, 0.034, 0.03, 0.1795, -0.1795, { tall: 0.008, w: 0.014 });
        wheels(s, 0.041, [-0.128, -0.082, 0.134], 0.0205, 0.016);
    },
    bus(s) {
        s.loft([[-0.21, 0.044, 0.02, 0.126], [-0.204, 0.048, 0.016, 0.132], [0.198, 0.048, 0.016, 0.132], [0.208, 0.046, 0.017, 0.126], [0.21, 0.042, 0.022, 0.11]], PAINT, 0xffffff, { square: 8, around: 24 });
        s.both((side) => {
            s.box(0.002, 0.04, 0.37, side * 0.0478, 0.088, -0.006, GLASS, 0x1d2a31);
            for (let i = 0; i < 8; i++) {
                s.box(0.0026, 0.042, 0.004, side * 0.0479, 0.088, -0.165 + i * 0.045, PLAIN, 0x15181a);
            }
            s.box(0.002, 0.008, 0.4, side * 0.0481, 0.056, 0, PLAIN, 0xf3efe4).box(0.006, 0.02, 0.005, side * 0.056, 0.094, 0.204, PLAIN, TRIM);
        });
        s.box(0.002, 0.075, 0.034, 0.0485, 0.062, 0.168, GLASS, 0x263841).box(0.002, 0.075, 0.034, 0.0485, 0.062, -0.06, GLASS, 0x263841); // doors at the kerb
        s.box(0.082, 0.056, 0.003, 0, 0.084, 0.2092, GLASS, 0x1d2a31).box(0.074, 0.034, 0.003, 0, 0.094, -0.2092, GLASS, 0x1d2a31);
        s.box(0.05, 0.01, 0.003, 0, 0.121, 0.2088, HEAD, 0xffc861); // destination board
        s.box(0.06, 0.012, 0.09, 0, 0.137, -0.06, PLAIN, 0xe4e2da).box(0.05, 0.008, 0.05, 0, 0.135, 0.09, PLAIN, 0xe4e2da);
        lights(s, 0.034, 0.034, 0.209, -0.2085, { tall: 0.016, w: 0.014 });
        wheels(s, 0.043, [-0.125, 0.13], 0.0215, 0.014);
    },
};

function rider(s, x, y, z, shirt, helmet = false) {
    s.loft([[y, 0.009, z - 0.007, z + 0.006], [y + 0.012, 0.0105, z - 0.007, z + 0.007], [y + 0.024, 0.0115, z - 0.004, z + 0.008], [y + 0.029, 0.005, z, z + 0.007]], PLAIN, shirt, { axis: 'y', square: 2.6, around: 10 });
    s.ball(0.0062, 0.0075, 0.0068, x, y + 0.036, z + 0.005, PLAIN, helmet ? 0x202427 : 0x8d5a3b, 8);
    if (helmet) {
        s.box(0.0095, 0.004, 0.003, x, y + 0.036, z + 0.0105, GLASS, 0x39464d);
    } else {
        s.ball(0.0066, 0.005, 0.007, x, y + 0.0395, z + 0.0035, PLAIN, 0x15110f, 8);
    }
    s.both((side) => s.bar([side * 0.01, y + 0.022, z + 0.003], [side * 0.013, y + 0.01, z + 0.028], 0.0045, PLAIN, shirt)
        .bar([side * 0.007, y + 0.001, z], [side * 0.01, y - 0.004, z + 0.02], 0.007, PLAIN, 0x2b3138).bar([side * 0.01, y - 0.004, z + 0.02], [side * 0.01, y - 0.025, z + 0.012], 0.006, PLAIN, 0x2b3138));
}

/** One material for every vehicle: paint, glass, rubber and lamps in a single draw. */
function vehicleMaterial(uniforms) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.9 });
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = `attribute float part; attribute vec3 iPaint; attribute vec4 iLamps; varying float vPart; varying vec4 vLamps;
            ${shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
            vPart = part; vLamps = iLamps;
            if (abs(part - 1.0) < 0.5) vColor.rgb *= iPaint;`)}`;
        shader.fragmentShader = `varying float vPart; varying vec4 vLamps; uniform float uNight; uniform float uTime;
            ${shader.fragmentShader
                .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vPart < 0.5 ? 0.82 : vPart < 1.5 ? 0.24 : vPart < 2.5 ? 0.06 : vPart < 4.5 ? 0.2 : 0.35;`)
                .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vPart < 0.5 ? 0.0 : vPart < 1.5 ? 0.12 : vPart < 2.5 ? 0.45 : vPart > 4.5 && vPart < 5.5 ? 0.8 : 0.0;`)
                .replace('#include <emissivemap_fragment>', `
                    float blink = step(0.5, fract(uTime * 1.4 + vLamps.w));
                    if (vPart > 2.5 && vPart < 3.5) totalEmissiveRadiance += vColor.rgb * (0.12 + uNight * 2.6);
                    else if (vPart > 3.5 && vPart < 4.5) totalEmissiveRadiance += vec3(1.0, 0.09, 0.05) * (uNight * 0.5 + vLamps.x * 1.5);
                    else if (vPart > 5.5 && vPart < 6.5) totalEmissiveRadiance += vec3(1.0, 0.5, 0.05) * vLamps.y * blink * 2.0;
                    else if (vPart > 6.5) totalEmissiveRadiance += vec3(1.0, 0.5, 0.05) * vLamps.z * blink * 2.0;`)}`;
    };
    return material;
}

/** Draws whatever the traffic simulation says is on the road. */
export class Fleet {
    constructor(scene, uniforms, max) {
        this.night = { value: 0 };
        const material = vehicleMaterial({ uTime: uniforms.uTime, uNight: this.night });
        this.kinds = {};
        Object.keys(KINDS).flatMap((kind) => [[kind, false], [kind, true]]).forEach(([kind, rough]) => {
            const s = new Sculpt(rough);
            MODELS[kind](s);
            const geometry = s.finish();
            const room = Math.ceil(max * 0.45) + 4;
            const paint = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
            const lamps = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4);
            geometry.setAttribute('iPaint', paint);
            geometry.setAttribute('iLamps', lamps);
            const mesh = new THREE.InstancedMesh(geometry, material, room);
            mesh.frustumCulled = false;
            mesh.receiveShadow = true;
            mesh.count = 0;
            scene.add(mesh);
            this.kinds[kind + (rough ? ' far' : '')] = { mesh, paint, lamps, room, colours: PAINTS[kind].map((hex) => new THREE.Color(hex)) };
        });

        const soft = canvasTexture(64, 64, (ctx) => {
            ctx.filter = 'blur(6px)';
            ctx.fillStyle = '#000';
            ctx.fillRect(13, 11, 38, 42);
        }, { repeat: false });
        const beam = canvasTexture(64, 128, (ctx) => {
            const g = ctx.createRadialGradient(32, 128, 0, 32, 128, 122);
            g.addColorStop(0, 'rgba(255,238,200,.85)');
            g.addColorStop(1, 'rgba(255,238,200,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(22, 128);
            ctx.lineTo(4, 0);
            ctx.lineTo(60, 0);
            ctx.lineTo(42, 128);
            ctx.filter = 'blur(4px)';
            ctx.fill();
        }, { repeat: false });
        const flat = (map, options) => {
            const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...options }), max);
            mesh.frustumCulled = false;
            mesh.count = 0;
            scene.add(mesh);
            return mesh;
        };
        this.shadows = flat(soft, { opacity: 0.55 });
        this.beams = flat(beam, { blending: THREE.AdditiveBlending, opacity: 0 });
        this.shadows.renderOrder = 1;
        this.beams.renderOrder = 2;
        this.max = max;
        this.pose = new THREE.Object3D();
        this.pose.rotation.order = 'YXZ';
    }

    setNight(amount) {
        this.night.value = amount;
        this.beams.material.opacity = amount * 0.5;
        this.shadows.material.opacity = 0.55 - amount * 0.25;
    }

    /** "between" is how far to go from the last simulated step to the newest. */
    draw(cars, between, camera) {
        const { pose } = this;
        const used = {};
        const lit = this.night.value > 0.05;
        let shadows = 0;
        cars.forEach((car) => {
            const far = Math.hypot(car.x - camera.position.x, car.y - camera.position.y, car.z - camera.position.z) > 9;
            const name = far ? car.kind + ' far' : car.kind;
            const kind = this.kinds[name];
            const i = used[name] || 0;
            if (i >= kind.room || shadows >= this.max) {
                return;
            }
            used[name] = i + 1;
            const x = car.px + (car.x - car.px) * between;
            const y = car.py + (car.y - car.py) * between + 0.013;
            const z = car.pz + (car.z - car.pz) * between;
            const turn = Math.atan2(Math.sin(car.heading - car.ph), Math.cos(car.heading - car.ph));
            const heading = car.ph + turn * between;
            // Drives in from a side entrance rather than appearing out of nowhere.
            const size = Math.min(1, car.age * 2.5);
            pose.position.set(x, y, z);
            // Leans back when pulling away and dips when braking.
            pose.rotation.set(car.pitch + (car.lean || 0), heading, car.kind === 'motorbike' ? turn * -4 : 0);
            pose.scale.setScalar(size);
            pose.updateMatrix();
            kind.mesh.setMatrixAt(i, pose.matrix);
            const colour = kind.colours[Math.floor(car.paint * kind.colours.length)];
            kind.paint.setXYZ(i, colour.r, colour.g, colour.b);
            kind.lamps.setXYZW(i, car.braking, car.turning > 0 ? 1 : 0, car.turning < 0 ? 1 : 0, car.paint);

            const width = car.kind === 'motorbike' ? 0.05 : car.kind === 'rickshaw' ? 0.1 : 0.135;
            pose.position.y = y + 0.0025;
            pose.rotation.set(car.pitch, heading, 0);
            pose.scale.set(width * size, 1, (car.length + 0.075) * size);
            pose.updateMatrix();
            this.shadows.setMatrixAt(shadows, pose.matrix);
            if (lit) {
                const reach = car.length / 2 + 0.17;
                pose.position.set(x + Math.sin(heading) * reach, y + 0.004, z + Math.cos(heading) * reach);
                pose.scale.set(0.17 * size, 1, 0.36 * size);
                pose.updateMatrix();
                this.beams.setMatrixAt(shadows, pose.matrix);
            }
            shadows++;
        });
        Object.entries(this.kinds).forEach(([name, { mesh, paint, lamps }]) => {
            mesh.count = used[name] || 0;
            mesh.instanceMatrix.needsUpdate = paint.needsUpdate = lamps.needsUpdate = true;
        });
        this.shadows.count = shadows;
        this.shadows.instanceMatrix.needsUpdate = true;
        this.beams.count = lit ? shadows : 0;
        this.beams.instanceMatrix.needsUpdate = lit;
    }
}

export { MODELS as VEHICLES };
