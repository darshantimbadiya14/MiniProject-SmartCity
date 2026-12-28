import * as THREE from 'three';

/**
 * Surfaces. Photographic textures (Poly Haven, CC0) for the broad ones, and
 * painted canvases for facades, foliage and water ripples.
 */

const BASE = new URL('../../../textures/', import.meta.url).href;
const loader = new THREE.TextureLoader();
const pending = [];

/** Resolves once every photographic texture has arrived. */
export const texturesReady = () => Promise.all(pending);

export function photo(name, { srgb = true } = {}) {
    let done;
    pending.push(new Promise((resolve) => { done = resolve; }));
    const texture = loader.load(BASE + name + '.jpg', done, undefined, done);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    if (srgb) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    return texture;
}

export function canvasTexture(width, height, draw, { srgb = true, repeat = true } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    if (repeat) {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    }
    if (srgb) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    texture.anisotropy = 4;
    return texture;
}

/** Small repeatable random generator, so facades look the same every visit. */
export function rng(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const FACADE = 512;
const BAYS = 4;

/**
 * A 4x4 block of windows as three matching maps: what you see by day, which
 * rooms are lit at night, and where the glass is smooth.
 */
function facade(seed, { wall, frame, paintBay, lit, metal = 0 }) {
    const cell = FACADE / BAYS;
    const bays = [];
    const random = rng(seed);
    for (let row = 0; row < BAYS; row++) {
        for (let col = 0; col < BAYS; col++) {
            bays.push({ x: col * cell, y: row * cell, a: random(), b: random(), c: random() });
        }
    }

    const map = canvasTexture(FACADE, FACADE, (ctx) => {
        ctx.fillStyle = wall;
        ctx.fillRect(0, 0, FACADE, FACADE);
        const grain = rng(seed + 1);
        for (let i = 0; i < 2600; i++) {
            ctx.fillStyle = grain() > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.035)';
            ctx.fillRect(grain() * FACADE, grain() * FACADE, 2 + grain() * 5, 2 + grain() * 12);
        }
        bays.forEach((bay) => paintBay(ctx, bay, cell, frame, 'day'));
    });
    const emissiveMap = canvasTexture(FACADE, FACADE, (ctx) => {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, FACADE, FACADE);
        bays.filter((bay) => bay.a < lit).forEach((bay) => paintBay(ctx, bay, cell, frame, 'night'));
    });
    const smooth = canvasTexture(FACADE, FACADE, (ctx) => {
        ctx.fillStyle = `rgb(0,225,${metal})`; // green = roughness, blue = metalness
        ctx.fillRect(0, 0, FACADE, FACADE);
        bays.forEach((bay) => paintBay(ctx, bay, cell, frame, 'smooth'));
    }, { srgb: false });

    return { map, emissiveMap, roughnessMap: smooth, metalnessMap: smooth };
}

const GLOW = ['#ffd79a', '#ffc56e', '#ffe6bd', '#dbe8ff'];

function glass(ctx, x, y, w, h, bay, mode) {
    if (mode === 'smooth') {
        ctx.fillStyle = 'rgb(0,28,90)';
        ctx.fillRect(x, y, w, h);
        return;
    }
    if (mode === 'night') {
        const glow = ctx.createLinearGradient(0, y, 0, y + h);
        glow.addColorStop(0, GLOW[Math.floor(bay.b * GLOW.length)]);
        glow.addColorStop(1, '#8a5a26');
        ctx.fillStyle = glow;
        ctx.fillRect(x, y, w, h);
        return;
    }
    const sky = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
    sky.addColorStop(0, '#a9c3d0');
    sky.addColorStop(0.45, '#5d7685');
    sky.addColorStop(1, '#33454f');
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);
    if (bay.c > 0.45) { // curtains or a blind, drawn part of the way
        ctx.fillStyle = bay.c > 0.75 ? 'rgba(236,228,210,.7)' : 'rgba(180,170,155,.55)';
        ctx.fillRect(x, y, w, h * (0.2 + bay.b * 0.4));
    }
}

