import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';

test('card footer shows effective tower changes and refreshes when a tower is sold', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.cards.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing fixture address');
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Preview tester');
    await page.locator('#create-room').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    const choices = page.locator('#reward-choices [data-choice-kind="card"]');
    await expect(choices).toHaveCount(3);
    const preview = page.locator('.reward-tower-preview').first();
    await expect(preview).toContainText('Watchtower');
    await expect(preview).toContainText('→');
    await expect(preview).toContainText('Level 1 values before items & nearby auras');
    const genericCard = choices.filter({ has: page.locator('.reward-tower-preview') }).first();
    expect(
      await genericCard.evaluate((node) =>
        node.lastElementChild?.classList.contains('reward-tower-preview'),
      ),
    ).toBe(true);
    await page.screenshot({ path: 'test-results/card-value-previews.png' });
    // Hide the tray to sell via the ordinary grid tool without selecting a reward.
    const offerId = await page.locator('#reward-panel').getAttribute('data-offer-id');
    await page.locator('#hide-rewards').click();
    await page.locator('#sell-mode').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await expect(page.locator('[data-preview-tower-type="watchtower"]')).toHaveCount(0);
    await expect(page.locator('#reward-panel')).toHaveAttribute('data-offer-id', offerId!);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
