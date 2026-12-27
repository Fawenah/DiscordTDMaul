import assert from 'node:assert/strict';
import test from 'node:test';
import { createStressFixture } from '../performance/fixture.ts';

test('browser stress fixtures contain genuine stable 120/300/600 creature checkpoints', () => {
  for (const count of [120, 300, 600]) {
    const fixture = createStressFixture(count, 1);
    assert.equal(fixture.snapshots.length, 11);
    for (const snapshot of fixture.snapshots) {
      assert.equal(snapshot.enemies.length, count);
      assert.equal(snapshot.activeSeatCount, 6);
      assert.equal(new Set(snapshot.enemies.map((enemy) => enemy.id)).size, count);
      assert.equal(new Set(snapshot.enemies.map((enemy) => enemy.species)).size, 5);
      assert.equal(snapshot.towers.length, 48);
      assert.equal(snapshot.kills, 0);
      assert.equal(snapshot.leaks, 0);
      assert.equal(snapshot.remainingToSpawn, 0);
    }
    assert.ok(fixture.snapshots.at(-1)!.tick > fixture.snapshots[0].tick);
    assert.ok(fixture.traffic.changePayloadBytes > 0);
    assert.equal(fixture.simulation.steps, 20);
  }
});
