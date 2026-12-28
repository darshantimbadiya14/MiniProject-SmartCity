import { Builder } from './builder.js';

/**
 * Every structure in the game, at each of its three levels. Models stand on the
 * ground, face +z, and stay inside their own footprint.
 */

const TRIM = 0xf1ede2;
const DARK = 0x3a3f42;

/** Which surface takes a slightly different colour on every plot. */
export const TINTS = {
    house: ['plaster', [0xf3e4c8, 0xe9d9c2, 0xd9e0dc, 0xf0d2b4, 0xe2c9b4, 0xf5efe2]],
    office: ['office', [0xffffff, 0xd8ecea, 0xe9dcc8, 0xc6d8ea]],
    shop: ['plaster', [0xcfdde4, 0xe8d9bd, 0xd3dccb, 0xe3cfc4]],
    apartment: ['apartment', [0xffffff, 0xf3dfc6, 0xdfe6e6, 0xf2d3bd]],
};

/** Native footprint of the models that cover more than one tile. */
const FOOTPRINTS = { hospital: [2, 1], stadium: [2, 2] };
export const nativeFootprint = (key) => FOOTPRINTS[key] || [1, 1];

function lawn(b, w = 0.96, d = 0.96, color = 0xc7dba0) {
    b.box('lawn', w, 0.012, d, 0, 0, 0, color);
}

function forecourt(b, w = 0.96, d = 0.96, color = 0xe4dfd4) {
    b.box('paving', w, 0.014, d, 0, 0, 0, color);
}

function rooftop(b, w, d, y, wall = 0xd8d2c4) {
    const t = 0.02;
    b.box('concrete', w, 0.01, d, 0, y, 0, 0xcfcac0);
    b.box('paint', w + t, 0.045, t, 0, y, d / 2, wall);
    b.box('paint', w + t, 0.045, t, 0, y, -d / 2, wall);
    b.box('paint', t, 0.045, d, w / 2, y, 0, wall);
    b.box('paint', t, 0.045, d, -w / 2, y, 0, wall);
}

function airUnit(b, x, y, z, s = 1) {
    b.box('steel', 0.11 * s, 0.06 * s, 0.08 * s, x, y, z, 0xc9ced1);
    b.cyl('paint', 0.028 * s, 0.028 * s, 0.008, x, y + 0.06 * s, z, DARK, 10);
}

function solar(b, x, y, z, count) {
    for (let i = 0; i < count; i++) {
        b.box('glass', 0.1, 0.006, 0.09, x + i * 0.115, y + 0.03, z, 0x5f7fb0, { rx: 0.42 });
        b.box('steel', 0.008, 0.045, 0.008, x + i * 0.115, y, z - 0.03, 0x9aa0a4);
    }
}

function house(b, level) {
    lawn(b);
    const w = [0.5, 0.52, 0.5][level - 1];
    const d = [0.42, 0.46, 0.48][level - 1];
    const h = [0.27, 0.48, 0.52][level - 1];
    const x = level === 3 ? 0.1 : 0;
    const roof = [0xffffff, 0xf0d6cc, 0xb9c0c8][level - 1];
    const roofing = level === 3 ? 'slate' : 'tiles';
    const front = d / 2 - 0.06;

    b.box('concrete', w + 0.03, 0.03, d + 0.03, x, 0, -0.06, 0xb7b0a4);
    b.box('plaster', w, h, d, x, 0.02, -0.06);
    b.gable(roofing, w, 0.2, d, x, h + 0.02, -0.06, roof);
    b.box('brick', 0.07, 0.24, 0.07, x + w * 0.28, h + 0.06, -0.14);
    b.box('paint', 0.085, 0.014, 0.085, x + w * 0.28, h + 0.3, -0.14, 0x8d8478);
    b.door(x, front, [0x5a3a26, 0x2f5d57, 0x7a2e2a][level - 1]);
    [-0.16, 0.16].forEach((dx) => b.window('front', 0.085, 0.1, x + dx, 0.12, front));
    b.window('right', 0.09, 0.1, 0.06, 0.12, x + w / 2);
    b.window('left', 0.09, 0.1, -0.06, 0.12, -x + w / 2);
    b.windows('back', 2, w * 0.5, 0.09, 0.1, 0.12, d / 2 + 0.06);
    if (level >= 2) {
        b.windows('back', 3, w * 0.62, 0.075, 0.1, 0.34, d / 2 + 0.06);
        b.window('right', 0.08, 0.1, 0.06, 0.34, x + w / 2).window('left', 0.08, 0.1, -0.06, 0.34, w / 2 - x);
        [-0.16, 0, 0.16].forEach((dx) => b.window('front', 0.075, 0.1, x + dx, 0.34, front));
        b.box('paint', 0.24, 0.016, 0.12, x, 0.225, front + 0.06, TRIM);
        [-0.1, 0.1].forEach((dx) => b.cyl('paint', 0.008, 0.008, 0.22, x + dx, 0, front + 0.105, TRIM, 8));
    }
    if (level === 3) {
        b.box('brick', 0.26, 0.24, 0.34, -0.26, 0.01, -0.02);
        b.gable('slate', 0.26, 0.12, 0.34, -0.26, 0.25, -0.02, roof, { wall: 'brick', over: 0.03 });
        b.box('paint', 0.18, 0.17, 0.012, -0.26, 0.014, 0.153, 0xd9d4c8);
        [0.05, 0.09, 0.13].forEach((y) => b.box('paint', 0.17, 0.004, 0.016, -0.26, y, 0.154, 0xa8a294));
        b.box('concrete', 0.2, 0.004, 0.3, -0.26, 0.011, 0.32, 0xd8d3c9);
        solar(b, x - 0.12, h + 0.13, 0.03, 3);
        b.box('paint', 0.22, 0.012, 0.13, 0.3, 0.008, -0.38, 0xd9cfbd);
        b.box('water', 0.18, 0.008, 0.09, 0.3, 0.014, -0.38, 0xffffff);
    }
    b.box('paving', 0.1, 0.006, 0.34, x, 0.011, 0.3, 0xe4dccb);
    b.hedge(-0.45, 0.02, 0.04, 0.8).hedge(0.45, 0.02, 0.04, 0.8);
    b.hedge(x - 0.26, 0.45, 0.32, 0.04).hedge(x + 0.24, 0.45, 0.24, 0.04);
    b.tree(level === 3 ? 0.35 : -0.33, 0.3, 1.05, level).bush(0.3, 0.27, 0.05).bush(-0.18, 0.2, 0.04, 5);
    b.tree(-0.36, -0.36, 0.9, 6);
}

