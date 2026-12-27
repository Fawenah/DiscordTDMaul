import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';

test('short evolution chain shows prerequisites, locks and active ground fire', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const preset = SCENARIOS.paths;
  const { server, httpServer } = createGameServer({ simulation: preset.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing scenario address');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const path = (id: string) => page.locator(`#evolution-paths [data-variant-id="${id}"]`);
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Element keeper');
    await page.locator('#capacity').selectOption('1');
    await page.locator('#create-room').click();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    await openDialog(page, 'paths');
    await closeDialogs(page);
    await expect(path('swift-watch')).toHaveAttribute('data-path-state', 'missing');
    await expect(path('swift-watch')).toContainText('Wind chime');
    for (const tower of preset.towers) {
      await page.locator(`[data-tower-type="${tower.towerType}"]`).click();
      await openDialog(page, 'grid');
      await page.locator('#cell-x').fill(String(tower.x));
      await page.locator('#cell-y').fill(String(tower.y));
      await page.locator('#cell-action').click();
      await closeDialogs(page);
      await expect(page.locator('#status')).toHaveText('Tower placed.');
    }
    await expect(path('swift-watch')).toHaveAttribute('data-path-state', 'available');
    await expect(path('scatter-stone')).toHaveAttribute('data-path-state', 'missing');
    await expect(path('scatter-stone')).toContainText('Fire Bell');
    // Historical prerequisites survive sale; target-type eligibility still needs a live tower.
    await page.locator('#sell-mode').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await expect(path('swift-watch')).toHaveAttribute('data-path-state', 'available');
    await expect(path('storm-song')).toHaveAttribute('data-path-state', 'missing');
    await page.locator('[data-tower-type="wind-chime"]').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await expect(path('storm-song')).toHaveAttribute('data-path-state', 'available');
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    await page
      .locator('#reward-choices [data-choice-kind="variant"]')
      .filter({ hasText: 'Fire Bell' })
      .click();
    await expect(path('wide-dew')).toHaveAttribute('data-path-state', 'selected');
    await expect(path('deep-dew')).toHaveAttribute('data-path-state', 'locked');
    await expect(path('scatter-stone')).toHaveAttribute('data-path-state', 'available');
    await expect(path('long-watch')).toHaveAttribute('data-path-state', 'available');
    await expect(path('heavy-stone')).toHaveAttribute('data-path-state', 'missing');
    await page.reload();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    await openDialog(page, 'paths');
    await closeDialogs(page);
    await expect(path('wide-dew')).toHaveAttribute('data-path-state', 'selected');
    const cinder = page
      .locator('#reward-choices [data-choice-kind="variant"]')
      .filter({ hasText: 'Cinder Lobber' });
    await expect(cinder).toBeVisible({ timeout: 15_000 });
    await cinder.click();
    await expect(path('scatter-stone')).toHaveAttribute('data-path-state', 'selected');
    await expect(path('heavy-stone')).toHaveAttribute('data-path-state', 'locked');
    await expect(page.locator('[data-tower-type="stone-lobber"]')).toContainText('Cinder Lobber');
    await expect(page.locator('#wave-number')).toHaveText('3 / 3', { timeout: 15_000 });
    await expect(page.locator('#effect-status')).toContainText(/Fire patches: [1-9]/, {
      timeout: 10_000,
    });
    await page.locator('#board').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-results/evolution-fire-chain.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
