import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';

test('wall building, refunds and monster overhead status icons work in a shared camp', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({
    simulation: { waves: [{ count: 3, health: 1000, speed: 0.3, spawnInterval: 0.5, reward: 20 }] },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [owner, friend] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, friend]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await owner.getByLabel('Your name').fill('Wall keeper');
    await owner.locator('#create-room').click();
    const wall = owner.locator('[data-tower-type="wall"]');
    await expect(wall).toContainText('5 gold');
    await expect(wall).toContainText('No attacks or upgrades');
    await wall.click();
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('75 gold');
    await openDialog(owner, 'grid');
    await owner.locator('#inspect-cell').click();
    await closeDialogs(owner);
    await expect(owner.locator('#tower-inspection')).toContainText(
      'no attacks, upgrades or item slots',
    );
    await owner.locator('#sell-mode').click();
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('78 gold');
    await wall.click();
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('73 gold');
    await openDialog(owner, 'paths');
    await closeDialogs(owner);
    await expect(owner.locator('#evolution-tree h3')).toHaveCount(4);
    await friend.goto(await owner.locator('#invite-link').inputValue());
    await friend.getByLabel('Your name').fill('Slow keeper');
    await friend.locator('#join-room').click();
    await expect(friend.locator('[data-tower-type="wall"]')).toBeDisabled();
    await openDialog(friend, 'camp');
    await friend.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(friend);
    await friend.locator('[data-tower-type="dew-bell"]').click();
    await openDialog(friend, 'grid');
    await friend.locator('#cell-x').fill('5');
    await friend.locator('#cell-y').fill('2');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await expect(friend.locator('[data-seat="1"] .stats')).toContainText('55 gold');
    await owner.locator('#start-match').click();
    await owner.locator('#start-wave').click();
    await expect(owner.locator('#effect-status')).toContainText(/Slowed: [1-9]/);
    await expect(owner.locator('#effect-status')).toContainText('blue hourglass');
    await owner.locator('#board').scrollIntoViewIfNeeded();
    await owner.screenshot({ path: 'test-results/wall-and-status-icons.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
