import { test, expect, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { SCENARIOS } from '../fixtures/scenarios.ts';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';

async function expectViewportGame(page: Page) {
  await expect(page.locator('body')).toHaveClass(/in-game/);
  await expect(page.locator('#board canvas')).toBeVisible();
  const geometry = await page.evaluate(() => {
    const board = document.querySelector('#board')!.getBoundingClientRect();
    const dock = document.querySelector('[data-tower-type="wall"]')!.getBoundingClientRect();
    return {
      overflowX: document.documentElement.scrollWidth - innerWidth,
      overflowY: document.documentElement.scrollHeight - innerHeight,
      boardWidth: board.width,
      boardHeight: board.height,
      boardTop: board.top,
      boardBottom: board.bottom,
      dockBottom: dock.bottom,
      viewportHeight: innerHeight,
    };
  });
  expect(geometry.overflowX).toBeLessThanOrEqual(1);
  expect(geometry.overflowY).toBeLessThanOrEqual(1);
  expect(geometry.boardWidth).toBeGreaterThan(300);
  expect(geometry.boardHeight).toBeGreaterThan(200);
  expect(geometry.boardTop).toBeGreaterThanOrEqual(0);
  expect(geometry.boardBottom).toBeLessThanOrEqual(geometry.viewportHeight);
  expect(geometry.dockBottom).toBeLessThanOrEqual(geometry.viewportHeight);
}

test('viewport HUD keeps the board and dock usable, with accessible menus and seat controls', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [owner, guest] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await owner.getByLabel('Your name').fill('HUD keeper');
    await owner.locator('#create-room').click();
    await expectViewportGame(owner);
    await expect(owner.locator('#cell-form')).toBeHidden();
    await expect(owner.locator('#seats')).toBeHidden();
    await expect(owner.locator('#item-storage')).toBeVisible();

    for (const menu of ['camp', 'paths', 'upgrades', 'guide', 'sound', 'grid'] as const) {
      await owner.locator(`#open-${menu}`).click();
      await expect(owner.locator(`#${menu}-dialog`)).toBeVisible();
      if (menu === 'paths') {
        await expect(owner.locator('#evolution-paths')).toHaveAttribute('open', '');
        await expect(owner.locator('#evolution-tree h3')).toHaveCount(4);
      }
      await owner.keyboard.press('Escape');
      await expect(owner.locator(`#${menu}-dialog`)).toBeHidden();
      await expect(owner.locator(`#open-${menu}`)).toBeFocused();
    }

    await owner.locator('[data-tower-type="wall"]').click();
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await expect(owner.locator('#status')).toHaveText('Tower placed.');
    await owner.locator('#inspect-cell').click();
    await expect(owner.locator('#grid-inspection')).toContainText('Wall');
    await closeDialogs(owner);
    await expect(owner.locator('#tower-inspection')).toBeVisible();
    await expect(owner.locator('#tower-inspection')).toContainText('Wall');
    await owner.locator('#clear-inspection').click();
    await expect(owner.locator('#tower-inspection')).toBeHidden();
    await owner.locator('#inspect-mode').click();
    await openDialog(owner, 'grid');
    await owner.locator('#cell-action').click();
    await closeDialogs(owner);
    await expect(owner.locator('#tower-inspection')).toBeVisible();
    await expect(owner.locator('#gold-value')).toHaveText('75 gold');
    await owner.locator('#clear-inspection').click();
    await owner.locator('[data-tower-type="wall"]').click();

    await openDialog(owner, 'camp');
    const invite = await owner.locator('#invite-link').inputValue();
    await guest.goto(invite);
    await guest.getByLabel('Your name').fill('HUD spectator');
    await guest.locator('#join-room').click();
    await expect(guest.locator('[data-tower-type="wall"]')).toBeDisabled();
    await openDialog(guest, 'camp');
    await guest.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(guest);
    await expect(guest.locator('[data-tower-type="wall"]')).toBeEnabled();
    await openDialog(guest, 'camp');
    await guest.locator('#spectate').click();
    await closeDialogs(guest);
    await expect(guest.locator('[data-tower-type="wall"]')).toBeDisabled();
    await closeDialogs(owner);
    await owner.screenshot({ path: 'test-results/game-hud-desktop.png' });

    await owner.setViewportSize({ width: 390, height: 844 });
    await expectViewportGame(owner);
    await openDialog(owner, 'paths');
    await expect(owner.locator('#evolution-tree [data-variant-id]')).toHaveCount(8);
    await closeDialogs(owner);
    await openDialog(owner, 'grid');
    await owner.locator('#cell-x').fill('3');
    await owner.locator('#cell-action').click();
    await expect(owner.locator('#status')).toHaveText('Tower placed.');
    await closeDialogs(owner);
    await expectViewportGame(owner);
    await owner.screenshot({ path: 'test-results/game-hud-narrow.png' });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});

test('reward tray can hide and reopen during play without losing its pending choice', async ({
  page,
}) => {
  const { server, httpServer } = createGameServer({ simulation: SCENARIOS.cards.simulation });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Reward keeper');
    await page.locator('#create-room').click();
    await openDialog(page, 'grid');
    await page.locator('#cell-action').click();
    await closeDialogs(page);
    await page.locator('#start-match').click();
    await page.locator('#start-wave').click();
    await expect(page.locator('#reward-panel')).toBeVisible();
    const offer = await page.locator('#reward-panel').getAttribute('data-offer-id');
    await expect(page.locator('#reward-choices button')).toHaveCount(3);
    await page.locator('#hide-rewards').click();
    await expect(page.locator('#reward-panel')).toBeHidden();
    await expect(page.locator('#board canvas')).toBeVisible();
    await page.locator('#open-rewards').click();
    await expect(page.locator('#reward-panel')).toBeVisible();
    await expect(page.locator('#reward-panel')).toHaveAttribute('data-offer-id', offer!);
    await page.screenshot({ path: 'test-results/game-hud-reward.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectViewportGame(page);
    await page.locator('#reward-choices button').first().click();
    await expect(page.locator('#reward-panel')).toBeHidden();
    await expect(page.locator('#open-rewards')).toBeHidden();
    await expectViewportGame(page);
  } finally {
    await server.gracefullyShutdown(false);
  }
});
