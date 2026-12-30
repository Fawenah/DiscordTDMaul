import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import {
  AudioCuePlanner,
  GameAudio,
  type AudioSnapshot,
} from '../../apps/client/src/game-audio.ts';
import type { Snapshot, Tower } from '@woodland/contracts';

test('all four runtime effects are finite PCM WAVs with safe peaks and no continuation files', () => {
  const directory = new URL('../../apps/client/public/audio/', import.meta.url);
  assert.equal(
    readdirSync(directory).some((name) => name.endsWith('.dat')),
    false,
  );
  for (const name of ['watch-shot', 'stone-launch', 'wood-place', 'soft-impact']) {
    const data = readFileSync(new URL(`${name}.wav`, directory));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.toString('ascii', 8, 12), 'WAVE');
    assert.equal(data.readUInt16LE(20), 1);
    assert.equal(data.readUInt16LE(22), 2);
    assert.equal(data.readUInt32LE(24), 48000);
    assert.equal(data.readUInt16LE(34), 16);
    const frames = data.readUInt32LE(40) / 4;
    assert.ok(frames / 48000 > 0.3 && frames / 48000 < 1.1);
    assert.equal(data.readUInt32LE(4) + 8, data.length);
    let peak = 0;
    for (let offset = 44; offset < data.length; offset += 2) {
      peak = Math.max(peak, Math.abs(data.readInt16LE(offset)) / 32768);
    }
    assert.ok(peak > 0.3 && peak < 0.32);
    assert.equal(data.readUInt32LE(44), 0);
    assert.equal(data.readUInt32LE(data.length - 4), 0);
  }
});

const tower = (id: string, seatId = 0, x = 2): Tower => ({
  id,
  seatId,
  x,
  y: 2,
  level: 1,
  type: 'watchtower',
  upgradeGold: 0,
  health: 100,
  item: null,
  itemInstanceId: null,
  variant: null,
  stats: {} as Tower['stats'],
});
const state = (tick = 1): AudioSnapshot => ({
  tick,
  roomId: 'camp',
  matchId: 1,
  paused: false,
  mode: 'team',
  towers: [tower('a')],
  combatEvents: [],
  map: {
    schemaVersion: 1,
    id: 'map',
    name: 'Map',
    width: 20,
    height: 6,
    supportedPlayerCounts: [1, 2],
    terrainRows: [],
    buildZones: [
      { seatId: 0, tiles: [[2, 2]] },
      { seatId: 1, tiles: [[15, 2]] },
    ],
    spawns: [
      { id: 's0', tile: [2, 0], goalId: 'g0' },
      { id: 's1', tile: [15, 0], goalId: 'g1' },
    ],
    goals: [
      { id: 'g0', tile: [2, 5] },
      { id: 'g1', tile: [15, 5] },
    ],
    lanes: [
      { seatId: 0, spawnId: 's0', goalId: 'g0' },
      { seatId: 1, spawnId: 's1', goalId: 'g1' },
    ],
  },
});
const shot = (id: number, x = 2, tick = 2) => ({
  id,
  x,
  y: 2,
  toX: x,
  toY: 3,
  tick,
  kind: 'shot' as const,
});

test('baseline, deduplication, reconnect gaps and rematches drop historical sounds', () => {
  const planner = new AudioCuePlanner();
  const first = state();
  first.combatEvents = [shot(1)];
  assert.deepEqual(planner.update(first, 0, 0), []);
  const next = state(2);
  next.combatEvents = [shot(1), shot(2)];
  assert.equal(planner.update(next, 0, 100)[0]?.name, 'watch-shot');
  assert.deepEqual(planner.update(next, 0, 200), []);
  next.combatEvents = [shot(3)];
  assert.deepEqual(planner.update(next, 0, 1500), []);
  planner.resetBaseline();
  next.combatEvents = [shot(4)];
  assert.deepEqual(planner.update(next, 0, 1600), []);
  next.matchId++;
  assert.deepEqual(planner.update(next, 0, 1700), []);
});

test('muted, hidden or paused events are consumed without later bursts', () => {
  const planner = new AudioCuePlanner();
  planner.update(state(), 0, 0);
  const next = state(2);
  next.combatEvents = [shot(1)];
  assert.deepEqual(planner.update(next, 0, 100, false), []);
  assert.deepEqual(planner.update(next, 0, 200), []);
  next.paused = true;
  next.combatEvents = [shot(2)];
  assert.deepEqual(planner.update(next, 0, 300), []);
  next.paused = false;
  assert.deepEqual(planner.update(next, 0, 400), []);
});

