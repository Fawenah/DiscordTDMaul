import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { request } from 'node:http';
import { createWorkbenchServer, validateWorkbenchConfig } from '../../scripts/balance-workbench.ts';
import {
  getTowerUpgradeCost,
  getTowerTypeUpgradeCost,
  getTowerBuildCost,
  type Action,
} from '@woodland/contracts';
import type { WorkbenchState } from '../../scripts/balance-workbench.ts';

let server: Awaited<ReturnType<typeof createWorkbenchServer>>;
before(async () => {
  server = await createWorkbenchServer({ port: 0 });
});
after(async () => {
  await server.close();
});
const state = async () => (await (await fetch(`${server.url}/api/state`)).json()) as WorkbenchState;
const post = (path: string, value: unknown, origin = server.url) =>
  fetch(`${server.url}/api/${path}`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(value),
  });

test('checkpoint config rejects unknown fields, prototype keys, unsupported capacities and unsafe seeds', () => {
  const valid = { checkpoint: 'opening', mapId: 'starter-glade', activeSeatCount: 1, seed: 42 };
  assert.deepEqual(validateWorkbenchConfig(valid), valid);
  for (const patch of [
    { checkpoint: '__proto__' },
    { checkpoint: 'constructor' },
    { activeSeatCount: 9 },
    { mapId: 'village-wars' },
    { seed: -1 },
    { seed: 1.5 },
    { debug: true },
  ])
    assert.throws(() => validateWorkbenchConfig({ ...valid, ...patch }));
});

test('local HTTP mutations require same origin, valid seat, strict commands and current generation', async () => {
  const s = await state();
  assert.equal(
    (
      await post(
        'control',
        { generation: s.generation, type: 'pause', paused: false },
        'https://other.invalid',
      )
    ).status,
    403,
  );
  const spoofStatus = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(
      `${server.url}/api/state`,
      { headers: { host: 'attacker.invalid' } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(spoofStatus, 403);
  assert.equal(
    (await post('action', { generation: s.generation, seatId: 0, action: { type: 'resetMatch' } }))
      .status,
    400,
  );
  assert.equal(
    (await post('action', { generation: s.generation, seatId: 1, action: { type: 'startWave' } }))
      .status,
    400,
  );
  assert.equal(
    (
      await post('action', {
        generation: s.generation,
        seatId: 0,
        action: { type: 'upgradeTower', towerId: 'test', extra: true },
      })
    ).status,
    400,
  );
  assert.equal(
    (await post('control', { generation: s.generation - 1, type: 'pause', paused: false })).status,
    409,
  );
  assert.equal((await state()).snapshot.tick, 0);
});

test('paused upgrade consumes authoritative gold; reset reproduces preset; export retains diagnostic build', async () => {
  const initial = await state();
  const tower = initial.snapshot.towers.find((tower) => tower.type === 'watchtower')!;
  assert.ok(tower);
  const action: Action = { type: 'upgradeTower', towerId: tower.id };
  const response = await post('action', {
    generation: initial.generation,
    seatId: tower.seatId,
    action,
  });
  assert.equal(response.status, 200);
  const upgraded = (await response.json()).state as WorkbenchState;
  assert.equal(upgraded.snapshot.towers.find((t) => t.id === tower.id)?.level, 2);
  assert.equal(
    upgraded.snapshot.seats[tower.seatId].gold,
    initial.snapshot.seats[tower.seatId].gold - getTowerUpgradeCost(tower.type, tower.level)!,
  );
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await state()).snapshot.tick, initial.snapshot.tick);
  const exportedResponse = await fetch(`${server.url}/api/export`);
  assert.match(exportedResponse.headers.get('content-disposition')!, /balance-diagnostic.json/);
  const exported = await exportedResponse.json();
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.actions.length, 1);
  assert.equal(exported.snapshot.towers.find((t: { id: string }) => t.id === tower.id).level, 2);
  assert.equal(exported.config.seed, initial.config.seed);
  assert.ok(exported.report);
  const reset = await post('control', {
    generation: initial.generation,
    type: 'reset',
    config: initial.config,
  });
  assert.equal(reset.status, 200);
  const restored = await state();
  assert.deepEqual(restored.snapshot.towers, initial.snapshot.towers);
  assert.deepEqual(restored.snapshot.progression, initial.snapshot.progression);
  assert.deepEqual(restored.snapshot.seats, initial.snapshot.seats);
  assert.equal(restored.snapshot.tick, 0);
  assert.equal(restored.paused, true);
  assert.equal(restored.generation, initial.generation + 1);
  assert.equal(
    (await post('action', { generation: initial.generation, seatId: 0, action })).status,
    409,
  );
});

