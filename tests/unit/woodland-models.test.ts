import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createTowerModel } from '../../apps/client/src/tower-models.ts';
import { EnemyModels } from '../../apps/client/src/enemy-visuals.ts';

function meshes(group: THREE.Group): THREE.Mesh[] {
  const result: THREE.Mesh[] = [];
  group.traverse((object) => {
    if (object instanceof THREE.Mesh) result.push(object);
  });
  return result;
}

test('woodland towers fit a cell and expose independent aiming and action pivots', () => {
  for (const type of ['watchtower', 'stone-lobber'] as const) {
    const model = createTowerModel(type, 0x52a87b);
    assert.equal(model.yaw.parent, model.group);
    assert.equal(model.action.parent, model.yaw);
    assert.equal(model.action.rotation.x, model.restRotationX);
    assert.ok(meshes(model.group).length <= 4, 'bounded draw calls per tower');
    const bounds = new THREE.Box3().setFromObject(model.group, true);
    assert.ok(bounds.min.y >= 0.219, 'rests above the board');
    assert.ok(bounds.max.y <= 1.72, 'does not hide adjacent towers');
    assert.ok(bounds.max.x - bounds.min.x < 0.95);
    assert.ok(bounds.max.z - bounds.min.z < 0.95);
    const seat = new THREE.Color(0x52a87b);
    let hasSeatColor = false;
    for (const mesh of meshes(model.group)) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.name === 'amber-lantern') {
        assert.ok(material.emissive.getHex() > 0);
        continue;
      }
      assert.equal(material.vertexColors, true);
      assert.equal(material.roughness, 0.95);
      assert.deepEqual(mesh.geometry.groups, [], 'single material draw per rigid assembly');
      const colors = mesh.geometry.getAttribute('color');
      assert.equal(colors.count, mesh.geometry.getAttribute('position').count);
      for (let index = 0; index < colors.count; index++) {
        if (
          Math.abs(colors.getX(index) - seat.r) < 0.00001 &&
          Math.abs(colors.getY(index) - seat.g) < 0.00001 &&
          Math.abs(colors.getZ(index) - seat.b) < 0.00001
        )
          hasSeatColor = true;
      }
    }
    assert.ok(hasSeatColor, 'seat cloth retains its original linear color');
    const footing = model.group.getObjectByName(`rigid:tower-model:${type}`)!;
    const originalFooting = new THREE.Box3().setFromObject(footing, true);
    const before = new THREE.Box3().setFromObject(model.action);
    model.yaw.rotation.y = Math.PI / 2;
    model.action.rotation.x += 0.35;
    model.group.updateMatrixWorld(true);
    assert.ok(new THREE.Box3().setFromObject(footing, true).equals(originalFooting));
    assert.ok(!new THREE.Box3().setFromObject(model.action).equals(before));
  }
});

test('clearing one tower cannot dispose resources owned by another tower', () => {
  const first = createTowerModel('watchtower', 'green');
  const second = createTowerModel('watchtower', 'orange');
  const resources = (group: THREE.Group) =>
    new Set(
      meshes(group).flatMap((mesh) => [
        mesh.geometry,
        ...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]),
      ]),
    );
  const firstResources = resources(first.group);
  const secondResources = resources(second.group);
  let secondDisposals = 0;
  for (const resource of secondResources) {
    assert.ok(!firstResources.has(resource));
    resource.addEventListener('dispose', () => secondDisposals++);
  }
  for (const resource of firstResources) resource.dispose();
  assert.equal(secondDisposals, 0);
  for (const resource of secondResources) resource.dispose();
});

test('seed-pod creatures keep shared batch resources and a compact readable silhouette', () => {
  const models = new EnemyModels();
  const first = models.make('leafling');
  const second = models.make('leafling');
  const parts = meshes(first);
  assert.ok(parts.length <= 14);
  assert.equal(parts[0].geometry, meshes(second)[0].geometry);
  assert.equal(parts[0].material, meshes(second)[0].material);
  const bounds = new THREE.Box3().setFromObject(first);
  assert.ok(bounds.max.y < 1.1);
  assert.ok(bounds.max.x - bounds.min.x < 0.8);
  const geometries = new Set(parts.map((part) => part.geometry));
  const materials = new Set(parts.map((part) => part.material as THREE.Material));
  let disposals = 0;
  for (const resource of [...geometries, ...materials])
    resource.addEventListener('dispose', () => disposals++);
  models.dispose();
  assert.equal(disposals, geometries.size + materials.size);
});
