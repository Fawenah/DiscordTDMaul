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
const execute = (model: LobbyModel, player: string, action: Action) =>
  model.execute(player, { protocolVersion: PROTOCOL_VERSION, id: `quota-${++serial}`, action });

test('card quotas and per-type progress survive codec, resume and takeover without enabling another cheap draft', () => {
  const model = new LobbyModel('quota-room', {
    mapId: 'village-wars',
    activeSeatCount: 2,
    now: () => 1000,
    simulation: { startingGold: 100000, towerDamage: 100000, towerRange: 100, towerInterval: 0.05 },
  });
  const host = model.join('Sender'),
    defender = model.join('Defender');
  execute(model, defender.participantId, { type: 'claimSeat', seatId: 1 });
  execute(model, defender.participantId, {
    type: 'placeTower',
    towerType: 'watchtower',
    x: 23,
    y: 2,
  });
  execute(model, host.participantId, { type: 'startMatch' });
  const publisher = new SnapshotPublisher(),
    receiver = new SnapshotReceiver();
  receiver.receive(publisher.publish(model.snapshot()));
  const send = (player: string) => {
    assert.equal(execute(model, player, { type: 'sendMonster', monsterType: 'leafling' }).ok, true);
    model.step();
    model.step();
  };
  for (let i = 0; i < 20; i++) send(host.participantId);
  const before = model.snapshot(),
    offer = before.progression[0].offer!;
  assert.equal(
    before.villageWars!.seats[0].cardRewards.find((r) => r.monsterType === 'leafling')!.claimed,
    true,
  );
  assert.deepEqual(receiver.receive(JSON.parse(JSON.stringify(publisher.publish(before)))), before);
  model.disconnect(host.participantId);
  model.join('Resumed', host.resumeToken);
  assert.deepEqual(model.snapshot().villageWars, before.villageWars);
  execute(model, host.participantId, { type: 'releaseSeat' });
  const replacement = model.join('Replacement');
  execute(model, replacement.participantId, { type: 'claimSeat', seatId: 0 });
  for (let i = 0; i < 20; i++) send(replacement.participantId);
  const after = model.snapshot();
  assert.equal(after.villageWars!.seats[0].sentKilled, 40);
  assert.equal(after.villageWars!.seats[0].pendingRewards, 1);
  assert.equal(after.progression[0].offer!.id, offer.id);
  assert.equal(after.progression[0].offer!.expiresAtTick, offer.expiresAtTick);
  assert.deepEqual(
    after.villageWars!.seats[0].cardRewards,
    before.villageWars!.seats[0].cardRewards,
  );
  assert.equal(execute(model, replacement.participantId, { type: 'upgradeMonsters' }).ok, true);
  const upgraded = model.snapshot();
  assert.ok(upgraded.villageWars!.seats[0].cardRewards.every((r) => r.kills === 0 && !r.claimed));
  assert.deepEqual(
    receiver.receive(JSON.parse(JSON.stringify(publisher.publish(upgraded)))),
    upgraded,
  );
});
