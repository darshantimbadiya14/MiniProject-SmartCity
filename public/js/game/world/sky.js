import * as THREE from 'three';
import { smoothstep } from './shape.js';

/** Hour, zenith, horizon, sunlight, sunlight strength, ambient strength, exposure. */
const HOURS = [
    [0, 0x0a1430, 0x1d3150, 0x9db8e8, 1.25, 1.15, 1.5],
    [4.8, 0x0b1428, 0x26334c, 0x9db8e8, 1, 1.1, 1.45],
    [6, 0x4a689a, 0xf0b48c, 0xffc192, 2.2, 1.3, 1.25],
    [7.5, 0x4f8ac2, 0xf4d9b8, 0xffd7a6, 3.0, 0.8, 1],
    [11, 0x3a7fc4, 0xcfe4ee, 0xfff3df, 3.7, 0.95, 0.96],
    [15, 0x3f83c4, 0xd6e6ea, 0xffefd2, 3.6, 0.92, 0.96],
    [17.3, 0x4a76a8, 0xf6c58c, 0xffc583, 3.4, 1.0, 1.08],
    [18.4, 0x465f96, 0xf2a273, 0xffac78, 2.6, 1.35, 1.3],
    [19.4, 0x1b2850, 0x6a5e84, 0xb79bc8, 1, 1.25, 1.45],
    [20.5, 0x0a1430, 0x21365a, 0x9db8e8, 1.25, 1.15, 1.5],
    [24, 0x0a1430, 0x1d3150, 0x9db8e8, 1.25, 1.15, 1.5],
].map(([hour, zenith, horizon, sun, sunPower, ambient, exposure]) => ({
    hour, sunPower, ambient, exposure,
    zenith: new THREE.Color(zenith), horizon: new THREE.Color(horizon), sun: new THREE.Color(sun),
}));

const domeShader = {
    vertexShader: `
        varying vec3 vDir;
        void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
            gl_Position.z = gl_Position.w * 0.99999;
        }`,
    fragmentShader: `
        uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir;
        uniform float uNight; uniform float uTime; uniform float uClouds;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float noise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) {
            float v = 0.0; float a = 0.5;
            for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
            return v;
        }
        void main() {
            vec3 d = normalize(vDir);
            float up = max(d.y, 0.0);
            vec3 color = mix(uHorizon, uZenith, pow(up, 0.55));
            float facing = max(dot(d, uSunDir), 0.0);
            color += uSun * (pow(facing, 6.0) * 0.16 + pow(facing, 90.0) * 0.4) * (1.0 - uNight * 0.8);
            color += uSun * smoothstep(0.9993, 0.9997, facing) * mix(9.0, 2.0, uNight);
            if (d.y > 0.02) {
                vec2 plane = d.xz / (d.y + 0.12);
                float cover = smoothstep(0.5, 0.82, fbm(plane * 1.1 + uTime * 0.006));
                vec3 cloud = mix(uHorizon * 1.05 + uSun * 0.12, vec3(1.0) * (0.35 + uHorizon), 0.45);
                color = mix(color, cloud, cover * uClouds * smoothstep(0.02, 0.2, d.y) * mix(0.85, 0.18, uNight));
                vec2 cell = floor(d.xz / (d.y + 0.35) * 130.0);
                float star = step(0.9965, hash(cell)) * (0.5 + 0.5 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0));
                color += star * uNight * smoothstep(0.05, 0.4, d.y) * (1.0 - cover);
            }
            gl_FragColor = vec4(color, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }`,
};

/** Sun, moon, sky and the light they cast, for any hour of the day. */
export class Sky {
    constructor(scene, renderer, uniforms) {
        this.scene = scene;
        this.renderer = renderer;
        this.hour = -1;
        this.night = 0;
        this.uniforms = {
            uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() },
            uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uClouds: { value: 1 }, uTime: uniforms.uTime,
        };