test('checkpoint boss metadata survives wave slicing; 4x runs ordinary fixed steps and pause discards elapsed time', async () => {
  const initial = await state();
  assert.equal(
    (
      await post('control', {
        generation: initial.generation,
        type: 'reset',
        config: { ...initial.config, checkpoint: 'boss' },
      })
    ).status,
    200,
  );
  let s = await state();
  assert.equal(s.waveOffset, 4);
  assert.equal(s.snapshot.wave, 1);
  assert.ok(s.snapshot.waveInfo?.boss);
  await post('control', { generation: s.generation, type: 'speed', speed: 4 });
  await post('control', { generation: s.generation, type: 'pause', paused: false });
  await new Promise((resolve) => setTimeout(resolve, 300));
  s = await state();
  assert.ok(
    s.snapshot.tick >= 10 && s.snapshot.tick <= 40,
    `Unexpected fixed-step count ${s.snapshot.tick}`,
  );
  await post('control', { generation: s.generation, type: 'pause', paused: true });
  const tick = (await state()).snapshot.tick;
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal((await state()).snapshot.tick, tick);
  await post('control', { generation: s.generation, type: 'pause', paused: false });
  await new Promise((resolve) => setTimeout(resolve, 35));
  assert.ok((await state()).snapshot.tick <= tick + 6, 'Paused time caught up.');
  await post('control', { generation: s.generation, type: 'pause', paused: true });
});

test('workbench bulk action uses exact instance costs and paid minimum-level construction', async () => {
  const prior = await state();
  assert.equal(
    (
      await post('control', {
        generation: prior.generation,
        type: 'reset',
        config: { ...prior.config, checkpoint: 'opening' },
      })
    ).status,
    200,
  );
  const initial = await state();
  const cost = getTowerTypeUpgradeCost(
    initial.snapshot.towers.filter((t) => t.seatId === 0),
    'watchtower',
    3,
  )!;
  const response = await post('action', {
    generation: initial.generation,
    seatId: 0,
    action: { type: 'upgradeTowerType', towerType: 'watchtower', level: 3 },
  });
  assert.equal(response.status, 200);
  const changed = (await response.json()).state as WorkbenchState;
  assert.equal(changed.snapshot.progression[0].minimumTowerLevels.watchtower, 3);
  assert.equal(changed.snapshot.seats[0].gold, initial.snapshot.seats[0].gold - cost);
  const cell = changed.snapshot.map.buildZones[0].tiles.find(
    ([x, y]) => y > 3 && !changed.snapshot.towers.some((t) => t.x === x && t.y === y),
  )!;
  const builtResponse = await post('action', {
    generation: changed.generation,
    seatId: 0,
    action: { type: 'placeTower', towerType: 'watchtower', x: cell[0], y: cell[1] },
  });
  assert.equal(builtResponse.status, 200);
  const built = (await builtResponse.json()).state as WorkbenchState;
  assert.equal(built.snapshot.towers.at(-1)!.level, 3);
  assert.equal(
    built.snapshot.seats[0].gold,
    changed.snapshot.seats[0].gold - getTowerBuildCost('watchtower', 3),
  );
});
