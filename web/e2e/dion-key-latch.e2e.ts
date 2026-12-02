import { expect, test } from '@playwright/test';

import { DION_STORAGE } from '../src/dion/save.ts';

/// #1099: a game key's ST scancode is latched in `$71FB` for the scripts' `if_key`, as the
/// GAEA BANK's question reads it; Return latches nothing. The Save carries the latch.

const lastKey = (page: import('@playwright/test').Page) =>
  page.evaluate(
    key =>
      JSON.parse(localStorage.getItem(key)!).snapshot.snapshot.narrative
        .lastKey as number,
    DION_STORAGE.resume
  );

test('a key press is latched for if_key, Return is not, and the Save keeps it (#1099)', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await page.keyboard.press('KeyY');
  await expect.poll(() => lastKey(page), { timeout: 10_000 }).toBe(0x15);
  await page.keyboard.press('Enter');
  await page.keyboard.press('KeyN');
  await expect.poll(() => lastKey(page), { timeout: 10_000 }).toBe(0x31);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect(await lastKey(page)).toBe(0x31);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  expect(await lastKey(page)).toBe(0x31);
  expect(errors).toEqual([]);
});
