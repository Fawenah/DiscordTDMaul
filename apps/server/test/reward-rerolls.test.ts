import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  SnapshotPublisher,
  SnapshotReceiver,
  type Action,
  type StateMessage,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let serial = 0;
function execute(
  model: LobbyModel,
  participantId: string,
  action: Action,
  id = `roll-${++serial}`,
) {
  return model.execute(participantId, { protocolVersion: PROTOCOL_VERSION, id, action });
}

function fixture() {
  const model = new LobbyModel('reward-rerolls', {
    activeSeatCount: 2,
    simulation: {
      seed: 41,
      waves: Array.from({ length: 4 }, (_, index) => ({
        count: 1,
        health: 1,
        speed: 1,
        spawnInterval: 0.1,
        reward: 20,
        ...(index === 1 ? { boss: { health: 1, speed: 1, bounty: 10 } } : {}),
      })),
      towerDamage: 100,
      towerRange: 100,
      towerInterval: 0.05,
    },
  });
  const owner = model.join('Owner');
  const friend = model.join('Friend');
  const spectator = model.join('Spectator');
  assert.equal(execute(model, friend.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
  assert.equal(
    execute(model, owner.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 2,
      y: 12,
    }).ok,
    true,
  );
  assert.equal(execute(model, owner.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(execute(model, owner.participantId, { type: 'startWave' }).ok, true);
  const until = (predicate: () => boolean) => {
    for (let tick = 0; tick < 2000 && !predicate(); tick++) model.step();
    assert.ok(predicate(), 'Expected checkpoint within fixed-step budget');
  };
  until(() => model.snapshot().wave === 1 && model.snapshot().phase === 'betweenWaves');
  return { model, owner, friend, spectator, until };
}

test('rerolls require an exact payload, current own offer and controller; command replay spends once', () => {
  const { model, owner, friend, spectator } = fixture();
  const before = model.snapshot();
  const offerId = before.progression[0].offer!.id;
  const action: Action = { type: 'rerollReward', offerId };
  assert.equal(execute(model, spectator.participantId, action).code, 'SPECTATOR');
  assert.equal(execute(model, friend.participantId, action).ok, false);
  for (const forged of [
    { ...action, seatId: 0 },
    { ...action, rerollsRemaining: 3 },
    { ...action, choices: [] },
    { ...action, offerId: '' },
    { ...action, offerId: '../offer' },
    { ...action, offerId: 'x'.repeat(65) },
    { ...action, offerId: null },
  ]) {
    assert.equal(
      model.execute(owner.participantId, {
        protocolVersion: PROTOCOL_VERSION,
        id: `forged-${++serial}`,
        action: forged,
      }).code,
      'INVALID_COMMAND',
    );
  }
  assert.deepEqual(model.snapshot().progression, before.progression);
  const result = execute(model, owner.participantId, action, 'once');
  assert.equal(result.ok, true);
  const after = model.snapshot();
  assert.equal(after.progression[0].rerollsRemaining, 2);
  assert.notEqual(after.progression[0].offer!.id, offerId);
  assert.equal(
    after.progression[0].offer!.expiresAfterWave,
    before.progression[0].offer!.expiresAfterWave,
  );
  assert.equal(after.intermissionTicks, before.intermissionTicks);
  assert.equal(after.tick, before.tick);
  assert.deepEqual(after.progression[1], before.progression[1]);
  assert.deepEqual(execute(model, owner.participantId, action, 'once'), result);
  assert.equal(execute(model, owner.participantId, action).ok, false);
  assert.deepEqual(model.snapshot().progression, after.progression);
  assert.equal(
    execute(
      model,
      owner.participantId,
      { type: 'rerollReward', offerId: after.progression[0].offer!.id },
      'once',
    ).code,
    'ID_REUSED',
  );
});

test('the three rerolls are one seat budget shared by card and boss offers; rematch resets it', () => {
  const { model, owner, until } = fixture();
  for (let count = 0; count < 2; count++) {
    const offer = model.snapshot().progression[0].offer!;
    assert.equal(
      execute(model, owner.participantId, { type: 'rerollReward', offerId: offer.id }).ok,
      true,
    );
  }
  until(() => model.snapshot().wave === 2 && model.snapshot().phase === 'betweenWaves');
  const bossOffer = model.snapshot().progression[0].offer!;
  assert.equal(bossOffer.kind, 'boss');
  assert.equal(model.snapshot().progression[0].rerollsRemaining, 1);
  assert.equal(
    execute(model, owner.participantId, { type: 'rerollReward', offerId: bossOffer.id }).ok,
    true,
  );
  const exhausted = model.snapshot().progression[0];
  assert.equal(exhausted.rerollsRemaining, 0);
  assert.equal(
    execute(model, owner.participantId, { type: 'rerollReward', offerId: exhausted.offer!.id }).ok,
    false,
  );
  assert.deepEqual(model.snapshot().progression[0], exhausted);
  assert.equal(model.snapshot().progression[1].rerollsRemaining, 3);
  until(() => model.snapshot().phase === 'victory');
  assert.equal(execute(model, owner.participantId, { type: 'resetMatch' }).ok, true);
  assert.equal(model.snapshot().progression[0].rerollsRemaining, 3);
  assert.equal(model.snapshot().progression[1].rerollsRemaining, 3);
});

test('refresh, seat takeover and state patches inherit remaining rerolls and the replacement offer', () => {
  const { model, owner, spectator } = fixture();
  const publisher = new SnapshotPublisher();
  const receiver = new SnapshotReceiver();
  const roundtrip = () => {
    const snapshot = model.snapshot();
    const frame: StateMessage = JSON.parse(JSON.stringify(publisher.publish(snapshot)));
    assert.deepEqual(receiver.receive(frame), snapshot);
    return frame;
  };
  roundtrip();
  const offerId = model.snapshot().progression[0].offer!.id;
  assert.equal(execute(model, owner.participantId, { type: 'rerollReward', offerId }).ok, true);
  assert.equal(roundtrip().kind, 'patch');
  const inherited = model.snapshot().progression[0];
  model.disconnect(owner.participantId);
  assert.equal(model.join('Refreshed', owner.resumeToken).participantId, owner.participantId);
  assert.deepEqual(model.snapshot().progression[0], inherited);
  assert.equal(execute(model, owner.participantId, { type: 'releaseSeat' }).ok, true);
  assert.equal(execute(model, spectator.participantId, { type: 'claimSeat', seatId: 0 }).ok, true);
  assert.equal(
    execute(model, owner.participantId, { type: 'rerollReward', offerId: inherited.offer!.id })
      .code,
    'SPECTATOR',
  );
  assert.deepEqual(model.snapshot().progression[0], inherited);
  assert.equal(
    execute(model, spectator.participantId, { type: 'rerollReward', offerId: inherited.offer!.id })
      .ok,
    true,
  );
  assert.equal(model.snapshot().progression[0].rerollsRemaining, 1);
  roundtrip();
});