function apartment(b, level) {
    lawn(b);
    const floors = [4, 6, 9][level - 1];
    const w = 0.72;
    const d = [0.44, 0.44, 0.5][level - 1];
    const h = floors * 0.22;
    const z = -0.12;
    b.box('concrete', w + 0.04, 0.05, d + 0.04, 0, 0, z, 0xa39d92);
    b.box('apartment', w, h, d, 0, 0, z);
    b.box('brick', 0.15, h + 0.12, 0.09, 0, 0, z + d / 2 + 0.01);
    b.box('window', 0.05, h - 0.16, 0.012, 0, 0.2, z + d / 2 + 0.054);
    b.door(0, z + d / 2 + 0.054, 0x29414a, 0.09, 0.15);
    b.box('paint', 0.22, 0.014, 0.12, 0, 0.19, z + d / 2 + 0.11, DARK);
    for (let floor = 1; floor < floors; floor++) {
        [-0.25, 0.25].forEach((x) => {
            const y = floor * 0.22 + 0.02;
            b.box('paint', 0.19, 0.012, 0.08, x, y, z + d / 2 + 0.04, 0xd9d3c6);
            b.box('glass', 0.19, 0.05, 0.005, x, y + 0.012, z + d / 2 + 0.079, 0x9fb7bd);
            b.box('steel', 0.194, 0.007, 0.01, x, y + 0.062, z + d / 2 + 0.079, 0x8b9296);
        });
    }
    b.box('concrete', w + 0.02, 0.012, d + 0.02, 0, h, z, 0xc9c4ba);
    [[0, d / 2, w + 0.03, 0.02], [0, -d / 2, w + 0.03, 0.02], [w / 2, 0, 0.02, d], [-w / 2, 0, 0.02, d]]
        .forEach(([x, dz, bw, bd]) => b.box('paint', bw, 0.05, bd, x, h, z + dz, 0xb9b1a2));
    airUnit(b, 0.24, h + 0.01, z - 0.08);
    b.cyl('paint', 0.055, 0.055, 0.1, -0.24, h + 0.03, z - 0.06, 0x23282a, 14); // rooftop water tank
    b.box('steel', 0.13, 0.025, 0.13, -0.24, h + 0.01, z - 0.06, 0x8b9296);
    if (level === 3) {
        solar(b, -0.12, h, z + 0.12, 3);
        b.cyl('steel', 0.003, 0.004, 0.24, 0.12, h + 0.1, z, 0xaab0b3, 5);
    }
    b.box('paving', 0.14, 0.006, 0.26, 0, 0.011, 0.34, 0xe4dccb);
    [-0.32, 0.32].forEach((x, i) => b.tree(x, 0.33, 1.2, i + 3));
    b.hedge(-0.27, 0.46, 0.36, 0.035).hedge(0.27, 0.46, 0.36, 0.035);
    if (level >= 2) {
        b.box('paint', 0.1, 0.02, 0.03, -0.17, 0.03, 0.38, 0x8a6240).box('paint', 0.1, 0.02, 0.03, 0.17, 0.03, 0.38, 0x8a6240);
    }
}

