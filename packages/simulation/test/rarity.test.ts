import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  RARITY_DEFINITIONS,
  type CardId,
  type RewardChoice,
  type ItemId,
  type GameMap,
  type Tile,
} from '@woodland/contracts';
import { GameSimulation, DEFAULT_WAVES, type WaveDefinition } from '../src/index.ts';

// Compact deterministic scenarios reach a draft in milliseconds without replaying a default run.
export const scenarioMap: GameMap = {
  schemaVersion: 1,
  id: 'quick-progression',
  name: 'Quick progression',
  width: 7,
  height: 7,
  terrainRows: ['#######', ...Array<string>(5).fill('#.....#'), '#######'],
  supportedPlayerCounts: [1, 2],
  buildZones: [
    {
      seatId: 0,
      tiles: Array.from(
        { length: 25 },
        (_, i) => [(i % 5) + 1, Math.floor(i / 5) + 1] as Tile,
      ).filter(([x, y]) => !(x === 3 && (y === 1 || y === 5)) && !(x === 5 && y === 3)),
    },
    { seatId: 1, tiles: [[5, 3]] },
  ],
  spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [3, 5] }],
};
const quickWave: WaveDefinition = {
  count: 1,
  health: 1,
  speed: 20,
  spawnInterval: 0.05,
  reward: 20,
};
export function quickScenario(seed = 1, boss = false) {
  return new GameSimulation(scenarioMap, 2, {
    seed,
    startingGold: 1000,
    startingLives: 100,
    towerDamage: 100,
    towerRange: 100,
    towerInterval: 0.05,
    waves: [
      { ...quickWave, ...(boss ? { boss: { health: 1, speed: 20, bounty: 20 } } : {}) },
      quickWave,
      quickWave,
    ],
  });
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  max = 500,
) {
  for (let n = 0; n < max; n++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (predicate(s)) return s;
    g.step();
  }
  assert.fail('Scenario did not reach expected state');
}
function draft(g: GameSimulation) {
  g.startMatch();
  g.startWave();
  return until(g, (s) => s.intermissionTicks === 200);
}
function offered(id: CardId | ItemId, boss = false) {
  for (let seed = 0; seed < 1000; seed++) {
    const g = quickScenario(seed, boss);
    g.placeTower(0, 1, 2);
    g.placeTower(0, 1, 3, 'dew-bell');
    g.placeTower(1, 5, 3);
    const s = draft(g);
    const choice = s.progression[0].offer!.choices.find((c) => c.id === id);
    if (choice) return { g, choice, offer: s.progression[0].offer! };
  }
  assert.fail(`Missing seeded choice ${id}`);
}
function choose(g: GameSimulation, choice: RewardChoice) {
  return g.chooseReward(0, g.getState().progression[0].offer!.id, choice.id);
}

test('ordinary card effects have four described rarity tiers and no reward improves health', () => {
  assert.equal(Object.keys(CARD_DEFINITIONS).length, 41);
  for (const [id, common] of Object.entries(CARD_DEFINITIONS).filter(
    ([, d]) => d.rarity === 'common',
  )) {
    for (const [rarity, tier] of Object.entries(RARITY_DEFINITIONS).filter(
      ([rarity]) => rarity !== 'legendary',
    )) {
      const card = CARD_DEFINITIONS[(rarity === 'common' ? id : `${id}-${rarity}`) as CardId];
      assert.equal(card.baseId, common.baseId);
      assert.equal(card.rarity, rarity);
      for (const [key, value] of Object.entries(common.bonuses))
        assert.equal(
          card.bonuses[key as keyof typeof common.bonuses],
          ['lives', 'killGold', 'waveGold', 'instantGold'].includes(key)
            ? Math.round(value * tier.multiplier)
            : value * tier.multiplier,
        );
    }
  }
  for (const definition of [
    ...Object.values(CARD_DEFINITIONS),
    ...Object.values(ITEM_DEFINITIONS),
  ]) {
    assert.ok(!('health' in definition.bonuses));
    assert.ok(!('regen' in definition.bonuses));
  }
  assert.equal(Object.values(ITEM_DEFINITIONS).filter((d) => d.scope === 'all').length, 3);
});

