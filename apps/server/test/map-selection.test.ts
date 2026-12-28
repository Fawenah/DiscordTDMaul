import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  SnapshotReceiver,
  ROOM_TYPE,
  type MapCatalog,
  type Snapshot,
  type StateMessage,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';
import { createGameServer } from '../src/server.ts';

test('selected map owns simulation bounds and survives match reset', () => {
  const model = new LobbyModel('thin-room', {
    mapId: 'starter-glade-thin',
    simulation: {
      towerDamage: 100,
      towerRange: 100,
      waves: [{ count: 1, health: 1, speed: 1, spawnInterval: 0.05, reward: 20 }],
    },
  });
  const owner = model.join('Owner');
  let sequence = 0;
  const command = (action: unknown) =>
    model.execute(owner.participantId, {
      protocolVersion: PROTOCOL_VERSION,
      id: `map-${++sequence}`,
      action,
    });
  assert.equal(model.snapshot().map.width, 10);
  assert.equal(
    command({ type: 'placeTower', towerType: 'watchtower', x: 10, y: 13 }).code,
    'out-of-bounds',
  );
  assert.equal(command({ type: 'placeTower', towerType: 'watchtower', x: 8, y: 13 }).ok, true);
  assert.equal(command({ type: 'selectMap', mapId: 'starter-glade' }).ok, false);
  command({ type: 'startMatch' });
  command({ type: 'startWave' });
  for (let tick = 0; tick < 10 && model.phase !== 'victory'; tick++) model.step();
  assert.equal(model.phase, 'victory');
  assert.equal(command({ type: 'resetMatch' }).ok, true);
  assert.equal(model.snapshot().map.id, 'starter-glade-thin');
  assert.equal(model.snapshot().map.width, 10);
  assert.equal(model.snapshot().towers.length, 0);
  assert.equal(new LobbyModel('default-room').snapshot().map.id, 'starter-glade');
  assert.throws(() => new LobbyModel('bad-room', { mapId: 'missing' }), /Unknown map/);
});

test('map catalog and room creation accept only registered map IDs; joiners inherit the camp map', async () => {
  const { server, httpServer } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const rooms: Room[] = [];
  try {
    const catalog: MapCatalog = await (await fetch(`http://127.0.0.1:${address.port}/maps`)).json();
    assert.equal(catalog.protocolVersion, PROTOCOL_VERSION);
    assert.equal(catalog.defaultMapId, 'starter-glade');
    assert.deepEqual(
      catalog.maps.map((map) => map.id),
      ['starter-glade', 'starter-glade-thin', 'fork-in-the-road', 'five-lanes'],
    );
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    const base = { name: 'Owner', protocolVersion: PROTOCOL_VERSION, activeSeatCount: 2 };
    for (const mapId of ['missing', '../maps/starter-glade.v1.json', { id: 'starter-glade' }])
      await assert.rejects(sdk.create(ROOM_TYPE, { ...base, mapId }), /available map/);
    async function observe(room: Room) {
      rooms.push(room);
      room.reconnection.enabled = false;
      let state: Snapshot | undefined;
      room.onMessage('welcome', () => {});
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
      room.send('sync');
      for (let tries = 0; tries < 100 && !state; tries++)
        await new Promise((resolve) => setTimeout(resolve, 10));
      assert.ok(state, 'Expected authoritative room snapshot');
      return state;
    }
    const room = await sdk.create(ROOM_TYPE, { ...base, mapId: 'starter-glade-thin' });
    const thin = await observe(room);
    assert.equal(thin.map.id, 'starter-glade-thin');
    assert.equal(thin.map.width, 10);
    const joined = await observe(
      await sdk.joinById(room.roomId, { ...base, mapId: 'starter-glade' }),
    );
    assert.equal(joined.map.id, 'starter-glade-thin');
    const original = await observe(await sdk.create(ROOM_TYPE, base));
    assert.equal(original.map.id, 'starter-glade');
    assert.equal(original.map.width, 12);
  } finally {
    await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
    await server.gracefullyShutdown(false);
  }
});
