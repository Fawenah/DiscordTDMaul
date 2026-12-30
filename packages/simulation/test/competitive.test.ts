import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_DEFINITIONS, TOWER_DEFINITIONS, type GameMap, type Tile } from '@woodland/contracts';
import { GameSimulation, type SimulationOptions, type WaveDefinition } from '../src/index.ts';

// Deliberately close, disconnected lanes exercise rule isolation even within range eight.
function lanes(n = 2): GameMap {
  const width = n * 3 + 1;
  const row = '#' + '..#'.repeat(n);
  return {
    schemaVersion: 1,
    id: 'competitive-checkpoint',
    name: 'Close competitive lanes',
    mode: 'competitive',
    width,
    height: 8,
    terrainRows: ['#'.repeat(width), ...Array<string>(6).fill(row), '#'.repeat(width)],
    supportedPlayerCounts: Array.from({ length: n }, (_, i) => i + 1),
    buildZones: Array.from({ length: n }, (_, seatId) => ({
      seatId,
      tiles: Array.from(
        { length: 12 },
        (_, i) => [seatId * 3 + 1 + (i % 2), Math.floor(i / 2) + 1] as Tile,
      ).filter(([x, y]) => !(x === seatId * 3 + 1 && (y === 1 || y === 6))),
    })),
    spawns: Array.from({ length: n }, (_, i) => ({
      id: `spawn-${i}`,
      tile: [i * 3 + 1, 1],
      goalId: `goal-${i}`,
    })),
    goals: Array.from({ length: n }, (_, i) => ({ id: `goal-${i}`, tile: [i * 3 + 1, 6] })),
    lanes: Array.from({ length: n }, (_, seatId) => ({
      seatId,
      spawnId: `spawn-${seatId}`,
      goalId: `goal-${seatId}`,
    })),
  };
}
const wave: WaveDefinition = { count: 1, health: 1, speed: 10, spawnInterval: 0.05, reward: 20 };
function game(n = 2, options: SimulationOptions = {}) {
  return new GameSimulation(lanes(n), n, {
    startingLives: 2,
    startingGold: 10000,
    waves: [wave],
    ...options,
  });
}
function start(g: GameSimulation, roster?: number[]) {
  assert.equal(g.startMatch(roster).ok, true);
  assert.equal(g.startWave().ok, true);
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  max = 8000,
) {
  for (let i = 0; i < max; i++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (predicate(s)) return s;
    g.step();
  }
  assert.fail('checkpoint timed out');
}

test('competitive roster is frozen; inactive lanes neither spawn nor mutate; solo continues until elimination', () => {
  const g = game(3, { startingLives: 1 });
  assert.equal(g.startMatch([]).ok, false);
  start(g, [1]);
  assert.deepEqual(
    g.getState().seatLives.map((s) => s.status),
    ['inactive', 'alive', 'inactive'],
  );
  assert.equal(g.placeTower(0, 2, 2).code, 'SEAT_ELIMINATED');
  g.step();
  assert.deepEqual(
    g.getState().enemies.map((e) => e.goalId),
    ['goal-1'],
  );
  assert.equal(g.phase, 'wave');
  const s = until(g, (s) => s.phase === 'defeat');
  assert.deepEqual(s.winnerSeatIds, []);
  assert.equal(s.seatLives[1].lives, 0);
  assert.equal(g.reset().ok, true);
  assert.ok(g.getState().seatLives.every((s) => s.status === 'waiting'));
});

test('each live lane receives base mixed count and one unscaled boss', () => {
  const g = game(3, {
    waves: [
      {
        ...wave,
        count: 3,
        health: 100,
        speed: 0.1,
        mix: [
          { species: 'leafling', count: 1 },
          { species: 'runner', count: 2 },
        ],
        boss: { health: 150, speed: 0.1, bounty: 20 },
      },
    ],
  });
  start(g, [0, 2]);
  const s = until(g, (s) => s.remainingToSpawn === 0);
  assert.equal(s.enemies.length, 8);
  for (const id of [0, 2]) {
    const enemies = s.enemies.filter((e) => e.goalId === `goal-${id}`);
    assert.equal(enemies.filter((e) => e.kind === 'walker').length, 3);
    assert.equal(enemies.filter((e) => e.species === 'runner').length, 2);
    assert.equal(enemies.find((e) => e.kind === 'boss')!.maxHealth, 150);
  }
});

test('last survivor wins; simultaneous eliminations draw independent of seat order', () => {
  const g = game(2, { startingLives: 1 });
  assert.equal(g.placeTower(1, 5, 2).ok, true);
  start(g);
  const win = until(g, (s) => s.phase === 'victory');
  assert.deepEqual(win.winnerSeatIds, [1]);
  assert.equal(win.seatLives[0].status, 'eliminated');
  assert.equal(win.seatLives[1].lives, 1);
  const tie = game(2, { startingLives: 1 });
  start(tie);
  const lost = until(tie, (s) => s.phase === 'defeat');
  assert.deepEqual(lost.winnerSeatIds, []);
  assert.equal(lost.seatLives[0].eliminatedTick, lost.seatLives[1].eliminatedTick);
});

