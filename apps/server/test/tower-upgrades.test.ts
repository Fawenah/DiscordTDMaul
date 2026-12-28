import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@colyseus/sdk';
import {
  TOWER_DEFINITIONS,
  PROTOCOL_VERSION,
  SnapshotReceiver,
  type StateMessage,
  type Action,
  type CommandResult,
  type Snapshot,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';
import { createGameServer } from '../src/server.ts';

let serial = 0;
function execute(model: LobbyModel, participantId: string, action: Action, id = `cmd-${++serial}`) {
  return model.execute(participantId, { protocolVersion: PROTOCOL_VERSION, id, action });
}

test('paid upgrades enforce control, exact command shape, replay and inherited assets', () => {
  const model = new LobbyModel('levels', { simulation: { startingGold: 200 } });
  const host = model.join('Host');
  const guest = model.join('Guest');
  assert.equal(
    execute(model, host.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 2,
      y: 12,
    }).ok,
    true,
  );
  const towerId = model.snapshot().towers[0].id;
  const action: Action = { type: 'upgradeTower', towerId };
  assert.equal(execute(model, guest.participantId, action).code, 'SPECTATOR');
  for (const extra of [{ cost: 0 }, { level: 20 }, { stats: { damage: 99999 } }, { seatId: 0 }])
    assert.equal(
      model.execute(host.participantId, {
        protocolVersion: PROTOCOL_VERSION,
        id: `forged-${++serial}`,
        action: { ...action, ...extra },
      }).ok,
      false,
    );
  const first = execute(model, host.participantId, action, 'purchase-once');
  assert.equal(first.ok, true);
  assert.deepEqual(execute(model, host.participantId, action, 'purchase-once'), first);
  assert.equal(model.snapshot().towers[0].level, 2);
  assert.equal(model.snapshot().towers[0].upgradeGold, 20);
  assert.equal(model.snapshot().seats[0].gold, 160);
  model.disconnect(host.participantId);
  const resumed = model.join('Host again', host.resumeToken);
  assert.equal(resumed.participantId, host.participantId);
  assert.equal(model.snapshot().towers[0].level, 2);
  execute(model, resumed.participantId, { type: 'releaseSeat' });
  execute(model, guest.participantId, { type: 'claimSeat', seatId: 0 });
  assert.equal(execute(model, resumed.participantId, action).code, 'SPECTATOR');
  assert.equal(execute(model, guest.participantId, action).ok, true);
  assert.equal(model.snapshot().towers[0].level, 3);
  assert.equal(model.snapshot().seats[0].gold, 128);
});

test('foreign-seat and unavailable-gold upgrades cannot mutate a tower', () => {
  const model = new LobbyModel('levels-two', {
    activeSeatCount: 2,
    simulation: { startingGold: 30 },
  });
  const host = model.join('Host'),
    guest = model.join('Guest');
  execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 });
  execute(model, host.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
  const towerId = model.snapshot().towers[0].id;
  assert.equal(
    execute(model, guest.participantId, { type: 'upgradeTower', towerId }).code,
    'NOT_YOUR_TOWER',
  );
  assert.equal(
    execute(model, host.participantId, { type: 'upgradeTower', towerId }).code,
    'INSUFFICIENT_GOLD',
  );
  assert.equal(model.snapshot().seats[0].gold, 10);
  assert.equal(model.snapshot().towers[0].level, 1);
});

test('real socket state patches carry individual levels, statistics and spending', async () => {
  const game = createGameServer({ simulation: { startingGold: 200 } });
  await game.server.listen(0, '127.0.0.1');
  const address = game.httpServer.address();
  assert.ok(address && typeof address !== 'string');
  const room = await new Client(`ws://127.0.0.1:${address.port}`).create('garden', {
    name: 'Upgrade keeper',
    protocolVersion: PROTOCOL_VERSION,
    activeSeatCount: 1,
  });
  room.reconnection.enabled = false;
  let state: Snapshot | null = null;
  const receiver = new SnapshotReceiver();
  const results = new Map<string, CommandResult>();
  room.onMessage('welcome', () => {});
  room.onMessage<StateMessage>('state', (frame) => {
    state = receiver.receive(frame);
    assert.ok(state, 'Every frame must have a valid base');
  });
  room.onMessage<CommandResult>('result', (result) => results.set(result.id, result));
  const until = async (predicate: () => boolean) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (predicate()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw Error('Timed out waiting for the upgraded tower');
  };
  const command = async (action: Action) => {
    const id = `socket-${++serial}`;
    room.send('command', { protocolVersion: PROTOCOL_VERSION, id, action });
    await until(() => results.has(id));
    assert.equal(results.get(id)!.ok, true);
  };
  try {
    room.send('sync');
    await until(() => !!state);
    await command({ type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
    await until(() => state!.towers.length === 1);
    await command({ type: 'upgradeTower', towerId: state!.towers[0].id });
    await until(() => state!.towers[0].level === 2);
    assert.equal(state!.towers[0].upgradeGold, 20);
    assert.equal(state!.towers[0].stats.damage, TOWER_DEFINITIONS.watchtower.damage * 1.2);
    assert.equal(state!.seats[0].gold, 160);
  } finally {
    await room.leave();
    await game.server.gracefullyShutdown(false);
  }
});
