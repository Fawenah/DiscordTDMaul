import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  SnapshotReceiver,
  type StateMessage,
  type Snapshot,
  type Welcome,
  type CommandResult,
  type Action,
} from '@woodland/contracts';
import { createGameServer } from '../src/server.ts';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function attach(room: Room) {
  room.reconnection.enabled = false;
  let state: Snapshot | undefined, welcome: Welcome | undefined;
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
  room.onMessage<Welcome>('welcome', (s) => {
    welcome = s;
  });
  room.onMessage<CommandResult>('result', (r) => {
    results.set(r.id, r);
  });
  room.send('sync');
  async function until(predicate: () => boolean, attempts = 200) {
    for (let i = 0; i < attempts; i++) {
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
      room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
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
              protocolVersion: PROTOCOL_VERSION,
              ...(token ? { resumeToken: token } : {}),
            })
          : await sdk.create('garden', {
              name: 'Host',
              protocolVersion: PROTOCOL_VERSION,
              activeSeatCount: 2,
            });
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
      assert.equal(
        (await spectator.command({ type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 })).code,
        'SPECTATOR',
      );
      assert.equal(
        (await a.command({ type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 })).code,
        'wrong-zone',
      );
      assert.equal(
        (
          await winner.command(
            { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 },
            'build-once',
          )
        ).ok,
        true,
      );
      assert.equal(
        (
          await winner.command(
            { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 },
            'build-once',
          )
        ).ok,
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
        () =>
          sdk.joinById(roomId, {
            name: 'Old',
            protocolVersion: PROTOCOL_VERSION,
            resumeToken: token,
          }),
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
      assert.equal((await spectator.command({ type: 'claimSeat', seatId: 0 })).ok, true);
      assert.equal((await spectator.command({ type: 'startMatch' })).ok, true);
      assert.equal((await spectator.command({ type: 'startWave' })).ok, true);
      await spectator.until(() => spectator.state.enemies.length > 0);
      const late = await join(roomId);
      assert.equal(late.state.phase, 'wave');
      assert.equal(late.state.wave, 1);
      assert.ok(late.state.enemies.length > 0);
      assert.equal((await late.command({ type: 'startWave' })).code, 'SPECTATOR');
      const combatToken = spectator.welcome.resumeToken;
      await spectator.room.leave(false);
      await late.until(() => late.state.paused);
      const pausedTick = late.state.tick;
      await delay(50);
      late.room.send('sync');
      await delay(20);
      assert.equal(late.state.tick, pausedTick);
      const combatResume = await join(roomId, combatToken);
      assert.equal(combatResume.state.wave, 1);
      assert.equal(combatResume.state.lives, 12);
      assert.equal(combatResume.state.paused, false);
    } finally {
      await Promise.all(rooms.map((r) => r.leave().catch(() => {})));
      await server.gracefullyShutdown(false);
    }
  },
);

test(
  'real WebSocket rewards retain offers across pause, reconnect and takeover with automatic waves',
  { timeout: 20_000 },
  async () => {
    const { server, httpServer } = createGameServer({
      simulation: {
        seed: 981,
        waves: Array.from({ length: 3 }, (_, index) => ({
          count: index === 1 ? 2 : 1,
          health: 1,
          speed: 1,
          spawnInterval: index === 1 ? 1 : 0.1,
          reward: 20,
        })),
        towerRange: 100,
        towerDamage: 100,
      },
    });
    await server.listen(0, '127.0.0.1');
    const address = httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    const rooms: Room[] = [];
    try {
      const ownerRoom = await sdk.create('garden', {
        name: 'Owner',
        protocolVersion: PROTOCOL_VERSION,
        activeSeatCount: 1,
      });
      rooms.push(ownerRoom);
      const owner = await attach(ownerRoom);
      const watchRoom = await sdk.joinById(ownerRoom.roomId, {
        name: 'Watcher',
        protocolVersion: PROTOCOL_VERSION,
      });
      rooms.push(watchRoom);
      const watcher = await attach(watchRoom);
      await owner.command({ type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
      await owner.command({ type: 'startMatch' });
      await owner.command({ type: 'startWave' });
      await watcher.until(() => !!watcher.state.progression[0].offer);
      const offer = watcher.state.progression[0].offer!;
      const initialTicks = watcher.state.intermissionTicks;
      assert.equal(watcher.state.runSeed, 981);
      assert.equal(
        (
          await watcher.command({
            type: 'chooseReward',
            offerId: offer.id,
            choiceId: offer.choices[0].id,
          })
        ).code,
        'SPECTATOR',
      );
      await watcher.until(() => watcher.state.intermissionTicks < initialTicks);
      await owner.room.leave(false);
      await watcher.until(() => watcher.state.paused);
      const remaining = watcher.state.intermissionTicks;
      await delay(250);
      watcher.room.send('sync');
      await delay(50);
      assert.equal(watcher.state.intermissionTicks, remaining);
      assert.deepEqual(watcher.state.progression[0].offer, offer);
      const resumedRoom = await sdk.joinById(ownerRoom.roomId, {
        name: 'Owner',
        protocolVersion: PROTOCOL_VERSION,
        resumeToken: owner.welcome.resumeToken,
      });
      rooms.push(resumedRoom);
      const resumed = await attach(resumedRoom);
      assert.deepEqual(resumed.state.progression[0].offer, offer);
      assert.ok(resumed.state.intermissionTicks <= remaining);
      assert.ok(resumed.state.intermissionTicks > remaining - 5);
      await resumed.command({ type: 'releaseSeat' });
      await watcher.command({ type: 'claimSeat', seatId: 0 });
      assert.deepEqual(watcher.state.progression[0].offer, offer);
      assert.equal(
        (
          await resumed.command({
            type: 'chooseReward',
            offerId: offer.id,
            choiceId: offer.choices[0].id,
          })
        ).code,
        'SPECTATOR',
      );
      await watcher.until(() => watcher.state.wave === 2, 1250);
      assert.deepEqual(watcher.state.progression[0].offer, offer);
      await watcher.until(() => watcher.state.wave === 2 && watcher.state.phase === 'betweenWaves');
      assert.equal(watcher.state.progression[0].lastReward?.automatic, true);
      const progression = structuredClone(watcher.state.progression[0]);
      assert.equal(
        (
          await watcher.command({
            type: 'chooseReward',
            offerId: offer.id,
            choiceId: offer.choices[0].id,
          })
        ).ok,
        false,
      );
      assert.deepEqual(watcher.state.progression[0].cards, progression.cards);
    } finally {
      await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
      await server.gracefullyShutdown(false);
    }
  },
);
