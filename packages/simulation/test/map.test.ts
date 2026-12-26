import assert from 'node:assert/strict';
import test from 'node:test';
import type { Tower } from '@woodland/contracts';
import { canPlaceTower, findRoute, starterMap, validateMap, zoneAt } from '../src/index.ts';

const copy = () => structuredClone(starterMap);
test('starter map validates; routes are cardinal and cross upstream before downstream', () => {
  assert.deepEqual(validateMap(starterMap), starterMap);
  const route = findRoute(starterMap);
  assert.deepEqual(route[0], starterMap.spawns[0].tile);
  assert.deepEqual(route.at(-1), starterMap.goals[0].tile);
  for (let i = 1; i < route.length; i++)
    assert.equal(
      Math.abs(route[i][0] - route[i - 1][0]) + Math.abs(route[i][1] - route[i - 1][1]),
      1,
    );
  const upstream = route.findIndex(([x, y]) => zoneAt(starterMap, x, y) === 1);
  assert.ok(
    upstream >= 0 && route.findIndex(([x, y]) => zoneAt(starterMap, x, y) === 0) > upstream,
  );
  assert.deepEqual(
    findRoute(starterMap, new Set(starterMap.buildZones[0].tiles.map((t) => t.join(',')))),
    [],
  );
});
test('malformed, oversized and unsupported map inputs are rejected', () => {
  for (const bad of [
    null,
    [],
    {},
    { ...copy(), schemaVersion: 2 },
    { ...copy(), width: 129 },
    { ...copy(), name: '' },
    { ...copy(), supportedPlayerCounts: [2] },
    { ...copy(), extra: true },
  ])
    assert.throws(() => validateMap(bad), /Invalid map/);
  const bad = copy();
  bad.terrainRows[1] = 'bad';
  assert.throws(() => validateMap(bad), /terrainRows/);
});
test('overlapping zones, marker construction and missing goal are rejected', () => {
  const overlap = copy();
  overlap.buildZones[1].tiles.push(overlap.buildZones[0].tiles[0]);
  assert.throws(() => validateMap(overlap), /overlapping/);
  const marker = copy();
  marker.buildZones[0].tiles.push(marker.goals[0].tile);
  assert.throws(() => validateMap(marker), /overlaps/);
  const missing = copy();
  missing.spawns[0].goalId = 'absent';
  assert.throws(() => validateMap(missing), /missing goal/);
});
test('unreachable maps and solo-zone bypasses are rejected', () => {
  const sealed = copy();
  sealed.terrainRows[8] = '############';
  assert.throws(() => validateMap(sealed), /cannot reach/);
  const bypass = copy();
  bypass.buildZones[0].tiles = bypass.buildZones[0].tiles.filter(([x]) => x !== 1);
  assert.throws(() => validateMap(bypass), /bypass/);
});
test('validation returns independent data', () => {
  const source = copy(),
    validated = validateMap(source);
  source.buildZones[0].tiles[0][0] = 100;
  assert.deepEqual(validated, starterMap);
});
test('placement validates bounds, markers, ownership and occupancy without prohibiting blockades', () => {
  const place = (seat: number, x: number, y: number, towers: Tower[] = []) =>
    canPlaceTower(starterMap, towers, seat, x, y).code;
  assert.equal(place(0, 2.5, 12), 'invalid-coordinate');
  assert.equal(place(0, NaN, 12), 'invalid-coordinate');
  assert.equal(place(0, -1, 12), 'out-of-bounds');
  assert.equal(place(0, 12, 12), 'out-of-bounds');
  assert.equal(place(0, 2, 20), 'out-of-bounds');
  assert.equal(place(9, 2, 12), 'invalid-seat');
  assert.equal(place(0, 0, 12), 'blocked-terrain');
  assert.equal(place(0, 5, 18), 'map-marker');
  assert.equal(place(0, 5, 1), 'map-marker');
  assert.equal(place(0, 2, 3), 'wrong-zone');
  assert.equal(place(0, 2, 12), 'ok');
  assert.equal(place(1, 2, 3), 'ok');
  const towers: Tower[] = Array.from({ length: 9 }, (_, i) => ({
    id: String(i),
    seatId: 0,
    x: i + 1,
    y: 14,
    health: 100,
  }));
  assert.equal(canPlaceTower(starterMap, towers, 0, 10, 14).ok, true);
  towers.push({ id: 'last', seatId: 0, x: 10, y: 14, health: 100 });
  assert.equal(place(0, 10, 14, towers), 'occupied');
  assert.deepEqual(findRoute(starterMap, new Set(towers.map((t) => `${t.x},${t.y}`))), []);
});
