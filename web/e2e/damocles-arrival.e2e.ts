import { expect, test, type Page } from '@playwright/test';

import { titleStorageKeys } from '../src/shell/title.ts';
import { pauseClock } from './clock.ts';
import {
  DAMOCLES_RESUME_KEY,
  displayRow,
  watchErrors
} from './damocles-play.ts';

/// Damocles's recovered Arrival sequence (`script070110`), in a real browser (ADR 0099, #1216).
///
/// Verifies that first boot and explicit New Game start the Arrival automatically, player keys
/// are held during Arrival, Escape freezes and resumes it, reloading mid-Arrival restarts it,
/// both Space and the page-chrome Skip button land on the exact `02-47-28` Capital Spaceport
/// on-foot handover, and Session Resume and loaded Saves bypass the Arrival completely.

const surfaceOf = (page: Page) => page.locator('#game-surface');
const frameOf = (page: Page) => page.locator('#frame');
const panelField = (page: Page, name: string) =>
  page.locator(`#panel-damocles [data-field=${name}]`);

const expectHandover = async (page: Page): Promise<void> => {
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'done');
  await expect(page.locator('#arrival-skip')).toBeHidden();
  await expect(frameOf(page)).toHaveAttribute('data-occupancy', '');
  await expect(frameOf(page)).toHaveAttribute('data-x', '4681905');
  await expect(frameOf(page)).toHaveAttribute('data-y', '63');
  await expect(frameOf(page)).toHaveAttribute('data-z', '8940589');
  await expect(panelField(page, 'locationName')).toHaveText('ERIS');
  await expect(panelField(page, 'bodyCoordinates')).toHaveText('016-283');
  await expect(panelField(page, 'locationLabel')).toHaveText('07-08');
  await expect(panelField(page, 'altitude')).toHaveText('000000');
  await expect(panelField(page, 'clock')).toHaveText(/^02-47-2[6-8]$/);
};

test('first boot plays the Arrival, holds controls, and Space skips to 02-47-28 handover', async ({
  page
}) => {
  const errors = watchErrors(page);
  await page.goto('/damocles');
  await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');

  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'descent');
  await expect(page.locator('#arrival-skip')).toBeVisible();
  await expect(panelField(page, 'locationName')).toHaveText('DAMOCLES');
  await expect(panelField(page, 'clock')).toHaveText(/^04-19-/);
  await expect
    .poll(() => displayRow(page), { timeout: 10_000 })
    .toBe('GOOD MORNING');

  // Movement keys cannot move the player before handover.
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowUp');
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'descent');

  // Nothing is persisted to Session Resume during Arrival.
  expect(
    await page.evaluate(
      key => window.localStorage.getItem(key),
      DAMOCLES_RESUME_KEY
    )
  ).toBeNull();

  // One-key Skip (Space) lands straight on the 02-47-28 Capital Spaceport handover.
  await page.keyboard.press('Space');
  await expectHandover(page);

  // Controls are live after handover.
  await page.keyboard.down('ArrowUp');
  await expect
    .poll(async () => Number(await frameOf(page).getAttribute('data-z')))
    .toBeGreaterThan(8_940_589);
  await page.keyboard.up('ArrowUp');

  expect(errors).toEqual([]);
});

test('the System Menu freezes the Arrival and reloading mid-Arrival restarts it', async ({
  page
}) => {
  const errors = watchErrors(page);
  await page.goto('/damocles');
  await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');
  await expect
    .poll(() => displayRow(page), { timeout: 10_000 })
    .toBe('GOOD MORNING');

  // Escape opens System Menu, hides Skip chrome behind it, and freezes Arrival.
  await page.keyboard.press('Escape');
  await expect(surfaceOf(page)).toHaveAttribute('data-layer', 'menu');
  await expect(page.locator('#arrival-skip')).toBeHidden();
  const heldClock = await panelField(page, 'clock').textContent();
  await page.waitForTimeout(1500);
  expect(await panelField(page, 'clock').textContent()).toBe(heldClock);

  // Reloading mid-Arrival finds no Session Resume and restarts from descent.
  await page.reload();
  await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'descent');
  await expect(page.locator('#arrival-skip')).toBeVisible();

  // Page-chrome Skip button lands on the exact same handover.
  await page.locator('#arrival-skip').click();
  await expectHandover(page);

  expect(errors).toEqual([]);
});

