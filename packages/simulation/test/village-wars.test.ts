import assert from 'node:assert/strict';
import test from 'node:test';
import { CARD_DEFINITIONS, VILLAGE_SENDS, type GameMap, type Tile } from '@woodland/contracts';
import { GameSimulation, starterMap, type SimulationOptions } from '../src/index.ts';

function lanes(n = 2): GameMap {
  const width = n * 3 + 1;
  const row = '#' + '..#'.repeat(n);
  return {
    schemaVersion: 1,
    id: 'competitive-checkpoint',
    name: 'Close competitive lanes',
    mode: 'village-wars',
    width,
    height: 8,
    terrainRows: ['#'.repeat(width), ...Array<string>(6).fill(row), '#'.repeat(width)],
    supportedPlayerCounts: Array.from({ length: n }, (_, i) => i + 1),
    buildZones: Array.from({ length: n }, (_, seatId) => ({
      seatId,
      tiles: Array.from(
        { length: 12 },
        (_, i) => [seatId * 3 + 1 + (i % 2), Math.floor(i / 2) + 1] as Tile,
      ).filter(([x, y]) => !(x === seatId * 3 + 1 && (y === 1 || y === 6))),
    })),
    spawns: Array.from({ length: n }, (_, i) => ({
      id: `spawn-${i}`,
      tile: [i * 3 + 1, 1],
      goalId: `goal-${i}`,
    })),
    goals: Array.from({ length: n }, (_, i) => ({ id: `goal-${i}`, tile: [i * 3 + 1, 6] })),
    lanes: Array.from({ length: n }, (_, seatId) => ({
      seatId,
      spawnId: `spawn-${seatId}`,
      goalId: `goal-${seatId}`,
    })),
  };
}

function game(n = 2, options: SimulationOptions = {}) {
  return new GameSimulation(lanes(n), n, { startingGold: 10000, startingLives: 100, ...options });
}
function steps(g: GameSimulation, n: number) {
  for (let i = 0; i < n; i++) assert.equal(g.step(), true);
}
function send(g: GameSimulation, seat: number, type: keyof typeof VILLAGE_SENDS = 'leafling') {
  assert.equal(g.sendMonster(seat, type).ok, true);
  steps(g, 2);
}

test('Village starts continuous, freezes roster in sorted ring and pays only every 300 steps', () => {
  const g = game(3, { startingGold: 80 });
  assert.equal(g.sendMonster(0, 'leafling').code, 'INVALID_PHASE');
  assert.equal(g.startMatch([2, 0]).ok, true);
  assert.equal(g.phase, 'wave');
  assert.equal(g.startWave().code, 'NO_WAVES');
  assert.equal(g.getState().wave, 0);
  assert.equal(g.getState().remainingToSpawn, 0);
  assert.equal(g.getState().villageWars!.seats[0].nextSeatId, 2);
  assert.equal(g.getState().villageWars!.seats[2].nextSeatId, 0);
  steps(g, 299);
  assert.equal(g.goldFor(0), 80);
  assert.equal(g.getState().enemies.length, 0);
  steps(g, 1);
  assert.equal(g.goldFor(0), 90);
  assert.equal(g.goldFor(1), 80);
  assert.equal(g.getState().villageWars!.incomeTicks, 300);
});

test('send charges once, grows income immediately, rejects invalid/funds/cadence and shares boss cooldown', () => {
  const g = game(2, { startingGold: 1000 });
  g.startMatch();
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  assert.equal(g.goldFor(0), 995);
  assert.equal(g.getState().villageWars!.seats[0].income, 11);
  assert.equal(g.getState().enemies[0].senderSeatId, 0);
  assert.equal(g.sendMonster(0, 'runner').code, 'SEND_COOLDOWN');
  assert.equal(g.goldFor(0), 995);
  steps(g, 2);
  assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
  steps(g, 2);
  assert.equal(g.sendMonster(0, 'moss-elder').code, 'BOSS_COOLDOWN');
  assert.equal(g.getState().villageWars!.seats[0].bossCooldownTicks, 1198);
  assert.equal(g.sendMonster(0, 'not-real' as 'leafling').code, 'INVALID_MONSTER');
  steps(g, 1198);
  assert.equal(g.sendMonster(0, 'moss-elder').ok, true);
  const poor = game(1, { startingGold: 0 });
  poor.startMatch();
  assert.equal(poor.sendMonster(0, 'leafling').code, 'INSUFFICIENT_GOLD');
  assert.equal(poor.getState().villageWars!.seats[0].sent, 0);
});

