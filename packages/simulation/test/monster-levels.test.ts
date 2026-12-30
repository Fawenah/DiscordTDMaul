import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getVillageSendDefinition,
  getVillageMonsterUpgradeCost,
  getVillageEnemyTraits,
  getVillageBossCooldownTicks,
} from '@woodland/contracts';
import { GameSimulation, getMap } from '../src/index.ts';

const create = (gold = 100000) =>
  new GameSimulation(getMap('village-wars'), 2, {
    startingGold: gold,
    startingLives: 10000,
    towerDamage: 100000,
    towerRange: 100,
    towerInterval: 0.05,
  });
const own = (g: GameSimulation) => g.getState().villageWars!.seats[0];
function steps(g: GameSimulation, count: number) {
  for (let i = 0; i < count; i++) g.step();
}
function resolve(g: GameSimulation) {
  const offer = g.getState().progression[0].offer;
  if (offer) assert.equal(g.chooseReward(0, offer.id, offer.choices[0].id).ok, true);
}

test('monster upgrades charge rising current maximum prices, grant no income and affect only future own sends', () => {
  const g = create();
  assert.equal(g.upgradeMonsters(0).code, 'INVALID_PHASE');
  g.startMatch();
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  const old = g.getState().enemies[0];
  const before = own(g),
    gold = g.goldFor(0);
  assert.equal(before.monsterUpgradeCost, 1000);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.equal(g.goldFor(0), gold - 1000);
  assert.equal(own(g).income, before.income);
  assert.equal(own(g).monsterLevel, 2);
  assert.equal(own(g).monsterUpgradeCost, 1500);
  assert.equal(g.getState().villageWars!.seats[1].monsterLevel, 1);
  assert.deepEqual(g.getState().enemies[0], old);
  steps(g, 2);
  const level2 = getVillageSendDefinition('leafling', 2);
  const money = g.goldFor(0);
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  assert.equal(g.goldFor(0), money - level2.cost);
  assert.equal(own(g).income, before.income + level2.income);
  const enemy = g.getState().enemies.at(-1)!;
  assert.equal(enemy.monsterLevel, 2);
  assert.equal(enemy.maxHealth, old.maxHealth * 2);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.equal(own(g).monsterUpgradeCost, 2252);
  assert.ok(getVillageSendDefinition('runner', 3).speed > getVillageSendDefinition('runner').speed);
  assert.ok(
    getVillageEnemyTraits('armored', 3).armorPercent >
      getVillageEnemyTraits('armored').armorPercent,
  );
  assert.ok(getVillageEnemyTraits('regenerator', 3).regenerationPercent > 0.02);
  assert.ok(getVillageEnemyTraits('steadfast', 3).slowResistance > 0.65);
  assert.equal(getVillageMonsterUpgradeCost(40), null);
  assert.ok(getVillageEnemyTraits('ember-ancient', 40).armorPercent <= 0.75);
  const poor = create(999);
  poor.startMatch();
  const unchanged = poor.getState();
  assert.equal(poor.upgradeMonsters(0).code, 'INSUFFICIENT_GOLD');
  assert.deepEqual(poor.getState(), unchanged);
});

test('successful boss sends halve the shared cooldown to one second and monster upgrades reset it', () => {
  const g = create();
  g.startMatch();
  for (const ticks of [1200, 600, 300, 150, 75, 38, 20, 20]) {
    assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
    assert.equal(own(g).bossCooldownTicks, ticks);
    steps(g, 2);
    const before = own(g),
      gold = g.goldFor(0);
    assert.equal(g.sendMonster(0, 'moss-elder').code, 'BOSS_COOLDOWN');
    assert.deepEqual(own(g), before);
    assert.equal(g.goldFor(0), gold);
    steps(g, ticks - 2);
  }
  assert.equal(getVillageBossCooldownTicks(10000), 20);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.equal(own(g).bossSendsAtLevel, 0);
  assert.equal(own(g).bossCooldownTicks, 0);
  assert.equal(g.sendMonster(0, 'ember-ancient').ok, true);
  assert.equal(own(g).bossCooldownTicks, 1200);
});

test('boss spoils are once per species and send level; delayed old-level deaths leave new spoils available', () => {
  const g = create();
  g.startMatch();
  assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.equal(g.placeTower(1, 23, 2).ok, true);
  steps(g, 2);
  assert.equal(g.getState().progression[0].offer?.kind, 'boss');
  assert.deepEqual(own(g).bossRewardsClaimed, []);
  resolve(g);
  assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
  steps(g, 2);
  assert.deepEqual(own(g).bossRewardsClaimed, ['meadow-warden']);
  assert.equal(g.getState().progression[0].offer?.kind, 'boss');
  resolve(g);
  steps(g, own(g).bossCooldownTicks);
  assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
  steps(g, 2);
  assert.equal(g.getState().progression[0].offer, null);
  assert.equal(own(g).sentKilled, 3);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.deepEqual(own(g).bossRewardsClaimed, []);
  for (const type of ['meadow-warden', 'moss-elder', 'ember-ancient'] as const) {
    steps(g, own(g).bossCooldownTicks);
    assert.equal(g.sendMonster(0, type).ok, true);
    steps(g, 2);
    assert.equal(g.getState().progression[0].offer?.kind, 'boss');
    resolve(g);
  }
  assert.equal(own(g).bossRewardsClaimed.length, 3);
});

test('monster upgrades reject other modes and eliminated/inactive seats and clear on rematch', () => {
  const team = new GameSimulation(getMap(), 1);
  assert.equal(team.upgradeMonsters(0).ok, false);
  const g = create();
  g.startMatch([0]);
  assert.equal(g.upgradeMonsters(1).code, 'SEAT_ELIMINATED');
  assert.equal(g.upgradeMonsters(0).ok, true);
  const end = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 2000,
    startingLives: 1,
  });
  end.startMatch();
  end.upgradeMonsters(0);
  end.sendMonster(0, 'leafling');
  for (let i = 0; i < 200 && end.phase === 'wave'; i++) end.step();
  assert.equal(end.phase, 'defeat');
  assert.equal(end.upgradeMonsters(0).ok, false);
  assert.equal(end.reset().ok, true);
  assert.equal(own(end).monsterLevel, 1);
  assert.equal(own(end).bossSendsAtLevel, 0);
  assert.deepEqual(own(end).bossRewardsClaimed, []);
});

test('sent levels actually strengthen armor in combat and remain attached after a relay', () => {
  const g = new GameSimulation(getMap('village-wars'), 2, {
    startingGold: 10000,
    startingLives: 10000,
    towerDamage: 10,
    towerRange: 100,
    towerInterval: 60,
  });
  g.placeTower(1, 23, 2);
  g.startMatch();
  g.upgradeMonsters(0);
  g.sendMonster(0, 'armored');
  g.step();
  const enemy = g.getState().enemies[0];
  assert.ok(Math.abs(enemy.health - (enemy.maxHealth - 10 * (1 - 0.33))) < 1e-8);
  for (let i = 0; i < 200 && g.getState().leaks === 0; i++) g.step();
  const relayed = g.getState().enemies[0];
  assert.equal(g.getState().leaks, 1);
  assert.equal(relayed.monsterLevel, 2);
  assert.equal(relayed.id, enemy.id);
  assert.equal(relayed.maxHealth, enemy.maxHealth);
});
