import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Builds small rounded models, such as vehicles and people, as one geometry. Each
 * piece carries a number saying what it is made of, which its shader understands.
 */
export class Sculpt {
    /** Fewer sides and no small parts when "rough" is set, for seeing from far away. */
    constructor(rough = false) {
        this.rough = rough;
        this.pieces = [];
        this.limb = 0;
    }

    add(geometry, part, colour = 0xffffff) {
        const count = geometry.attributes.position.count;
        const c = new THREE.Color(colour);
        const fill = (size, values) => new THREE.BufferAttribute(new Float32Array(count * size).map((_, i) => values[i % size]), size);
        geometry.deleteAttribute('uv');
        geometry.setAttribute('color', fill(3, [c.r, c.g, c.b]));
        geometry.setAttribute('part', fill(1, [part]));
        geometry.setAttribute('limb', fill(1, [this.limb]));
        if (!geometry.index) {
            geometry.setIndex(Array.from({ length: count }, (_, i) => i));
        }
        this.pieces.push(geometry);
        return this;
    }

    /**
     * A smooth skin through a series of rounded-rectangle rings.
     * Each ring: [position along the axis, half width, low, high]. With axis "z" the
     * rings stand up along the length; with "y" they lie flat, one above another, and
     * low and high are the back and front.
     */
    loft(rings, part, colour, { axis = 'z', square = 4, around = 16, x: offset = 0 } = {}) {
        if (this.rough) {
            around = 8;
        }
        const positions = [];
        const indices = [];
        rings.forEach(([at, half, low, high]) => {
            const middle = (low + high) / 2;
            const tall = (high - low) / 2;
            for (let i = 0; i < around; i++) {
                const a = ((i + 0.5) / around) * Math.PI * 2;
                const c = Math.cos(a);
                const s = Math.sin(a);
                const across = Math.sign(c) * Math.abs(c) ** (2 / square) * half + offset;
                const up = middle + Math.sign(s) * Math.abs(s) ** (2 / square) * tall;
                positions.push(...(axis === 'z' ? [across, up, at] : [across, at, up]));
            }
        });
        const flip = axis === 'y';
        const face = (a, b, c) => indices.push(...(flip ? [a, c, b] : [a, b, c]));
        for (let r = 0; r < rings.length - 1; r++) {
            for (let i = 0; i < around; i++) {
                const a = r * around + i;
                const b = r * around + (i + 1) % around;
                face(a, b, a + around);
                face(b, b + around, a + around);
            }
        }
        const last = (rings.length - 1) * around;
        for (let i = 1; i < around - 1; i++) {
            face(0, i + 1, i);
            face(last, last + i, last + i + 1);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        return this.add(geometry, part, colour);
    }

    box(w, h, d, x, y, z, part, colour, { rx = 0, ry = 0, rz = 0 } = {}) {
        if (this.rough && Math.max(w * h, h * d, w * d) < 0.0001) {
            return this;
        }
        return this.add(new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), part, colour);
    }

    ball(rx, ry, rz, x, y, z, part, colour, detail = 10) {
        if (this.rough) {
            detail = 5;
        }
        return this.add(new THREE.SphereGeometry(1, detail, Math.max(5, Math.round(detail * 0.7))).scale(rx, ry, rz).translate(x, y, z), part, colour);
    }

    /** A thin straight bar between two points. */
    bar(from, to, thick, part, colour) {
        if (this.rough && thick < 0.004) {
            return this;
        }
        const a = new THREE.Vector3(...from);
        const b = new THREE.Vector3(...to);
        const pose = new THREE.Object3D();
        pose.position.copy(a).add(b).multiplyScalar(0.5);
        pose.lookAt(b);
        pose.updateMatrix();
        return this.add(new THREE.BoxGeometry(thick, thick, a.distanceTo(b)).applyMatrix4(pose.matrix), part, colour);
    }

    /** Mirrors a piece to both sides. */
    both(make) {
        [-1, 1].forEach((side) => make(side));
        return this;
    }

    finish() {
        const merged = mergeGeometries(this.pieces);
        this.pieces.forEach((piece) => piece.dispose());
        return merged;
    }
}
