import { expect, test, type Page } from '@playwright/test';
import * as THREE from 'three';
import { createGameServer } from '../../apps/server/src/server.ts';
import { getMap } from '@woodland/simulation';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { getBoardFrame, fitBoardCamera } from '../../apps/client/src/board-camera.ts';

// Project a lane cell through the production camera without exposing app internals.
async function clickLaneCell(page: Page, x: number, y: number, seatId: number | null) {
  const map = getMap('five-lanes');
  const board = page.locator('#board');
  const bounds = await board.boundingBox();
  if (!bounds) throw Error('Board is not visible');
  const aspect = bounds.width / bounds.height;
  const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  fitBoardCamera(camera, getBoardFrame(map, seatId), aspect);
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
    await expect(owner.locator('#toggle-overview')).toBeEnabled();
    await clickLaneCell(owner, 1, 14, 0);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('75 gold');
    await rival.goto(await owner.locator('#invite-link').inputValue());
    await rival.getByLabel('Your name').fill('Right lane');
    await rival.locator('#join-room').click();
    await expect(rival.locator('#toggle-overview')).toBeDisabled();
    await openDialog(rival, 'camp');
    await rival.getByRole('button', { name: 'Take Lane 5', exact: true }).click();
    await closeDialogs(rival);
    await expect(rival.locator('#toggle-overview')).toBeEnabled();
    await clickLaneCell(rival, 75, 3, 4);
    await expect(rival.locator('[data-seat="4"] .stats')).toContainText('60 gold');
    await rival.locator('#toggle-overview').click();
    await expect(rival.locator('#toggle-overview')).toHaveText('Focus my zone');
    // Close selected-tower details before using the far corner beneath that overlay.
    await rival.locator('#clear-inspection').click();
    await rival.locator('[data-tower-type="wall"]').click();
    await clickLaneCell(rival, 81, 14, null);
    await expect(rival.locator('[data-seat="4"] .stats')).toContainText('55 gold');
    await rival.locator('#toggle-overview').click();
    await rival.locator('#reset-view').click();
    await rival.locator('#inspect-mode').click();
    await clickLaneCell(rival, 75, 3, 4);
    await expect(rival.locator('#tower-inspection')).toContainText('Watchtower');
    // Taking another seat must reframe immediately, then restore the inherited lane.
    await openDialog(rival, 'camp');
    await rival.locator('#spectate').click();
    await rival.getByRole('button', { name: 'Take Lane 3', exact: true }).click();
    await closeDialogs(rival);
    await rival.locator('[data-tower-type="wall"]').click();
    await clickLaneCell(rival, 37, 14, 2);
    await expect(rival.locator('[data-seat="2"] .stats')).toContainText('75 gold');
    await openDialog(rival, 'camp');
    await rival.locator('#spectate').click();
    await rival.getByRole('button', { name: 'Take Lane 5', exact: true }).click();
    await closeDialogs(rival);
    await rival.locator('#inspect-mode').click();
    await clickLaneCell(rival, 75, 3, 4);
    await expect(rival.locator('#tower-inspection')).toContainText('Watchtower');
    await rival.reload();
    await expect(rival.locator('#your-role')).toContainText('Lane 5');
    await rival.locator('#inspect-mode').click();
    await clickLaneCell(rival, 75, 3, 4);
    await expect(rival.locator('#tower-inspection')).toContainText('Watchtower');
    await owner.screenshot({ path: 'test-results/five-lanes-camera.png', fullPage: true });
    await owner.locator('#start-match').click();
    await owner.locator('#start-wave').click();
    await expect(owner.locator('[data-lane-seat="0"]')).toContainText('Out');
    await expect(rival.locator('[data-lane-seat="4"]')).toContainText('Winner');
    await expect(owner.locator('[data-lane-seat="1"]')).toContainText('Inactive');
    await expect(owner.locator('#lives')).toContainText('0 lives');
    await expect(rival.locator('#lives')).toHaveText('1 lives');
    await expect(owner.locator('#build-mode')).toBeDisabled();
    await expect(owner.locator('#match-notice')).toContainText('Lane 5 wins');
    await owner.locator('#inspect-mode').click();
    await clickLaneCell(owner, 1, 14, 0);
    await expect(owner.locator('#tower-inspection')).toContainText('Wall');
    await clickLaneCell(rival, 75, 3, 4);
    await expect(rival.locator('#tower-inspection')).toContainText('Watchtower');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
