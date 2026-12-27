import { Client } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  SnapshotReceiver,
  type StateMessage,
  ROOM_TYPE,
  type Action,
  type CommandResult,
  type Snapshot,
} from '@woodland/contracts';
import { createGameServer } from '../apps/server/src/server.ts';
import { SCENARIOS, type Scenario } from '../tests/fixtures/scenarios.ts';

const name = process.argv[2] ?? 'cards';
if (!(name in SCENARIOS)) {
  console.error(`Choose a scenario: ${Object.keys(SCENARIOS).join(', ')}`);
  process.exit(1);
}
const preset: Scenario = SCENARIOS[name as keyof typeof SCENARIOS];
const { server } = createGameServer({ simulation: structuredClone(preset.simulation) });
// Deliberately isolated from the normal dev server and never exposed to the LAN.
await server.listen(2568, '127.0.0.1');
try {
  const room = await new Client('ws://127.0.0.1:2568').create(ROOM_TYPE, {
    protocolVersion: PROTOCOL_VERSION,
    name: 'Scenario setup',
    activeSeatCount: 1,
    ...(preset.mapId ? { mapId: preset.mapId } : {}),
  });
  room.reconnection.enabled = false;
  let state: Snapshot | undefined;
  const results = new Map<string, CommandResult>();
  const receiver = new SnapshotReceiver();
  let resyncing = false;
  room.onMessage<StateMessage>('state', (frame) => {
    const next = receiver.receive(frame);
    if (!next) {
      if (!resyncing) room.send('sync');
      resyncing = true;
      return;
    }
    resyncing = false;
    state = next;
  });
  room.onMessage('welcome', () => {});
  room.onMessage<CommandResult>('result', (value) => results.set(value.id, value));
  room.send('sync');
  async function until(predicate: () => boolean) {
    const deadline = Date.now() + 10_000;
    while (!predicate()) {
      if (Date.now() > deadline) throw new Error('Scenario setup timed out.');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  async function command(action: Action) {
    const id = crypto.randomUUID();
    room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
    await until(() => results.has(id));
    const result = results.get(id)!;
    if (!result.ok) throw new Error(result.message);
  }
  await until(() => !!state);
  for (const tower of preset.towers) await command({ type: 'placeTower', ...tower });
  if (preset.ready === 'offer') {
    await command({ type: 'startMatch' });
    await command({ type: 'startWave' });
    await until(() => !!state?.progression[0].offer);
  }
  await command({ type: 'releaseSeat' });
  const roomId = room.roomId;
  await room.leave();
  console.log(`\n${name}: ${preset.description}`);
  console.log(`Open http://127.0.0.1:2568/?room=${roomId}`);
  console.log('Join, then take Village glade. The checkpoint stays paused until claimed.');
  console.log('Ctrl+C stops this isolated server. Restart the command to reset the checkpoint.');
} catch (error) {
  await server.gracefullyShutdown(false);
  throw error;
}
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await server.gracefullyShutdown(false);
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
