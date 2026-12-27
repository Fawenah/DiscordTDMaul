import { test, expect } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { openDialog, closeDialogs } from './game-ui-helpers.ts';

test('missing and idle camps explain expiry and return to welcome without creating a room', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer({ roomIdleMs: 1200 });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`http://127.0.0.1:${address.port}/?room=missing-camp`);
    await page.getByLabel('Your name').fill('Recovery guest');
    await page.locator('#join-room').click();
    await expect(page.locator('#recovery-message')).toContainText('camp no longer exists');
    await expect(page.locator('#retry')).toBeHidden();
    await page.locator('#new-camp').click();
    await expect(page.locator('#room-input')).toHaveValue('');
    await expect(page).not.toHaveURL(/room=/);
    await expect(page.getByLabel('Your name')).toHaveValue('Recovery guest');
    await page.locator('#create-room').click();
    await expect(page.locator('#room-screen')).toBeVisible();
    await openDialog(page, 'camp');
    await page.locator('#spectate').click();
    await closeDialogs(page);
    await expect(page.locator('#recovery-message')).toContainText('camp expired', {
      timeout: 5000,
    });
    await expect(page.locator('#fresh-join')).toBeHidden();
    await expect(page.locator('#retry')).toBeHidden();
    await page.locator('#new-camp').click();
    await expect(page.locator('#welcome-screen')).toBeVisible();
    await expect(page.locator('#room-screen')).toBeHidden();
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).filter((key) => key.startsWith('woodland:resume:')),
      ),
    ).toEqual([]);
  } finally {
    await context.close();
    await server.gracefullyShutdown(false);
  }
});

test('temporary transport loss resumes the player and known server restart clears stale recovery', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.addInitScript(() => {
      const NativeWebSocket = window.WebSocket;
      window.WebSocket = class extends NativeWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          (window as unknown as { testSocket: WebSocket }).testSocket = this;
        }
      };
    });
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Returning builder');
    await page.locator('#create-room').click();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    const roomId = new URL(page.url()).searchParams.get('room')!;
    const token = await page.evaluate(
      (id) => sessionStorage.getItem(`woodland:resume:${id}`),
      roomId,
    );
    await page.evaluate(() => (window as unknown as { testSocket: WebSocket }).testSocket.close());
    await expect(page.locator('#recovery-message')).toContainText('Reconnect attempt');
    await expect(page.locator('#game-connection')).toHaveText('Connected to camp', {
      timeout: 10000,
    });
    await expect(page.locator('#recovery')).toBeHidden();
    await expect(page.locator('#your-role')).toContainText('Village glade');
    expect(
      await page.evaluate((id) => sessionStorage.getItem(`woodland:resume:${id}`), roomId),
    ).toBe(token);
    await page.evaluate(
      (id) => sessionStorage.setItem(`woodland:server:${id}`, 'previous-server-boot'),
      roomId,
    );
    await page.reload();
    await expect(page.locator('#recovery-message')).toContainText('server restarted');
    expect(
      await page.evaluate((id) => sessionStorage.getItem(`woodland:resume:${id}`), roomId),
    ).toBeNull();
    await expect(page.locator('#new-camp')).toBeVisible();
  } finally {
    await context.close();
    await server.gracefullyShutdown(false);
  }
});

test('graceful server shutdown closes menus and explains that the run ended', async ({
  browser,
}) => {
  const { server, httpServer, shutdown } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(`http://127.0.0.1:${address.port}`);
    await page.getByLabel('Your name').fill('Shutdown witness');
    await page.locator('#create-room').click();
    await expect(page.locator('#room-screen')).toBeVisible();
    await openDialog(page, 'camp');
    await shutdown();
    await expect(page.locator('#camp-dialog')).not.toBeVisible();
    await expect(page.locator('#recovery-message')).toContainText('server is restarting');
    await expect(page.locator('#recovery-message')).toContainText('run has ended');
    await expect(page.locator('#retry')).toBeVisible();
    await expect(page.locator('#fresh-join')).toBeHidden();
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).filter((key) => key.startsWith('woodland:resume:')),
      ),
    ).toEqual([]);
    await page.screenshot({ path: 'test-results/server-shutdown-recovery.png' });
  } finally {
    await context.close();
    await shutdown();
  }
});
