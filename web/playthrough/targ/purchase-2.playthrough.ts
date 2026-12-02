import { test } from '@playwright/test';

import { PURCHASE_2_START, playPurchase2 } from './purchase.ts';
import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';

test('Purchase Chapter 2: remote lifts 81-35 and **-** (136-136)', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, PURCHASE_2_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'purchase-2',
      setup,
      title:
        'Purchase: remote lifts 81-35 (Gold, Key 23) and 136-136 (Winchester, slot 3)'
    },
    playPurchase2
  );
});
