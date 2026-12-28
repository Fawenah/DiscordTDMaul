import { test, expect, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

async function build(page: Page, type: string, x: number) {
  await page.locator(`[data-tower-type="${type}"]`).click();
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill('12');
  await page.locator('#cell-action').click();
  await closeDialogs(page);
}

test('ordinary reward rerolls share a three-use run budget without extending the deadline', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.cards.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Card reroller');
    await page.locator('#create-room').click();
    await build(page, 'watchtower', 2);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const reroll = page.locator('#reroll-reward');
    const panel = page.locator('#reward-panel');
    await expect(reroll).toHaveText('Reroll · 3 left');
    await expect(reroll).toBeEnabled();
    const deadline = await panel.getAttribute('data-expires-after-wave');
    const oldOffer = await panel.getAttribute('data-offer-id');
    const secondsBefore = parseFloat(
      (await page.locator('#wave-timer').innerText()).replace(/[^\d.]/g, ''),
    );
    // Two synchronous clicks still spend once while the original offer is pending.
    await reroll.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect(reroll).toHaveText('Reroll · 2 left');
    await expect(panel).not.toHaveAttribute('data-offer-id', oldOffer!);
    await expect(panel).toHaveAttribute('data-expires-after-wave', deadline!);
    const secondsAfter = parseFloat(
      (await page.locator('#wave-timer').innerText()).replace(/[^\d.]/g, ''),
    );
    expect(secondsAfter).toBeLessThanOrEqual(secondsBefore);
    await page.locator('#hide-rewards').click();
    await page.locator('#open-rewards').click();
    await expect(reroll).toHaveText('Reroll · 2 left');
    await page.reload();
    await expect(reroll).toHaveText('Reroll · 2 left');
    for (const remaining of [1, 0]) {
      await reroll.click();
      await expect(reroll).toHaveText(`Reroll · ${remaining} left`);
      await expect(panel).toHaveAttribute('data-expires-after-wave', deadline!);
    }
    await expect(reroll).toBeDisabled();
    await expect(page.locator('#reward-choices [data-choice-kind="card"]')).toHaveCount(3);
    await page.locator('#reward-choices button').first().click();
    await expect(panel).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await server.gracefullyShutdown(false);
  }
});

test('boss rerolls retain an eligible tower evolution and preserve the remaining budget', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.boss.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Boss reroller');
    await page.locator('#create-room').click();
    await build(page, 'watchtower', 2);
    await build(page, 'dew-bell', 3);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const reroll = page.locator('#reroll-reward');
    await expect(page.locator('#reward-heading')).toHaveText('Boss spoils · choose one');
    await expect(
      page.locator('#reward-choices [data-choice-kind="variant"]').first(),
    ).toBeVisible();
    await reroll.click();
    await expect(reroll).toHaveText('Reroll · 2 left');
    await expect(
      page.locator('#reward-choices [data-choice-kind="variant"]').first(),
    ).toBeVisible();
    await expect(page.locator('#reward-choices button')).toHaveCount(3);
    await page.locator('#reward-choices [data-choice-kind="variant"]').first().click();
    await expect(page.locator('#reward-panel')).toBeHidden();
    await openDialog(page, 'upgrades');
    await expect(page.locator('#progression-summary')).toContainText('Rerolls: 2/3 remaining');
  } finally {
    await server.gracefullyShutdown(false);
  }
});
