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
  type VariantId,
} from '@woodland/contracts';
import { GameSimulation, DEFAULT_WAVES, type WaveDefinition } from '../src/index.ts';
const map: GameMap = {
  schemaVersion: 1,
  id: 'ability-checkpoint',
  name: 'Ability checkpoint',
  width: 9,
  height: 13,
  terrainRows: ['#########', ...Array<string>(11).fill('#.......#'), '#########'],
  supportedPlayerCounts: [1, 2],
  buildZones: [
    {
      seatId: 0,
      tiles: Array.from(
        { length: 77 },
        (_, i) => [(i % 7) + 1, Math.floor(i / 7) + 1] as Tile,
      ).filter(([x, y]) => !(x === 4 && (y === 1 || y === 11)) && !(x === 7 && y === 10)),
    },
    { seatId: 1, tiles: [[7, 10]] },
  ],
  spawns: [{ id: 'spawn', tile: [4, 1], goalId: 'goal' }],
  goals: [{ id: 'goal', tile: [4, 11] }],
};
const boss: WaveDefinition = {
  count: 1,
  health: 1,
  speed: 20,
  spawnInterval: 0.05,
  reward: 0,
  boss: { health: 1, speed: 20, bounty: 20 },
};
const durable: WaveDefinition = {
  count: 1,
  health: 100,
  speed: 0.1,
  spawnInterval: 0.05,
  reward: 0,
};
function until(
  g: GameSimulation,
  predicate: (s: ReturnType<GameSimulation['getState']>) => boolean,
  limit = 500,
) {
  for (let i = 0; i < limit; i++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (predicate(s)) return s;
    g.step();
  }
  assert.fail('checkpoint timed out');
}
function advance(g: GameSimulation, n: number) {
  for (let i = 0; i < n; i++) g.step();
}
function pick(g: GameSimulation, id: string) {
  const offer = g.getState().progression[0].offer!;
  assert.ok(offer.choices.some((c) => c.id === id));
  assert.equal(g.chooseReward(0, offer.id, id).ok, true);
}
function evolved(path: VariantId, prerequisite?: VariantId, health = 100) {
  for (let seed = 0; seed < 500; seed++) {
    const g = new GameSimulation(map, 2, {
      seed,
      startingGold: 10000,
      startingLives: 1000,
      waves: prerequisite ? [boss, boss, { ...durable, health }] : [boss, { ...durable, health }],
    });
    g.placeTower(0, 3, 2, 'watchtower');
    g.placeTower(0, 5, 2, 'dew-bell');
    g.placeTower(0, 5, 3, 'wind-chime');
    g.placeTower(0, 3, 3, 'stone-lobber');
    g.startMatch();
    g.startWave();
    until(g, (s) => s.intermissionTicks === 200);
    const first = prerequisite ?? path;
    if (!g.getState().progression[0].offer!.choices.some((c) => c.id === first)) continue;
    pick(g, first);
    if (prerequisite) {
      until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
      if (!g.getState().progression[0].offer!.choices.some((c) => c.id === path)) continue;
      pick(g, path);
    }
    // Retain only the tested evolved tower. Build history and selected prerequisite survive sales.
    const scope = VARIANT_DEFINITIONS[path].scope;
    for (const t of g.getState().towers) if (t.type !== scope) g.sellTower(0, t.id);
    until(g, (s) => s.phase === 'wave');
    g.step();
    if (scope === 'watchtower' || scope === 'stone-lobber')
      until(g, (s) => s.enemies.some((e) => e.health < health));
    return g;
  }
  assert.fail(`Missing seeded evolution ${path}`);
}
test('catalog defines ability branches, seat prerequisites, rare legendary and three universal items', () => {
  assert.equal(DEFAULT_WAVES.length, 15);
  assert.ok(DEFAULT_WAVES[4].boss);
  assert.ok(DEFAULT_WAVES[9].boss);
  assert.ok(DEFAULT_WAVES[14].boss);
  assert.deepEqual(VARIANT_DEFINITIONS['swift-watch'].requiresBuilt, ['wind-chime']);
  assert.deepEqual(VARIANT_DEFINITIONS['scatter-stone'].requires, ['wide-dew']);
  assert.deepEqual(VARIANT_DEFINITIONS['heavy-stone'].requires, ['deep-dew']);
  assert.equal(
    Object.keys(CARD_DEFINITIONS)
      .filter((id) => id.startsWith('bounty-purse'))
      .join(','),
    'bounty-purse-legendary',
  );
  assert.equal(CARD_DEFINITIONS['bounty-purse-legendary'].bonuses.killGoldPercent, 0.01);
  assert.equal(ITEM_DEFINITIONS['bounty-banner'].scope, 'attack');
  assert.equal(Object.values(ITEM_DEFINITIONS).filter((d) => d.scope === 'all').length, 3);
  for (const path of Object.values(VARIANT_DEFINITIONS)) assert.deepEqual(path.bonuses, {});
});
test('Rapid Fire fires three shots spaced two ticks apart without replacing basic damage', () => {
  const g = evolved('swift-watch');
  const first = g.getState();
  assert.equal(first.enemies[0].health, 100 - TOWER_DEFINITIONS.watchtower.damage);
  advance(g, 1);
  assert.equal(g.getState().enemies[0].health, 100 - TOWER_DEFINITIONS.watchtower.damage);
  advance(g, 1);
  assert.equal(g.getState().enemies[0].health, 100 - 2 * TOWER_DEFINITIONS.watchtower.damage);
  advance(g, 2);
  assert.equal(g.getState().enemies[0].health, 100 - 3 * TOWER_DEFINITIONS.watchtower.damage);
  assert.equal(g.getState().towers[0].stats.damage, TOWER_DEFINITIONS.watchtower.damage);
});
test('Ember Watchtower burns after the source is sold, crediting a single owner bounty', () => {
  const g = evolved('long-watch', 'wide-dew');
  assert.equal(g.getState().enemies[0].burnTicks, 60);
  const t = g.getState().towers[0];
  g.sellTower(0, t.id);
  const start = g.getState();
  advance(g, 60);
  assert.equal(g.getState().enemies[0].burnTicks, 0);
  assert.ok(
    Math.abs(g.getState().enemies[0].health - (100 - TOWER_DEFINITIONS.watchtower.damage - 12)) <
      1e-8,
  );
  assert.equal(g.getState().gold[1], start.gold[1]);
});
test('Cinder patches remain after sale, expire in fixed steps and are detached in snapshots', () => {
  const g = evolved('scatter-stone', 'wide-dew');
  const s = g.getState();
  assert.equal(s.groundEffects.length, 1);
  assert.equal(s.groundEffects[0].remainingTicks, 60);
  s.groundEffects[0].remainingTicks = 1;
  assert.equal(g.getState().groundEffects[0].remainingTicks, 60);
  g.sellTower(0, s.towers[0].id);
  advance(g, 20);
  assert.ok(g.getState().enemies[0].health < 100 - TOWER_DEFINITIONS['stone-lobber'].damage - 4);
  advance(g, 40);
  assert.deepEqual(g.getState().groundEffects, []);
});
test('Frost splash keeps timed slow after sale and then restores walking speed', () => {
  const g = evolved('heavy-stone', 'deep-dew');
  assert.equal(g.getState().enemies[0].chillTicks, 40);
  assert.equal(g.getState().enemies[0].speedMultiplier, 0.65);
  g.sellTower(0, g.getState().towers[0].id);
  advance(g, 40);
  assert.equal(g.getState().enemies[0].speedMultiplier, 1);
});
test('Fire Bell retains slow, continuously damages, and duplicate overlapping bells do not stack', () => {
  const g = evolved('wide-dew');
  assert.equal(g.getState().enemies[0].speedMultiplier, 0.75);
  const before = g.getState().enemies[0].health;
  g.placeTower(0, 4, 3, 'dew-bell');
  advance(g, 10);
  assert.ok(Math.abs(g.getState().enemies[0].health - (before - 3)) < 1e-8);
});
test('Ice Bell freeze is seeded, short and cannot immediately freeze the same enemy again', () => {
  const g = evolved('deep-dew');
  const frozen = until(g, (s) => s.enemies.some((e) => e.freezeTicks > 0), 400);
  assert.equal(frozen.enemies[0].speedMultiplier, 0);
  const pos = [frozen.enemies[0].x, frozen.enemies[0].y];
  advance(g, 5);
  assert.deepEqual([g.getState().enemies[0].x, g.getState().enemies[0].y], pos);
  advance(g, 5);
  assert.equal(g.getState().enemies[0].freezeTicks, 0);
  advance(g, 39);
  assert.equal(g.getState().enemies[0].freezeTicks, 0);
});
test('War Chime adds own-only strongest damage aura while retaining speed aura', () => {
  const g = evolved('far-song');
  g.placeTower(0, 4, 3);
  g.placeTower(0, 4, 4, 'wind-chime');
  g.placeTower(1, 7, 10);
  const s = g.getState();
  const own = s.towers.find((t) => t.type === 'watchtower' && t.seatId === 0)!;
  assert.equal(own.stats.damage, TOWER_DEFINITIONS.watchtower.damage * 1.2);
  assert.equal(own.stats.attackRateBonus, 0.1);
  assert.ok(own.stats.damageAuraSourceId);
  assert.equal(
    s.towers.find((t) => t.seatId === 1)!.stats.damage,
    TOWER_DEFINITIONS.watchtower.damage,
  );
});
test('Bounty Chime counts live own towers with strongest aura and drops bonus on sale', () => {
  const g = evolved('storm-song');
  g.placeTower(0, 4, 3);
  g.placeTower(0, 4, 4, 'wind-chime');
  let s = g.getState();
  assert.equal(s.towers.find((t) => t.type === 'watchtower')!.stats.auraIncomePercent, 0.03);
  g.sellTower(0, s.towers.find((t) => t.x === 4 && t.y === 4)!.id);
  s = g.getState();
  assert.equal(s.towers.find((t) => t.type === 'watchtower')!.stats.auraIncomePercent, 0.02);
});

