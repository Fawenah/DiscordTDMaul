import { openDialog, closeDialogs } from './game-ui-helpers.ts';
import { test, expect, type Page } from '@playwright/test';
import { createGameServer } from '../../apps/server/src/server.ts';
import { DEFAULT_WAVES } from '../../packages/simulation/src/index.ts';

// Retained six-wave lifecycle regression, separate from current eleven-wave balance.
let scenario: ReturnType<typeof createGameServer>;
let scenarioUrl: string;
test.beforeEach(async () => {
  scenario = createGameServer({
    simulation: { waves: structuredClone(DEFAULT_WAVES.slice(0, 6)) },
  });
  await scenario.server.listen(0, '127.0.0.1');
  const address = scenario.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing scenario address');
  scenarioUrl = `http://127.0.0.1:${address.port}`;
});
test.afterEach(async () => {
  await scenario?.server.gracefullyShutdown(false);
});

// These scenarios only build damage towers in seat 0. Read both HUD values in
// one browser task so an intervening combat snapshot cannot skew the assertion.
async function expectGold(page: Page, initial: number, bonus: number, towers: number) {
  await expect
    .poll(() =>
      page.evaluate(
        ({ initial, bonus, towers }) => {
          const kills = Number(document.querySelector('#score')!.textContent!.split('/')[0].trim());
          return (
            document.querySelector('[data-seat="0"] .stats')!.textContent ===
            `${initial + bonus + kills * 2} gold · ${towers} towers`
          );
        },
        { initial, bonus, towers },
      ),
    )
    .toBe(true);
}

async function build(page: Page, x: number, y: number) {
  await openDialog(page, 'grid');
  await page.locator('#cell-x').fill(String(x));
  await page.locator('#cell-y').fill(String(y));
  await page.getByRole('button', { name: 'Place at cell' }).click();
  await closeDialogs(page);
  await expect(page.locator('#status')).toHaveText('Tower placed.');
}

test('solo wins six automatic waves with upgrades, a boss reward, combat refresh and rematch', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(scenarioUrl);
  await page.getByLabel('Your name').fill('Solo defender');
  await page.locator('#capacity').selectOption('1');
  await page.getByRole('button', { name: 'Create a camp' }).click();
  await expect(page.locator('#your-role')).toContainText('Village glade');
  for (const [x, y] of [
    [2, 12],
    [2, 14],
    [2, 16],
    [4, 17],
  ])
    await build(page, x, y);
  await expect(page.locator('[data-seat="0"] .stats')).toHaveText('0 gold · 4 towers');
  await page.getByRole('button', { name: 'Start match', exact: true }).click();
  await expect(page.locator('#phase')).toHaveText('Between waves');
  await expect(page.locator('#room-capacity')).toBeDisabled();
  await page.getByRole('button', { name: 'Start wave 1', exact: true }).click();
  let spent = 80;
  let towers = 4;
  const additions = [
    [4, 14],
    [4, 16],
    [6, 16],
    [6, 14],
    [3, 15],
  ];
  for (let wave = 1; wave <= 6; wave++) {
    await expect(page.locator('#wave-number')).toHaveText(`${wave} / 6`, { timeout: 15_000 });
    await expect(page.locator('#phase')).toHaveText('Wave in progress');
    if (wave === 1) {
      await expect(page.locator('#score')).not.toHaveText('0 / 0', { timeout: 20_000 });
      await page.screenshot({ path: 'test-results/first-combat.png', fullPage: true });
      await page.reload();
      await expect(page.locator('#your-role')).toContainText('Village glade');
      await expectGold(page, 0, 0, 4);
    }
    await expect(page.locator('#phase')).toHaveText(wave === 6 ? 'Victory' : 'Between waves', {
      timeout: 45_000,
    });
    if (wave < 5) await expectGold(page, 80 - spent, wave * 20, towers);
    if (wave < 6) {
      await expect(page.locator('#reward-countdown')).toContainText('wave');
      await expect(page.locator('#start-wave')).toBeHidden();
      const choices = page.locator('#reward-choices button');
      await expect(choices).toHaveCount(3);
      if (wave === 5) {
        await expect(page.locator('#reward-heading')).toContainText('Boss spoils');
        const variants = page.locator('#reward-choices [data-choice-kind="variant"]');
        await ((await variants.count()) ? variants.first() : choices.first()).click();
      } else {
        const damage = choices.filter({ hasText: /Quick hands|Stout ammunition|Watchful craft/ });
        await ((await damage.count()) ? damage.first() : choices.first()).focus();
        await page.keyboard.press('Enter');
      }
      await expect(choices).toHaveCount(0);
      await build(page, additions[wave - 1][0], additions[wave - 1][1]);
      spent += 20;
      towers++;
    }
  }
  await expect(page.locator('#lives')).not.toHaveText('0 lives');
  await expect(page.locator('#cell-action')).toBeDisabled();
  await page.screenshot({ path: 'test-results/solo-victory.png', fullPage: true });
  await page.getByRole('button', { name: 'Start rematch' }).click();
  await expect(page.locator('#phase')).toHaveText('Preparing');
  await expect(page.locator('#wave-number')).toHaveText('0 / 6');
  await expect(page.locator('#score')).toHaveText('0 / 0');
  await expect(page.locator('[data-seat="0"] .stats')).toHaveText('80 gold · 0 towers');
  expect(errors).toEqual([]);
});

