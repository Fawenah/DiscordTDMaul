import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { convertRawMap } from '../../scripts/lib/raw-map.ts';

const source = '[#, #, #, #, #]\n[S;start;home, 0, ., G;home, #],\n[#, #, #, #, #],';
const parse = (raw = source) => convertRawMap(raw, 'test-map', 'Test map');

test('sheet conversion preserves coordinates, markers and zero-based seat ownership', () => {
  const map = parse(`\uFEFF\n${source.replaceAll('\n', '\r\n')}\n`);
  assert.deepEqual(map.terrainRows, ['#####', '....#', '#####']);
  assert.deepEqual(map.buildZones, [{ seatId: 0, tiles: [[1, 1]] }]);
  assert.deepEqual(map.spawns, [{ id: 'start', goalId: 'home', tile: [0, 1] }]);
  assert.deepEqual(map.goals, [{ id: 'home', tile: [3, 1] }]);
});

test('spreadsheet example converts to the generated six-seat multiple-spawn map', () => {
  const raw = readFileSync(
    new URL('../../maps/rawMaps/fork-in-the-road.v1.txt', import.meta.url),
    'utf8',
  );
  const map = convertRawMap(raw, 'fork-in-the-road', 'Fork In The Road');
  assert.equal(map.width, 27);
  assert.equal(map.height, 36);
  assert.equal(map.spawns.length, 6);
  assert.equal(map.goals.length, 1);
  assert.deepEqual(map.supportedPlayerCounts, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(
    map.buildZones.map((zone) => zone.seatId),
    [0, 1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    map,
    JSON.parse(
      readFileSync(new URL('../../maps/fork-in-the-road.v1.json', import.meta.url), 'utf8'),
    ),
  );
});

test('nine spreadsheet seats are accepted by the map schema', () => {
  const map = parse(
    '[#, #, #, #, #, #, #, #, #, #, #]\n[S;s;g, 0, 1, 2, 3, 4, 5, 6, 7, 8, G;g]\n[#, #, #, #, #, #, #, #, #, #, #]',
  );
  assert.equal(map.buildZones.at(-1)?.seatId, 8);
  assert.equal(map.supportedPlayerCounts.at(-1), 9);
});

test('malformed cells and ragged rows report their location', () => {
  assert.throws(() => parse(''), /empty/);
  assert.throws(() => parse('not a row'), /Line 1/);
  assert.throws(() => parse(source.replace('0, .', '0')), /Line 2.*expected 5 tiles/);
  for (const token of ['9', '10', 'S;start', 'G;', '', 'script()'])
    assert.throws(() => parse(source.replace(' 0,', ` ${token},`)), /Tile \(1, 1\)/);
});

test('semantic map errors reject missing goals, duplicate IDs, seat gaps and bad routes', () => {
  assert.throws(() => parse(source.replace('S;start;home', 'S;start;missing')), /missing goal/);
  assert.throws(() => parse(source.replace('S;start;home', 'S;home;home')), /duplicate marker/);
  assert.throws(() => parse(source.replace(' 0,', ' 2,')), /contiguous/);
  assert.throws(() => parse(source.replace(' 0, .,', ' #, 0,')), /cannot reach/);
  assert.throws(
    () => parse('[., ., ., ., #]\n[S;s;g, 0, ., G;g, #]\n[#, #, #, #, #]'),
    /bypass the solo zone/,
  );
});
