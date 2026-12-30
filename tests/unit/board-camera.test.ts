import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { getMap } from '@woodland/simulation';
import { getBoardFrame, fitBoardCamera } from '../../apps/client/src/board-camera.ts';

test('focus frames enclose own cells, include lane approaches and keep source maps intact', () => {
  const map = getMap('five-lanes');
  const before = JSON.stringify(map);
  for (const seatId of [0, 1, 2, 3, 4]) {
    const frame = getBoardFrame(map, seatId);
    assert.equal(frame.xMax - frame.xMin, 9);
    assert.equal(frame.zMax - frame.zMin, 17);
    const lane = map.lanes!.find((lane) => lane.seatId === seatId)!;
    const spawn = map.spawns.find((spawn) => spawn.id === lane.spawnId)!;
    assert.equal((frame.xMin + frame.xMax) / 2, spawn.tile[0] + 0.5 - map.width / 2);
    for (const [x, y] of map.buildZones.find((zone) => zone.seatId === seatId)!.tiles) {
      assert.ok(x - map.width / 2 >= frame.xMin);
      assert.ok(x + 1 - map.width / 2 <= frame.xMax);
      assert.ok(y - map.height / 2 >= frame.zMin);
      assert.ok(y + 1 - map.height / 2 <= frame.zMax);
    }
  }
  assert.deepEqual(getBoardFrame(map, 99), getBoardFrame(map, null));
  assert.equal(getBoardFrame(map, null).xMax - getBoardFrame(map, null).xMin, map.width);
  assert.equal(JSON.stringify(map), before);
});

test('full maps and focused zones fit on wide and narrow screens, preserving aim angle and grid raycasts', () => {
  for (const mapId of ['starter-glade', 'five-lanes', 'fork-in-the-road']) {
    const map = getMap(mapId);
    for (const seatId of [null, 0, ...map.buildZones.map((zone) => zone.seatId)]) {
      const frame = getBoardFrame(map, seatId);
      const center = new THREE.Vector3(
        (frame.xMin + frame.xMax) / 2,
        0,
        (frame.zMin + frame.zMax) / 2,
      );
      for (const aspect of [0.45, 1.8, 3.8]) {
        const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
        fitBoardCamera(camera, frame, aspect);
        assert.ok(center.clone().project(camera).length() < 1.01);
        assert.ok(Math.abs(center.clone().project(camera).x) < 1e-8);
        assert.ok(Math.abs(center.clone().project(camera).y) < 1e-8);
        assert.ok(
          camera.position
            .clone()
            .sub(center)
            .equals(new THREE.Vector3(3, 26, 26)),
        );
        for (const x of [frame.xMin, frame.xMax])
          for (const z of [frame.zMin, frame.zMax])
            for (const y of [0, 2]) {
              const projected = new THREE.Vector3(x, y, z).project(camera);
              assert.ok(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1);
            }
        // A projected real build cell must raycast back to that exact grid cell.
        const [x, y] = map.buildZones.find((zone) => zone.seatId === (seatId ?? 0))!.tiles[0];
        const point = new THREE.Vector3(x + 0.5 - map.width / 2, 0.22, y + 0.5 - map.height / 2);
        const projected = point.clone().project(camera);
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
        const hit = ray.ray.intersectPlane(
          new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.22),
          new THREE.Vector3(),
        )!;
        assert.ok(hit.distanceTo(point) < 1e-7);
        const width = camera.right - camera.left;
        fitBoardCamera(camera, frame, aspect, 2);
        assert.ok(Math.abs(camera.right - camera.left - width / 2) < 1e-8);
      }
    }
  }
});
