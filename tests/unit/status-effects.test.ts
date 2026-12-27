import assert from 'node:assert/strict';
import test from 'node:test';
import type { Enemy, Tower } from '@woodland/contracts';
import { enemyStatusEffects } from '../../apps/client/src/status-effects.ts';

const enemy: Enemy = {
  species: 'leafling',
  goalId: 'village',
  id: 'enemy',
  kind: 'walker',
  x: 3,
  y: 3,
  fromX: 3,
  fromY: 3,
  toX: null,
  toY: null,
  health: 10,
  maxHealth: 10,
  state: 'walking',
  targetTowerId: null,
  speedMultiplier: 1,
  slowSourceId: null,
  burnTicks: 0,
  freezeTicks: 0,
  chillTicks: 0,
};
test('active monster statuses coexist and disappear when their sources/timers expire', () => {
  const state = { towers: [], groundEffects: [] };
  assert.deepEqual(enemyStatusEffects(enemy, state), []);
  assert.deepEqual(enemyStatusEffects({ ...enemy, speedMultiplier: 0.75 }, state), ['slowed']);
  assert.deepEqual(enemyStatusEffects({ ...enemy, speedMultiplier: 0, freezeTicks: 5 }, state), [
    'frozen',
  ]);
  assert.deepEqual(
    enemyStatusEffects(
      {
        ...enemy,
        speedMultiplier: 0,
        slowSourceId: 'bell',
        chillTicks: 4,
        burnTicks: 5,
        freezeTicks: 5,
      },
      state,
    ),
    ['slowed', 'burning', 'frozen'],
  );
});
test('burning also indicates active ground fire and Fire Bell damage, without a lingering burn', () => {
  const patch = {
    id: 'patch',
    kind: 'fire' as const,
    seatId: 0,
    x: 3,
    y: 3,
    radius: 1,
    remainingTicks: 5,
  };
  assert.deepEqual(enemyStatusEffects(enemy, { towers: [], groundEffects: [patch] }), ['burning']);
  assert.deepEqual(
    enemyStatusEffects(enemy, { towers: [], groundEffects: [{ ...patch, remainingTicks: 0 }] }),
    [],
  );
  assert.deepEqual(
    enemyStatusEffects({ ...enemy, x: 5 }, { towers: [], groundEffects: [patch] }),
    [],
  );
  const bell = {
    id: 'bell',
    type: 'dew-bell',
    variant: 'wide-dew',
    x: 3,
    y: 4,
    stats: { range: 2 },
  } as Tower;
  assert.deepEqual(enemyStatusEffects(enemy, { towers: [bell], groundEffects: [] }), ['burning']);
  assert.deepEqual(
    enemyStatusEffects({ ...enemy, x: 8 }, { towers: [bell], groundEffects: [] }),
    [],
  );
});
