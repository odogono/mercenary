import { test } from '@playwright/test';

import { playUnravelling } from './endings.ts';
import { recordRun } from './run.ts';
import { MEGA_TRADING_START, startInTradingRoom } from './starts.ts';

/// The unravelling, an Evidence Playthrough (#1069): from Chapter 4's start, the NOVABOMB set
/// off on DION destroys the AUTHORS COMPUTER, and every Body falls in turn. Its own job and
/// timeout, since the unravelling alone takes minutes in space.

const ID = 'ending-unravelling';
const TITLE = 'The AUTHORS COMPUTER destroyed with DION: the unravelling';
const MINUTES = 30;

test(`Evidence Playthrough: ${TITLE}`, async ({ page }, testInfo) => {
  test.setTimeout(MINUTES * 60_000);
  await recordRun(
    page,
    testInfo,
    {
      id: ID,
      setup: await startInTradingRoom(page, MEGA_TRADING_START),
      title: TITLE
    },
    playUnravelling
  );
});
