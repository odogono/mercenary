import { expect, test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { crossTo, flyTo, launch, reboard, standsIn } from './flight.ts';
import { residentAt, structureAt, world, type Place } from './places.ts';
import { CHAPTER_6 as STEP } from './route.ts';
import {
  attribute,
  carried,
  head,
  number,
  pressUntil,
  rotateTo
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 6 of ACAR's solution: from ERIS Capital City 15-15 (`MINERAL TRADING`), where
/// Chapter 5 ends, across ~1.02M units of space to CLOTHO (offset 24, clearing neighbours DION,
/// ATROPOS and LACHESIS), to `CLOTHO NEW TOWN` cell `01-01` (`PCB POWERGEN`, `50:11`), and
/// through its keyless north door (slot 596) into indoor region 22 to Take `EXPLOSIVE` 4
/// (slot 76, `$4C`, free Take `association: 1`).

const CLOTHO = 24;
const BUS_PASS = 103;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON_LOCATOR = 41;
const POWERGLOVE = 157;
const CANDIDATES_LOG = 89;
const PULVIN_ORE = 127;
const EXPLOSIVE_3 = 77;
const EXPLOSIVE_4 = 76;
const EAGLE = 3;

/// MINERAL TRADING, Capital City 15-15 (`18:FF`, Trading Post `0x52`), where Chapter 5 ends.
const TRADING: Place = { cell: 0xff, floor: 0, group: 18 };
/// South of MINERAL TRADING's front wall (`z = 600`), so the walk to the Eagle parked at cell
/// 15-15's centre stays in open exterior region 10 (`z >= 600`).
const TRADING_OUTSIDE: Point = { x: -2100, z: 700 };

/// PCB POWERGEN, CLOTHO NEW TOWN 01-01 (`50:11`, `structure-013464`).
const POWERGEN: Place = { cell: 0x11, floor: 0, group: 50 };
/// North doorway outside keyless door 596 (`x=[-2389,-2201], z=[540,600]`, exterior region 7
/// `x=[-2850,-1200], z=[600,3000]`).
const LAND_OUT = 1500;
const POWERGEN_OUTSIDE: Point = { x: -2295, z: 750 };
/// Stand this far east (+X) of EXPLOSIVE 76 and face west to Take it, keeping clear of CHAIR 244
/// which stands 131 units south of EXPLOSIVE 76 in the same room.
const REACH = 90;

/// Each flight's deadline, within the chapter's hour, with time over for the walks and ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

test('Chapter 6: ERIS to CLOTHO, PCB Powergen and Explosive 4', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
      // Drop the BUS PASS as Chapter 1 step 1.1 does, freeing the 10th carried slot for
      // EXPLOSIVE 4 without hitting the 10-object carried-stack capacity.
      { action: 'rotate', slot: BUS_PASS },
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
      // Park the Eagle outside MINERAL TRADING at cell 15-15's centre, walk north through door 596
      // to trigger `$9D` and accept the 250,000,000.00 credit Pulvin ore rights offer, then stand
      // at EXPLOSIVE 77 inside region 9 and purchase it for 3,375.00 credits (leaving
      // 301,005,625.00 credits from the opening 51,009,000.00 balance).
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
      { action: 'settle' }
    ],
    assumes: [
      'the BUS PASS dropped at the start, as Chapter 1 step 1.1 does, so the carried stack holds 9 objects and has room for EXPLOSIVE 4',
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
      'the PULVIN ORE taken on DAMOCLES, having won the election on Bil’s default, as Chapter 4 ends',
      'the Eagle 9SE parked outside MINERAL TRADING at the centre of ERIS Capital City 15-15 (the console’s goto 15 15 and fetch object), MINERAL TRADING’s $9D offer of 250,000,000.00 credits accepted on entry, and standing at EXPLOSIVE 3 (slot 77) inside MINERAL TRADING’s trading room with EXPLOSIVE 3 purchased for 3,375.00 credits (301,005,625.00 credits remaining), as Chapter 5 ends'
    ]
  });
  // `$18`’s election-win branch leaves flags 9, 21 and 22 set and flag 10 clear
  // (`web/test/dion-damocles.test.ts`), surviving the Save round-trip.
  expect(setup.flags[9], 'election finished (flag 9)').toBe(true);
  expect(setup.flags[10], 'candidate flag cleared on win (flag 10)').toBe(
    false
  );
  expect(setup.flags[21], 'Pulvin ore found (flag 21)').toBe(true);
  expect(setup.flags[22], 'Bil left the election (flag 22)').toBe(true);
  expect(
    setup.cash,
    '301,005,625.00 credits after Mineral Trading offer and Explosive 3 purchase'
  ).toBe('030100562500');
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-6',
    'Clotho: Explosive 4',
    setup
  );

  await chapter.step(STEP.explosive, async () => {
    const trading = await structureAt(page, TRADING);
    await walkThrough(
      page,
      trading,
      TRADING_OUTSIDE,
      'outside MINERAL TRADING',
      60
    );
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, CLOTHO, CROSSING_SECONDS, true);
    const powergen = await structureAt(page, POWERGEN);
    const landing = await flyTo(
      page,
      world(powergen, { x: POWERGEN_OUTSIDE.x, z: LAND_OUT }),
      'PCB POWERGEN, Clotho New Town 01-01',
      SURFACE_SECONDS
    );
    if (!(await standsIn(page, CLOTHO, POWERGEN.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from PCB POWERGEN, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
    const explosive = await residentAt(page, EXPLOSIVE_4);
    await walkThrough(
      page,
      powergen,
      POWERGEN_OUTSIDE,
      'outside PCB POWERGEN',
      60
    );
    await walkThrough(
      page,
      powergen,
      {
        x: explosive.x + REACH - powergen.origin.x,
        z: explosive.z - powergen.origin.z
      },
      'EXPLOSIVE 4 inside PCB POWERGEN'
    );
    const cashBefore = BigInt(await attribute(page, 'cash'));
    expect(cashBefore, '301,005,625.00 credits carried into PCB POWERGEN').toBe(
      30_100_562_500n
    );
    // EXPLOSIVE 3 is currently at the head of the carried stack, so rotate it off the head
    // before Taking EXPLOSIVE 4 and confirming both explosives are carried.
    await page.keyboard.press('BracketLeft');
    await expect
      .poll(async () => (await head(page)) !== 'EXPLOSIVE', {
        intervals: [250],
        timeout: 15_000
      })
      .toBe(true);
    await face(page, explosive);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === 'EXPLOSIVE',
      'Take EXPLOSIVE 4'
    );
    // Rotate to a unique object before calling `carried()`, which stops when it sees the starting
    // name again, so duplicate `EXPLOSIVE` labels are both counted.
    await rotateTo(page, 'KEY - EAGLE 9SE');
    expect(
      (await carried(page)).filter(name => name === 'EXPLOSIVE'),
      'both EXPLOSIVE 3 and EXPLOSIVE 4 carried'
    ).toHaveLength(2);
    await rotateTo(page, 'EXPLOSIVE');
    expect(
      BigInt(await attribute(page, 'cash')),
      'free Take of EXPLOSIVE 4 leaves cash unchanged'
    ).toBe(cashBefore);
  });

  await chapter.finish();
});
