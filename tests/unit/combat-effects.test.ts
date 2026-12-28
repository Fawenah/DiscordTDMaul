import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
  CombatEffects,
  PROJECTILE_CAP,
  BURST_CAP,
  projectilePosition,
} from '../../apps/client/src/combat-effects.ts';

test('cosmetic trajectories preserve endpoints and put stones above direct shots', () => {
  const from = new THREE.Vector3(1, 1.3, 2),
    to = new THREE.Vector3(4, 0.6, 8);
  assert.deepEqual(projectilePosition(from, to, -1, 1), from);
  assert.deepEqual(projectilePosition(from, to, 2, 1), to);
  const arc = projectilePosition(from, to, 0.5, 1.15);
  assert.ok(Math.abs(arc.y - 2.1) < 0.001);
  assert.ok(arc.y > projectilePosition(from, to, 0.5, 0.12).y);
  assert.equal(from.y, 1.3);
});

test('fixed effect pools drop overflow, recycle, suppress reduced motion and release resources', () => {
  const scene = new THREE.Scene(),
    effects = new CombatEffects(scene);
  const from = new THREE.Vector3(0, 1, 0),
    to = new THREE.Vector3(3, 0.6, 1);
  const count = effects.group.children.length;
  for (let n = 0; n < PROJECTILE_CAP; n++) assert.ok(effects.shot('stone-lobber', from, to, 0));
  assert.equal(effects.shot('watchtower', from, to, 0), false);
  for (let n = 0; n < BURST_CAP; n++) assert.ok(effects.burst(to, 'build', 0));
  assert.equal(effects.burst(to, 'kill', 0), false);
  assert.equal(effects.group.children.length, count);
  effects.update(180, false);
  assert.ok(effects.active);
  effects.update(400, false);
  assert.ok(effects.shot('watchtower', from, to, 400));
  effects.update(450, true);
  assert.equal(effects.active, false);
  assert.ok(effects.group.children.every((child) => !child.visible));
  assert.ok(effects.shot('watchtower', from, to, 450));
  effects.update(1000, false);
  effects.update(1400, false);
  assert.equal(effects.active, false);
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  effects.group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        materials.add(material);
    }
  });
  let geometryDisposals = 0,
    materialDisposals = 0;
  for (const geometry of geometries)
    geometry.addEventListener('dispose', () => geometryDisposals++);
  for (const material of materials) material.addEventListener('dispose', () => materialDisposals++);
  effects.dispose();
  assert.equal(geometryDisposals, geometries.size);
  assert.equal(materialDisposals, materials.size);
  assert.equal(scene.children.length, 0);
});
