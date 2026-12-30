import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type Room } from '@colyseus/sdk';
import {
  PROTOCOL_VERSION,
  VILLAGE_SENDS,
  ROOM_TYPE,
  SnapshotReceiver,
  type StateMessage,
  type Snapshot,
  type CommandResult,
  type Action,
} from '@woodland/contracts';
import { LobbyModel, parseCommand } from '../src/model.ts';
import { createGameServer } from '../src/server.ts';

let serial = 0;
const command = (action: Action, id = `village-${++serial}`) => ({
  protocolVersion: PROTOCOL_VERSION,
  id,
  action,
});
const execute = (model: LobbyModel, player: string, action: Action) =>
  model.execute(player, command(action));
const send = { type: 'sendMonster', monsterType: 'leafling' } as const;
function fixture(startingGold = 1000, startingLives = 20, activeSeatCount = 3) {
  const model = new LobbyModel('village-room', {
    mapId: 'village-wars',
    activeSeatCount,
    now: () => 1000,
    simulation: {
      startingGold,
      startingLives,
      seed: 42,
      towerDamage: 1000,
      towerRange: 100,
      towerInterval: 0.05,
    },
  });
  const players = Array.from({ length: activeSeatCount }, (_, seat) => {
    const player = model.join(`Player ${seat}`);
    if (seat)
      assert.equal(
        execute(model, player.participantId, { type: 'claimSeat', seatId: seat }).ok,
        true,
      );
    return player;
  });
  return { model, players };
}
const ticks = (model: LobbyModel, count: number) => {
  for (let i = 0; i < count; i++) model.step();
};

test('send parser accepts only catalog intentions and current protocol', () => {
  for (const monsterType of Object.keys(VILLAGE_SENDS))
    assert.ok(
      parseCommand({
        protocolVersion: PROTOCOL_VERSION,
        id: 'valid',
        action: { type: 'sendMonster', monsterType },
      }),
    );
  for (const action of [
    { type: 'sendMonster' },
    { ...send, monsterType: 'unknown' },
    { ...send, monsterType: '__proto__' },
    { ...send, monsterType: null },
    { ...send, monsterType: {} },
    ...[
      'seatId',
      'senderSeatId',
      'source',
      'target',
      'targetSeatId',
      'cost',
      'income',
      'health',
      'speed',
      'stats',
    ].map((key) => ({ ...send, [key]: 0 })),
  ])
    assert.equal(parseCommand({ protocolVersion: PROTOCOL_VERSION, id: 'forged', action }), null);
  assert.equal(parseCommand({ ...command(send), protocolVersion: PROTOCOL_VERSION - 1 }), null);
  assert.equal(parseCommand({ ...command(send), source: 0 }), null);
});

test('send permissions, phase, funds, cooldown and replay use authoritative seat state', () => {
  const {
    model,
    players: [host, rival],
  } = fixture(500, 20, 2);
  const watcher = model.join('Spectator');
  assert.equal(execute(model, watcher.participantId, send).code, 'SPECTATOR');
  assert.equal(execute(model, host.participantId, send).ok, false);
  assert.equal(execute(model, host.participantId, { type: 'startMatch' }).ok, true);
  assert.deepEqual(
    model.snapshot().seats.map((s) => s.label),
    ['Lane 1', 'Lane 2'],
  );
  const before = model.snapshot();
  const request = command(send, 'send-once');
  const result = model.execute(host.participantId, request);
  assert.equal(result.ok, true, result.message);
  const paid = model.snapshot();
  assert.equal(paid.seats[0].gold, before.seats[0].gold - VILLAGE_SENDS.leafling.cost);
  assert.equal(
    paid.villageWars!.seats[0].income,
    before.villageWars!.seats[0].income + VILLAGE_SENDS.leafling.income,
  );
  assert.equal(paid.enemies[0].senderSeatId, 0);
  assert.equal(paid.enemies[0].goalId, paid.map.lanes![1].goalId);
  assert.deepEqual(model.execute(host.participantId, request), result);
  assert.deepEqual(model.snapshot(), paid);
  assert.equal(execute(model, host.participantId, send).code, 'SEND_COOLDOWN');
  assert.deepEqual(model.snapshot(), paid);
  assert.equal(
    model.execute(host.participantId, {
      ...request,
      action: { type: 'sendMonster', monsterType: 'runner' },
    }).code,
    'ID_REUSED',
  );
  ticks(model, 2);
  assert.equal(
    execute(model, host.participantId, { type: 'sendMonster', monsterType: 'meadow-warden' }).ok,
    true,
  );
  ticks(model, 2);
  const cooldown = model.snapshot();
  assert.equal(
    execute(model, host.participantId, { type: 'sendMonster', monsterType: 'moss-elder' }).ok,
    false,
  );
  assert.deepEqual(model.snapshot(), cooldown);
  assert.equal(execute(model, rival.participantId, send).ok, true);
  const poor = fixture(0, 20, 2);
  execute(poor.model, poor.players[0].participantId, { type: 'startMatch' });
  assert.equal(execute(poor.model, poor.players[0].participantId, send).ok, false);
  const team = new LobbyModel('team');
  const owner = team.join('Owner');
  execute(team, owner.participantId, { type: 'startMatch' });
  assert.equal(execute(team, owner.participantId, send).ok, false);
});

