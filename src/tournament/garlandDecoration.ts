import type * as Three from 'three';

/** Build once in local Y coordinates; callers rotate the whole decorated bar. */
export function createGarland(THREE: typeof Three, length: number, width: number, color: string): {
    group: Three.Group; dispose: () => void;
} {
    const group = new THREE.Group();
    const pixels = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const index = (y * 64 + x) * 4;
        const needle = (x + y * 3) % 17 < 3, shade = ((x * 13 + y * 7) % 19) / 19;
        pixels[index] = needle ? 65 : 12 + shade * 14;
        pixels[index + 1] = needle ? 142 : 65 + shade * 35;
        pixels[index + 2] = needle ? 63 : 28 + shade * 18;
        pixels[index + 3] = 255;
    }
    const texture = new THREE.DataTexture(pixels, 64, 64);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(3, length * 2);
    texture.needsUpdate = true;
    const greenery = new THREE.MeshStandardMaterial({ color, map: texture, roughness: .95 });
    const needleMaterial = new THREE.MeshStandardMaterial({ color: '#318b50', roughness: .9 });
    const gold = new THREE.MeshStandardMaterial({ color: '#f2b134', metalness: .65, roughness: .25 });
    const ornaments = ['#e83551', '#52bcf3', '#f2b134'].map((tint) =>
        new THREE.MeshStandardMaterial({ color: tint, metalness: .5, roughness: .2 }));
    const coreGeometry = new THREE.CylinderGeometry(width * .3, width * .3, length, 16);
    const needleGeometry = new THREE.ConeGeometry(width * .07, width * .35, 4);
    const ornamentGeometry = new THREE.SphereGeometry(width * .23, 12, 8);
    const capGeometry = new THREE.CylinderGeometry(width * .055, width * .055, width * .09, 8);
    const core = new THREE.Mesh(coreGeometry, greenery);
    core.name = 'textured-evergreen';
    group.add(core);
    const count = Math.ceil(length * 48);
    const needles = new THREE.InstancedMesh(needleGeometry, needleMaterial, count);
    needles.name = 'evergreen-needles';
    const transform = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3();
    const tint = new THREE.Color();
    for (let i = 0; i < count; i++) {
        const angle = i * 2.4;
        direction.set(Math.cos(angle), 0, Math.sin(angle));
        transform.position.set(direction.x * width * .315, ((i + .5) / count - .5) * (length - width * .16), direction.z * width * .315);
        transform.quaternion.setFromUnitVectors(up, direction);
        transform.updateMatrix();
        needles.setMatrixAt(i, transform.matrix);
        needles.setColorAt(i, tint.set(i % 3 ? '#247842' : '#56a45c'));
    }
    group.add(needles);
    const ornamentCount = Math.floor(length / .7);
    for (let i = 0; i < ornamentCount; i++) {
        const angle = i * 2.4, radial = width * .26;
        const ornament = new THREE.Mesh(ornamentGeometry, ornaments[i % ornaments.length]);
        ornament.name = 'ornament';
        ornament.position.set(Math.cos(angle) * radial, (i + 1) / (ornamentCount + 1) * length - length / 2, Math.sin(angle) * radial);
        group.add(ornament);
        const cap = new THREE.Mesh(capGeometry, gold);
        cap.position.copy(ornament.position).addScaledVector(direction.set(Math.cos(angle), 0, Math.sin(angle)), -width * .23);
        cap.quaternion.setFromUnitVectors(up, direction);
        group.add(cap);
    }
    return { group, dispose: () => {
        needles.dispose();
        for (const geometry of [coreGeometry, needleGeometry, ornamentGeometry, capGeometry]) geometry.dispose();
        for (const material of [greenery, needleMaterial, gold, ...ornaments]) material.dispose();
        texture.dispose();
    } };
}