function storefront(b, level, look) {
    forecourt(b);
    const w = [0.72, 0.76, 0.8][level - 1];
    const d = 0.54;
    const floors = level;
    const h = 0.28 + (floors - 1) * 0.24;
    const z = -0.12;
    const front = z + d / 2;
    b.box(look.wall, w, h, d, 0, 0, z, look.wallColor);
    b.box('paint', w + 0.004, 0.2, 0.014, 0, 0.012, front, look.trim);
    [-0.24, 0.24].forEach((x) => {
        b.box('window', w * 0.32, 0.13, 0.012, x * (w / 0.76), 0.05, front + 0.006, 0xffffff);
        b.box('paint', w * 0.32, 0.03, 0.05, x * (w / 0.76), 0.014, front + 0.015, look.trim);
    });
    b.door(0, front, look.trim, 0.1, 0.17);
    // Striped awning.
    const stripes = 12;
    for (let i = 0; i < stripes; i++) {
        b.box('paint', w / stripes, 0.008, 0.15, -w / 2 + (i + 0.5) * (w / stripes), 0.2, front + 0.07,
            i % 2 ? 0xf4efe4 : look.awning, { rx: 0.42 });
    }
    b.box('paint', w * 0.6, 0.062, 0.02, 0, 0.248, front + 0.012, look.sign);
    b.box('lamp', w * 0.36, 0.018, 0.006, 0, 0.27, front + 0.024, 0xffffff);
    b.window('right', 0.2, 0.12, 0.02, 0.08, w / 2, look.trim).window('left', 0.2, 0.12, -0.02, 0.08, w / 2, look.trim);
    b.windows('back', 3, w * 0.62, 0.09, 0.09, 0.1, d / 2 - z);
    for (let floor = 1; floor < floors; floor++) {
        b.windows('back', 4, w * 0.74, 0.09, 0.13, 0.36 + (floor - 1) * 0.24, d / 2 - z, TRIM);
        b.windows('front', 4, w * 0.74, 0.09, 0.13, 0.3 + (floor - 1) * 0.24 + 0.06, front, TRIM);
        b.windows('right', 2, 0.24, 0.09, 0.13, 0.3 + (floor - 1) * 0.24 + 0.06, w / 2, TRIM);
        b.windows('left', 2, 0.24, 0.09, 0.13, 0.3 + (floor - 1) * 0.24 + 0.06, w / 2, TRIM);
        b.box('paint', w + 0.02, 0.016, d + 0.02, 0, 0.27 + (floor - 1) * 0.24, z, TRIM);
    }
    b.box('paint', w + 0.04, 0.026, d + 0.04, 0, h, z, TRIM);
    b.box('concrete', w - 0.02, 0.008, d - 0.02, 0, h + 0.026, z, 0xbdb7ac);
    airUnit(b, 0.2, h + 0.03, z - 0.1);
}

function shop(b, level) {
    storefront(b, level, { wall: 'plaster', wallColor: 0xcfdde4, trim: 0x274b63, awning: 0x2f6f8f, sign: 0x1f3d52 });
    b.box('paint', 0.12, 0.05, 0.06, -0.3, 0.014, 0.28, 0x9a7146).bush(-0.3, 0.28, 0.045, 3);
    b.box('paint', 0.1, 0.045, 0.06, 0.32, 0.014, 0.28, 0xb35a34);
    b.box('paint', 0.09, 0.02, 0.05, 0.32, 0.058, 0.28, 0xe0a13c);
    b.tree(0.4, 0.4, 0.9, 4).tree(-0.4, 0.4, 0.9, 7);
}

function cafe(b, level) {
    storefront(b, level, { wall: 'brick', wallColor: 0xffffff, trim: 0x2c3b33, awning: 0x9c3b2e, sign: 0x2c3b33 });
    [[-0.27, 0.33], [0.02, 0.38], [0.29, 0.32]].slice(0, level + 1).forEach(([x, z], i) => {
        b.cyl('paint', 0.042, 0.042, 0.008, x, 0.075, z, 0x8a6240, 12).cyl('steel', 0.005, 0.005, 0.065, x, 0.014, z, 0x6e7478, 6);
        [-0.065, 0.065].forEach((dx) => b.cyl('paint', 0.018, 0.018, 0.045, x + dx, 0.014, z, 0x4d5a4a, 8));
        b.cyl('paint', 0.004, 0.004, 0.17, x, 0.08, z, 0xe9e4d8, 6);
        b.cyl('paint', 0.004, 0.11, 0.045, x, 0.22, z, i % 2 ? 0xf0e6d2 : 0xb0432f, 8);
    });
    b.bush(-0.43, 0.43, 0.05, 2).bush(0.43, 0.43, 0.05, 8);
}