test('a reserved controller at match start enters the fixed Village Wars roster', () => {
  const {
    model,
    players: [source, other],
  } = fixture(1000, 20, 2);
  model.disconnect(source.participantId);
  assert.equal(execute(model, other.participantId, { type: 'startMatch' }).ok, true);
  assert.deepEqual(
    model.snapshot().seatLives.map((seat) => seat.status),
    ['alive', 'alive'],
  );
  const returned = model.join('Source returns', source.resumeToken);
  assert.equal(execute(model, returned.participantId, send).ok, true);
  assert.equal(model.snapshot().enemies[0].senderSeatId, 0);
});

test('reserved source retains outbound credit, income, cooldown and reward through resume and takeover', () => {
  const {
    model,
    players: [source, defender],
  } = fixture(1000, 20, 2);
  assert.equal(
    execute(model, defender.participantId, {
      type: 'placeTower',
      towerType: 'watchtower',
      x: 19,
      y: 3,
    }).ok,
    true,
  );
  execute(model, source.participantId, { type: 'startMatch' });
  for (let i = 0; i < 20; i++) {
    assert.equal(execute(model, source.participantId, send).ok, true);
    ticks(model, 2);
  }
  assert.equal(
    execute(model, source.participantId, { type: 'sendMonster', monsterType: 'meadow-warden' }).ok,
    true,
  );
  model.disconnect(source.participantId);
  assert.equal(model.snapshot().seats[0].status, 'reserved');
  ticks(model, 20);
  const retained = model.snapshot();
  assert.ok(retained.villageWars!.seats[0].sentKilled >= 20);
  assert.ok(retained.progression[0].offer);
  assert.ok(retained.progression[0].offer!.expiresAtTick! > retained.tick);
  assert.ok(retained.villageWars!.seats[0].bossCooldownTicks > 0);
  const returned = model.join('Source returns', source.resumeToken);
  assert.equal(returned.participantId, source.participantId);
  assert.deepEqual(model.snapshot().villageWars, retained.villageWars);
  assert.deepEqual(model.snapshot().progression[0], retained.progression[0]);
  assert.equal(execute(model, returned.participantId, { type: 'releaseSeat' }).ok, true);
  const replacement = model.join('Replacement');
  assert.equal(
    execute(model, replacement.participantId, { type: 'claimSeat', seatId: 0 }).ok,
    true,
  );
  assert.deepEqual(model.snapshot().villageWars, retained.villageWars);
  assert.equal(model.snapshot().seats[0].gold, retained.seats[0].gold);
  assert.deepEqual(model.snapshot().progression[0], retained.progression[0]);
  assert.equal(execute(model, source.participantId, send).code, 'SPECTATOR');
  assert.equal(
    execute(model, replacement.participantId, { type: 'sendMonster', monsterType: 'meadow-warden' })
      .ok,
    false,
  );
  model.disconnect(defender.participantId);
  model.disconnect(replacement.participantId);
  const paused = model.snapshot();
  assert.equal(paused.paused, true);
  ticks(model, 20);
  assert.equal(model.snapshot().tick, paused.tick);
  assert.deepEqual(model.snapshot().villageWars, paused.villageWars);
  assert.deepEqual(model.snapshot().progression, paused.progression);
  model.join('Replacement returns', replacement.resumeToken);
  assert.equal(model.snapshot().paused, false);
  model.step();
  assert.equal(model.snapshot().tick, paused.tick + 1);
});

