import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_KILL_BOUNTY, STARTING_GOLD, type TowerType } from '@woodland/contracts';
import { DEFAULT_WAVES, GameSimulation, getMap } from '../src/index.ts';

test('a basic 80-gold opening still clears wave one in team and competitive modes', () => {
  for (const [mapId, cells] of [
    [
      'starter-glade',
      [
        [2, 12],
        [2, 14],
        [2, 16],
        [4, 17],
      ],
    ],
    [
      'five-lanes',
      [
        [2, 3],
        [2, 6],
        [2, 10],
        [4, 14],
      ],
    ],
  ] as const) {
    const game = new GameSimulation(getMap(mapId), 1, { waves: [DEFAULT_WAVES[0]] });
    for (const [x, y] of cells) assert.equal(game.placeTower(0, x, y).ok, true);
    assert.equal(game.goldFor(0), 0);
    game.startMatch();
    game.startWave();
    for (let tick = 0; tick < 2000 && game.phase === 'wave'; tick++) game.step();
    const state = game.getState();
    assert.equal(state.simulationError, null);
    assert.notEqual(state.phase, 'wave');
    assert.equal(state.kills, 6);
    assert.equal(state.leaks, 0);
    assert.equal(game.goldFor(0), 32);
  }
});

test('default competitive survival increases ordinary health across the wave 15 to 16 boundary', () => {
  const game = new GameSimulation(getMap('five-lanes'), 1, {
    startingLives: 10000,
    // Keep real health/mixtures but shorten movement time for this checkpoint.
    waves: DEFAULT_WAVES.map((wave) => ({
      ...wave,
      speed: 20,
      spawnInterval: 0.05,
      boss: wave.boss ? { ...wave.boss, speed: 20 } : undefined,
    })),
  });
  game.startMatch();
  game.startWave();
  for (let tick = 0; tick < 6000 && game.getState().wave < 16; tick++) game.step();
  let state = game.getState();
  assert.equal(state.wave, 16);
  assert.equal(state.totalWaves, 0);
  for (let tick = 0; tick < 5 && !state.enemies.length; tick++) {
    game.step();
    state = game.getState();
  }
  const enemy = state.enemies.find((enemy) => enemy.kind === 'walker')!;
  assert.ok(enemy.maxHealth >= DEFAULT_WAVES[14].health * 1.4);
  assert.equal(state.simulationError, null);
});

test('wave four can be cleared without leaks using opening income and no card bonuses', () => {
  const budget =
    STARTING_GOLD +
    DEFAULT_WAVES.slice(0, 3).reduce(
      (gold, wave) => gold + wave.count * DEFAULT_KILL_BOUNTY + wave.reward,
      0,
    );
  const layouts: Record<string, [TowerType, number, number][]> = {
    'five-lanes': [
      ['watchtower', 3, 3],
      ['watchtower', 5, 5],
      ['watchtower', 3, 7],
      ['watchtower', 5, 9],
      ['watchtower', 3, 11],
      ['watchtower', 5, 14],
      ['stone-lobber', 4, 8],
      ['dew-bell', 4, 11],
      ['wall', 4, 3],
      ['wall', 4, 13],
    ],
    'starter-glade': [
      ['watchtower', 2, 12],
      ['watchtower', 2, 14],
      ['watchtower', 2, 16],
      ['watchtower', 4, 17],
      ['watchtower', 3, 13],
      ['watchtower', 3, 15],
      ['stone-lobber', 4, 14],
      ['dew-bell', 3, 16],
      ['wall', 5, 13],
      ['wall', 5, 15],
    ],
  };
  for (const [mapId, layout] of Object.entries(layouts)) {
    const game = new GameSimulation(getMap(mapId), 1, {
      seed: 42,
      startingGold: budget,
      waves: [DEFAULT_WAVES[3]],
    });
    for (const [type, x, y] of layout) assert.equal(game.placeTower(0, x, y, type).ok, true);
    assert.ok(game.goldFor(0) >= 0);
    game.startMatch();
    game.startWave();
    for (let tick = 0; tick < 2000 && game.phase === 'wave'; tick++) game.step();
    const state = game.getState();
    assert.equal(state.simulationError, null);
    assert.notEqual(state.phase, 'wave');
    assert.equal(state.kills, DEFAULT_WAVES[3].count);
    assert.equal(state.leaks, 0, mapId);
  }
});
