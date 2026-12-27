import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROTOCOL_VERSION,
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  type Action,
  type RewardOffer,
} from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let sequence = 0;
const command = (
  model: LobbyModel,
  participantId: string,
  action: Action,
  id = `reward-${++sequence}`,
) => model.execute(participantId, { protocolVersion: PROTOCOL_VERSION, id, action });

function fixture(activeSeatCount: 1 | 2 = 2, seed = 41, bossWaves = [5], windHistory = false) {
  let now = 1000;
  const model = new LobbyModel('progression-room', {
    activeSeatCount,
    now: () => now,
    reservationMs: 100,
    simulation: {
      seed,
      waves: Array.from({ length: 6 }, (_, index) => ({
        count: 1,
        health: 1,
        speed: 1,
        spawnInterval: 0.1,
        reward: 20,
        ...(bossWaves.includes(index + 1) ? { boss: { health: 1, speed: 1, bounty: 10 } } : {}),
      })),
      towerDamage: 100,
      towerRange: 100,
      towerInterval: 0.05,
    },
  });
  const owner = model.join('Owner');
  const friend = model.join('Friend');
  const spectator = model.join('Spectator');
  if (activeSeatCount === 2)
    assert.equal(command(model, friend.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
  assert.equal(
    command(model, owner.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 2,
      y: 12,
    }).ok,
    true,
  );
  if (windHistory) {
    assert.equal(
      command(model, owner.participantId, {
        type: 'placeTower',
        towerType: 'wind-chime',
        x: 3,
        y: 12,
      }).ok,
      true,
    );
    const chime = model.snapshot().towers.find((tower) => tower.type === 'wind-chime')!;
    assert.equal(
      command(model, owner.participantId, { type: 'sellTower', towerId: chime.id }).ok,
      true,
    );
  }
  command(model, owner.participantId, { type: 'startMatch' });
  command(model, owner.participantId, { type: 'startWave' });
  const until = (predicate: () => boolean) => {
    for (let tick = 0; tick < 2000 && !predicate(); tick++) model.step();
    assert.ok(predicate(), 'Expected simulation state within fixed-step budget.');
  };
  until(() => model.snapshot().wave === 1 && model.snapshot().phase === 'betweenWaves');
  return {
    model,
    owner,
    friend,
    spectator,
    until,
    advanceClock: (ms: number) => {
      now += ms;
    },
  };
}

function choose(offer: RewardOffer): Extract<Action, { type: 'chooseReward' }> {
  return { type: 'chooseReward', offerId: offer.id, choiceId: offer.choices[0].id };
}

test('rarity choices cross the strict command adapter without accepting forged values', () => {
  for (let seed = 0; seed < 30; seed++) {
    const { model, owner } = fixture(1, seed);
    const offer = model.snapshot().progression[0].offer!;
    const rare = offer.choices.find(
      (choice) => choice.kind === 'card' && CARD_DEFINITIONS[choice.cardId].rarity !== 'common',
    );
    if (!rare || rare.kind !== 'card') continue;
    const action = { type: 'chooseReward' as const, offerId: offer.id, choiceId: rare.id };
    const rejected = model.execute(owner.participantId, {
      protocolVersion: PROTOCOL_VERSION,
      id: 'forged-rarity',
      action: { ...action, rarity: 'epic' },
    });
    assert.equal(rejected.ok, false);
    assert.deepEqual(model.snapshot().progression[0].offer, offer);
    assert.equal(command(model, owner.participantId, action).ok, true);
    assert.equal(model.snapshot().progression[0].cards[rare.cardId], 1);
    assert.equal(command(model, owner.participantId, action).ok, false);
    return;
  }
  assert.fail('Expected a non-common card in the deterministic seed fixtures.');
});

test('reward choices require current seat control, current offer, and one-time consumption', () => {
  const { model, owner, friend, spectator } = fixture();
  const before = model.snapshot();
  const offer = before.progression[0].offer!;
  assert.equal(offer.choices.length, 3);
  assert.equal(command(model, spectator.participantId, choose(offer)).code, 'SPECTATOR');
  assert.equal(command(model, friend.participantId, choose(offer)).ok, false);
  assert.deepEqual(model.snapshot().progression, before.progression);
  const response = command(model, owner.participantId, choose(offer), 'choose-once');
  assert.equal(response.ok, true);
  const chosen = model.snapshot();
  assert.equal(chosen.intermissionTicks, before.intermissionTicks);
  assert.equal(chosen.progression[0].offer, null);
  assert.deepEqual(chosen.progression[1], before.progression[1]);
  assert.deepEqual(command(model, owner.participantId, choose(offer), 'choose-once'), response);
  assert.deepEqual(model.snapshot().progression, chosen.progression);
  assert.equal(command(model, owner.participantId, choose(offer)).ok, false);
  assert.equal(
    command(
      model,
      owner.participantId,
      { ...choose(offer), type: 'chooseReward', choiceId: 'forged' },
      'choose-once',
    ).code,
    'ID_REUSED',
  );
});

test('forged reward payloads cannot mutate offers, stats, ownership, seed or deadline', () => {
  const { model, owner } = fixture();
  const before = model.snapshot();
  const valid = choose(before.progression[0].offer!);
  for (const action of [
    { ...valid, towerId: undefined },
    { ...valid, towerId: null },
    { ...valid, towerId: '../tower' },
    { ...valid, offerId: '' },
    { ...valid, choiceId: 1 },
    { ...valid, seatId: 1 },
    { ...valid, seed: 1 },
    { ...valid, deadline: Number.MAX_SAFE_INTEGER },
    { ...valid, bonuses: { damage: 1000 } },
    { ...valid, itemId: 'sunstone' },
    { ...valid, variantId: 'swift-watch' },
    { ...valid, builtTypes: ['wind-chime'] },
    { ...valid, paths: { 'dew-bell': 'wide-dew' } },
    { ...valid, abilities: { burnDamage: 1000 } },
  ]) {
    const result = model.execute(owner.participantId, {
      protocolVersion: PROTOCOL_VERSION,
      id: `forged-${++sequence}`,
      action,
    });
    assert.equal(result.code, 'INVALID_COMMAND');
  }
  assert.deepEqual(model.snapshot().progression, before.progression);
  assert.equal(model.snapshot().intermissionTicks, before.intermissionTicks);
  assert.equal(model.snapshot().runSeed, before.runSeed);
  assert.deepEqual(model.snapshot().towers, before.towers);
});

test('intermission freezes without controllers; resume and takeover inherit exact offers and timer', () => {
  const { model, owner, spectator, advanceClock } = fixture(1);
  for (let tick = 0; tick < 23; tick++) model.step();
  const before = model.snapshot();
  assert.equal(before.intermissionTicks, 177);
  model.disconnect(owner.participantId);
  for (let tick = 0; tick < 400; tick++) model.step();
  assert.equal(model.snapshot().paused, true);
  assert.equal(model.snapshot().intermissionTicks, 177);
  assert.deepEqual(model.snapshot().progression, before.progression);
  model.join('Owner', owner.resumeToken);
  assert.deepEqual(model.snapshot().progression, before.progression);
  model.step();
  assert.equal(model.snapshot().intermissionTicks, 176);
  model.disconnect(owner.participantId);
  advanceClock(100);
  model.sweep();
  assert.equal(command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 }).ok, true);
  const inherited = model.snapshot();
  assert.equal(inherited.intermissionTicks, 176);
  assert.deepEqual(inherited.progression, before.progression);
  assert.throws(() => model.join('Owner', owner.resumeToken), /expired/);
  const action = choose(inherited.progression[0].offer!);
  assert.equal(command(model, owner.participantId, action).code, 'NOT_CONNECTED');
  assert.equal(command(model, spectator.participantId, action).ok, true);
});