function office(b, level) {
    forecourt(b);
    const floors = [7, 11, 16][level - 1];
    const w = [0.56, 0.58, 0.6][level - 1];
    const h = floors * 0.19;
    const z = -0.06;
    b.box('concrete', 0.78, 0.03, 0.72, 0, 0.01, -0.04, 0xbcb8b0);
    b.box('glass', w - 0.05, 0.2, w - 0.05, 0, 0.04, z, 0x8fb0bd);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => b.box('concrete', 0.035, 0.22, 0.035, sx * (w / 2 - 0.02), 0.03, z + sz * (w / 2 - 0.02), 0xd6d3cc));
    b.box('office', w, h - 0.2, w, 0, 0.23, z);
    if (level >= 2) {
        b.box('office', w * 0.5, h * 0.62, 0.12, 0.17, 0.1, z + w / 2 + 0.04);
        b.box('paint', w * 0.5 + 0.02, 0.02, 0.14, 0.17, h * 0.62 + 0.1, z + w / 2 + 0.04, 0xa9b6bd);
    }
    const top = h + 0.03;
    if (level === 3) {
        b.box('office', w * 0.68, 0.38, w * 0.68, 0, top, z);
        b.box('paint', w * 0.7, 0.02, w * 0.7, 0, top + 0.38, z, 0xa9b6bd);
        b.cyl('steel', 0.004, 0.01, 0.42, 0, top + 0.4, z, 0xd5dadd, 6);
        b.ball('lamp', 0.012, 0, top + 0.83, z, 0xff8a70);
    }
    rooftopFrame(b, w, top, z);
    if (level < 3) {
        airUnit(b, 0.1, top + 0.01, z - 0.08, 1.2);
        airUnit(b, -0.12, top + 0.01, z + 0.05, 1.2);
    }
    b.box('steel', 0.24, 0.012, 0.12, 0, 0.2, z + w / 2 + (level >= 2 ? 0.14 : 0.05), 0xdfe3e5);
    b.box('paint', 0.18, 0.04, 0.18, -0.34, 0.014, 0.34, 0xc4beb2).tree(-0.34, 0.34, 1.15, 2);
    b.box('paint', 0.18, 0.04, 0.18, 0.34, 0.014, 0.34, 0xc4beb2).tree(0.34, 0.34, 1.15, 5);
    b.hedge(0, -0.45, 0.8, 0.04);
}

function rooftopFrame(b, w, y, z) {
    [[0, w / 2, w + 0.02, 0.015], [0, -w / 2, w + 0.02, 0.015], [w / 2, 0, 0.015, w], [-w / 2, 0, 0.015, w]]
        .forEach(([x, dz, bw, bd]) => b.box('paint', bw, 0.05, bd, x, y - 0.002, z + dz, 0xa9b6bd));
}

function factory(b, level) {
    b.box('concrete', 0.96, 0.012, 0.96, 0, 0, 0, 0xb9b4aa);
    const w = 0.78;
    const d = [0.42, 0.5, 0.54][level - 1];
    const h = [0.28, 0.33, 0.38][level - 1];
    const z = -0.15;
    const front = z + d / 2;
    b.box('brick', w, h * 0.45, d, 0, 0, z, 0xe9ded6);
    b.box('corrugated', w - 0.006, h * 0.55, d - 0.006, 0, h * 0.45, z, 0xc4d0d2);
    // Saw-tooth roof with north lights.
    const teeth = level + 2;
    const tw = w / teeth;
    for (let i = 0; i < teeth; i++) {
        const x = -w / 2 + (i + 0.5) * tw;
        b.box('corrugated', Math.hypot(tw, 0.1), 0.012, d + 0.02, x, h + 0.045, z, 0x9aa7aa, { rz: Math.atan2(0.1, tw) });
        b.box('window', 0.008, 0.09, d - 0.03, x + tw / 2 - 0.004, h + 0.002, z, 0xffffff);
    }
    b.windows('front', 5, w * 0.8, 0.08, 0.05, h * 0.62, front, 0x586266);
    b.box('paint', 0.2, 0.17, 0.012, -0.2, 0.012, front + 0.002, 0x9aa3a5);
    [0.05, 0.09, 0.13].forEach((y) => b.box('paint', 0.2, 0.004, 0.018, -0.2, y, front + 0.002, 0x6e777a));
    b.box('paint', 0.23, 0.018, 0.018, -0.2, 0.184, front + 0.004, 0xe0a52c);
    b.door(0.2, front, 0x47545a, 0.08, 0.15);
    const stacks = level;
    for (let i = 0; i < stacks; i++) {
        const x = 0.31 - i * 0.17;
        const top = 0.82 + (i % 2 ? -0.08 : 0) + level * 0.05;
        b.cyl('brick', 0.032, 0.048, top, x, 0, z - d / 2 - 0.045, 0xe6cfc4, 14);
        b.cyl('paint', 0.036, 0.036, 0.03, x, top - 0.03, z - d / 2 - 0.045, DARK, 14);
        b.cyl('paint', 0.0365, 0.037, 0.03, x, top - 0.1, z - d / 2 - 0.045, 0xe9e4d8, 14);
        b.chimneys.push([x, top + 0.02, z - d / 2 - 0.045]);
    }
    if (level >= 2) {
        b.cyl('steel', 0.075, 0.075, 0.3, 0.33, 0.012, 0.26, 0xd3d8da, 18).cyl('steel', 0.01, 0.077, 0.05, 0.33, 0.312, 0.26, 0xbfc5c8, 18);
        b.cyl('steel', 0.008, 0.008, 0.26, 0.24, 0.14, 0.2, 0x9aa3a7, 8, { rz: 1.1 });
    }
    if (level === 3) {
        b.cyl('steel', 0.06, 0.06, 0.24, 0.17, 0.012, 0.33, 0xd3d8da, 18).cyl('steel', 0.01, 0.062, 0.04, 0.17, 0.252, 0.33, 0xbfc5c8, 18);
    }
    // Yard: containers, pallets and a parked truck.
    b.box('corrugated', 0.2, 0.085, 0.085, -0.32, 0.012, 0.36, 0xb0563c).box('corrugated', 0.2, 0.085, 0.085, -0.31, 0.097, 0.36, 0x3f6f8c);
    b.box('paint', 0.11, 0.075, 0.07, -0.02, 0.035, 0.24, 0xe6e2d8).box('paint', 0.04, 0.055, 0.065, 0.06, 0.03, 0.24, 0xc9512f);
    b.box('paint', 0.17, 0.02, 0.06, 0.01, 0.018, 0.24, 0x23282a);
    b.box('steel', 0.95, 0.004, 0.004, 0, 0.09, 0.47, 0x8b9296).box('steel', 0.95, 0.004, 0.004, 0, 0.05, 0.47, 0x8b9296);
    for (let i = 0; i < 9; i++) {
        b.box('steel', 0.006, 0.1, 0.006, -0.47 + i * 0.1175, 0.01, 0.47, 0x8b9296);
    }
}

