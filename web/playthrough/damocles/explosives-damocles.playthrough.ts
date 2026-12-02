import { test } from '@playwright/test';

import { playExplosivesOnDamocles } from './explosives.ts';
import { recordRun } from './run.ts';
import { startOutsideMegaTrading } from './starts.ts';

/// The stacked EXPLOSIVEs on DAMOCLES, an Evidence Playthrough (#1119): #1112's built start and
/// route, with the comet as the target, which saves ERIS alone (`$12`).

const ID = 'explosives-damocles';
const TITLE = 'DAMOCLES destroyed by stacked EXPLOSIVEs';
/// The steps' own deadlines add up to about 85 minutes, as for ICARUS: a crossing of three
/// ten-minute attempts and a ten-minute landing, eight four-minute walks, the four-minute wait on
/// the fuse and the ending's lines. The cap stays above them, so a stalled step is still classified.
const MINUTES = 100;

test(`Evidence Playthrough: ${TITLE}`, async ({ page }, testInfo) => {
  test.setTimeout(MINUTES * 60_000);
  await recordRun(
    page,
    testInfo,
    {
      id: ID,
      setup: await startOutsideMegaTrading(page),
      title: TITLE
    },
    playExplosivesOnDamocles
  );
});