test('offers remain through the next wave, resolve at its end and reject late rewards', () => {
  const { model, owner, friend, until } = fixture();
  const offer = model.snapshot().progression[1].offer!;
  model.disconnect(friend.participantId);
  for (let tick = 0; tick < 199; tick++) model.step();
  assert.equal(model.snapshot().wave, 1);
  assert.equal(model.snapshot().intermissionTicks, 1);
  assert.equal(command(model, owner.participantId, { type: 'startWave' }).ok, false);
  model.step();
  assert.equal(model.snapshot().wave, 2);
  assert.equal(model.snapshot().phase, 'wave');
  assert.deepEqual(model.snapshot().progression[1].offer, offer);
  assert.equal(offer.expiresAfterWave, 2);
  const ownOffer = model.snapshot().progression[0].offer!;
  assert.equal(command(model, owner.participantId, choose(ownOffer)).ok, true);
  assert.equal(model.snapshot().phase, 'wave');
  until(() => model.snapshot().wave === 2 && model.snapshot().phase === 'betweenWaves');
  assert.equal(model.snapshot().progression[1].lastReward?.automatic, true);
  model.join('Friend', friend.resumeToken);
  const before = model.snapshot().progression;
  assert.equal(command(model, friend.participantId, choose(offer)).ok, false);
  assert.deepEqual(model.snapshot().progression, before);
});

