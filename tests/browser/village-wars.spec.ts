import { STARTING_GOLD, VILLAGE_SENDS } from '@woodland/contracts';
import { expect, test, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { closeDialogs, openDialog } from './game-ui-helpers.ts';

test('Village Wars creation, authoritative sends, spectator permissions and compact tray', async ({
  browser,
}) => {
  const { server, httpServer } = createGameServer();
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([
    browser.newContext({ viewport: { width: 1440, height: 960 } }),
    browser.newContext({ viewport: { width: 390, height: 844 } }),
  ]);
  const [owner, guest] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [owner, guest]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await owner.goto(`http://127.0.0.1:${address.port}`);
    await expect(owner.locator('#map-select')).toBeEnabled();
    await owner.locator('#game-mode').selectOption('village-wars');
    await expect(owner.locator('#map-select')).toHaveValue('village-wars');
    await expect(owner.locator('#map-select option')).toHaveCount(1);
    await expect(owner.locator('#mode-summary')).toContainText('15 seconds');
    await owner.locator('#capacity').selectOption('2');
    await owner.getByLabel('Your name').fill('Sender');
    await owner.locator('#create-room').click();
    await expect(owner.locator('#village-sends')).toBeVisible();
    await expect(owner.locator('[data-send-monster]')).toHaveCount(8);
    await expect(owner.locator('[data-send-monster="leafling"]')).toBeDisabled();
    await guest.goto(await owner.locator('#invite-link').inputValue());
    await guest.getByLabel('Your name').fill('Receiver');
    await guest.locator('#join-room').click();
    await expect(guest.locator('#your-role')).toContainText('Spectating');
    for (const button of await guest.locator('[data-send-monster]').all())
      await expect(button).toBeDisabled();
    await openDialog(guest, 'camp');
    const targetLabel = await guest.locator('[data-seat="1"] .seat-title').textContent();
    await guest.locator('[data-seat="1"] button').click();
    await closeDialogs(guest);
    await owner.locator('#start-match').click();
    await expect(owner.locator('#phase')).toHaveText('Village Wars · live');
    await expect(owner.locator('#start-wave')).toBeHidden();
    await expect(owner.locator('#open-encounter')).toBeHidden();
    await expect(owner.locator('#wave-label')).toHaveText('Income in');
    await expect(owner.locator('#village-income')).toContainText('10 gold / 15s');
    await expect(owner.locator('#village-income')).toContainText(/1[34]\.\ds/);
    await expect(owner.locator('#village-target')).toContainText(targetLabel!.split(' · ')[1]!);
    await expect(owner.locator('#village-progress')).toContainText('Cards: 0/8 earned this level');
    await owner.locator('[data-send-monster="leafling"]').click();
    await expect(owner.locator('#gold-value')).toHaveText(
      `${STARTING_GOLD - VILLAGE_SENDS.leafling.cost} gold`,
    );
    await expect(owner.locator('#village-income')).toContainText('11 gold / 15s');
    await expect(owner.locator('#village-progress')).toContainText('0/1 sent defeated');
    await expect(owner.locator('[data-send-monster="meadow-warden"]')).toBeDisabled();
    await expect(guest.locator('#village-target')).toContainText('Lane 1');
    const layout = await guest.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      board: document.getElementById('board')!.getBoundingClientRect().height,
      sends:
        document.querySelector('.village-send-buttons')!.scrollWidth >
        document.querySelector('.village-send-buttons')!.clientWidth,
    }));
    expect(layout.overflow).toBe(false);
    expect(layout.board).toBeGreaterThan(100);
    expect(layout.sends).toBe(true);
    await owner.screenshot({ path: 'test-results/village-wars-desktop.png', fullPage: true });
    await guest.screenshot({ path: 'test-results/village-wars-mobile.png', fullPage: true });
    await openDialog(guest, 'camp');
    await guest.locator('#spectate').click();
    await closeDialogs(guest);
    for (const button of await guest.locator('[data-send-monster]').all())
      await expect(button).toBeDisabled();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});

