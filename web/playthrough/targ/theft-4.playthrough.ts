import { test } from '@playwright/test';

import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';
import { THEFT_4_START, playTheft4 } from './theft.ts';

test('Theft Chapter 4: Novadrive, Room 5 Interstellar Ship and Escape', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, THEFT_4_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'theft-4',
      setup,
      title: 'Theft: Novadrive, Interstellar Ship in Room 5 and Escape'
    },
    playTheft4
  );
});
