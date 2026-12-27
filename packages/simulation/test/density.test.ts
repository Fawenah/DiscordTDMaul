import assert from 'node:assert/strict';
import test from 'node:test';
import { GameSimulation, getMap } from '../src/index.ts';
import { MAX_WAVE_CREATURES } from '../src/waves.ts';

test('configured density waves admit 600 actual creatures and reject invalid bounds', () => {
  const wave = {
    count: MAX_WAVE_CREATURES,
    health: 100_000,
    speed: 0.1,
    spawnInterval: 0.05,
    reward: 0,
    mix: [{ species: 'leafling' as const, count: MAX_WAVE_CREATURES }],
  };
  // Counts are per selected player; this fixed-density check keeps one player's
  // population while still exercising all six entrances on the Fork map.
  const game = new GameSimulation(getMap('fork-in-the-road'), 1, { waves: [wave] });
  assert.equal(game.startMatch().ok, true);
  assert.equal(game.startWave().ok, true);
  for (let i = 0; i < MAX_WAVE_CREATURES + 2; i++) game.step();
  const state = game.getState();
  assert.equal(state.enemies.length, MAX_WAVE_CREATURES);
  assert.equal(state.remainingToSpawn, 0);
  assert.equal(state.simulationError, null);
  assert.equal(state.leaks, 0);
  for (const count of [0, -1, 1.5, MAX_WAVE_CREATURES + 1, Infinity, NaN])
    assert.throws(
      () => new GameSimulation(undefined, 1, { waves: [{ ...wave, count, mix: undefined }] }),
      /Invalid wave/,
    );
});