function school(b, level) {
    lawn(b);
    const floors = level;
    const h = floors * 0.26;
    const z = -0.2;
    const front = z + 0.17;
    b.box('civic', 0.86, h, 0.34, 0, 0, z, 0xf6d9a4);
    b.box('brick', 0.2, h + 0.08, 0.1, 0, 0, front + 0.02);
    b.door(0, front + 0.07, 0x274b63, 0.11, 0.16);
    b.box('paint', 0.24, 0.016, 0.13, 0, 0.2, front + 0.11, TRIM);
    [-0.1, 0.1].forEach((x) => b.cyl('paint', 0.009, 0.009, 0.2, x, 0, front + 0.16, TRIM, 8));
    b.hip('tiles', 0.88, 0.13, 0.36, 0, h, z, 0xf3d9cf);
    b.cyl('paint', 0.045, 0.045, 0.01, 0, h - 0.06, front + 0.07, 0xf7f4ec, 18, { rx: Math.PI / 2 });
    b.box('paint', 0.004, 0.032, 0.004, 0, h - 0.055, front + 0.078, 0x20262a);
    if (level >= 2) {
        b.box('civic', 0.24, 0.26, 0.36, 0.31, 0, 0.13, 0xf6d9a4).box('paint', 0.26, 0.02, 0.38, 0.31, 0.26, 0.13, TRIM);
    }
    if (level === 3) {
        b.box('brick', 0.16, 0.24, 0.16, 0, h + 0.08, z + 0.03).hip('slate', 0.16, 0.16, 0.16, 0, h + 0.32, z + 0.03, 0xb9c0c8, 0.02);
        b.cyl('paint', 0.05, 0.05, 0.012, 0, h + 0.15, z + 0.113, 0xf7f4ec, 18, { rx: Math.PI / 2 });
    }
    // Playground court.
    b.box('paint', 0.4, 0.006, 0.28, -0.22, 0.011, 0.26, 0xa65a3f).box('paint', 0.36, 0.002, 0.005, -0.22, 0.017, 0.26, 0xf1ede2);
    b.add('paint', ringGeometry(0.045), -0.22, 0.0185, 0.26, 0xf1ede2);
    [-0.41, -0.03].forEach((x, i) => {
        b.cyl('steel', 0.005, 0.005, 0.15, x, 0.012, 0.26, 0x6e7478, 6);
        b.box('paint', 0.006, 0.045, 0.06, x + (i ? -0.012 : 0.012), 0.13, 0.26, 0xf1ede2);
    });
    b.cyl('steel', 0.004, 0.006, 0.4, 0.13, 0, 0.36, 0xd5dadd, 6);
    [[0xe58a2e, 0.022], [0xf4f1ea, 0], [0x2f7d4a, -0.022]].forEach(([c, dy]) => b.box('paint', 0.1, 0.02, 0.003, 0.183, 0.35 + dy, 0.36, c));
    b.hedge(-0.24, 0.46, 0.44, 0.035).tree(0.4, 0.41, 1, 3).tree(-0.42, 0.02, 0.9, 8);
}

