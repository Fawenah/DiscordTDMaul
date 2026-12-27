import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  SnapshotReceiver,
  type StateMessage,
  ROOM_TYPE,
  type Action,
  type CommandResult,
  type Snapshot,
  type Welcome,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';
import { createGameServer } from '../src/server.ts';

let sequence = 0;
const command = (model: LobbyModel, participantId: string, action: unknown) =>
  model.execute(participantId, {
    protocolVersion: PROTOCOL_VERSION,
    id: `multi-${++sequence}`,
    action,
  });

test('six-seat models preserve ownership, reservation, capacity and zone permissions', () => {
  let now = 0;
  const model = new LobbyModel('six-seat', {
    mapId: 'fork-in-the-road',
    activeSeatCount: 6,
    now: () => now,
    reservationMs: 100,
  });
  const players = Array.from({ length: 7 }, (_, id) => model.join(`Player ${id + 1}`));
  assert.equal(model.snapshot().seats.length, 6);
  assert.equal(model.snapshot().seats[0].label, 'Village glade');
  assert.equal(model.snapshot().seats[1].label, 'High meadow');
  for (let seatId = 1; seatId < 6; seatId++)
    assert.equal(
      command(model, players[seatId].participantId, { type: 'claimSeat', seatId }).ok,
      true,
    );
  const spectator = players[6];
  assert.equal(
    command(model, spectator.participantId, { type: 'claimSeat', seatId: 5 }).code,
    'SEAT_UNAVAILABLE',
  );
  assert.equal(
    command(model, spectator.participantId, { type: 'claimSeat', seatId: 6 }).code,
    'INVALID_SEAT',
  );
  const tile = model.snapshot().map.buildZones.find((zone) => zone.seatId === 5)!.tiles[0];
  const build: Action = { type: 'placeTower', towerType: 'wall', x: tile[0], y: tile[1] };
  assert.equal(command(model, spectator.participantId, build).code, 'SPECTATOR');
  assert.equal(command(model, players[0].participantId, build).code, 'wrong-zone');
  assert.equal(command(model, players[5].participantId, build).ok, true);
  assert.equal(
    command(model, players[0].participantId, { type: 'setCapacity', count: 5 }).code,
    'SEAT_IN_USE',
  );
  model.disconnect(players[5].participantId);
  assert.equal(
    command(model, spectator.participantId, { type: 'claimSeat', seatId: 5 }).code,
    'SEAT_UNAVAILABLE',
  );
  model.join('Resumed', players[5].resumeToken);
  assert.equal(model.snapshot().seats[5].gold, 75);
  model.disconnect(players[5].participantId);
  now = 101;
  assert.equal(command(model, spectator.participantId, { type: 'claimSeat', seatId: 5 }).ok, true);
  assert.throws(() => model.join('Stale', players[5].resumeToken), /expired/);
  assert.equal(
    command(model, players[5].participantId, {
      type: 'sellTower',
      towerId: model.snapshot().towers[0].id,
    }).code,
    'NOT_CONNECTED',
  );
  assert.equal(model.snapshot().seats[5].gold, 75);
  const towerId = model.snapshot().towers[0].id;
  command(model, spectator.participantId, { type: 'releaseSeat' });
  assert.equal(
    command(model, players[0].participantId, { type: 'setCapacity', count: 5 }).code,
    'SEAT_IN_USE',
  );
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 5 });
  assert.equal(command(model, spectator.participantId, { type: 'sellTower', towerId }).ok, true);
  command(model, spectator.participantId, { type: 'releaseSeat' });
  assert.equal(
    command(model, players[0].participantId, { type: 'setCapacity', count: 5 }).ok,
    true,
  );
  assert.equal(
    command(model, players[0].participantId, { type: 'setCapacity', count: 6 }).ok,
    true,
  );
  assert.equal(model.snapshot().seats[5].gold, 78);
  for (const count of [0, -1, 1.5, 7, 10, '6', null])
    assert.equal(
      command(model, players[0].participantId, { type: 'setCapacity', count }).ok,
      false,
    );
  assert.equal(model.snapshot().activeSeatCount, 6);
  assert.equal(command(model, players[0].participantId, { type: 'startMatch' }).ok, true);
  assert.equal(
    command(model, players[0].participantId, { type: 'setCapacity', count: 5 }).code,
    'MATCH_STARTED',
  );
  assert.throws(() => new LobbyModel('unsupported', { activeSeatCount: 6 }), /capacity/);
  for (const activeSeatCount of [0, 1.5, 7, 10, NaN])
    assert.throws(
      () => new LobbyModel('invalid', { mapId: 'fork-in-the-road', activeSeatCount }),
      /capacity/,
    );
});

