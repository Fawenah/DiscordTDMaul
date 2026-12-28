import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MAP_ID,
  findRoute,
  getMap,
  getMapSummaries,
  starterMap,
  validateMap,
  zoneAt,
} from '../src/index.ts';

test('shipped maps validate and preserve serial upstream/downstream coverage', () => {
  assert.deepEqual(
    getMapSummaries().map((map) => map.id),
    ['starter-glade', 'starter-glade-thin', 'fork-in-the-road', 'five-lanes'],
  );
  for (const summary of getMapSummaries()) {
    const map = getMap(summary.id);
    assert.deepEqual(validateMap(map), map);
    assert.deepEqual(summary, {
      mode: map.mode ?? 'team',
      id: map.id,
      name: map.name,
      width: map.width,
      height: map.height,
      supportedPlayerCounts: map.supportedPlayerCounts,
    });
    const route = findRoute(map);
    assert.deepEqual(route[0], map.spawns[0].tile);
    assert.deepEqual(route.at(-1), map.goals[0].tile);
    if (summary.mode === 'competitive') continue;
    const upstream = route.findIndex(([x, y]) => zoneAt(map, x, y) === 1);
    const downstream = route.findIndex(([x, y]) => zoneAt(map, x, y) === 0);
    assert.ok(upstream >= 0 && downstream > upstream, map.id);
    // Fork's upstream branches are alternatives; only its solo zone is mandatory.
    for (const zone of map.id === 'fork-in-the-road'
      ? map.buildZones.slice(0, 1)
      : map.buildZones) {
      assert.deepEqual(
        findRoute(map, new Set(zone.tiles.map((tile) => tile.join(',')))),
        [],
        `${map.id}: seat ${zone.seatId} cannot be bypassed`,
      );
    }
  }
});

test('thin map retains supplied terrain, markers and valid first-leg building cells', () => {
  const map = getMap('starter-glade-thin');
  assert.equal(map.width, 10);
  assert.equal(map.height, 19);
  assert.equal(map.terrainRows[8], '########.#');
  assert.equal(map.terrainRows[10], '#.########');
  assert.deepEqual(map.spawns[0].tile, [5, 1]);
  assert.deepEqual(map.goals[0].tile, [5, 17]);
  assert.deepEqual(
    map.buildZones.map((zone) => zone.tiles.length),
    [40, 40],
  );
  for (let x = 1; x <= 8; x++) assert.equal(zoneAt(map, x, 12), 0);
});

test('map lookup defaults only for missing IDs and rejects unknown values', () => {
  assert.equal(DEFAULT_MAP_ID, 'starter-glade');
  assert.deepEqual(getMap(), starterMap);
  assert.deepEqual(getMap(undefined), starterMap);
  for (const unknown of [null, '', 'missing', '../maps/starter-glade', 1, {}, ['starter-glade']]) {
    assert.throws(() => getMap(unknown), /Unknown map/);
  }
});

test('room maps and metadata cannot mutate the catalog or another room', () => {
  const first = getMap('starter-glade-thin');
  const second = getMap('starter-glade-thin');
  const pristine = structuredClone(second);
  first.buildZones[0].tiles[0][0] = 999;
  first.terrainRows[0] = '..........';
  first.supportedPlayerCounts.push(8);
  assert.deepEqual(second, pristine);
  assert.deepEqual(getMap('starter-glade-thin'), pristine);
  const metadata = getMapSummaries();
  metadata[0].name = 'changed';
  metadata[0].supportedPlayerCounts.push(8);
  assert.equal(getMapSummaries()[0].name, 'The Long Glade');
  assert.deepEqual(getMapSummaries()[0].supportedPlayerCounts, [1, 2]);
});
