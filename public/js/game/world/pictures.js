import * as THREE from 'three';

const SIZE = 256;
const FOOT = 0.2; // room below the trunk for branches that reach toward the camera
const WIDE = 1.32; // how much world one picture covers
const TILT = 0.62; // seen from above by this much, like most of the game

/**
 * Photographs each kind of tree once and draws the distant ones as flat pictures
 * that face the camera. A wood then costs two triangles a tree instead of 130.
 */
export function treePictures(renderer, kinds) {
    const target = new THREE.WebGLRenderTarget(SIZE * kinds.length, SIZE, {
        type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4,
    });
    const scene = new THREE.Scene();
    const reach = WIDE / 2;
    const camera = new THREE.OrthographicCamera(-reach, reach * (kinds.length * 2 - 1), reach, -reach, 0.1, 20);
    const up = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT));
    camera.position.set(0, Math.sin(TILT) * 8, Math.cos(TILT) * 8).addScaledVector(up, reach - FOOT);
    camera.rotation.x = -TILT;
    kinds.forEach((parts, i) => parts.forEach(([geometry, material]) => {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: material.map, vertexColors: true, alphaTest: material.alphaTest, side: THREE.DoubleSide, toneMapped: false }));
        mesh.position.x = i * WIDE;
        scene.add(mesh);
    }));
    const before = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x3c5a2b, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(before.target);
    renderer.setClearColor(before.colour, before.alpha);
    scene.children.forEach((mesh) => mesh.material.dispose());

    return kinds.map((parts, i) => {
        const geometry = new THREE.PlaneGeometry(WIDE, WIDE).translate(0, reach - FOOT, 0);
        const uv = geometry.attributes.uv;
        for (let k = 0; k < uv.count; k++) {
            uv.setX(k, (i + 0.004 + uv.getX(k) * 0.992) / kinds.length);
        }
        const material = new THREE.MeshStandardMaterial({ map: target.texture, color: new THREE.Color(0.74, 0.8, 0.74), alphaTest: 0.42, roughness: 0.95, envMapIntensity: 0.5 });
        material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
                .replace('#include <beginnormal_vertex>', `
                    vec3 toRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
                    vec3 toUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
                    vec3 toEye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
                    toUp = normalize(toUp + vec3(0.0, 0.35, 0.0));
                    // Rounded, as the leaves it stands in for are.
                    vec3 objectNormal = normalize(toRight * position.x * 2.4 + toUp * (position.y - 0.45) * 2.3 + toEye * 0.5 + vec3(0.0, 0.25, 0.0));`)
                .replace('#include <begin_vertex>', 'vec3 transformed = toRight * position.x + toUp * position.y + toEye * 0.26;');
        };
        material.customProgramCacheKey = () => 'tree-picture';
        return [geometry, material];
    });
}

/** A plain crown that is never seen: it only casts the shadow of a picture. */
export function shadowOnly(mesh) {
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    mesh.onBeforeShadow = () => { mesh.count = mesh.wanted; };
    mesh.onBeforeRender = () => { mesh.count = 0; };
    return mesh;
}