function ringGeometry(radius) {
    const b = new Builder();
    b.cyl('paint', radius, radius, 0.002, 0, 0, 0, 0xffffff, 18);
    return b.parts.paint[0];
}

function hospital(b, level) {
    forecourt(b, 1.96, 0.96);
    const floors = [3, 4, 6][level - 1];
    const h = floors * 0.26;
    const z = -0.18;
    b.box('civic', 0.94, h, 0.46, -0.36, 0, z);
    b.box('civic', 0.72, h * 0.62, 0.4, 0.46, 0, z + 0.02);
    b.box('paint', 0.98, 0.03, 0.5, -0.36, h, z, TRIM).box('paint', 0.75, 0.025, 0.43, 0.46, h * 0.62, z + 0.02, TRIM);
    b.box('paint', 0.3, h + 0.1, 0.05, -0.36, 0, z + 0.235, 0xf4f1ea);
    const cross = Math.min(h - 0.2, 0.72);
    b.box('lamp', 0.16, 0.052, 0.012, -0.36, cross + 0.054, z + 0.265, 0xff4a3d).box('lamp', 0.052, 0.16, 0.012, -0.36, cross, z + 0.266, 0xff4a3d);
    b.box('window', 0.22, 0.17, 0.012, -0.36, 0.02, z + 0.264);
    // Emergency entrance and ambulances.
    b.box('paint', 0.4, 0.022, 0.24, 0.45, 0.22, z + 0.33, 0xc53a30);
    [0.28, 0.62].forEach((x) => b.box('paint', 0.02, 0.22, 0.02, x, 0, z + 0.43, TRIM));
    b.box('window', 0.3, 0.16, 0.012, 0.45, 0.016, z + 0.222);
    const vans = level === 1 ? [0.45] : [0.33, 0.58];
    vans.forEach((x) => {
        b.box('paint', 0.08, 0.085, 0.17, x, 0.03, 0.26, 0xf7f5ef).box('paint', 0.082, 0.014, 0.172, x, 0.06, 0.26, 0xc53a30);
        b.box('glass', 0.072, 0.035, 0.01, x, 0.075, 0.345, 0x44545c).box('lamp', 0.04, 0.012, 0.02, x, 0.115, 0.3, 0x6fa8ff);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => b.cyl('paint', 0.018, 0.018, 0.014, x + sx * 0.038, 0.011, 0.26 + sz * 0.052, 0x1c2022, 10, { rz: Math.PI / 2 }));
    });
    // Helipad.
    if (level >= 2) {
        const y = h + 0.03;
        b.cyl('paint', 0.17, 0.17, 0.02, -0.36, y, z, 0x4b5559, 28).cyl('paint', 0.14, 0.14, 0.002, -0.36, y + 0.02, z, 0xf1ede2, 28).cyl('paint', 0.125, 0.125, 0.002, -0.36, y + 0.0215, z, 0x4b5559, 28);
        b.box('paint', 0.022, 0.002, 0.13, -0.41, y + 0.024, z, 0xf1ede2).box('paint', 0.022, 0.002, 0.13, -0.31, y + 0.024, z, 0xf1ede2).box('paint', 0.09, 0.002, 0.022, -0.36, y + 0.024, z, 0xf1ede2);
    }
    if (level === 3) {
        b.box('civic', 0.3, h * 0.8, 0.36, 0.72, 0, z - 0.02).box('paint', 0.32, 0.025, 0.38, 0.72, h * 0.8, z - 0.02, TRIM);
        solar(b, 0.18, h * 0.62 + 0.02, z, 3);
    } else {
        airUnit(b, 0.5, h * 0.62 + 0.025, z, 1.2);
    }
    b.box('lawn', 0.7, 0.01, 0.2, -0.56, 0.012, 0.34, 0xc7dba0).hedge(-0.56, 0.45, 0.7, 0.04);
    b.tree(-0.82, 0.34, 1.2, 3).tree(-0.58, 0.34, 1.05, 6).tree(0.9, 0.38, 1.05, 9).tree(-0.92, -0.36, 1, 2);
}

