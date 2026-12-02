import { test } from '@playwright/test';

import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';
import { THEFT_2_START, playTheft2 } from './theft.ts';

test('Theft Chapter 2: remote lift 81-35 for Colony Craft key', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, THEFT_2_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'theft-2',
      setup,
      title: 'Theft: remote lift at 81-35 and the Colony Craft key'
    },
    playTheft2
  );
});
