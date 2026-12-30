import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  getTowerBuildCost,
  getTowerUpgradeTotalCost,
  getTowerRefund,
} from '@woodland/contracts';
import { GameSimulation, getMap } from '../src/index.ts';
import { buildStats } from '../../../apps/client/src/build-stats.ts';

test('bulk type upgrades equal individual purchases in all modes and future builds pay every level', () => {
  for (const mapId of ['starter-glade', 'five-lanes', 'village-wars']) {
    const g = new GameSimulation(getMap(mapId), 2, { startingGold: 100000 });
    const map = getMap(mapId);
    const cells = map.buildZones[0].tiles.filter(([x, y]) => y >= 3);
    for (const [x, y] of cells.slice(0, 3)) assert.equal(g.placeTower(0, x, y).ok, true);
    const towers = g.getState().towers;
    for (let i = 0; i < 3; i++) assert.equal(g.upgradeTower(0, towers[1].id).ok, true);
    const other = map.buildZones[1].tiles[0];
    assert.equal(g.placeTower(1, ...other).ok, true);
    const money = g.goldFor(0);
    const high = g.getState().towers.find((t) => t.id === towers[1].id)!;
    const price = 2 * getTowerUpgradeTotalCost('watchtower', 1, 3)!;
    assert.equal(g.upgradeTowerType(0, 'watchtower', 3).ok, true);
    assert.equal(g.goldFor(0), money - price);
    assert.equal(g.getState().progression[0].minimumTowerLevels.watchtower, 3);
    assert.deepEqual(
      g.getState().towers.find((t) => t.id === high.id),
      high,
    );
    assert.equal(g.getState().towers.find((t) => t.seatId === 1)!.level, 1);
    const [x, y] = cells[3];
    const beforeBuild = g.goldFor(0);
    assert.equal(g.placeTower(0, x, y).ok, true);
    const built = g.getState().towers.at(-1)!;
    assert.equal(built.level, 3);
    assert.equal(g.goldFor(0), beforeBuild - getTowerBuildCost('watchtower', 3));
    assert.equal(built.upgradeGold, getTowerUpgradeTotalCost('watchtower', 1, 3));
    assert.equal(
      built.stats.damage,
      buildStats('watchtower', g.getState().progression[0], 3).damage,
    );
    const beforeSale = g.goldFor(0);
    g.sellTower(0, built.id);
    assert.equal(g.goldFor(0), beforeSale + getTowerRefund(built));
    const unchanged = g.getState();
    assert.equal(g.upgradeTowerType(0, 'watchtower', 3).ok, false);
    assert.deepEqual(g.getState(), unchanged);
  }
});

test('bulk upgrades reject insufficient gold and invalid types/targets without any partial mutation', () => {
  const base = TOWER_DEFINITIONS.watchtower.cost;
  const g = new GameSimulation(getMap('village-wars'), 1, { startingGold: 2 * base });
  g.placeTower(0, 1, 3);
  g.placeTower(0, 2, 3);
  const before = g.getState();
  assert.equal(g.upgradeTowerType(0, 'watchtower', 2).code, 'INSUFFICIENT_GOLD');
  for (const target of [0, 1, 2.5, 21, NaN])
    assert.equal(g.upgradeTowerType(0, 'watchtower', target).ok, false);
  assert.equal(g.upgradeTowerType(0, 'wall', 2).ok, false);
  assert.equal(g.upgradeTowerType(5, 'watchtower', 2).ok, false);
  assert.deepEqual(g.getState(), before);
});

test('minimum levels with no matching towers defer all spending until construction, and reset clears them', () => {
  const g = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 10000,
    startingLives: 1,
  });
  assert.equal(g.upgradeTowerType(0, 'dew-bell', 4).ok, true);
  assert.equal(g.goldFor(0), 10000);
  g.placeTower(0, 1, 3, 'dew-bell');
  const tower = g.getState().towers[0];
  assert.equal(tower.level, 4);
  const preview = buildStats('dew-bell', g.getState().progression[0], 4);
  assert.equal(tower.stats.range, preview.range);
  assert.equal(tower.stats.slowPercent, preview.slowPercent);
  g.startMatch();
  g.sendMonster(0, 'leafling');
  for (let i = 0; i < 300 && g.phase === 'wave'; i++) g.step();
  assert.equal(g.phase, 'defeat');
  assert.equal(g.upgradeTowerType(0, 'dew-bell', 5).ok, false);
  g.reset();
  assert.deepEqual(g.getState().progression[0].minimumTowerLevels, {});
});

test('bulk upgrades preserve damage on a tower under breach attack', () => {
  const g = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 10000,
    towerDamage: 0,
    enemyDamage: 10,
    enemyAttackInterval: 0.05,
  });
  for (let x = 1; x <= 9; x++) g.placeTower(0, x, 2, x === 5 ? 'watchtower' : 'wall');
  g.startMatch();
  g.sendMonster(0, 'leafling');
  for (
    let i = 0;
    i < 100 && g.getState().towers.find((t) => t.type === 'watchtower')!.health === 100;
    i++
  )
    g.step();
  const before = g.getState().towers.find((t) => t.type === 'watchtower')!;
  assert.ok(before.health < 100 && before.health > 0);
  assert.equal(g.upgradeTowerType(0, 'watchtower', 3).ok, true);
  const after = g.getState().towers.find((t) => t.id === before.id)!;
  assert.equal(after.level, 3);
  assert.equal(after.health, before.health);
  assert.equal(after.stats.maxHealth, before.stats.maxHealth);
});

test('eliminated seats cannot raise minimum tower levels while competitors continue', () => {
  const g = new GameSimulation(getMap('village-wars'), 3, {
    startingGold: 10000,
    startingLives: 1,
  });
  g.startMatch();
  g.sendMonster(2, 'leafling');
  for (let i = 0; i < 200 && g.getState().seatLives[0].status === 'alive'; i++) g.step();
  assert.equal(g.phase, 'wave');
  assert.equal(g.getState().seatLives[0].status, 'eliminated');
  const before = g.getState();
  assert.equal(g.upgradeTowerType(0, 'watchtower', 2).code, 'SEAT_ELIMINATED');
  assert.deepEqual(g.getState(), before);
});
