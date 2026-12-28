import { test, expect, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

async function grid(page: Page, x: number, y: number, action: 'inspect' | 'place') {
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill(String(y));
  await page.locator(action === 'inspect' ? '#inspect-cell' : '#cell-action').click();
  await closeDialogs(page);
}

test('individual paid upgrades persist across refresh and seat takeover without upgrading neighbours', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({ simulation: { startingGold: 200 } });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [owner, guest] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await owner.getByLabel('Your name').fill('Tower keeper');
    await owner.locator('#create-room').click();
    await grid(owner, 2, 12, 'place');
    await grid(owner, 3, 12, 'place');
    await expect(owner.locator('#gold-value')).toHaveText('160 gold');
    await grid(owner, 2, 12, 'inspect');
    const upgrade = owner.locator('#upgrade-selected');
    await expect(upgrade).toHaveText('Upgrade to level 2 · 20 gold');
    await expect(owner.locator('#tower-upgrade-preview')).toContainText('Dmg: 7 → 8.4');
    await upgrade.click();
    await expect(owner.locator('#tower-inspection')).toContainText('Level 2');
    await expect(owner.locator('#gold-value')).toHaveText('140 gold');
    await expect(upgrade).toHaveText('Upgrade to level 3 · 32 gold');
    await upgrade.click();
    await expect(owner.locator('#tower-inspection')).toContainText('Level 3');
    await expect(owner.locator('#gold-value')).toHaveText('108 gold');
    await expect(owner.locator('#sell-selected')).toHaveText('Sell tower · 54 gold');
    await grid(owner, 3, 12, 'inspect');
    await expect(owner.locator('#tower-inspection')).toContainText('Level 1');
    await expect(owner.locator('#tower-inspection')).toContainText('7 damage');
    await expect(owner.locator('[data-tower-type="watchtower"]')).toContainText('Damage 7');

    await guest.goto(await owner.locator('#invite-link').inputValue());
    await guest.getByLabel('Your name').fill('Replacement');
    await guest.locator('#join-room').click();
    await grid(guest, 2, 12, 'inspect');
    await expect(guest.locator('#tower-inspection')).toContainText('Level 3');
    await expect(guest.locator('#tower-upgrade')).toBeHidden();
    await openDialog(guest, 'camp');
    await guest.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(guest);
    await expect(guest.locator('#your-role')).toContainText('High meadow');
    await expect(guest.locator('#tower-upgrade')).toBeHidden();
    await openDialog(guest, 'camp');
    await guest.locator('#spectate').click();
    await closeDialogs(guest);

    await owner.reload();
    await expect(owner.locator('#your-role')).toContainText('Village glade');
    await grid(owner, 2, 12, 'inspect');
    await expect(owner.locator('#tower-inspection')).toContainText('Level 3');
    await expect(owner.locator('#sell-selected')).toHaveText('Sell tower · 54 gold');
    await openDialog(owner, 'camp');
    await owner.locator('#spectate').click();
    await closeDialogs(owner);
    await expect(owner.locator('#tower-upgrade')).toBeHidden();
    await openDialog(guest, 'camp');
    await guest.getByRole('button', { name: 'Take Village glade' }).click();
    await closeDialogs(guest);
    await expect(guest.locator('#gold-value')).toHaveText('108 gold');
    await expect(guest.locator('#tower-inspection')).toContainText('Level 3');
    await expect(guest.locator('#upgrade-selected')).toHaveText('Upgrade to level 4 · 52 gold');
    await guest.locator('#sell-selected').click();
    await expect(guest.locator('#gold-value')).toHaveText('162 gold');
    await guest.locator('[data-tower-type="wall"]').click();
    await grid(guest, 2, 12, 'place');
    await grid(guest, 2, 12, 'inspect');
    await expect(guest.locator('#tower-inspection')).toContainText('Wall');
    await expect(guest.locator('#tower-upgrade')).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});

test('paid upgrade preview explains insufficient gold and support changes', async ({ page }) => {
  const { server, httpServer } = createGameServer({ simulation: { startingGold: 50 } });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Dew keeper');
    await page.locator('#create-room').click();
    await page.locator('[data-tower-type="dew-bell"]').click();
    await grid(page, 2, 12, 'place');
    await grid(page, 2, 12, 'inspect');
    await expect(page.locator('#tower-upgrade-preview')).toContainText('Slow: 25% → 26%');
    await expect(page.locator('#tower-upgrade-preview')).toContainText('Range: 2.5 → 2.65');
    await page.locator('#upgrade-selected').click();
    await expect(page.locator('#gold-value')).toHaveText('0 gold');
    await expect(page.locator('#tower-inspection')).toContainText('Level 2');
    await expect(page.locator('#upgrade-selected')).toBeDisabled();
    await expect(page.locator('#tower-upgrade-reason')).toHaveText('Need 40 more gold.');
  } finally {
    await server.gracefullyShutdown(false);
  }
});
