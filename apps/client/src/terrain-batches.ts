import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Bake static, direct-child terrain meshes into batches with identical materials. */
export function batchTerrain(terrain: THREE.Group) {
  const buckets = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();
  for (const child of terrain.children) {
    if (
      !(child instanceof THREE.Mesh) ||
      child instanceof THREE.InstancedMesh ||
      !(child.material instanceof THREE.MeshStandardMaterial) ||
      child.material.transparent ||
      !child.visible ||
      child.renderOrder !== 0
    )
      continue;
    const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const material = mesh.material;
    const { uuid: _uuid, metadata: _metadata, ...properties } = material.toJSON();
    const layout = Object.entries(mesh.geometry.attributes).map(([name, attribute]) => [
      name,
      attribute.itemSize,
      attribute.normalized,
    ]);
    const key = JSON.stringify([
      properties,
      material.color.toArray(),
      material.emissive.toArray(),
      mesh.geometry.index !== null,
      layout,
    ]);
    const bucket = buckets.get(key) ?? [];
    bucket.push(mesh);
    buckets.set(key, bucket);
  }
  for (const sources of buckets.values()) {
    if (sources.length < 2) continue;
    const geometries = sources.map((mesh) => {
      mesh.updateMatrix();
      return mesh.geometry.clone().applyMatrix4(mesh.matrix);
    });
    const merged = mergeGeometries(geometries);
    for (const geometry of geometries) geometry.dispose();
    if (!merged) continue; // An unsupported future geometry can retain its original draw path.
    const material = sources[0].material.clone();
    const batch = new THREE.Mesh(merged, material);
    batch.name = 'terrain-batch';
    for (const source of sources) terrain.remove(source);
    // Sources are exclusively owned static terrain, including their original materials.
    for (const geometry of new Set(sources.map((source) => source.geometry))) geometry.dispose();
    for (const sourceMaterial of new Set(sources.map((source) => source.material)))
      sourceMaterial.dispose();
    terrain.add(batch);
  }
}