test('inactive and eliminated controllers cannot send or keep absent survivors running', () => {
  const {
    model,
    players: [host, one, two],
  } = fixture(1000, 1);
  execute(model, two.participantId, { type: 'releaseSeat' });
  execute(model, host.participantId, { type: 'startMatch' });
  assert.equal(
    execute(model, two.participantId, { type: 'claimSeat', seatId: 2 }).code,
    'INACTIVE_LANE',
  );
  assert.equal(execute(model, two.participantId, send).ok, false);
  assert.equal(execute(model, one.participantId, send).ok, true);
  for (let i = 0; i < 200 && model.snapshot().seatLives[0].status !== 'eliminated'; i++)
    model.step();
  assert.equal(model.snapshot().seatLives[0].status, 'eliminated');
  assert.equal(execute(model, host.participantId, send).ok, false);
  model.disconnect(one.participantId);
  assert.equal(model.snapshot().paused, true);
  const tick = model.snapshot().tick;
  ticks(model, 10);
  assert.equal(model.snapshot().tick, tick);
});

test(
  'real SDK sends and late-join patches preserve Village Wars economy and sender attribution',
  { timeout: 10_000 },
  async () => {
    const game = createGameServer({ simulation: { startingGold: 500 } });
    const rooms: Room[] = [];
    const wait = async (predicate: () => boolean) => {
      for (let attempt = 0; attempt < 200; attempt++) {
        if (predicate()) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('Timed out waiting for Village Wars SDK state.');
    };
    function observe(room: Room) {
      rooms.push(room);
      room.reconnection.enabled = false;
      const receiver = new SnapshotReceiver();
      let state: Snapshot | null = null;
      const results = new Map<string, CommandResult>();
      room.onMessage('welcome', () => {});
      room.onMessage<StateMessage>('state', (frame) => {
        state = receiver.receive(frame);
      });
      room.onMessage<CommandResult>('result', (result) => results.set(result.id, result));
      room.send('sync');
      return {
        get state() {
          return state;
        },
        async execute(action: Action, id = `sdk-village-${++serial}`) {
          room.send('command', command(action, id));
          await wait(() => results.has(id));
          return results.get(id)!;
        },
      };
    }
    await game.server.listen(0, '127.0.0.1');
    const address = game.httpServer.address();
    assert.ok(address && typeof address !== 'string');
    const sdk = new Client(`ws://127.0.0.1:${address.port}`);
    try {
      const room = await sdk.create(ROOM_TYPE, {
        name: 'Source',
        protocolVersion: PROTOCOL_VERSION,
        mapId: 'village-wars',
        activeSeatCount: 2,
      });
      const source = observe(room);
      const target = observe(
        await sdk.joinById(room.roomId, { name: 'Target', protocolVersion: PROTOCOL_VERSION }),
      );
      await wait(() => !!source.state && !!target.state);
      assert.equal((await target.execute({ type: 'claimSeat', seatId: 1 })).ok, true);
      assert.equal((await source.execute({ type: 'startMatch' })).ok, true);
      assert.equal((await source.execute(send)).ok, true);
      await wait(() => (target.state?.enemies.length ?? 0) > 0);
      assert.equal(target.state!.enemies[0].senderSeatId, 0);
      assert.equal(target.state!.enemies[0].goalId, target.state!.map.lanes![1].goalId);
      assert.equal(target.state!.seats[0].gold, 495);
      assert.equal(target.state!.villageWars!.seats[0].income, 11);
      const late = observe(
        await sdk.joinById(room.roomId, { name: 'Late', protocolVersion: PROTOCOL_VERSION }),
      );
      await wait(() => !!late.state);
      assert.equal(late.state!.enemies[0].senderSeatId, 0);
      assert.equal(late.state!.villageWars!.seats[0].income, 11);
      assert.equal((await late.execute(send)).code, 'SPECTATOR');
      await wait(() => late.state!.tick > 0);
      assert.ok(late.state!.villageWars!.incomeTicks < late.state!.villageWars!.incomePeriodTicks);
    } finally {
      await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
      await game.server.gracefullyShutdown(false);
    }
  },
);
