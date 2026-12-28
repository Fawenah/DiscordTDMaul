import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOWER_DEFINITIONS,
  CARD_DEFINITIONS,
  getTowerUpgradeCost,
  getTowerUpgradePreview,
  getTowerRefund,
  type GameMap,
  type Tile,
  type TowerType,
  type VariantId,
} from '@woodland/contracts';
import { GameSimulation, type SimulationOptions, type WaveDefinition } from '../src/index.ts';

const map: GameMap = {
  schemaVersion: 1,
  id: 'paid-levels',
  name: 'Paid levels',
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
const durable: WaveDefinition = {
  count: 1,
  health: 10000,
  speed: 0.1,
  spawnInterval: 0.05,
  reward: 0,
};
function create(options: SimulationOptions = {}) {
  return new GameSimulation(map, 2, {
    startingGold: 100000,
    startingLives: 100,
    waves: [durable],
    ...options,
  });
}
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  max = 2000,
) {
  for (let i = 0; i < max; i++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (predicate(s)) return s;
    g.step();
  }
  assert.fail('checkpoint timed out');
}
function start(g: GameSimulation) {
  g.startMatch();
  g.startWave();
}
function tower(g: GameSimulation, type: TowerType = 'watchtower') {
  assert.equal(g.placeTower(0, 2, 2, type).ok, true);
  return g.getState().towers[0];
}

test('paid levels charge escalating costs on one instance and preview equals authoritative stats', () => {
  const g = create();
  const a = tower(g);
  g.placeTower(0, 4, 2);
  g.placeTower(1, 5, 3);
  const money = g.goldFor(0);
  assert.equal(g.upgradeTower(0, a.id).ok, true);
  assert.equal(g.upgradeTower(0, a.id).ok, true);
  const s = g.getState();
  assert.equal(s.towers[0].level, 3);
  assert.equal(s.towers[0].upgradeGold, 52);
  assert.equal(g.goldFor(0), money - 52);
  assert.equal(s.towers[0].stats.damage, TOWER_DEFINITIONS.watchtower.damage * 1.4);
  assert.equal(s.towers[1].level, 1);
  assert.equal(s.towers[2].level, 1);
  const preview = getTowerUpgradePreview(s.towers[0]);
  g.upgradeTower(0, a.id);
  assert.deepEqual(g.getState().towers[0].stats, preview);
});
test('upgrade rejection consumes no money and maximum level is enforced', () => {
  const g = create({ startingGold: 40 });
  const t = tower(g);
  assert.equal(g.upgradeTower(1, t.id).code, 'NOT_YOUR_TOWER');
  assert.equal(g.upgradeTower(2, t.id).code, 'INVALID_SEAT');
  assert.equal(g.upgradeTower(0, 'missing').code, 'TOWER_NOT_FOUND');
  assert.equal(g.upgradeTower(0, t.id).ok, true);
  const before = g.getState();
  assert.equal(g.upgradeTower(0, t.id).code, 'INSUFFICIENT_GOLD');
  assert.deepEqual(g.getState(), before);
  const rich = create({
    towerDamage: 100000,
    towerRange: 100,
    towerInterval: 0.05,
    waves: [
      { count: 250, health: 1, speed: 20, spawnInterval: 0.05, reward: 0, bounty: 1000 },
      durable,
    ],
  });
  const r = tower(rich);
  start(rich);
  until(rich, (s) => s.intermissionTicks === 200);
  while (rich.getState().towers[0].level < 20) assert.equal(rich.upgradeTower(0, r.id).ok, true);
  assert.equal(rich.upgradeTower(0, r.id).code, 'MAX_LEVEL');
  assert.equal(getTowerUpgradeCost('watchtower', 20), null);
  const wall = create();
  const w = tower(wall, 'wall');
  assert.equal(wall.upgradeTower(0, w.id).code, 'NOT_UPGRADEABLE');
});
test('support purchases improve their own control and aura with no health or repair', () => {
  const dew = create();
  const d = tower(dew, 'dew-bell');
  dew.upgradeTower(0, d.id);
  const ds = dew.getState().towers[0];
  assert.equal(ds.stats.range, 2.65);
  assert.equal(ds.stats.slowPercent, 0.26);
  assert.equal(ds.health, d.health);
  assert.equal(ds.stats.maxHealth, d.stats.maxHealth);
  const wind = create();
  const w = tower(wind, 'wind-chime');
  wind.placeTower(0, 3, 2);
  const before = wind.getState().towers[1];
  wind.upgradeTower(0, w.id);
  const ws = wind.getState().towers;
  assert.equal(ws[0].stats.auraPercent, 0.11);
  assert.equal(ws[0].stats.range, 2.65);
  assert.ok(ws[1].stats.attackInterval < before.stats.attackInterval);
  assert.equal(ws[1].stats.damage, before.stats.damage);
  // One-cell corridor forces a breach of the paid tower; upgrading cannot heal it.
  const corridor: GameMap = {
    ...map,
    id: 'breach-level',
    supportedPlayerCounts: [1],
    terrainRows: ['#######', '#..S..#', '###.###', '###.###', '###.###', '#..G..#', '#######'],
    buildZones: [{ seatId: 0, tiles: [[3, 3]] }],
  };
  corridor.terrainRows[1] = '#.....#';
  corridor.terrainRows[5] = '#.....#';
  const breach = new GameSimulation(corridor, 1, {
    startingGold: 1000,
    enemyDamage: 30,
    waves: [durable],
  });
  breach.placeTower(0, 3, 3, 'dew-bell');
  start(breach);
  const hurt = until(breach, (s) => s.towers[0].health < 100).towers[0];
  breach.upgradeTower(0, hurt.id);
  assert.equal(breach.getState().towers[0].health, hurt.health);
});
test('selling refunds invested gold and rebuilding starts at level one', () => {
  const g = create();
  const t = tower(g);
  g.upgradeTower(0, t.id);
  const upgraded = g.getState().towers[0];
  const gold = g.goldFor(0);
  assert.equal(getTowerRefund(upgraded), 30);
  g.sellTower(0, t.id);
  assert.equal(g.goldFor(0), gold + 30);
  const rebuilt = tower(g);
  assert.equal(rebuilt.level, 1);
  assert.equal(rebuilt.upgradeGold, 0);
});

