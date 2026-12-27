import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameMap } from '@woodland/contracts';
import { GameSimulation, DEFAULT_WAVES, starterMap, type SimulationOptions } from '../src/index.ts';

const corridor: GameMap = {
  schemaVersion: 1,
  id: 'corridor',
  name: 'Breach test',
  width: 7,
  height: 7,
  terrainRows: ['#######', '###.###', '###.###', '###.###', '###.###', '###.###', '#######'],
  supportedPlayerCounts: [1],
  buildZones: [
    {
      seatId: 0,
      tiles: [
        [3, 2],
        [3, 3],
        [3, 4],
      ],
    },
  ],
  spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [3, 5] }],
};
const create = (options: SimulationOptions = {}) =>
  new GameSimulation(corridor, 1, {
    startingLives: 5,
    startingGold: 10000,
    waves: [{ count: 1, health: 100, speed: 4, spawnInterval: 0.05, reward: 13 }],
    towerDamage: 0,
    towerRange: 1,
    towerInterval: 0.05,
    towerHealth: 100,
    enemyDamage: 100,
    enemyAttackInterval: 0.05,
    ...options,
  });
function begin(g: GameSimulation) {
  assert.equal(g.startMatch().ok, true);
  assert.equal(g.startWave().ok, true);
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  limit = 5000,
) {
  for (let i = 0; i < limit; i++) {
    const state = g.getState();
    assert.equal(state.simulationError, null);
    if (predicate(state)) return state;
    g.step();
  }
  assert.fail('Simulation condition timed out.');
}
function advance(g: GameSimulation, count = 100) {
  for (let i = 0; i < count; i++) g.step();
  assert.equal(g.getState().simulationError, null);
}

test('one escape costs exactly one life and wave reward pays once', () => {
  const g = create();
  begin(g);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(done.lives, 4);
  assert.equal(done.leaks, 1);
  assert.equal(done.kills, 0);
  assert.equal(done.enemies.length, 0);
  assert.equal(done.gold[0], 10013);
  advance(g);
  assert.deepEqual(g.getState(), done);
  assert.equal(g.startWave().ok, false);
});
test('server tower kills preserve lives and wave completion pays once', () => {
  const g = create({ towerDamage: 100, towerRange: 10 });
  assert.equal(g.placeTower(0, 3, 3).ok, true);
  begin(g);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(done.kills, 1);
  assert.equal(done.leaks, 0);
  assert.equal(done.lives, 5);
  assert.equal(done.gold[0], 9995);
  advance(g);
  assert.deepEqual(g.getState(), done);
});
test('final-life leak causes defeat before final-wave reward or victory', () => {
  const g = create({ startingLives: 1 });
  begin(g);
  const done = until(g, (s) => s.phase === 'defeat');
  assert.equal(done.lives, 0);
  assert.equal(done.leaks, 1);
  assert.equal(done.gold[0], 10000);
  assert.equal(done.enemies.length, 0);
  advance(g);
  assert.deepEqual(g.getState(), done);
});
test('full blockade causes adjacent attacks, tower destruction, and resumed walking', () => {
  const g = create({ enemyDamage: 25, enemyAttackInterval: 0.1 });
  assert.equal(g.placeTower(0, 3, 3).ok, true);
  begin(g);
  const attacking = until(g, (s) => s.enemies.some((e) => e.state === 'attacking'));
  assert.equal(attacking.enemies[0].fromY, 2);
  assert.ok(attacking.towers[0].health < 100);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(done.towers.length, 0);
  assert.equal(done.leaks, 1);
  assert.equal(done.combatEvents.filter((e) => e.kind === 'destroy').length, 1);
});
test('selling an attacked tower opens the route without stale attack targets', () => {
  const g = create({ towerHealth: 100000, enemyDamage: 1 });
  g.placeTower(0, 3, 3);
  const id = g.getState().towers[0].id;
  begin(g);
  until(g, (s) => s.enemies.some((e) => e.targetTowerId === id));
  assert.equal(g.sellTower(0, id).ok, true);
  advance(g, 1);
  assert.equal(g.getState().enemies[0].state, 'walking');
  assert.equal(g.getState().enemies[0].targetTowerId, null);
  assert.equal(until(g, (s) => s.phase === 'victory').leaks, 1);
});
test('building protects both endpoints of enemy movement without charging', () => {
  const g = create({
    waves: [{ count: 1, health: 100, speed: 0.5, spawnInterval: 0.05, reward: 13 }],
  });
  begin(g);
  until(g, (s) => s.enemies.some((e) => e.fromY === 2 && e.toY === 3));
  const before = g.getState();
  assert.equal(g.placeTower(0, 3, 2).code, 'ENEMY_OCCUPIED');
  assert.equal(g.placeTower(0, 3, 3).code, 'ENEMY_OCCUPIED');
  assert.deepEqual(g.getState().gold, before.gold);
  until(g, (s) => s.enemies.some((e) => e.fromY === 3 && e.toY === 4));
  assert.equal(g.placeTower(0, 3, 2).ok, true);
});
test('multiple enemies destroy a shared obstruction only once', () => {
  const g = create({
    waves: [{ count: 3, health: 100, speed: 4, spawnInterval: 0.05, reward: 13 }],
    enemyDamage: 25,
    enemyAttackInterval: 0.1,
  });
  g.placeTower(0, 3, 3);
  begin(g);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(done.leaks, 3);
  assert.equal(done.towers.length, 0);
  assert.equal(done.combatEvents.filter((e) => e.kind === 'destroy').length, 1);
});
test('capacity freezes after start, snapshots detach, reset clears rules but retains capacity', () => {
  const g = create();
  assert.equal(g.startWave().ok, false);
  begin(g);
  assert.equal(g.setCapacity(1).code, 'MATCH_STARTED');
  until(g, (s) => s.enemies.length > 0);
  const detached = g.getState();
  detached.gold[0] = -1;
  detached.enemies[0].health = -1;
  assert.equal(g.getState().gold[0], 10000);
  assert.equal(g.getState().enemies[0].health, 100);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(g.placeTower(0, 3, 3).ok, false);
  assert.equal(g.reset().ok, true);
  const reset = g.getState();
  assert.equal(reset.matchId, done.matchId + 1);
  assert.equal(reset.phase, 'lobby');
  assert.equal(reset.tick, 0);
  assert.equal(reset.wave, 0);
  assert.equal(reset.gold[0], 10000);
  assert.equal(reset.kills, 0);
  assert.equal(reset.leaks, 0);
  assert.deepEqual(reset.combatEvents, []);
});
test('the real starter map is winnable solo with four affordable opening towers', () => {
  const g = new GameSimulation(starterMap, 1, { waves: DEFAULT_WAVES.slice(0, 3) });
  for (const [x, y] of [
    [2, 12],
    [2, 14],
    [2, 16],
    [4, 17],
  ])
    assert.equal(g.placeTower(0, x, y).ok, true);
  assert.equal(g.getState().gold[0], 0);
  assert.equal(g.startMatch().ok, true);
  for (let wave = 1; wave <= 3; wave++) {
    if (wave === 1) assert.equal(g.startWave().ok, true);
    else until(g, (s) => s.phase === 'wave');
    const done = until(g, (s) => s.phase !== 'wave');
    assert.notEqual(done.phase, 'defeat');
    assert.equal(done.wave, wave);
  }
  const done = g.getState();
  assert.equal(done.phase, 'victory');
  assert.ok(done.lives > 0);
  assert.equal(done.gold[0], 60 + done.kills * 2);
  assert.equal(done.kills + done.leaks, 27);
});

