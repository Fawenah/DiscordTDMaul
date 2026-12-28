import * as THREE from 'three';
import { type EnemySpecies } from '@woodland/contracts';

/** Small, static woodland silhouettes. Geometry/materials are shared by every creature. */
export class EnemyModels {
  private sphere = new THREE.SphereGeometry(1, 10, 8);
  private cone = new THREE.ConeGeometry(1, 1, 5);
  private stone = new THREE.IcosahedronGeometry(1, 0);
  private stem = new THREE.CylinderGeometry(1, 1, 1, 5);
  private materials = {
    fur: new THREE.MeshStandardMaterial({ color: 0xb89c75, roughness: 1 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x719267, roughness: 1 }),
    gale: new THREE.MeshStandardMaterial({ color: 0x4e9e9b, roughness: 1 }),
    mint: new THREE.MeshStandardMaterial({ color: 0xb7d8ad, roughness: 1 }),
    pebble: new THREE.MeshStandardMaterial({ color: 0x938b7c, roughness: 1 }),
    shell: new THREE.MeshStandardMaterial({ color: 0x5d645f, roughness: 1 }),
    moss: new THREE.MeshStandardMaterial({ color: 0x63814d, roughness: 1 }),
    bud: new THREE.MeshStandardMaterial({ color: 0xc3ce79, roughness: 1 }),
    ember: new THREE.MeshStandardMaterial({ color: 0xb56a43, roughness: 1 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xf1ba59, roughness: 1 }),
    bark: new THREE.MeshStandardMaterial({ color: 0x786146, roughness: 1 }),
    mushroom: new THREE.MeshStandardMaterial({ color: 0xce9a78, roughness: 1 }),
    charcoal: new THREE.MeshStandardMaterial({ color: 0x655a51, roughness: 1 }),
    eye: new THREE.MeshBasicMaterial({ color: 0x25382e }),
  };

  make(species: EnemySpecies): THREE.Group {
    const group = new THREE.Group();
    group.name = `enemy-model:${species}`;
    const part = (
      geometry: THREE.BufferGeometry,
      material: keyof typeof this.materials,
      position: [number, number, number],
      scale: [number, number, number],
      tilt = 0,
    ) => {
      const mesh = new THREE.Mesh(geometry, this.materials[material]);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      mesh.rotation.z = tilt;
      group.add(mesh);
      return mesh;
    };
    const boss = species.includes('-');
    const color = {
      leafling: 'fur',
      runner: 'gale',
      armored: 'pebble',
      regenerator: 'moss',
      steadfast: 'ember',
      'meadow-warden': 'bark',
      'moss-elder': 'moss',
      'ember-ancient': 'charcoal',
    } as const;
    const runner = species === 'runner';
    part(
      this.sphere,
      color[species],
      [0, 0.43, 0],
      runner ? [0.18, 0.28, 0.3] : [0.24, 0.27, 0.28],
    );
    for (const x of [-0.12, 0.12]) {
      part(this.sphere, 'eye', [x, 0.51, 0.235], [0.04, 0.045, 0.035]);
    }

    if (species === 'leafling') {
      // A soft seed-pod hood, overlapping leaf ears and tiny root feet: an
      // original woodland creature with a warm face visible from above.
      part(this.sphere, 'leaf', [0, 0.63, -0.07], [0.27, 0.2, 0.25]);
      for (const side of [-1, 1]) {
        part(this.sphere, 'leaf', [side * 0.19, 0.81, -0.06], [0.09, 0.22, 0.055], -side * 0.55);
        part(this.sphere, 'bark', [side * 0.13, 0.16, 0.045], [0.085, 0.075, 0.13]);
        part(this.sphere, 'bud', [side * 0.22, 0.4, 0.04], [0.065, 0.11, 0.065], side * 0.3);
      }
      part(this.stem, 'bark', [0, 0.82, -0.1], [0.025, 0.2, 0.025], -0.18);
    }

    if (runner) {
      for (const side of [-1, 1]) {
        const ear = part(
          this.cone,
          runner ? 'mint' : 'leaf',
          [side * 0.14, runner ? 0.81 : 0.76, runner ? -0.08 : 0],
          runner ? [0.065, 0.4, 0.08] : [0.09, 0.28, 0.09],
          -side * 0.18,
        );
        if (runner) ear.rotation.x = -0.5;
      }
      if (runner) {
        const tail = part(this.cone, 'mint', [0, 0.38, -0.35], [0.09, 0.34, 0.08]);
        tail.rotation.x = -Math.PI / 2;
      }
    }

    if (species === 'armored' || species === 'ember-ancient') {
      // Low, broad overlapping stones make armor legible without relying on color.
      for (const [x, z] of [
        [-0.18, -0.04],
        [0.18, -0.04],
        [0, -0.2],
        [0, 0.08],
      ]) {
        part(
          this.stone,
          species === 'armored' ? 'shell' : 'bark',
          [x, 0.62, z],
          [0.19, 0.17, 0.19],
        );
      }
    }

    if (species === 'regenerator') {
      part(this.stem, 'bud', [0, 0.77, -0.02], [0.025, 0.26, 0.025]);
      for (const side of [-1, 1]) {
        part(this.sphere, 'bud', [side * 0.1, 0.87, -0.02], [0.13, 0.045, 0.075], side * 0.35);
      }
    }

    if (species === 'steadfast' || species === 'ember-ancient') {
      for (const side of [-1, 0, 1]) {
        part(
          this.cone,
          'amber',
          [side * 0.13, side ? 0.79 : 0.88, -0.05],
          [0.075, side ? 0.25 : 0.42, 0.095],
          -side * 0.3,
        );
      }
      if (boss) {
        for (const side of [-1, 1]) {
          part(this.stone, 'ember', [side * 0.28, 0.43, 0], [0.13, 0.22, 0.18]);
        }
      }
    }

    if (species === 'meadow-warden') {
      part(this.stone, 'bark', [0, 0.43, -0.09], [0.3, 0.36, 0.25]);
      for (const side of [-1, 1]) {
        part(this.stem, 'bark', [side * 0.2, 0.82, -0.06], [0.045, 0.5, 0.045], -side * 0.35);
        part(this.stem, 'bark', [side * 0.32, 0.95, -0.06], [0.035, 0.24, 0.035], -side * 0.95);
        part(this.sphere, 'leaf', [side * 0.28, 1.08, -0.06], [0.105, 0.06, 0.08]);
      }
    }

    if (species === 'moss-elder') {
      part(this.sphere, 'moss', [0, 0.45, -0.04], [0.34, 0.31, 0.3]);
      for (const [x, height, size] of [
        [-0.19, 0.8, 0.16],
        [0.09, 0.92, 0.21],
        [0.28, 0.66, 0.12],
      ]) {
        part(this.stem, 'bud', [x, height - 0.1, -0.1], [0.035, 0.22, 0.035]);
        part(this.sphere, 'mushroom', [x, height, -0.1], [size, size * 0.42, size]);
      }
    }
    return group;
  }

  dispose() {
    for (const geometry of [this.sphere, this.cone, this.stone, this.stem]) geometry.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
