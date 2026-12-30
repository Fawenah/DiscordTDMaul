import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  SnapshotPublisher,
  SnapshotReceiver,
  getTowerBuildCost,
  getTowerUpgradeTotalCost,
  type Action,
} from '@woodland/contracts';
import { LobbyModel, parseCommand } from '../src/model.ts';

let serial = 0;
const command = (action: Action, id = `upgrade-${++serial}`) => ({
  protocolVersion: PROTOCOL_VERSION,
  id,
  action,
});
const execute = (model: LobbyModel, player: string, action: Action, id?: string) =>
  model.execute(player, command(action, id));

test('upgrade intentions reject forged fields, unsupported types and unsafe levels', () => {
  for (const action of [
    { type: 'upgradeMonsters' },
    { type: 'upgradeTowerType', towerType: 'watchtower', level: 2 },
  ] as const) {
    assert.ok(parseCommand(command(action)));
    for (const extra of [
      { cost: 0 },
      { income: 1000 },
      { seatId: 1 },
      { stats: { damage: 10000 } },
    ])
      assert.equal(parseCommand({ ...command(action), action: { ...action, ...extra } }), null);
  }
  for (const level of [0, 1, 2.1, 21, Infinity, '2', null])
    assert.equal(
      parseCommand({
        ...command({ type: 'upgradeMonsters' }),
        action: { type: 'upgradeTowerType', towerType: 'watchtower', level },
      }),
      null,
    );
  for (const towerType of ['wall', 'constructor', '__proto__', 'unknown'])
    assert.equal(
      parseCommand({
        ...command({ type: 'upgradeMonsters' }),
        action: { type: 'upgradeTowerType', towerType, level: 2 },
      }),
      null,
    );
});

test('bulk upgrades enforce seat control, charge once and survive resume/takeover and state patches', () => {
  const model = new LobbyModel('bulk-upgrades', {
    activeSeatCount: 2,
    now: () => 1000,
    simulation: { startingGold: 10000 },
  });
  const host = model.join('Host'),
    guest = model.join('Guest');
  const action: Action = { type: 'upgradeTowerType', towerType: 'watchtower', level: 3 };
  assert.equal(execute(model, guest.participantId, action).code, 'SPECTATOR');
  for (const x of [2, 3])
    assert.equal(
      execute(model, host.participantId, { type: 'placeTower', towerType: 'watchtower', x, y: 12 })
        .ok,
      true,
    );
  const before = model.snapshot(),
    publisher = new SnapshotPublisher(),
    receiver = new SnapshotReceiver();
  assert.deepEqual(receiver.receive(publisher.publish(before)), before);
  const first = execute(model, host.participantId, action, 'bulk-once');
  assert.equal(first.ok, true);
  assert.deepEqual(execute(model, host.participantId, action, 'bulk-once'), first);
  const state = model.snapshot();
  assert.equal(
    state.seats[0].gold,
    before.seats[0].gold - 2 * getTowerUpgradeTotalCost('watchtower', 1, 3)!,
  );
  assert.ok(state.towers.every((t) => t.level === 3));
  assert.deepEqual(state.progression[1].minimumTowerLevels, {});
  assert.deepEqual(receiver.receive(publisher.publish(state)), state);
  model.disconnect(host.participantId);
  const resumed = model.join('Again', host.resumeToken);
  assert.equal(resumed.participantId, host.participantId);
  assert.equal(model.snapshot().progression[0].minimumTowerLevels.watchtower, 3);
  execute(model, host.participantId, { type: 'releaseSeat' });
  execute(model, guest.participantId, { type: 'claimSeat', seatId: 0 });
  assert.equal(
    execute(model, host.participantId, {
      type: 'upgradeTowerType',
      towerType: 'watchtower',
      level: 4,
    }).code,
    'SPECTATOR',
  );
  const money = model.snapshot().seats[0].gold;
  assert.equal(
    execute(model, guest.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 4,
      y: 12,
    }).ok,
    true,
  );
  assert.equal(model.snapshot().towers.at(-1)!.level, 3);
  assert.equal(model.snapshot().seats[0].gold, money - getTowerBuildCost('watchtower', 3));
});

