import assert from 'node:assert/strict';
import test from 'node:test';
import { PROTOCOL_VERSION, type Action } from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let serial = 0;
const execute = (model: LobbyModel, player: string, action: Action) =>
  model.execute(player, { protocolVersion: PROTOCOL_VERSION, id: `admission-${++serial}`, action });

test('both lane modes accept a second browser before start and resolve seat races/reservations normally', () => {
  for (const mapId of ['five-lanes', 'village-wars']) {
    const model = new LobbyModel('before-start', { mapId, activeSeatCount: 2, now: () => 1000 });
    const host = model.join('Host'),
      guest = model.join('Guest'),
      late = model.join('Late');
    assert.equal(execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
    assert.equal(
      execute(model, late.participantId, { type: 'claimSeat', seatId: 1 }).code,
      'SEAT_UNAVAILABLE',
    );
    model.disconnect(guest.participantId);
    assert.equal(execute(model, host.participantId, { type: 'startMatch' }).ok, true);
    assert.deepEqual(
      model.snapshot().seatLives.map((lane) => lane.status),
      ['alive', 'alive'],
    );
    model.join('Guest returns', guest.resumeToken);
    assert.equal(model.snapshot().seats[1].controllerId, guest.participantId);
  }
});

test('late spectators cannot occupy unused starting lanes but can inherit an existing surviving lane', () => {
  for (const mapId of ['five-lanes', 'village-wars']) {
    const model = new LobbyModel('after-start', { mapId, activeSeatCount: 2, now: () => 1000 });
    const host = model.join('Host');
    execute(model, host.participantId, { type: 'startMatch' });
    const guest = model.join('Guest');
    const result = execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 });
    assert.equal(result.code, 'INACTIVE_LANE');
    assert.match(result.message, /empty.*started/);
    assert.equal(model.snapshot().seats[1].controllerId, null);
    assert.equal(model.snapshot().seatLives[1].status, 'inactive');
    execute(model, host.participantId, { type: 'releaseSeat' });
    assert.equal(execute(model, guest.participantId, { type: 'claimSeat', seatId: 0 }).ok, true);
    assert.equal(
      execute(model, guest.participantId, { type: 'placeTower', towerType: 'wall', x: 1, y: 3 }).ok,
      true,
    );
  }
});

test('after a solo Village rematch returns to preparation the second lane can join again', () => {
  const model = new LobbyModel('next-match', {
    mapId: 'village-wars',
    activeSeatCount: 2,
    now: () => 1000,
    simulation: { startingLives: 1 },
  });
  const host = model.join('Host');
  execute(model, host.participantId, { type: 'startMatch' });
  const guest = model.join('Guest');
  assert.equal(
    execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 }).code,
    'INACTIVE_LANE',
  );
  execute(model, host.participantId, { type: 'sendMonster', monsterType: 'leafling' });
  for (let i = 0; i < 200 && model.phase === 'wave'; i++) model.step();
  assert.equal(model.phase, 'defeat');
  assert.equal(execute(model, host.participantId, { type: 'resetMatch' }).ok, true);
  assert.equal(execute(model, guest.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
  execute(model, host.participantId, { type: 'startMatch' });
  assert.deepEqual(
    model.snapshot().seatLives.map((lane) => lane.status),
    ['alive', 'alive'],
  );
});
