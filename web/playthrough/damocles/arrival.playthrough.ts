import { expect, test } from '@playwright/test';

import { playArrival } from './arrival.ts';
import { NEW_GAME } from './chapter-1.ts';
import { recordRun } from './run.ts';

/// Damocles’s recovered Arrival sequence (`script070110`), an Evidence Playthrough (#1216,
/// ADR 0099) after `docs/research/damocles-opening-arrival.md`.

const ID = 'arrival';
const TITLE = 'The recovered Arrival and script070110 briefing';
/// Full Arrival runs ~147 s at 50 Hz, plus skip and reload checks.
const MINUTES = 6;

test(`Evidence Playthrough: ${TITLE}`, async ({ page }, testInfo) => {
  test.setTimeout(MINUTES * 60_000);
  // A fresh Playwright context starts with empty storage, so this first load is a New Game and
  // reloading after handover keeps the Session Resume rather than clearing it again.
  await page.goto('/damocles');
  await expect(page.locator('#frame')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await recordRun(
    page,
    testInfo,
    { id: ID, setup: NEW_GAME, title: TITLE },
    playArrival
  );
});
