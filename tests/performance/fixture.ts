import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  PROTOCOL_VERSION,
  SnapshotPublisher,
  type Snapshot,
  type EnemySpecies,
} from '@woodland/contracts';
import { GameSimulation, getMap } from '@woodland/simulation';

const species: EnemySpecies[] = ['leafling', 'runner', 'armored', 'regenerator', 'steadfast'];
const selectedPlayers = 6;
export function summary(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const percentile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1] ?? 0;
  return { p50: percentile(0.5), p95: percentile(0.95), max: sorted.at(-1) ?? 0 };
}

/** Ordinary, deterministic simulation steps only; no private-state injection. */
export function createStressFixture(count: number, durationSeconds: number) {
  assert.ok([120, 300, 600].includes(count));
  // Gameplay wave counts are per selected player; retain the historical total
  // population and six-zone tower layout for comparable density measurements.
  const perPlayerCount = count / selectedPlayers;
  assert.ok(Number.isInteger(perPlayerCount / species.length));
  const map = getMap('fork-in-the-road');
  const simulation = new GameSimulation(map, selectedPlayers, {
    seed: 42,
    startingGold: 500,
    startingLives: 1000,
    waves: [
      {
        count: perPlayerCount,
        health: 100000,
        speed: 0.1,
        spawnInterval: 0.05,
        reward: 20,
        mix: species.map((value) => ({ species: value, count: perPlayerCount / species.length })),
      },
    ],
  });
  for (const zone of map.buildZones) {
    const tiles = zone.tiles.filter(([x, y]) => x % 2 === 1 && y % 2 === 0).slice(0, 8);
    assert.equal(tiles.length, 8);
    for (const [x, y] of tiles) assert.equal(simulation.placeTower(zone.seatId, x, y).ok, true);
  }
  assert.equal(simulation.startMatch().ok, true);
  assert.equal(simulation.startWave().ok, true);
  // Spawn every creature before timing, distributed through the six entrances.
  for (let tick = 0; simulation.getState().remainingToSpawn > 0; tick++) {
    assert.ok(tick < count + 5, 'Spawn warmup did not complete');
    simulation.step();
  }
  let revision = 0;
  const snapshot = (): Snapshot => {
    const { gold, ...state } = simulation.getState();
    assert.equal(state.simulationError, null);
    assert.equal(state.phase, 'wave');
    assert.equal(state.enemies.length, count, 'Stress fixture lost a creature');
    return {
      ...state,
      protocolVersion: PROTOCOL_VERSION,
      revision: revision++,
      roomId: 'local-browser-stress',
      map,
      activeSeatCount: selectedPlayers,
      hostId: 'stress-0',
      paused: false,
      serverTime: state.tick * 50,
      participants: map.buildZones.map(({ seatId }) => ({
        id: `stress-${seatId}`,
        name: `Keeper ${seatId + 1}`,
        connected: true,
      })),
      seats: map.buildZones.map(({ seatId }) => ({
        id: seatId,
        label: `Keeper ${seatId + 1}`,
        gold: gold[seatId],
        status: 'occupied',
        occupant: `Keeper ${seatId + 1}`,
        controllerId: `stress-${seatId}`,
        reservedUntil: null,
      })),
    };
  };
  const snapshots = [snapshot()];
  const stepDurations: number[] = [];
  const stateDurations: number[] = [];
  const publisher = new SnapshotPublisher();
  const initialPayloadBytes = Buffer.byteLength(JSON.stringify(publisher.publish(snapshots[0])));
  let changePayloadBytes = 0;
  for (let index = 0; index < durationSeconds * 10; index++) {
    for (let step = 0; step < 2; step++) {
      const started = performance.now();
      simulation.step();
      stepDurations.push(performance.now() - started);
    }
    const started = performance.now();
    const next = snapshot();
    stateDurations.push(performance.now() - started);
    snapshots.push(next);
    changePayloadBytes += Buffer.byteLength(JSON.stringify(publisher.publish(next)));
  }
  return {
    snapshots,
    simulation: {
      steps: stepDurations.length,
      stepCpuMs: summary(stepDurations),
      snapshotCpuMs: summary(stateDurations),
    },
    traffic: {
      initialPayloadBytes,
      changePayloadBytes,
      updatesPerSecond: 10,
      encodedJsonKiBPerSecondPerClient: changePayloadBytes / durationSeconds / 1024,
    },
  };
}