function evolved(path: VariantId, prerequisite?: VariantId) {
  const boss: WaveDefinition = {
    count: 1,
    health: 1,
    speed: 20,
    spawnInterval: 0.05,
    reward: 0,
    boss: { health: 1, speed: 20, bounty: 1 },
  };
  for (let seed = 0; seed < 500; seed++) {
    const g = create({ seed, waves: prerequisite ? [boss, boss, durable] : [boss, durable] });
    for (const [x, y, type] of [
      [2, 2, 'watchtower'],
      [4, 2, 'dew-bell'],
      [2, 3, 'stone-lobber'],
      [4, 3, 'wind-chime'],
    ] as const)
      g.placeTower(0, x, y, type);
    // Upgrades survive the later evolution selection.
    const scope =
      path === 'wide-dew' ? 'dew-bell' : path === 'scatter-stone' ? 'stone-lobber' : 'watchtower';
    const target = g.getState().towers.find((t) => t.type === scope)!;
    g.upgradeTower(0, target.id);
    start(g);
    until(g, (s) => s.intermissionTicks === 200);
    let offer = g.getState().progression[0].offer!;
    const first = prerequisite ?? path;
    if (!offer.choices.some((c) => c.id === first)) continue;
    g.chooseReward(0, offer.id, first);
    if (prerequisite) {
      until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
      offer = g.getState().progression[0].offer!;
      if (!offer.choices.some((c) => c.id === path)) continue;
      g.chooseReward(0, offer.id, path);
    }
    for (const t of g.getState().towers) if (t.id !== target.id) g.sellTower(0, t.id);
    until(g, (s) => s.phase === 'wave');
    g.step();
    return g;
  }
  assert.fail('evolution seed missing');
}
test('Fire Bell paid ability power and evolved level persist', () => {
  const g = evolved('wide-dew');
  const t = g.getState().towers[0];
  assert.equal(t.level, 2);
  assert.equal(t.variant, 'wide-dew');
  const h = g.getState().enemies[0].health;
  g.step();
  assert.ok(Math.abs(h - g.getState().enemies[0].health - 0.36) < 1e-8);
});
test('leveled Ember burn and Cinder patches keep source power after selling', () => {
  for (const path of ['long-watch', 'scatter-stone'] as const) {
    const g = evolved(path, 'wide-dew');
    until(g, (s) => s.enemies.some((e) => e.health < 10000));
    const t = g.getState().towers[0];
    const h = g.getState().enemies[0].health;
    g.sellTower(0, t.id);
    g.step();
    const expected = path === 'long-watch' ? 0.24 : 0.3;
    assert.ok(Math.abs(h - g.getState().enemies[0].health - expected) < 1e-8);
  }
});