function flatWindow(ctx, bay, cell, frame, mode) {
    const w = cell * 0.52;
    const h = cell * 0.56;
    const x = bay.x + (cell - w) / 2;
    const y = bay.y + cell * 0.18;
    if (mode === 'day') {
        ctx.fillStyle = 'rgba(0,0,0,.28)';
        ctx.fillRect(x - 7, y - 7, w + 14, h + 12);
        ctx.fillStyle = frame;
        ctx.fillRect(x - 5, y - 4, w + 10, h + 8);
    }
    glass(ctx, x, y, w / 2 - 2, h, bay, mode);
    glass(ctx, x + w / 2 + 2, y, w / 2 - 2, h, bay, mode);
    if (mode === 'day') {
        ctx.fillStyle = '#e9e4d8';
        ctx.fillRect(x - 9, y + h + 4, w + 18, 6);
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.fillRect(x - 9, y + h + 10, w + 18, 6);
    }
}

function curtainWall(ctx, bay, cell, frame, mode) {
    const spandrel = cell * 0.24;
    if (mode === 'day') {
        ctx.fillStyle = '#5b707c';
        ctx.fillRect(bay.x, bay.y, cell, cell);
    }
    if (mode === 'smooth') {
        ctx.fillStyle = 'rgb(0,60,120)';
        ctx.fillRect(bay.x, bay.y, cell, cell);
    }
    glass(ctx, bay.x + 3, bay.y + spandrel, cell / 2 - 5, cell - spandrel - 4, { ...bay, c: bay.c * 0.5 }, mode);
    glass(ctx, bay.x + cell / 2 + 2, bay.y + spandrel, cell / 2 - 5, cell - spandrel - 4, { ...bay, c: bay.b * 0.5 }, mode);
    if (mode === 'day') {
        ctx.fillStyle = frame;
        ctx.fillRect(bay.x, bay.y, 3, cell);
        ctx.fillRect(bay.x + cell / 2 - 1.5, bay.y, 3, cell);
        ctx.fillRect(bay.x, bay.y + spandrel - 3, cell, 3);
    }
}

function clusterTexture(seed, palette, leaf) {
    return canvasTexture(256, 256, (ctx, w, h) => {
        const random = rng(seed);
        for (let i = 0; i < 520; i++) {
            const angle = random() * Math.PI * 2;
            const reach = Math.sqrt(random()) * w * 0.43;
            ctx.save();
            ctx.translate(w / 2 + Math.cos(angle) * reach, h / 2 + Math.sin(angle) * reach);
            ctx.rotate(random() * Math.PI * 2);
            ctx.fillStyle = palette[Math.floor(random() * palette.length)];
            ctx.beginPath();
            ctx.ellipse(0, 0, leaf[0] * (0.7 + random() * 0.6), leaf[1] * (0.7 + random() * 0.6), 0, 0, 7);
            ctx.fill();
            ctx.restore();
        }
    }, { repeat: false });
}

/** Tiling ripples: a sum of waves that all repeat across the canvas. */
function rippleNormals() {
    const random = rng(9);
    const waves = Array.from({ length: 22 }, () => ({
        x: Math.round((random() - 0.5) * 14), y: Math.round((random() - 0.5) * 14),
        phase: random() * 7, size: 0.4 + random() * 0.6,
    }));
    return canvasTexture(128, 128, (ctx, w, h) => {
        const image = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let dx = 0;
                let dy = 0;
                waves.forEach((wave) => {
                    const slope = Math.cos((x * wave.x + y * wave.y) / w * Math.PI * 2 + wave.phase) * wave.size;
                    dx += slope * wave.x;
                    dy += slope * wave.y;
                });
                const i = (y * w + x) * 4;
                image.data[i] = 128 + dx * 4;
                image.data[i + 1] = 128 + dy * 4;
                image.data[i + 2] = 255;
                image.data[i + 3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
    }, { srgb: false });
}

/** Leaf cards borrow the crown's rounded normals, so both sides shade alike. */
export function foliageMaterial(map, uniforms, sway = 0.05) {
    const material = new THREE.MeshStandardMaterial({
        map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, vertexColors: true, envMapIntensity: 0.5,
    });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
            #include <begin_vertex>
            #ifdef USE_INSTANCING
                float gust = uTime * 1.3 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
                transformed.x += sin(gust + position.y * 3.0) * ${sway.toFixed(3)} * position.y;
                transformed.z += cos(gust * 0.8 + position.x * 4.0) * ${(sway * 0.6).toFixed(3)} * position.y;
            #endif`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
            THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0'));
    };
    return material;
}

