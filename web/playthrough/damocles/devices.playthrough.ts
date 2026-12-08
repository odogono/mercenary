import { test } from '@playwright/test';

import { playDevices } from './devices.ts';
import { recordRun } from './run.ts';
import { startOutsideSpaceport } from './starts.ts';

/// The GHETTOBLASTER, the GEIGER COUNTER, the A TO Z COMPUTER and SIGHTS, an Evidence
/// Playthrough (#1213) after docs/research/damocles-devices-and-sights.md.

const ID = 'devices';
const TITLE = 'The GHETTOBLASTER, GEIGER COUNTER, A TO Z COMPUTER and SIGHTS';
/// Four short steps on foot by one door; a minute each is ample.
const MINUTES = 6;

test(`Evidence Playthrough: ${TITLE}`, async ({ page }, testInfo) => {
  test.setTimeout(MINUTES * 60_000);
  await recordRun(
    page,
    testInfo,
    { id: ID, setup: await startOutsideSpaceport(page), title: TITLE },
    playDevices
  );
});
