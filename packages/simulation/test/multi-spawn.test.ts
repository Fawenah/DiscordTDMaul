import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameMap } from '@woodland/contracts';
import { GameSimulation, getMap } from '../src/index.ts';

const splitGoals: GameMap = {
  schemaVersion: 1,
  id: 'split-goals',
  name: 'Split goals',
  width: 7,
  height: 7,
  terrainRows: ['#######', '#.....#', '###.###', '#.....#', '###.###', '#.....#', '#######'],
  supportedPlayerCounts: [1],
  buildZones: [
    {
      seatId: 0,
      tiles: [
        [2, 3],
        [3, 3],
        [4, 3],
      ],
    },
  ],
  spawns: [
    { id: 'left', tile: [1, 3], goalId: 'north' },
    { id: 'right', tile: [5, 3], goalId: 'south' },
  ],
  goals: [
    { id: 'north', tile: [3, 1] },
    { id: 'south', tile: [3, 5] },
  ],
};

test('six-seat Fork distributes the player-scaled wave across entrances and retains seat economy', () => {
  const map = getMap('fork-in-the-road');
  const game = new GameSimulation(map, 6, {
    waves: [{ count: 1, health: 100, speed: 1, spawnInterval: 0.05, reward: 20 }],
  });
  assert.equal(game.placeTower(5, ...map.buildZones[5].tiles[0], 'wall').ok, true);
  assert.equal(game.placeTower(0, ...map.buildZones[5].tiles[1], 'wall').ok, false);
  assert.equal(game.goldFor(5), 75);
  game.startMatch();
  game.startWave();
  for (let i = 0; i < 6; i++) game.step();
  const state = game.getState();
  assert.equal(state.remainingToSpawn, 0);
  assert.equal(state.enemies.length, 6);
  assert.deepEqual(
    state.enemies.map((enemy) => [enemy.fromX, enemy.fromY]),
    map.spawns.map((spawn) => spawn.tile),
  );
  assert.ok(state.enemies.every((enemy) => enemy.goalId === 'village'));
  for (let i = 0; i < 2200 && game.phase === 'wave'; i++) game.step();
  assert.equal(game.phase, 'victory');
  assert.equal(game.getState().simulationError, null);
  assert.equal(game.getState().leaks, 6);
  assert.deepEqual(game.getState().gold, [100, 100, 100, 100, 100, 95]);
  game.reset();
  assert.equal(game.activeSeatCount, 6);
  game.startMatch();
  game.startWave();
  game.step();
  assert.deepEqual(
    [game.getState().enemies[0].fromX, game.getState().enemies[0].fromY],
    map.spawns[0].tile,
  );
});

test('each entrance routes to its assigned goal and blockade destruction invalidates every goal field', () => {
  for (const blocked of [false, true]) {
    const game = new GameSimulation(splitGoals, 1, {
      waves: [{ count: 2, health: 100, speed: 5, spawnInterval: 0.05, reward: 20 }],
    });
    if (blocked) assert.equal(game.placeTower(0, 3, 3, 'wall').ok, true);
    game.startMatch();
    game.startWave();
    for (let i = 0; i < 100 && game.phase === 'wave'; i++) game.step();
    const state = game.getState();
    assert.equal(state.phase, 'victory');
    assert.equal(state.lives, 10);
    assert.equal(state.simulationError, null);
    assert.deepEqual(
      state.combatEvents
        .filter((event) => event.kind === 'leak')
        .map((event) => [event.x, event.y])
        .sort(),
      [
        [3, 1],
        [3, 5],
      ],
    );
    if (blocked) {
      assert.equal(state.towers.length, 0);
      assert.ok(state.combatEvents.some((event) => event.kind === 'destroy'));
    }
  }
});

test('bosses share the entrance rotation without multiplying wave populations', () => {
  const game = new GameSimulation(getMap('fork-in-the-road'), 1, {
    waves: [
      {
        count: 6,
        health: 10,
        speed: 1,
        spawnInterval: 0.05,
        reward: 20,
        boss: { health: 100, speed: 1, bounty: 20 },
      },
    ],
  });
  game.startMatch();
  game.startWave();
  for (let i = 0; i < 7; i++) game.step();
  const state = game.getState();
  assert.equal(state.enemies.length, 7);
  assert.equal(state.enemies.filter((enemy) => enemy.kind === 'boss').length, 1);
  assert.equal(state.remainingToSpawn, 0);
});