export function createMaterials(uniforms) {
    const standard = (options) => new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
    const lights = []; // materials that glow after dark
    const lit = (material, strength) => {
        material.emissive = new THREE.Color(0xffffff);
        material.emissiveIntensity = 0;
        lights.push({ material, strength });
        return material;
    };

    const apartment = facade(11, { wall: '#d9d0c2', frame: '#f3efe6', paintBay: flatWindow, lit: 0.55 });
    const civic = facade(23, { wall: '#e8e6df', frame: '#7b8a93', paintBay: flatWindow, lit: 0.7 });
    const office = facade(37, { wall: '#5b707c', frame: '#ccd6da', paintBay: curtainWall, lit: 0.5, metal: 60 });

    const materials = {
        paint: standard({ roughness: 0.75 }),
        steel: standard({ roughness: 0.38, metalness: 0.75 }),
        plaster: standard({ map: photo('plaster'), normalMap: photo('plaster-normal', { srgb: false }), roughness: 0.9 }),
        brick: standard({ map: photo('brick'), color: new THREE.Color(1.5, 1.4, 1.35), normalMap: photo('brick-normal', { srgb: false }), roughness: 0.92 }),
        concrete: standard({ map: photo('concrete'), color: new THREE.Color(4.1, 5, 6.4), roughness: 0.9 }),
        tiles: standard({ map: photo('tiles'), normalMap: photo('tiles-normal', { srgb: false }), roughness: 0.82 }),
        slate: standard({ map: photo('slate'), normalMap: photo('slate-normal', { srgb: false }), roughness: 0.8 }),
        corrugated: standard({ map: photo('corrugated'), color: new THREE.Color(3.3, 3.3, 3.9), normalMap: photo('corrugated-normal', { srgb: false }), roughness: 0.55, metalness: 0.35 }),
        paving: standard({ map: photo('paving'), color: new THREE.Color(1.75, 1.95, 2.25), normalMap: photo('paving-normal', { srgb: false }), roughness: 0.92 }),
        lawn: standard({ map: photo('grass'), roughness: 1 }),
        glass: standard({ color: 0x33505f, roughness: 0.08, metalness: 0.55 }),
        window: lit(standard({ color: 0x40525d, roughness: 0.12, metalness: 0.4, emissive: 0xffc678 }), 0.9),
        lamp: lit(standard({ color: 0xfff3d8 }), 2.2),
        apartment: lit(standard({ ...apartment, metalness: 1, roughness: 1 }), 0.95),
        civic: lit(standard({ ...civic, metalness: 1, roughness: 1 }), 0.95),
        office: lit(standard({ ...office, metalness: 1, roughness: 1 }), 0.85),
        water: new THREE.MeshStandardMaterial({ color: 0x2b6f80, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.9 }),
        leaves: foliageMaterial(clusterTexture(3, ['#5b7a3c', '#4a6b32', '#6d8746', '#3c5a2b', '#7e9250'], [9, 4.5]), uniforms),
        needles: foliageMaterial(clusterTexture(5, ['#365c37', '#2a4d30', '#44693d', '#1f3f28'], [20, 3.4]), uniforms, 0.025),
    };
    materials.window.emissive.set(0xffc06a);
    materials.lamp.emissive.set(0xffdca3);
    materials.water.normalMap = rippleNormals();
    materials.water.normalScale.set(0.35, 0.35);

    return {
        ...materials,
        setNight(amount) {
            lights.forEach(({ material, strength }) => { material.emissiveIntensity = strength * amount; });
        },
    };
}
