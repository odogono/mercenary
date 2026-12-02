import { test } from '@playwright/test';

import { PURCHASE_5_START, playPurchase5 } from './purchase.ts';
import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';

test('Purchase Chapter 5: hire Interstellar Ship, wait for landing and Escape', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, PURCHASE_5_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'purchase-5',
      setup,
      title: 'Purchase: hire Interstellar Ship in Room 16 and Escape from 08-08'
    },
    playPurchase5
  );
});
