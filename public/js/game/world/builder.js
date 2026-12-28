import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Texture repeats per tile of length, so bricks are brick-sized everywhere. */
const SCALE = {
    plaster: [1.2, 1.2], brick: [2.6, 2.6], concrete: [1, 1], tiles: [2.4, 2.4], slate: [2, 2],
    corrugated: [3, 3], paving: [2.4, 2.4], lawn: [0.8, 0.8],
    apartment: [1 / 0.72, 1 / 0.88], civic: [1 / 0.8, 1 / 1.04], office: [1 / 0.6, 1 / 0.76],
};

/**
 * Collects simple solids and merges them into one geometry per surface. A
 * detailed building therefore costs a handful of draw calls, not hundreds.
 */
export class Builder {
    constructor() {
        this.parts = {};
        this.chimneys = []; // where smoke comes out
    }

    add(surface, geometry, x, y, z, color = 0xffffff, { rx = 0, ry = 0, rz = 0, uv } = {}) {
        geometry = geometry.index ? geometry.toNonIndexed() : geometry;
        geometry.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z);

        const { position, normal } = geometry.attributes;
        const [su, sv] = SCALE[surface] || [1, 1];
        const uvs = new Float32Array(position.count * 2);
        const colors = new Float32Array(position.count * 3);
        const c = new THREE.Color(color);
        for (let i = 0; i < position.count; i++) {
            const nx = Math.abs(normal.getX(i));
            const ny = Math.abs(normal.getY(i));
            const nz = Math.abs(normal.getZ(i));
            const px = position.getX(i);
            const py = position.getY(i);
            const pz = position.getZ(i);
            // Project the texture along whichever way the face points.
            const steep = ny < 0.85;
            uvs[i * 2] = (steep ? (nx > nz ? pz : px) : px) * su;
            uvs[i * 2 + 1] = (steep ? py / Math.max(0.45, Math.sqrt(1 - ny * ny)) : pz) * sv;
            colors.set([c.r, c.g, c.b], i * 3);
        }
        if (!uv) {
            geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        (this.parts[surface] ||= []).push(geometry);
        return this;
    }

    /** y is the bottom of the box. */
    box(surface, w, h, d, x, y, z, color, options) {
        return this.add(surface, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, color, options);
    }

    cyl(surface, top, bottom, h, x, y, z, color, sides = 12, options) {
        return this.add(surface, new THREE.CylinderGeometry(top, bottom, h, sides), x, y + h / 2, z, color, options);
    }

    ball(surface, r, x, y, z, color, detail = 1) {
        return this.add(surface, new THREE.IcosahedronGeometry(r, detail), x, y, z, color);
    }

    /** Pitched roof with its ridge along x, gable walls included. */
    gable(surface, w, h, d, x, y, z, color, { over = 0.05, wall = 'plaster', wallColor = 0xffffff, ry = 0 } = {}) {
        const hw = w / 2;
        const hd = d / 2;
        const drop = h * (over / hd);
        const thick = 0.022;
        const slope = (sign) => {
            const p = [
                [-hw - over, h, 0], [hw + over, h, 0], [hw + over, -drop, sign * (hd + over)], [-hw - over, -drop, sign * (hd + over)],
            ];
            const q = p.map(([a, b, c]) => [a, b + thick, c]);
            const quad = (a, b, c, e) => (sign > 0 ? [a, c, b, a, e, c] : [a, b, c, a, c, e]);
            return [
                ...quad(q[0], q[1], q[2], q[3]), ...quad(p[1], p[0], p[3], p[2]),
                ...quad(q[3], q[2], p[2], p[3]), ...quad(q[0], q[3], p[3], p[0]), ...quad(q[2], q[1], p[1], p[2]),
            ].flat();
        };
        const roof = new THREE.BufferGeometry();
        roof.setAttribute('position', new THREE.Float32BufferAttribute([...slope(1), ...slope(-1)], 3));
        roof.computeVertexNormals();
        this.add(surface, roof, x, y, z, color, { ry });

        const ends = new THREE.BufferGeometry();
        ends.setAttribute('position', new THREE.Float32BufferAttribute([
            hw, 0, hd, hw, 0, -hd, hw, h, 0, -hw, 0, -hd, -hw, 0, hd, -hw, h, 0,
        ], 3));
        ends.computeVertexNormals();
        return this.add(wall, ends, x, y, z, wallColor, { ry });
    }

    hip(surface, w, h, d, x, y, z, color, over = 0.05) {
        const geometry = new THREE.CylinderGeometry(Math.SQRT1_2 * 0.12, Math.SQRT1_2, h, 4, 1);
        geometry.rotateY(Math.PI / 4).scale(w + over * 2, 1, d + over * 2);
        const flat = geometry.toNonIndexed();
        flat.computeVertexNormals();
        return this.add(surface, flat, x, y + h / 2, z, color);
    }