test('Session Resume and loaded Saves bypass the Arrival, while New Game plays it again', async ({
  page
}) => {
  const errors = watchErrors(page);
  await page.goto('/damocles');
  await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');
  await page.locator('#arrival-skip').click();
  await expectHandover(page);

  // Session Resume exists once handover has occurred; reload bypasses Arrival completely.
  await expect
    .poll(
      async () =>
        await page.evaluate(
          key => window.localStorage.getItem(key) !== null,
          DAMOCLES_RESUME_KEY
        )
    )
    .toBe(true);
  await page.reload();
  await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'done');
  await expect(page.locator('#arrival-skip')).toBeHidden();

  // Save slot 1, then explicit New Game starts the Arrival again and clears Session Resume.
  await page.keyboard.press('`');
  const input = page.locator('#console-input');
  await input.fill('save 1');
  await input.press('Enter');
  await expect(page.locator('#console-log')).toContainText('saved slot 1');
  await page.keyboard.press('Escape');

  await page.keyboard.press('Escape');
  await expect(surfaceOf(page)).toHaveAttribute('data-layer', 'menu');
  await page.locator('#new-game').click();
  await expect(page.locator('#new-game')).toHaveText('CONFIRM NEW GAME');
  await page.locator('#new-game').click();
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'descent');
  await expect(page.locator('#arrival-skip')).toBeVisible();
  expect(
    await page.evaluate(
      key => window.localStorage.getItem(key),
      DAMOCLES_RESUME_KEY
    )
  ).toBeNull();

  // Loading a Save bypasses the Arrival completely.
  await page.keyboard.press('Escape');
  await page.locator('button[data-goto="saves"]').click();
  await page.locator('[data-slot="1"] button[data-action="load"]').click();
  await expect(surfaceOf(page)).toHaveAttribute('data-arrival', 'done');
  await expect(page.locator('#arrival-skip')).toBeHidden();

  expect(errors).toEqual([]);
});

for (const preset of ['authentic', 'enhanced']) {
  test(`${preset} samples the approach, stops on the runway and holds the disembarkation message`, async ({
    page
  }) => {
    test.setTimeout(120_000);
    await pauseClock(page);
    await page.addInitScript(
      ({ key, preset }) => {
        localStorage.setItem(
          key,
          JSON.stringify({ presentationPreset: preset })
        );
      },
      { key: titleStorageKeys('damocles').preferences, preset }
    );
    await page.goto('/damocles');
    await expect(frameOf(page)).toHaveAttribute('data-state', 'ready');
    // Prime the shell clock, then keep each simulated frame inside its stall cap.
    await page.clock.fastForward(16);
    const advance = async (ms: number) => {
      for (let remaining = ms; remaining > 0; remaining -= 250) {
        await page.clock.fastForward(Math.min(250, remaining));
      }
    };
    // Five 16 ms frames span four 50 Hz fields. Only Enhanced moves on all five.
    await advance(31_000);
    const heights = new Set([await frameOf(page).getAttribute('data-y')]);
    for (let frame = 0; frame < 5; frame += 1) {
      await advance(16);
      heights.add(await frameOf(page).getAttribute('data-y'));
    }
    expect(heights.size).toBe(preset === 'enhanced' ? 6 : 5);
    await advance(144_250 - 31_080);
    const speed = panelField(page, 'speedLabel');
    await expect(speed).not.toHaveText('+ 000 000 000');
    await advance(500);
    await expect(speed).toHaveText('+ 000 000 000');
    await expect(frameOf(page)).toHaveAttribute('data-z', '8940589');
    await advance(1750);
    await expect(frameOf(page)).toHaveAttribute(
      'data-occupancy',
      'object-slot-7'
    );
    expect(await displayRow(page)).toBe('LANDING COMPLETED');
    await advance(1000);
    await expect(frameOf(page)).toHaveAttribute('data-occupancy', '');
    expect(await displayRow(page)).toBe('YOU ARE DISEMBARKED');
    await expect(panelField(page, 'clock')).toHaveText('02-47-28');
    await advance(2000);
    expect(await displayRow(page)).toBe('YOU ARE DISEMBARKED');
    await expect(panelField(page, 'clock')).toHaveText('02-47-28');
    await (preset === 'authentic'
      ? page.keyboard.press('Space')
      : advance(250));
    await expectHandover(page);
    expect(await displayRow(page)).toBe('');
  });
}
