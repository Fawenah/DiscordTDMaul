import { test, expect } from '@playwright/test';

test('three independent browsers build, spectate, refresh and take over a seat', async ({
  browser,
}) => {
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
    browser.newContext(),
  ]);
  const [a, b, c] = await Promise.all(contexts.map((context) => context.newPage()));
  const errors: string[] = [];
  for (const page of [a, b, c]) page.on('pageerror', (error) => errors.push(error.message));
  try {
    await a.goto('/');
    await a.getByLabel('Your name').fill('Moss');
    await a.getByRole('button', { name: 'Create a camp' }).click();
    await expect(a.locator('#room-screen')).toBeVisible();
    await expect(a.locator('#your-role')).toContainText('Village glade');
    const invitation = await a.locator('#invite-link').inputValue();
    await b.goto(invitation);
    await b.getByLabel('Your name').fill('Fern');
    await b.getByRole('button', { name: 'Join camp', exact: true }).click();
    await expect(b.locator('#your-role')).toContainText('Spectating');
    await b.getByRole('button', { name: 'Take High meadow' }).click();
    await expect(b.locator('#your-role')).toContainText('High meadow');
    await c.goto(invitation);
    await c.getByLabel('Your name').fill('Willow');
    await c.getByRole('button', { name: 'Join camp', exact: true }).click();
    await expect(c.locator('#your-role')).toContainText('Spectating');
    await expect(c.locator('#cell-action')).toBeDisabled();
    await a.locator('#cell-x').fill('2');
    await a.locator('#cell-y').fill('12');
    await a.getByRole('button', { name: 'Place at cell' }).click();
    await expect(a.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
    await expect(b.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
    await expect(c.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
    await a.reload();
    await expect(a.locator('#your-role')).toContainText('Village glade');
    await expect(a.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
    await a.getByRole('button', { name: 'Release seat & spectate' }).click();
    await c.getByRole('button', { name: 'Take Village glade' }).click();
    await expect(c.locator('#your-role')).toContainText('Village glade');
    await expect(c.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
    await c.getByRole('button', { name: 'Sell · 15 gold' }).click();
    await c.locator('#cell-x').fill('2');
    await c.locator('#cell-y').fill('12');
    await c.getByRole('button', { name: 'Sell at cell' }).click();
    await expect(b.locator('[data-seat="0"] .stats')).toHaveText('75 gold · 0 towers');
    await expect(c.locator('#board canvas')).toBeVisible();
    await c.screenshot({ path: 'test-results/multiplayer-camp.png', fullPage: true });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('solo starts downstream and invalid placement leaves funds unchanged', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Your name').fill('Solo');
  await page.locator('#capacity').selectOption('1');
  await page.getByRole('button', { name: 'Create a camp' }).click();
  await expect(page.locator('#your-role')).toContainText('Village glade');
  await expect(page.locator('.seat')).toHaveCount(1);
  await page.locator('#cell-x').fill('2');
  await page.locator('#cell-y').fill('3');
  await page.getByRole('button', { name: 'Place at cell' }).click();
  await expect(page.locator('#status')).toContainText('zone');
  await expect(page.locator('[data-seat="0"] .stats')).toHaveText('80 gold · 0 towers');
  await page.getByRole('button', { name: 'Leave camp', exact: true }).click();
  await expect(page.locator('#welcome-screen')).toBeVisible();
  await page.getByRole('button', { name: 'Create a camp' }).click();
  await expect(page.locator('#room-screen')).toBeVisible();
});

test('a pointer click on the downstream glade places a visible tower', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Your name').fill('Birch');
  await page.getByRole('button', { name: 'Create a camp' }).click();
  await expect(page.locator('#your-role')).toContainText('Village glade');
  const board = page.locator('#board');
  const bounds = await board.boundingBox();
  expect(bounds).not.toBeNull();
  // A point inside the lower, green glade in the starter map's fixed view.
  await board.click({ position: { x: bounds!.width * 0.34, y: bounds!.height * 0.47 } });
  await expect(page.locator('[data-seat="0"] .stats')).toHaveText('60 gold · 1 towers');
  await page.screenshot({ path: 'test-results/isometric-building.png', fullPage: true });
});
