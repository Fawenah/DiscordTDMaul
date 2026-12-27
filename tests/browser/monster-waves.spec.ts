import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';
import { closeDialogs } from './game-ui-helpers.ts';

test('wave briefing describes incoming traits and different creatures render at all entrances', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.monsters.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Map for new camp').selectOption('fork-in-the-road');
    await page.locator('#capacity').selectOption('1');
    await page.getByLabel('Your name').fill('Creature keeper');
    await page.locator('#create-room').click();
    await page.locator('#open-encounter').click();
    await expect(page.locator('#encounter-heading')).toContainText('Visitors at the fork');
    await expect(page.locator('#encounter-roster')).toContainText('Gale runner');
    await expect(page.locator('#encounter-roster')).toContainText('Pebbleback');
    await expect(page.locator('#encounter-roster')).toContainText('Mossling');
    await expect(page.locator('#encounter-roster')).toContainText('Emberling');
    await expect(page.locator('#encounter-roster')).toContainText('Ember Ancient');
    await expect(page.locator('.creature-guide [data-species="armored"]')).toContainText('30%');
    await page.screenshot({ path: 'test-results/creature-briefing.png' });
    await closeDialogs(page);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    await expect(page.locator('#enemy-count')).toHaveText('6');
    await expect(page.locator('#board canvas')).toBeVisible();
    await page.screenshot({ path: 'test-results/monster-variants.png' });
    expect(errors).toEqual([]);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
