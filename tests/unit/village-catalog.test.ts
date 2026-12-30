import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  VILLAGE_SENDS,
  VILLAGE_SEND_TYPES,
  isVillageSendType,
  VILLAGE_INCOME_TICKS,
  SIMULATION_STEP,
} from '@woodland/contracts';
import { getMap, getMapSummaries, validateMap } from '@woodland/simulation';

test('Village Wars catalogue has rising sends, explicit income and bounded distinct bosses', () => {
  const regular = VILLAGE_SEND_TYPES.map((type) => VILLAGE_SENDS[type]).filter(
    (send) => !send.boss,
  );
  assert.deepEqual(
    regular.map((send) => send.cost),
    [5, 10, 15, 20, 25],
  );
  assert.deepEqual(
    regular.map((send) => send.income),
    [1, 2, 3, 4, 5],
  );
  assert.equal(VILLAGE_INCOME_TICKS * SIMULATION_STEP, 15);
  for (const type of VILLAGE_SEND_TYPES) {
    const send = VILLAGE_SENDS[type];
    assert.ok(isVillageSendType(type));
    assert.ok(send.health > 0 && send.speed > 0 && send.income > 0);
    if (send.boss) assert.ok(send.cost > regular.at(-1)!.cost);
  }
  for (const value of ['__proto__', 'constructor', {}, null, 'leafling ', 'unknown'])
    assert.equal(isVillageSendType(value), false);
});

test('Village Wars registers independent lanes without changing Competitive or accepting connected lanes', () => {
  const map = getMap('village-wars'),
    competitive = getMap('five-lanes');
  assert.equal(map.mode, 'village-wars');
  assert.equal(competitive.mode, 'competitive');
  assert.deepEqual(map.terrainRows, competitive.terrainRows);
  assert.deepEqual(map.buildZones, competitive.buildZones);
  assert.deepEqual(map.supportedPlayerCounts, [1, 2, 3, 4, 5]);
  assert.equal(getMapSummaries().find((entry) => entry.id === map.id)?.mode, 'village-wars');
  assert.deepEqual(validateMap(map), map);
  const invalid = structuredClone(map);
  invalid.lanes![1].goalId = invalid.lanes![0].goalId;
  assert.throws(() => validateMap(invalid), /unique matching spawn and goal/);
  map.buildZones[0].tiles.length = 0;
  assert.equal(getMap('village-wars').buildZones[0].tiles.length, 135);
});
