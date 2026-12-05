import { expect, test, type Page } from '@playwright/test';

import { Chapter } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import {
  crossTo,
  exitAndReboard,
  expectLandedIn,
  flyTo,
  launch,
  reboard
} from './flight.ts';
import { structureAt, world, type Place } from './places.ts';
import { CHAPTER_10 as STEP } from './route.ts';
import {
  attribute,
  awaitMessage,
  head,
  listenToMessages,
  number,
  pressUntil,
  rotateTo
} from './session.ts';
import {
  CHAPTER_10_START_ACTIONS,
  CHAPTER_10_START_ASSUMES,
  startFrom
} from './starts.ts';
import { takeOff, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 10 of ACAR's solution: from `ERIS POWER GENERATION` (`ERIS CAPITAL CITY 14-05`,
/// `18:5E`), where Chapter 9 ends with `TIMED DETONATOR` (slot 145) and all six `EXPLOSIVE`s
/// carried, back to `DION NORTH` (Body offset 16, group 27) to destroy all six `BIL'S MINE SITE`s
/// (`27:$34`, `27:$53`, `27:$62`, `27:$45`, `27:$46`, `27:$26`), escaping Bil's hostile pursuit
/// into space after the 2nd (and 3rd–5th) mine sites, and reaching the *Blow it up* game-won
/// ending (Script `$7A`, `flag $11` and universal win `flag $16`).

const DION_BODY = 16;
const EAGLE = 3;

/// ERIS POWER GENERATION, ERIS CAPITAL CITY 14-05 (`18:5E`, `structure-013464`, `scale=3,3`),
/// where Chapter 9 ends.
const POWER_GEN: Place = { cell: 0x5e, floor: 0, group: 18 };
/// South doorway outside keyless door 596 (`x=[2201,2389], z=[-600,-540]`, exterior region 6
/// `x=[1200,2850], z=[-3000,-600]`).
const POWER_GEN_OUTSIDE: Point = { x: 2295, z: -750 };

/// Charge 4 gives outdoor `regionBlast` within `gap < 256` (`$10 << 4`) of `detail-024bcc` and a
/// `1,024`-unit `blastRadius` (`$40 << 4`). The fuse is sized from the measured game-clock time of
/// the walk in to the mine site plus 35 s for boarding, takeoff, and climbing clear of
/// `blastRadius`, so the player is always airborne before detonation and Bil's pursuit without
/// waiting on an oversized fuse.
const CHARGE = 4;
const MIN_FUSE_SECONDS = 45;
const MAX_FUSE_SECONDS = 595;
const SAFE_ALTITUDE = 1500;
const APPROACH_EAGLE_RADIUS = 500;
const EAGLE_BOARDING_OFFSET: Point = { x: 400, z: 0 };

const fuseForWalkIn = (walkInSeconds: number): number =>
  Math.min(
    MAX_FUSE_SECONDS,
    Math.max(MIN_FUSE_SECONDS, Math.ceil((walkInSeconds + 35) / 5) * 5)
  );

/// Opening `51,009,000.00` minus `EXPLOSIVE 3` (`3,600.00`), `EXPLOSIVE 1` (`5,625.00`),
/// `EXPLOSIVE 2` (`2,700.00`), and `JULES TROPHY` (`37,500.00`).
const START_CASH = '005095957500';

const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

interface MineSiteSpec {
  /// Structure-local outdoor drop point in the east exterior region (`x=[450,32767]`), 100 units
  /// east of `detail-024bcc`'s `x=450` edge (`gap = 100 < 256` at charge 4).
  readonly dropLocal: Point;
  readonly label: string;
  /// Structure-local landing target east of the mine headframe, well clear of `blastRadius`.
  readonly landLocal: Point;
  readonly place: Place;
}

/// The six `DION NORTH` mine sites (`structure-01a3b0` / `detail-024bcc`, group 27).
/// Sites 1 and 6 use `scale=-3,-3` (`detail-024bcc` at `z=[-1350,-150]`); sites 2–5 use
/// `scale=3,3` (`detail-024bcc` at `z=[150,1350]`).
const MINE_SITES: readonly MineSiteSpec[] = [
  {
    dropLocal: { x: 550, z: -500 },
    label: "BIL'S MINE SITE NO 1 (27:34)",
    landLocal: { x: 1800, z: -500 },
    place: { cell: 0x34, floor: 0, group: 27 }
  },
  {
    dropLocal: { x: 550, z: 500 },
    label: "BIL'S MINE SITE NO 2 (27:53)",
    landLocal: { x: 1800, z: 500 },
    place: { cell: 0x53, floor: 0, group: 27 }
  },
  {
    dropLocal: { x: 550, z: 500 },
    label: "BIL'S MINE SITE NO 3 (27:62)",
    landLocal: { x: 1800, z: 500 },
    place: { cell: 0x62, floor: 0, group: 27 }
  },
  {
    dropLocal: { x: 550, z: 500 },
    label: "BIL'S MINE SITE NO 4 (27:45)",
    landLocal: { x: 1800, z: 500 },
    place: { cell: 0x45, floor: 0, group: 27 }
  },
  {
    dropLocal: { x: 550, z: 500 },
    label: "BIL'S MINE SITE NO 5 (27:46)",
    landLocal: { x: 1800, z: 500 },
    place: { cell: 0x46, floor: 0, group: 27 }
  },
  {
    dropLocal: { x: 550, z: -500 },
    label: "BIL'S MINE SITE NO 6 (27:26)",
    landLocal: { x: 1800, z: -500 },
    place: { cell: 0x26, floor: 0, group: 27 }
  }
];

/// Ensure `TIMED DETONATOR` is open on the centre panel, set charge `CHARGE`, and raise the fuse
/// to at least `fuseSeconds`.
const configureDetonator = async (
  page: Page,
  fuseSeconds: number
): Promise<void> => {
  const centre = page.locator(
    '#dion-panel-controls [data-panel-control=centre]'
  );
  if (!(await centre.isVisible())) {
    await rotateTo(page, 'TIMED DETONATOR');
    await page.keyboard.press('NumpadEnter');
    await expect(centre).toBeVisible({ timeout: 10_000 });
  }
  if ((await number(page, 'detonator-charge')) !== CHARGE) {
    await pressUntil(
      page,
      `Numpad${CHARGE}`,
      async () => (await number(page, 'detonator-charge')) === CHARGE,
      `Set detonator charge ${CHARGE}`
    );
  }
  const current = await number(page, 'detonator-fuse');
  if (current < fuseSeconds) {
    const steps = Math.ceil((fuseSeconds - current) / 5);
    for (let i = 0; i < steps; i += 1) {
      await page.keyboard.press('NumpadAdd');
    }
  }
  while ((await number(page, 'detonator-fuse')) < fuseSeconds) {
    const before = await number(page, 'detonator-fuse');
    await pressUntil(
      page,
      'NumpadAdd',
      async () => (await number(page, 'detonator-fuse')) > before,
      'Increase detonator fuse'
    );
  }
};

/// Fly to a mine site, plant an armed `EXPLOSIVE` beside `detail-024bcc`, reboard and climb clear
/// of `blastRadius`, and wait for `mine-sites-remaining` to reach `expectedRemaining` (plus Bil's
/// hostile pursuit when `expectPursuit` is true). Leaves the player airborne in the Eagle.
const destroyMineSite = async (
  page: Page,
  spec: MineSiteSpec,
  expectedRemaining: number,
  expectPursuit: boolean
): Promise<void> => {
  const site = await structureAt(page, spec.place);
  const landing = await flyTo(
    page,
    world(site, spec.landLocal),
    spec.label,
    SURFACE_SECONDS
  );
  await expectLandedIn(page, DION_BODY, spec.place.cell, landing, spec.label);
  const clockBeforeWalk = await number(page, 'clock');
  await walkThrough(page, site, spec.dropLocal, `beside ${spec.label}`, 50);
  const walkInSeconds = Math.max(
    0,
    (await number(page, 'clock')) - clockBeforeWalk
  );
  const fuseSeconds = fuseForWalkIn(walkInSeconds);
  await configureDetonator(page, fuseSeconds);
  await rotateTo(page, 'EXPLOSIVE');
  await pressUntil(
    page,
    'NumpadMultiply',
    async () => (await attribute(page, 'detonator-armed')) === 'true',
    `Arm EXPLOSIVE at ${spec.label}`
  );
  await pressUntil(
    page,
    'KeyD',
    async () => (await head(page)) !== 'EXPLOSIVE-ARMED!',
    `Drop armed EXPLOSIVE at ${spec.label}`
  );
  await walkThrough(
    page,
    site,
    {
      x: landing.at.x - site.origin.x,
      z: landing.at.z - site.origin.z
    },
    'towards the Eagle',
    APPROACH_EAGLE_RADIUS
  );
  await reboard(page, landing.at, EAGLE_BOARDING_OFFSET);
  await takeOff(page);
  // Climb clear of the charge-4 blast radius (1,024 units) and hover while waiting for detonation.
  await page.keyboard.down('ArrowDown');
  try {
    await expect
      .poll(async () => (await number(page, 'y')) > SAFE_ALTITUDE, {
        intervals: [250],
        timeout: 20_000
      })
      .toBe(true);
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  await page.keyboard.press('Space');
  await expect
    .poll(async () => number(page, 'mine-sites-remaining'), {
      intervals: [250],
      timeout: (fuseSeconds + 90) * 1000
    })
    .toBe(expectedRemaining);
  expect(await attribute(page, 'dead'), `alive after ${spec.label}`).toBe(
    'false'
  );
  if (expectPursuit) {
    await expect
      .poll(async () => number(page, 'hostile-craft'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBeGreaterThan(0);
  }
};

test('Chapter 10: DION NORTH, the six mine sites and Blow it up ending', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: CHAPTER_10_START_ACTIONS,
    assumes: CHAPTER_10_START_ASSUMES
  });
  expect(setup.flags[17], 'Blow it up win clear at start (flag 17)').toBe(
    false
  );
  expect(setup.flags[22], 'universal win clear at start (flag 22)').toBe(false);
  expect(setup.cash, '50,959,575.00 credits carried into Chapter 10').toBe(
    START_CASH
  );
  expect(await number(page, 'mine-sites-remaining')).toBe(6);
  expect(await attribute(page, 'won')).toBe('false');
  expect(await attribute(page, 'blow-it-up-won')).toBe('false');
  expect(await attribute(page, 'dead')).toBe('false');

  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-10',
    'Dion North: the six mine sites',
    setup
  );

  await chapter.step(STEP.firstTwo, async () => {
    const powerGen = await structureAt(page, POWER_GEN);
    await exitAndReboard(
      page,
      powerGen,
      POWER_GEN_OUTSIDE,
      setup.fetched[EAGLE]!,
      'ERIS POWER GENERATION'
    );
    await launch(page);
    await crossTo(page, DION_BODY, CROSSING_SECONDS, true);
    await destroyMineSite(page, MINE_SITES[0]!, 5, false);
    await destroyMineSite(page, MINE_SITES[1]!, 4, true);
    await awaitMessage(page, "BIL'S EQUIPMENT UNDER SIEGE!", 15_000);
    expect(await number(page, 'mine-sites-remaining')).toBe(4);
    expect(await number(page, 'hostile-craft')).toBeGreaterThan(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.escape, async () => {
    await launch(page);
    expect(await attribute(page, 'playback')).toBe('space');
    expect(await number(page, 'hostile-craft')).toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.remainingFour, async () => {
    // Mine sites 3, 4 and 5 each re-trigger Bil's hostile pursuit; launch to space after each
    // to leave the pursuit behind before returning for the next site.
    for (const [index, remaining] of [
      [2, 3],
      [3, 2],
      [4, 1]
    ] as const) {
      await crossTo(page, DION_BODY, CROSSING_SECONDS, true);
      await destroyMineSite(page, MINE_SITES[index]!, remaining, true);
      await launch(page);
      expect(await number(page, 'hostile-craft')).toBe(0);
      expect(await attribute(page, 'dead')).toBe('false');
    }
    await crossTo(page, DION_BODY, CROSSING_SECONDS, true);
    await destroyMineSite(page, MINE_SITES[5]!, 0, false);
    expect(await number(page, 'mine-sites-remaining')).toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.won, async () => {
    await expect
      .poll(async () => attribute(page, 'won'), {
        intervals: [250],
        timeout: 60_000
      })
      .toBe('true');
    expect(await number(page, 'hostile-craft')).toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.blowItUp, async () => {
    expect(await attribute(page, 'blow-it-up-won')).toBe('true');
    await awaitMessage(page, "NEWSFLASH - BOMBS BLAST BIL'S PLANS", 30_000);
    await awaitMessage(
      page,
      'DION NORTH MINING EQUIPMENT TOTALLY DESTROYED',
      30_000
    );
    await awaitMessage(page, 'MERCENARY DECLARED STATE HERO', 60_000);
    await awaitMessage(page, 'MERCENARY WINS FREEDOM OF GAMMA SYSTEM', 60_000);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.finish();
});
