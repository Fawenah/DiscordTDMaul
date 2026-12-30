import { expect, test, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';

async function create(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('#map-select')).toBeEnabled();
  await page.locator('#game-mode').selectOption('village-wars');
  await page.locator('#capacity').selectOption('2');
  await page.getByLabel('Your name').fill('Host');
  await page.locator('#create-room').click();
  await expect(page.locator('#invite-link')).toHaveValue(/room=/);
}
async function join(page: Page, owner: Page) {
  await page.goto(await owner.locator('#invite-link').inputValue());
  await page.getByLabel('Your name').fill('Second browser');
  await page.locator('#join-room').click();
  await expect(page.locator('#lane-scoreboard')).toBeVisible();
  await expect(page.locator('#your-role')).toContainText('Spectating');
}

for (const started of [false, true]) {
  test(
    started
      ? 'late join explains inactive lane 2 while takeover of lane 1 remains available'
      : 'two browsers can claim separate lanes before starting Village Wars',
    async ({ browser }) => {
      const { server, httpServer } = createGameServer();
      await server.listen(0, '127.0.0.1');
      const address = httpServer.address();
      if (!address || typeof address === 'string') throw Error('Missing fixture address');
      const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
      const [host, guest] = await Promise.all(contexts.map((c) => c.newPage()));
      const errors: string[] = [];
      for (const p of [host, guest]) p.on('pageerror', (e) => errors.push(e.message));
      try {
        await create(host, `http://127.0.0.1:${address.port}`);
        await expect(host.locator('#start-match')).toHaveText('Start solo');
        await expect(host.locator('#match-notice')).toContainText('1/2 lanes claimed');
        if (started) await host.locator('#start-match').click();
        await join(guest, host);
        await openDialog(guest, 'camp');
        const lane2 = guest.locator('[data-seat="1"]');
        if (started) {
          await expect(lane2.locator('.seat-status')).toContainText('Inactive this match');
          await expect(lane2.locator('.seat-status')).not.toContainText('Available');
          await expect(lane2.locator('button')).toBeDisabled();
          await expect(lane2.locator('button')).toHaveAttribute(
            'title',
            /empty when the match started/,
          );
          await expect(guest.locator('#camp-mode-help')).toContainText('starting roster is locked');
          await openDialog(host, 'camp');
          await host.locator('#spectate').click();
          await expect(guest.locator('[data-seat="0"] button')).toBeEnabled();
          await guest.locator('[data-seat="0"] button').click();
          await expect(guest.locator('#your-role')).toContainText('Lane 1');
          await expect(lane2.locator('button')).toBeDisabled();
          await guest.screenshot({
            path: 'test-results/inactive-lane-explanation.png',
            fullPage: true,
          });
          await closeDialogs(guest);
          await expect(guest.locator('#build-mode')).toBeEnabled();
        } else {
          await expect(lane2.locator('.seat-status')).toContainText('Available');
          await expect(lane2.locator('button')).toBeEnabled();
          await lane2.locator('button').click();
          await closeDialogs(guest);
          await expect(guest.locator('#your-role')).toContainText('Lane 2');
          await expect(host.locator('#start-match')).toHaveText('Start match');
          await host.locator('#start-match').click();
          await expect(host.locator('#village-target')).toContainText('Lane 2');
          await expect(guest.locator('#village-target')).toContainText('Lane 1');
          await expect(guest.locator('#build-mode')).toBeEnabled();
        }
        expect(errors).toEqual([]);
      } finally {
        await Promise.all(contexts.map((c) => c.close()));
        await server.gracefullyShutdown(false);
      }
    },
  );
}
