import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CARD_DEFINITIONS,
  ITEM_DEFINITIONS,
  VARIANT_DEFINITIONS,
  type GameMap,
} from '@woodland/contracts';
import { GameSimulation } from '../src/index.ts';

const corridor: GameMap = {
  schemaVersion: 1,
  id: 'wall-check',
  name: 'Wall corridor',
  width: 7,
  height: 7,
  terrainRows: ['#######', '###.###', '###.###', '###.###', '###.###', '###.###', '#######'],
  supportedPlayerCounts: [1],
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
  spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [3, 5] }],
};
const wave = { count: 1, health: 100, speed: 4, spawnInterval: 0.05, reward: 20 };
test('walls cost five, refund three, enforce placement rules and never attack', () => {
  const game = new GameSimulation(corridor, 1, { waves: [wave] });
  assert.equal(game.placeTower(1, 3, 2, 'wall').ok, false);
  assert.equal(game.placeTower(0, 2, 2, 'wall').ok, false);
  assert.equal(game.placeTower(0, 3, 2, 'wall').ok, true);
  const wall = game.getState().towers[0];
  assert.equal(game.goldFor(0), 75);
  assert.equal(game.placeTower(0, 3, 2, 'wall').ok, false);
  assert.equal(wall.stats.range, 0);
  assert.equal(wall.stats.damage, 0);
  assert.equal(wall.stats.attackInterval, 0);
  assert.equal(wall.item, null);
  assert.equal(wall.variant, null);
  assert.equal(
    Object.values(VARIANT_DEFINITIONS).some((path) => path.scope === 'wall'),
    false,
  );
  assert.equal(game.sellTower(0, wall.id).ok, true);
  assert.equal(game.goldFor(0), 78);
});

test('a complete wall blockade triggers breach and falls in two hits without damaging enemies', () => {
  const game = new GameSimulation(corridor, 1, { waves: [wave] });
  game.placeTower(0, 3, 2, 'wall');
  game.startMatch();
  game.startWave();
  game.step();
  assert.equal(game.getState().enemies[0].state, 'attacking');
  assert.equal(game.getState().towers[0].health, 50);
  for (let i = 0; i < 12; i++) game.step();
  const state = game.getState();
  assert.equal(state.towers.length, 0);
  assert.equal(state.enemies[0].health, 100);
  assert.equal(state.kills, 0);
  assert.equal(state.gold[0], 75);
  assert.ok(state.combatEvents.some((event) => event.kind === 'destroy'));
  assert.equal(
    state.combatEvents.some((event) => event.kind === 'shot'),
    false,
  );
});

test('generic tower cards do not modify walls and even universal items cannot attach to them', () => {
  for (let seed = 0; seed < 100; seed++) {
    const game = new GameSimulation(corridor, 1, {
      seed,
      startingGold: 1000,
      towerDamage: 100,
      towerInterval: 0.05,
      waves: [
        { ...wave, health: 1 },
        { ...wave, health: 1, boss: { health: 1, speed: 4, bounty: 20 } },
        wave,
      ],
    });
    game.placeTower(0, 3, 2, 'wall');
    game.placeTower(0, 3, 3, 'watchtower');
    game.startMatch();
    game.startWave();
    const untilOffer = (number: number) => {
      for (let i = 0; i < 600; i++) {
        const s = game.getState();
        if (s.wave === number && s.progression[0].offer) return s.progression[0].offer!;
        game.step();
      }
      throw Error('Missing short reward checkpoint');
    };
    const cards = untilOffer(1);
    const range = cards.choices.find(
      (choice) => choice.kind === 'card' && CARD_DEFINITIONS[choice.cardId].bonuses.range,
    );
    if (!range) continue;
    assert.equal(game.chooseReward(0, cards.id, range.id).ok, true);
    const offer = untilOffer(2);
    const item = offer.choices.find(
      (choice) => choice.kind === 'item' && ITEM_DEFINITIONS[choice.itemId].scope === 'all',
    );
    if (!item) continue;
    const wall = game.getState().towers.find((tower) => tower.type === 'wall')!;
    assert.equal(wall.stats.range, 0);
    assert.ok(
      game.getState().towers.find((tower) => tower.type === 'watchtower')!.stats.range > 3.2,
    );
    assert.equal(game.chooseReward(0, offer.id, item.id, wall.id).ok, false);
    assert.equal(game.chooseReward(0, offer.id, item.id).ok, true);
    const stored = game.getState().progression[0].storage[0];
    assert.equal(game.equipItem(0, stored.id, wall.id).ok, false);
    assert.deepEqual(game.getState().progression[0].storage, [stored]);
    assert.equal(game.getState().towers.find((tower) => tower.id === wall.id)!.item, null);
    return;
  }
  assert.fail('Expected a seeded range/item checkpoint');
});
