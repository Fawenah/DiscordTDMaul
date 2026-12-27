import type { Page } from '@playwright/test';

/** Use the same menu controls as a player; never force actions behind a modal. */
export async function closeDialogs(page: Page) {
  const dialog = page.locator('dialog[open]');
  if (await dialog.count()) await dialog.locator('[data-close-dialog]').first().click();
}

export async function openDialog(
  page: Page,
  menu: 'camp' | 'paths' | 'upgrades' | 'guide' | 'grid',
) {
  if (await page.locator(`#${menu}-dialog`).evaluate((node) => (node as HTMLDialogElement).open))
    return;
  await closeDialogs(page);
  await page.locator(`#open-${menu}`).click();
}