test('elimination purges lane enemies and offers, stops income/combat and denies all mutations while others continue', () => {
  const g = game(3, { startingLives: 1 });
  for (const seat of [1, 2]) assert.equal(g.placeTower(seat, seat * 3 + 2, 2).ok, true);
  // Retain a wall in the losing lane to verify assets stay visible and immutable.
  assert.equal(g.placeTower(0, 2, 5, 'wall').ok, true);
  const wall = g.getState().towers.find((t) => t.seatId === 0)!;
  start(g);
  const s = until(g, (s) => s.phase === 'betweenWaves');
  assert.equal(s.seatLives[0].status, 'eliminated');
  assert.equal(s.phase, 'betweenWaves');
  assert.equal(s.gold[0], 10000 - TOWER_DEFINITIONS.wall.cost);
  assert.equal(s.gold[1], 10000 - TOWER_DEFINITIONS.watchtower.cost + 2 + 20);
  assert.equal(s.progression[0].offer, null);
  assert.ok(s.progression[1].offer);
  assert.ok(s.towers.some((t) => t.id === wall.id));
  assert.equal(g.sellTower(0, wall.id).code, 'SEAT_ELIMINATED');
  assert.equal(g.upgradeTower(0, wall.id).code, 'SEAT_ELIMINATED');
  assert.equal(g.equipItem(0, 'fake', wall.id).code, 'SEAT_ELIMINATED');
  assert.equal(g.chooseReward(0, 'fake', 'fake').code, 'SEAT_ELIMINATED');
  until(g, (s) => s.wave === 2);
  g.step();
  assert.ok(g.getState().enemies.every((e) => e.goalId !== 'goal-0'));
});

test('life cards benefit only their seat', () => {
  for (let seed = 0; seed < 100; seed++) {
    const g = game(2, { seed });
    for (const seat of [0, 1]) g.placeTower(seat, seat * 3 + 2, 2);
    start(g);
    const s = until(g, (s) => s.phase === 'betweenWaves');
    const offer = s.progression[0].offer!;
    const choice = offer.choices.find(
      (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].bonuses.lives,
    );
    if (!choice || choice.kind !== 'card') continue;
    const extra = CARD_DEFINITIONS[choice.cardId].bonuses.lives!;
    assert.equal(g.chooseReward(0, offer.id, choice.id).ok, true);
    assert.equal(g.getState().seatLives[0].lives, 2 + extra);
    assert.equal(g.getState().seatLives[0].maxLives, 2 + extra);
    assert.equal(g.getState().seatLives[1].lives, 2);
    return;
  }
  assert.fail('life reward seed missing');
});

test('direct attacks, splash and continuous slow cannot reach another lane', () => {
  for (const type of ['watchtower', 'stone-lobber', 'dew-bell'] as const) {
    const g = game(2, { towerRange: 8, waves: [{ ...wave, health: 10000, speed: 0.1 }] });
    g.placeTower(0, 2, 2, type);
    start(g);
    for (let i = 0; i < 30; i++) g.step();
    const s = g.getState();
    const foreign = s.enemies.find((e) => e.goalId === 'goal-1')!;
    assert.equal(foreign.health, foreign.maxHealth);
    assert.equal(foreign.speedMultiplier, 1);
    assert.equal(foreign.slowSourceId, null);
    const own = s.enemies.find((e) => e.goalId === 'goal-0')!;
    if (type === 'dew-bell') assert.ok(own.speedMultiplier < 1);
    else assert.ok(own.health < own.maxHealth);
  }
});

test('competitive waves continue past fifteen using bounded stronger cycles and fifth-wave bosses', () => {
  const g = game(1, {
    startingLives: 1000,
    waves: Array.from({ length: 15 }, (_, i) => ({
      ...wave,
      health: 10,
      ...((i + 1) % 5 === 0 ? { boss: { health: 20, speed: 10, bounty: 10 } } : {}),
    })),
  });
  start(g);
  const s = until(g, (s) => s.wave === 16 && s.enemies.length > 0, 10000);
  assert.equal(s.totalWaves, 0);
  assert.equal(s.phase, 'wave');
  assert.equal(s.enemies[0].maxHealth, 14);
  const boss = until(
    g,
    (s) => s.wave === 20 && s.enemies.some((e) => e.kind === 'boss'),
    3000,
  ).enemies.find((e) => e.kind === 'boss')!;
  assert.equal(boss.maxHealth, 28);
});
