import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameMap } from '@woodland/contracts';
import { getMap, getMapSummaries, validateMap } from '../src/index.ts';

const fresh = () => getMap('five-lanes');

test('five lanes has centered markers, exact 9 by 15 build rectangles and unreachable neighboring lanes', () => {
  const map = fresh();
  assert.equal(map.mode, 'competitive');
  assert.equal(map.width, 83);
  assert.equal(map.height, 19);
  assert.deepEqual(map.supportedPlayerCounts, [1, 2, 3, 4, 5]);
  assert.equal(map.lanes?.length, 5);
  assert.equal(getMapSummaries().find((summary) => summary.id === map.id)?.mode, 'competitive');
  assert.deepEqual(validateMap(map), map);
  for (const zone of map.buildZones) {
    const start = 1 + zone.seatId * 18;
    assert.deepEqual(
      zone.tiles,
      Array.from({ length: 135 }, (_, i) => [start + (i % 9), 2 + Math.floor(i / 9)]),
    );
    const lane: NonNullable<GameMap['lanes']>[number] = map.lanes!.find(
      (entry) => entry.seatId === zone.seatId,
    )!;
    assert.deepEqual(map.spawns.find((spawn) => spawn.id === lane.spawnId)?.tile, [start + 4, 1]);
    assert.deepEqual(map.goals.find((goal) => goal.id === lane.goalId)?.tile, [start + 4, 17]);
    // Every enemy position in another lane remains farther than the maximum tower range (8).
    for (const other of map.buildZones.filter((entry) => entry.seatId !== zone.seatId)) {
      const otherStart = 1 + other.seatId * 18;
      for (const [x, y] of zone.tiles) {
        for (let b = 1; b <= 17; b++) {
          for (let a = otherStart; a < otherStart + 9; a++) assert.ok(Math.hypot(a - x, b - y) > 8);
        }
      }
    }
    if (zone.seatId < 4) {
      for (let x = start + 9; x < start + 18; x++) {
        assert.ok(map.terrainRows.every((row) => row[x] === '#'));
      }
    }
  }
});

test('competitive lane metadata is strict, complete and references matching unique markers', () => {
  for (const mutate of [
    (map: any) => {
      map.mode = 'versus';
    },
    (map: any) => {
      delete map.lanes;
    },
    (map: any) => {
      map.lanes = {};
    },
    (map: any) => {
      map.lanes.pop();
    },
    (map: any) => {
      map.lanes[1].seatId = 0;
    },
    (map: any) => {
      map.lanes[0].seatId = 0.5;
    },
    (map: any) => {
      map.lanes[0].spawnId = 'absent';
    },
    (map: any) => {
      map.lanes[0].goalId = map.goals[1].id;
    },
    (map: any) => {
      map.lanes[0].extra = true;
    },
    (map: any) => {
      map.goals.push({ id: 'extra', tile: [1, 1] });
    },
    (map: any) => {
      map.mode = 'team';
    },
  ]) {
    const map = fresh();
    mutate(map);
    assert.throws(() => validateMap(map), /Invalid map/);
  }
});

test('competitive routes cannot bypass their own build zone or connect different lanes', () => {
  const connected = fresh();
  connected.terrainRows[1] =
    connected.terrainRows[1].slice(0, 10) + '.'.repeat(9) + connected.terrainRows[1].slice(19);
  assert.throws(() => validateMap(connected), /isolated/);
  const bypass = fresh();
  bypass.buildZones[0].tiles = bypass.buildZones[0].tiles.filter(([x]) => x !== 1);
  assert.throws(() => validateMap(bypass), /bypass its build zone/);
  const disconnected = fresh();
  disconnected.terrainRows[10] =
    disconnected.terrainRows[10].slice(0, 12) + '.' + disconnected.terrainRows[10].slice(13);
  disconnected.buildZones[0].tiles.push([12, 10]);
  assert.throws(() => validateMap(disconnected), /contain its own build zone/);
});

test('legacy team maps retain their schema shape and competitive metadata is detached', () => {
  const team = getMap();
  assert.equal(team.mode, undefined);
  assert.equal(team.lanes, undefined);
  assert.deepEqual(validateMap(team), team);
  assert.equal(getMapSummaries().find((summary) => summary.id === team.id)?.mode, 'team');
  const source = fresh();
  const normalized = validateMap(source);
  source.lanes![0].seatId = 99;
  assert.equal(normalized.lanes![0].seatId, 0);
  normalized.lanes![0].goalId = 'changed';
  assert.equal(fresh().lanes![0].goalId, 'village-0');
});
