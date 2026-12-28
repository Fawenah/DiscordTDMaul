import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect, type Page } from '@playwright/test';
import * as THREE from 'three';
import { CARD_DEFINITIONS } from '@woodland/contracts';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';

// Matches the fixed, slightly angled camera, without exposing application internals.
async function clickCell(page: Page, x: number, y: number) {
  const board = page.locator('#board');
  await board.scrollIntoViewIfNeeded();
  const bounds = await board.boundingBox();
  if (!bounds) throw new Error('Board is not visible');
  const aspect = bounds.width / bounds.height;
  const camera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 200);
  camera.position.set(3, 26, 26);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  let extentX = 0;
  let extentY = 0;
  for (const cx of [-7, 7])
    for (const cy of [-11, 11]) {
      const point = new THREE.Vector3(cx, 0, cy).applyMatrix4(camera.matrixWorldInverse);
      extentX = Math.max(extentX, Math.abs(point.x));
      extentY = Math.max(extentY, Math.abs(point.y));
    }
  const half = Math.max(extentY + 1, extentX / aspect + 1);
  camera.left = -half * aspect;
  camera.right = half * aspect;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();
  const point = new THREE.Vector3(x - 5.5, 0.22, y - 9.5).project(camera);
  await board.click({
    position: { x: ((point.x + 1) / 2) * bounds.width, y: ((1 - point.y) / 2) * bounds.height },
  });
}

test('quick card checkpoint shows rarity, usable choices and current tower attributes', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.cards.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture address');
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Card tester');
    await page.locator('#create-room').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    const watch = page.locator('[data-tower-type="watchtower"]');
    await expect(watch).toContainText(/damage/i);
    await expect(watch).toContainText(/range/i);
    await expect(watch).toContainText(/\/s|speed|every/i);
    await page.locator('[data-tower-type="dew-bell"]').click();
    await expect(page.locator('[data-tower-type="dew-bell"]')).toContainText(/25%/);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const choices = page.locator('#reward-choices [data-choice-kind="card"]');
    await expect(choices).toHaveCount(3);
    const names = await choices.locator('strong').allTextContents();
    expect(new Set(names).size).toBe(3);
    for (const choice of await choices.all()) {
      await expect(choice).toHaveAttribute(
        'data-rarity',
        /^(common|uncommon|rare|epic|legendary)$/,
      );
      await expect(choice).toContainText(/common|uncommon|rare|epic|legendary/i);
      await expect(choice).not.toContainText(/health|repair|regenerat/i);
    }
    const selected = await choices.first().locator('strong').textContent();
    await choices.first().click();
    await expect(page.locator('#progression-summary')).toContainText(selected!);
    await expect(choices).toHaveCount(0);
    // Every catalog entry, including ones not dealt by this seed, has a tier.
    expect(new Set(Object.values(CARD_DEFINITIONS).map((card) => card.rarity)).size).toBe(5);
    await page.screenshot({ path: 'test-results/quick-card-checkpoint.png', fullPage: true });
  } finally {
    await server.gracefullyShutdown(false);
  }
});

test('quick boss checkpoint equips by item then tower click and returns items on sale', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.boss.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [page, observer] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const actor of [page, observer])
    actor.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Item tester');
    await page.locator('#create-room').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await page.locator('#cell-x').fill('3');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await observer.goto(await page.locator('#invite-link').inputValue());
    await observer.getByLabel('Your name').fill('Spectator');
    await observer.locator('#join-room').click();
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const reward = page.locator('#reward-choices [data-choice-kind="item"]').first();
    await expect(reward).toBeVisible();
    const itemName = await reward.locator('strong').textContent();
    await reward.click();
    let stored = page.locator('#item-storage [data-storage-id][data-seat-id="0"]').first();
    await expect(stored).toContainText(itemName!);
    const id = await stored.getAttribute('data-storage-id');
    await expect(page.locator('#item-storage select')).toHaveCount(0);
    await expect(observer.locator('[data-select-item]')).toBeDisabled();
    await stored.click();
    await expect(stored).toHaveAttribute('aria-pressed', 'true');
    // Empty cells reject assignment without spending/consuming the item.
    await clickCell(page, 4, 12);
    await expect(stored).toBeVisible();
    await expect(stored).toHaveAttribute('aria-pressed', 'true');
    await clickCell(page, 2, 12);
    await expect(page.locator('#item-storage [data-storage-id]')).toHaveCount(0);
    await openDialog(page, 'grid');
    await page.locator('#cell-x').fill('2');
    await page.locator('#inspect-cell').click();
    await closeDialogs(page);
    await expect(page.locator('#tower-inspection')).toContainText(`Item: ${itemName}`);
    await page.locator('#sell-mode').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    stored = page.locator(`#item-storage [data-storage-id="${id}"]`);
    await expect(stored).toContainText(itemName!);
    await stored.click();
    await page.keyboard.press('Escape');
    await expect(stored).toHaveAttribute('aria-pressed', 'false');
    await stored.click();
    await clickCell(page, 3, 12);
    await expect(page.locator('#item-storage [data-storage-id]')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    await openDialog(page, 'grid');
    await page.locator('#cell-x').fill('3');
    await page.locator('#inspect-cell').click();
    await closeDialogs(page);
    await expect(page.locator('#tower-inspection')).toContainText(`Item: ${itemName}`);
    await page.screenshot({ path: 'test-results/quick-item-checkpoint.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
