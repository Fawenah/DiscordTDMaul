import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';

test('Fork camp supports six seats, colored zones, takeover and multiple entrances', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({
    simulation: {
      waves: [{ count: 6, health: 1000, speed: 0.1, spawnInterval: 0.05, reward: 20 }],
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [owner, guest] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await owner.getByLabel('Map for new camp').selectOption('fork-in-the-road');
    await expect(owner.locator('#capacity option')).toHaveCount(6);
    await owner.locator('#capacity').selectOption('6');
    await owner.getByLabel('Your name').fill('Fork host');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#map-name')).toHaveText('Fork In The Road');
    await expect(owner.locator('#seats [data-seat]')).toHaveCount(6);
    await expect(owner.locator('#room-capacity option')).toHaveCount(6);
    await expect(owner.locator('#map-legend [data-zone-seat]')).toHaveCount(6);
    const colors = await owner
      .locator('#map-legend [data-zone-seat] .swatch')
      .evaluateAll((nodes) =>
        nodes.map((node) => getComputedStyle(node).getPropertyValue('--seat-color')),
      );
    expect(new Set(colors).size).toBe(6);
    await guest.goto(await owner.locator('#invite-link').inputValue());
    await guest.getByLabel('Your name').fill('Upstream builder');
    await guest.locator('#join-room').click();
    await expect(guest.locator('[data-tower-type="watchtower"]')).toBeDisabled();
    await openDialog(guest, 'camp');
    await guest.locator('[data-seat="5"] button').click();
    await openDialog(guest, 'grid');
    await guest.locator('#cell-x').fill('21');
    await guest.locator('#cell-y').fill('4');
    await guest.locator('#cell-action').click();
    await closeDialogs(guest);
    await expect(guest.locator('[data-seat="5"] .stats')).toContainText('60 gold');
    await openDialog(guest, 'camp');
    await guest.locator('#spectate').click();
    await closeDialogs(guest);
    await openDialog(owner, 'camp');
    await owner.locator('#spectate').click();
    await owner.locator('[data-seat="5"] button').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="5"] .stats')).toContainText('1 towers');
    await expect(owner.locator('[data-seat="5"] .stats')).toContainText('60 gold');
    await openDialog(guest, 'camp');
    await guest.locator('[data-seat="0"] button').click();
    await closeDialogs(guest);
    await owner.reload();
    await expect(owner.locator('#your-role')).toContainText('Player 6');
    await expect(owner.locator('#map-name')).toHaveText('Fork In The Road');
    // Refresh transfers host control to the other connected seated player.
    await guest.locator('#start-match').click();
    await owner.locator('#start-wave').click();
    // Two connected players still face the selected six-player population.
    await expect(owner.locator('#enemy-count')).toHaveText('36');
    expect(errors).toEqual([]);
    // Software-rendered WebGL capture can stall independently of the gameplay
    // assertions above. Request this diagnostic artifact explicitly when needed.
    if (process.env.CAPTURE_GAME_SCREENSHOTS === '1')
      await owner.screenshot({ path: 'test-results/fork-six-seat-camp.png', fullPage: true });
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});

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
    await expect(owner.locator('#map-summary')).toContainText('10 × 19');
    await owner.getByLabel('Your name').fill('Thin host');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#map-name')).toHaveText('The Long Glade (Thin)');
    await expect(owner.locator('#cell-x')).toHaveAttribute('max', '9');
    await openDialog(owner, 'grid');
    await owner.locator('#cell-x').fill('8');
    await owner.locator('#cell-y').fill('13');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('60 gold');
    await guest.goto(await owner.locator('#invite-link').inputValue());
    await guest.getByLabel('Your name').fill('Thin guest');
    await guest.locator('#join-room').click();
    await expect(guest.locator('#map-name')).toHaveText('The Long Glade (Thin)');
    await openDialog(guest, 'camp');
    await guest.getByRole('button', { name: 'Take High meadow' }).click();
    await openDialog(guest, 'grid');
    await guest.locator('#cell-x').fill('8');
    await guest.locator('#cell-y').fill('3');
    await guest.locator('#cell-action').click();
    await closeDialogs(guest);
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
