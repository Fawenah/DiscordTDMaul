import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_KILL_BOUNTY, type GameMap } from '@woodland/contracts';
import { GameSimulation, type SimulationOptions, type WaveDefinition } from '../src/index.ts';

const map: GameMap = {
  schemaVersion: 1,
  id: 'kill-gold',
  name: 'Kill attribution test',
  width: 7,
  height: 9,
  terrainRows: [
    '#######',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#######',
  ],
  supportedPlayerCounts: [1, 2],
  buildZones: [
    {
      seatId: 0,
      tiles: [
        [1, 5],
        [2, 5],
        [3, 5],
        [4, 5],
        [5, 5],
        [2, 3],
        [4, 3],
      ],
    },
    {
      seatId: 1,
      tiles: [
        [2, 2],
        [4, 2],
      ],
    },
  ],
  spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [3, 7] }],
};

const wave = (overrides: Partial<WaveDefinition> = {}): WaveDefinition => ({
  count: 2,
  health: 12,
  speed: 0.1,
  spawnInterval: 5,
  reward: 13,
  ...overrides,
});

function create(options: SimulationOptions = {}) {
  return new GameSimulation(map, 2, {
    startingGold: 1000,
    towerRange: 10,
    towerInterval: 0.05,
    waves: [wave()],
    ...options,
  });
}

function begin(g: GameSimulation) {
  assert.equal(g.startMatch().ok, true);
  assert.equal(g.startWave().ok, true);
}

function until(
  g: GameSimulation,
  predicate: (state: ReturnType<GameSimulation['getState']>) => boolean,
) {
  for (let step = 0; step < 5000; step++) {
    const state = g.getState();
    assert.equal(state.simulationError, null);
    if (predicate(state)) return state;
    g.step();
  }
  assert.fail('Simulation condition timed out.');
}

test('only the final-hit seat earns immediate bounty, followed by bonus gold for both seats', () => {
  const g = create();
  assert.equal(g.placeTower(0, 2, 3).ok, true);
  assert.equal(g.placeTower(1, 2, 2).ok, true);
  begin(g);
  g.step();
  const first = g.getState();
  assert.equal(first.phase, 'wave');
  assert.equal(first.kills, 1);
  assert.equal(first.remainingToSpawn, 1);
  assert.deepEqual(first.gold, [980, 980 + DEFAULT_KILL_BOUNTY]);
  const done = until(g, (state) => state.phase === 'victory');
  assert.equal(done.kills, 2);
  assert.deepEqual(done.gold, [993, 993 + 2 * DEFAULT_KILL_BOUNTY]);
  for (let i = 0; i < 10; i++) g.step();
  assert.deepEqual(g.getState(), done);
});

test('overlapping splash attacks pay each victim once and credit only the killing tower seat', () => {
  const g = create({ waves: [wave({ count: 5, health: 20, spawnInterval: 0.05 })] });
  assert.equal(g.placeTower(0, 2, 3, 'stone-lobber').ok, true);
  assert.equal(g.placeTower(1, 4, 2, 'stone-lobber').ok, true);
  begin(g);
  let sawMultipleKills = false;
  while (g.phase === 'wave') {
    const before = g.getState();
    g.step();
    const after = g.getState();
    const kills = after.kills - before.kills;
    sawMultipleKills ||= kills > 1;
    const bonus = after.phase === 'victory' ? 13 : 0;
    assert.deepEqual(after.gold, [
      before.gold[0] + bonus,
      before.gold[1] + kills * DEFAULT_KILL_BOUNTY + bonus,
    ]);
    assert.ok(after.tick < 5000);
  }
  assert.equal(sawMultipleKills, true);
  assert.equal(g.getState().kills, 5);
  assert.deepEqual(g.getState().gold, [978, 978 + 5 * DEFAULT_KILL_BOUNTY]);
});

