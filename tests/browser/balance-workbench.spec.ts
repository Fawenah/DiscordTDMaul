import { expect, test } from '@playwright/test';
import { createWorkbenchServer } from '../../scripts/balance-workbench.ts';
import type { WorkbenchState } from '../../scripts/balance-workbench.ts';

test('local balance workflow loads boss, upgrades, pauses, runs at 4x, resets and exports', async ({
  page,
}) => {
  const server = await createWorkbenchServer({ port: 0 });
  try {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(server.url);
    await expect(page.locator('#status')).toContainText('Paused');
    await page.locator('#checkpoint').selectOption('boss');
    await page.getByRole('button', { name: 'Load checkpoint' }).click();
    await expect(page.locator('#status')).toContainText('wave 5/15');
    const initial = (await (
      await page.request.get(`${server.url}/api/state`)
    ).json()) as WorkbenchState;
    const tower = initial.snapshot.towers.find((tower) => tower.type === 'watchtower')!;
    await page.locator('#x').fill(`${tower.x}`);
    await page.locator('#y').fill(`${tower.y}`);
    await page.getByRole('button', { name: 'Use cell' }).click();
    await expect(page.locator('#inspection')).toContainText('level 1');
    await page.getByRole('button', { name: /Upgrade to level 2/ }).click();
    await expect(page.locator('#inspection')).toContainText('level 2');
    await expect(page.locator('#inspection')).toContainText('Damage 9.6');
    const tick = await page.locator('#status').getAttribute('data-tick');
    await page.waitForTimeout(200);
    await expect(page.locator('#status')).toHaveAttribute('data-tick', tick!);
    await page.locator('#speed').selectOption('4');
    await expect(page.locator('#status')).toContainText('4×');
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(page.locator('#status')).toContainText('Running');
    await expect
      .poll(async () => Number(await page.locator('#status').getAttribute('data-tick')))
      .toBeGreaterThan(5);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#status')).toContainText('Paused');
    await expect(page.locator('#summary')).toContainText('In progress');
    const exported = await (await page.request.get(`${server.url}/api/export`)).json();
    expect(exported.actions).toHaveLength(1);
    expect(exported.report.waves[0].ticks).toBeGreaterThan(0);
    expect(exported.config.checkpoint).toBe('boss');
    await page.getByRole('button', { name: 'Reset preset' }).click();
    await expect(page.locator('#status')).toHaveAttribute('data-tick', '0');
    await expect(page.locator('#status')).toContainText('Paused');
    const reset = (await (
      await page.request.get(`${server.url}/api/state`)
    ).json()) as WorkbenchState;
    expect(reset.snapshot.towers).toEqual(initial.snapshot.towers);
    expect(reset.snapshot.progression).toEqual(initial.snapshot.progression);
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
