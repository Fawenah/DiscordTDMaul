import { expect, test, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { getMap } from '@woodland/simulation';
import { TOWER_DEFINITIONS, getTowerBuildCost, getTowerRefund } from '@woodland/contracts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

async function buildWall(page: Page, x: number, y: number) {
  await page.locator('[data-tower-type="wall"]').click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill(String(y));
  await page.locator('#cell-action').click();
  await expect(page.locator('#status')).toContainText('Tower placed.');
  await closeDialogs(page);
}

for (const mode of ['team', 'village-wars'] as const) {
  test(`separate Wall batches convert in place using dock buttons in ${mode}`, async ({ page }) => {
    test.setTimeout(60_000);
    if (mode === 'village-wars') await page.setViewportSize({ width: 390, height: 844 });
    const { server, httpServer } = createGameServer({ simulation: { startingGold: 1000 } });
    await server.listen(0, '127.0.0.1');
    const address = httpServer.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const cells = getMap(
      mode === 'team' ? 'starter-glade' : 'village-wars',
    ).buildZones[0].tiles.filter(([, y]) => y >= 3);
    try {
      await page.goto(`http://127.0.0.1:${address.port}`);
      await expect(page.locator('#map-select')).toBeEnabled();
      await page.locator('#game-mode').selectOption(mode);
      await page.getByLabel('Your name').fill('Maze builder');
      await page.locator('#create-room').click();
      await expect(page.locator('#your-role')).not.toContainText('Spectating');
      await expect(page.locator('[data-convert-walls]')).toHaveCount(4);
      await expect(page.locator('[data-convert-walls="watchtower"]')).toBeDisabled();
      await expect(page.locator('[data-convert-walls="wall"]')).toHaveCount(0);
      let spent = 0;
      const refund = getTowerRefund({ type: 'wall', upgradeGold: 0 });
      for (const [batch, type] of (['watchtower', 'stone-lobber'] as const).entries()) {
        for (const [x, y] of cells.slice(batch * 4, batch * 4 + 4)) await buildWall(page, x, y);
        spent += 4 * TOWER_DEFINITIONS.wall.cost;
        const cost = 4 * (getTowerBuildCost(type) - refund);
        const button = page.locator(`[data-convert-walls="${type}"]`);
        await expect(button).toHaveAccessibleName(
          `Convert 4 Walls to ${TOWER_DEFINITIONS[type].name} for ${cost} gold`,
        );
        await button.click();
        await expect(page.locator('#status')).toContainText('Converted 4 Walls');
        spent += cost;
        await expect(page.locator('#gold-value')).toHaveText(`${1000 - spent} gold`);
        await expect(button).toBeDisabled();
        await expect(page.locator('[data-tower-type="wall"]')).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        await openDialog(page, 'grid');
        await page.locator('#inspect-cell').click();
        await closeDialogs(page);
        await expect(page.locator('#tower-inspection')).toContainText(TOWER_DEFINITIONS[type].name);
      }
      await buildWall(page, ...cells[8]);
      spent += TOWER_DEFINITIONS.wall.cost;
      await expect(page.locator('#gold-value')).toHaveText(`${1000 - spent} gold`);
      await expect(page.locator('[data-tower-type="wall"] .tower-price')).toHaveText(
        `${TOWER_DEFINITIONS.wall.cost} gold`,
      );
      await page.locator('#clear-inspection').click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
        false,
      );
      // Scroll the local picker back to show its compact conversion controls.
      await page.locator('[data-convert-walls="watchtower"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/wall-conversion-${mode}.png`, fullPage: true });
      await page.reload();
      await expect(page.locator('#gold-value')).toHaveText(`${1000 - spent} gold`);
      await expect(page.locator('[data-convert-walls="watchtower"]')).toHaveAccessibleName(
        `Convert 1 Walls to Watchtower for ${getTowerBuildCost('watchtower') - refund} gold`,
      );
      expect(errors).toEqual([]);
    } finally {
      await server.gracefullyShutdown(false);
    }
  });
}
