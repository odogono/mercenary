import { expect, test } from '@playwright/test';

import { shootSurfaceSite } from './flight.ts';
import { CELL_SIZE, siteFiringPosition } from './planner.ts';
import { COMBAT_AND_SITES } from './route.ts';
import { recordRun } from './run.ts';
import { readState, waitForBenson } from './session.ts';
import { startFrom, type TargStart } from './starts.ts';
import { boardCraftAt, leaveCraft } from './steering.ts';

/// Evidence Playthrough: Palyar & Mechanoid site destruction, Palyar 500,000 CR gratitude bounty,
/// hostile craft combat encounter, and the annoyed-commander Escape variant (#1218).

const SHIP_SLOT = 7;
const SHIP_X = 7 * CELL_SIZE + 32_768;
const SHIP_Z = 9 * CELL_SIZE + 39_000;

const COMBAT_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and boarded at surface cell 03-08 (Novabill)',
    '104 other Mechanoid sites already destroyed via real fire() calls so Novabill is the 105th',
    'carrying Pass (46) so Palyar gratitude pays 500,000 CR, plus Novadrive (25) for Escape',
    'Interstellar Ship (slot 7) parked on surface cell 07-09 clear of the site window'
  ],
  board: 1,
  carried: [46, 25],
  destroyMechanoidSites: {
    count: 104,
    excludeCells: [131]
  },
  parkOnSurface: [
    { cellX: 7, cellZ: 9, slot: SHIP_SLOT, x: SHIP_X, z: SHIP_Z }
  ],
  place: {
    cellX: 3,
    cellZ: 8,
    kind: 'surface',
    ...siteFiringPosition(3, 8)
  }
};

test('Evidence Playthrough: site bounties, hostile combat and annoyed-commander Escape', async ({
  page
}, testInfo) => {
  test.setTimeout(15 * 60_000);
  const setup = await startFrom(page, COMBAT_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'combat-and-sites',
      setup,
      title: 'Evidence: site bounties, hostile craft combat and annoyed Escape'
    },
    async ({ chapter }) => {
      await chapter.step(COMBAT_AND_SITES.novabillAndBounty, async () => {
        const creditsBefore = (await readState(page)).credits;
        await shootSurfaceSite(page, 3, 8, { allowHostile: true });
        await waitForBenson(page, '500000 CREDITS PAID', 60);
        await expect
          .poll(async () => (await readState(page)).credits, {
            timeout: 15_000
          })
          .toBe(creditsBefore + 500_000);
      });

      await chapter.step(COMBAT_AND_SITES.palyarSiteAndAttacker, async () => {
        await shootSurfaceSite(page, 7, 9, { allowHostile: true });
        await waitForBenson(page, 'PALYAR SHIP ATTACKING', 45);
        await expect
          .poll(async () => (await readState(page)).attacker, {
            timeout: 15_000
          })
          .toBe(true);
      });

      await chapter.step(COMBAT_AND_SITES.hostileEncounter, async () => {
        // Remain aboard the Dart while the hostile craft closes in and fires its inbound shot.
        // Exact match distinguishes `SHIP DESTROYED` from `ENEMY SHIP DESTROYED`.
        await waitForBenson(page, 'SHIP DESTROYED', 120, { exact: true });
        await expect
          .poll(
            async () => {
              const s = await readState(page);
              return !s.attacker && s.ending === 'activePlay';
            },
            { timeout: 30_000 }
          )
          .toBe(true);
        await leaveCraft(page);
      });

      await chapter.step(COMBAT_AND_SITES.annoyedCommanderEscape, async () => {
        await boardCraftAt(page, SHIP_SLOT, SHIP_X, SHIP_Z, true);
        await waitForBenson(page, 'PRESS Y TO LAUNCH', 45);
        await page.keyboard.press('KeyY');
        await waitForBenson(page, 'IS PLEASED YOU,VE GONE', 60);
        await expect
          .poll(async () => (await readState(page)).ending, {
            timeout: 60_000
          })
          .toBe('escape 255');
      });
    }
  );
});
