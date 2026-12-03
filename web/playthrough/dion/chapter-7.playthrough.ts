import { expect, test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import {
  crossTo,
  flyTo,
  launch,
  reboard,
  standsIn,
  type Landing
} from './flight.ts';
import {
  residentAt,
  structureAt,
  world,
  type Place,
  type Structure
} from './places.ts';
import { CHAPTER_7 as STEP } from './route.ts';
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

/// Chapter 7 of ACAR's solution: from CLOTHO NEW TOWN 01-01 (`PCB POWERGEN`), where Chapter 6
/// ends, across ~679k units of space to GAEA (offset 32, clearing moons CRONUS and CYCLOPES),
/// to `CHALDEA METROPOLIS` cell `03-11` (`PYROTECH SUPPLIES 1`, `15:B3`) through its keyless
/// south door (slot 592) to Take `EXPLOSIVE` 5 (slot 78, `$4E`, free Take `association: 1`),
/// then across `CHALDEA METROPOLIS` to cell `11-03` (`PYROTECH SUPPLIES 2`, `15:3B`) through its
/// keyless north door (slot 592, rotated 180°) to Take `EXPLOSIVE` 6 (slot 79, `$4F`, free Take
/// `association: 1`).

const GAEA = 32;
const BUS_PASS = 103;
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
const EAGLE = 3;

/// PCB POWERGEN, CLOTHO NEW TOWN 01-01 (`50:11`, `structure-013464`), where Chapter 6 ends.
const POWERGEN: Place = { cell: 0x11, floor: 0, group: 50 };
/// North doorway outside keyless door 596 (`x=[-2389,-2201], z=[540,600]`, exterior region 6
/// `x=[-2850,-1200], z=[600,3000]`).
const POWERGEN_OUTSIDE: Point = { x: -2295, z: 750 };

/// PYROTECH SUPPLIES 1, GAEA CHALDEA METROPOLIS 03-11 (`15:B3`, `structure-019610`, scales `[4, 3]`).
const PYROTECH_1: Place = { cell: 0xb3, floor: 0, group: 15 };
/// South doorway outside keyless door 592 (`x=[-129,129], z=[-720,-660]`, exterior region 11
/// `x=[-640,640], z=[-960,-720]`).
const PYROTECH_1_OUTSIDE: Point = { x: 0, z: -840 };

/// PYROTECH SUPPLIES 2, GAEA CHALDEA METROPOLIS 11-03 (`15:3B`, `structure-019610`, scales `[-4, -3]`).
const PYROTECH_2: Place = { cell: 0x3b, floor: 0, group: 15 };
/// North doorway outside keyless door 592 (`x=[-129,129], z=[660,720]`, exterior region 11
/// `x=[-640,640], z=[720,960]`).
const PYROTECH_2_OUTSIDE: Point = { x: 0, z: 840 };

const LAND_OUT = 1500;
const REACH = 90;

/// Each flight's deadline, within the chapter's hour, with time over for the walks and ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

test('Chapter 7: CLOTHO to GAEA, Pyrotech Supplies 1 & 2 and Explosives 5 & 6', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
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
      // Drop RED BEACON LOCATOR and CANDIDATE'S LOG (both already used in Chapters 4–5) so the
      // 10-slot carried stack has room for EXPLOSIVE 4, 5 and 6 alongside EXPLOSIVE 3.
      { action: 'rotate', slot: RED_BEACON_LOCATOR },
      { action: 'drop' },
      { action: 'rotate', slot: CANDIDATES_LOG },
      { action: 'drop' },
      // Park the Eagle outside PCB POWERGEN at cell 01-01's centre and stand at EXPLOSIVE 4
      // inside PCB POWERGEN with EXPLOSIVE 4 taken, as Chapter 6 ends.
      { action: 'place', slot: EXPLOSIVE_4 },
      { action: 'cell', x: 1, z: 1 },
      { action: 'fetch', slot: EAGLE },
      { action: 'place', slot: EXPLOSIVE_4 },
      { action: 'take', slot: EXPLOSIVE_4 },
      { action: 'settle' }
    ],
    assumes: [
      'the BUS PASS dropped at the start, as Chapter 1 step 1.1 does',
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
      'the PULVIN ORE taken on DAMOCLES, having won the election on Bil’s default, as Chapter 4 ends',
      'MINERAL TRADING’s $9D offer of 250,000,000.00 credits accepted and EXPLOSIVE 3 (slot 77) purchased for 3,375.00 credits (301,005,625.00 credits remaining), as Chapter 5 ends',
      'the RED BEACON LOCATOR and CANDIDATE’S LOG (already used in Chapters 4–5) dropped so the 10-slot carried stack has room for EXPLOSIVE 5 and EXPLOSIVE 6 alongside EXPLOSIVE 3 and EXPLOSIVE 4',
      'the Eagle 9SE parked outside PCB POWERGEN at the centre of CLOTHO NEW TOWN 01-01 (the console’s goto 1 1 and fetch object), and standing at EXPLOSIVE 4 (slot 76) inside PCB POWERGEN with EXPLOSIVE 4 taken, as Chapter 6 ends'
    ]
  });
  expect(setup.flags[9], 'election finished (flag 9)').toBe(true);
  expect(setup.flags[10], 'candidate flag cleared on win (flag 10)').toBe(
    false
  );
  expect(setup.flags[21], 'Pulvin ore found (flag 21)').toBe(true);
  expect(setup.flags[22], 'Bil left the election (flag 22)').toBe(true);
  expect(setup.cash, '301,005,625.00 credits carried out of Chapter 6').toBe(
    '030100562500'
  );
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-7',
    'Gaea: Explosives 5 and 6',
    setup
  );

  let pyrotech1: Structure | null = null;
  let landing1: Landing | null = null;

  await chapter.step(STEP.explosive5, async () => {
    const powergen = await structureAt(page, POWERGEN);
    await walkThrough(
      page,
      powergen,
      POWERGEN_OUTSIDE,
      'outside PCB POWERGEN',
      60
    );
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, GAEA, CROSSING_SECONDS, true);
    pyrotech1 = await structureAt(page, PYROTECH_1);
    landing1 = await flyTo(
      page,
      world(pyrotech1, { x: PYROTECH_1_OUTSIDE.x, z: -LAND_OUT }),
      'PYROTECH SUPPLIES 1, Gaea Chaldea Met 03-11',
      SURFACE_SECONDS
    );
    if (!(await standsIn(page, GAEA, PYROTECH_1.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing1.off)} from PYROTECH SUPPLIES 1, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
    const explosive5 = await residentAt(page, EXPLOSIVE_5);
    await walkThrough(
      page,
      pyrotech1,
      PYROTECH_1_OUTSIDE,
      'outside PYROTECH SUPPLIES 1',
      60
    );
    await walkThrough(
      page,
      pyrotech1,
      {
        x: explosive5.x - pyrotech1.origin.x,
        z: explosive5.z - REACH - pyrotech1.origin.z
      },
      'EXPLOSIVE 5 inside PYROTECH SUPPLIES 1'
    );
    const cashBefore = BigInt(await attribute(page, 'cash'));
    expect(
      cashBefore,
      '301,005,625.00 credits carried into PYROTECH SUPPLIES 1'
    ).toBe(30_100_562_500n);
    // EXPLOSIVE 4 is currently at the head of the carried stack, so rotate it off the head
    // before Taking EXPLOSIVE 5 and confirming three explosives are carried.
    await rotateTo(page, 'KEY - EAGLE 9SE');
    await face(page, explosive5);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === 'EXPLOSIVE',
      'Take EXPLOSIVE 5'
    );
    await rotateTo(page, 'KEY - EAGLE 9SE');
    expect(
      (await carried(page)).filter(name => name === 'EXPLOSIVE'),
      'EXPLOSIVE 3, 4 and 5 carried'
    ).toHaveLength(3);
    expect(
      BigInt(await attribute(page, 'cash')),
      'free Take of EXPLOSIVE 5 leaves cash unchanged'
    ).toBe(cashBefore);
  });

  await chapter.step(STEP.explosive6, async () => {
    if (pyrotech1 === null || landing1 === null) {
      throw new SteeringError('step 7.1 did not land at PYROTECH SUPPLIES 1');
    }
    await walkThrough(
      page,
      pyrotech1,
      PYROTECH_1_OUTSIDE,
      'outside PYROTECH SUPPLIES 1',
      60
    );
    // Route around PYROTECH SUPPLIES 1 through its exterior regions in case the Eagle landed on
    // another side of the building before approaching it to board.
    await walkThrough(
      page,
      pyrotech1,
      {
        x: landing1.at.x - pyrotech1.origin.x,
        z: landing1.at.z - pyrotech1.origin.z
      },
      'towards the Eagle',
      500
    );
    await reboard(page, landing1.at, { x: 400, z: 0 });
    const pyrotech2 = await structureAt(page, PYROTECH_2);
    const landing2 = await flyTo(
      page,
      world(pyrotech2, { x: PYROTECH_2_OUTSIDE.x, z: LAND_OUT }),
      'PYROTECH SUPPLIES 2, Gaea Chaldea Met 11-03',
      SURFACE_SECONDS
    );
    if (!(await standsIn(page, GAEA, PYROTECH_2.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing2.off)} from PYROTECH SUPPLIES 2, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
    const explosive6 = await residentAt(page, EXPLOSIVE_6);
    await walkThrough(
      page,
      pyrotech2,
      PYROTECH_2_OUTSIDE,
      'outside PYROTECH SUPPLIES 2',
      60
    );
    await walkThrough(
      page,
      pyrotech2,
      {
        x: explosive6.x - pyrotech2.origin.x,
        z: explosive6.z + REACH - pyrotech2.origin.z
      },
      'EXPLOSIVE 6 inside PYROTECH SUPPLIES 2'
    );
    const cashBefore = BigInt(await attribute(page, 'cash'));
    expect(
      cashBefore,
      '301,005,625.00 credits carried into PYROTECH SUPPLIES 2'
    ).toBe(30_100_562_500n);
    // Carried stack head is KEY - EAGLE 9SE from step 7.1, so Taking EXPLOSIVE 6 brings EXPLOSIVE
    // back to the head.
    await face(page, explosive6);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === 'EXPLOSIVE',
      'Take EXPLOSIVE 6'
    );
    await rotateTo(page, 'KEY - EAGLE 9SE');
    expect(
      (await carried(page)).filter(name => name === 'EXPLOSIVE'),
      'EXPLOSIVE 3, 4, 5 and 6 carried'
    ).toHaveLength(4);
    await rotateTo(page, 'EXPLOSIVE');
    expect(
      BigInt(await attribute(page, 'cash')),
      'free Take of EXPLOSIVE 6 leaves cash unchanged'
    ).toBe(cashBefore);
  });

  await chapter.finish();
});
