import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SnapshotPublisher,
  VILLAGE_SEND_TYPES,
  SnapshotReceiver,
  type Enemy,
  type StateMessage,
} from '@woodland/contracts';
import { LobbyModel } from '../../apps/server/src/model.ts';

const wire = (message: StateMessage): StateMessage => JSON.parse(JSON.stringify(message));
test('Village Wars deltas reconstruct income, clocks, reward deadlines, sender attribution, relay and reset', () => {
  const model = new LobbyModel('village-codec', {
    mapId: 'village-wars',
    activeSeatCount: 3,
    now: () => 1000,
  });
  model.join('Host');
  const initial = model.snapshot();
  // Explicit snapshot fixture isolates codec coverage from combat/balance timing.
  initial.villageWars = {
    incomeTicks: 299,
    incomePeriodTicks: 300,
    rewardChoiceTicks: 600,
    seats: [0, 1, 2].map((seatId) => ({
      seatId,
      monsterLevel: 1,
      monsterUpgradeCost: 1000,
      bossSendsAtLevel: 0,
      bossRewardsClaimed: [],
      income: 10,
      sent: 0,
      sentKilled: 0,
      cardRewards: VILLAGE_SEND_TYPES.map((monsterType) => ({
        monsterType,
        kills: 0,
        claimed: false,
      })),
      bossCooldownTicks: 0,
      nextSeatId: (seatId + 1) % 3,
      pendingRewards: 0,
    })),
  };
  initial.progression[0].offer = {
    id: 'offer',
    wave: 0,
    kind: 'cards',
    expiresAfterWave: 0,
    expiresAtTick: 600,
    choices: [{ id: 'choice', kind: 'card', cardId: 'quick-hands' }],
  };
  const enemy: Enemy = {
    id: 'sent-enemy',
    senderSeatId: 0,
    species: 'leafling',
    goalId: initial.map.lanes![1].goalId,
    kind: 'walker',
    burnTicks: 0,
    freezeTicks: 0,
    chillTicks: 0,
    x: 20,
    y: 1,
    fromX: 20,
    fromY: 1,
    toX: 20,
    toY: 2,
    health: 22,
    maxHealth: 22,
    state: 'walking',
    targetTowerId: null,
    speedMultiplier: 1,
    slowSourceId: null,
  };
  initial.enemies = [enemy];
  const publisher = new SnapshotPublisher();
  const receiver = new SnapshotReceiver();
  assert.deepEqual(receiver.receive(wire(publisher.publish(initial))), initial);
  const next = structuredClone(initial);
  next.tick++;
  next.villageWars!.incomeTicks = 300;
  Object.assign(next.villageWars!.seats[0], {
    income: 11,
    sent: 1,
    sentKilled: 20,
    cardRewards: VILLAGE_SEND_TYPES.map((monsterType) => ({
      monsterType,
      kills: monsterType === 'leafling' ? 20 : 0,
      claimed: monsterType === 'leafling',
    })),
    bossCooldownTicks: 1199,
    pendingRewards: 1,
  });
  next.progression[0].offer!.expiresAtTick = 601;
  next.seats[0].gold += 11;
  next.enemies[0].senderSeatId = 2;
  const delta = wire(publisher.publish(next));
  assert.equal(delta.kind, 'patch');
  if (delta.kind !== 'patch') throw new Error('Expected patch.');
  assert.deepEqual(delta.changes.villageWars, next.villageWars);
  assert.equal(delta.enemies!.updated[0].changes.senderSeatId, 2);
  assert.deepEqual(receiver.receive(delta), next);
  const relay = structuredClone(next);
  // A leak changes the receiving lane, while source credit remains stable.
  relay.enemies[0].goalId = initial.map.lanes![2].goalId;
  relay.enemies[0].x = 36;
  relay.enemies[0].y = 1;
  relay.villageWars!.seats[0].nextSeatId = 2;
  relay.seatLives[1].status = 'eliminated';
  relay.seatLives[1].lives = 0;
  assert.deepEqual(receiver.receive(wire(publisher.publish(relay))), relay);
  const lateJoin = new SnapshotReceiver();
  assert.deepEqual(lateJoin.receive(wire(publisher.full())), relay);
  const reset = structuredClone(initial);
  reset.matchId++;
  reset.enemies = [];
  reset.progression[0].offer = null;
  assert.deepEqual(receiver.receive(wire(publisher.publish(reset))), reset);
  const ordinary = new LobbyModel('ordinary', { now: () => 1000 });
  ordinary.join('Host');
  assert.deepEqual(
    receiver.receive(wire(publisher.publish(ordinary.snapshot()))),
    ordinary.snapshot(),
  );
});
