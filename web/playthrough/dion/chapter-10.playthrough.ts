import { expect, test, type Page } from '@playwright/test';

import { Chapter } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import {
  approachAndReboard,
  crossTo,
  exitAndReboard,
  expectLandedIn,
  flyTo,
  launch
} from './flight.ts';
import {
  DION_BODY,
  POWER_GEN,
  POWER_GEN_OUTSIDE,
  structureAt,
  world,
  type Place
} from './places.ts';
import { CHAPTER_10 as STEP } from './route.ts';
import {
  attribute,
  awaitMessage,
  carried,
  drop,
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
/// `18:5E`) on the *Blow it up*-reachable pre-win branch (`flag $16` clear, `flag $0A` clear,
/// `50,959,575.00` credits, with `TIMED DETONATOR` and all six `EXPLOSIVE`s carried) back to
/// `DION NORTH` (Body offset 16, group 27) to destroy all six `BIL'S MINE SITE`s (`27:$34`,
/// `27:$53`, `27:$62`, `27:$45`, `27:$46`, `27:$26`), escaping Bil's hostile pursuit into space
/// after the 2nd (and 3rd–5th) mine sites, and reaching the *Blow it up* game-won ending
/// (Script `$7A`, `flag $11` and universal win `flag $16`). ACAR Part 1's published route takes
/// `PULVIN ORE` in Chapter 4 — which already sets universal win `flag $16` (`flags[22]`) via
/// `$75F0A`, permanently suppressing Bil's pursuit (`$523E8`) and causing Script `$7A` (`$76094`)
/// to print `NOT MUCH POINT REALLY - YOU'VE WON ALREADY` — so this chapter starts from the
/// pre-win branch rather than where Chapter 9 ends.

const EAGLE = 3;

/// Charge 4 gives outdoor `regionBlast` within `gap < 256` (`$10 << 4`) of `detail-024bcc` and a
/// `1,024`-unit `blastRadius` (`$40 << 4`). Detonation safety relies on the Eagle's landing point
/// (`landLocal.x = 1800`, ~1,250 units from `dropLocal.x = 550`) being outside that `1,024`-unit
/// blast radius; the fuse is sized from the measured walk-in time plus 35 s to give time to walk
/// back and board before detonation without waiting on an oversized fuse.
const CHARGE = 4;
const MIN_FUSE_SECONDS = 45;
const MAX_FUSE_SECONDS = 595;
const SAFE_ALTITUDE = 1500;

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
  await drop(page, 'EXPLOSIVE-ARMED!');
  await approachAndReboard(page, site, landing.at);
  // Climb clear of the charge-4 blast radius (1,024 units) and hover while waiting for detonation.
  // Climb steeply near the mine buildings. At full throttle the EAGLE can
  // hit a building on the second frame and leave the player on foot.
  await takeOff(page, SAFE_ALTITUDE, 'Digit4');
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
  } else {
    expect(
      await number(page, 'hostile-craft'),
      `no hostile pursuit after ${spec.label}`
    ).toBe(0);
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
  expect(setup.flags[10], 'candidate flag clear at start (flag 10)').toBe(
    false
  );
  expect(setup.flags[17], 'Blow it up win clear at start (flag 17)').toBe(
    false
  );
  expect(setup.flags[22], 'universal win clear at start (flag 22)').toBe(false);
  expect(setup.cash, '50,959,575.00 credits carried into Chapter 10').toBe(
    START_CASH
  );
  const stack = await carried(page);
  expect(stack, '10/10 carried slots filled').toHaveLength(10);
  expect(stack, 'TIMED DETONATOR carried').toContain('TIMED DETONATOR');
  expect(
    stack.filter(name => name === 'EXPLOSIVE'),
    'all 6 EXPLOSIVEs carried'
  ).toHaveLength(6);
  expect(stack, 'JULES TROPHY carried').toContain('JULES TROPHY');
  expect(stack, 'POWERGLOVE carried').toContain('POWERGLOVE');
  expect(stack, 'KEY - EAGLE 9SE carried').toContain('KEY - EAGLE 9SE');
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
    chapter.note(
      'solution error (ACAR Part 1): taking PULVIN ORE in Chapter 4 already sets universal win flag $16 (flags[22]) via $75F0A, which suppresses Bil’s hostile pursuit ($523E8) and makes Script $7A ($76094) print "NOT MUCH POINT REALLY - YOU\'VE WON ALREADY"; Chapter 10 therefore starts from the pre-win branch (without Chapters 3–4’s election/Pulvin win or Chapter 5’s 250M deal) so steps 10.2–10.5 can run'
    );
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
    chapter.note(
      'verifies Script $7A’s State Hero branch (flag $0A clear: "MERCENARY DECLARED STATE HERO" / "MERCENARY WINS FREEDOM OF GAMMA SYSTEM") rather than the candidate branch ($75F84), because ACAR’s candidate registration is omitted from the pre-win start'
    );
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
