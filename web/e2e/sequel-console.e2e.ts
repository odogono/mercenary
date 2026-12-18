import { expect, test } from '@playwright/test';

import { ready } from './damocles-play.ts';

for (const title of ['damocles', 'dion']) {
  test(`${title} reports completed Save and Load commands in the Shell Console`, async ({
    page
  }) => {
    await page.goto('/' + title);
    await (title === 'damocles'
      ? ready(page)
      : expect(page.locator('#screen')).toHaveAttribute('data-state', 'ready'));
    await page.keyboard.press('`');
    const input = page.locator('#console-input');
    await expect(input).toBeFocused();
    await input.fill('save 1');
    await input.press('Enter');
    const log = page.locator('#console-log');
    await expect(log).toContainText('saved slot 1');
    await input.fill('load 1');
    await input.press('Enter');
    await expect(log).toContainText('restored slot 1');
  });
}