test('paid damage composes with seat cards and local items without consuming card headroom', () => {
  const quick: WaveDefinition = { count: 1, health: 1, speed: 20, spawnInterval: 0.05, reward: 0 };
  let cardChecked = false;
  let itemChecked = false;
  for (let seed = 0; seed < 100 && (!cardChecked || !itemChecked); seed++) {
    if (!cardChecked) {
      const g = create({ seed, waves: [quick, durable] });
      const first = tower(g);
      g.placeTower(0, 4, 2);
      g.upgradeTower(0, first.id);
      start(g);
      until(g, (s) => s.intermissionTicks === 200);
      const offer = g.getState().progression[0].offer!;
      const choice = offer.choices.find(
        (c) => c.kind === 'card' && CARD_DEFINITIONS[c.cardId].bonuses.damage,
      );
      if (choice?.kind === 'card') {
        const bonus = CARD_DEFINITIONS[choice.cardId].bonuses.damage!;
        assert.equal(g.chooseReward(0, offer.id, choice.id).ok, true);
        const [a, b] = g.getState().towers;
        assert.ok(
          Math.abs(a.stats.damage - TOWER_DEFINITIONS.watchtower.damage * (1 + bonus) * 1.2) < 1e-8,
        );
        assert.ok(
          Math.abs(b.stats.damage - TOWER_DEFINITIONS.watchtower.damage * (1 + bonus)) < 1e-8,
        );
        const preview = getTowerUpgradePreview(a);
        g.upgradeTower(0, a.id);
        const actual = g.getState().towers[0].stats;
        assert.ok(Math.abs(actual.abilityPower - preview!.abilityPower) < 1e-8);
        assert.ok(Math.abs(actual.damage - preview!.damage) < 1e-8);
        cardChecked = true;
      }
    }
    if (!itemChecked) {
      const g = create({
        seed,
        waves: [{ ...quick, boss: { health: 1, speed: 20, bounty: 1 } }, durable],
      });
      const first = tower(g);
      g.placeTower(0, 4, 2);
      g.upgradeTower(0, first.id);
      start(g);
      until(g, (s) => s.intermissionTicks === 200);
      const offer = g.getState().progression[0].offer!;
      const item = offer.choices.find((c) => c.kind === 'item' && c.itemId === 'sunstone');
      if (item) {
        g.chooseReward(0, offer.id, item.id);
        const stored = g.getState().progression[0].storage[0];
        g.equipItem(0, stored.id, first.id);
        const [a, b] = g.getState().towers;
        assert.equal(a.level, 2);
        assert.ok(
          Math.abs(a.stats.damage - TOWER_DEFINITIONS.watchtower.damage * 1.5 * 1.2) < 1e-8,
        );
        assert.equal(b.stats.damage, TOWER_DEFINITIONS.watchtower.damage);
        const gold = g.goldFor(0);
        g.sellTower(0, a.id);
        assert.equal(g.goldFor(0), gold + 30);
        assert.deepEqual(g.getState().progression[0].storage, [stored]);
        itemChecked = true;
      }
    }
  }
  assert.ok(cardChecked);
  assert.ok(itemChecked);
});
