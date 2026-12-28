/**
 * The shape of the land: pure maths, no rendering. Everything here is
 * deterministic, so every player's valley looks the same on every visit.
 */

export const GRID_SIZE = 20;

export const tileKey = (x, y) => x + ',' + y;

export function tileCenter(x, y) {
    return { x: x - GRID_SIZE / 2 + 0.5, z: y - GRID_SIZE / 2 + 0.5 };
}

/** Width and height swap when a structure is rotated a quarter turn. */
export function footprintSize(width, height, rotation) {
    return rotation === 90 || rotation === 270 ? { w: height, h: width } : { w: width, h: height };
}

export function footprintTiles(x, y, width, height, rotation) {
    const size = footprintSize(width, height, rotation);
    const tiles = [];
    for (let dx = 0; dx < size.w; dx++) {
        for (let dy = 0; dy < size.h; dy++) {
            tiles.push({ x: x + dx, y: y + dy });
        }
    }
    return tiles;
}

export function footprintCenter(x, y, width, height, rotation) {
    const size = footprintSize(width, height, rotation);
    return tileCenter(x + (size.w - 1) / 2, y + (size.h - 1) / 2);
}

export function seededRandom(x, y, salt) {
    let seed = (x * 374761393 + y * 668265263 + (salt || 0) * 2147483647) | 0;
    seed = (seed ^ (seed >>> 13)) * 1274126177;
    seed = seed ^ (seed >>> 16);
    return ((seed >>> 0) % 100000) / 100000;
}

const TERRAIN_INNER_RADIUS = 15;
const TERRAIN_OUTER_RADIUS = 40;

// ---- River course ----
// Defined at module scope because terrainHeight() carves a valley along it: the
// river has to sit *in* the land, not painted on top of whatever hill it crosses.

// Arcs past the city close enough to be a real landmark (roughly 22-30 units out,
// with the play area only reaching ~14) without ever touching buildable land.
const RIVER_CONTROL_POINTS = [
    [-58, -40], [-44, -30], [-33, -18], [-26, -4],
    [-24, 11], [-27, 24], [-20, 36], [-6, 44], [12, 49], [30, 52],
];

export const RIVER_HALF_WIDTH = 2.6;   // water surface
export const RIVER_BANK_WIDTH = 5.2;   // where the valley walls ease back to normal land
const RIVER_DEPTH = 2.1;

function catmullRom(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t
        + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
        + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// Dense polyline along the course, used for both the distance field and the mesh.
export const RIVER_SAMPLES = (function buildRiverSamples() {
    const pts = RIVER_CONTROL_POINTS;
    const samples = [];
    const stepsPerSegment = 14;

    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(i - 1, 0)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(i + 2, pts.length - 1)];

        for (let s = 0; s < stepsPerSegment; s++) {
            const t = s / stepsPerSegment;
            samples.push({
                x: catmullRom(p0[0], p1[0], p2[0], p3[0], t),
                z: catmullRom(p0[1], p1[1], p2[1], p3[1], t),
                // 0 at the source, 1 at the mouth — the river widens as it flows.
                flow: (i + t) / (pts.length - 1),
            });
        }
    }
    samples.push({ x: pts[pts.length - 1][0], z: pts[pts.length - 1][1], flow: 1 });

    return samples;
})();

// Bounding box of the whole course, so the per-vertex distance test can bail out
// immediately for the vast majority of the terrain that is nowhere near water.
const RIVER_BOUNDS = (function () {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    RIVER_SAMPLES.forEach(function (s) {
        if (s.x < minX) { minX = s.x; }
        if (s.x > maxX) { maxX = s.x; }
        if (s.z < minZ) { minZ = s.z; }
        if (s.z > maxZ) { maxZ = s.z; }
    });
    return { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ };
})();

export function distanceToRiver(x, z) {
    const margin = 12;
    if (x < RIVER_BOUNDS.minX - margin || x > RIVER_BOUNDS.maxX + margin
        || z < RIVER_BOUNDS.minZ - margin || z > RIVER_BOUNDS.maxZ + margin) {
        return Infinity;
    }

    let best = Infinity;
    for (let i = 0; i < RIVER_SAMPLES.length; i++) {
        const dx = x - RIVER_SAMPLES[i].x;
        const dz = z - RIVER_SAMPLES[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) {
            best = d2;
        }
    }
    return Math.sqrt(best);
}

export function smoothstep(edge0, edge1, value) {
    const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
}

// ---- Mountains ----
// Built into the terrain heightfield rather than dropped on top as separate cone
// meshes. Cones read as flat triangles no matter how they are shaded; a smooth
// radial profile with angular ridges and surface noise gives rounded, organic
// massifs that blend seamlessly into the surrounding hills.

