import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { type EnemySpecies } from '@woodland/contracts';
import { EnemyBatches } from '../../apps/client/src/enemy-batches.ts';
import { EnemyModels } from '../../apps/client/src/enemy-visuals.ts';

const species: EnemySpecies[] = [
  'leafling',
  'runner',
  'armored',
  'regenerator',
  'steadfast',
  'meadow-warden',
  'moss-elder',
  'ember-ancient',
];

function instances(group: THREE.Group) {
  return group.children as THREE.InstancedMesh[];
}

function key(mesh: THREE.Mesh) {
  assert.ok(!Array.isArray(mesh.material));
  return `${mesh.geometry.uuid}:${mesh.material.uuid}`;
}

function closeMatrix(actual: THREE.Matrix4, expected: THREE.Matrix4) {
  actual.elements.forEach((value, i) => {
    assert.ok(Math.abs(value - expected.elements[i]) < 0.00001, `matrix element ${i}`);
  });
}

test('all eight species retain original part transforms, materials and boss scaling', () => {
  const models = new EnemyModels();
  const group = new THREE.Group();
  const batches = new EnemyBatches(group, models);
  const expected = new Map<string, THREE.Matrix4[]>();
  batches.begin();
  for (const [index, type] of species.entries()) {
    const position = new THREE.Vector3(index * 2 - 7, 0, index - 4);
    const boss = type.includes('-');
    const original = models.make(type);
    original.position.copy(position);
    original.scale.setScalar(boss ? 1.7 : 1);
    original.updateMatrixWorld(true);
    original.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const bucketKey = key(object);
      const matrices = expected.get(bucketKey) ?? [];
      matrices.push(object.matrixWorld.clone());
      expected.set(bucketKey, matrices);
    });
    batches.add(type, position, boss);
  }
  batches.end();
  assert.equal(group.children.length, expected.size);
  for (const mesh of instances(group)) {
    const matrices = expected.get(key(mesh))!;
    assert.equal(mesh.count, matrices.length);
    assert.equal(mesh.frustumCulled, false);
    assert.equal(mesh.instanceMatrix.usage, THREE.DynamicDrawUsage);
    for (const [index, expectedMatrix] of matrices.entries()) {
      const actual = new THREE.Matrix4();
      mesh.getMatrixAt(index, actual);
      closeMatrix(actual, expectedMatrix);
    }
  }
  batches.dispose();
  models.dispose();
});

test('growth preserves this frame, removed creatures disappear and empty frames draw nothing', () => {
  const models = new EnemyModels();
  const group = new THREE.Group();
  const batches = new EnemyBatches(group, models);
  batches.begin();
  batches.add('leafling', new THREE.Vector3(), false);
  batches.end();
  const bodyGeometry = models.make('leafling').children[0] as THREE.Mesh;
  const first = instances(group).find((mesh) => key(mesh) === key(bodyGeometry))!;
  let disposed = 0;
  first.addEventListener('dispose', () => disposed++);
  batches.begin();
  for (let i = 0; i < 70; i++) batches.add('leafling', new THREE.Vector3(i, 0, 0), false);
  batches.end();
  assert.equal(disposed, 1);
  const body = instances(group).find((mesh) => key(mesh) === key(bodyGeometry))!;
  assert.equal(body.count, 70);
  for (let i = 0; i < 70; i++) {
    const matrix = new THREE.Matrix4();
    body.getMatrixAt(i, matrix);
    assert.equal(matrix.elements[12], i);
  }
  batches.begin();
  batches.add('runner', new THREE.Vector3(), false);
  batches.end();
  assert.equal(body.count, 0);
  assert.ok(instances(group).some((mesh) => mesh.count > 0));
  batches.begin();
  batches.end();
  assert.ok(instances(group).every((mesh) => mesh.count === 0));
  batches.dispose();
  models.dispose();
});

test('batch disposal releases instance resources but leaves shared models usable', () => {
  const models = new EnemyModels();
  const group = new THREE.Group();
  const batches = new EnemyBatches(group, models);
  batches.begin();
  batches.add('leafling', new THREE.Vector3(), false);
  batches.end();
  let instanceDisposals = 0;
  let sharedDisposals = 0;
  const geometries = new Set(instances(group).map((mesh) => mesh.geometry));
  const materials = new Set(instances(group).map((mesh) => mesh.material as THREE.Material));
  for (const mesh of instances(group)) mesh.addEventListener('dispose', () => instanceDisposals++);
  for (const resource of [...geometries, ...materials])
    resource.addEventListener('dispose', () => sharedDisposals++);
  const count = group.children.length;
  batches.dispose();
  batches.dispose();
  assert.equal(instanceDisposals, count);
  assert.equal(sharedDisposals, 0);
  assert.equal(group.children.length, 0);
  batches.begin();
  batches.add('leafling', new THREE.Vector3(), false);
  batches.end();
  assert.ok(group.children.length > 0);
  batches.dispose();
  assert.equal(sharedDisposals, 0);
  models.dispose();
  assert.equal(sharedDisposals, geometries.size + materials.size);
});
