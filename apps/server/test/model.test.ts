import assert from 'node:assert/strict';
import test from 'node:test';
import { PROTOCOL_VERSION, TOWER_DEFINITIONS, type Action } from '@woodland/contracts';
import { LobbyModel } from '../src/model.ts';

let sequence = 0;
const command = (m: LobbyModel, id: string, action: Action, key = `cmd-${++sequence}`) =>
  m.execute(id, { protocolVersion: PROTOCOL_VERSION, id: key, action });
test('solo starts downstream; later arrivals spectate and cannot mutate', () => {
  const m = new LobbyModel('room');
  const owner = m.join('Owner'),
    guest = m.join('Guest');
  assert.equal(m.snapshot().seats[0].controllerId, owner.participantId);
  assert.equal(m.snapshot().seats.length, 1);
  assert.equal(
    command(m, guest.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 })
      .code,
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
    command(m, owner.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 })
      .code,
    'wrong-zone',
  );
  const first = command(
    m,
    a.participantId,
    { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 },
    'same',
  );
  const revision = m.snapshot().revision;
  assert.equal(first.ok, true);
  assert.deepEqual(
    command(
      m,
      a.participantId,
      { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 },
      'same',
    ),
    first,
  );
  assert.equal(m.snapshot().revision, revision);
  assert.equal(m.snapshot().seats[1].gold, 60);
  assert.equal(m.snapshot().towers.length, 1);
  assert.equal(command(m, a.participantId, { type: 'releaseSeat' }, 'same').code, 'ID_REUSED');
  assert.equal(
    command(m, a.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 }).code,
    'occupied',
  );
  assert.equal(m.snapshot().seats[1].gold, 60);
});
test('disconnect reserves exact assets; resume restores; simultaneous resume is denied', () => {
  let now = 1000;
  const m = new LobbyModel('room', { now: () => now, reservationMs: 100 });
  const a = m.join('A');
  command(m, a.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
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
  command(m, a.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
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
  command(m, a.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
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
  command(m, b.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 });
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
    { protocolVersion: 99, id: 'x', action: { type: 'releaseSeat' } },
    { protocolVersion: 2, id: 'x', action: { type: 'releaseSeat' } },
    { protocolVersion: PROTOCOL_VERSION, id: 'x', action: { type: 'placeTower', x: 2, y: 12 } },
    {
      protocolVersion: PROTOCOL_VERSION,
      id: 'x',
      action: { type: 'placeTower', towerType: '__proto__', x: 2, y: 12 },
    },
    {
      protocolVersion: PROTOCOL_VERSION,
      id: 'x',
      action: { type: 'placeTower', towerType: 'stone-lobber', x: 2, y: 12, cost: 0 },
    },
    {
      protocolVersion: PROTOCOL_VERSION,
      id: 'x',
      action: { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12, stats: { damage: 9999 } },
    },
    {
      protocolVersion: PROTOCOL_VERSION,
      id: 'x',
      action: { type: 'placeTower', towerType: 'watchtower', x: NaN, y: 1 },
    },
    { protocolVersion: PROTOCOL_VERSION, id: 'x', action: { type: 'releaseSeat', extra: true } },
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

test('typed defenses retain exact effects and costs across resume and seat takeover', () => {
  const m = new LobbyModel('typed-room');
  const owner = m.join('Owner');
  const watcher = m.join('Watcher');
  const build: Action = { type: 'placeTower', towerType: 'stone-lobber', x: 2, y: 12 };
  assert.equal(command(m, watcher.participantId, build).code, 'SPECTATOR');
  assert.equal(command(m, owner.participantId, build, 'stone').ok, true);
  command(m, owner.participantId, build, 'stone');
  command(m, owner.participantId, { type: 'placeTower', towerType: 'wind-chime', x: 3, y: 12 });
  const before = m.snapshot();
  assert.equal(before.seats[0].gold, 15);
  assert.equal(before.towers[0].type, 'stone-lobber');
  assert.equal(before.towers[0].stats.attackRateBonus, 0.1);
  assert.equal(before.towers[0].stats.damage, TOWER_DEFINITIONS['stone-lobber'].damage);
  assert.equal(
    command(m, owner.participantId, { type: 'placeTower', towerType: 'dew-bell', x: 4, y: 12 })
      .code,
    'INSUFFICIENT_GOLD',
  );
  m.disconnect(owner.participantId);
  m.join('Owner', owner.resumeToken);
  assert.deepEqual(m.snapshot().towers, before.towers);
  command(m, owner.participantId, { type: 'releaseSeat' });
  command(m, watcher.participantId, { type: 'claimSeat', seatId: 0 });
  assert.deepEqual(m.snapshot().towers, before.towers);
  assert.equal(m.snapshot().seats[0].gold, 15);
  const aura = before.towers[1];
  assert.equal(
    command(m, owner.participantId, { type: 'sellTower', towerId: aura.id }).code,
    'SPECTATOR',
  );
  assert.equal(command(m, watcher.participantId, { type: 'sellTower', towerId: aura.id }).ok, true);
  assert.equal(m.snapshot().seats[0].gold, 37);
  assert.equal(m.snapshot().towers[0].stats.attackRateBonus, 0);
  assert.equal(m.snapshot().towers[0].stats.auraSourceId, null);
});

test('combat freezes without controllers and resumes without paused-time catch-up', () => {
  let now = 1000;
  const m = new LobbyModel('room', { now: () => now });
  const a = m.join('A');
  const b = m.join('Watcher');
  assert.equal(command(m, a.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(command(m, a.participantId, { type: 'startWave' }).ok, true);
  for (let i = 0; i < 20; i++) m.step();
  const running = m.snapshot();
  assert.ok(running.enemies.length > 0);
  m.disconnect(a.participantId);
  const paused = m.snapshot();
  assert.equal(paused.paused, true);
  now += 5000;
  for (let i = 0; i < 1000; i++) m.step();
  const waiting = m.snapshot();
  assert.equal(waiting.tick, paused.tick);
  assert.deepEqual(waiting.enemies, paused.enemies);
  assert.equal(command(m, b.participantId, { type: 'startWave' }).code, 'SPECTATOR');
  m.join('A', a.resumeToken);
  m.step();
  assert.equal(m.snapshot().tick, paused.tick + 1);
  assert.equal(m.snapshot().paused, false);
});

test('wave authority, frozen capacity, vacant-seat rewards, replay and rematch preserve ownership', () => {
  const m = new LobbyModel('room', {
    activeSeatCount: 2,
    simulation: {
      waves: [{ count: 1, health: 1, speed: 3, spawnInterval: 0.1, reward: 20 }],
      towerDamage: 100,
      towerRange: 100,
    },
  });
  const a = m.join('A'),
    b = m.join('B'),
    watcher = m.join('Watcher');
  command(m, b.participantId, { type: 'claimSeat', seatId: 1 });
  command(m, a.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 12 });
  assert.equal(command(m, b.participantId, { type: 'startMatch' }).code, 'HOST_ONLY');
  assert.equal(command(m, watcher.participantId, { type: 'startMatch' }).code, 'SPECTATOR');
  assert.equal(command(m, a.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(
    command(m, a.participantId, { type: 'setCapacity', count: 1 }).code,
    'MATCH_STARTED',
  );
  assert.equal(command(m, b.participantId, { type: 'startWave' }, 'wave-once').ok, true);
  m.disconnect(b.participantId);
  m.step();
  const won = m.snapshot();
  assert.equal(won.phase, 'victory');
  assert.equal(won.seats[0].gold, 82);
  assert.equal(won.seats[1].gold, 100);
  assert.equal(won.seats[1].status, 'reserved');
  const resumed = m.join('B', b.resumeToken);
  assert.equal(command(m, resumed.participantId, { type: 'startWave' }, 'wave-once').ok, true);
  assert.equal(m.snapshot().wave, 1);
  assert.equal(command(m, watcher.participantId, { type: 'resetMatch' }).code, 'SPECTATOR');
  assert.equal(command(m, b.participantId, { type: 'resetMatch' }).code, 'HOST_ONLY');
  assert.equal(command(m, a.participantId, { type: 'resetMatch' }).ok, true);
  const reset = m.snapshot();
  assert.equal(reset.matchId, won.matchId + 1);
  assert.equal(reset.phase, 'lobby');
  assert.deepEqual(reset.enemies, []);
  assert.deepEqual(reset.towers, []);
  assert.equal(reset.seats[0].gold, 80);
  assert.equal(reset.seats[1].gold, 80);
  assert.equal(reset.seats[0].controllerId, a.participantId);
  assert.equal(reset.seats[1].controllerId, b.participantId);
});

test('host authority follows a seated controller when the host becomes a spectator', () => {
  const m = new LobbyModel('room', { activeSeatCount: 2 });
  const a = m.join('Host'),
    b = m.join('Friend'),
    c = m.join('Replacement');
  command(m, b.participantId, { type: 'claimSeat', seatId: 1 });
  command(m, a.participantId, { type: 'releaseSeat' });
  assert.equal(m.snapshot().hostId, b.participantId);
  assert.equal(command(m, b.participantId, { type: 'startMatch' }).ok, true);
  assert.equal(command(m, a.participantId, { type: 'startMatch' }).code, 'SPECTATOR');
  command(m, b.participantId, { type: 'releaseSeat' });
  command(m, c.participantId, { type: 'claimSeat', seatId: 0 });
  assert.equal(m.snapshot().hostId, c.participantId);
  assert.equal(command(m, c.participantId, { type: 'startWave' }).ok, true);
});

test('kill income reaches the owning seat while disconnected and survives takeover without replay payment', () => {
  const m = new LobbyModel('bounty-room', {
    activeSeatCount: 2,
    simulation: {
      waves: [{ count: 2, health: 1, speed: 1, spawnInterval: 2, reward: 20, bounty: 7 }],
      towerDamage: 100,
      towerRange: 100,
    },
  });
  const host = m.join('Host');
  const defender = m.join('Defender');
  const replacement = m.join('Replacement');
  command(m, defender.participantId, { type: 'claimSeat', seatId: 1 });
  command(m, defender.participantId, { type: 'placeTower', towerType: 'watchtower', x: 2, y: 3 });
  command(m, host.participantId, { type: 'startMatch' });
  command(m, host.participantId, { type: 'startWave' }, 'start-once');
  m.disconnect(defender.participantId);
  m.step();
  assert.equal(m.snapshot().phase, 'wave');
  assert.equal(m.snapshot().seats[0].gold, 80);
  assert.equal(m.snapshot().seats[1].gold, 67);
  assert.equal(m.snapshot().kills, 1);
  m.join('Defender', defender.resumeToken);
  assert.equal(m.snapshot().seats[1].gold, 67);
  command(m, defender.participantId, { type: 'releaseSeat' });
  command(m, replacement.participantId, { type: 'claimSeat', seatId: 1 });
  assert.equal(m.snapshot().seats[1].gold, 67);
  command(m, host.participantId, { type: 'startWave' }, 'start-once');
  assert.equal(m.snapshot().seats[1].gold, 67);
  for (let tick = 0; tick < 50; tick++) m.step();
  assert.equal(m.snapshot().phase, 'victory');
  assert.equal(m.snapshot().seats[0].gold, 100);
  assert.equal(m.snapshot().seats[1].gold, 94);
  for (let tick = 0; tick < 50; tick++) m.step();
  command(m, host.participantId, { type: 'startWave' }, 'start-once');
  assert.equal(m.snapshot().seats[1].gold, 94);
});
