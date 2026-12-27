import assert from 'node:assert/strict';
import test from 'node:test';
import { ENEMY_DEFINITIONS } from '@woodland/contracts';
import { DEFAULT_WAVES, GameSimulation, getMap, type WaveDefinition } from '../src/index.ts';

const map = getMap('fork-in-the-road');
const base: WaveDefinition = {
  count: 3,
  health: 100,
  speed: 0.1,
  spawnInterval: 0.05,
  reward: 20,
  mix: [
    { species: 'leafling', count: 2 },
    { species: 'runner', count: 1 },
  ],
};

test('one through six selected players scale every ordinary species, leaving health and rewards unchanged', () => {
  const original = structuredClone(base);
  for (let players = 1; players <= 6; players++) {
    const game = new GameSimulation(map, players, { waves: [base] });
    assert.deepEqual(game.getState().waveInfo?.creatures, [
      { species: 'leafling', count: 2 * players },
      { species: 'runner', count: players },
    ]);
    game.startMatch();
    game.startWave();
    assert.equal(game.getState().remainingToSpawn, 3 * players);
    for (let tick = 0; tick < 3 * players; tick++) game.step();
    const state = game.getState();
    assert.equal(state.remainingToSpawn, 0);
    assert.equal(state.enemies.length, 3 * players);
    assert.equal(state.enemies.filter((enemy) => enemy.species === 'runner').length, players);
    for (const enemy of state.enemies)
      assert.equal(enemy.maxHealth, 100 * ENEMY_DEFINITIONS[enemy.species].healthMultiplier);
    assert.ok(state.gold.every((gold) => gold === 80));
  }
  assert.deepEqual(base, original);
});

test('bosses stay singular and scale health linearly after their species multiplier', () => {
  for (const players of [1, 2, 6]) {
    const game = new GameSimulation(map, players, {
      waves: [{ ...base, boss: { species: 'meadow-warden', health: 300, speed: 0.1, bounty: 20 } }],
    });
    game.startMatch();
    game.startWave();
    for (let tick = 0; tick < 3 * players + 1; tick++) game.step();
    const state = game.getState();
    const bosses = state.enemies.filter((enemy) => enemy.kind === 'boss');
    assert.equal(state.remainingToSpawn, 0);
    assert.equal(state.enemies.length, 3 * players + 1);
    assert.equal(bosses.length, 1);
    assert.equal(
      bosses[0].maxHealth,
      300 * players * ENEMY_DEFINITIONS['meadow-warden'].healthMultiplier,
    );
  }
});

test('lobby capacity changes rebuild base counts without compounding and lock on start', () => {
  const game = new GameSimulation(map, 1);
  for (const players of [6, 2, 6, 1, 3]) {
    assert.equal(game.setCapacity(players).ok, true);
    assert.equal(game.getState().waveInfo?.creatures[0].count, DEFAULT_WAVES[0].count * players);
  }
  game.startMatch();
  assert.equal(game.setCapacity(1).code, 'MATCH_STARTED');
  game.startWave();
  assert.equal(game.getState().remainingToSpawn, DEFAULT_WAVES[0].count * 3);
});
