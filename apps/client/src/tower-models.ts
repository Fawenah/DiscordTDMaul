import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Bake only rigid siblings together, preserving the independent animation pivots. */
function mergeAssembly(assembly: THREE.Group) {
  const originals = assembly.children.filter(
    (child): child is THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> =>
      child instanceof THREE.Mesh &&
      child.material instanceof THREE.MeshStandardMaterial &&
      (child.material.emissiveIntensity === 0 || child.material.emissive.getHex() === 0),
  );
  if (!originals.length) return;
  const parts = originals.map((mesh) => {
    mesh.updateMatrix();
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrix);
    // UVs are unused; vertex colors preserve each part's linear-space material color.
    geometry.deleteAttribute('uv');
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    const { r, g, b } = mesh.material.color;
    for (let index = 0; index < colors.length; index += 3) {
      colors[index] = r;
      colors[index + 1] = g;
      colors[index + 2] = b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  });
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!geometry) throw new Error('Tower assembly geometry could not be merged.');
  const merged = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  );
  merged.name = `rigid:${assembly.name || 'base'}`;
  // Originals are unique per invocation, but dispose each resource only once.
  const resources = new Set<THREE.BufferGeometry | THREE.Material>();
  for (const mesh of originals) {
    assembly.remove(mesh);
    resources.add(mesh.geometry);
    resources.add(mesh.material);
  }
  for (const resource of resources) resource.dispose();
  assembly.add(merged);
}

export interface TowerModel {
  group: THREE.Group;
  /** Forward is positive Z; the board aims this assembly at the target. */
  yaw: THREE.Group;
  /** Local X pivot for a short bow recoil or throwing-arm kick. */
  action: THREE.Group;
  restRotationX: number;
}

/** Original small woodland buildings. Every invocation owns all its resources. */
export function createTowerModel(
  type: 'watchtower' | 'stone-lobber',
  seatColor: THREE.ColorRepresentation,
): TowerModel {
  const group = new THREE.Group();
  group.name = `tower-model:${type}`;
  const yaw = new THREE.Group();
  yaw.name = 'aim';
  const action = new THREE.Group();
  action.name = 'action';
  const wood = 0x967047;
  const darkWood = 0x604c37;
  const stone = 0xaaa18b;
  const leaf = 0x68845b;
  const moss = 0x829666;
  const part = (
    parent: THREE.Group,
    name: string,
    geometry: THREE.BufferGeometry,
    color: THREE.ColorRepresentation,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    parent.add(mesh);
    return mesh;
  };
  const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
  const cylinder = (top: number, bottom: number, height: number, sides = 8) =>
    new THREE.CylinderGeometry(top, bottom, height, sides);

  part(group, 'rounded-stone-footing', cylinder(0.39, 0.44, 0.17), stone, [0, 0.305, 0]);
  part(group, 'moss-rim', cylinder(0.39, 0.4, 0.045), moss, [0, 0.41, 0]);
  group.add(yaw);
  yaw.add(action);

  if (type === 'watchtower') {
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.24, 0.24]) {
        part(group, 'timber-post', cylinder(0.045, 0.055, 0.67, 6), wood, [x, 0.75, z]);
      }
    }
    part(group, 'lookout-platform', box(0.68, 0.1, 0.67), wood, [0, 1.05, 0]);
    part(group, 'rear-woven-screen', box(0.6, 0.2, 0.045), darkWood, [0, 1.19, -0.29]);
    // Two broad, low-pitched leaf roofs remain legible from an elevated camera.
    part(
      group,
      'lower-leaf-roof',
      new THREE.ConeGeometry(0.49, 0.26, 4),
      leaf,
      [0, 1.49, -0.03],
      [0, Math.PI / 4, 0],
    );
    part(
      group,
      'upper-leaf-roof',
      new THREE.ConeGeometry(0.36, 0.2, 4),
      moss,
      [0, 1.61, -0.03],
      [0, Math.PI / 4, 0],
    );
    part(group, 'seat-cloth', box(0.27, 0.22, 0.025), seatColor, [0, 0.87, 0.345]);
    const lantern = part(
      group,
      'amber-lantern',
      cylinder(0.065, 0.065, 0.13, 6),
      0xf2bc68,
      [0.31, 1.23, 0.24],
    );
    lantern.material.emissive.setHex(0xb87529);
    lantern.material.emissiveIntensity = 0.28;
    yaw.position.set(0, 1.18, 0);
    action.position.z = 0.07;
    part(action, 'bow-stock', box(0.075, 0.065, 0.44), darkWood, [0, 0, 0.1]);
    part(action, 'bow-left', box(0.24, 0.05, 0.05), wood, [-0.105, 0, 0.26], [0, -0.3, 0]);
    part(action, 'bow-right', box(0.24, 0.05, 0.05), wood, [0.105, 0, 0.26], [0, 0.3, 0]);
    part(action, 'bow-string', box(0.43, 0.012, 0.012), 0xd9c899, [0, 0, 0.2]);
  } else {
    for (const x of [-0.25, 0.25]) {
      part(group, 'timber-sled', box(0.12, 0.13, 0.73), darkWood, [x, 0.49, 0]);
      part(yaw, 'thrower-frame', box(0.1, 0.45, 0.12), wood, [x, 0.04, -0.07], [0.25, 0, 0]);
    }
    yaw.position.y = 0.74;
    part(
      yaw,
      'axle',
      cylinder(0.045, 0.045, 0.64, 6),
      darkWood,
      [0, 0.2, -0.08],
      [0, 0, Math.PI / 2],
    );
    part(
      yaw,
      'rope-spool',
      cylinder(0.085, 0.085, 0.19, 8),
      0xd0b984,
      [-0.25, -0.07, 0.13],
      [0, 0, Math.PI / 2],
    );
    part(yaw, 'crank-handle', box(0.07, 0.19, 0.045), darkWood, [-0.36, -0.04, 0.13]);
    action.position.set(0, 0.2, -0.08);
    action.rotation.x = -0.36;
    part(action, 'throwing-arm', box(0.08, 0.08, 0.71), wood, [0, 0, 0.08]);
    part(action, 'stone-cup', cylinder(0.14, 0.1, 0.075, 8), darkWood, [0, 0.04, 0.37]);
    part(action, 'loaded-stone', new THREE.IcosahedronGeometry(0.115, 0), stone, [0, 0.14, 0.37]);
    part(group, 'seat-cloth', box(0.3, 0.2, 0.025), seatColor, [0, 0.63, 0.37]);
    for (const x of [-0.32, 0.32]) {
      const sprig = part(group, 'leaf-sprig', new THREE.SphereGeometry(0.11, 6, 4), leaf, [
        x,
        0.48,
        -0.24,
      ]);
      sprig.scale.set(0.65, 0.35, 1.3);
      sprig.rotation.y = x < 0 ? -0.6 : 0.6;
    }
  }
  for (const assembly of [group, yaw, action]) mergeAssembly(assembly);
  return { group, yaw, action, restRotationX: action.rotation.x };
}
