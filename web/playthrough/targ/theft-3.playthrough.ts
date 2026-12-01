import { test } from '@playwright/test';

import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';
import { THEFT_3_START, playTheft3 } from './theft.ts';

test('Theft Chapter 3: Colony Craft, 03-00, 09-05 and random Rewired Room to 03-15', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, THEFT_3_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'theft-3',
      setup,
      title:
        'Theft: Colony Craft key 19, 03-00, 09-05 and the Room 114 random Rewired Room'
    },
    playTheft3
  );
});