test('stored items reject forged, foreign, occupied and replayed equip requests; sale preserves identity', () => {
  const { model, owner, friend, spectator, until } = fixture(2, 41, [4, 5]);
  until(() => model.snapshot().wave === 4 && model.snapshot().phase === 'betweenWaves');
  const firstOffer = model.snapshot().progression[0].offer!;
  const firstItem = firstOffer.choices.find((choice) => choice.kind === 'item')!;
  const firstTower = model.snapshot().towers[0];
  assert.equal(
    command(model, owner.participantId, {
      type: 'chooseReward',
      offerId: firstOffer.id,
      choiceId: firstItem.id,
      towerId: firstTower.id,
    }).ok,
    true,
  );
  const itemInstance = model.snapshot().towers[0].itemInstanceId!;
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const secondOffer = model.snapshot().progression[0].offer!;
  const secondItem = secondOffer.choices.find((choice) => choice.kind === 'item')!;
  assert.equal(
    command(model, owner.participantId, {
      type: 'chooseReward',
      offerId: secondOffer.id,
      choiceId: secondItem.id,
    }).ok,
    true,
  );
  command(model, friend.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 });
  const foreignTower = model.snapshot().towers.find((tower) => tower.seatId === 1)!;
  const stored = model.snapshot().progression[0].storage[0];
  const equip: Action = { type: 'equipItem', itemId: stored.id, towerId: firstTower.id };
  const before = model.snapshot();
  assert.equal(command(model, spectator.participantId, equip).code, 'SPECTATOR');
  assert.equal(command(model, friend.participantId, equip).ok, false);
  assert.equal(command(model, owner.participantId, equip).ok, false);
  assert.equal(
    command(model, owner.participantId, { ...equip, towerId: foreignTower.id }).ok,
    false,
  );
  assert.equal(
    command(model, owner.participantId, { ...equip, itemId: 'made-up-instance' }).ok,
    false,
  );
  for (const action of [
    { ...equip, seatId: 1 },
    { ...equip, bonuses: { health: 999 } },
    { ...equip, itemId: null },
    { ...equip, towerId: undefined },
    { type: 'equipItem', itemId: stored.id },
    { ...equip, deadline: 9999 },
  ]) {
    assert.equal(
      model.execute(owner.participantId, {
        protocolVersion: PROTOCOL_VERSION,
        id: `invalid-equip-${++sequence}`,
        action,
      }).code,
      'INVALID_COMMAND',
    );
  }
  assert.deepEqual(model.snapshot().progression, before.progression);
  assert.deepEqual(model.snapshot().towers, before.towers);
  const upgradedStats = before.towers.find((tower) => tower.id === firstTower.id)!.stats;
  command(model, owner.participantId, { type: 'sellTower', towerId: firstTower.id });
  assert.ok(model.snapshot().progression[0].storage.some((item) => item.id === itemInstance));
  command(model, owner.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
  const rebuilt = model.snapshot().towers.find((tower) => tower.seatId === 0)!;
  assert.equal(rebuilt.item, null);
  const restore: Action = { type: 'equipItem', itemId: itemInstance, towerId: rebuilt.id };
  assert.equal(command(model, owner.participantId, restore, 'restore-item').ok, true);
  const restored = model.snapshot();
  assert.equal(
    restored.towers.find((tower) => tower.id === rebuilt.id)!.itemInstanceId,
    itemInstance,
  );
  assert.deepEqual(restored.towers.find((tower) => tower.id === rebuilt.id)!.stats, upgradedStats);
  assert.equal(restored.progression[0].storage.length, 1);
  assert.equal(command(model, owner.participantId, restore, 'restore-item').ok, true);
  assert.equal(command(model, owner.participantId, restore).ok, false);
  assert.deepEqual(model.snapshot().progression, restored.progression);
});