test('orphaned burn final hit pays the originating seat once, without lost tower item bonus', () => {
  const g = evolved('long-watch', 'wide-dew', 10);
  const tower = g.getState().towers[0];
  g.sellTower(0, tower.id);
  const before = g.getState();
  const after = until(g, (s) => s.phase === 'victory');
  assert.equal(after.kills, before.kills + 1);
  assert.equal(after.gold[0] - before.gold[0], 2);
  assert.equal(after.gold[1], before.gold[1]);
  advance(g, 20);
  assert.equal(g.getState().gold[0], after.gold[0]);
});
test('fire patches and Fire Bell stack distinct abilities while duplicate patches do not', () => {
  const g = evolved('scatter-stone', 'wide-dew');
  const tower = g.getState().towers[0];
  g.sellTower(0, tower.id);
  g.placeTower(0, 5, 2, 'dew-bell');
  const before = g.getState().enemies[0].health;
  advance(g, 10);
  assert.ok(Math.abs(g.getState().enemies[0].health - (before - 5.5)) < 1e-8);
});
function incomeScenario(id: string, bossDraft: boolean) {
  // Search the independent deterministic injection roll first; no lengthy simulation is needed.
  for (let seed = 0; seed < 20000; seed++) {
    if (!bossDraft) {
      let state = (seed ^ Math.imul(1, 0x85ebca6b) ^ Math.imul(1, 0xc2b2ae35) ^ 0x1e6e9d) >>> 0;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      if (state / 4294967296 >= 0.001) continue;
    }
    const g = new GameSimulation(map, 2, {
      seed,
      startingGold: 10000,
      startingLives: 1000,
      towerDamage: 1000,
      towerRange: 100,
      towerInterval: 0.05,
      waves: [
        bossDraft ? boss : { ...boss, boss: undefined },
        { ...durable, count: 50, health: 1, speed: 20, spawnInterval: 0.05 },
      ],
    });
    g.placeTower(0, 3, 2);
    g.placeTower(0, 5, 2);
    g.startMatch();
    g.startWave();
    until(g, (s) => s.intermissionTicks === 200);
    if (!g.getState().progression[0].offer!.choices.some((c) => c.id === id)) continue;
    pick(g, id);
    return g;
  }
  assert.fail(`Missing income scenario ${id}`);
}
test('legendary +1% bounty accumulates fractional income and is never offered again after selection', () => {
  const g = incomeScenario('bounty-purse-legendary', false);
  const before = g.getState();
  assert.equal(before.progression[0].cards['bounty-purse-legendary'], 1);
  const after = until(g, (s) => s.phase === 'victory');
  assert.equal(after.gold[0] - before.gold[0], 101);
  assert.equal(after.gold[1], before.gold[1]);
  assert.ok(
    Object.entries(after.progression[0].cards).every(
      ([id]) => !id.startsWith('bounty-purse') || id === 'bounty-purse-legendary',
    ),
  );
  assert.equal(g.reset().ok, true);
  assert.deepEqual(g.getState().progression[0].builtTypes, []);
});
test('Bounty banner pays only equipped final hits and cannot equip a support tower', () => {
  for (const source of [0, 1]) {
    const g = incomeScenario('bounty-banner', true);
    g.sellTower(0, g.getState().towers[1].id);
    if (source === 1) g.placeTower(0, 7, 8, 'stone-lobber');
    g.placeTower(0, 5, 3, 'dew-bell');
    const item = g.getState().progression[0].storage[0];
    assert.equal(
      g.equipItem(0, item.id, g.getState().towers.find((t) => t.type === 'dew-bell')!.id).ok,
      false,
    );
    assert.equal(g.equipItem(0, item.id, g.getState().towers[source].id).ok, true);
    const before = g.getState();
    const after = until(g, (s) => s.phase === 'victory');
    assert.equal(after.gold[0] - before.gold[0], source === 0 ? 150 : 100);
  }
});