function police(b, level) {
    forecourt(b);
    const h = level * 0.26 + 0.04;
    const z = -0.16;
    const front = z + 0.23;
    b.box('civic', 0.78, h, 0.46, 0, 0, z);
    b.box('paint', 0.8, 0.05, 0.48, 0, h, z, 0x24405f);
    b.box('paint', 0.34, 0.24, 0.05, 0, 0, front + 0.01, 0x24405f);
    b.box('window', 0.2, 0.16, 0.012, 0, 0.016, front + 0.036);
    b.box('lamp', 0.22, 0.026, 0.008, 0, 0.195, front + 0.038, 0xdfeaff);
    [-0.21, 0.21].forEach((x) => b.cyl('paint', 0.008, 0.01, 0.12, x, 0.012, front + 0.1, DARK, 8).ball('lamp', 0.024, x, 0.15, front + 0.1, 0x5f9cff));
    [-0.3, 0.3].slice(0, Math.max(1, level)).forEach((x) => {
        b.box('paint', 0.19, 0.038, 0.09, x, 0.026, 0.36, 0xf4f3ee).box('paint', 0.1, 0.03, 0.08, x - 0.006, 0.064, 0.36, 0x24405f);
        b.box('paint', 0.192, 0.014, 0.092, x, 0.036, 0.36, 0x24405f).box('lamp', 0.018, 0.012, 0.03, x - 0.006, 0.094, 0.345, 0xff5a4a).box('lamp', 0.018, 0.012, 0.03, x - 0.006, 0.094, 0.375, 0x5f9cff);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => b.cyl('paint', 0.018, 0.018, 0.012, x + sx * 0.06, 0.01, 0.36 + sz * 0.042, 0x1c2022, 10, { rx: Math.PI / 2 }));
    });
    if (level >= 2) {
        b.box('steel', 0.16, 0.012, 0.16, 0.22, h + 0.05, z, 0x9aa3a7).cyl('steel', 0.004, 0.012, 0.42, 0.22, h + 0.06, z, 0xc9ced1, 5);
        b.cyl('steel', 0.05, 0.01, 0.025, 0.2, h + 0.3, z + 0.03, 0xe4e7e8, 14, { rx: 1.1 }).ball('lamp', 0.01, 0.22, h + 0.49, z, 0xff6a55);
    }
    if (level === 3) {
        b.cyl('glass', 0.1, 0.1, 0.13, -0.2, h + 0.05, z, 0x7fa3b8, 10).cyl('paint', 0.115, 0.115, 0.02, -0.2, h + 0.18, z, 0x24405f, 10);
    } else {
        airUnit(b, -0.2, h + 0.05, z, 1.1);
    }
    b.bush(-0.43, 0.2, 0.05, 3).bush(0.43, 0.2, 0.05, 6).hedge(0, -0.45, 0.8, 0.04);
}

function park(b, level) {
    lawn(b, 0.98, 0.98, 0xc2dd96);
    b.box('paving', 0.13, 0.006, 0.98, 0, 0.011, 0, 0xe9dcc2).box('paving', 0.98, 0.0055, 0.13, 0, 0.011, 0, 0xe9dcc2);
    b.cyl('paving', 0.2, 0.2, 0.008, 0, 0.011, 0, 0xe9dcc2, 26);
    const spots = [[-0.33, -0.33, 1.5], [0.34, -0.3, 1.3], [-0.31, 0.34, 1.25], [0.33, 0.35, 1.45], [-0.18, -0.4, 0.95], [0.42, 0.16, 0.95]];
    spots.slice(0, 3 + level).forEach(([x, z, s], i) => b.tree(x, z, s, i + 1));
    [[-0.17, 0.12], [0.17, -0.12]].forEach(([x, z]) => {
        b.box('paint', 0.03, 0.006, 0.11, x, 0.04, z, 0x8a6240).box('paint', 0.006, 0.035, 0.11, x + Math.sign(x) * 0.014, 0.045, z, 0x8a6240).box('paint', 0.026, 0.03, 0.09, x, 0.01, z, DARK);
    });
    [[-0.12, -0.2], [0.12, 0.2]].forEach(([x, z]) => b.cyl('paint', 0.005, 0.007, 0.2, x, 0.01, z, DARK, 6).ball('lamp', 0.018, x, 0.222, z, 0xffffff));
    [[-0.26, -0.13], [0.26, 0.13], [0.13, -0.27]].slice(0, level).forEach(([x, z], i) => {
        b.cyl('paint', 0.055, 0.06, 0.016, x, 0.011, z, 0x5b4632, 14);
        for (let f = 0; f < 11; f++) {
            const a = f * 2.4;
            const r = 0.014 * Math.sqrt(f);
            b.ball('paint', 0.011, x + Math.cos(a) * r, 0.035, z + Math.sin(a) * r, [0xe2574c, 0xf2b632, 0xd65f9b, 0xf4f1ea][(f + i) % 4], 0);
        }
    });
    if (level === 1) {
        b.cyl('paint', 0.07, 0.075, 0.04, 0, 0.018, 0, 0xc4beb2, 16).bush(0, 0, 0.07, 4);
    } else {
        b.cyl('concrete', 0.13, 0.135, 0.04, 0, 0.018, 0, 0xf0ebe0, 26).cyl('water', 0.115, 0.115, 0.004, 0, 0.056, 0, 0xffffff, 26);
        b.cyl('concrete', 0.014, 0.02, 0.12, 0, 0.018, 0, 0xf0ebe0, 12).cyl('concrete', 0.055, 0.02, 0.022, 0, 0.12, 0, 0xf0ebe0, 18).cyl('water', 0.047, 0.047, 0.003, 0, 0.142, 0, 0xffffff, 18);
    }
    if (level === 3) {
        b.cyl('paint', 0.1, 0.1, 0.02, 0.3, 0.011, -0.05, 0xd9d3c6, 8);
        for (let i = 0; i < 8; i++) {
            b.cyl('paint', 0.006, 0.006, 0.15, 0.3 + Math.cos(i * 0.785) * 0.085, 0.03, -0.05 + Math.sin(i * 0.785) * 0.085, TRIM, 6);
        }
        b.cyl('slate', 0.008, 0.115, 0.075, 0.3, 0.18, -0.05, 0x9fb0a2, 8);
    }
}