test('seeded offers survive controller replacement and replay without rerolling', () => {
  const a = fixture(1, 12345);
  const b = fixture(1, 12345);
  assert.deepEqual(a.model.snapshot().progression, b.model.snapshot().progression);
  assert.equal(a.model.snapshot().runSeed, 12345);
  const before = a.model.snapshot().progression;
  command(a.model, a.owner.participantId, { type: 'releaseSeat' });
  command(a.model, a.spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(a.model.snapshot().progression, before);
  assert.equal(command(a.model, a.owner.participantId, choose(before[0].offer!)).code, 'SPECTATOR');
});

test('active-wave offers survive pause, resume and takeover without a new deadline', () => {
  const { model, owner, spectator } = fixture(1);
  const offer = model.snapshot().progression[0].offer!;
  for (let tick = 0; tick < 200; tick++) model.step();
  assert.equal(model.snapshot().phase, 'wave');
  assert.equal(model.snapshot().wave, 2);
  const active = model.snapshot();
  assert.deepEqual(active.progression[0].offer, offer);
  model.disconnect(owner.participantId);
  for (let tick = 0; tick < 300; tick++) model.step();
  assert.equal(model.snapshot().tick, active.tick);
  assert.deepEqual(model.snapshot().progression, active.progression);
  model.join('Owner', owner.resumeToken);
  assert.deepEqual(model.snapshot().progression, active.progression);
  command(model, owner.participantId, { type: 'releaseSeat' });
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(model.snapshot().progression, active.progression);
  assert.equal(command(model, spectator.participantId, choose(offer)).ok, true);
  assert.equal(model.snapshot().wave, 2);
  assert.equal(model.snapshot().phase, 'wave');
});

test('boss items reject foreign targets, equip once and survive seat takeover', () => {
  const { model, owner, friend, spectator, until } = fixture();
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const offer = model.snapshot().progression[0].offer!;
  assert.equal(offer.kind, 'boss');
  const item = offer.choices.find((choice) => choice.kind === 'item')!;
  assert.ok(item);
  command(model, friend.participantId, {
    type: 'placeTower',
    towerType: 'watchtower',
    x: 2,
    y: 3,
  });
  const ownTower = model.snapshot().towers.find((tower) => tower.seatId === 0)!;
  const foreignTower = model.snapshot().towers.find((tower) => tower.seatId === 1)!;
  const action: Action = { type: 'chooseReward', offerId: offer.id, choiceId: item.id };
  assert.equal(
    command(model, owner.participantId, { ...action, towerId: foreignTower.id }).ok,
    false,
  );
  assert.ok(model.snapshot().progression[0].offer);
  assert.equal(
    command(model, owner.participantId, { ...action, towerId: ownTower.id }, 'equip-once').ok,
    true,
  );
  const equipped = model.snapshot();
  assert.equal(
    equipped.towers.find((tower) => tower.id === ownTower.id)!.item,
    item.kind === 'item' ? item.itemId : null,
  );
  assert.equal(equipped.towers.find((tower) => tower.id === foreignTower.id)!.item, null);
  command(model, owner.participantId, { ...action, towerId: ownTower.id }, 'equip-once');
  assert.deepEqual(model.snapshot().towers, equipped.towers);
  command(model, owner.participantId, { type: 'releaseSeat' });
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(model.snapshot().towers, equipped.towers);
  assert.deepEqual(model.snapshot().progression, equipped.progression);
  assert.equal(command(model, owner.participantId, action).code, 'SPECTATOR');
});

test('tower path locks survive resume and takeover and clear on rematch', () => {
  const { model, owner, spectator, until } = fixture(1, 41, [5], true);
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const offer = model.snapshot().progression[0].offer!;
  const variant = offer.choices.find((choice) => choice.kind === 'variant');
  assert.ok(variant && variant.kind === 'variant');
  const action: Action = { type: 'chooseReward', offerId: offer.id, choiceId: variant.id };
  assert.equal(command(model, owner.participantId, action).ok, true);
  const scope = VARIANT_DEFINITIONS[variant.variantId].scope;
  const progression = model.snapshot().progression;
  assert.equal(progression[0].paths[scope], variant.variantId);
  model.disconnect(owner.participantId);
  model.join('Owner', owner.resumeToken);
  assert.deepEqual(model.snapshot().progression, progression);
  command(model, owner.participantId, { type: 'releaseSeat' });
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(model.snapshot().progression, progression);
  assert.equal(command(model, spectator.participantId, action).ok, false);
  until(() => model.snapshot().phase === 'victory');
  assert.equal(command(model, spectator.participantId, { type: 'resetMatch' }).ok, true);
  const reset = model.snapshot();
  assert.deepEqual(reset.progression[0].paths, {});
  assert.deepEqual(reset.progression[0].cards, {});
  assert.deepEqual(reset.progression[0].storage, []);
  assert.deepEqual(reset.progression[0].builtTypes, []);
  assert.equal(reset.progression[0].offer, null);
  assert.equal(reset.seats[0].controllerId, spectator.participantId);
});

test('evolution build history belongs to its seat and survives sale and controller takeover', () => {
  const { model, owner, friend, spectator, until } = fixture(2, 41, [4, 5]);
  assert.equal(
    command(model, friend.participantId, {
      type: 'placeTower',
      towerType: 'wind-chime',
      x: 2,
      y: 3,
    }).ok,
    true,
  );
  assert.deepEqual(model.snapshot().progression[0].builtTypes, ['watchtower']);
  assert.deepEqual(model.snapshot().progression[1].builtTypes, ['wind-chime']);
  assert.equal(
    command(model, owner.participantId, {
      type: 'placeTower',
      towerType: 'wind-chime',
      x: 3,
      y: 3,
    }).ok,
    false,
  );
  assert.deepEqual(
    model.snapshot().progression[0].builtTypes,
    ['watchtower'],
    'Rejected placement must not establish a prerequisite.',
  );
  until(() => model.snapshot().wave === 4 && model.snapshot().phase === 'betweenWaves');
  assert.ok(
    model.snapshot().progression[0].offer!.choices.every((choice) => choice.kind !== 'variant'),
    "Another seat's chime must not unlock an own Watchtower evolution.",
  );
  const before = model.snapshot().progression;
  for (const action of [
    { type: 'placeTower', towerType: 'wind-chime', x: 3, y: 12, builtTypes: ['wind-chime'] },
    { type: 'placeTower', towerType: 'wind-chime', x: 3, y: 12, seatId: 1 },
    { type: 'unlockEvolution', variantId: 'swift-watch' },
  ]) {
    assert.equal(
      model.execute(owner.participantId, {
        protocolVersion: PROTOCOL_VERSION,
        id: `forged-history-${++sequence}`,
        action,
      }).code,
      'INVALID_COMMAND',
    );
  }
  assert.deepEqual(model.snapshot().progression, before);
  assert.equal(
    command(model, owner.participantId, {
      type: 'placeTower',
      towerType: 'wind-chime',
      x: 3,
      y: 12,
    }).ok,
    true,
  );
  const chime = model
    .snapshot()
    .towers.find((tower) => tower.seatId === 0 && tower.type === 'wind-chime')!;
  assert.equal(
    command(model, owner.participantId, { type: 'sellTower', towerId: chime.id }).ok,
    true,
  );
  assert.deepEqual(model.snapshot().progression[0].builtTypes, ['watchtower', 'wind-chime']);
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const offer = model.snapshot().progression[0].offer!;
  const evolution = offer.choices.find(
    (choice) => choice.kind === 'variant' && choice.variantId === 'swift-watch',
  );
  assert.ok(evolution, 'A successfully built and sold own chime unlocks Rapid Fire.');
  const inherited = model.snapshot().progression;
  command(model, owner.participantId, { type: 'releaseSeat' });
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(model.snapshot().progression, inherited);
  assert.equal(
    command(model, owner.participantId, {
      type: 'chooseReward',
      offerId: offer.id,
      choiceId: evolution.id,
    }).code,
    'SPECTATOR',
  );
  assert.equal(
    command(model, spectator.participantId, {
      type: 'chooseReward',
      offerId: offer.id,
      choiceId: evolution.id,
    }).ok,
    true,
  );
  assert.equal(model.snapshot().progression[0].paths.watchtower, 'swift-watch');
  assert.deepEqual(model.snapshot().progression[1], inherited[1]);
});

test('boss item goes to storage, survives takeover and requires an explicit equip command', () => {
  const { model, owner, spectator, until } = fixture(1);
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const offer = model.snapshot().progression[0].offer!;
  const item = offer.choices.find((choice) => choice.kind === 'item');
  assert.ok(item && item.kind === 'item');
  const action: Action = { type: 'chooseReward', offerId: offer.id, choiceId: item.id };
  assert.equal(command(model, owner.participantId, action).ok, true);
  command(model, owner.participantId, {
    type: 'sellTower',
    towerId: model.snapshot().towers[0].id,
  });
  const stored = model.snapshot().progression[0].storage[0];
  assert.equal(stored.itemId, item.itemId);
  command(model, owner.participantId, { type: 'releaseSeat' });
  command(model, spectator.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(model.snapshot().progression[0].storage, [stored]);
  command(model, spectator.participantId, {
    type: 'placeTower',
    towerType: 'watchtower',
    x: 2,
    y: 12,
  });
  assert.equal(model.snapshot().towers[0].item, null);
  const equip: Action = {
    type: 'equipItem',
    itemId: stored.id,
    towerId: model.snapshot().towers[0].id,
  };
  assert.equal(command(model, owner.participantId, equip).code, 'SPECTATOR');
  assert.equal(command(model, spectator.participantId, equip, 'storage-once').ok, true);
  assert.equal(model.snapshot().towers[0].item, item.itemId);
  assert.equal(model.snapshot().towers[0].itemInstanceId, stored.id);
  assert.deepEqual(model.snapshot().progression[0].storage, []);
  assert.equal(command(model, spectator.participantId, equip, 'storage-once').ok, true);
  assert.equal(command(model, spectator.participantId, equip).ok, false);
  assert.equal(command(model, spectator.participantId, action).ok, false);
});

test('an incompatible support target cannot consume a stored attack item', () => {
  const { model, owner, until } = fixture(1, 41);
  until(() => model.snapshot().wave === 5 && model.snapshot().phase === 'betweenWaves');
  const offer = model.snapshot().progression[0].offer!;
  const item = offer.choices.find(
    (choice) => choice.kind === 'item' && ITEM_DEFINITIONS[choice.itemId].scope === 'attack',
  );
  assert.ok(item);
  assert.equal(
    command(model, owner.participantId, {
      type: 'chooseReward',
      offerId: offer.id,
      choiceId: item.id,
    }).ok,
    true,
  );
  command(model, owner.participantId, { type: 'placeTower', towerType: 'dew-bell', x: 3, y: 12 });
  const support = model.snapshot().towers.find((tower) => tower.type === 'dew-bell')!;
  const stored = model.snapshot().progression[0].storage[0];
  assert.equal(
    command(model, owner.participantId, {
      type: 'equipItem',
      itemId: stored.id,
      towerId: support.id,
    }).ok,
    false,
  );
  assert.deepEqual(model.snapshot().progression[0].storage, [stored]);
  assert.equal(model.snapshot().towers.find((tower) => tower.id === support.id)!.item, null);
});
