import { test } from '@playwright/test';

import { PURCHASE_3_START, playPurchase3 } from './purchase.ts';
import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';

test('Purchase Chapter 3: Colony Craft batch 1, Kitchen Sink and Skeleton Key', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, PURCHASE_3_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'purchase-3',
      setup,
      title:
        'Purchase: Colony Craft first deliveries, Kitchen Sink and Skeleton Key'
    },
    playPurchase3
  );
});