    /** A framed window on one side: front, back, left or right. */
    window(side, w, h, along, y, face, frame = 0xf1ede2) {
        const spin = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 }[side];
        const place = (surface, pw, ph, pd, dx, py, out, color) => {
            const local = along + dx;
            const x = Math.cos(spin) * local + Math.sin(spin) * (face + out);
            const z = -Math.sin(spin) * local + Math.cos(spin) * (face + out);
            this.box(surface, pw, ph, pd, x, py, z, color, { ry: spin });
        };
        place('paint', w + 0.024, h + 0.024, 0.014, 0, y - 0.012, 0.003, frame);
        place('window', w, h, 0.008, 0, y, 0.009, 0xffffff);
        place('paint', 0.008, h, 0.012, 0, y, 0.011, frame);
        place('paint', w + 0.05, 0.014, 0.034, 0, y - 0.026, 0.012, frame);
        return this;
    }

    windows(side, count, span, w, h, y, face, frame) {
        for (let i = 0; i < count; i++) {
            this.window(side, w, h, count === 1 ? 0 : -span / 2 + (span / (count - 1)) * i, y, face, frame);
        }
        return this;
    }

    door(x, z, color = 0x5a3a26, w = 0.1, h = 0.19) {
        this.box('paint', w + 0.03, h + 0.016, 0.014, x, 0.012, z + 0.002, 0xf1ede2);
        this.box('paint', w, h, 0.012, x, 0.012, z + 0.007, color);
        return this.box('paint', w + 0.07, 0.012, 0.07, x, 0, z + 0.035, 0xb9b2a4);
    }

    /** A small tree, bush or hedge built from leaf cards. */
    crown(surface, x, y, z, rx, ry, cards, size, seed, color = 0xffffff) {
        const geometry = crownGeometry(rx, ry, cards, size, seed);
        return this.add(surface, geometry, x, y, z, color, { uv: true });
    }

    tree(x, z, scale = 1, seed = 1) {
        this.cyl('paint', 0.01 * scale, 0.018 * scale, 0.16 * scale, x, 0, z, 0x5b4632, 6);
        return this.crown('leaves', x, 0.25 * scale, z, 0.115 * scale, 0.13 * scale, 14, 0.15 * scale, seed);
    }

    bush(x, z, size = 0.06, seed = 2) {
        return this.crown('leaves', x, size * 0.6, z, size * 0.8, size * 0.6, 7, size * 1.6, seed, 0xd8e6c4);
    }

    hedge(x, z, w, d) {
        const long = Math.max(w, d);
        const count = Math.max(2, Math.round(long / 0.09));
        this.box('paint', w, 0.075, d, x, 0, z, 0x3f5f2a);
        for (let i = 0; i < count; i++) {
            const t = (i + 0.5) / count - 0.5;
            this.crown('leaves', x + (w > d ? t * w : 0), 0.06, z + (w > d ? 0 : t * d), 0.035, 0.035, 4, 0.1, i + 7, 0xb9cf9c);
        }
        return this;
    }

    finish() {
        const geometries = {};
        Object.entries(this.parts).forEach(([surface, list]) => {
            geometries[surface] = mergeGeometries(list.map((g) => {
                Object.keys(g.attributes).forEach((name) => {
                    if (!['position', 'normal', 'uv', 'color'].includes(name)) {
                        g.deleteAttribute(name);
                    }
                });
                return g;
            }));
            list.forEach((g) => g.dispose());
        });
        return { geometries, chimneys: this.chimneys };
    }
}

/** Leaf cards scattered over an ellipsoid, shaded as if it were one round mass. */
export function crownGeometry(rx, ry, cards, size, seed) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const point = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const out = new THREE.Vector3();
    for (let i = 0; i < cards; i++) {
        const y = 1 - ((i + 0.5) / cards) * 1.75;
        const ring = Math.sqrt(Math.max(0, 1 - y * y));
        const angle = i * 2.39996 + seed;
        const reach = 0.72 + ((i * 7 + seed * 3) % 5) * 0.06;
        out.set(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
        point.set(out.x * rx * reach, out.y * ry * reach, out.z * rx * reach);
        right.set(-out.z, 0.35 * Math.sin(i * 1.7), out.x).normalize();
        if (right.lengthSq() < 0.1) {
            right.set(1, 0, 0);
        }
        up.crossVectors(out, right).normalize();
        const half = size * (0.42 + ((i * 3 + seed) % 4) * 0.05);
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
            const px = point.x + (right.x * a + up.x * b) * half;
            const py = point.y + (right.y * a + up.y * b) * half;
            const pz = point.z + (right.z * a + up.z * b) * half;
            positions.push(px, py, pz);
            const n = new THREE.Vector3(px / rx, py / ry + 0.35, pz / rx).normalize();
            normals.push(n.x, n.y, n.z);
            uvs.push((a + 1) / 2, (b + 1) / 2);
        });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return geometry;
}
