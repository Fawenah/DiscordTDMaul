import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { Socket } from 'node:net';
import { parseArgs } from 'node:util';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  ROOM_TYPE,
  SnapshotReceiver,
  type StateMessage,
  type Action,
  type CommandResult,
  type Snapshot,
  type Welcome,
} from '@woodland/contracts';
import { createGameServer } from '../apps/server/src/server.ts';

const { values } = parseArgs({
  options: {
    seconds: { type: 'string', default: '10' },
    output: { type: 'string', default: 'test-results/load-six-player.json' },
  },
});
const seconds = Number(values.seconds);
if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60)
  throw Error('--seconds must be an integer from 5 to 60');
const output = resolve(values.output!);
if (!output.endsWith('.json')) throw Error('--output must end in .json');
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(predicate: () => boolean) {
  const deadline = performance.now() + 8000;
  while (!predicate()) {
    if (performance.now() > deadline)
      throw Error('Timed out waiting for the local six-player checkpoint');
    await delay(10);
  }
}

// Always starts its own loopback server. This command cannot target a remote service.
const game = createGameServer({
  collectDiagnostics: true,
  simulation: {
    seed: 42,
    startingGold: 500,
    startingLives: 1000,
    waves: [
      {
        // Twenty per selected player keeps this six-player checkpoint at 120.
        count: 20,
        health: 10000,
        speed: 1,
        spawnInterval: 0.05,
        reward: 20,
        mix: [
          { species: 'leafling', count: 4 },
          { species: 'runner', count: 4 },
          { species: 'armored', count: 4 },
          { species: 'regenerator', count: 4 },
          { species: 'steadfast', count: 4 },
        ],
      },
    ],
  },
});
const sockets = new Set<Socket>();
game.httpServer.on('connection', (socket) => sockets.add(socket));
const sentBytes = () => [...sockets].reduce((sum, socket) => sum + socket.bytesWritten, 0);
const rooms: Room[] = [];
const lag = monitorEventLoopDelay({ resolution: 10 });
try {
  await game.server.listen(0, '127.0.0.1');
  const address = game.httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing local server address');
  const sdk = new Client(`ws://127.0.0.1:${address.port}`);
  let commandNumber = 0;
  let receivedSnapshots = 0;
  let peakEnemies = 0;
  async function observe(room: Room) {
    rooms.push(room);
    room.reconnection.enabled = false;
    let state: Snapshot | undefined;
    let welcome: Welcome | undefined;
    const receiver = new SnapshotReceiver();
    const results = new Map<string, CommandResult>();
    room.onMessage<StateMessage>('state', (message) => {
      const value = receiver.receive(message);
      if (!value) throw Error('Load observer lost its authoritative state baseline');
      state = value;
      receivedSnapshots++;
      peakEnemies = Math.max(peakEnemies, value.enemies.length);
    });
    room.onMessage<Welcome>('welcome', (value) => {
      welcome = value;
    });
    room.onMessage('roomNotice', () => {});
    room.onMessage<CommandResult>('result', (value) => results.set(value.id, value));
    room.send('sync');
    await until(() => !!state && !!welcome);
    return {
      get state() {
        return state!;
      },
      get identity() {
        return welcome!;
      },
      async command(action: Action) {
        const id = `load-${++commandNumber}`;
        room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
        await until(() => results.has(id));
        assert.equal(results.get(id)!.ok, true, results.get(id)!.message);
      },
    };
  }
  const host = await observe(
    await sdk.create(ROOM_TYPE, {
      name: 'Load keeper 1',
      protocolVersion: PROTOCOL_VERSION,
      activeSeatCount: 6,
      mapId: 'fork-in-the-road',
    }),
  );
  const players = [host];
  for (let seatId = 1; seatId < 6; seatId++) {
    const player = await observe(
      await sdk.joinById(rooms[0].roomId, {
        name: `Load keeper ${seatId + 1}`,
        protocolVersion: PROTOCOL_VERSION,
      }),
    );
    await player.command({ type: 'claimSeat', seatId });
    players.push(player);
  }
  for (let seatId = 0; seatId < 6; seatId++) {
    const tiles = host.state.map.buildZones[seatId].tiles
      .filter(([x, y]) => x % 2 === 1 && y % 2 === 0)
      .slice(0, 8);
    assert.equal(tiles.length, 8);
    for (const [x, y] of tiles)
      await players[seatId].command({ type: 'placeTower', towerType: 'watchtower', x, y });
  }
  await until(() => host.state.towers.length === 48);
  for (let seatId = 0; seatId < 6; seatId++)
    assert.equal(host.state.seats[seatId].controllerId, players[seatId].identity.participantId);
  await host.command({ type: 'startMatch' });
  await host.command({ type: 'startWave' });
  await delay(3000);
  assert.equal(host.state.phase, 'wave');
  const before = game.getDiagnostics();
  const startBytes = sentBytes();
  const startSnapshots = receivedSnapshots;
  const started = performance.now();
  const cpu = process.cpuUsage();
  const memoryStart = process.memoryUsage();
  lag.enable();
  console.log(
    `Measuring one local room with six SDK clients, 48 towers and up to 120 creatures for ${seconds}s…`,
  );
  await delay(seconds * 1000);
  const elapsedSeconds = (performance.now() - started) / 1000;
  const cpuUsed = process.cpuUsage(cpu);
  const memoryEnd = process.memoryUsage();
  lag.disable();
  const after = game.getDiagnostics();
  const outboundBytes = sentBytes() - startBytes;
  const jsonDeliveryBytes =
    after.snapshots.logicalDeliveryBytes - before.snapshots.logicalDeliveryBytes;
  assert.equal(host.state.simulationError, null);
  assert.equal(host.state.phase, 'wave');
  assert.equal(after.snapshots.fullStateDeliveries - before.snapshots.fullStateDeliveries, 0);
  assert.ok(after.snapshots.patchDeliveries > before.snapshots.patchDeliveries);
  // Every observer must reconstruct the same complete state; a lower byte count
  // is only useful if all six seats continue receiving the live game.
  await until(() => players.every((player) => player.state.serverTime === host.state.serverTime));
  for (const player of players) assert.deepEqual(player.state, host.state);
  const rounded = (value: number) => Math.round(value * 1000) / 1000;
  const report = {
    scenario: {
      clients: 6,
      initialTowers: 48,
      maximumCreatures: 120,
      peakObservedCreatures: peakEnemies,
      map: 'fork-in-the-road',
      warmupSeconds: 3,
      measurementSeconds: rounded(elapsedSeconds),
      finalTowers: host.state.towers.length,
      finalPhase: host.state.phase,
    },
    runtime: {
      node: process.version,
      platform: process.platform,
      architecture: process.arch,
      protocolVersion: PROTOCOL_VERSION,
    },
    server: {
      activeRooms: after.rooms.active,
      simulationSteps: after.simulation.steps - before.simulation.steps,
      simulationStepsPerSecond: rounded(
        (after.simulation.steps - before.simulation.steps) / elapsedSeconds,
      ),
      tickDurationMsSinceStartup: after.simulation.durationMs,
      snapshots: after.snapshots.count - before.snapshots.count,
      clientSnapshotDeliveries: receivedSnapshots - startSnapshots,
      fullStateDeliveries:
        after.snapshots.fullStateDeliveries - before.snapshots.fullStateDeliveries,
      patchDeliveries: after.snapshots.patchDeliveries - before.snapshots.patchDeliveries,
      uncompressedJsonDeliveryBytes: jsonDeliveryBytes,
      loopbackTcpOutboundBytes: outboundBytes,
      aggregateOutboundKiBPerSecond: rounded(outboundBytes / elapsedSeconds / 1024),
      averagePerClientKiBPerSecond: rounded(outboundBytes / elapsedSeconds / 1024 / 6),
      projectedAggregateGiBPerHourAtThisLoad: rounded(
        ((outboundBytes / elapsedSeconds) * 3600) / 1024 ** 3,
      ),
    },
    processIncludingClients: {
      cpuPercentOfOneCore: rounded((cpuUsed.user + cpuUsed.system) / (elapsedSeconds * 10000)),
      rssStartMiB: rounded(memoryStart.rss / 1024 ** 2),
      rssEndMiB: rounded(memoryEnd.rss / 1024 ** 2),
      heapUsedEndMiB: rounded(memoryEnd.heapUsed / 1024 ** 2),
      eventLoopDelayMs: { p95: rounded(lag.percentile(95) / 1e6), max: rounded(lag.max / 1e6) },
    },
    limitations: [
      'Server and six simulated clients share one process; CPU/RSS are not isolated server measurements.',
      'Tick percentile samples include setup and warmup and are bounded; not a hosting capacity guarantee.',
      'TCP bytes cover local HTTP/WebSocket framing without TLS, not browser rendering or internet latency.',
      'High-density fixed checkpoint; hourly traffic projection is not a forecast of an entire match.',
    ],
  };
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  console.log(`Saved ${output}`);
} finally {
  lag.disable();
  await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
  await game.shutdown();
}