test('open paths are preferred over tower breaches, and opening another route stops attacks', () => {
  const map: GameMap = {
    ...corridor,
    id: 'branch',
    terrainRows: ['#######', '###.###', '###..##', '###..##', '###..##', '###.###', '#######'],
    buildZones: [
      {
        seatId: 0,
        tiles: [
          [3, 2],
          [4, 2],
          [3, 3],
          [4, 3],
          [3, 4],
          [4, 4],
        ],
      },
    ],
  };
  const options: SimulationOptions = {
    startingGold: 10000,
    towerHealth: 100000,
    towerDamage: 0,
    enemyDamage: 1,
    waves: [{ count: 1, health: 100, speed: 2, spawnInterval: 0.1, reward: 13 }],
  };
  const open = new GameSimulation(map, 1, options);
  open.placeTower(0, 3, 3);
  begin(open);
  const escaped = until(open, (s) => s.phase === 'victory');
  assert.equal(escaped.towers[0].health, 100000);
  assert.equal(escaped.leaks, 1);
  assert.equal(
    escaped.combatEvents.some((e) => e.kind === 'breach'),
    false,
  );
  const blocked = new GameSimulation(map, 1, options);
  blocked.placeTower(0, 3, 3);
  blocked.placeTower(0, 4, 3);
  begin(blocked);
  const attacking = until(blocked, (s) => s.enemies.some((e) => e.state === 'attacking'));
  const target = attacking.enemies[0].targetTowerId!;
  const other = attacking.towers.find((t) => t.id !== target)!;
  const targetHealth = attacking.towers.find((t) => t.id === target)!.health;
  blocked.sellTower(0, other.id);
  advance(blocked, 1);
  assert.equal(blocked.getState().enemies[0].state, 'walking');
  const done = until(blocked, (s) => s.phase === 'victory');
  assert.equal(done.towers[0].health, targetHealth);
  assert.equal(done.leaks, 1);
});

test('two active seats can complete all waves, and an undefended team loses', () => {
  const defended = new GameSimulation(starterMap, 2, { waves: DEFAULT_WAVES.slice(0, 3) });
  for (const [x, y] of [
    [2, 12],
    [2, 14],
    [2, 16],
    [4, 17],
  ])
    assert.equal(defended.placeTower(0, x, y).ok, true);
  for (const [x, y] of [
    [8, 6],
    [9, 7],
    [7, 7],
    [8, 4],
  ])
    assert.equal(defended.placeTower(1, x, y).ok, true);
  defended.startMatch();
  for (let wave = 0; wave < 3; wave++) {
    if (wave === 0) assert.equal(defended.startWave().ok, true);
    else until(defended, (s) => s.phase === 'wave');
    assert.notEqual(until(defended, (s) => s.phase !== 'wave').phase, 'defeat');
  }
  assert.equal(defended.getState().phase, 'victory');
  const won = defended.getState();
  assert.ok(won.gold.every((gold) => gold >= 60));
  assert.equal(won.gold[0] + won.gold[1], 120 + won.kills * 2);
  const bare = new GameSimulation(starterMap, 2, { waves: DEFAULT_WAVES.slice(0, 3) });
  bare.startMatch();
  bare.startWave();
  assert.equal(until(bare, (s) => s.phase !== 'wave').phase, 'betweenWaves');
  assert.equal(bare.startWave().ok, false);
  const defeat = until(bare, (s) => s.phase === 'defeat');
  assert.equal(defeat.lives, 0);
  assert.equal(defeat.leaks, 12);
});
