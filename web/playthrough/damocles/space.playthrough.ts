import { expect, test } from '@playwright/test';

import { boardFromCarried } from './objects.ts';
import { attribute } from './session.ts';
import { descend, faceHeading, flyToBody, launch } from './space.ts';
import { startFrom } from './starts.ts';
import { local, structureOrigin } from './steering.ts';

/// The space steering's own check (#1038), not a Playthrough Chapter: from MEGA TRADING on Gaea
/// out of its door, aboard EAGLE NINE S E, into space, across to ICARUS by keys alone, and down
/// onto TAKOUSHI BASE, which covers the Body, so any touchdown there is on land.

const GAEA = 'body-8';
const ICARUS = 'body-1';
const MEGA_TRADING = 'gaea-chaldea-metropolis-surface-65';
const TRADING_ROOM = { x: 2690, z: -1395 };

test('Space steering: Gaea to ICARUS by keys alone', async ({ page }) => {
  await page.goto('/damocles');
  await startFrom(page, {
    assumes: ['on foot in MEGA TRADING, carrying EAGLE NINE S E and its key'],
    at: local(await structureOrigin(page, MEGA_TRADING), TRADING_ROOM),
    carried: ['object-slot-3', 'object-slot-181'],
    // MEGA TRADING's cell, Chaldea 05-06: Atlas Travel binds Chaldea's window.
    atlas: { bodyId: GAEA, x: 261.5, z: 774.5 },
    flags: 1,
    spentTriggers: [3, 4, 5],
    where: 'GAEA'
  });
  expect(await attribute(page, 'body')).toBe(GAEA);
  await boardFromCarried(page, MEGA_TRADING);
  // Out of the door the Eagle faces the building; the climb flies forward.
  await faceHeading(page, 0);
  await launch(page);
  await flyToBody(page, ICARUS);
  expect(await attribute(page, 'body')).toBe(ICARUS);
  await descend(page, 'ICARUS');
  expect(await attribute(page, 'body')).toBe(ICARUS);
  expect(await attribute(page, 'occupancy')).toBe('');
  expect(await attribute(page, 'screen')).not.toBe('dead');
});

/// DION, among close neighbours: LACHESIS 11,600 units off and body-6 12,900, each of which a
/// crossing at full reverse used to circle onto after a missed pass (#1093). By `flyToBody`
/// alone, which `crossTo` would retry.
const DION = 'body-4';

test('Space steering: Gaea to DION by keys alone', async ({ page }) => {
  await page.goto('/damocles');
  await startFrom(page, {
    assumes: ['on foot in MEGA TRADING, carrying EAGLE NINE S E and its key'],
    at: local(await structureOrigin(page, MEGA_TRADING), TRADING_ROOM),
    atlas: { bodyId: GAEA, x: 261.5, z: 774.5 },
    carried: ['object-slot-3', 'object-slot-181'],
    flags: 1,
    spentTriggers: [3, 4, 5],
    where: 'GAEA'
  });
  await boardFromCarried(page, MEGA_TRADING);
  await faceHeading(page, 0);
  await launch(page);
  await flyToBody(page, DION);
  expect(await attribute(page, 'body')).toBe(DION);
  expect(await attribute(page, 'occupancy')).not.toBe('');
});