test(
  'six real WebSocket controllers enforce seat races, spectator denial and reconnect',
  { timeout: 15_000 },
  async () => {
    const { server, httpServer } = createGameServer({ reservationMs: 5_000 });
    await server.listen(0, '127.0.0.1');
    const address = httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    const rooms: Room[] = [];
    const wait = async (predicate: () => boolean) => {
      for (let tries = 0; tries < 200; tries++) {
        if (predicate()) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('Timed out waiting for six-seat room state.');
    };
    async function observe(room: Room) {
      rooms.push(room);
      room.reconnection.enabled = false;
      let snapshot: Snapshot | undefined;
      let identity: Welcome | undefined;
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
        snapshot = next;
      });
      room.onMessage<Welcome>('welcome', (value) => {
        identity = value;
      });
      room.onMessage<CommandResult>('result', (value) => {
        results.set(value.id, value);
      });
      room.send('sync');
      await wait(() => !!snapshot && !!identity);
      return {
        room,
        get state() {
          return snapshot!;
        },
        get welcome() {
          return identity!;
        },
        async send(action: Action) {
          const id = `wire-${++sequence}`;
          room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
          await wait(() => results.has(id));
          return results.get(id)!;
        },
      };
    }
    try {
      const base = {
        name: 'Owner',
        protocolVersion: PROTOCOL_VERSION,
        mapId: 'fork-in-the-road',
        activeSeatCount: 6,
      };
      for (const activeSeatCount of [0, 1.5, 7, 10, '6', null])
        await assert.rejects(sdk.create(ROOM_TYPE, { ...base, activeSeatCount }));
      await assert.rejects(
        sdk.create(ROOM_TYPE, { ...base, mapId: 'starter-glade' }),
        /does not support/,
      );
      const host = await observe(await sdk.create(ROOM_TYPE, base));
      const join = (resumeToken?: string) =>
        sdk
          .joinById(host.room.roomId, {
            name: 'Guest',
            protocolVersion: PROTOCOL_VERSION,
            ...(resumeToken ? { resumeToken } : {}),
          })
          .then(observe);
      const guests = [];
      for (let id = 0; id < 6; id++) guests.push(await join());
      for (let seatId = 1; seatId < 5; seatId++)
        assert.equal((await guests[seatId - 1].send({ type: 'claimSeat', seatId })).ok, true);
      const race = await Promise.all(
        guests.slice(4).map((guest) => guest.send({ type: 'claimSeat', seatId: 5 })),
      );
      assert.equal(race.filter((result) => result.ok).length, 1);
      const winner = guests[race[0].ok ? 4 : 5];
      const spectator = guests[race[0].ok ? 5 : 4];
      const tile = host.state.map.buildZones.find((zone) => zone.seatId === 5)!.tiles[0];
      const build: Action = { type: 'placeTower', towerType: 'wall', x: tile[0], y: tile[1] };
      assert.equal((await spectator.send(build)).code, 'SPECTATOR');
      assert.equal((await winner.send(build)).ok, true);
      await wait(() => host.state.towers.length === 1);
      assert.equal(host.state.seats.length, 6);
      assert.equal(host.state.seats[5].gold, 75);
      const { resumeToken, participantId } = winner.welcome;
      await winner.room.leave(false);
      await wait(() => host.state.seats[5].status === 'reserved');
      assert.equal(
        (await spectator.send({ type: 'claimSeat', seatId: 5 })).code,
        'SEAT_UNAVAILABLE',
      );
      const resumed = await join(resumeToken);
      assert.equal(resumed.welcome.participantId, participantId);
      assert.equal(resumed.state.seats[5].controllerId, participantId);
      assert.equal(resumed.state.seats[5].gold, 75);
      assert.equal(resumed.state.towers[0].seatId, 5);
      assert.equal(
        (await host.send({ type: 'sellTower', towerId: resumed.state.towers[0].id })).code,
        'NOT_YOUR_TOWER',
      );
    } finally {
      await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
      await server.gracefullyShutdown(false);
    }
  },
);
