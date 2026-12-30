import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  getTowerBuildCost,
  getTowerRefund,
  getWallConversionCost,
  type TowerType,
} from '@woodland/contracts';
import { GameSimulation, getMap } from '../src/index.ts';

test('four Walls convert to Watchtowers, new Walls convert to Lobbers, and Wall construction stays ordinary in all modes', () => {
  for (const mapId of ['starter-glade', 'five-lanes', 'village-wars']) {
    const map = getMap(mapId),
      g = new GameSimulation(map, 2, { startingGold: 10000 });
    const cells = map.buildZones[0].tiles.filter(([, y]) => y >= 3);
    const foreign = map.buildZones[1].tiles[0];
    g.placeTower(1, ...foreign, 'wall');
    const other = g.getState().towers[0];
    for (const [batch, type] of ['watchtower', 'stone-lobber'].entries()) {
      for (const [x, y] of cells.slice(batch * 4, batch * 4 + 4))
        assert.equal(g.placeTower(0, x, y, 'wall').ok, true);
      const walls = g.getState().towers.filter((t) => t.seatId === 0 && t.type === 'wall');
      assert.equal(walls.length, 4);
      const before = g.goldFor(0),
        target = type as TowerType;
      const price = 4 * (getTowerBuildCost(target) - getTowerRefund(walls[0]));
      assert.equal(g.convertWalls(0, target).ok, true);
      assert.equal(g.goldFor(0), before - price);
      for (const wall of walls) {
        const tower = g.getState().towers.find((t) => t.id === wall.id)!;
        assert.equal(tower.type, target);
        assert.deepEqual([tower.x, tower.y], [wall.x, wall.y]);
        assert.equal(tower.health, wall.health);
      }
      assert.deepEqual(
        g.getState().towers.find((t) => t.id === other.id),
        other,
      );
      assert.equal(
        g.getState().towers.filter((t) => t.seatId === 0 && t.type === target).length,
        4,
      );
      assert.ok(g.getState().progression[0].builtTypes.includes(target));
    }
    const money = g.goldFor(0);
    assert.equal(g.placeTower(0, ...cells[8], 'wall').ok, true);
    assert.equal(g.goldFor(0), money - TOWER_DEFINITIONS.wall.cost);
    assert.equal(g.getState().towers.at(-1)!.type, 'wall');
    assert.equal(g.getState().progression[0].minimumTowerLevels.wall, undefined);
  }
});

test('every target uses its paid minimum level and records full new-tower spending for subsequent sale', () => {
  for (const type of ['watchtower', 'stone-lobber', 'dew-bell', 'wind-chime'] as const) {
    const g = new GameSimulation(getMap('village-wars'), 1, { startingGold: 10000 });
    g.upgradeTowerType(0, type, 3);
    g.placeTower(0, 1, 3, 'wall');
    g.placeTower(0, 2, 3, 'wall');
    const before = g.goldFor(0),
      walls = g.getState().towers;
    assert.equal(g.convertWalls(0, type).ok, true);
    assert.equal(g.goldFor(0), before - getWallConversionCost(walls, type, 3)!);
    for (const tower of g.getState().towers) {
      assert.equal(tower.type, type);
      assert.equal(tower.level, 3);
      assert.equal(tower.upgradeGold, getTowerBuildCost(type, 3) - TOWER_DEFINITIONS[type].cost);
      assert.equal(getTowerRefund(tower), Math.floor(0.75 * getTowerBuildCost(type, 3)));
      const money = g.goldFor(0);
      g.sellTower(0, tower.id);
      assert.equal(g.goldFor(0), money + getTowerRefund(tower));
    }
    assert.equal(g.getState().progression[0].minimumTowerLevels[type], 3);
  }
});

test('unaffordable, empty, invalid and terminal conversions reject without partial changes', () => {
  const g = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 3 * TOWER_DEFINITIONS.wall.cost,
    startingLives: 1,
  });
  const empty = g.getState();
  assert.equal(g.convertWalls(0, 'watchtower').code, 'NO_WALLS');
  assert.deepEqual(g.getState(), empty);
  for (let x = 1; x <= 3; x++) g.placeTower(0, x, 3, 'wall');
  const before = g.getState();
  assert.equal(g.convertWalls(0, 'watchtower').code, 'INSUFFICIENT_GOLD');
  assert.equal(g.convertWalls(0, 'wall').code, 'INVALID_TOWER_TYPE');
  assert.equal(g.convertWalls(0, 'constructor' as TowerType).code, 'INVALID_TOWER_TYPE');
  assert.equal(g.convertWalls(-1, 'watchtower').code, 'INVALID_SEAT');
  assert.deepEqual(g.getState(), before);
  g.startMatch();
  // No gold remains to send; a separate solo run exercises terminal denial.
  const ended = new GameSimulation(getMap('village-wars'), 1, {
    startingLives: 1,
    startingGold: 1000,
  });
  ended.placeTower(0, 1, 3, 'wall');
  ended.startMatch();
  ended.sendMonster(0, 'leafling');
  for (let i = 0; i < 200 && ended.phase === 'wave'; i++) ended.step();
  assert.equal(ended.phase, 'defeat');
  assert.equal(ended.convertWalls(0, 'watchtower').code, 'SEAT_ELIMINATED');
});

test('conversion during a full blockade preserves damage, identity and the enemy breach target', () => {
  const g = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 10000,
    towerDamage: 0,
    enemyDamage: 10,
    enemyAttackInterval: 0.05,
  });
  for (let x = 1; x <= 9; x++) g.placeTower(0, x, 2, 'wall');
  g.startMatch();
  g.sendMonster(0, 'leafling');
  for (let i = 0; i < 100 && !g.getState().towers.some((t) => t.health < 100); i++) g.step();
  const before = g.getState(),
    damaged = before.towers.find((t) => t.health < 100)!;
  assert.ok(damaged && damaged.health > 0);
  assert.equal(before.enemies[0].targetTowerId, damaged.id);
  assert.equal(g.convertWalls(0, 'watchtower').ok, true);
  assert.equal(g.getState().towers.find((t) => t.id === damaged.id)!.health, damaged.health);
  assert.equal(g.getState().enemies[0].targetTowerId, damaged.id);
  g.step();
  assert.equal(g.getState().enemies[0].targetTowerId, damaged.id);
  assert.ok(g.getState().towers.find((t) => t.id === damaged.id)!.health < damaged.health);
  assert.equal(g.getState().leaks, 0);
});

test('inactive and eliminated seats cannot convert Walls', () => {
  const g = new GameSimulation(getMap('village-wars'), 3, {
    startingGold: 10000,
    startingLives: 1,
  });
  g.placeTower(1, 19, 3, 'wall');
  g.placeTower(2, 37, 3, 'wall');
  g.startMatch([0, 2]);
  assert.equal(g.convertWalls(1, 'watchtower').code, 'SEAT_ELIMINATED');
  g.sendMonster(0, 'leafling');
  for (let i = 0; i < 200 && g.phase === 'wave'; i++) g.step();
  assert.equal(g.getState().seatLives[2].status, 'eliminated');
  assert.equal(g.convertWalls(2, 'watchtower').code, 'SEAT_ELIMINATED');
});