test('shots select asset by tower and cooldown drops surplus instead of queuing', () => {
  const planner = new AudioCuePlanner();
  planner.update(state(), 0, 0);
  const next = state(2);
  next.towers[0].type = 'stone-lobber';
  next.combatEvents = [shot(1), shot(2), shot(3)];
  assert.deepEqual(planner.update(next, 0, 100), [{ name: 'stone-launch', gain: 0.6 }]);
  next.combatEvents = [shot(4)];
  assert.deepEqual(planner.update(next, 0, 120), []);
  next.combatEvents = [shot(5)];
  assert.deepEqual(planner.update(next, 0, 150), []);
  next.combatEvents = [shot(6)];
  assert.equal(planner.update(next, 0, 180).length, 1);
});

test('placement and upgrades only sound for owned new changes, not initial towers', () => {
  const planner = new AudioCuePlanner();
  planner.update(state(), 0, 0);
  const next = state(2);
  next.towers.push(tower('b', 1, 15));
  assert.deepEqual(planner.update(next, 0, 100), []);
  const own = state(3);
  own.towers = [...next.towers, tower('c')];
  assert.deepEqual(planner.update(own, 0, 200), [{ name: 'wood-place', gain: 0.7 }]);
  const upgrade = {
    ...own,
    towers: own.towers.map((t) => ({ ...t, level: t.id === 'c' ? 2 : 1 })),
  };
  assert.deepEqual(planner.update(upgrade, 0, 400), [{ name: 'wood-place', gain: 0.5 }]);
});

test('team neighbors are quieter and competitive neighboring lanes are silent', () => {
  for (const mode of ['team', 'competitive', 'village-wars'] as const) {
    const planner = new AudioCuePlanner();
    const first = state();
    first.mode = mode;
    first.towers.push(tower('b', 1, 15));
    planner.update(first, 0, 0);
    const next: AudioSnapshot = { ...first, tick: 2, combatEvents: [shot(1, 15)] };
    const cues = planner.update(next, 0, 100);
    assert.deepEqual(cues, mode === 'team' ? [{ name: 'watch-shot', gain: 0.15 }] : []);
    next.combatEvents = [{ ...shot(2, 15), y: 0, kind: 'kill' }];
    assert.equal(planner.update(next, 0, 200).length, mode === 'team' ? 1 : 0);
  }
});

test('engine imports, constructs and disposes without browser globals', async () => {
  const audio = new GameAudio({ volume: NaN });
  await audio.unlock();
  audio.setMuted(true);
  audio.setVolume(2);
  audio.dispose();
});

test('engine unlocks before fetch, bounds voices and disconnects nodes on mute/dispose', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalPerformance = globalThis.performance;
  const originalFetch = globalThis.fetch;
  const events: string[] = [];
  let now = 0;
  let starts = 0;
  let stops = 0;
  let disconnected = 0;
  const context = {
    state: 'running',
    destination: {},
    resume: async () => {
      events.push('resume');
    },
    close: async () => {
      events.push('close');
    },
    decodeAudioData: async () => ({}),
    createGain: () => ({
      gain: { value: 1 },
      connect() {},
      disconnect() {
        disconnected++;
      },
    }),
    createBufferSource: () => ({
      buffer: null,
      onended: null,
      connect() {},
      disconnect() {
        disconnected++;
      },
      start() {
        starts++;
      },
      stop() {
        stops++;
      },
    }),
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      AudioContext: function () {
        events.push('construct');
        return context;
      },
      addEventListener() {},
      removeEventListener() {},
    },
  });
  Object.defineProperty(globalThis, 'performance', {
    configurable: true,
    value: { now: () => now },
  });
  globalThis.fetch = async () => {
    events.push('fetch');
    return new Response(new ArrayBuffer(8));
  };
  const audio = new GameAudio();
  try {
    const snapshot = state() as Snapshot;
    audio.update(snapshot, 0);
    assert.deepEqual(events, []);
    await audio.unlock();
    assert.deepEqual(events.slice(0, 3), ['construct', 'resume', 'fetch']);
    for (let id = 1; id <= 20; id++) {
      now += 100;
      audio.update({ ...snapshot, tick: id + 1, combatEvents: [shot(id, 2, id + 1)] }, 0);
    }
    assert.equal(starts, 8);
    audio.setMuted(true);
    assert.equal(stops, 8);
    assert.equal(disconnected, 16);
    audio.dispose();
    assert.equal(disconnected, 17);
    assert.equal(events.at(-1), 'close');
  } finally {
    audio.dispose();
    globalThis.fetch = originalFetch;
    Object.defineProperty(globalThis, 'performance', {
      configurable: true,
      value: originalPerformance,
    });
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
