import assert from 'node:assert/strict';
import test from 'node:test';
import { type Action } from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let sequence = 0;
const command = (m: LobbyModel, id: string, action: Action, key = `cmd-${++sequence}`) =>
  m.execute(id, { protocolVersion: 1, id: key, action });
test('solo starts downstream; later arrivals spectate and cannot mutate', () => {
  const m = new LobbyModel('room');
  const owner = m.join('Owner'),
    guest = m.join('Guest');
  assert.equal(m.snapshot().seats[0].controllerId, owner.participantId);
  assert.equal(m.snapshot().seats.length, 1);
  assert.equal(
    command(m, guest.participantId, { type: 'placeTower', x: 2, y: 12 }).code,
    'SPECTATOR',
  );
});
test('claims are atomic, zone restrictions enforced, duplicate costs prevented', () => {
  const m = new LobbyModel('room', { activeSeatCount: 2 });
  const owner = m.join('Owner'),
    a = m.join('A'),
    b = m.join('B');
  assert.equal(command(m, a.participantId, { type: 'claimSeat', seatId: 1 }).ok, true);
  assert.equal(
    command(m, b.participantId, { type: 'claimSeat', seatId: 1 }).code,
    'SEAT_UNAVAILABLE',
  );
  assert.equal(
    command(m, owner.participantId, { type: 'placeTower', x: 2, y: 3 }).code,
    'wrong-zone',
  );
  const first = command(m, a.participantId, { type: 'placeTower', x: 2, y: 3 }, 'same');
  const revision = m.snapshot().revision;
  assert.equal(first.ok, true);
  assert.deepEqual(command(m, a.participantId, { type: 'placeTower', x: 2, y: 3 }, 'same'), first);
  assert.equal(m.snapshot().revision, revision);
  assert.equal(m.snapshot().seats[1].gold, 60);
  assert.equal(m.snapshot().towers.length, 1);
  assert.equal(command(m, a.participantId, { type: 'releaseSeat' }, 'same').code, 'ID_REUSED');
  assert.equal(command(m, a.participantId, { type: 'placeTower', x: 2, y: 3 }).code, 'occupied');
  assert.equal(m.snapshot().seats[1].gold, 60);
});
test('disconnect reserves exact assets; resume restores; simultaneous resume is denied', () => {
  let now = 1000;
  const m = new LobbyModel('room', { now: () => now, reservationMs: 100 });
  const a = m.join('A');
  command(m, a.participantId, { type: 'placeTower', x: 2, y: 12 });
  const towers = m.snapshot().towers;
  m.disconnect(a.participantId);
  assert.equal(m.snapshot().paused, true);
  assert.equal(m.snapshot().seats[0].status, 'reserved');
  const b = m.join('B');
  assert.equal(
    command(m, b.participantId, { type: 'claimSeat', seatId: 0 }).code,
    'SEAT_UNAVAILABLE',
  );
  now += 99;
  assert.equal(m.join('A', a.resumeToken).participantId, a.participantId);
  assert.deepEqual(m.snapshot().towers, towers);
  assert.equal(m.snapshot().seats[0].gold, 60);
  assert.throws(() => m.join('A', a.resumeToken), /already connected/);
});
test('timeout takeover preserves assets and revokes stale credentials and commands', () => {
  let now = 1000;
  const m = new LobbyModel('room', { now: () => now, reservationMs: 100 });
  const a = m.join('A');
  command(m, a.participantId, { type: 'placeTower', x: 2, y: 12 });
  const tower = m.snapshot().towers[0];
  m.disconnect(a.participantId);
  now += 100;
  m.sweep();
  assert.throws(() => m.join('A', a.resumeToken), /expired/);
  const b = m.join('B');
  assert.equal(command(m, b.participantId, { type: 'claimSeat', seatId: 0 }).ok, true);
  assert.equal(m.snapshot().seats[0].gold, 60);
  assert.deepEqual(m.snapshot().towers, [tower]);
  assert.equal(
    command(m, a.participantId, { type: 'sellTower', towerId: tower.id }).code,
    'NOT_CONNECTED',
  );
  assert.equal(command(m, b.participantId, { type: 'sellTower', towerId: tower.id }).ok, true);
  assert.equal(m.snapshot().seats[0].gold, 75);
});
test('explicit release or leave opens control immediately without destroying assets', () => {
  const m = new LobbyModel('room');
  const a = m.join('A'),
    b = m.join('B');
  command(m, a.participantId, { type: 'placeTower', x: 2, y: 12 });
  command(m, a.participantId, { type: 'releaseSeat' });
  assert.equal(command(m, b.participantId, { type: 'claimSeat', seatId: 0 }).ok, true);
  assert.equal(m.snapshot().seats[0].gold, 60);
  m.leave(b.participantId);
  assert.equal(m.snapshot().seats[0].status, 'available');
  assert.equal(m.snapshot().towers.length, 1);
  assert.throws(() => m.join('B', b.resumeToken), /expired/);
});
test('host capacity cannot disable occupied, reserved or tower-bearing seats', () => {
  const m = new LobbyModel('room', { activeSeatCount: 2 });
  const a = m.join('A'),
    b = m.join('B');
  assert.equal(command(m, b.participantId, { type: 'setCapacity', count: 1 }).code, 'HOST_ONLY');
  command(m, b.participantId, { type: 'claimSeat', seatId: 1 });
  assert.equal(command(m, a.participantId, { type: 'setCapacity', count: 1 }).code, 'SEAT_IN_USE');
  command(m, b.participantId, { type: 'placeTower', x: 2, y: 3 });
  const towerId = m.snapshot().towers[0].id;
  assert.equal(command(m, a.participantId, { type: 'sellTower', towerId }).code, 'NOT_YOUR_TOWER');
  command(m, b.participantId, { type: 'releaseSeat' });
  assert.equal(command(m, a.participantId, { type: 'setCapacity', count: 1 }).code, 'SEAT_IN_USE');
  command(m, b.participantId, { type: 'claimSeat', seatId: 1 });
  command(m, b.participantId, { type: 'sellTower', towerId });
  command(m, b.participantId, { type: 'releaseSeat' });
  assert.equal(command(m, a.participantId, { type: 'setCapacity', count: 1 }).ok, true);
});
test('invalid inputs do not mutate state; snapshots are detached; host transfers', () => {
  const m = new LobbyModel('room');
  const a = m.join('A'),
    b = m.join('B');
  const before = m.snapshot();
  for (const raw of [
    null,
    [],
    { protocolVersion: 2, id: 'x', action: { type: 'releaseSeat' } },
    { protocolVersion: 1, id: 'x', action: { type: 'placeTower', x: NaN, y: 1 } },
    { protocolVersion: 1, id: 'x', action: { type: 'releaseSeat', extra: true } },
  ])
    assert.equal(m.execute(a.participantId, raw).code, 'INVALID_COMMAND');
  assert.equal(m.snapshot().revision, before.revision);
  before.seats[0].gold = -1;
  assert.equal(m.snapshot().seats[0].gold, 80);
  assert.throws(() => m.join('\n'), /Name/);
  assert.throws(() => m.join('B', 'bad'), /expired/);
  m.disconnect(a.participantId);
  assert.equal(m.snapshot().hostId, b.participantId);
  assert.equal(m.snapshot().paused, true);
});
