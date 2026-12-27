import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';

test('camp map picker loads the thin map for all guests and retains it on refresh', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing test address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [owner, guest] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    const picker = owner.getByLabel('Map for new camp');
    await expect(picker).toBeEnabled();
    await expect(picker).toHaveValue('starter-glade');
    await picker.selectOption('starter-glade-thin');
    await expect(owner.locator('#map-summary')).toContainText('10 × 20');
    await owner.getByLabel('Your name').fill('Thin host');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#map-name')).toHaveText('The Long Glade (Thin)');
    await expect(owner.locator('#cell-x')).toHaveAttribute('max', '9');
    await owner.locator('#cell-x').fill('8');
    await owner.locator('#cell-y').fill('13');
    await owner.locator('#cell-action').click();
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('60 gold');
    await guest.goto(await owner.locator('#invite-link').inputValue());
    await guest.getByLabel('Your name').fill('Thin guest');
    await guest.locator('#join-room').click();
    await expect(guest.locator('#map-name')).toHaveText('The Long Glade (Thin)');
    await guest.getByRole('button', { name: 'Take High meadow' }).click();
    await guest.locator('#cell-x').fill('8');
    await guest.locator('#cell-y').fill('3');
    await guest.locator('#cell-action').click();
    await expect(guest.locator('[data-seat="1"] .stats')).toContainText('60 gold');
    await owner.reload();
    await expect(owner.locator('#your-role')).toContainText('Village glade');
    await expect(owner.locator('#map-name')).toHaveText('The Long Glade (Thin)');
    await expect(owner.locator('#cell-x')).toHaveAttribute('max', '9');
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('1 towers');
    await expect(owner.locator('#board canvas')).toBeVisible();
    await owner.screenshot({ path: 'test-results/thin-map-camp.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
