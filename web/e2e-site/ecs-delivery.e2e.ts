import { test } from '@playwright/test';

import { verifyEcsBrowserDelivery } from '../e2e/ecs-delivery-check.ts';

/// Verifies `@odgn/ecs` loads from the static Published Site export under
/// `/mercenary/` across all three Title documents (#1336).
for (const [title, path] of [
  ['Targ', '/mercenary/'],
  ['Damocles', '/mercenary/damocles/'],
  ['Mercenary III', '/mercenary/dion/']
] as const) {
  test(`${title} (${path}) loads @odgn/ecs and runs synchronous World operations`, async ({
    page
  }) => {
    await verifyEcsBrowserDelivery(page, path, '/mercenary');
  });
}
