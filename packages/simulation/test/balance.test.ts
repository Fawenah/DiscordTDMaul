import assert from 'node:assert/strict';
import test from 'node:test';
import { type GameMap, type Tile } from '@woodland/contracts';
import { GameSimulation, type SimulationOptions, type WaveDefinition } from '../src/index.ts';
import { BalanceRecorder } from '../src/balance.ts';
const map: GameMap = {
  schemaVersion: 1,
  id: 'balance-test',
  name: 'Balance test',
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
const wave: WaveDefinition = {
  count: 1,
  health: 10,
  speed: 0.1,
  spawnInterval: 0.05,
  reward: 20,
  bounty: 7,
};
function create(options: SimulationOptions = {}) {
  return new GameSimulation(map, 2, {
    startingGold: 10000,
    startingLives: 100,
    collectBalanceDiagnostics: true,
    waves: [wave],
    ...options,
  });
}
function start(g: GameSimulation) {
  g.startMatch();
  g.startWave();
}
function until(
  g: GameSimulation,
  p: (s: ReturnType<GameSimulation['getState']>) => boolean,
  max = 2000,
) {
  for (let i = 0; i < max; i++) {
    const s = g.getState();
    assert.equal(s.simulationError, null);
    if (p(s)) return s;
    g.step();
  }
  assert.fail('checkpoint timeout');
}

test('balance diagnostics disabled by default, option validated, detached and reset with match', () => {
  const off = new GameSimulation(map);
  assert.equal(off.getBalanceReport(), null);
  assert.throws(
    () => create({ collectBalanceDiagnostics: 'yes' as unknown as boolean }),
    /Invalid simulation option/,
  );
  const g = create({ towerDamage: 100 });
  g.placeTower(0, 2, 2);
  start(g);
  until(g, (s) => s.phase === 'victory');
  const r = g.getBalanceReport()!;
  assert.equal(r.waves[0].kills, 2);
  r.waves[0].kills = 100;
  r.waves.length = 0;
  assert.equal(g.getBalanceReport()!.waves[0].kills, 2);
  assert.equal(g.reset().ok, true);
  assert.deepEqual(g.getBalanceReport(), { schemaVersion: 1, waves: [] });
});
test('actual damage clamps overkill, armor applies before accounting and bonuses reach every active seat', () => {
  const g = create({ towerDamage: 100, waves: [{ ...wave, species: 'armored' }] });
  g.placeTower(0, 2, 2);
  g.placeTower(0, 4, 3, 'wind-chime');
  start(g);
  g.step();
  const firstHit = g.getBalanceReport()!.waves[0];
  assert.equal(firstHit.damage, 13.5);
  assert.equal(firstHit.kills, 1);
  assert.equal(firstHit.completed, false);
  assert.equal(firstHit.ticks, 1);
  until(g, (s) => s.phase === 'victory');
  const w = g.getBalanceReport()!.waves[0];
  assert.equal(w.damage, 27);
  assert.equal(w.kills, 2);
  assert.equal(w.killGold, 14);
  assert.equal(w.waveGold, 40);
  assert.equal(w.completed, true);
  assert.ok(w.ticks > 1);
  assert.deepEqual(w.seats, [
    { seatId: 0, killGold: 14, waveGold: 20 },
    { seatId: 1, killGold: 0, waveGold: 20 },
  ]);
  assert.equal(w.towers.find((t) => t.type === 'watchtower')!.damage, 27);
  assert.equal(w.towers.find((t) => t.type === 'wind-chime')!.damage, 0);
  const armor = create({ towerDamage: 8, waves: [{ ...wave, species: 'armored', health: 100 }] });
  armor.placeTower(0, 2, 2);
  start(armor);
  armor.step();
  assert.equal(armor.getBalanceReport()!.waves[0].damage, 5.6);
});
test('leaks count actual shared life damage, failed wave and combat-only fixed ticks', () => {
  const g = create({
    startingLives: 3,
    waves: [
      { ...wave, count: 1, speed: 20, boss: { health: 10, speed: 20, bounty: 20, leakDamage: 3 } },
    ],
  });
  assert.equal(g.step(), false);
  start(g);
  g.step();
  const first = g.getBalanceReport()!.waves[0].ticks;
  assert.equal(first, 1);
  until(g, (s) => s.phase === 'defeat');
  const w = g.getBalanceReport()!.waves[0];
  assert.equal(w.leaks, 3);
  assert.equal(w.lifeDamage, 3);
  assert.equal(w.completed, false);
  assert.equal(w.waveGold, 0);
  const ticks = w.ticks;
  g.step();
  assert.equal(g.getBalanceReport()!.waves[0].ticks, ticks);
  const phases = create({ towerDamage: 100, waves: [wave, wave] });
  phases.placeTower(0, 2, 2);
  start(phases);
  until(phases, (s) => s.intermissionTicks === 200);
  const ended = phases.getBalanceReport()!.waves[0].ticks;
  for (let i = 0; i < 50; i++) phases.step();
  assert.equal(phases.getBalanceReport()!.waves[0].ticks, ended);
});
test('lingering burn credits its sold source damage, kill and actual bounty once', () => {
  const boss: WaveDefinition = {
    ...wave,
    health: 1,
    speed: 20,
    reward: 0,
    boss: { health: 1, speed: 20, bounty: 1 },
  };
  for (let seed = 0; seed < 500; seed++) {
    const g = create({ seed, waves: [boss, boss, wave] });
    g.placeTower(0, 2, 2);
    g.placeTower(0, 4, 2, 'dew-bell');
    start(g);
    until(g, (s) => s.intermissionTicks === 200);
    let offer = g.getState().progression[0].offer!;
    if (!offer.choices.some((c) => c.id === 'wide-dew')) continue;
    g.chooseReward(0, offer.id, 'wide-dew');
    until(g, (s) => s.wave === 2 && s.intermissionTicks === 200);
    offer = g.getState().progression[0].offer!;
    if (!offer.choices.some((c) => c.id === 'long-watch')) continue;
    g.chooseReward(0, offer.id, 'long-watch');
    const bell = g.getState().towers.find((t) => t.type === 'dew-bell')!;
    g.sellTower(0, bell.id);
    until(g, (s) => s.wave === 3 && s.enemies.some((e) => e.burnTicks > 0));
    const t = g.getState().towers[0];
    g.sellTower(0, t.id);
    until(g, (s) => s.phase === 'victory');
    const w = g.getBalanceReport()!.waves[2];
    assert.ok(Math.abs(w.damage - 10) < 1e-8);
    assert.equal(w.kills, 1);
    assert.equal(w.killGold, 7);
    assert.equal(w.towers[0].towerId, t.id);
    assert.equal(w.towers[0].kills, 1);
    return;
  }
  assert.fail('burn checkpoint seed unavailable');
});
test('diagnostic recorder bounds extraordinary tower churn and wave count', () => {
  const r = new BalanceRecorder();
  for (let i = 0; i < 4097; i++) r.register(`tower-${i}`, 0, 'watchtower');
  for (let i = 1; i <= 21; i++) r.begin(i, 1);
  const report = r.report();
  assert.equal(report.truncated, true);
  assert.equal(report.waves.length, 20);
  assert.equal(report.waves[0].towers.length, 4096);
});

test('item kill income and wave income record actual credited gold', () => {
  const boss: WaveDefinition = {
    ...wave,
    health: 1,
    speed: 20,
    reward: 0,
    boss: { health: 1, speed: 20, bounty: 1 },
  };
  for (const itemId of ['bounty-banner', 'harvest-charm'] as const) {
    let checked = false;
    for (let seed = 0; seed < 100; seed++) {
      const g = create({ seed, towerDamage: 100, waves: [boss, wave] });
      g.placeTower(0, 2, 2);
      start(g);
      until(g, (s) => s.intermissionTicks === 200);
      const offer = g.getState().progression[0].offer!;
      const choice = offer.choices.find((c) => c.kind === 'item' && c.itemId === itemId);
      if (!choice) continue;
      g.chooseReward(0, offer.id, choice.id);
      const stored = g.getState().progression[0].storage[0];
      g.equipItem(0, stored.id, g.getState().towers[0].id);
      const before = g.goldFor(0);
      until(g, (s) => s.phase === 'victory');
      const w = g.getBalanceReport()!.waves[1];
      assert.equal(w.killGold, itemId === 'bounty-banner' ? 16 : 14);
      assert.equal(w.waveGold, itemId === 'harvest-charm' ? 45 : 40);
      assert.equal(g.goldFor(0) - before, w.seats[0].killGold + w.seats[0].waveGold);
      assert.equal(w.towers[0].killGold, w.killGold);
      checked = true;
      break;
    }
    assert.ok(checked, `Missing ${itemId} checkpoint`);
  }
});