test('three-lane relays retain creature ID/source and remaining health, including sender and wraparound', () => {
  const g = game(3, { towerDamage: 1, towerRange: 8, towerInterval: 60 });
  assert.equal(g.placeTower(1, 5, 2).ok, true);
  g.startMatch();
  g.sendMonster(0, 'leafling');
  const original = g.getState().enemies[0];
  let previous = 'goal-1';
  const visited: string[] = [];
  for (let i = 0; i < 100; i++) {
    g.step();
    const enemy = g.getState().enemies[0];
    assert.ok(enemy);
    assert.equal(enemy.id, original.id);
    assert.equal(enemy.senderSeatId, 0);
    if (enemy.goalId !== previous) {
      visited.push(enemy.goalId);
      previous = enemy.goalId;
      assert.equal(enemy.health, original.health - 1);
      assert.equal(enemy.toX, null);
      assert.equal(enemy.burnTicks, 0);
      assert.equal(enemy.freezeTicks, 0);
      assert.equal(enemy.chillTicks, 0);
    }
  }
  assert.deepEqual(visited.slice(0, 3), ['goal-2', 'goal-0', 'goal-1']);
});

test('multiplayer ordinary and boss leaks steal one life for the original sender across relays', () => {
  for (const type of ['leafling', 'meadow-warden'] as const) {
    const g = game(3, { startingLives: 2 });
    g.startMatch();
    assert.equal(g.sendMonster(0, type).ok, true);
    for (let leaks = 1; leaks <= 2; leaks++) {
      for (let tick = 0; tick < 200 && g.getState().leaks < leaks; tick++) g.step();
      const state = g.getState();
      assert.equal(state.leaks, leaks);
      assert.deepEqual(
        state.seatLives.map((seat) => seat.lives),
        leaks === 1 ? [3, 1, 2] : [4, 1, 1],
      );
      assert.equal(state.seatLives[0].maxLives, 2 + leaks);
      assert.equal(
        state.seatLives.reduce((total, seat) => total + seat.lives, 0),
        6,
      );
    }
    // On the third lap segment the sender receives its own creature: no life is created or lost.
    for (let tick = 0; tick < 200 && g.getState().leaks < 3; tick++) g.step();
    assert.equal(g.getState().leaks, 3);
    assert.deepEqual(
      g.getState().seatLives.map((seat) => seat.lives),
      [4, 1, 1],
    );
  }
});

test('two-player life stealing credits the final life before declaring the winner', () => {
  const g = game(2, { startingLives: 1 });
  g.startMatch();
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  for (let tick = 0; tick < 200 && g.phase === 'wave'; tick++) g.step();
  const state = g.getState();
  assert.equal(state.phase, 'victory');
  assert.deepEqual(
    state.seatLives.map((seat) => seat.lives),
    [2, 0],
  );
  assert.equal(state.seatLives[0].maxLives, 2);
  assert.deepEqual(state.winnerSeatIds, [0]);
});

test('eliminated senders cannot steal lives or revive through their surviving sends', () => {
  const g = game(3, { startingLives: 1 });
  g.startMatch();
  // The boss stays alive after its sender falls to the faster Leafling.
  assert.equal(g.sendMonster(0, 'meadow-warden').ok, true);
  assert.equal(g.sendMonster(2, 'leafling').ok, true);
  for (let tick = 0; tick < 200 && g.getState().seatLives[0].status === 'alive'; tick++) g.step();
  assert.deepEqual(
    g.getState().seatLives.map((seat) => seat.lives),
    [0, 1, 2],
  );
  for (let tick = 0; tick < 200 && g.phase === 'wave'; tick++) g.step();
  const state = g.getState();
  assert.equal(state.phase, 'victory');
  assert.deepEqual(
    state.seatLives.map((seat) => seat.lives),
    [0, 0, 2],
  );
  assert.deepEqual(state.winnerSeatIds, [2]);
});

