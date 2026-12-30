import assert from 'node:assert/strict';
import test from 'node:test';
import { type VillageSendType } from '@woodland/contracts';
import { GameSimulation, getMap } from '../src/index.ts';

const create = (seats = 3) =>
  new GameSimulation(getMap('village-wars'), seats, {
    startingGold: 100000,
    startingLives: 1000,
    towerDamage: 100000,
    towerRange: 100,
    towerInterval: 0.05,
  });
const steps = (g: GameSimulation, n = 2) => {
  for (let i = 0; i < n; i++) g.step();
};
const send = (g: GameSimulation, seat = 0, type: VillageSendType = 'leafling') => {
  assert.equal(g.sendMonster(seat, type).ok, true);
  steps(g);
};
const reward = (g: GameSimulation, type: VillageSendType = 'leafling', seat = 0) =>
  g.getState().villageWars!.seats[seat].cardRewards.find((r) => r.monsterType === type)!;
function resolve(g: GameSimulation) {
  const offer = g.getState().progression[0].offer;
  if (offer) assert.equal(g.chooseReward(0, offer.id, offer.choices[0].id).ok, true);
}

test('ordinary drafts require 20 same-type kills and are capped independently by type and sender', () => {
  const g = create();
  g.placeTower(1, 23, 2);
  g.placeTower(2, 41, 2);
  g.startMatch();
  for (let i = 0; i < 19; i++) {
    send(g);
    send(g, 0, 'runner');
  }
  assert.equal(g.getState().progression[0].offer, null);
  assert.equal(reward(g).kills, 19);
  assert.equal(reward(g, 'runner').kills, 19);
  send(g);
  const first = g.getState().progression[0].offer!;
  assert.equal(first.kind, 'cards');
  assert.equal(reward(g).claimed, true);
  for (let i = 0; i < 40; i++) send(g);
  assert.equal(reward(g).kills, 20);
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 1);
  assert.equal(g.getState().progression[0].offer!.id, first.id);
  send(g, 0, 'runner');
  assert.equal(reward(g, 'runner').claimed, true);
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 2);
  for (let i = 0; i < 20; i++) send(g, 1);
  assert.equal(reward(g, 'leafling', 1).claimed, true);
  assert.equal(g.getState().villageWars!.seats[1].pendingRewards, 1);
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 2);
});

test('new monster levels have fresh quotas while delayed older kills keep their original capped quota', () => {
  const g = create(2);
  g.placeTower(1, 23, 2);
  g.startMatch();
  for (let i = 0; i < 19; i++) send(g);
  const defender = g.getState().towers[0];
  g.sellTower(1, defender.id);
  send(g);
  send(g);
  assert.equal(g.getState().enemies.length, 2);
  assert.equal(g.upgradeMonsters(0).ok, true);
  assert.equal(reward(g).kills, 0);
  assert.equal(reward(g).claimed, false);
  assert.equal(g.sendMonster(0, 'leafling').ok, true);
  assert.equal(g.placeTower(1, 25, 2).ok, true);
  steps(g, 4);
  assert.equal(g.getState().villageWars!.seats[0].sentKilled, 22);
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 1);
  assert.equal(reward(g).kills, 1);
  assert.equal(reward(g).claimed, false);
  resolve(g);
  for (let i = 0; i < 19; i++) send(g);
  assert.equal(reward(g).claimed, true);
  assert.equal(g.getState().villageWars!.seats[0].pendingRewards, 1);
  resolve(g);
  for (let i = 0; i < 20; i++) send(g);
  assert.equal(g.getState().progression[0].offer, null);
  assert.equal(reward(g).kills, 20);
});

test('rematch clears earned card quotas and all per-type progress', () => {
  const g = new GameSimulation(getMap('village-wars'), 1, {
    startingGold: 10000,
    startingLives: 1,
    towerDamage: 100000,
    towerRange: 100,
    towerInterval: 0.05,
  });
  g.placeTower(0, 1, 3);
  g.startMatch();
  for (let i = 0; i < 20; i++) send(g);
  assert.equal(reward(g).claimed, true);
  g.sellTower(0, g.getState().towers[0].id);
  send(g);
  for (let i = 0; i < 200 && g.phase === 'wave'; i++) g.step();
  assert.equal(g.phase, 'defeat');
  assert.equal(g.reset().ok, true);
  assert.ok(
    g.getState().villageWars!.seats[0].cardRewards.every((r) => r.kills === 0 && !r.claimed),
  );
});