test('monster upgrades charge once, preserve existing sends and replicate sender level/cooldown resets', () => {
  const model = new LobbyModel('monster-upgrades', {
    mapId: 'village-wars',
    activeSeatCount: 2,
    now: () => 1000,
    simulation: { startingGold: 10000 },
  });
  const host = model.join('Host'),
    guest = model.join('Guest');
  assert.equal(execute(model, guest.participantId, { type: 'upgradeMonsters' }).code, 'SPECTATOR');
  assert.equal(
    execute(model, host.participantId, { type: 'upgradeMonsters' }).code,
    'INVALID_PHASE',
  );
  execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 });
  execute(model, host.participantId, { type: 'startMatch' });
  execute(model, host.participantId, { type: 'sendMonster', monsterType: 'meadow-warden' });
  const old = model.snapshot().enemies[0],
    before = model.snapshot();
  const publisher = new SnapshotPublisher(),
    receiver = new SnapshotReceiver();
  receiver.receive(publisher.publish(before));
  const result = execute(model, host.participantId, { type: 'upgradeMonsters' }, 'monsters-once');
  assert.equal(result.ok, true);
  assert.deepEqual(
    execute(model, host.participantId, { type: 'upgradeMonsters' }, 'monsters-once'),
    result,
  );
  const after = model.snapshot();
  assert.equal(after.seats[0].gold, before.seats[0].gold - 1000);
  assert.equal(after.villageWars!.seats[0].income, before.villageWars!.seats[0].income);
  assert.equal(after.villageWars!.seats[0].monsterLevel, 2);
  assert.equal(after.villageWars!.seats[0].bossCooldownTicks, 0);
  assert.equal(after.villageWars!.seats[0].bossSendsAtLevel, 0);
  assert.deepEqual(after.enemies[0], old);
  assert.deepEqual(receiver.receive(publisher.publish(after)), after);
  model.step();
  model.step();
  execute(model, host.participantId, { type: 'sendMonster', monsterType: 'meadow-warden' });
  assert.equal(model.snapshot().enemies.at(-1)!.monsterLevel, 2);
  const wire = JSON.parse(JSON.stringify(publisher.publish(model.snapshot())));
  assert.deepEqual(receiver.receive(wire), model.snapshot());
  model.disconnect(host.participantId);
  model.join('Host resumes', host.resumeToken);
  assert.equal(model.snapshot().villageWars!.seats[0].monsterLevel, 2);
  execute(model, host.participantId, { type: 'releaseSeat' });
  execute(model, guest.participantId, { type: 'releaseSeat' });
  execute(model, guest.participantId, { type: 'claimSeat', seatId: 0 });
  assert.equal(model.snapshot().villageWars!.seats[0].monsterLevel, 2);
});

test('unaffordable upgrade intentions leave resources, minimums and monster progression unchanged', () => {
  const model = new LobbyModel('poor-upgrades', {
    mapId: 'village-wars',
    activeSeatCount: 1,
    simulation: { startingGold: getTowerBuildCost('watchtower') },
  });
  const host = model.join('Host');
  execute(model, host.participantId, { type: 'placeTower', towerType: 'watchtower', x: 1, y: 3 });
  execute(model, host.participantId, { type: 'startMatch' });
  const before = model.snapshot();
  assert.equal(
    execute(model, host.participantId, { type: 'upgradeMonsters' }).code,
    'INSUFFICIENT_GOLD',
  );
  assert.equal(
    execute(model, host.participantId, {
      type: 'upgradeTowerType',
      towerType: 'watchtower',
      level: 2,
    }).code,
    'INSUFFICIENT_GOLD',
  );
  const after = model.snapshot();
  assert.deepEqual(after.seats, before.seats);
  assert.deepEqual(after.towers, before.towers);
  assert.deepEqual(after.progression, before.progression);
  assert.deepEqual(after.villageWars, before.villageWars);
});
