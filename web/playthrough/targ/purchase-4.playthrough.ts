import { test } from '@playwright/test';

import { PURCHASE_4_START, playPurchase4 } from './purchase.ts';
import { recordRun } from './run.ts';
import { startFrom } from './starts.ts';

test('Purchase Chapter 4: second supply run and Colony Craft batch 2', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, PURCHASE_4_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'purchase-4',
      setup,
      title:
        'Purchase: Antenna, Neutron Fuel, Mechanoid and Colony Craft second deliveries'
    },
    playPurchase4
  );
});