test('weighted rarity drafts are deterministic, contain distinct base effects and keep valid choices on roster refresh', () => {
  const counts = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
  for (let seed = 0; seed < 160; seed++) {
    const g = quickScenario(seed);
    g.placeTower(0, 1, 2);
    const s = draft(g);
    const offer = s.progression[0].offer!;
    const duplicate = quickScenario(seed);
    duplicate.placeTower(0, 1, 2);
    assert.deepEqual(draft(duplicate).progression[0].offer, offer);
    const cards = offer.choices.map((c) => {
      assert.equal(c.kind, 'card');
      return CARD_DEFINITIONS[(c as Extract<RewardChoice, { kind: 'card' }>).cardId];
    });
    assert.equal(new Set(cards.map((d) => d.baseId)).size, 3);
    cards.forEach((d) => counts[d.rarity]++);
    const retained = offer.choices.filter(
      (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].scope === 'all',
    );
    g.sellTower(0, s.towers[0].id);
    const refreshed = g.getState().progression[0].offer!;
    assert.equal(refreshed.id, offer.id);
    assert.ok(retained.every((c) => refreshed.choices.some((n) => n.id === c.id)));
    assert.equal(
      new Set(
        refreshed.choices.map((c) =>
          c.kind === 'card' ? CARD_DEFINITIONS[c.cardId].baseId : c.id,
        ),
      ).size,
      3,
    );
    assert.ok(
      refreshed.choices.every(
        (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].scope === 'all',
      ),
    );
  }
  assert.ok(
    counts.common > counts.uncommon &&
      counts.uncommon > counts.rare &&
      counts.rare > counts.epic &&
      counts.epic > 0,
  );
});

test('life cards grant shared lives once and increase maximum, income cards pay only their owner', () => {
  const life = offered('village-heart-epic');
  const before = life.g.getState();
  assert.equal(choose(life.g, life.choice).ok, true);
  assert.equal(life.g.getState().lives, before.lives + 4);
  assert.equal(life.g.getState().maxLives, before.maxLives + 4);
  assert.equal(life.g.chooseReward(0, life.offer.id, life.choice.id).ok, false);
  for (const [id, bonus] of [['harvest-ledger-uncommon', 5]] as const) {
    const { g, choice } = offered(id);
    choose(g, choice);
    const gold = g.getState().gold;
    const second = until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
    assert.equal(second.gold[0] - gold[0], 22 + bonus);
    assert.equal(second.gold[1] - gold[1], 20);
  }
});

test('universal income items work on support towers, stop while stored and preserve identity on sale', () => {
  for (const [id, bonus] of [
    ['wayfarer-compass', 2],
    ['harvest-charm', 5],
  ] as const) {
    const { g, choice } = offered(id, true);
    choose(g, choice);
    const stored = g.getState().progression[0].storage[0];
    const support = g.getState().towers.find((t) => t.type === 'dew-bell')!;
    assert.equal(g.equipItem(0, stored.id, support.id).ok, true);
    const gold = g.getState().gold;
    const second = until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
    assert.equal(second.gold[0] - gold[0], 22 + bonus);
    assert.equal(second.gold[1] - gold[1], 20);
    g.sellTower(0, support.id);
    assert.deepEqual(g.getState().progression[0].storage, [stored]);
    // Resolve the new drafts explicitly: their random deadline could otherwise add fresh income.
    for (const seat of g.getState().progression) {
      const offer = seat.offer;
      if (!offer) continue;
      const neutral = offer.choices.find(
        (c) =>
          c.kind !== 'card' ||
          (!CARD_DEFINITIONS[c.cardId].bonuses.killGold &&
            !CARD_DEFINITIONS[c.cardId].bonuses.waveGold),
      );
      assert.ok(neutral);
      assert.equal(g.chooseReward(seat.seatId, offer.id, neutral.id).ok, true);
    }
    const afterSale = g.getState().gold;
    const final = until(g, (s) => s.phase === 'victory');
    assert.equal(final.gold[0] - afterSale[0], 22);
    assert.equal(final.gold[1] - afterSale[1], 20);
    assert.ok(final.towers.every((t) => t.stats.maxHealth === 100 && t.stats.healthRegen === 0));
  }
});

test('default enemies move faster and a full blockade loses a tower within one second of contact', () => {
  assert.equal(DEFAULT_WAVES[0].speed, 4.5);
  assert.equal(DEFAULT_WAVES[4].boss!.speed, 2.25);
  const corridor: GameMap = {
    ...scenarioMap,
    supportedPlayerCounts: [1],
    terrainRows: ['#######', ...Array<string>(5).fill('###.###'), '#######'],
    buildZones: [
      {
        seatId: 0,
        tiles: [
          [3, 2],
          [3, 3],
          [3, 4],
        ],
      },
    ],
  };
  const g = new GameSimulation(corridor, 1, {
    towerDamage: 0,
    waves: [{ ...quickWave, health: 100, speed: 4.5 }],
  });
  g.placeTower(0, 3, 3);
  g.startMatch();
  g.startWave();
  const attacked = until(g, (s) => s.combatEvents.some((e) => e.kind === 'breach'));
  const destroyed = until(g, (s) => s.towers.length === 0);
  assert.ok(destroyed.tick - attacked.tick <= 20);
});
