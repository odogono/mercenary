import { expect, test } from '@playwright/test';

import { shootSurfaceSite } from './flight.ts';
import { CELL_SIZE, siteFiringPosition } from './planner.ts';
import { ADVERT_AND_ENDINGS } from './route.ts';
import { recordRun } from './run.ts';
import {
  pressUntil,
  readState,
  waitForBenson,
  waitForSimSeconds
} from './session.ts';
import { startFrom, type TargStart } from './starts.ts';
import { boardCraftAt, leaveCraft, walkTo } from './steering.ts';

/// Evidence Playthrough: Novagen advert (block 50) destruction and Restoration, plus Escape
/// refusals (without Novadrive, and with the advert destroyed) (#1218).

const DART_SLOT = 1;
const SHIP_SLOT = 7;
const RESTORATION_SLOT = 24;
const NOVADRIVE_SLOT = 25;

const DART_POS = siteFiringPosition(2, 3);
const DART_X = DART_POS.x;
const DART_Z = DART_POS.z;
const SHIP_X = 2 * CELL_SIZE + 32_768;
const SHIP_Z = 3 * CELL_SIZE + 39_000;
const NOVADRIVE_X = 2 * CELL_SIZE + 30_000;
const NOVADRIVE_Z = 3 * CELL_SIZE + 39_000;
const RESTORATION_X = 2 * CELL_SIZE + 35_500;
const RESTORATION_Z = 3 * CELL_SIZE + 39_000;

const ADVERT_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and boarded at surface cell 02-03 (Novagen advert, block 50)',
    'Interstellar Ship (slot 7) parked at 02-03 south of the site window',
    'Novadrive (slot 25) and Restoration (slot 24) placed on the surface at 02-03 well outside takeRange (511)'
  ],
  board: DART_SLOT,
  dropOnSurface: [
    { slot: NOVADRIVE_SLOT, x: NOVADRIVE_X, z: NOVADRIVE_Z },
    { slot: RESTORATION_SLOT, x: RESTORATION_X, z: RESTORATION_Z }
  ],
  parkOnSurface: [
    { cellX: 2, cellZ: 3, slot: SHIP_SLOT, x: SHIP_X, z: SHIP_Z }
  ],
  place: {
    cellX: 2,
    cellZ: 3,
    kind: 'surface',
    x: DART_X,
    z: DART_Z
  }
};

test('Evidence Playthrough: Novagen advert destruction, Restoration and Escape refusals', async ({
  page
}, testInfo) => {
  test.setTimeout(15 * 60_000);
  const setup = await startFrom(page, ADVERT_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'advert-and-endings',
      setup,
      title: 'Evidence: Novagen advert destruction, Restoration and Escape'
    },
    async ({ chapter }) => {
      await chapter.step(
        ADVERT_AND_ENDINGS.refuseWithoutNovadrive,
        async () => {
          await leaveCraft(page);
          await boardCraftAt(page, SHIP_SLOT, SHIP_X, SHIP_Z, true);
          await waitForBenson(page, 'NOVADRIVE REQUIRED', 45);
          expect((await readState(page)).ending).toBe('activePlay');
          await leaveCraft(page);
        }
      );

      await chapter.step(ADVERT_AND_ENDINGS.destroyAdvert, async () => {
        await boardCraftAt(page, DART_SLOT, DART_X, DART_Z, true);
        await shootSurfaceSite(page, 2, 3, { allowHostile: true });
        await waitForBenson(page, 'THE AUTHORS ADVERT', 60);
        await waitForBenson(page, 'TOUGH FROM NOW ON', 60);
        await waitForBenson(page, 'PALYAR SHIP ATTACKING', 60);
        // Step out on foot so the pursuing attacker knocks the player down without destroying the Dart.
        await leaveCraft(page);
        await expect
          .poll(async () => (await readState(page)).attacker, {
            timeout: 120_000
          })
          .toBe(false);
      });

      await chapter.step(
        ADVERT_AND_ENDINGS.refuseWithBrokenAdvert,
        async () => {
          await walkTo(page, NOVADRIVE_X, NOVADRIVE_Z, {
            onSurface: true,
            run: true,
            tolerance: 220
          });
          await pressUntil(
            page,
            'KeyT',
            async () =>
              (await readState(page)).carried.includes(NOVADRIVE_SLOT),
            'take Novadrive (slot 25)'
          );
          await boardCraftAt(page, SHIP_SLOT, SHIP_X, SHIP_Z, true);
          await waitForBenson(page, 'PRESS Y TO LAUNCH', 45);
          await page.keyboard.press('KeyY');
          await waitForBenson(page, 'FIX HIS ADVERT', 45);
          expect((await readState(page)).ending).toBe('activePlay');
          await leaveCraft(page);
        }
      );

      await chapter.step(
        ADVERT_AND_ENDINGS.restoreAdvertAndEscape,
        async () => {
          await walkTo(page, RESTORATION_X, RESTORATION_Z, {
            onSurface: true,
            run: true,
            tolerance: 220
          });
          await pressUntil(
            page,
            'KeyT',
            async () =>
              (await readState(page)).carried.includes(RESTORATION_SLOT),
            'take Restoration (slot 24)'
          );
          await boardCraftAt(page, DART_SLOT, DART_X, DART_Z, true);
          await shootSurfaceSite(page, 2, 3, { allowHostile: true });
          // Wait 1.5 s of simulation time so the 0.8 s restoration projectile finishes its flight
          // and clears block 50's destroyed bit even on slow 4–6 FPS runners.
          await waitForSimSeconds(page, 1.5);
          await leaveCraft(page);
          await boardCraftAt(page, SHIP_SLOT, SHIP_X, SHIP_Z, true);
          await waitForBenson(page, 'PRESS Y TO LAUNCH', 45);
          await page.keyboard.press('KeyY');
          await waitForBenson(page, 'CONGRATULATIONS', 60);
          await expect
            .poll(async () => (await readState(page)).ending, {
              timeout: 60_000
            })
            .toBe('escape 255');
        }
      );
    }
  );
});
