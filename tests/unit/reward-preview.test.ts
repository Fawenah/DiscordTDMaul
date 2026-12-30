import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeatProgression, TowerType } from '@woodland/contracts';
import { cardTowerPreviews } from '../../apps/client/src/reward-preview.ts';

const progression: SeatProgression = {
  seatId: 0,
  minimumTowerLevels: {},
  rerollsRemaining: 3,
  cards: {},
  paths: {},
  builtTypes: [],
  offer: null,
  storage: [],
  lastReward: null,
};
const towers = (types: TowerType[]) => types.map((type) => ({ type, seatId: 0 }));

test('attack card footer lists currently built own eligible types, excluding walls and foreign towers', () => {
  const rows = cardTowerPreviews(
    'stout-ammunition',
    progression,
    [
      ...towers(['watchtower', 'watchtower', 'dew-bell', 'wall']),
      { type: 'stone-lobber', seatId: 1 },
    ],
    0,
  );
  assert.deepEqual(rows, [{ type: 'watchtower', name: 'Watchtower', changes: ['Dmg: 7 → 7.42'] }]);
});

test('rarity and existing seat ranks affect value deltas without mutating progression', () => {
  const before = { ...progression, cards: { 'stout-ammunition': 2 } };
  const rows = cardTowerPreviews('stout-ammunition-epic', before, towers(['watchtower']), 0);
  assert.deepEqual(rows[0].changes, ['Dmg: 7.84 → 9.52']);
  assert.deepEqual(before.cards, { 'stout-ammunition': 2 });
  assert.deepEqual(
    cardTowerPreviews('quick-hands', progression, towers(['watchtower']), 0)[0].changes,
    ['Atk/s: 1.54 → 1.6'],
  );
});

test('range, slow and aura display effective capped values and cap state', () => {
  const capped = {
    ...progression,
    cards: { 'far-sight-epic': 20, 'lingering-dew': 5, 'steady-wind': 30 },
  };
  assert.deepEqual(cardTowerPreviews('far-sight', capped, towers(['watchtower']), 0)[0].changes, [
    'Range: 8 · At cap',
  ]);
  assert.deepEqual(cardTowerPreviews('lingering-dew', capped, towers(['dew-bell']), 0)[0].changes, [
    'Slow: 50% · At cap',
  ]);
  assert.deepEqual(cardTowerPreviews('steady-wind', capped, towers(['wind-chime']), 0)[0].changes, [
    'Speed aura: 100% · At cap',
  ]);
  assert.deepEqual(
    cardTowerPreviews('lingering-dew-epic', progression, towers(['dew-bell']), 0)[0].changes,
    ['Slow: 25% → 45%'],
  );
});

test('income, life and cash rewards do not claim tower stat changes; legendary bounty describes attack types', () => {
  for (const id of ['village-heart', 'supply-cache', 'harvest-ledger'] as const)
    assert.deepEqual(
      cardTowerPreviews(id, progression, towers(['watchtower', 'wind-chime']), 0),
      [],
    );
  assert.deepEqual(
    cardTowerPreviews(
      'bounty-purse-legendary',
      progression,
      towers(['watchtower', 'dew-bell']),
      0,
    )[0].changes,
    ['Base bounty bonus: 0% → 1%'],
  );
});

test('type-specific previews follow built/sold towers and use chosen evolution name', () => {
  const paths = { ...progression, paths: { watchtower: 'swift-watch' as const } };
  assert.equal(
    cardTowerPreviews('watchful-craft', paths, towers(['watchtower']), 0)[0].name,
    'Rapid Fire Tower',
  );
  assert.deepEqual(cardTowerPreviews('watchful-craft', paths, towers(['stone-lobber']), 0), []);
});