test('players take over exact defenses mid-wave while another seat keeps combat running', async ({
  browser,
}) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [a, b] = await Promise.all(contexts.map((c) => c.newPage()));
  const errors: string[] = [];
  for (const p of [a, b]) p.on('pageerror', (e) => errors.push(e.message));
  try {
    await a.goto(scenarioUrl);
    await a.getByLabel('Your name').fill('Moss');
    await a.getByRole('button', { name: 'Create a camp' }).click();
    await expect(a.locator('#your-role')).toContainText('Village glade');
    await b.goto(await a.locator('#invite-link').inputValue());
    await b.getByLabel('Your name').fill('Fern');
    await b.getByRole('button', { name: 'Join camp', exact: true }).click();
    await openDialog(b, 'camp');
    await b.getByRole('button', { name: 'Take High meadow' }).click();
    await closeDialogs(b);
    await build(a, 2, 12);
    await build(a, 2, 14);
    await a.getByRole('button', { name: 'Start match', exact: true }).click();
    await b.getByRole('button', { name: 'Start wave 1', exact: true }).click();
    await expect(b.locator('#enemy-count')).not.toHaveText('0');
    await openDialog(a, 'camp');
    await a.getByRole('button', { name: 'Release seat & spectate' }).click();
    await closeDialogs(a);
    await expect(a.locator('#cell-action')).toBeDisabled();
    await openDialog(b, 'camp');
    await expect(b.locator('#host-controls')).toBeVisible();
    await b.getByRole('button', { name: 'Release seat & spectate' }).click();
    await b.getByRole('button', { name: 'Take Village glade' }).click();
    await closeDialogs(b);
    await expectGold(b, 40, 0, 2);
    await expect(b.locator('#your-role')).toContainText('Village glade');
    await expect(b.locator('#phase')).toHaveText('Wave in progress');
    await b.reload();
    await expect(b.locator('#your-role')).toContainText('Village glade');
    await expectGold(b, 40, 0, 2);
    await expect(b.locator('#phase')).toHaveText('Between waves', { timeout: 30_000 });
    await expect(a.locator('#wave-number')).toHaveText('1 / 6');
    await expectGold(a, 40, 20, 2);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
});

test('an undefended village loses lives and reaches a recoverable defeat screen', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto(scenarioUrl);
  await page.getByLabel('Your name').fill('Village watch');
  await page.locator('#capacity').selectOption('1');
  await page.getByRole('button', { name: 'Create a camp' }).click();
  await page.getByRole('button', { name: 'Start match', exact: true }).click();
  await page.getByRole('button', { name: 'Start wave 1', exact: true }).click();
  await expect(page.locator('#phase')).toHaveText('Wave in progress');
  await expect(page.locator('#phase')).toHaveText('Between waves', { timeout: 30_000 });
  await expect(page.locator('#lives')).toHaveText('6 lives');
  await expect(page.locator('#wave-number')).toHaveText('2 / 6', { timeout: 15_000 });
  await expect(page.locator('#phase')).toHaveText('Defeat', { timeout: 30_000 });
  await expect(page.locator('#lives')).toHaveText('0 lives');
  await expect(page.locator('#match-notice')).toContainText('fallen');
  await expect(page.locator('#cell-action')).toBeDisabled();
  await page.screenshot({ path: 'test-results/village-defeat.png', fullPage: true });
  await page.getByRole('button', { name: 'Start rematch' }).click();
  await expect(page.locator('#phase')).toHaveText('Preparing');
  await expect(page.locator('#lives')).toHaveText('12 lives');
  await expect(page.locator('#score')).toHaveText('0 / 0');
});
