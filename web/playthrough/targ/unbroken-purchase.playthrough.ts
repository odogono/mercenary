import { test } from '@playwright/test';

import {
  playPurchase1,
  playPurchase2,
  playPurchase3,
  playPurchase4,
  playPurchase5
} from './purchase.ts';
import { recordRun } from './run.ts';
import { newGame } from './session.ts';
import { NEW_GAME } from './theft.ts';

/// Unbroken Run of Roy Griffiths's Purchase solution: Chapters P1 to P5 played back to back in
/// one session from a New Game with no built start between them.
test('Unbroken Run (Purchase): New Game to hired Interstellar Ship Escape', async ({
  page
}, testInfo) => {
  test.setTimeout(60 * 60_000);
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'unbroken-purchase',
      setup: NEW_GAME,
      title: 'New Game to Escape (Purchase solution), unbroken'
    },
    async playing => {
      await playPurchase1(playing);
      await playPurchase2(playing);
      await playPurchase3(playing);
      await playPurchase4(playing);
      await playPurchase5(playing);
    }
  );
});
