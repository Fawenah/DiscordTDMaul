import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect } from '@playwright/test';

test('mixed tower selection, effects, prices and takeover work through the browser', async ({
  browser,
}) => {
  const ownerContext = await browser.newContext();
  const friendContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const friend = await friendContext.newPage();
  const errors: string[] = [];
  for (const page of [owner, friend]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto('/');
    await owner.getByLabel('Your name').fill('Lobber');
    await owner.locator('#capacity').selectOption('1');
    await owner.getByRole('button', { name: 'Create a camp' }).click();
    await expect(owner.locator('#your-role')).toContainText('Village glade');
    const invitation = await owner.locator('#invite-link').inputValue();
    await friend.goto(invitation);
    await friend.getByLabel('Your name').fill('Chime');
    await friend.getByRole('button', { name: 'Join camp', exact: true }).click();
    await expect(friend.locator('#your-role')).toContainText('Spectating');
    for (const button of await friend.locator('[data-tower-type]').all())
      await expect(button).toBeDisabled();

    await owner.getByRole('button', { name: /Stone lobber/ }).click();
    await expect(owner.locator('[data-tower-type="stone-lobber"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(owner.locator('#build-mode')).toContainText('35 gold');
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('45 gold');
    await owner.getByRole('button', { name: /Wind chime/ }).click();
    await expect(owner.locator('[data-tower-type="stone-lobber"]')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const board = owner.locator('#board');
    await board.scrollIntoViewIfNeeded();
    const bounds = await board.boundingBox();
    await owner.mouse.move(bounds!.x + bounds!.width * 0.4, bounds!.y + bounds!.height * 0.6);
    await owner.screenshot({ path: 'test-results/aura-grid-preview.png', fullPage: true });
    await openDialog(owner, 'grid');
    await owner.locator('#cell-x').fill('3');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('[data-seat="0"] .stats')).toContainText('15 gold');
    await openDialog(owner, 'grid');
    await owner.locator('#cell-x').fill('2');
    await owner.locator('#inspect-cell').click();
    await closeDialogs(owner);
    await expect(owner.locator('#tower-inspection')).toContainText('Stone lobber');
    await expect(owner.locator('#tower-inspection')).toContainText('attack speed +10%');
    await expect(owner.locator('#tower-inspection')).toContainText('from Wind chime');
    await expect(owner.locator('#tower-inspection')).toContainText('26 gold');

    await owner.reload();
    await expect(owner.locator('#your-role')).toContainText('Village glade');
    await openDialog(owner, 'grid');
    await owner.locator('#inspect-cell').click();
    await closeDialogs(owner);
    await expect(owner.locator('#tower-inspection')).toContainText('attack speed +10%');
    await openDialog(owner, 'camp');
    await owner.getByRole('button', { name: 'Release seat & spectate' }).click();
    await closeDialogs(owner);
    await openDialog(friend, 'camp');
    await friend.getByRole('button', { name: 'Take Village glade' }).click();
    await closeDialogs(friend);
    await expect(friend.locator('[data-seat="0"] .stats')).toContainText('15 gold');
    await openDialog(friend, 'grid');
    await friend.locator('#inspect-cell').click();
    await closeDialogs(friend);
    await expect(friend.locator('#tower-inspection')).toContainText('Stone lobber');
    await expect(friend.locator('#tower-inspection')).toContainText('attack speed +10%');

    await openDialog(friend, 'grid');
    await friend.locator('#cell-x').fill('3');
    await friend.locator('#inspect-cell').click();
    await closeDialogs(friend);
    await friend.locator('#sell-mode').click();
    await expect(friend.locator('#sell-mode')).toContainText('22 gold');
    await openDialog(friend, 'grid');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await expect(friend.locator('[data-seat="0"] .stats')).toContainText('37 gold');
    await openDialog(friend, 'grid');
    await friend.locator('#cell-x').fill('2');
    await friend.locator('#inspect-cell').click();
    await closeDialogs(friend);
    await expect(friend.locator('#tower-inspection')).toContainText('attack speed +0%');
    await friend.getByRole('button', { name: /Dew bell/ }).click();
    await openDialog(friend, 'grid');
    await friend.locator('#cell-x').fill('3');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await expect(friend.locator('[data-seat="0"] .stats')).toContainText('12 gold');
    await openDialog(friend, 'grid');
    await friend.locator('#inspect-cell').click();
    await closeDialogs(friend);
    await expect(friend.locator('#tower-inspection')).toContainText('Slows creatures by 25%');
    await friend.getByRole('button', { name: /Watchtower/ }).click();
    await openDialog(friend, 'grid');
    await friend.locator('#cell-x').fill('4');
    await friend.locator('#cell-action').click();
    await closeDialogs(friend);
    await expect(friend.locator('#status')).toContainText('Not enough gold');
    await expect(friend.locator('[data-seat="0"] .stats')).toContainText('12 gold');
    await friend.locator('#start-match').click();
    await friend.locator('#start-wave').click();
    await expect(friend.locator('#enemy-count')).not.toHaveText('0');
    await friend.screenshot({ path: 'test-results/mixed-tower-roster.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await ownerContext.close();
    await friendContext.close();
  }
});
