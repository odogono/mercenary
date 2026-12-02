import { test } from '@playwright/test';

import { playExplosivesOnIcarus } from './explosives.ts';
import { recordRun } from './run.ts';
import { startOutsideMegaTrading } from './starts.ts';

/// The stacked EXPLOSIVEs, an Evidence Playthrough (#1112): from a built start on GAEA carrying
/// eight EXPLOSIVEs and the TIMED DETONATOR, fly to ICARUS, stack them, arm the last at charge 9,
/// and destroy ICARUS from space.

const ID = 'explosives-icarus';
const TITLE = 'ICARUS destroyed by stacked EXPLOSIVEs';
/// The steps' own deadlines add up to about 85 minutes: a crossing of three ten-minute attempts
/// and a ten-minute landing, eight four-minute walks, the four-minute wait on the fuse and the
/// ending's lines. The cap stays above them, so a stalled step is still classified.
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
    playExplosivesOnIcarus
  );
});