test('a configured bounty, including zero, is separate from the completion bonus', () => {
  for (const bounty of [0, 7, 1000]) {
    const g = create({ waves: [wave({ count: 1, health: 8, bounty, reward: 17 })] });
    assert.equal(g.placeTower(0, 2, 3).ok, true);
    begin(g);
    const done = until(g, (state) => state.phase === 'victory');
    assert.equal(done.kills, 1);
    assert.deepEqual(done.gold, [980 + bounty + 17, 1000 + 17]);
  }
});

test('bounty validation rejects malformed or out-of-bounds wave configuration', () => {
  for (const bounty of [-1, 0.5, 1001, NaN, Infinity, null, '2']) {
    assert.throws(
      () => create({ waves: [wave({ bounty: bounty as number })] }),
      /Invalid wave definition/,
    );
  }
});

test('nonlethal damage, slows, and auras award no gold; escapes only earn the wave bonus', () => {
  const g = create({
    towerDamage: 1,
    towerInterval: 10,
    waves: [wave({ count: 1, health: 100, speed: 4 })],
  });
  assert.equal(g.placeTower(0, 2, 3, 'dew-bell').ok, true);
  assert.equal(g.placeTower(0, 4, 3, 'wind-chime').ok, true);
  assert.equal(g.placeTower(0, 3, 5).ok, true);
  assert.equal(g.placeTower(1, 2, 2).ok, true);
  const gold = g.getState().gold;
  begin(g);
  g.step();
  const hit = g.getState();
  assert.equal(hit.enemies[0].health, 98);
  assert.equal(hit.enemies[0].speedMultiplier, 0.75);
  assert.equal(
    hit.towers.find((tower) => tower.type === 'watchtower' && tower.seatId === 0)!.stats
      .attackRateBonus,
    0.1,
  );
  assert.deepEqual(hit.gold, gold);
  const done = until(g, (state) => state.phase === 'victory');
  assert.equal(done.kills, 0);
  assert.equal(done.leaks, 1);
  assert.deepEqual(
    done.gold,
    gold.map((amount) => amount + 13),
  );
});

test('kills retain their bounty when a later leak loses the wave, with no completion bonus', () => {
  const g = create({
    startingLives: 1,
    waves: [wave({ health: 8, speed: 4, spawnInterval: 2 })],
  });
  assert.equal(g.placeTower(0, 2, 3).ok, true);
  const towerId = g.getState().towers[0].id;
  begin(g);
  g.step();
  assert.deepEqual(g.getState().gold, [980 + DEFAULT_KILL_BOUNTY, 1000]);
  assert.equal(g.sellTower(0, towerId).ok, true);
  const done = until(g, (state) => state.phase === 'defeat');
  assert.equal(done.kills, 1);
  assert.equal(done.leaks, 1);
  assert.deepEqual(done.gold, [995 + DEFAULT_KILL_BOUNTY, 1000]);
});

test('enemy breach damage and tower destruction do not award kill bounty', () => {
  const corridor: GameMap = {
    ...map,
    id: 'bounty-breach',
    height: 7,
    terrainRows: ['#######', '###.###', '###.###', '###.###', '###.###', '###.###', '#######'],
    supportedPlayerCounts: [1],
    buildZones: [{ seatId: 0, tiles: [[3, 3]] }],
    goals: [{ id: 'goal', tile: [3, 5] }],
  };
  const g = new GameSimulation(corridor, 1, {
    startingGold: 1000,
    towerDamage: 0,
    enemyDamage: 100,
    waves: [wave({ count: 1, speed: 4 })],
  });
  assert.equal(g.placeTower(0, 3, 3).ok, true);
  begin(g);
  const destroyed = until(g, (state) => state.towers.length === 0);
  assert.equal(
    destroyed.combatEvents.some((event) => event.kind === 'destroy'),
    true,
  );
  assert.equal(destroyed.kills, 0);
  assert.deepEqual(destroyed.gold, [980]);
  const done = until(g, (state) => state.phase === 'victory');
  assert.equal(done.leaks, 1);
  assert.deepEqual(done.gold, [993]);
});
