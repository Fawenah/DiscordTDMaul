import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROTOCOL_VERSION, type Enemy, type Snapshot } from '../../packages/contracts/src/index.ts';
import {
  SnapshotPublisher,
  SnapshotReceiver,
  type StateMessage,
} from '../../packages/contracts/src/state-stream.ts';
import { LobbyModel } from '../../apps/server/src/model.ts';

const wire = (message: StateMessage): StateMessage => JSON.parse(JSON.stringify(message));
function fixture(): Snapshot {
  const model = new LobbyModel('codec-room', { now: () => 1_000 });
  const owner = model.join('Host');
  assert.equal(
    model.execute(owner.participantId, {
      protocolVersion: PROTOCOL_VERSION,
      id: 'build',
      action: { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 },
    }).ok,
    true,
  );
  const state = model.snapshot();
  const enemy: Enemy = {
    id: 'e0',
    species: 'leafling',
    goalId: state.map.goals[0].id,
    kind: 'walker',
    burnTicks: 0,
    freezeTicks: 0,
    chillTicks: 0,
    x: 2,
    y: 3,
    fromX: 2,
    fromY: 3,
    toX: 2,
    toY: 4,
    health: 100,
    maxHealth: 100,
    state: 'walking',
    targetTowerId: null,
    speedMultiplier: 1,
    slowSourceId: null,
  };
  state.enemies = Array.from({ length: 120 }, (_, i) => ({ ...enemy, id: `e${i}` }));
  state.groundEffects = [
    { id: 'fire-1', kind: 'fire', seatId: 0, x: 2, y: 3, radius: 2, remainingTicks: 20 },
  ];
  return state;
}

test('state stream roundtrips moving entities, nullable effects, nested stats, progression and rematch', () => {
  const publisher = new SnapshotPublisher();
  const receiver = new SnapshotReceiver();
  const original = fixture();
  const first = receiver.receive(wire(publisher.publish(original)));
  assert.deepEqual(first, original);
  const firstFrozen = structuredClone(first);

  const next = structuredClone(original);
  next.tick += 2;
  next.serverTime += 100;
  // Model revision can remain constant throughout combat; stream sequence must still advance.
  next.enemies[0] = {
    ...next.enemies[0],
    x: 2.4,
    health: 80,
    burnTicks: 40,
    freezeTicks: 5,
    slowSourceId: next.towers[0].id,
    targetTowerId: next.towers[0].id,
    toX: null,
    toY: null,
  };
  next.towers[0].stats.damage = 10;
  next.towers[0].stats.auraSourceId = 'chime';
  next.groundEffects[0].remainingTicks = 18;
  next.combatEvents = [
    { id: 1, tick: next.tick, kind: 'splash', x: 2, y: 12, toX: 2, toY: 3, radius: 2 },
  ];
  next.progression[0].cards['quick-hands'] = 1;
  next.progression[0].storage.push({ id: 'item-1', itemId: 'bounty-banner' });
  next.progression[0].lastReward = { name: 'Quick hands', automatic: false };
  const frame = wire(publisher.publish(next));
  assert.equal(frame.kind, 'patch');
  if (frame.kind !== 'patch') throw new Error('Expected patch');
  assert.equal(Object.hasOwn(frame.changes, 'map'), false);
  assert.equal(frame.enemies?.updated.length, 1);
  assert.equal(Object.hasOwn(frame.enemies!.updated[0].changes, 'species'), false);
  const received = receiver.receive(frame);
  assert.deepEqual(received, next);
  assert.deepEqual(first, firstFrozen);
  const secondFrozen = structuredClone(received);

  const third = structuredClone(next);
  third.enemies = [third.enemies[3], { ...third.enemies[0], id: 'new-enemy' }, third.enemies[0]];
  third.enemies[2].burnTicks = 0;
  third.enemies[2].freezeTicks = 0;
  third.enemies[2].slowSourceId = null;
  third.enemies[2].targetTowerId = null;
  third.towers[0].stats.auraSourceId = null;
  third.groundEffects = [];
  third.combatEvents = [];
  assert.deepEqual(receiver.receive(wire(publisher.publish(third))), third);
  assert.deepEqual(received, secondFrozen);

  const rematch = fixture();
  rematch.matchId++;
  rematch.runSeed++;
  rematch.enemies = [];
  rematch.towers = [];
  rematch.groundEffects = [];
  assert.deepEqual(receiver.receive(wire(publisher.publish(rematch))), rematch);
});

test('missing, duplicate, stale and incompatible frames require a full recovery', () => {
  const publisher = new SnapshotPublisher();
  const receiver = new SnapshotReceiver();
  const state = fixture();
  const initial = publisher.publish(state);
  const second = publisher.publish({ ...state, tick: 2 });
  const third = publisher.publish({ ...state, tick: 4 });
  assert.equal(receiver.receive(wire(second)), null);
  assert.deepEqual(receiver.receive(wire(initial)), state);
  assert.equal(receiver.receive(wire(third)), null);
  assert.equal(receiver.receive({ ...second, protocolVersion: -1 }), null);
  assert.deepEqual(receiver.receive(wire(second)), { ...state, tick: 2 });
  assert.equal(receiver.receive(wire(second)), null);
  assert.deepEqual(receiver.receive(wire(publisher.full())), { ...state, tick: 4 });
  assert.equal(receiver.receive(wire(initial)), null);
  assert.equal(publisher.full().sequence, 3);
  receiver.reset();
  assert.equal(receiver.receive(wire(third)), null);
  assert.deepEqual(receiver.receive(wire(publisher.full())), { ...state, tick: 4 });
});

test('dense combat updates are much smaller and publisher owns its prior state', () => {
  const publisher = new SnapshotPublisher();
  assert.throws(() => publisher.full(), /Publish/);
  const state = fixture();
  publisher.publish(state);
  state.tick++;
  for (const enemy of state.enemies) enemy.y += 0.1;
  const patch = wire(publisher.publish(state));
  assert.equal(patch.kind, 'patch');
  const fullBytes = JSON.stringify(publisher.full()).length;
  assert.ok(JSON.stringify(patch).length < fullBytes * 0.3);
  const lateJoin = new SnapshotReceiver();
  assert.deepEqual(lateJoin.receive(wire(publisher.full())), state);
  const differentMap = structuredClone(state);
  differentMap.map.name = 'Changed map';
  const next = publisher.publish(differentMap);
  assert.equal(next.kind, 'patch');
  if (next.kind === 'patch') assert.deepEqual(next.changes.map, differentMap.map);
});