        const dome = (extra) => new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
            ...domeShader, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false, ...extra,
        }));
        this.dome = dome();
        this.dome.frustumCulled = false;
        this.dome.renderOrder = -1;
        scene.add(this.dome);

        // Reflections come from this same sky over a plain green ground.
        this.reflected = new THREE.Scene();
        const reflectedDome = dome({ toneMapped: false });
        reflectedDome.scale.setScalar(50);
        this.ground = new THREE.Mesh(new THREE.CircleGeometry(49, 24), new THREE.MeshBasicMaterial({ toneMapped: false }));
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.position.y = -1;
        this.reflected.add(reflectedDome, this.ground);
        this.pmrem = new THREE.PMREMGenerator(renderer);
        this.lastReflection = -99;

        scene.fog = new THREE.Fog(0xffffff, 45, 185);
        this.sun = new THREE.DirectionalLight(0xffffff, 3);
        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(2048, 2048);
        this.sun.shadow.bias = -0.0004;
        this.fill = new THREE.HemisphereLight(0xffffff, 0x5b6b45, 1);
        scene.add(this.sun, this.sun.target, this.fill);
    }

    /**
     * Keeps the shadows around whatever the camera looks at: tight and sharp up
     * close, wide from far away. Returns true when they need redrawing.
     */
    follow(target, distance) {
        const reach = Math.min(36, Math.max(9, distance * 0.85));
        const seen = this.lit;
        if (seen && Math.hypot(seen.x - target.x, seen.z - target.z) < seen.reach * 0.14 && reach < seen.reach * 1.02 && reach > seen.reach * 0.6) {
            return false;
        }
        this.lit = { x: target.x, z: target.z, reach: reach * 1.15 };
        this.aim();
        return true;
    }

    aim() {
        const { x, z, reach } = this.lit || { x: 0, z: 0, reach: 17 };
        const { sun } = this;
        Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 80 + reach * 2 });
        sun.shadow.camera.updateProjectionMatrix();
        sun.shadow.normalBias = 0.012 + reach * 0.0009;
        sun.target.position.set(x, 0, z);
        sun.position.copy(this.uniforms.uSunDir.value).multiplyScalar(40 + reach).add(sun.target.position);
    }

    /** Returns true when the light moved enough for shadows to need redrawing. */
    setHour(hour) {
        if (Math.abs(hour - this.hour) < 0.004) {
            return false;
        }
        const moved = Math.abs(hour - this.hour) > 0.03 || this.shadowHour === undefined || Math.abs(hour - this.shadowHour) > 0.03;
        this.hour = hour;

        const next = HOURS.findIndex((h) => h.hour >= hour) || 1;
        const a = HOURS[next - 1];
        const b = HOURS[next];
        const t = (hour - a.hour) / (b.hour - a.hour);
        const mix = (key) => a[key] + (b[key] - a[key]) * t;
        const u = this.uniforms;

        u.uZenith.value.lerpColors(a.zenith, b.zenith, t);
        u.uHorizon.value.lerpColors(a.horizon, b.horizon, t);
        u.uSun.value.lerpColors(a.sun, b.sun, t);
        this.night = hour < 12 ? 1 - smoothstep(5, 6.6, hour) : smoothstep(18.1, 19.5, hour);
        u.uNight.value = this.night;

        // The moon takes over from the sun, so there is always one light source.
        const isDay = hour > 5.4 && hour < 19;
        const arc = isDay ? (hour - 5.4) / 13.6 : ((hour + 24 - 19) % 24) / 10.4;
        const height = Math.sin(arc * Math.PI) * (isDay ? 1 : 0.8) + 0.14;
        const swing = (arc - 0.5) * 2.3;
        u.uSunDir.value.set(-Math.sin(swing), height, 0.55 * Math.cos(swing)).normalize();
        this.aim();
        this.sun.color.copy(u.uSun.value);
        this.sun.intensity = mix('sunPower') * smoothstep(0, 0.05, Math.min(arc, 1 - arc) + 0.012);

        this.fill.color.lerpColors(u.uZenith.value, u.uHorizon.value, 0.45).lerp(new THREE.Color(1, 1, 1), 0.2);
        this.fill.intensity = mix('ambient');
        this.scene.fog.color.copy(u.uHorizon.value).lerp(u.uZenith.value, 0.12);
        this.renderer.toneMappingExposure = mix('exposure');
        this.ground.material.color.set(0x55663a).multiplyScalar(0.12 + (1 - this.night) * 0.6);

        if (moved) {
            this.shadowHour = hour;
        }
        return moved;
    }

    /** Reflections cost a few milliseconds, so they follow the sky in steps. */
    refreshReflections() {
        if (Math.abs(this.hour - this.lastReflection) < 0.3) {
            return;
        }
        this.lastReflection = this.hour;
        const clouds = this.uniforms.uClouds.value;
        this.uniforms.uClouds.value = 0.6;
        const target = this.pmrem.fromScene(this.reflected, 0.02, 0.1, 100);
        this.uniforms.uClouds.value = clouds;
        this.scene.environment = target.texture;
        this.scene.environmentIntensity = 0.55;
        this.target?.dispose();
        this.target = target;
    }
}
