import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  SnapshotPublisher,
  SnapshotReceiver,
  type Action,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let serial = 0;
const execute = (model: LobbyModel, id: string, action: Action) =>
  model.execute(id, {
    protocolVersion: PROTOCOL_VERSION,
    id: `competitive-${++serial}`,
    action,
  });

test('competitive roster freezes from starting seats; late arrivals only inherit existing lanes', () => {
  const model = new LobbyModel('duel', {
    now: () => 1000,
    mapId: 'five-lanes',
    activeSeatCount: 5,
    simulation: {
      waves: [{ count: 1, health: 1000, speed: 0.1, spawnInterval: 0.05, reward: 20 }],
    },
  });
  const host = model.join('Host');
  const guest = model.join('Rival');
  assert.equal(execute(model, guest.participantId, { type: 'claimSeat', seatId: 2 }).ok, true);
  const publisher = new SnapshotPublisher();
  const receiver = new SnapshotReceiver();
  assert.deepEqual(receiver.receive(publisher.publish(model.snapshot())), model.snapshot());
  assert.equal(execute(model, host.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(execute(model, host.participantId, { type: 'startWave' }).ok, true);
  let state = model.snapshot();
  assert.equal(state.mode, 'competitive');
  assert.deepEqual(
    state.seatLives.filter((lane) => lane.status === 'alive').map((lane) => lane.seatId),
    [0, 2],
  );
  assert.equal(state.remainingToSpawn, 2);
  const late = model.join('Late');
  assert.equal(
    execute(model, late.participantId, { type: 'placeTower', towerType: 'wall', x: 33, y: 3 }).code,
    'SPECTATOR',
  );
  // Taking an unused slot does not enter the frozen competition.
  assert.equal(execute(model, late.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
  assert.equal(
    execute(model, late.participantId, { type: 'placeTower', towerType: 'wall', x: 17, y: 3 }).ok,
    false,
  );
  assert.equal(
    execute(model, guest.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 33,
      y: 3,
    }).ok,
    true,
  );
  const tower = model.snapshot().towers[0];
  model.disconnect(guest.participantId);
  assert.equal(model.snapshot().seatLives[2].status, 'alive');
  const resumed = model.join('Resumed', guest.resumeToken);
  assert.equal(resumed.participantId, guest.participantId);
  assert.equal(execute(model, resumed.participantId, { type: 'releaseSeat' }).ok, true);
  assert.equal(execute(model, late.participantId, { type: 'releaseSeat' }).ok, true);
  assert.equal(execute(model, late.participantId, { type: 'claimSeat', seatId: 2 }).ok, true);
  assert.deepEqual(model.snapshot().towers[0], tower);
  model.step();
  model.step();
  state = model.snapshot();
  assert.equal(state.enemies.length, 2);
  assert.deepEqual(
    state.enemies.map((enemy) => enemy.goalId).sort(),
    [state.map.lanes![0].goalId, state.map.lanes![2].goalId].sort(),
  );
  const reconstructed = receiver.receive(publisher.publish(state));
  assert.deepEqual(reconstructed, state);
  assert.equal(reconstructed?.mode, 'competitive');
  assert.deepEqual(reconstructed?.seatLives, state.seatLives);
});

test('eliminated controllers cannot keep disconnected survivors running or mutate their lane', () => {
  const model = new LobbyModel('pause-duel', {
    mapId: 'five-lanes',
    activeSeatCount: 3,
    simulation: {
      startingLives: 1,
      towerDamage: 1000,
      towerRange: 100,
      towerInterval: 0.05,
      waves: [{ count: 1, health: 1, speed: 20, spawnInterval: 0.05, reward: 20 }],
    },
  });
  const host = model.join('Falls');
  const survivorA = model.join('Survives A');
  const survivorB = model.join('Survives B');
  for (const [player, seatId, x] of [
    [survivorA, 1, 17],
    [survivorB, 2, 33],
  ] as const) {
    assert.equal(execute(model, player.participantId, { type: 'claimSeat', seatId }).ok, true);
    assert.equal(
      execute(model, player.participantId, { type: 'placeTower', towerType: 'watchtower', x, y: 3 })
        .ok,
      true,
    );
  }
  execute(model, host.participantId, { type: 'startMatch' });
  execute(model, host.participantId, { type: 'startWave' });
  for (let tick = 0; tick < 100 && model.snapshot().seatLives[0].status !== 'eliminated'; tick++)
    model.step();
  assert.equal(model.snapshot().seatLives[0].status, 'eliminated');
  assert.notEqual(model.phase, 'victory');
  assert.equal(
    execute(model, host.participantId, { type: 'placeTower', towerType: 'wall', x: 1, y: 3 }).ok,
    false,
  );
  model.disconnect(survivorA.participantId);
  model.disconnect(survivorB.participantId);
  const paused = model.snapshot();
  assert.equal(paused.paused, true);
  for (let tick = 0; tick < 10; tick++) model.step();
  assert.equal(model.snapshot().tick, paused.tick);
  model.join('A returns', survivorA.resumeToken);
  assert.equal(model.snapshot().paused, false);
  model.step();
  assert.ok(model.snapshot().tick > paused.tick);
});
