import { test } from '@playwright/test';

import { verifyEcsBrowserDelivery } from './ecs-delivery-check.ts';

/// Verifies `@odgn/ecs` loads via unbundled ES module import maps in the
/// development server across all three Title documents (#1336).
for (const [title, path] of [
  ['Targ', '/'],
  ['Damocles', '/damocles'],
  ['Mercenary III', '/dion']
] as const) {
  test(`${title} (${path}) loads @odgn/ecs and runs synchronous World operations`, async ({
    page
  }) => {
    await verifyEcsBrowserDelivery(page, path, '');
  });
}
