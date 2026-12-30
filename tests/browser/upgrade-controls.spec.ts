import { expect, test, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { getMap } from '@woodland/simulation';
import { getTowerBuildCost, getTowerUpgradeTotalCost } from '@woodland/contracts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

async function build(page: Page, x: number, y: number) {
  await page.locator('[data-tower-type="watchtower"]').click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill(String(y));
  await page.locator('#cell-action').click();
  await expect(page.locator('#status')).toContainText(/placed/i);
  await closeDialogs(page);
}

for (const mode of ['team', 'competitive', 'village-wars'] as const) {
  test(`bulk tower controls and paid minimum builds work in ${mode}`, async ({ page }) => {
    const { server, httpServer } = createGameServer({ simulation: { startingGold: 10000 } });
    await server.listen(0, '127.0.0.1');
    const address = httpServer.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    const map = getMap(
      mode === 'team' ? 'starter-glade' : mode === 'competitive' ? 'five-lanes' : 'village-wars',
    );
    const cells = map.buildZones[0].tiles.filter(([, y]) => y >= 3);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(`http://127.0.0.1:${address.port}`);
      await expect(page.locator('#map-select')).toBeEnabled();
      await page.locator('#game-mode').selectOption(mode);
      await page.getByLabel('Your name').fill('Bulk builder');
      await page.locator('#create-room').click();
      await expect(page.locator('#your-role')).not.toContainText('Spectating');
      await build(page, ...cells[0]);
      await build(page, ...cells[1]);
      const button = page.locator('[data-upgrade-type="watchtower"]');
      await expect(
        page
          .locator('.tower-choice')
          .filter({ has: page.locator('[data-tower-type="watchtower"]') })
          .locator('[data-upgrade-type="watchtower"]'),
      ).toBeVisible();
      await expect(page.locator('[data-upgrade-type="wall"]')).toHaveCount(0);
      await openDialog(page, 'upgrades');
      await expect(page.locator('#upgrades-dialog [data-upgrade-type]')).toHaveCount(0);
      await expect(page.locator('[data-upgrade-target]')).toHaveCount(0);
      await closeDialogs(page);
      const firstCost = 2 * getTowerUpgradeTotalCost('watchtower', 1, 2)!;
      await expect(button).toContainText(firstCost + 'g');
      await expect(button).toHaveAccessibleName(
        'Upgrade Watchtower minimum to level 2 for ' + firstCost + ' gold',
      );
      await page.locator('[data-tower-type="dew-bell"]').click();
      await button.click();
      await expect(page.locator('[data-tower-type="watchtower"] .tower-role')).toContainText(
        'Level 2',
      );
      await expect(page.locator('[data-tower-type="dew-bell"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const secondCost = 2 * getTowerUpgradeTotalCost('watchtower', 2, 3)!;
      await expect(button).toHaveAccessibleName(
        'Upgrade Watchtower minimum to level 3 for ' + secondCost + ' gold',
      );
      await button.click();
      const cost = firstCost + secondCost;
      await expect(page.locator('[data-tower-type="watchtower"] .tower-role')).toContainText(
        'Level 3',
      );
      await expect(page.locator('#gold-value')).toHaveText(
        `${10000 - 2 * getTowerBuildCost('watchtower') - cost} gold`,
      );
      if (mode === 'team')
        await page.screenshot({
          path: 'test-results/tower-minimum-dock-desktop.png',
          fullPage: true,
        });
      await expect(page.locator('[data-tower-type="watchtower"] .tower-price')).toHaveText(
        `${getTowerBuildCost('watchtower', 3)} gold`,
      );
      await expect(page.locator('[data-tower-type="watchtower"] .tower-role')).toContainText(
        'Level 3',
      );
      await build(page, ...cells[2]);
      const expected =
        10000 - 2 * getTowerBuildCost('watchtower') - cost - getTowerBuildCost('watchtower', 3);
      await expect(page.locator('#gold-value')).toHaveText(`${expected} gold`);
      await openDialog(page, 'grid');
      await page.locator('#inspect-cell').click();
      await closeDialogs(page);
      await expect(page.locator('#tower-inspection')).toContainText('Level 3');
      await page.reload();
      await expect(page.locator('#gold-value')).toHaveText(`${expected} gold`);
      await expect(page.locator('[data-tower-type="watchtower"] .tower-role')).toContainText(
        'Level 3',
      );
      await expect(button).toHaveAccessibleName(/minimum to level 4/);
      expect(errors).toEqual([]);
    } finally {
      await server.gracefullyShutdown(false);
    }
  });
}

test('Village monster upgrade controls reset boss cooldown and update send prices on desktop and narrow screens', async ({
  browser,
}) => {
  test.setTimeout(45_000);
  const { server, httpServer } = createGameServer({
    simulation: { startingGold: 10000, startingLives: 10000 },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext({ viewport: { width: 390, height: 844 } }),
  ]);
  const [owner, spectator] = await Promise.all(contexts.map((c) => c.newPage()));
  const errors: string[] = [];
  for (const page of [owner, spectator]) page.on('pageerror', (e) => errors.push(e.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await expect(owner.locator('#map-select')).toBeEnabled();
    await owner.locator('#game-mode').selectOption('village-wars');
    await owner.getByLabel('Your name').fill('Monster smith');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#invite-link')).toHaveValue(/room=/);
    await spectator.goto(await owner.locator('#invite-link').inputValue());
    await spectator.getByLabel('Your name').fill('Spectator');
    await spectator.locator('#join-room').click();
    await expect(spectator.locator('#village-sends')).toBeVisible();
    await expect(spectator.locator('#your-role')).toContainText('Spectating');
    await expect(spectator.locator('#upgrade-monsters')).toBeDisabled();
    await expect(spectator.locator('[data-upgrade-type="watchtower"]')).toBeDisabled();
    await owner.locator('#start-match').click();
    const boss = owner.locator('[data-send-monster="meadow-warden"]');
    await boss.click();
    await expect(boss).toBeDisabled();
    await expect(owner.locator('#village-boss-cooldown')).toContainText('Bosses ready in');
    await owner.locator('#upgrade-monsters').click();
    await expect(owner.locator('#village-monster-level')).toHaveText('Monster level 2');
    await expect(owner.locator('#upgrade-monsters')).toContainText('1500 gold');
    await expect(owner.locator('#village-income')).toContainText('20 gold / 15s');
    await expect(boss).toBeEnabled();
    await expect(boss).toContainText('150 gold');
    const leaf = owner.locator('[data-send-monster="leafling"]');
    await expect(leaf).toContainText('8 gold');
    await expect(leaf).toContainText('44 HP');
    await leaf.click();
    await expect(owner.locator('#gold-value')).toHaveText('8892 gold');
    await owner.setViewportSize({ width: 390, height: 844 });
    expect(await owner.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await owner.screenshot({ path: 'test-results/monster-upgrades-mobile.png', fullPage: true });
    await expect(owner.locator('[data-upgrade-type="watchtower"]')).toBeVisible();
    await owner.screenshot({ path: 'test-results/tower-minimum-dock-mobile.png', fullPage: true });
    await owner.reload();
    await expect(owner.locator('#village-monster-level')).toHaveText('Monster level 2');
    await expect(owner.locator('#upgrade-monsters')).toContainText('1500 gold');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    await server.gracefullyShutdown(false);
  }
});
