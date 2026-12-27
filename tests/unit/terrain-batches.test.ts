import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { batchTerrain } from '../../apps/client/src/terrain-batches.ts';

test('static terrain batching preserves transformed vertices, colors and triangle count', () => {
  const terrain = new THREE.Group();
  const meshes = [0, 1, 2].map((index) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: index === 2 ? 0x123456 : 0xabcdef, roughness: 1 }),
    );
    mesh.position.set(index * 2, 0.5, 1);
    mesh.rotation.y = Math.PI / 4;
    mesh.scale.set(0.7, 0.2, 0.8);
    mesh.updateMatrix();
    terrain.add(mesh);
    return mesh;
  });
  const expected = meshes.slice(0, 2).flatMap((mesh) => {
    const attribute = mesh.geometry.getAttribute('position');
    return Array.from({ length: attribute.count }, (_, index) =>
      new THREE.Vector3().fromBufferAttribute(attribute, index).applyMatrix4(mesh.matrix),
    );
  });
  let releasedGeometries = 0;
  let releasedMaterials = 0;
  for (const mesh of meshes.slice(0, 2)) {
    mesh.geometry.addEventListener('dispose', () => releasedGeometries++);
    mesh.material.addEventListener('dispose', () => releasedMaterials++);
  }
  batchTerrain(terrain);
  assert.equal(terrain.children.length, 2);
  assert.ok(terrain.children.includes(meshes[2]));
  const merged = terrain.children.find((child) => child.name === 'terrain-batch') as THREE.Mesh;
  assert.equal((merged.material as THREE.MeshStandardMaterial).color.getHex(), 0xabcdef);
  assert.equal(merged.geometry.index!.count, 72);
  assert.equal(releasedGeometries, 2);
  assert.equal(releasedMaterials, 2);
  const actual = merged.geometry.getAttribute('position');
  assert.equal(actual.count, expected.length);
  for (let index = 0; index < actual.count; index++)
    assert.ok(
      new THREE.Vector3().fromBufferAttribute(actual, index).distanceTo(expected[index]) < 1e-6,
    );
  // Repeated batching is stable, and disposal remains owned by the terrain group.
  batchTerrain(terrain);
  assert.equal(terrain.children.length, 2);
});
