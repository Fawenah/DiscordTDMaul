import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  TOWER_TYPES,
  type GameMap,
  type Tile,
  type TowerType,
} from '@woodland/contracts';
import { GameSimulation, type SimulationOptions } from '../src/index.ts';

// Wide open ground keeps support towers off the direct walking route. A complete
// seat-0 row also satisfies the production validator's mandatory solo coverage.
const tiles: Tile[] = [];
for (let y = 1; y < 12; y++) {
  for (let x = 1; x < 8; x++) {
    if ((x === 4 && (y === 1 || y === 11)) || (x === 5 && y === 5)) continue;
    tiles.push([x, y]);
  }
}
const map: GameMap = {
  schemaVersion: 1,
  id: 'roster-test',
  name: 'Roster test ground',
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
function create(options: SimulationOptions = {}, capacity: 1 | 2 = 1) {
  return new GameSimulation(map, capacity, {
    startingGold: 1000,
    startingLives: 100,
    waves: [{ count: 1, health: 1000, speed: 1, spawnInterval: 0.05, reward: 0 }],
    ...options,
  });
}
function begin(g: GameSimulation) {
  assert.equal(g.startMatch().ok, true);
  assert.equal(g.startWave().ok, true);
}
function advance(g: GameSimulation, ticks: number) {
  for (let i = 0; i < ticks; i++) g.step();
  assert.equal(g.getState().simulationError, null);
}
function shots(g: GameSimulation) {
  return g.getState().combatEvents.filter((event) => event.kind === 'shot');
}

test('every tower charges its own price, refunds 75% rounded down, and rejects invalid purchases', () => {
  for (const type of TOWER_TYPES) {
    const g = create({ startingGold: 80 });
    assert.equal(g.placeTower(0, 2, 2, type).ok, true);
    const tower = g.getState().towers[0];
    assert.equal(tower.type, type);
    assert.equal(g.goldFor(0), 80 - TOWER_DEFINITIONS[type].cost);
    assert.equal(g.sellTower(1, tower.id).code, 'NOT_YOUR_TOWER');
    assert.equal(g.sellTower(0, tower.id).ok, true);
    assert.equal(g.goldFor(0), 80 - Math.ceil(TOWER_DEFINITIONS[type].cost * 0.25));
    assert.equal(g.getState().towers.length, 0);
    const poor = create({ startingGold: TOWER_DEFINITIONS[type].cost - 1 });
    assert.equal(poor.placeTower(0, 2, 2, type).code, 'INSUFFICIENT_GOLD');
    assert.equal(poor.getState().towers.length, 0);
  }
  const g = create();
  const before = g.getState();
  assert.equal(g.placeTower(0, 2, 2, 'forged' as TowerType).code, 'INVALID_TOWER_TYPE');
  assert.deepEqual(g.getState(), before);
});

test('auras affect only nearby attack towers in the source seat, never stack, and clear on sale', () => {
  const g = create({}, 2);
  assert.equal(g.placeTower(0, 4, 5, 'wind-chime').ok, true);
  assert.equal(g.placeTower(0, 4, 6, 'watchtower').ok, true);
  assert.equal(g.placeTower(1, 5, 5, 'watchtower').ok, true);
  assert.equal(g.placeTower(0, 3, 5, 'wind-chime').ok, true);
  assert.equal(g.placeTower(0, 3, 6, 'dew-bell').ok, true);
  assert.equal(g.placeTower(0, 1, 10, 'stone-lobber').ok, true);
  let towers = g.getState().towers;
  const attack = towers[1];
  assert.equal(attack.stats.attackRateBonus, 0.1);
  assert.equal(attack.stats.attackInterval, 0.65 / 1.1);
  assert.equal(attack.stats.auraSourceId, towers[0].id);
  for (const index of [0, 2, 3, 4, 5]) {
    assert.equal(towers[index].stats.attackRateBonus, 0);
    assert.equal(towers[index].stats.auraSourceId, null);
  }
  assert.equal(g.sellTower(0, towers[0].id).ok, true);
  towers = g.getState().towers;
  assert.equal(towers[0].stats.attackRateBonus, 0.1);
  assert.equal(towers[0].stats.auraSourceId, towers[2].id);
  assert.equal(g.sellTower(0, towers[2].id).ok, true);
  const unbuffed = g.getState().towers.find((tower) => tower.id === attack.id)!;
  assert.equal(unbuffed.stats.attackRateBonus, 0);
  assert.equal(unbuffed.stats.attackInterval, 0.65);
  assert.equal(unbuffed.stats.auraSourceId, null);
});

test('adding and removing an aura preserves an attack already partway through recharging', () => {
  const g = create({ towerDamage: 1, towerRange: 100, towerInterval: 1 });
  assert.equal(g.placeTower(0, 2, 2, 'watchtower').ok, true);
  begin(g);
  advance(g, 1);
  assert.equal(shots(g).length, 1);
  advance(g, 10); // 50% charged at the unmodified rate.
  assert.equal(g.placeTower(0, 3, 2, 'wind-chime').ok, true);
  advance(g, 5); // Another 27.5% charged.
  const chime = g.getState().towers.find((tower) => tower.type === 'wind-chime')!;
  assert.equal(g.sellTower(0, chime.id).ok, true);
  advance(g, 4); // 97.5%, so there is no immediate extra shot after sale.
  assert.equal(shots(g).length, 1);
  advance(g, 1);
  assert.deepEqual(
    shots(g).map((event) => event.tick),
    [1, 21],
  );
});

test('dew bells slow movement by 25% without damage or stacking, and effects disappear immediately on sale', () => {
  const plain = create();
  const slowed = create();
  assert.equal(slowed.placeTower(0, 3, 2, 'dew-bell').ok, true);
  assert.equal(slowed.placeTower(0, 5, 2, 'dew-bell').ok, true);
  begin(plain);
  begin(slowed);
  advance(plain, 1);
  advance(slowed, 1);
  let enemy = slowed.getState().enemies[0];
  assert.equal(enemy.speedMultiplier, 0.75);
  assert.equal(enemy.health, 1000);
  assert.ok(Math.abs((enemy.y - 1) / (plain.getState().enemies[0].y - 1) - 0.75) < 1e-10);
  const bells = slowed.getState().towers;
  assert.equal(enemy.slowSourceId, bells[0].id);
  assert.equal(slowed.sellTower(0, bells[0].id).ok, true);
  assert.equal(slowed.getState().enemies[0].slowSourceId, bells[1].id);
  assert.equal(slowed.getState().enemies[0].speedMultiplier, 0.75);
  assert.equal(slowed.sellTower(0, bells[1].id).ok, true);
  enemy = slowed.getState().enemies[0];
  assert.equal(enemy.slowSourceId, null);
  assert.equal(enemy.speedMultiplier, 1);
  const oldY = enemy.y;
  advance(slowed, 1);
  assert.ok(Math.abs(slowed.getState().enemies[0].y - oldY - 0.05) < 1e-10);
  assert.equal(shots(slowed).length, 0);
});

test('distant support towers do not slow or attack creatures', () => {
  const g = create();
  assert.equal(g.placeTower(0, 1, 8, 'dew-bell').ok, true);
  assert.equal(g.placeTower(0, 3, 2, 'wind-chime').ok, true);
  begin(g);
  advance(g, 20);
  const enemy = g.getState().enemies[0];
  assert.equal(enemy.speedMultiplier, 1);
  assert.equal(enemy.slowSourceId, null);
  assert.equal(enemy.health, 1000);
  assert.equal(shots(g).length, 0);
});

test('walking out of a bell radius restores full speed without a lingering debuff', () => {
  const g = create({
    waves: [{ count: 1, health: 1000, speed: 5, spawnInterval: 0.05, reward: 0 }],
  });
  assert.equal(g.placeTower(0, 3, 2, 'dew-bell').ok, true);
  begin(g);
  advance(g, 1);
  assert.equal(g.getState().enemies[0].speedMultiplier, 0.75);
  for (let ticks = 0; ticks < 50 && g.getState().enemies[0].speedMultiplier < 1; ticks++) {
    advance(g, 1);
  }
  const enemy = g.getState().enemies[0];
  assert.ok(Math.hypot(enemy.x - 3, enemy.y - 2) > 2.5);
  assert.equal(enemy.speedMultiplier, 1);
  assert.equal(enemy.slowSourceId, null);
  const oldY = enemy.y;
  advance(g, 1);
  assert.ok(Math.abs(g.getState().enemies[0].y - oldY - 0.25) < 1e-10);
});

test('breaching a support tower removes its derived effects immediately', () => {
  const corridor: GameMap = {
    schemaVersion: 1,
    id: 'support-breach',
    name: 'Support breach',
    width: 7,
    height: 9,
    terrainRows: ['#######', ...Array<string>(7).fill('###.###'), '#######'],
    supportedPlayerCounts: [1],
    buildZones: [
      {
        seatId: 0,
        tiles: [
          [3, 2],
          [3, 3],
          [3, 4],
          [3, 5],
          [3, 6],
        ],
      },
    ],
    spawns: [{ id: 'spawn', tile: [3, 1], goalId: 'goal' }],
    goals: [{ id: 'goal', tile: [3, 7] }],
  };
  for (const support of ['dew-bell', 'wind-chime'] as const) {
    const g = new GameSimulation(corridor, 1, {
      startingGold: 200,
      towerHealth: 5,
      towerDamage: 0,
      enemyDamage: 5,
      waves: [{ count: 1, health: 1000, speed: 1, spawnInterval: 0.05, reward: 0 }],
    });
    assert.equal(g.placeTower(0, 3, 2, support).ok, true);
    assert.equal(g.placeTower(0, 3, 4, 'watchtower').ok, true);
    if (support === 'wind-chime') assert.equal(g.getState().towers[1].stats.attackRateBonus, 0.1);
    begin(g);
    advance(g, 1);
    const state = g.getState();
    assert.equal(state.towers.length, 1);
    assert.equal(state.towers[0].stats.attackRateBonus, 0);
    assert.equal(state.towers[0].stats.auraSourceId, null);
    assert.equal(state.enemies[0].speedMultiplier, 1);
    assert.equal(state.enemies[0].slowSourceId, null);
    assert.equal(state.combatEvents.filter((event) => event.kind === 'destroy').length, 1);
  }
});

test('stone splash damages a cluster but caps each shot at eight distinct creatures', () => {
  const g = create({
    waves: [{ count: 12, health: 1000, speed: 0.05, spawnInterval: 0.05, reward: 0 }],
  });
  assert.equal(g.placeTower(0, 2, 2, 'stone-lobber').ok, true);
  begin(g);
  advance(g, 28);
  assert.equal(shots(g).length, 1);
  const before = new Map(g.getState().enemies.map((enemy) => [enemy.id, enemy.health]));
  assert.equal(before.size, 12);
  advance(g, 1);
  assert.equal(shots(g).length, 2);
  const damage = g.getState().enemies.map((enemy) => before.get(enemy.id)! - enemy.health);
  assert.equal(
    damage.filter((amount) => amount === TOWER_DEFINITIONS['stone-lobber'].damage).length,
    8,
  );
  assert.equal(damage.filter((amount) => amount === 0).length, 4);
  assert.equal(g.getState().combatEvents.filter((event) => event.kind === 'splash').length, 2);
});

test('splash kills each creature once and completes the wave without leaks', () => {
  const g = create({
    waves: [
      {
        count: 6,
        health: TOWER_DEFINITIONS['stone-lobber'].damage,
        speed: 0.05,
        spawnInterval: 0.05,
        reward: 17,
      },
    ],
  });
  assert.equal(g.placeTower(0, 2, 2, 'stone-lobber').ok, true);
  begin(g);
  advance(g, 29);
  const done = g.getState();
  assert.equal(done.phase, 'victory');
  assert.equal(done.kills, 6);
  assert.equal(done.leaks, 0);
  assert.equal(done.combatEvents.filter((event) => event.kind === 'kill').length, 6);
  assert.equal(done.gold[0], 994);
  advance(g, 20);
  assert.deepEqual(g.getState(), done);
});

test('stone splash leaves creatures outside the impact radius undamaged', () => {
  const g = create({
    waves: [{ count: 2, health: 1000, speed: 2, spawnInterval: 1.4, reward: 0 }],
  });
  assert.equal(g.placeTower(0, 2, 2, 'stone-lobber').ok, true);
  begin(g);
  advance(g, 28);
  const first = g.getState().enemies[0];
  assert.equal(first.health, 1000 - TOWER_DEFINITIONS['stone-lobber'].damage);
  advance(g, 1);
  const state = g.getState();
  assert.equal(shots(g).length, 2);
  assert.equal(state.enemies.length, 2);
  assert.equal(
    state.enemies.find((enemy) => enemy.id === first.id)!.health,
    1000 - TOWER_DEFINITIONS['stone-lobber'].damage,
  );
  assert.equal(
    state.enemies.find((enemy) => enemy.id !== first.id)!.health,
    1000 - TOWER_DEFINITIONS['stone-lobber'].damage,
  );
});
