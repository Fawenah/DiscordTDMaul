import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import type { Snapshot, Welcome, CommandResult, Action } from '@woodland/contracts';
import { createGameServer } from '../src/server.ts';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function attach(room: Room) {
  room.reconnection.enabled = false;
  let state: Snapshot | undefined, welcome: Welcome | undefined;
  const results = new Map<string, CommandResult>();
  room.onMessage<Snapshot>('snapshot', (s) => {
    state = s;
  });
  room.onMessage<Welcome>('welcome', (s) => {
    welcome = s;
  });
  room.onMessage<CommandResult>('result', (r) => {
    results.set(r.id, r);
  });
  room.send('sync');
  async function until(predicate: () => boolean) {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await delay(10);
    }
    throw new Error('Timed out waiting for authoritative room state.');
  }
  await until(() => !!state && !!welcome);
  return {
    room,
    get state() {
      return state!;
    },
    get welcome() {
      return welcome!;
    },
    until,
    async command(action: Action, id: string = crypto.randomUUID()) {
      results.delete(id);
      room.send('command', { protocolVersion: 1, id, action });
      await until(() => results.has(id));
      return results.get(id)!;
    },
  };
}

test(
  'real WebSocket clients share rooms, claims, placement, release, reconnect and expiry',
  { timeout: 20_000 },
  async () => {
    const { server, httpServer } = createGameServer({ reservationMs: 300 });
    await server.listen(0, '127.0.0.1');
    const address = httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    const rooms: Room[] = [];
    try {
      const join = async (id?: string, token?: string) => {
        const room = id
          ? await sdk.joinById(id, {
              name: 'Guest',
              protocolVersion: 1,
              ...(token ? { resumeToken: token } : {}),
            })
          : await sdk.create('garden', { name: 'Host', protocolVersion: 1, activeSeatCount: 2 });
        rooms.push(room);
        return attach(room);
      };
      const a = await join(),
        roomId = a.room.roomId,
        b = await join(roomId),
        c = await join(roomId);
      assert.equal(a.state.seats[0].controllerId, a.welcome.participantId);
      const race = await Promise.all([
        b.command({ type: 'claimSeat', seatId: 1 }),
        c.command({ type: 'claimSeat', seatId: 1 }),
      ]);
      assert.equal(race.filter((r) => r.ok).length, 1);
      const winner = race[0].ok ? b : c,
        spectator = race[0].ok ? c : b;
      assert.equal((await spectator.command({ type: 'placeTower', x: 2, y: 3 })).code, 'SPECTATOR');
      assert.equal((await a.command({ type: 'placeTower', x: 2, y: 3 })).code, 'wrong-zone');
      assert.equal(
        (await winner.command({ type: 'placeTower', x: 2, y: 3 }, 'build-once')).ok,
        true,
      );
      assert.equal(
        (await winner.command({ type: 'placeTower', x: 2, y: 3 }, 'build-once')).ok,
        true,
      );
      await c.until(() => c.state.towers.length === 1);
      assert.equal(c.state.seats[1].gold, 60);
      const token = winner.welcome.resumeToken,
        participant = winner.welcome.participantId;
      await winner.room.leave(false);
      await a.until(() => a.state.seats[1].status === 'reserved');
      const resumed = await join(roomId, token);
      assert.equal(resumed.welcome.participantId, participant);
      assert.equal(resumed.state.towers.length, 1);
      assert.equal(resumed.state.seats[1].gold, 60);
      await resumed.room.leave(false);
      await a.until(() => a.state.seats[1].status === 'available');
      assert.equal((await spectator.command({ type: 'claimSeat', seatId: 1 })).ok, true);
      await assert.rejects(
        () => sdk.joinById(roomId, { name: 'Old', protocolVersion: 1, resumeToken: token }),
        /expired/,
      );
      assert.equal(spectator.state.towers.length, 1);
      const towerId = spectator.state.towers[0].id;
      assert.equal((await a.command({ type: 'sellTower', towerId })).code, 'NOT_YOUR_TOWER');
      assert.equal((await spectator.command({ type: 'sellTower', towerId })).ok, true);
      await spectator.command({ type: 'releaseSeat' });
      await a.until(() => a.state.seats[1].status === 'available');
      assert.equal(a.state.seats[1].gold, 75);
      await a.room.leave();
      await spectator.until(() => spectator.state.hostId !== a.welcome.participantId);
    } finally {
      await Promise.all(rooms.map((r) => r.leave().catch(() => {})));
      await server.gracefullyShutdown(false);
    }
  },
);
