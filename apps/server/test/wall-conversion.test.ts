import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  SnapshotPublisher,
  SnapshotReceiver,
  getWallConversionCost,
  TOWER_DEFINITIONS,
  type Action,
} from '@woodland/contracts';
import { LobbyModel, parseCommand } from '../src/model.ts';

let serial = 0;
const command = (action: Action, id = `walls-${++serial}`) => ({
  protocolVersion: PROTOCOL_VERSION,
  id,
  action,
});
const execute = (model: LobbyModel, player: string, action: Action, id?: string) =>
  model.execute(player, command(action, id));
const conversion = { type: 'convertWalls', towerType: 'watchtower' } as const;

test('conversion commands allow only the destination type and reject supplied prices, levels, identity and Walls', () => {
  assert.ok(parseCommand(command(conversion)));
  for (const extra of [
    { cost: 0 },
    { seatId: 1 },
    { level: 20 },
    { refund: 1000 },
    { towerIds: [] },
    { stats: { damage: 10000 } },
  ])
    assert.equal(
      parseCommand({ ...command(conversion), action: { ...conversion, ...extra } }),
      null,
    );
  for (const towerType of ['wall', 'unknown', '__proto__', null, 1])
    assert.equal(
      parseCommand({ ...command(conversion), action: { type: 'convertWalls', towerType } }),
      null,
    );
});

test('conversion is seat-owned, replay-safe across new Wall batches, replicated, and inherited after takeover', () => {
  const model = new LobbyModel('walls-room', {
    activeSeatCount: 2,
    now: () => 1000,
    simulation: { startingGold: 10000 },
  });
  const host = model.join('Host'),
    other = model.join('Other'),
    watcher = model.join('Watcher');
  assert.equal(execute(model, watcher.participantId, conversion).code, 'SPECTATOR');
  execute(model, other.participantId, { type: 'claimSeat', seatId: 1 });
  execute(model, other.participantId, { type: 'placeTower', towerType: 'wall', x: 2, y: 3 });
  for (const x of [2, 3, 4, 5])
    execute(model, host.participantId, { type: 'placeTower', towerType: 'wall', x, y: 12 });
  const before = model.snapshot(),
    publisher = new SnapshotPublisher(),
    receiver = new SnapshotReceiver();
  receiver.receive(publisher.publish(before));
  const cost = getWallConversionCost(
    before.towers.filter((t) => t.seatId === 0),
    'watchtower',
  )!;
  const result = execute(model, host.participantId, conversion, 'first-conversion');
  assert.equal(result.ok, true);
  const after = model.snapshot();
  assert.equal(after.seats[0].gold, before.seats[0].gold - cost);
  assert.ok(after.towers.filter((t) => t.seatId === 0).every((t) => t.type === 'watchtower'));
  assert.equal(after.towers.find((t) => t.seatId === 1)!.type, 'wall');
  assert.deepEqual(receiver.receive(JSON.parse(JSON.stringify(publisher.publish(after)))), after);
  for (const x of [6, 7, 8, 9])
    execute(model, host.participantId, { type: 'placeTower', towerType: 'wall', x, y: 12 });
  const fresh = model.snapshot();
  assert.equal(fresh.seats[0].gold, after.seats[0].gold - 4 * TOWER_DEFINITIONS.wall.cost);
  assert.deepEqual(execute(model, host.participantId, conversion, 'first-conversion'), result);
  assert.equal(model.snapshot().seats[0].gold, fresh.seats[0].gold);
  assert.equal(
    model.snapshot().towers.filter((t) => t.seatId === 0 && t.type === 'wall').length,
    4,
  );
  assert.equal(
    execute(model, host.participantId, { type: 'convertWalls', towerType: 'stone-lobber' }).ok,
    true,
  );
  assert.equal(
    model.snapshot().towers.filter((t) => t.seatId === 0 && t.type === 'stone-lobber').length,
    4,
  );
  const inherited = model.snapshot().towers.filter((t) => t.seatId === 0);
  model.disconnect(host.participantId);
  model.join('Host returns', host.resumeToken);
  assert.deepEqual(
    model.snapshot().towers.filter((t) => t.seatId === 0),
    inherited,
  );
  execute(model, host.participantId, { type: 'releaseSeat' });
  execute(model, watcher.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(
    model.snapshot().towers.filter((t) => t.seatId === 0),
    inherited,
  );
  assert.equal(execute(model, host.participantId, conversion).code, 'SPECTATOR');
});

test('unaffordable conversion leaves the entire owned Wall batch and gold unchanged', () => {
  const model = new LobbyModel('poor-walls', {
    simulation: { startingGold: 2 * TOWER_DEFINITIONS.wall.cost },
  });
  const host = model.join('Host');
  for (const x of [2, 3])
    execute(model, host.participantId, { type: 'placeTower', towerType: 'wall', x, y: 12 });
  const before = model.snapshot();
  assert.equal(execute(model, host.participantId, conversion).code, 'INSUFFICIENT_GOLD');
  assert.deepEqual(model.snapshot().towers, before.towers);
  assert.deepEqual(model.snapshot().progression, before.progression);
  assert.deepEqual(model.snapshot().seats, before.seats);
});
