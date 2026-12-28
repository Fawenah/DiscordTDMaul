import assert from 'node:assert/strict';
import test from 'node:test';
import { VARIANT_DEFINITIONS, type GameMap, type Tile } from '@woodland/contracts';
import { GameSimulation, type WaveDefinition } from '../src/index.ts';

const map: GameMap = {
  schemaVersion: 1,
  id: 'reward-checkpoint',
  name: 'Reward checkpoint',
  width: 9,
  height: 13,
  terrainRows: ['#########', ...Array<string>(11).fill('#.......#'), '#########'],
  supportedPlayerCounts: [1, 2],
  buildZones: [
    {
      seatId: 0,
      tiles: Array.from(
        { length: 77 },
        (_, i) => [(i % 7) + 1, Math.floor(i / 7) + 1] as Tile,
      ).filter(([x, y]) => !(x === 4 && (y === 1 || y === 11)) && !(x === 7 && y === 10)),
    },
    { seatId: 1, tiles: [[7, 10]] },
  ],
  spawns: [{ id: 'spawn', tile: [4, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [4, 11] }],
};
const normal: WaveDefinition = { count: 1, health: 1, speed: 20, spawnInterval: 0.05, reward: 0 };
const boss: WaveDefinition = { ...normal, boss: { health: 1, speed: 20, bounty: 1 } };
function game(seed = 0, waves = [boss, normal, normal], capacity = 1) {
  return new GameSimulation(map, capacity, {
    seed,
    waves,
    startingLives: 10000,
    startingGold: 10000,
    towerDamage: 0,
  });
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
) {
  for (let i = 0; i < 2000; i++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (predicate(s)) return s;
    g.step();
  }
  assert.fail('reward checkpoint timed out');
}
function first(g: GameSimulation) {
  assert.equal(g.startMatch().ok, true);
  assert.equal(g.startWave().ok, true);
  return until(g, (s) => s.intermissionTicks === 200);
}
function offer(g: GameSimulation, seatId = 0) {
  return g.getState().progression[seatId].offer!;
}

test('boss drafts always include an eligible evolution across seeds; ineligible and empty scopes yield items', () => {
  for (let seed = 0; seed < 32; seed++) {
    const g = game(seed);
    g.placeTower(0, 2, 2, 'dew-bell');
    first(g);
    assert.equal(offer(g).choices.length, 3);
    assert.ok(offer(g).choices.some((c) => c.kind === 'variant'));
    assert.ok(offer(g).choices.some((c) => c.kind === 'item'));
    for (const c of offer(g).choices)
      if (c.kind === 'variant') assert.equal(VARIANT_DEFINITIONS[c.variantId].scope, 'dew-bell');
  }
  for (const type of [null, 'wall', 'watchtower'] as const) {
    const g = game();
    if (type) g.placeTower(0, 2, 2, type);
    first(g);
    assert.equal(offer(g).choices.length, 3);
    assert.ok(offer(g).choices.every((c) => c.kind === 'item'));
  }
});

test('building unlocks an evolution in a full pending boss draft without changing offer identity or deadline', () => {
  const g = game();
  g.placeTower(0, 2, 2, 'watchtower');
  first(g);
  const old = offer(g);
  const clock = g.getState().intermissionTicks;
  assert.ok(old.choices.every((c) => c.kind === 'item'));
  g.placeTower(0, 3, 2, 'dew-bell');
  const updated = offer(g);
  assert.equal(updated.id, old.id);
  assert.equal(updated.expiresAfterWave, old.expiresAfterWave);
  assert.equal(g.getState().intermissionTicks, clock);
  assert.equal(updated.choices.filter((c) => c.kind === 'variant').length, 1);
  assert.equal(updated.choices.filter((c) => old.choices.some((o) => o.id === c.id)).length, 2);
});

test('selling a variant scope replaces it with another eligible evolution, while selected paths stay locked', () => {
  const g = game(4, [boss, boss, normal]);
  g.placeTower(0, 2, 2, 'dew-bell');
  g.placeTower(0, 3, 2, 'wind-chime');
  first(g);
  const choice = offer(g).choices.find((c) => c.kind === 'variant')!;
  assert.equal(choice.kind, 'variant');
  if (choice.kind !== 'variant') return;
  const removedScope = VARIANT_DEFINITIONS[choice.variantId].scope;
  const tower = g.getState().towers.find((t) => t.type === removedScope)!;
  g.sellTower(0, tower.id);
  const replacement = offer(g).choices.find((c) => c.kind === 'variant')!;
  assert.ok(replacement);
  assert.equal(replacement.kind, 'variant');
  if (replacement.kind !== 'variant') return;
  assert.notEqual(VARIANT_DEFINITIONS[replacement.variantId].scope, removedScope);
  assert.equal(g.chooseReward(0, offer(g).id, replacement.id).ok, true);
  until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
  assert.ok(offer(g).choices.every((c) => c.kind === 'item'));
});

test('three rerolls are shared between normal and boss drafts, keep deadlines, and reject stale choices without spending', () => {
  const g = game(8, [normal, boss, normal]);
  g.placeTower(0, 2, 2, 'dew-bell');
  first(g);
  assert.equal(g.getState().progression[0].rerollsRemaining, 3);
  const old = offer(g);
  assert.equal(g.rerollReward(0, 'forged').code, 'STALE_OFFER');
  assert.equal(g.getState().progression[0].rerollsRemaining, 3);
  const before = g.getState();
  assert.equal(g.rerollReward(0, old.id).ok, true);
  const fresh = offer(g);
  assert.notEqual(fresh.id, old.id);
  assert.equal(fresh.kind, old.kind);
  assert.equal(fresh.wave, old.wave);
  assert.equal(fresh.expiresAfterWave, old.expiresAfterWave);
  assert.equal(g.getState().intermissionTicks, before.intermissionTicks);
  assert.equal(g.getState().tick, before.tick);
  assert.equal(g.rerollReward(0, old.id).code, 'STALE_OFFER');
  assert.equal(g.chooseReward(0, old.id, old.choices[0].id).code, 'STALE_OFFER');
  assert.equal(g.getState().progression[0].rerollsRemaining, 2);
  assert.equal(g.chooseReward(0, fresh.id, fresh.choices[0].id).ok, true);
  until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
  assert.equal(offer(g).kind, 'boss');
  assert.equal(g.rerollReward(0, offer(g).id).ok, true);
  until(g, (s) => s.phase === 'wave');
  assert.equal(g.rerollReward(0, offer(g).id).ok, true);
  assert.ok(offer(g).choices.some((c) => c.kind === 'variant'));
  assert.equal(g.getState().progression[0].rerollsRemaining, 0);
  const spent = offer(g);
  assert.equal(g.rerollReward(0, spent.id).code, 'NO_REROLLS');
  assert.deepEqual(offer(g), spent);
  until(g, (s) => s.phase === 'victory');
  assert.equal(g.rerollReward(0, spent.id).code, 'INVALID_PHASE');
  assert.equal(g.reset().ok, true);
  assert.equal(g.getState().progression[0].rerollsRemaining, 3);
});

test('rerolls are deterministic and seat-independent; newly built types do not redraw ordinary cards', () => {
  const a = game(31, [normal, normal], 2),
    b = game(31, [normal, normal], 2);
  for (const g of [a, b]) {
    assert.equal(g.rerollReward(0, 'x').code, 'INVALID_PHASE');
    first(g);
    const prior = offer(g);
    g.placeTower(0, 2, 2, 'dew-bell');
    assert.deepEqual(offer(g), prior);
    assert.equal(g.rerollReward(0, prior.id).ok, true);
    assert.equal(g.getState().progression[1].rerollsRemaining, 3);
    assert.equal(g.rerollReward(2, prior.id).code, 'INVALID_SEAT');
    assert.equal(g.rerollReward(1, offer(g).id).code, 'STALE_OFFER');
  }
  assert.deepEqual(offer(a), offer(b));
});

test('competitive eliminated seats cannot consume rerolls', () => {
  const row = '#..#..#..#';
  const competitive: GameMap = {
    schemaVersion: 1,
    id: 'reroll-lanes',
    name: 'Reroll lanes',
    mode: 'competitive',
    width: 10,
    height: 8,
    terrainRows: ['##########', ...Array<string>(6).fill(row), '##########'],
    supportedPlayerCounts: [1, 2, 3],
    buildZones: [0, 1, 2].map((seatId) => ({
      seatId,
      tiles: Array.from(
        { length: 12 },
        (_, i) => [seatId * 3 + 1 + (i % 2), Math.floor(i / 2) + 1] as Tile,
      ).filter(([x, y]) => !(x === seatId * 3 + 1 && (y === 1 || y === 6))),
    })),
    spawns: [0, 1, 2].map((i) => ({ id: `s${i}`, tile: [i * 3 + 1, 1] as Tile, goalId: `g${i}` })),
    goals: [0, 1, 2].map((i) => ({ id: `g${i}`, tile: [i * 3 + 1, 6] as Tile })),
    lanes: [0, 1, 2].map((seatId) => ({ seatId, spawnId: `s${seatId}`, goalId: `g${seatId}` })),
  };
  const g = new GameSimulation(competitive, 3, {
    waves: [normal, normal],
    startingLives: 1,
    startingGold: 10000,
  });
  for (const seat of [1, 2]) g.placeTower(seat, seat * 3 + 2, 2, 'watchtower');
  g.startMatch();
  g.startWave();
  until(g, (s) => s.seatLives[0].status === 'eliminated');
  assert.equal(g.rerollReward(0, 'forged').code, 'SEAT_ELIMINATED');
  assert.equal(g.getState().progression[0].rerollsRemaining, 3);
});
