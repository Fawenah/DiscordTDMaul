import * as THREE from 'three';
import type { GameMap } from '@woodland/contracts';

export interface BoardFrame {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

/** Use cell edges, including lane approaches, so the complete maze stays visible. */
export function getBoardFrame(map: GameMap, seatId: number | null): BoardFrame {
  const tiles =
    seatId === null
      ? []
      : map.buildZones.filter((zone) => zone.seatId === seatId).flatMap((zone) => zone.tiles);
  if (!tiles.length)
    return {
      xMin: -map.width / 2,
      xMax: map.width / 2,
      zMin: -map.height / 2,
      zMax: map.height / 2,
    };
  const lane = map.lanes?.find((lane) => lane.seatId === seatId);
  if (lane) {
    const spawn = map.spawns.find((spawn) => spawn.id === lane.spawnId);
    const goal = map.goals.find((goal) => goal.id === lane.goalId);
    if (spawn) tiles.push(spawn.tile);
    if (goal) tiles.push(goal.tile);
  }
  const xs = tiles.map(([x]) => x),
    ys = tiles.map(([, y]) => y);
  return {
    xMin: Math.min(...xs) - map.width / 2,
    xMax: Math.max(...xs) + 1 - map.width / 2,
    zMin: Math.min(...ys) - map.height / 2,
    zMax: Math.max(...ys) + 1 - map.height / 2,
  };
}

/** Preserve the established slight angle while centering and fitting the chosen area. */
export function fitBoardCamera(
  camera: THREE.OrthographicCamera,
  frame: BoardFrame,
  aspect: number,
  zoom = 1,
) {
  const x = (frame.xMin + frame.xMax) / 2,
    z = (frame.zMin + frame.zMax) / 2;
  camera.position.set(x + 3, 26, z + 26);
  camera.lookAt(x, 0, z);
  camera.updateMatrixWorld();
  let extentX = 0,
    extentY = 0;
  const point = new THREE.Vector3();
  for (const px of [frame.xMin - 1, frame.xMax + 1])
    for (const pz of [frame.zMin - 1, frame.zMax + 1])
      for (const py of [0, 2]) {
        point.set(px, py, pz).applyMatrix4(camera.matrixWorldInverse);
        extentX = Math.max(extentX, Math.abs(point.x));
        extentY = Math.max(extentY, Math.abs(point.y));
      }
  const half = Math.max(extentY + 1, extentX / aspect + 1) / zoom;
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();
}