test('one starting competitor still loses lives even with empty multiplayer seats', () => {
  const g = game(3, { startingLives: 2 });
  g.startMatch([0]);
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  for (let tick = 0; tick < 200 && g.getState().leaks < 1; tick++) g.step();
  assert.equal(g.getState().leaks, 1);
  assert.equal(g.getState().seatLives[0].lives, 1);
  for (let tick = 0; tick < 200 && g.phase === 'wave'; tick++) g.step();
  assert.equal(g.phase, 'defeat');
});

test('elimination removes towers and safely reroutes every victim of the dead lane, solo ends at zero', () => {
  const g = game(3, { startingLives: 1, towerDamage: 0 });
  g.placeTower(1, 5, 2);
  g.placeTower(1, 5, 3, 'dew-bell');
  g.startMatch();
  send(g, 0);
  send(g, 0);
  const ids = g.getState().enemies.map((e) => e.id);
  for (let i = 0; i < 100 && g.getState().seatLives[1].status === 'alive'; i++) g.step();
  let state = g.getState();
  assert.equal(state.seatLives[1].status, 'eliminated');
  assert.equal(state.towers.filter((t) => t.seatId === 1).length, 0);
  assert.deepEqual(
    state.enemies.map((e) => e.id),
    ids,
  );
  assert.ok(state.enemies.every((e) => e.goalId === 'goal-2' && e.toX === null && e.fromY === 1));
  assert.equal(state.seatLives[2].lives, 1);
  assert.equal(g.sendMonster(1, 'leafling').code, 'SEAT_ELIMINATED');
  for (let i = 0; i < 100 && g.phase === 'wave'; i++) g.step();
  state = g.getState();
  assert.equal(state.phase, 'victory');
  assert.deepEqual(state.winnerSeatIds, [0]);
  const solo = game(1, { startingLives: 2 });
  solo.startMatch();
  solo.sendMonster(0, 'meadow-warden');
  for (let i = 0; i < 200 && solo.getState().seatLives[0].lives === 2; i++) solo.step();
  assert.equal(solo.getState().seatLives[0].lives, 1);
  assert.equal(solo.phase, 'wave');
  for (let i = 0; i < 200 && solo.phase === 'wave'; i++) solo.step();
  assert.equal(solo.phase, 'defeat');
  assert.equal(solo.reset().ok, true);
  assert.equal(solo.getState().villageWars!.seats[0].sent, 0);
});

test('sender receives ordinary and boss rewards FIFO while defender retains kill bounty; timers/rerolls preserve drafts', () => {
  const g = game(2, { towerDamage: 100000, towerRange: 8, towerInterval: 0.05 });
  g.placeTower(0, 2, 2);
  g.placeTower(0, 2, 3, 'dew-bell');
  g.placeTower(1, 5, 2);
  g.startMatch();
  const defendingGold = g.goldFor(1);
  for (let i = 0; i < 19; i++) send(g, 0);
  assert.equal(g.getState().progression[0].offer, null);
  send(g, 0);
  send(g, 0, 'meadow-warden');
  let state = g.getState();
  assert.equal(state.villageWars!.seats[0].sentKilled, 21);
  assert.equal(state.villageWars!.seats[0].pendingRewards, 2);
  assert.equal(g.goldFor(1), defendingGold + 20 * 2 + 10);
  let offer = state.progression[0].offer!;
  assert.equal(offer.kind, 'cards');
  const deadline = offer.expiresAtTick;
  assert.equal(g.rerollReward(0, offer.id).ok, true);
  offer = g.getState().progression[0].offer!;
  assert.equal(offer.expiresAtTick, deadline);
  assert.equal(g.getState().progression[0].rerollsRemaining, 2);
  assert.equal(g.chooseReward(0, offer.id, offer.choices[0].id).ok, true);
  offer = g.getState().progression[0].offer!;
  assert.equal(offer.kind, 'boss');
  assert.ok(offer.choices.some((c) => c.kind === 'variant'));
  assert.equal(offer.expiresAtTick, g.getState().tick + 600);
  steps(g, 600);
  state = g.getState();
  assert.equal(state.progression[0].offer, null);
  assert.equal(state.progression[0].lastReward!.automatic, true);
  assert.equal(state.villageWars!.seats[0].pendingRewards, 0);
  assert.equal(
    state.villageWars!.seats[0].cardRewards.find((reward) => reward.monsterType === 'leafling')!
      .claimed,
    true,
  );
});