function stadium(b, level) {
    forecourt(b, 1.96, 1.96);
    const tiers = level + 1;
    const rx = 0.62;
    const rz = 0.46;
    b.box('lawn', 1.0, 0.02, 0.66, 0, 0.012, 0, 0xb7e07c);
    for (let i = 0; i < 5; i++) {
        b.box('lawn', 0.09, 0.001, 0.62, -0.4 + i * 0.2, 0.0325, 0, 0xd9f0a8);
    }
    [[0, 0.29, 0.94, 0.006], [0, -0.29, 0.94, 0.006], [0.47, 0, 0.006, 0.58], [-0.47, 0, 0.006, 0.58], [0, 0, 0.006, 0.58],
        [0.36, 0, 0.005, 0.26], [-0.36, 0, 0.005, 0.26]].forEach(([x, z, w, d]) => b.box('paint', w, 0.001, d, x, 0.035, z, 0xf7f7f2));
    [-0.475, 0.475].forEach((x) => b.box('paint', 0.02, 0.05, 0.1, x, 0.03, 0, 0xf7f7f2));

    // Seating bowl: rings of blocks, each higher and further out.
    const seats = [0x2f6f8f, 0xe9e4d8, 0xd9772e];
    const around = 40;
    for (let tier = 0; tier < tiers * 3; tier++) {
        for (let i = 0; i < around; i++) {
            const a = (i / around) * Math.PI * 2;
            const out = tier * 0.034;
            // A rounded rectangle rather than an ellipse, like a real ground.
            const c = Math.cos(a);
            const s = Math.sin(a);
            const k = 1 / Math.pow(Math.abs(c) ** 4 + Math.abs(s) ** 4, 0.25);
            const x = c * k * (rx + out);
            const z = s * k * (rz + out);
            const nx = Math.sign(c) * Math.abs(c * k) ** 3 / (rx + out);
            const nz = Math.sign(s) * Math.abs(s * k) ** 3 / (rz + out);
            const length = ((Math.PI * 2 * (rx + rz) / 2) / around) * 1.32;
            const y = 0.035 + tier * 0.034;
            b.box('paint', length, y, 0.036, x, 0, z, seats[(Math.floor(i / 5) + Math.floor(tier / 3)) % 3], { ry: Math.atan2(nx, nz) });
            if (tier === tiers * 3 - 1) {
                b.box('concrete', length, y + 0.05, 0.02, x + Math.sign(nx) * 0.02 * Math.min(1, Math.abs(nx)), 0, z + Math.sign(nz) * 0.02 * Math.min(1, Math.abs(nz)), 0xe6e2d9, { ry: Math.atan2(nx, nz) });
                if (level === 3) {
                    b.box('steel', length, 0.012, 0.2, x - nx * 0.03, y + 0.17, z - nz * 0.03, 0xeef1f2, { ry: Math.atan2(nx, nz) });
                    if (i % 2 === 0) {
                        b.box('steel', 0.01, 0.13, 0.01, x, y + 0.04, z, 0xb7bfc3);
                    }
                }
            }
        }
    }
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
        const height = 0.62 + level * 0.1;
        b.cyl('steel', 0.01, 0.018, height, sx * 0.87, 0.01, sz * 0.8, 0xc3c9cc, 8);
        b.box('steel', 0.2, 0.1, 0.014, sx * 0.86, height - 0.02, sz * 0.79, 0x8b9296, { ry: Math.atan2(-sx, -sz) });
        b.box('lamp', 0.18, 0.08, 0.01, sx * 0.853, height - 0.01, sz * 0.783, 0xffffff, { ry: Math.atan2(-sx, -sz) });
    });
    [-0.88, 0.88].forEach((z, i) => b.tree(-0.42, z, 1.05, i + 2).tree(0.42, z, 1.05, i + 5));
}

const MODELS = { house, apartment, shop, cafe, office, factory, school, hospital, police, park, stadium };
const cache = new Map();

/** Geometry per surface for one model. Built once, then shared by every copy. */
export function model(key, level) {
    const id = key + level;
    if (!cache.has(id)) {
        const b = new Builder();
        (MODELS[key] || house)(b, level);
        cache.set(id, b.finish());
    }
    return cache.get(id);
}
