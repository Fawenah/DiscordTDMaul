import { expect, test, type Page } from '@playwright/test';
import * as THREE from 'three';
import { createGameServer } from '../../apps/server/src/server.ts';
import { getMap } from '@woodland/simulation';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';

// Project a lane cell through the production camera without exposing app internals.
async function clickLaneCell(page: Page, x: number, y: number) {
  const map = getMap('five-lanes');
  const board = page.locator('#board');
  const bounds = await board.boundingBox();
  if (!bounds) throw Error('Board is not visible');
  const aspect = bounds.width / bounds.height;
  const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  camera.position.set(3, 26, 26);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  let extentX = 0,
    extentY = 0;
  for (const cx of [-map.width / 2 - 1, map.width / 2 + 1])
    for (const cz of [-map.height / 2 - 1, map.height / 2 + 1]) {
      const point = new THREE.Vector3(cx, 0, cz).applyMatrix4(camera.matrixWorldInverse);
      extentX = Math.max(extentX, Math.abs(point.x));
      extentY = Math.max(extentY, Math.abs(point.y));
    }
  const half = Math.max(extentY + 1, extentX / aspect + 1);
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();
  const point = new THREE.Vector3(x - (map.width - 1) / 2, 0.22, y - (map.height - 1) / 2).project(
    camera,
  );
  await board.click({
    position: {
      x: ((point.x + 1) / 2) * bounds.width,
      y: ((1 - point.y) / 2) * bounds.height,
    },
  });
}

test('competitive outer lanes remain clickable and show individual elimination and winner', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({
    simulation: {
      startingLives: 1,
      waves: [{ count: 1, health: 1, speed: 20, spawnInterval: 0.05, reward: 20 }],
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([
    browser.newContext({ viewport: { width: 1440, height: 960 } }),
    browser.newContext({ viewport: { width: 1440, height: 960 } }),
  ]);
  const [owner, rival] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, rival]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await expect(owner.locator('#map-select')).toBeEnabled();
    await owner.locator('#game-mode').selectOption('competitive');
    await expect(owner.locator('#map-select')).toHaveValue('five-lanes');
    await owner.locator('#capacity').selectOption('5');
    await owner.getByLabel('Your name').fill('Left lane');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#lane-scoreboard')).toBeVisible();
    await owner.locator('[data-tower-type="wall"]').click();
    await clickLaneCell(owner, 1, 14);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('75 gold');
    await rival.goto(await owner.locator('#invite-link').inputValue());
    await rival.getByLabel('Your name').fill('Right lane');
    await rival.locator('#join-room').click();
    await openDialog(rival, 'camp');
    await rival.getByRole('button', { name: 'Take Lane 5', exact: true }).click();
    await closeDialogs(rival);
    await clickLaneCell(rival, 66, 3);
    await expect(rival.locator('[data-seat="4"] .stats')).toContainText('60 gold');
    await owner.screenshot({ path: 'test-results/five-lanes-camera.png', fullPage: true });
    await owner.locator('#start-match').click();
    await owner.locator('#start-wave').click();
    await expect(owner.locator('[data-lane-seat="0"]')).toContainText('Out');
    await expect(rival.locator('[data-lane-seat="4"]')).toContainText('Winner');
    await expect(owner.locator('[data-lane-seat="1"]')).toContainText('Inactive');
    await expect(owner.locator('#lives')).toContainText('0 / 1');
    await expect(rival.locator('#lives')).toHaveText('1 / 1');
    await expect(owner.locator('#build-mode')).toBeDisabled();
    await expect(owner.locator('#match-notice')).toContainText('Lane 5 wins');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