test('Village income includes wave-income card bonuses', () => {
  for (let batch = 0; batch < 12; batch++) {
    const g = game(1, { towerDamage: 100000, towerRange: 8, towerInterval: 0.05, seed: batch });
    g.placeTower(0, 2, 2);
    g.startMatch();
    for (let i = 0; i < 20; i++) send(g, 0);
    const offer = g.getState().progression[0].offer!;
    const income = offer.choices.find(
      (c) => c.kind === 'card' && (CARD_DEFINITIONS[c.cardId].bonuses.waveGold ?? 0) > 0,
    );
    if (income) {
      assert.equal(g.chooseReward(0, offer.id, income.id).ok, true);
      const state = g.getState();
      const effective = state.villageWars!.seats[0].income;
      assert.ok(effective > 10 + state.villageWars!.seats[0].sent);
      const until = state.villageWars!.incomeTicks;
      const gold = g.goldFor(0);
      steps(g, until);
      assert.equal(g.goldFor(0), gold + effective);
      return;
    }
    g.chooseReward(0, offer.id, offer.choices[0].id);
  }
  assert.fail('seeded offers should include wave income');
});

test('thousands of cheapest sends grant only one ordinary draft per monster level', () => {
  const g = game(2, {
    startingGold: 100000,
    towerDamage: 100000,
    towerRange: 8,
    towerInterval: 0.05,
  });
  g.placeTower(1, 5, 2);
  g.startMatch();
  for (let i = 0; i < 3000; i++) send(g, 0);
  let state = g.getState();
  assert.equal(state.villageWars!.seats[0].sentKilled, 3000);
  assert.ok(state.villageWars!.seats[0].pendingRewards <= 129);
  const awarded = Object.values(state.progression[0].cards).reduce(
    (sum, rank) => sum + (rank ?? 0),
    0,
  );
  assert.equal(awarded + state.villageWars!.seats[0].pendingRewards, 1);
  while (g.getState().progression[0].offer) {
    const offer = g.getState().progression[0].offer!;
    assert.equal(g.chooseReward(0, offer.id, offer.choices[0].id).ok, true);
  }
  state = g.getState();
  assert.equal(
    Object.values(state.progression[0].cards).reduce((sum, rank) => sum + (rank ?? 0), 0),
    1,
  );
});

test('other modes reject sends and retain their ready phase and null Village state', () => {
  for (const mode of ['team', 'competitive'] as const) {
    const map = lanes(2);
    map.mode = mode;
    const g = new GameSimulation(mode === 'team' ? starterMap : map, 2);
    assert.equal(g.sendMonster(0, 'leafling').code, 'INVALID_PHASE');
    g.startMatch();
    assert.equal(g.phase, 'betweenWaves');
    assert.equal(g.getState().villageWars, null);
    g.startWave();
    assert.equal(g.sendMonster(0, 'leafling').code, 'INVALID_PHASE');
  }
});

test('global enemy cap rejects sends without consuming gold or income', () => {
  const g = game(3, { startingLives: 100000, startingGold: 100000 });
  g.startMatch();
  for (let i = 0; i < 600; i++) send(g, 0);
  assert.equal(g.getState().enemies.length, 600);
  const before = g.getState();
  assert.equal(g.sendMonster(1, 'meadow-warden').code, 'ENEMY_LIMIT');
  const after = g.getState();
  assert.equal(after.gold[1], before.gold[1]);
  assert.deepEqual(after.villageWars!.seats[1], before.villageWars!.seats[1]);
});

test('terminal Village matches clear queued drafts and stopped lanes report zero income', () => {
  const g = game(2, { startingLives: 1, towerDamage: 100000, towerRange: 8, towerInterval: 0.05 });
  g.placeTower(1, 5, 2);
  g.startMatch();
  for (let i = 0; i < 20; i++) send(g, 0);
  send(g, 0, 'meadow-warden');
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 2);
  const defender = g.getState().towers[0];
  assert.equal(g.sellTower(1, defender.id).ok, true);
  send(g, 0);
  for (let i = 0; i < 100 && g.phase === 'wave'; i++) g.step();
  const state = g.getState();
  assert.equal(state.phase, 'victory');
  assert.deepEqual(state.winnerSeatIds, [0]);
  assert.ok(state.villageWars!.seats.every((seat) => seat.pendingRewards === 0));
  assert.equal(state.villageWars!.seats[1].income, 0);
});
