import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';

async function unlockRapidFire(page: Page) {
  await page.locator('[data-tower-type="wind-chime"]').click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill('3');
  await page.locator('#cell-y').fill('12');
  await page.locator('#cell-action').click();
  await closeDialogs(page);
  await page.locator('#sell-mode').click();
  await openDialog(page, 'grid');
  await page.locator('#cell-action').click();
  await closeDialogs(page);
  await page.locator('[data-tower-type="watchtower"]').click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill('2');
  await closeDialogs(page);
}

test('full-wave reward deadlines, random defaults, exclusive paths and item storage work across takeover', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  // Real authoritative server with short waves; the ten-second break is unchanged.
  // Configuration is test-only and cannot be supplied by a browser connection.
  const { server, httpServer } = createGameServer({
    simulation: {
      seed: 42,
      towerDamage: 100,
      towerRange: 100,
      waves: Array.from({ length: 6 }, (_, index) => ({
        count: index === 5 ? 5 : 2,
        health: 1,
        speed: 1,
        spawnInterval: index === 5 ? 5 : 1.5,
        reward: 20,
        ...(index === 4 ? { boss: { health: 2, speed: 1, bounty: 20 } } : {}),
      })),
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  const [a, b, spectator] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [a, b, spectator]) page.on('pageerror', (e) => errors.push(e.message));
  try {
    await a.goto(`http://127.0.0.1:${address.port}`);
    await a.getByLabel('Your name').fill('Branch keeper');
    await a.getByRole('button', { name: 'Create a camp' }).click();
    await expect(a.locator('#your-role')).toContainText('Village glade');
    const invitation = await a.locator('#invite-link').inputValue();
    await b.goto(invitation);
    await b.getByLabel('Your name').fill('Item keeper');
    await b.getByRole('button', { name: 'Join camp', exact: true }).click();
    await openDialog(b, 'camp');
    await b.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(b);
    await openDialog(a, 'grid');
    await a.locator('#cell-action').click();
    await closeDialogs(a);
    await unlockRapidFire(a);
    // Let upstream monsters reach this tower by keeping the default global range.
    await openDialog(b, 'grid');
    await b.locator('#cell-y').fill('3');
    await b.locator('#cell-action').click();
    await b.locator('#cell-x').fill('3');
    await b.locator('#cell-action').click();
    await closeDialogs(b);
    await spectator.goto(invitation);
    await spectator.getByLabel('Your name').fill('Watcher');
    await spectator.getByRole('button', { name: 'Join camp', exact: true }).click();
    await a.locator('#start-match').click();
    await a.locator('#start-wave').click();
    await expect(a.locator('#reward-choices button')).toHaveCount(3);
    const originalNames = await a.locator('#reward-choices button strong').allTextContents();
    const originalOffer = await a.locator('#reward-panel').getAttribute('data-offer-id');
    await openDialog(a, 'camp');
    await a.getByRole('button', { name: 'Release seat & spectate' }).click();
    await closeDialogs(a);
    await openDialog(b, 'camp');
    await b.getByRole('button', { name: 'Release seat & spectate' }).click();
    await closeDialogs(b);
    await expect(spectator.locator('#reward-countdown')).toContainText('Paused');
    await expect(spectator.locator('#reward-choices button')).toHaveCount(3);
    for (const button of await spectator.locator('#reward-choices button').all())
      await expect(button).toBeDisabled();
    const paused = await spectator.locator('#reward-countdown').textContent();
    await spectator.waitForTimeout(1000);
    await expect(spectator.locator('#reward-countdown')).toHaveText(paused!);
    await openDialog(spectator, 'camp');
    await spectator.getByRole('button', { name: 'Take Village glade' }).click();
    await closeDialogs(spectator);
    await expect(spectator.locator('#reward-choices button strong')).toHaveText(originalNames);
    await spectator.reload();
    await expect(spectator.locator('#your-role')).toContainText('Village glade');
    await expect(spectator.locator('#reward-choices button strong')).toHaveText(originalNames);
    await openDialog(b, 'camp');
    await b.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(b);
    // Both offers survive the break. A chooses during the following wave; B
    // waits until that wave ends and receives a random fallback.
    await expect(b.locator('#wave-number')).toHaveText('2 / 6', { timeout: 15_000 });
    await expect(spectator.locator('#reward-panel')).toHaveAttribute(
      'data-offer-id',
      originalOffer!,
    );
    await spectator.locator('#reward-choices button').first().click();
    await expect(spectator.locator('#reward-choices button')).toHaveCount(0);
    await expect(b.locator('#phase')).toHaveText('Between waves', { timeout: 10_000 });
    await expect(b.locator('#progression-summary')).toContainText('Auto:');
    for (let wave = 2; wave <= 5; wave++) {
      await expect(spectator.locator('#reward-heading')).toHaveText(
        wave === 5 ? /Boss spoils/ : 'Choose a run upgrade',
        { timeout: 10_000 },
      );
      await expect(spectator.locator('#wave-number')).toHaveText(`${wave} / 6`);
      await expect(spectator.locator('#reward-choices button')).toHaveCount(3);
      if (wave === 5) {
        const variant = spectator.locator('#reward-choices [data-choice-kind="variant"]').first();
        const variantName = await variant.locator('strong').textContent();
        const item = b.locator('#reward-choices [data-choice-kind="item"]').first();
        const itemName = await item.locator('strong').textContent();
        await item.click();
        await variant.click();
        const rewardState = await spectator.evaluate(() => ({
          role: document.querySelector('#your-role')!.textContent,
          status: document.querySelector('#status')!.textContent,
          offer: (document.querySelector('#reward-panel') as HTMLElement).dataset.offerId,
          phase: document.querySelector('#phase')!.textContent,
        }));
        await expect(
          spectator.locator('#progression-summary'),
          JSON.stringify(rewardState),
        ).toContainText(variantName!);
        let stored = b.locator('#item-storage [data-storage-id][data-seat-id="1"]').first();
        await expect(stored).toContainText(itemName!);
        const itemInstance = await stored.getAttribute('data-storage-id');
        const equipmentState = await b.evaluate(() => ({
          role: document.querySelector('#your-role')!.textContent,
          phase: document.querySelector('#phase')!.textContent,
          storage: document.querySelector('#item-storage')!.innerHTML,
        }));
        await expect(stored, JSON.stringify(equipmentState)).toBeEnabled({ timeout: 5000 });
        await stored.click();
        await openDialog(b, 'grid');
        await b.locator('#cell-action').click();
        await closeDialogs(b);
        await expect(b.locator('#item-storage [data-storage-id]')).toHaveCount(0);
        await openDialog(b, 'grid');
        await b.locator('#cell-x').fill('2');
        await b.locator('#cell-y').fill('3');
        await b.locator('#inspect-cell').click();
        await closeDialogs(b);
        await expect(b.locator('#tower-inspection')).toContainText(`Item: ${itemName}`);
        await b.locator('#sell-mode').click();
        await openDialog(b, 'grid');
        await b.locator('#cell-action').click();
        await closeDialogs(b);
        stored = b.locator(`#item-storage [data-storage-id="${itemInstance}"]`);
        await expect(stored).toContainText(itemName!);
        await openDialog(b, 'grid');
        await b.locator('#cell-x').fill('3');
        await b.locator('#inspect-cell').click();
        await closeDialogs(b);
        await expect(b.locator('#tower-inspection')).toContainText('No item equipped');
        await stored.click();
        await openDialog(b, 'grid');
        await b.locator('#cell-action').click();
        await closeDialogs(b);
        await expect(b.locator('#item-storage [data-storage-id]')).toHaveCount(0);
        await openDialog(b, 'grid');
        await b.locator('#inspect-cell').click();
        await closeDialogs(b);
        await expect(b.locator('#tower-inspection')).toContainText(`Item: ${itemName}`);
        await b.reload();
        await expect(b.locator('#your-role')).toContainText('High meadow');
        await openDialog(b, 'grid');
        await b.locator('#cell-x').fill('3');
        await b.locator('#cell-y').fill('3');
        await b.locator('#inspect-cell').click();
        await closeDialogs(b);
        await expect(b.locator('#tower-inspection')).toContainText(`Item: ${itemName}`);
        await expect(spectator.locator('#reward-choices button')).toHaveCount(0);
        await b.screenshot({ path: 'test-results/boss-item-and-evolution.png', fullPage: true });
      } else {
        await spectator.locator('#reward-choices button').first().click();
        await b.locator('#reward-choices button').first().click();
      }
      if (wave < 5)
        await expect(spectator.locator('#wave-number')).toHaveText(`${wave + 1} / 6`, {
          timeout: 15_000,
        });
    }
    await expect(spectator.locator('#phase')).toHaveText('Victory', { timeout: 40_000 });
    await expect(b.locator('#tower-inspection')).toContainText('Item:');
    await spectator.locator('#rematch').click();
    await expect(spectator.locator('#progression-summary')).toContainText('No cards yet');
    await expect(spectator.locator('#progression-summary')).toContainText('No evolution chosen');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});

test('stored items and evolution choices work independently across two seats', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({
    simulation: {
      seed: 42,
      towerDamage: 100,
      towerRange: 100,
      waves: [
        {
          count: 1,
          health: 1,
          speed: 1,
          spawnInterval: 0.05,
          reward: 20,
          boss: { health: 1, speed: 1, bounty: 20 },
        },
        { count: 2, health: 100000, speed: 0.1, spawnInterval: 20, reward: 20 },
      ],
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing address');
  const context = await browser.newContext();
  const friendContext = await browser.newContext();
  const page = await context.newPage();
  const friend = await friendContext.newPage();
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Inventory keeper');
    await page.locator('#create-room').click();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await unlockRapidFire(page);
    await friend.goto(await page.locator('#invite-link').inputValue());
    await friend.getByLabel('Your name').fill('Friend');
    await friend.locator('#join-room').click();
    await openDialog(friend, 'camp');
    await friend.getByRole('button', { name: 'Take High meadow' }).click();
    await openDialog(friend, 'grid');
    await friend.locator('#cell-y').fill('3');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const item = friend.locator('#reward-choices [data-choice-kind="item"]').first();
    await expect(item).toBeVisible();
    const variant = page.locator('#reward-choices [data-choice-kind="variant"]').first();
    const name = await variant.locator('strong').textContent();
    await item.click();
    await variant.click();
    await expect(page.locator('#status')).toContainText('selected');
    await expect(page.locator('#progression-summary')).toContainText(name!);
    const row = friend.locator('#item-storage [data-storage-id][data-seat-id="1"]').first();
    await expect(row).toBeVisible();
    const state = await friend.evaluate(() => ({
      role: document.querySelector('#your-role')!.textContent,
      phase: document.querySelector('#phase')!.textContent,
      row: document.querySelector('#item-storage [data-storage-id]')!.outerHTML,
    }));
    await expect(row, JSON.stringify(state)).toBeEnabled({
      timeout: 3000,
    });
    await row.click();
    await openDialog(friend, 'grid');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await expect(friend.locator('#item-storage [data-storage-id]')).toHaveCount(0);
  } finally {
    await context.close();
    await friendContext.close();
    await server.gracefullyShutdown(false);
  }
});