const MOUNTAIN_PEAKS = (function buildPeaks() {
    const peaks = [];
    const count = 16;

    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (seededRandom(i, 810, 1) - 0.5) * 0.5;
        const distance = 54 + seededRandom(i, 810, 2) * 30;

        peaks.push({
            x: Math.cos(angle) * distance,
            z: Math.sin(angle) * distance,
            height: 11 + seededRandom(i, 810, 3) * 14,
            radius: 15 + seededRandom(i, 810, 4) * 12,
            seed: seededRandom(i, 810, 5) * Math.PI * 2,
        });

        // A lower shoulder leaning against most peaks, so ridgelines form instead
        // of a ring of isolated bumps.
        if (seededRandom(i, 810, 6) > 0.35) {
            const shoulderAngle = angle + (seededRandom(i, 810, 7) - 0.5) * 0.55;
            const shoulderDist = distance * (0.82 + seededRandom(i, 810, 8) * 0.3);
            peaks.push({
                x: Math.cos(shoulderAngle) * shoulderDist,
                z: Math.sin(shoulderAngle) * shoulderDist,
                height: 6 + seededRandom(i, 810, 9) * 7,
                radius: 11 + seededRandom(i, 810, 10) * 8,
                seed: seededRandom(i, 810, 11) * Math.PI * 2,
            });
        }
    }

    return peaks;
})();

function mountainHeightAt(x, z) {
    let total = 0;

    for (let i = 0; i < MOUNTAIN_PEAKS.length; i++) {
        const peak = MOUNTAIN_PEAKS[i];
        const dx = x - peak.x;
        const dz = z - peak.z;
        const distanceSquared = dx * dx + dz * dz;

        if (distanceSquared >= peak.radius * peak.radius) {
            continue;
        }

        const distance = Math.sqrt(distanceSquared);
        const angle = Math.atan2(dz, dx);

        // Ridges push the outline in and out with angle so it is never a circle.
        const ridge = 1
            + Math.sin(angle * 3 + peak.seed) * 0.22
            + Math.sin(angle * 5 - peak.seed * 1.7) * 0.12;

        const effectiveRadius = peak.radius * Math.max(ridge, 0.4);
        const t = Math.min(distance / effectiveRadius, 1);

        // Rounded at the summit AND where it meets the ground — the key difference
        // from a cone, which is sharp at both.
        const profile = 1 - smoothstep(0, 1, t);

        // Coarse and fine surface relief so the slopes are not glassy.
        const relief = 1
            + Math.sin(x * 0.16 + peak.seed) * Math.cos(z * 0.14 - peak.seed) * 0.13
            + Math.sin(x * 0.42 - peak.seed * 2) * Math.cos(z * 0.38 + peak.seed) * 0.06;

        total += peak.height * profile * relief;
    }

    return Math.max(total, 0);
}

export function terrainHeight(x, z) {
    const dist = Math.sqrt(x * x + z * z);
    const t = smoothstep(TERRAIN_INNER_RADIUS, TERRAIN_OUTER_RADIUS, dist);
    const falloff = t;

    // Layered sines give the broad shape; the last two add finer, less regular
    // detail so the hills do not read as an obvious repeating wave.
    const hills =
        Math.sin(x * 0.08) * Math.cos(z * 0.07) * 2.6 +
        Math.sin(x * 0.035 + 1.3) * Math.cos(z * 0.04 - 0.7) * 4.2 +
        Math.sin(x * 0.15 - 0.4) * Math.cos(z * 0.13 + 0.9) * 1.1 +
        Math.sin(x * 0.27 + 2.1) * Math.cos(z * 0.31 - 1.4) * 0.45 +
        Math.sin((x + z) * 0.19 + 0.6) * 0.35;

    // Baseline sits just under GROUND_Y so the playable plane and the surrounding
    // terrain meet almost flush instead of stepping.
    const raised = Math.max(hills, -0.4);
    let height = raised * falloff;

    // Mountains ride on top of the rolling hills, faded in by the same radial
    // falloff so nothing can ever rise inside the buildable area.
    height += mountainHeightAt(x, z) * falloff;

    // Carve the valley. Full depth under the water, easing back out to the banks.
    // Deliberately NOT scaled by the radial falloff: the river must have a real
    // bed at every point along its course, otherwise the water surface floats
    // above the ground where the terrain has not risen yet. The course never
    // comes within ~24 units of the origin, so this cannot trench the play area.
    const riverDist = distanceToRiver(x, z);
    if (riverDist < RIVER_BANK_WIDTH) {
        const carve = 1 - smoothstep(RIVER_HALF_WIDTH, RIVER_BANK_WIDTH, riverDist);
        height -= RIVER_DEPTH * carve;
    }

    return height;
}

// Water surface: sits inside the carved bed, below the top of the banks.
export function riverSurfaceHeight(x, z) {
    return terrainHeight(x, z) + RIVER_DEPTH * 0.62;
}

