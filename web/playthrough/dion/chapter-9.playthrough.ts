import { expect, test, type Page } from '@playwright/test';

import { Chapter } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { crossTo, expectLandedIn, flyTo, launch, reboard } from './flight.ts';
import {
  residentAt,
  structureAt,
  world,
  type Place,
  type Structure
} from './places.ts';
import { CHAPTER_9 as STEP } from './route.ts';
import { attribute, carried, head, pressUntil } from './session.ts';
import { startFrom } from './starts.ts';
import { face, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 9 of ACAR's solution: from DION NORTH 02-05 (`COMPANY STORE`, `27:52`), where
/// Chapter 8 ends with 9/10 carried objects and 300,959,575.00 credits, across space back to
/// ERIS (offset 44), to `ERIS POWER GENERATION` (`ERIS CAPITAL CITY 14-05`, `18:5E`,
/// `structure-013464`, `scale=3,3`), and through its keyless south door (slot 596) into
/// indoor region 0 to Take `TIMED DETONATOR` (slot 145, free Take `association: 1`), filling
/// the 10th carried slot with cash unchanged.

const ERIS_BODY = 44;
const BUS_PASS = 103;
const TAXICARD = 104;
const ACME_UNIVERSAL = 135;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON_LOCATOR = 41;
const POWERGLOVE = 157;
const CANDIDATES_LOG = 89;
const PULVIN_ORE = 127;
const EXPLOSIVE_3 = 77;
const EXPLOSIVE_4 = 76;
const EXPLOSIVE_5 = 78;
const EXPLOSIVE_6 = 79;
const EXPLOSIVE_1 = 81;
const EXPLOSIVE_2 = 75;
const JULES_TROPHY = 129;
const TIMED_DETONATOR = 145;
const EAGLE = 3;

/// COMPANY STORE, DION NORTH 02-05 (`27:52`, `structure-013d42`, scales `[2, 3]`), where
/// Chapter 8 ends.
const STORE_02_05: Place = { cell: 0x52, floor: 0, group: 27 };
/// South doorway outside keyless door 596 (`x=[2061,2139], z=[960,990]`, exterior region 16
/// `x=[2000,2200], z=[-600,960]`).
const STORE_OUTSIDE: Point = { x: 2100, z: 700 };

/// ERIS POWER GENERATION, ERIS CAPITAL CITY 14-05 (`18:5E`, `structure-013464`, `scale=3,3`).
const POWER_GEN: Place = { cell: 0x5e, floor: 0, group: 18 };
/// South doorway outside keyless door 596 (`x=[2201,2389], z=[-600,-540]`, exterior region 6
/// `x=[1200,2850], z=[-3000,-600]`).
const POWER_GEN_OUTSIDE: Point = { x: 2295, z: -750 };

const LAND_OUT = 1500;
const REACH = 90;

/// 12-digit BCD credit amount in hundredths (`030095957500` = `300,959,575.00`):
/// Chapter 7's 301,005,400.00 minus Chapter 8's 5,625.00 + 2,700.00 + 37,500.00.
const START_CASH = 30_095_957_500n;

/// Each flight's deadline, within the chapter's hour, with time over for the walks and ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

const exitAndReboard = async (
  page: Page,
  building: Structure,
  outside: Point,
  eagleAt: Point,
  buildingLabel: string
): Promise<void> => {
  // Use the default 30-unit waypoint radius so narrow 78-unit doors (`structure-013d42`) are
  // entered square on rather than clipping a jamb.
  await walkThrough(page, building, outside, `outside ${buildingLabel}`);
  // Route around the building through its exterior regions before approaching the Eagle to board.
  await walkThrough(
    page,
    building,
    {
      x: eagleAt.x - building.origin.x,
      z: eagleAt.z - building.origin.z
    },
    'towards the Eagle',
    500
  );
  await reboard(page, eagleAt, { x: 400, z: 0 });
};

test('Chapter 9: DION to ERIS, the timed detonator', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
      // Drop BUS PASS (as Chapter 1 step 1.1 does), plus TAXICARD and ACME UNIVERSAL on METIS,
      // matching Chapter 8's setup so the 10-slot carried stack holds 9 objects entering Chapter 9.
      { action: 'rotate', slot: BUS_PASS },
      { action: 'drop' },
      { action: 'rotate', slot: TAXICARD },
      { action: 'drop' },
      { action: 'rotate', slot: ACME_UNIVERSAL },
      { action: 'drop' },
      { action: 'take', slot: KEY_EAGLE },
      { action: 'take', slot: A_TO_Z },
      { action: 'take', slot: RED_BEACON_LOCATOR },
      { action: 'take', slot: POWERGLOVE },
      { action: 'place', slot: CANDIDATES_LOG },
      { action: 'take', slot: CANDIDATES_LOG },
      { action: 'activate' },
      { action: 'register', name: 'ACAR' },
      { action: 'settle' },
      { action: 'place', slot: PULVIN_ORE },
      { action: 'take', slot: PULVIN_ORE },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_3 },
      { action: 'cell', x: 15, z: 15 },
      { action: 'fetch', slot: EAGLE },
      { action: 'region', region: 17 },
      { action: 'walk', heading: 0, into: 2 },
      {
        action: 'answer',
        key: 'KeyY',
        prompt: "IF IT'S A DEAL - JUST SAY YES? - (OK?)"
      },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_3 },
      { action: 'take', slot: EXPLOSIVE_3 },
      { action: 'settle' },
      // Drop RED BEACON LOCATOR, CANDIDATE'S LOG, PULVIN ORE and A TO Z COMPUTER on ERIS once
      // Chapters 2–5 are done.
      { action: 'rotate', slot: RED_BEACON_LOCATOR },
      { action: 'drop' },
      { action: 'rotate', slot: CANDIDATES_LOG },
      { action: 'drop' },
      { action: 'rotate', slot: PULVIN_ORE },
      { action: 'drop' },
      { action: 'rotate', slot: A_TO_Z },
      { action: 'drop' },
      // Take EXPLOSIVE 4 on CLOTHO and EXPLOSIVEs 5 and 6 on GAEA.
      { action: 'place', slot: EXPLOSIVE_4 },
      { action: 'take', slot: EXPLOSIVE_4 },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_5 },
      { action: 'take', slot: EXPLOSIVE_5 },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_6 },
      { action: 'take', slot: EXPLOSIVE_6 },
      { action: 'settle' },
      // Buy EXPLOSIVE 1 (2:E9, 5,625.00) and EXPLOSIVE 2 (27:25, 2,700.00) on DION.
      { action: 'place', slot: EXPLOSIVE_1 },
      { action: 'take', slot: EXPLOSIVE_1 },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_2 },
      { action: 'take', slot: EXPLOSIVE_2 },
      { action: 'settle' },
      // Park the Eagle outside COMPANY STORE at DION NORTH 02-05's centre and stand at
      // JULES TROPHY inside COMPANY STORE with it purchased (37,500.00), as Chapter 8 ends.
      { action: 'place', slot: JULES_TROPHY },
      { action: 'cell', x: 2, z: 5 },
      { action: 'fetch', slot: EAGLE },
      { action: 'place', slot: JULES_TROPHY },
      { action: 'take', slot: JULES_TROPHY },
      { action: 'settle' }
    ],
    assumes: [
      'the BUS PASS (as Chapter 1 step 1.1 does), TAXICARD and ACME UNIVERSAL dropped on METIS at the start, and the RED BEACON LOCATOR, CANDIDATE’S LOG, PULVIN ORE and A TO Z COMPUTER dropped on ERIS after MINERAL TRADING, so the 10-slot carried stack holds 9 objects entering Chapter 9 (leaving 1 free slot for the TIMED DETONATOR)',
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
      'the PULVIN ORE taken on DAMOCLES, having won the election on Bil’s default, as Chapter 4 ends',
      'MINERAL TRADING’s $9D offer of 250,000,000.00 credits accepted and EXPLOSIVE 3 (slot 77) purchased for 3,600.00 credits (301,005,400.00 credits remaining), as Chapter 5 ends',
      'EXPLOSIVE 4 (slot 76) taken on CLOTHO and EXPLOSIVEs 5 and 6 (slots 78 and 79) taken on GAEA, as Chapters 6 and 7 do',
      'EXPLOSIVE 1 (slot 81, 5,625.00), EXPLOSIVE 2 (slot 75, 2,700.00) and JULES TROPHY (slot 129, 37,500.00) purchased on DION (300,959,575.00 credits remaining), with the Eagle 9SE parked outside COMPANY STORE at the centre of DION NORTH 02-05 (the console’s goto 2 5 and fetch object) and standing at JULES TROPHY inside COMPANY STORE with it taken, as Chapter 8 ends'
    ]
  });
  expect(setup.flags[9], 'election finished (flag 9)').toBe(true);
  expect(setup.flags[10], 'candidate flag cleared on win (flag 10)').toBe(
    false
  );
  expect(setup.flags[21], 'Pulvin ore found (flag 21)').toBe(true);
  expect(setup.flags[22], 'Bil left the election (flag 22)').toBe(true);
  expect(setup.cash, '300,959,575.00 credits carried out of Chapter 8').toBe(
    '030095957500'
  );
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-9',
    'Eris: the timed detonator',
    setup
  );

  await chapter.step(STEP.detonator, async () => {
    const store0205 = await structureAt(page, STORE_02_05);
    await exitAndReboard(
      page,
      store0205,
      STORE_OUTSIDE,
      setup.fetched[EAGLE]!,
      'COMPANY STORE (02-05)'
    );
    await launch(page);
    await crossTo(page, ERIS_BODY, CROSSING_SECONDS, true);
    const powerGen = await structureAt(page, POWER_GEN);
    const landing = await flyTo(
      page,
      world(powerGen, { x: POWER_GEN_OUTSIDE.x, z: -LAND_OUT }),
      'ERIS POWER GENERATION, Eris Capital City 14-05',
      SURFACE_SECONDS
    );
    await expectLandedIn(
      page,
      ERIS_BODY,
      POWER_GEN.cell,
      landing,
      'ERIS POWER GENERATION'
    );
    const detonator = await residentAt(page, TIMED_DETONATOR);
    await walkThrough(
      page,
      powerGen,
      POWER_GEN_OUTSIDE,
      'outside ERIS POWER GENERATION',
      60
    );
    await walkThrough(
      page,
      powerGen,
      {
        x: detonator.x - REACH - powerGen.origin.x,
        z: detonator.z - powerGen.origin.z
      },
      'TIMED DETONATOR inside ERIS POWER GENERATION'
    );
    const cashBefore = BigInt(await attribute(page, 'cash'));
    expect(
      cashBefore,
      '300,959,575.00 credits carried into ERIS POWER GENERATION'
    ).toBe(START_CASH);
    await face(page, detonator);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === 'TIMED DETONATOR',
      'Take TIMED DETONATOR'
    );
    // TIMED DETONATOR is unique on the carried stack and now at the head, so `carried()` visits
    // every slot once and counts all six duplicate `EXPLOSIVE` labels.
    const stack = await carried(page);
    expect(stack, '10/10 carried slots filled').toHaveLength(10);
    expect(stack, 'TIMED DETONATOR carried').toContain('TIMED DETONATOR');
    expect(
      stack.filter(name => name === 'EXPLOSIVE'),
      'all 6 EXPLOSIVEs remain carried'
    ).toHaveLength(6);
    expect(stack, 'JULES TROPHY remains carried').toContain('JULES TROPHY');
    expect(stack, 'POWERGLOVE remains carried').toContain('POWERGLOVE');
    expect(stack, 'KEY - EAGLE 9SE remains carried').toContain(
      'KEY - EAGLE 9SE'
    );
    expect(
      BigInt(await attribute(page, 'cash')),
      'free Take of TIMED DETONATOR leaves cash unchanged'
    ).toBe(START_CASH);
  });

  await chapter.finish();
});
