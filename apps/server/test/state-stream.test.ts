import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  ROOM_TYPE,
  SnapshotReceiver,
  type Action,
  type CommandResult,
  type Snapshot,
  type StateMessage,
} from '@woodland/contracts';
import { createGameServer } from '../src/server.ts';

const wait = async (predicate: () => boolean) => {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('Timed out waiting for state stream.');
};

test(
  'real WebSocket state patches omit stable data, converge for late joiners and recover a missing base',
  { timeout: 10_000 },
  async () => {
    const game = createGameServer({
      simulation: {
        startingLives: 100,
        waves: [{ count: 10, health: 10_000, speed: 1, spawnInterval: 0.2, reward: 20 }],
      },
    });
    await game.server.listen(0, '127.0.0.1');
    const address = game.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    const rooms: Room[] = [];
    function observe(room: Room) {
      rooms.push(room);
      room.reconnection.enabled = false;
      room.onMessage('welcome', () => {});
      const receiver = new SnapshotReceiver();
      const frames: StateMessage[] = [];
      const snapshots = new Map<number, Snapshot>();
      const results = new Map<string, CommandResult>();
      let state: Snapshot | undefined;
      let resyncing = false;
      let dropNextPatch = false;
      let recoveries = 0;
      room.onMessage<CommandResult>('result', (result) => results.set(result.id, result));
      room.onMessage<StateMessage>('state', (frame) => {
        frames.push(frame);
        if (dropNextPatch && frame.kind === 'patch') {
          dropNextPatch = false;
          return;
        }
        const next = receiver.receive(frame);
        if (!next) {
          if (!resyncing) {
            recoveries++;
            room.send('sync');
          }
          resyncing = true;
          return;
        }
        resyncing = false;
        state = next;
        snapshots.set(frame.sequence, next);
      });
      room.send('sync');
      return {
        frames,
        snapshots,
        get state() {
          return state;
        },
        get recoveries() {
          return recoveries;
        },
        dropOnePatch() {
          dropNextPatch = true;
        },
        async command(action: Action) {
          const id = crypto.randomUUID();
          room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
          await wait(() => results.has(id));
          assert.equal(results.get(id)!.ok, true, results.get(id)!.message);
        },
      };
    }
    try {
      const ownerRoom = await sdk.create(ROOM_TYPE, {
        name: 'Owner',
        protocolVersion: PROTOCOL_VERSION,
        activeSeatCount: 1,
      });
      const owner = observe(ownerRoom);
      await wait(() => !!owner.state);
      assert.equal(owner.frames[0].kind, 'full');
      await owner.command({ type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
      const join = async (name: string) =>
        observe(await sdk.joinById(ownerRoom.roomId, { name, protocolVersion: PROTOCOL_VERSION }));
      const watcher = await join('Watcher');
      await wait(() => !!watcher.state);
      assert.equal(watcher.frames[0].kind, 'full');
      assert.equal(watcher.state!.towers.length, 1);
      await owner.command({ type: 'startMatch' });
      await owner.command({ type: 'startWave' });
      await wait(() => (watcher.state?.enemies.length ?? 0) > 0);
      await wait(() =>
        watcher.frames.some(
          (frame) =>
            frame.kind === 'patch' &&
            !!frame.enemies &&
            !Object.hasOwn(frame.changes, 'map') &&
            !Object.hasOwn(frame, 'towers'),
        ),
      );
      const late = await join('Late spectator');
      await wait(() => !!late.state);
      assert.equal(late.frames[0].kind, 'full');
      assert.equal(late.state!.phase, 'wave');
      assert.equal(late.state!.towers.length, 1);
      assert.ok(late.state!.enemies.length > 0);
      let convergenceFloor = 0;
      const converged = () => {
        const shared = [...late.snapshots.keys()].filter(
          (sequence) =>
            sequence > convergenceFloor &&
            owner.snapshots.has(sequence) &&
            watcher.snapshots.has(sequence),
        );
        const sequence = shared.at(-1);
        if (sequence === undefined) return false;
        assert.deepEqual(late.snapshots.get(sequence), owner.snapshots.get(sequence));
        assert.deepEqual(watcher.snapshots.get(sequence), owner.snapshots.get(sequence));
        return true;
      };
      await wait(converged);
      const fullBefore = watcher.frames.filter((frame) => frame.kind === 'full').length;
      watcher.dropOnePatch();
      await wait(() => watcher.recoveries === 1);
      await wait(() => watcher.frames.filter((frame) => frame.kind === 'full').length > fullBefore);
      // A recovered observer must continue applying subsequent patches, not just
      // accept the full baseline and remain stuck at its recovery sequence.
      const recoveredFull = watcher.frames.filter((frame) => frame.kind === 'full').at(-1)!;
      convergenceFloor = recoveredFull.sequence;
      await wait(() =>
        [...watcher.snapshots.keys()].some((value) => value > recoveredFull.sequence),
      );
      await wait(converged);
      assert.equal(watcher.recoveries, 1);
    } finally {
      await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
      await game.server.gracefullyShutdown(false);
    }
  },
);
