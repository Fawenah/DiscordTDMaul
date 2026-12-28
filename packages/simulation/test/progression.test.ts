import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  type GameMap,
  type Tile,
  type TowerType,
  type CardId,
  type ItemId,
  type VariantId,
  type RewardChoice,
} from '@woodland/contracts';
import {
  GameSimulation,
  DEFAULT_WAVES,
  starterMap,
  type SimulationOptions,
  type WaveDefinition,
} from '../src/index.ts';

const tiles: Tile[] = [];
for (let y = 1; y < 12; y++)
  for (let x = 1; x < 8; x++)
    if (!(x === 4 && (y === 1 || y === 11)) && !(x === 5 && y === 5)) tiles.push([x, y]);
const map: GameMap = {
  schemaVersion: 1,
  id: 'progression',
  name: 'Progression ground',
  width: 9,
  height: 13,
  terrainRows: ['#########', ...Array<string>(11).fill('#.......#'), '#########'],
  supportedPlayerCounts: [1, 2],
  buildZones: [
    { seatId: 0, tiles },
    { seatId: 1, tiles: [[5, 5]] },
  ],
  spawns: [{ id: 'spawn', tile: [4, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [4, 11] }],
};
const walker: WaveDefinition = { count: 1, health: 1, speed: 20, spawnInterval: 0.05, reward: 20 };
const boss: WaveDefinition = {
  ...walker,
  boss: { health: 1, speed: 20, bounty: 20, leakDamage: 3 },
};
function create(options: SimulationOptions = {}, capacity: 1 | 2 = 1) {
  return new GameSimulation(map, capacity, {
    startingGold: 10000,
    startingLives: 10000,
    towerDamage: 0,
    waves: [walker, { ...walker, speed: 1 }],
    ...options,
  });
}
function advance(g: GameSimulation, ticks: number) {
  for (let i = 0; i < ticks; i++) g.step();
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  limit = 10000,
) {
  for (let i = 0; i < limit; i++) {
    const state = g.getState();
    assert.equal(state.simulationError, null);
    if (predicate(state)) return state;
    g.step();
  }
  assert.fail('Timed out waiting for simulation state.');
}
function begin(g: GameSimulation) {
  assert.equal(g.startMatch().ok, true);
  assert.equal(g.startWave().ok, true);
}
function firstOffer(g: GameSimulation) {
  begin(g);
  return until(g, (s) => s.intermissionTicks === 200);
}
function findChoice(
  kind: 'card' | 'item' | 'variant',
  id: string,
  options: SimulationOptions = {},
  capacity: 1 | 2 = 1,
) {
  const scope =
    kind === 'card'
      ? CARD_DEFINITIONS[id as CardId].scope
      : kind === 'item'
        ? ITEM_DEFINITIONS[id as ItemId].scope
        : VARIANT_DEFINITIONS[id as VariantId].scope;
  for (let seed = 0; seed < 500; seed++) {
    const g = create({ ...options, seed }, capacity);
    if (scope !== 'all') g.placeTower(0, 1, 2, scope === 'attack' ? 'watchtower' : scope);
    if (kind === 'variant' && id === 'swift-watch') {
      g.placeTower(0, 7, 9, 'wind-chime');
      g.sellTower(0, g.getState().towers.find((t) => t.type === 'wind-chime')!.id);
    }
    const state = firstOffer(g);
    const choice = state.progression[0].offer!.choices.find((c) => c.kind === kind && c.id === id);
    if (choice) return { g, state, choice };
  }
  assert.fail(`Could not find ${id} in seeded offers.`);
}
function choose(g: GameSimulation, choice: RewardChoice, seatId = 0, towerId?: string) {
  const offer = g.getState().progression[seatId].offer!;
  return g.chooseReward(seatId, offer.id, choice.id, towerId);
}

test('200-step intermission starts the next wave while its reward stays selectable through that wave', () => {
  const g = create();
  const state = firstOffer(g);
  const offer = state.progression[0].offer!;
  assert.equal(offer.expiresAfterWave, 2);
  assert.equal(g.startWave().ok, false);
  advance(g, 37);
  assert.equal(g.getState().intermissionTicks, 163);
  advance(g, 162);
  assert.equal(g.getState().phase, 'betweenWaves');
  assert.equal(g.getState().intermissionTicks, 1);
  advance(g, 1);
  assert.equal(g.getState().wave, 2);
  assert.equal(g.getState().phase, 'wave');
  assert.deepEqual(g.getState().progression[0].offer, offer);
  assert.equal(g.getState().progression[0].lastReward, null);
  advance(g, 10);
  assert.equal(choose(g, offer.choices[0]).ok, true);
  assert.equal(g.getState().intermissionTicks, 0);
  assert.equal(g.chooseReward(0, offer.id, offer.choices[0].id).ok, false);
  const final = until(g, (s) => s.phase === 'victory');
  assert.equal(final.progression[0].offer, null);
  assert.equal(final.progression[0].lastReward?.automatic, false);
});

test('selecting during the break neither resets nor shortens its countdown', () => {
  const g = create();
  firstOffer(g);
  advance(g, 47);
  assert.equal(choose(g, g.getState().progression[0].offer!.choices[0]).ok, true);
  assert.equal(g.getState().intermissionTicks, 153);
  advance(g, 152);
  assert.equal(g.getState().wave, 1);
  advance(g, 1);
  assert.equal(g.getState().wave, 2);
});

test('unresolved choices use deterministic random selection at the following wave end, including final victory', () => {
  let differentFromFirst = false;
  for (let seed = 0; seed < 24; seed++) {
    const a = create({ seed, waves: [walker, walker] }),
      b = create({ seed, waves: [walker, walker] });
    const offered = firstOffer(a);
    firstOffer(b);
    const offer = offered.progression[0].offer!;
    advance(a, 200);
    assert.equal(a.getState().progression[0].lastReward, null);
    assert.ok(a.getState().progression[0].offer);
    const final = until(a, (s) => s.phase === 'victory');
    const other = until(b, (s) => s.phase === 'victory');
    assert.deepEqual(final.progression, other.progression);
    assert.equal(final.progression[0].offer, null);
    assert.equal(final.progression[0].lastReward?.automatic, true);
    assert.equal(
      Object.values(final.progression[0].cards).reduce((sum, n) => sum + n!, 0),
      1,
    );
    const selected = offer.choices.find(
      (c) => c.kind === 'card' && final.progression[0].cards[c.cardId] === 1,
    )!;
    assert.ok(selected);
    if (selected.id !== offer.choices[0].id) differentFromFirst = true;
    assert.equal(a.chooseReward(0, offer.id, selected.id).ok, false);
  }
  assert.ok(
    differentFromFirst,
    'Fallback must select randomly rather than always selecting the first displayed choice.',
  );
});

test('the next wave end resolves the old draft before dealing a fresh one; defeat also resolves an open draft', () => {
  const g = create({ waves: [walker, walker, walker] });
  const first = firstOffer(g).progression[0].offer!;
  const second = until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
  assert.equal(second.progression[0].lastReward?.automatic, true);
  assert.equal(second.progression[0].offer!.wave, 2);
  assert.notEqual(second.progression[0].offer!.id, first.id);
  const doomed = create({ startingLives: 2, waves: [walker, walker] });
  firstOffer(doomed);
  const dead = until(doomed, (s) => s.phase === 'defeat');
  assert.equal(dead.progression[0].offer, null);
  assert.equal(dead.progression[0].lastReward?.automatic, true);
});

test('seeded offers are seat-independent and detached; rematch resets cards, storage, paths and seed', () => {
  const a = create({ seed: 77 }, 2),
    b = create({ seed: 77 }, 2);
  const sa = firstOffer(a),
    sb = firstOffer(b);
  assert.deepEqual(sa.progression, sb.progression);
  sa.progression[0].offer!.choices.length = 0;
  sa.progression[0].storage.push({ id: 'fake', itemId: 'wide-lens' });
  assert.equal(a.getState().progression[0].offer!.choices.length, 3);
  assert.deepEqual(a.getState().progression[0].storage, []);
  const other = structuredClone(a.getState().progression[1]);
  choose(a, a.getState().progression[0].offer!.choices[0]);
  assert.deepEqual(a.getState().progression[1], other);
  until(a, (s) => s.phase === 'victory');
  assert.equal(a.reset().ok, true);
  const reset = a.getState();
  assert.notEqual(reset.runSeed, sb.runSeed);
  assert.equal(reset.intermissionTicks, 0);
  assert.ok(
    reset.progression.every(
      (s) =>
        s.offer === null &&
        Object.keys(s.cards).length === 0 &&
        Object.keys(s.paths).length === 0 &&
        s.storage.length === 0,
    ),
  );
});

test('empty seats receive three generic cards/items; scoped rewards require current own matching towers', () => {
  for (let seed = 0; seed < 16; seed++) {
    const g = create({ seed });
    const state = firstOffer(g);
    assert.equal(state.progression[0].offer!.choices.length, 3);
    assert.ok(
      state.progression[0].offer!.choices.every(
        (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].scope === 'all',
      ),
    );
    const noTowers = create({ seed, waves: [boss, walker] });
    const bossState = firstOffer(noTowers);
    assert.equal(bossState.progression[0].offer!.choices.length, 3);
    assert.ok(
      bossState.progression[0].offer!.choices.every(
        (c) => c.kind === 'item' && ITEM_DEFINITIONS[c.itemId].scope === 'all',
      ),
    );
    const onlyDew = create({ seed }, 2);
    onlyDew.placeTower(0, 1, 2, 'dew-bell');
    onlyDew.placeTower(1, 5, 5);
    const supports = firstOffer(onlyDew);
    assert.ok(
      supports.progression[0].offer!.choices.every(
        (c) => c.kind === 'card' && ['all', 'dew-bell'].includes(CARD_DEFINITIONS[c.cardId].scope),
      ),
    );
    const mixed = create({ seed, waves: [boss, walker] });
    mixed.placeTower(0, 1, 2, 'dew-bell');
    const mixedState = firstOffer(mixed);
    assert.ok(mixedState.progression[0].offer!.choices.some((c) => c.kind === 'variant'));
    assert.ok(
      mixedState.progression[0].offer!.choices.every((c) =>
        c.kind === 'variant'
          ? VARIANT_DEFINITIONS[c.variantId].scope === 'dew-bell'
          : c.kind === 'item' && ITEM_DEFINITIONS[c.itemId].scope === 'all',
      ),
    );
  }
});

test('selling the last relevant tower refreshes only ineligible choices, filling with usable generic rewards', () => {
  const { g, state, choice } = findChoice('card', 'watchful-craft');
  const offer = state.progression[0].offer!;
  const retained = offer.choices.filter(
    (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].scope === 'all',
  );
  g.sellTower(0, state.towers[0].id);
  const next = g.getState().progression[0].offer!;
  assert.equal(next.id, offer.id);
  assert.equal(next.expiresAfterWave, offer.expiresAfterWave);
  assert.equal(next.choices.length, 3);
  assert.ok(
    next.choices.every((c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].scope === 'all'),
  );
  assert.ok(retained.every((c) => next.choices.some((n) => n.id === c.id)));
  assert.equal(g.chooseReward(0, offer.id, choice.id).ok, false);
  const variant = findChoice('variant', 'swift-watch', { waves: [boss, walker] });
  variant.g.sellTower(0, variant.state.towers[0].id);
  assert.ok(
    variant.g
      .getState()
      .progression[0].offer!.choices.every(
        (c) => c.kind === 'item' && ITEM_DEFINITIONS[c.itemId].scope === 'all',
      ),
  );
  assert.equal(choose(variant.g, variant.choice).ok, false);
});

test('card modifiers affect only the choosing seat and apply to existing and future eligible towers', () => {
  const { g, choice } = findChoice('card', 'stout-ammunition', {}, 2);
  g.placeTower(1, 5, 5);
  g.placeTower(0, 2, 5, 'stone-lobber');
  const before = g.getState();
  assert.equal(choose(g, choice).ok, true);
  g.placeTower(0, 2, 6, 'stone-lobber');
  const after = g.getState();
  assert.equal(
    after.towers.find((t) => t.seatId === 1)!.stats.damage,
    before.towers.find((t) => t.seatId === 1)!.stats.damage,
  );
  assert.ok(
    after.towers
      .filter((t) => t.type === 'stone-lobber')
      .every(
        (t) =>
          Math.abs(
            t.stats.damage -
              TOWER_DEFINITIONS['stone-lobber'].damage *
                (1 + CARD_DEFINITIONS['stout-ammunition'].bonuses.damage!),
          ) < 1e-9,
      ),
  );
  assert.deepEqual(after.progression[1].cards, {});
});

test('boss wave mixes walkers with one boss, pays individual bounties, and waits for every spawn', () => {
  const g = create({
    towerDamage: 1000,
    towerRange: 100,
    waves: [
      {
        ...walker,
        count: 3,
        spawnInterval: 0.5,
        bounty: 2,
        boss: { health: 5, speed: 1, bounty: 23 },
      },
      walker,
    ],
  });
  g.placeTower(0, 2, 2);
  g.placeTower(0, 1, 3, 'dew-bell');
  begin(g);
  advance(g, 1);
  let state = g.getState();
  assert.equal(state.kills, 1);
  assert.equal(state.remainingToSpawn, 3);
  assert.equal(state.phase, 'wave');
  state = until(g, (s) => s.intermissionTicks === 200);
  assert.equal(state.kills, 4);
  assert.equal(state.gold[0], 10000 - 20 - 25 + 3 * 2 + 23 + 20);
  assert.equal(state.progression[0].offer!.kind, 'boss');
  assert.ok(state.progression[0].offer!.choices.some((c) => c.kind === 'item'));
  assert.ok(state.progression[0].offer!.choices.some((c) => c.kind === 'variant'));
  const bare = create({ waves: [boss] });
  begin(bare);
  const leaked = until(bare, (s) => s.phase === 'victory');
  assert.equal(leaked.leaks, 2);
  assert.equal(leaked.lives, 9996);
  assert.equal(leaked.gold[0], 10020);
});

test('a boss can die while walkers remain without ending the wave', () => {
  const g = create({
    towerDamage: 1,
    towerRange: 100,
    towerInterval: 0.05,
    waves: [
      {
        ...walker,
        count: 1,
        health: 10000,
        speed: 1,
        spawnInterval: 0.05,
        boss: { health: 1, speed: 20, bounty: 23 },
      },
      walker,
    ],
  });
  g.placeTower(0, 2, 2);
  begin(g);
  const state = until(g, (s) => s.kills === 1);
  assert.equal(state.enemies.length, 1);
  assert.equal(state.enemies[0].kind, 'walker');
  assert.equal(state.phase, 'wave');
});

test('boss variants lock both paths, upgrade current/future own towers and never reappear for that type', () => {
  const { g, choice } = findChoice('variant', 'swift-watch', {
    waves: [boss, walker, walker, walker, boss, walker, walker, walker, boss, walker],
  });
  assert.equal(choose(g, choice).ok, true);
  g.placeTower(0, 2, 3);
  assert.ok(
    g
      .getState()
      .towers.every(
        (t) => t.type !== 'watchtower' || (t.variant === 'swift-watch' && t.stats.range === 3.2),
      ),
  );
  for (const wave of [5, 9]) {
    const state = until(g, (s) => s.wave === wave && s.intermissionTicks === 200);
    assert.ok(
      state.progression[0].offer!.choices.every(
        (c) => c.kind !== 'variant' || VARIANT_DEFINITIONS[c.variantId].scope !== 'watchtower',
      ),
    );
    assert.equal(state.progression[0].paths.watchtower, 'swift-watch');
    advance(g, 200);
  }
});

test('variant prerequisites filter offers until every referenced path belongs to the seat', () => {
  const original = VARIANT_DEFINITIONS['swift-watch'].requires;
  VARIANT_DEFINITIONS['swift-watch'].requires = ['deep-dew'];
  try {
    for (let seed = 0; seed < 20; seed++) {
      const g = create({ seed, waves: [boss, walker] });
      g.placeTower(0, 1, 2);
      const state = firstOffer(g);
      assert.ok(
        state.progression[0].offer!.choices.every(
          (c) => c.kind !== 'variant' || c.variantId !== 'swift-watch',
        ),
      );
    }
  } finally {
    VARIANT_DEFINITIONS['swift-watch'].requires = original;
  }
});

test('item reward targeting rejects foreign, occupied and incompatible towers without consuming the offer', () => {
  const { g, choice } = findChoice('item', 'sunstone', { waves: [boss, boss, walker] }, 2);
  g.placeTower(0, 2, 2, 'dew-bell');
  g.placeTower(1, 5, 5);
  g.placeTower(0, 2, 3, 'stone-lobber');
  const state = g.getState(),
    offer = state.progression[0].offer!;
  for (const id of [
    'missing',
    state.towers.find((t) => t.type === 'dew-bell')!.id,
    state.towers.find((t) => t.seatId === 1)!.id,
  ]) {
    assert.equal(g.chooseReward(0, offer.id, choice.id, id).ok, false);
    assert.deepEqual(g.getState().progression[0].offer, offer);
  }
  const target = state.towers.find((t) => t.type === 'stone-lobber')!;
  assert.equal(choose(g, choice, 0, target.id).ok, true);
  assert.equal(
    g.getState().towers.find((t) => t.id === target.id)!.stats.damage,
    TOWER_DEFINITIONS['stone-lobber'].damage * 1.5,
  );
  const second = until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
  const secondItem = second.progression[0].offer!.choices.find((c) => c.kind === 'item')!;
  assert.equal(
    g.chooseReward(0, second.progression[0].offer!.id, secondItem.id, target.id).ok,
    false,
  );
  assert.ok(g.getState().progression[0].offer);
});

test('omitted item targets store a unique instance; building never equips it and explicit equipping consumes it once', () => {
  const { g, choice } = findChoice('item', 'wide-lens', { waves: [boss, walker] }, 2);
  assert.equal(choose(g, choice).ok, true);
  const stored = g.getState().progression[0].storage[0];
  assert.ok(stored.id);
  assert.equal(stored.itemId, 'wide-lens');
  g.placeTower(0, 2, 2, 'dew-bell');
  g.placeTower(1, 5, 5);
  const state = g.getState(),
    tower = state.towers.find((t) => t.seatId === 0)!;
  assert.equal(tower.item, null);
  assert.equal(state.progression[0].storage.length, 1);
  assert.equal(g.equipItem(1, stored.id, state.towers.find((t) => t.seatId === 1)!.id).ok, false);
  assert.equal(g.equipItem(0, stored.id, 'missing').ok, false);
  assert.equal(g.equipItem(0, stored.id, state.towers.find((t) => t.seatId === 1)!.id).ok, false);
  assert.equal(g.getState().progression[0].storage.length, 1);
  assert.equal(g.equipItem(0, stored.id, tower.id).ok, true);
  assert.equal(g.getState().progression[0].storage.length, 0);
  const equipped = g.getState().towers.find((t) => t.id === tower.id)!;
  assert.equal(equipped.itemInstanceId, stored.id);
  assert.equal(equipped.item, 'wide-lens');
  assert.equal(equipped.health, 100);
  assert.equal(g.equipItem(0, stored.id, tower.id).ok, false);
  assert.equal(g.getState().towers.find((t) => t.id === tower.id)!.health, 100);
});

test('selling returns the exact equipped item to storage for explicit reattachment', () => {
  const { g, choice } = findChoice('item', 'sunstone', { waves: [boss, walker] });
  const tower = g.getState().towers[0];
  assert.equal(choose(g, choice, 0, tower.id).ok, true);
  const instance = g.getState().towers[0].itemInstanceId!;
  assert.equal(g.sellTower(0, tower.id).ok, true);
  assert.deepEqual(g.getState().progression[0].storage, [{ id: instance, itemId: 'sunstone' }]);
  g.placeTower(0, 2, 2, 'dew-bell');
  g.placeTower(0, 2, 3, 'stone-lobber');
  const state = g.getState();
  assert.ok(state.towers.every((t) => t.item === null));
  assert.equal(g.equipItem(0, instance, state.towers[0].id).ok, false);
  assert.equal(g.getState().progression[0].storage.length, 1);
  assert.equal(g.equipItem(0, instance, state.towers[1].id).ok, true);
  assert.equal(g.getState().towers[1].itemInstanceId, instance);
  assert.equal(g.getState().towers[1].stats.damage, TOWER_DEFINITIONS['stone-lobber'].damage * 1.5);
});

test('automatic item rewards go into storage rather than silently equipping a tower', () => {
  let found = false;
  for (let seed = 0; seed < 40 && !found; seed++) {
    const g = create({ seed, waves: [boss, walker] });
    g.placeTower(0, 1, 2);
    firstOffer(g);
    const done = until(g, (s) => s.phase === 'victory');
    if (done.progression[0].storage.length) {
      found = true;
      assert.ok(done.towers.every((t) => t.item === null));
      assert.equal(done.progression[0].storage.length, 1);
    }
  }
  assert.ok(found);
});

test('destruction loses an equipped item while run progression remains on the seat', () => {
  const { state } = findChoice('item', 'wide-lens', { waves: [boss, walker] });
  const corridor: GameMap = {
    ...map,
    id: 'item-breach',
    terrainRows: ['#########', ...Array<string>(11).fill('####.####'), '#########'],
    supportedPlayerCounts: [1],
    buildZones: [{ seatId: 0, tiles: Array.from({ length: 9 }, (_, i) => [4, i + 2]) }],
  };
  const g = new GameSimulation(corridor, 1, {
    seed: state.runSeed,
    startingGold: 1000,
    startingLives: 100,
    towerDamage: 0,
    enemyDamage: 1000,
    enemyAttackInterval: 0.05,
    waves: [boss, walker],
  });
  const offered = firstOffer(g);
  const item = offered.progression[0].offer!.choices.find(
    (c) => c.kind === 'item' && c.itemId === 'wide-lens',
  )!;
  g.placeTower(0, 4, 3);
  assert.equal(choose(g, item, 0, g.getState().towers[0].id).ok, true);
  const done = until(g, (s) => s.phase === 'victory');
  assert.equal(done.towers.length, 0);
  assert.deepEqual(done.progression[0].storage, []);
  assert.equal(done.progression[0].lastReward?.name, 'Wide lens');
  assert.ok(done.combatEvents.some((e) => e.kind === 'destroy'));
});

test('modified strongest-only support fields stay capped and disappear immediately on sale', () => {
  const { g, choice } = findChoice('variant', 'storm-song', { waves: [boss, walker] }, 2);
  g.placeTower(0, 3, 5, 'wind-chime');
  g.placeTower(0, 3, 6, 'wind-chime');
  g.placeTower(0, 4, 5);
  g.placeTower(1, 5, 5);
  assert.equal(choose(g, choice).ok, true);
  let state = g.getState();
  assert.equal(state.towers.find((t) => t.x === 4 && t.y === 5)!.stats.attackRateBonus, 0.1);
  assert.equal(state.towers.find((t) => t.seatId === 1)!.stats.attackRateBonus, 0);
  for (const tower of state.towers.filter((t) => t.type === 'wind-chime')) g.sellTower(0, tower.id);
  assert.equal(g.getState().towers.find((t) => t.seatId === 0)!.stats.attackRateBonus, 0);
  const dew = findChoice('variant', 'deep-dew', { waves: [boss, ...Array(19).fill(walker)] });
  assert.equal(choose(dew.g, dew.choice).ok, true);
  for (let wave = 2; wave < 20; wave++) {
    const next = until(dew.g, (s) => s.wave === wave && s.intermissionTicks === 200);
    const slow = next.progression[0].offer!.choices.find(
      (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].baseId === 'lingering-dew',
    );
    if (slow) choose(dew.g, slow);
    else choose(dew.g, next.progression[0].offer!.choices[0]);
    advance(dew.g, 200);
  }
  assert.ok(
    Object.entries(dew.g.getState().progression[0].cards).some(
      ([id]) => CARD_DEFINITIONS[id as CardId].baseId === 'lingering-dew',
    ),
  );
  dew.g.placeTower(0, 3, 2, 'dew-bell');
  const bell = dew.g.getState().towers.find((t) => t.x === 3 && t.y === 2)!;
  assert.equal(bell.stats.slowPercent, 0.5);
  const slowed = until(dew.g, (s) => s.enemies.some((e) => e.slowSourceId === bell.id));
  assert.ok(
    [0, 0.5].includes(slowed.enemies.find((e) => e.slowSourceId === bell.id)!.speedMultiplier),
  );
});

test('boss definitions and seeds reject malformed values', () => {
  for (const seed of [NaN, -1, 1.5, 0x100000000]) assert.throws(() => create({ seed }));
  for (const patch of [
    { health: 0 },
    { speed: 0 },
    { speed: 21 },
    { bounty: -1 },
    { bounty: 1.5 },
    { leakDamage: 0 },
    { leakDamage: 101 },
  ])
    assert.throws(() => create({ waves: [{ ...boss, boss: { ...boss.boss!, ...patch } }] }));
});

test('legacy six-wave fixture can be won solo and as a team by reinvesting earned gold', () => {
  for (const capacity of [1, 2] as const) {
    const g = new GameSimulation(starterMap, capacity, { waves: DEFAULT_WAVES.slice(0, 6) });
    for (const [x, y] of [
      [2, 12],
      [2, 14],
      [2, 16],
      [4, 17],
    ])
      assert.equal(g.placeTower(0, x, y).ok, true);
    if (capacity === 2)
      for (const [x, y] of [
        [8, 6],
        [9, 7],
        [7, 7],
        [8, 4],
      ])
        assert.equal(g.placeTower(1, x, y).ok, true);
    begin(g);
    let lastWave = 0;
    for (let ticks = 0; ticks < 20000; ticks++) {
      const state = g.getState();
      assert.equal(state.simulationError, null);
      if (state.phase === 'victory' || state.phase === 'defeat') break;
      if (state.intermissionTicks === 200 && state.wave !== lastWave) {
        lastWave = state.wave;
        for (const seat of state.progression.slice(0, capacity)) {
          const offer = seat.offer!;
          const preferred =
            offer.choices.find(
              (c) =>
                c.kind === 'card' &&
                ['quick-hands', 'stout-ammunition', 'watchful-craft'].includes(c.cardId),
            ) ?? offer.choices[0];
          assert.equal(g.chooseReward(seat.seatId, offer.id, preferred.id).ok, true);
          const zone = starterMap.buildZones[seat.seatId];
          for (const [x, y] of [...zone.tiles].sort((a, b) => a[0] - b[0] || b[1] - a[1]))
            if (g.goldFor(seat.seatId) >= 20) g.placeTower(seat.seatId, x, y);
        }
      }
      g.step();
    }
    const state = g.getState();
    assert.equal(state.phase, 'victory');
    assert.equal(state.wave, 6);
    assert.ok(state.lives > 0);
    assert.equal(
      state.kills + state.leaks,
      DEFAULT_WAVES.reduce((n, w) => n + w.count + (w.boss ? 1 : 0), 0),
    );
  }
});
