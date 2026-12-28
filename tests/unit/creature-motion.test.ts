import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { getCreaturePose, CREATURE_STRIDE_MS } from '../../apps/client/src/creature-motion.ts';
import { EnemyBatches } from '../../apps/client/src/enemy-batches.ts';
import { EnemyModels } from '../../apps/client/src/enemy-visuals.ts';

const walking = {
  id: 'enemy-17',
  heading: Math.PI / 2,
  timeMs: 200,
  moving: true,
  frozen: false,
  reducedMotion: false,
};

test('stride is bounded, periodic and independent of creature update order', () => {
  const pose = getCreaturePose(walking);
  getCreaturePose({ ...walking, id: 'another-enemy', timeMs: 9950 });
  assert.deepEqual(getCreaturePose(walking), pose);
  assert.equal(pose.yaw, Math.PI / 2);
  const next = getCreaturePose({ ...walking, timeMs: walking.timeMs + CREATURE_STRIDE_MS });
  assert.ok(Math.abs(next.bob! - pose.bob!) < 1e-12);
  assert.ok(Math.abs(next.squash! - pose.squash!) < 1e-12);
  assert.notEqual(getCreaturePose({ ...walking, timeMs: 300 }).bob, pose.bob);
  for (let timeMs = 0; timeMs < 1200; timeMs += 10) {
    const sample = getCreaturePose({ ...walking, timeMs });
    assert.ok(sample.bob! >= 0 && sample.bob! <= 0.035);
    assert.ok(sample.squash! >= 0.965 && sample.squash! <= 1.035);
  }
});

test('idle, frozen and reduced-motion poses stop movement; hit tint expires', () => {
  for (const flags of [{ moving: false }, { frozen: true }, { reducedMotion: true }]) {
    const pose = getCreaturePose({ ...walking, ...flags });
    assert.deepEqual(pose, { yaw: walking.heading, bob: 0, squash: 1, hit: 0 });
  }
  assert.equal(getCreaturePose({ ...walking, hitElapsedMs: 0 }).hit, 1);
  assert.equal(getCreaturePose({ ...walking, hitElapsedMs: 75 }).hit, 0.5);
  assert.equal(getCreaturePose({ ...walking, hitElapsedMs: -1 }).hit, 0);
  assert.equal(getCreaturePose({ ...walking, hitElapsedMs: 151 }).hit, 0);
  assert.equal(getCreaturePose({ ...walking, hitElapsedMs: 0, reducedMotion: true }).hit, 0);
});

test('hit colors stay per instance through growth, reset to white and never tint shared materials', () => {
  const models = new EnemyModels();
  const group = new THREE.Group();
  const batches = new EnemyBatches(group, models);
  const model = models.make('leafling');
  const body = model.children[0] as THREE.Mesh;
  const material = body.material as THREE.MeshStandardMaterial;
  const original = material.color.clone();
  batches.begin();
  for (let i = 0; i < 35; i++)
    batches.add('leafling', new THREE.Vector3(i, 0, 0), false, { hit: i === 0 ? 1 : 0 });
  batches.end();
  const mesh = group.children.find(
    (part) =>
      (part as THREE.Mesh).geometry === body.geometry &&
      (part as THREE.Mesh).material === body.material,
  ) as THREE.InstancedMesh;
  const color = new THREE.Color();
  mesh.getColorAt(0, color);
  assert.ok(Math.abs(color.g - 0.72) < 1e-6);
  mesh.getColorAt(34, color);
  assert.equal(color.getHex(), 0xffffff);
  assert.deepEqual(material.color, original);
  batches.begin();
  batches.add('leafling', new THREE.Vector3(), false);
  batches.end();
  mesh.getColorAt(0, color);
  assert.equal(color.getHex(), 0xffffff);
  batches.dispose();
  models.dispose();
});

test('pose rotates and bobs whole model without leaking to the next creature', () => {
  const models = new EnemyModels();
  const group = new THREE.Group();
  const batches = new EnemyBatches(group, models);
  const source = models.make('leafling');
  source.updateMatrixWorld(true);
  const part = source.children[0] as THREE.Mesh;
  batches.begin();
  const position = new THREE.Vector3(2, 0, 3);
  batches.add('leafling', position, true, { yaw: Math.PI / 2, bob: 0.03, squash: 1.1 });
  batches.add('leafling', position, false);
  batches.end();
  const mesh = group.children.find(
    (child) =>
      (child as THREE.Mesh).geometry === part.geometry &&
      (child as THREE.Mesh).material === part.material,
  ) as THREE.InstancedMesh;
  const root = new THREE.Matrix4().compose(
    new THREE.Vector3(2, 0.03, 3),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    new THREE.Vector3(1.7 / Math.sqrt(1.1), 1.7 * 1.1, 1.7 / Math.sqrt(1.1)),
  );
  const actual = new THREE.Matrix4();
  const expected = root.multiply(part.matrixWorld);
  mesh.getMatrixAt(0, actual);
  actual.elements.forEach((value, i) => assert.ok(Math.abs(value - expected.elements[i]) < 1e-6));
  const plain = new THREE.Matrix4().makeTranslation(2, 0, 3).multiply(part.matrixWorld);
  mesh.getMatrixAt(1, actual);
  actual.elements.forEach((value, i) => assert.ok(Math.abs(value - plain.elements[i]) < 1e-6));
  assert.deepEqual(position.toArray(), [2, 0, 3]);
  batches.dispose();
  models.dispose();
});