test('sent boss spoils preserve their deadline on reroll and sent kills then earn an ordinary card', async ({
  browser,
}) => {
  test.setTimeout(45_000);
  const { server, httpServer } = createGameServer({
    simulation: {
      startingGold: 1000,
      towerDamage: 100_000,
      towerRange: 100,
      towerInterval: 0.05,
    },
  });
  await server.listen(0, '127.0.0.1');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [sender, defender] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [sender, defender])
    page.on('pageerror', (error) => errors.push(error.message));
  async function build(page: Page, type: string, x: number, y: number) {
    await page.locator(`[data-tower-type="${type}"]`).click();
    await openDialog(page, 'grid');
    await page.locator('#cell-x').fill(String(x));
    await page.locator('#cell-y').fill(String(y));
    await page.locator('#cell-action').click();
    await expect(page.locator('#status')).toContainText(/built|placed/i);
    await closeDialogs(page);
  }
  try {
    await sender.goto(`http://127.0.0.1:${address.port}`);
    await expect(sender.locator('#map-select')).toBeEnabled();
    await sender.locator('#game-mode').selectOption('village-wars');
    await sender.locator('#capacity').selectOption('2');
    await sender.getByLabel('Your name').fill('Boss sender');
    await sender.locator('#create-room').click();
    await expect(sender.locator('#invite-link')).toHaveValue(/room=/);
    await defender.goto(await sender.locator('#invite-link').inputValue());
    await defender.getByLabel('Your name').fill('Boss defender');
    await defender.locator('#join-room').click();
    await expect(defender.locator('#village-sends')).toBeVisible();
    await expect(defender.locator('#your-role')).toContainText('Spectating');
    await openDialog(defender, 'camp');
    await defender.locator('[data-seat="1"] button').click();
    await closeDialogs(defender);
    await build(sender, 'dew-bell', 2, 2);
    await build(sender, 'watchtower', 3, 2);
    await build(defender, 'watchtower', 23, 2);
    await sender.locator('#start-match').click();
    await sender.locator('[data-send-monster="meadow-warden"]').click();
    await expect(sender.locator('#village-progress')).toContainText('1/1 sent defeated');
    await expect(sender.locator('#reward-heading')).toHaveText('Boss spoils · choose one');
    await expect(
      sender.locator('#reward-choices [data-choice-kind="variant"]').first(),
    ).toBeVisible();
    await expect(sender.locator('#reward-choices [data-choice-kind="item"]').first()).toBeVisible();
    await expect(sender.locator('#reward-choices button')).toHaveCount(3);
    await expect(sender.locator('#reward-countdown')).toContainText(/(?:30|29|28)\.\ds to choose/);
    await expect(sender.locator('#reward-notice')).toContainText('Your sent boss was defeated');
    await expect(sender.locator('#village-boss-cooldown')).toContainText(/Bosses ready in/);
    await expect(sender.locator('[data-send-monster="moss-elder"]')).toBeDisabled();
    const panel = sender.locator('#reward-panel');
    const deadline = await panel.getAttribute('data-expires-at-tick');
    expect(Number(deadline)).toBeGreaterThan(0);
    const initialOffer = await panel.getAttribute('data-offer-id');
    await sender.locator('#reroll-reward').click();
    await expect(panel).not.toHaveAttribute('data-offer-id', initialOffer!);
    await expect(panel).toHaveAttribute('data-expires-at-tick', deadline!);
    await expect(sender.locator('#reroll-reward')).toHaveText('Reroll · 2 left');
    const evolution = sender.locator('#reward-choices [data-choice-kind="variant"]').first();
    await expect(evolution).toBeVisible();
    await evolution.click();
    await expect(panel).toBeHidden();
    // Ordinary cards require 20 kills of the same type at the same send level.
    // Sends are paced above the authoritative two-tick command interval.
    for (let count = 1; count <= 20; count++) {
      await sender.waitForTimeout(150);
      await sender.locator('[data-send-monster="leafling"]').click();
      await expect(sender.locator('#village-progress')).toContainText(
        `${count + 1}/${count + 1} sent defeated`,
      );
      if (count === 19) {
        await expect(panel).toBeHidden();
        await expect(sender.locator('[data-send-monster="leafling"]')).toContainText('Card 19/20');
      }
    }
    await expect(panel).toBeVisible();
    const cards = sender.locator('#reward-choices [data-choice-kind="card"]');
    await expect(cards).toHaveCount(3);
    await expect(sender.locator('[data-send-monster="leafling"]')).toContainText('Card earned');
    await expect(sender.locator('#village-progress')).toContainText('Cards: 1/8 earned this level');
    await expect(sender.locator('#reward-notice')).toContainText(
      '20 of one sent monster type were defeated at the same level',
    );
    await expect(sender.locator('#reward-countdown')).toContainText(/s to choose/);
    await expect(sender.locator('#reward-notice')).not.toContainText(/wave/i);
    await expect(sender.locator('#open-rewards')).not.toContainText(/wave/i);
    const name = await cards.first().locator('strong').textContent();
    await cards.first().click();
    await expect(panel).toBeHidden();
    await expect(sender.locator('#progression-summary')).toContainText(name!);
    await sender.locator('[data-send-monster="leafling"]').click();
    await expect(sender.locator('#village-progress')).toContainText('22/22 sent defeated');
    await expect(sender.locator('#village-progress')).toContainText('Cards: 1/8 earned this level');
    await expect(sender.locator('[data-send-monster="leafling"]')).toContainText('Card earned');
    await expect(panel).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await server.gracefullyShutdown(false);
  }
});
