import assert from 'node:assert/strict';
import test from 'node:test';
import { PROTOCOL_VERSION, type Action } from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

test('solo host in six-player camp keeps difficulty through seat churn, pause, later waves and rematch', () => {
  let serial = 0;
  const model = new LobbyModel('scaled', {
    mapId: 'fork-in-the-road',
    activeSeatCount: 6,
    simulation: {
      startingLives: 100,
      waves: Array.from({ length: 2 }, () => ({
        count: 1,
        health: 100,
        speed: 20,
        spawnInterval: 0.05,
        reward: 20,
        boss: { health: 300, speed: 20, bounty: 20 },
      })),
    },
  });
  const host = model.join('Solo challenger');
  const execute = (id: string, action: Action) =>
    model.execute(id, {
      protocolVersion: PROTOCOL_VERSION,
      id: `scaling-${++serial}`,
      action,
    });
  assert.equal(model.snapshot().seats.filter((seat) => seat.status === 'occupied').length, 1);
  assert.equal(execute(host.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(execute(host.participantId, { type: 'startWave' }).ok, true);
  assert.equal(model.snapshot().remainingToSpawn, 7);
  const visitor = model.join('Visitor');
  assert.equal(execute(visitor.participantId, { type: 'claimSeat', seatId: 5 }).ok, true);
  model.step();
  assert.equal(execute(visitor.participantId, { type: 'releaseSeat' }).ok, true);
  model.disconnect(host.participantId);
  const paused = model.snapshot();
  for (let tick = 0; tick < 10; tick++) model.step();
  assert.equal(model.snapshot().tick, paused.tick);
  assert.equal(model.snapshot().remainingToSpawn, paused.remainingToSpawn);
  model.join('Host resumed', host.resumeToken);
  for (let tick = 0; tick < 6; tick++) model.step();
  let state = model.snapshot();
  assert.equal(state.enemies.length, 7);
  assert.equal(state.enemies.filter((enemy) => enemy.kind === 'boss').length, 1);
  assert.equal(state.enemies.find((enemy) => enemy.kind === 'boss')?.maxHealth, 1800);
  assert.equal(
    execute(host.participantId, { type: 'setCapacity', count: 1 }).code,
    'MATCH_STARTED',
  );
  for (let tick = 0; tick < 2000 && model.snapshot().wave < 2; tick++) model.step();
  state = model.snapshot();
  assert.equal(state.wave, 2);
  assert.equal(state.remainingToSpawn, 7);
  assert.equal(state.waveInfo?.creatures[0].count, 6);
  for (let tick = 0; tick < 2000 && model.snapshot().phase !== 'victory'; tick++) model.step();
  assert.equal(model.snapshot().phase, 'victory');
  assert.equal(execute(host.participantId, { type: 'resetMatch' }).ok, true);
  assert.equal(model.snapshot().activeSeatCount, 6);
  assert.equal(model.snapshot().waveInfo?.creatures[0].count, 6);
  assert.equal(execute(host.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(execute(host.participantId, { type: 'startWave' }).ok, true);
  assert.equal(model.snapshot().remainingToSpawn, 7);
});
