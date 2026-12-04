import { expect, test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { crossTo, flyTo, launch, reboard, standsIn } from './flight.ts';
import { residentAt, structureAt, world, type Place } from './places.ts';
import { CHAPTER_5 as STEP } from './route.ts';
import {
  attribute,
  awaitMessage,
  head,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 5 of ACAR's solution: from DAMOCLES, where Chapter 4 ends, back to ERIS by keys alone,
/// into MINERAL TRADING at Capital City 15-15 (`18:FF`) for the 250 million credit offer on the
/// Pulvin ore rights (Location Trigger `$9D`), and on into the trading room (region 9) to buy
/// EXPLOSIVE 3 (slot 77, `$4D`) for 3,600.00 credits.

const ERIS = 44;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON_LOCATOR = 41;
const POWERGLOVE = 157;
const CANDIDATES_LOG = 89;
const PULVIN_ORE = 127;
const EAGLE = 3;
const EXPLOSIVE = 77;

/// MINERAL TRADING, Capital City 15-15 (`18:FF`, Trading Post `0x52`).
const TRADING: Place = { cell: 0xff, floor: 0, group: 18 };
/// Door 596 (`region 0`) faces +Z onto exterior region 17 (`x=[-2200,-2000], z=[-960,600]`).
/// Land out on that side, walk to the doorway and north into the hall (region 2) where `$9D` runs.
const LAND_OUT = 1500;
const OUTSIDE: Point = { x: -2100, z: -700 };
const HALL: Point = { x: -2100, z: -1200 };
/// Stand this far north (−Z, the door side of region 9) of EXPLOSIVE 77 and face south to Take it.
const REACH = 90;

/// 12-digit BCD credit amounts are stored in hundredths (`025000000000` = 250,000,000.00,
/// `000000360000` = 3,600.00).
const RIGHTS_PROCEEDS = 25_000_000_000n;
const EXPLOSIVE_PRICE = 360_000n;

/// Each flight's deadline, within the chapter's hour, with time over for the walks, `$9D` and
/// the ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

test('Chapter 5: DAMOCLES to ERIS, Mineral Trading and Explosive 3', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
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
      { action: 'fetch', slot: EAGLE },
      { action: 'take', slot: PULVIN_ORE },
      { action: 'settle' }
    ],
    assumes: [
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
      'standing on DAMOCLES with the Eagle 9SE parked nearby and the PULVIN ORE taken, having won the election on Bil’s default, where Chapter 4 ends (the console’s goto object and fetch object, then Take)',
      'the BUS PASS still carried: step 1.1’s Drop is left out'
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
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-5',
    'Eris: Explosive 3',
    setup
  );

  await chapter.step(STEP.explosive, async () => {
    await listenToMessages(page);
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, ERIS, CROSSING_SECONDS, true);
    const trading = await structureAt(page, TRADING);
    const landing = await flyTo(
      page,
      world(trading, { x: OUTSIDE.x, z: LAND_OUT }),
      'MINERAL TRADING, Capital City 15-15',
      SURFACE_SECONDS
    );
    if (!(await standsIn(page, ERIS, TRADING.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from MINERAL TRADING, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
    const cashBefore = BigInt(await attribute(page, 'cash'));
    await walkThrough(page, trading, OUTSIDE, 'outside MINERAL TRADING', 60);
    await walkThrough(page, trading, HALL, 'MINERAL TRADING hall');
    // `$9D`: greeting, the 250 million credit offer for Pulvin ore rights, and the Key Latch.
    await awaitMessage(page, "IF IT'S A DEAL - JUST SAY YES? - (OK?)", 120_000);
    const cashAfterOffer = cashBefore + RIGHTS_PROCEEDS;
    await pressUntil(
      page,
      'KeyY',
      async () => BigInt(await attribute(page, 'cash')) === cashAfterOffer,
      'accept the 250 million credit offer',
      120_000
    );
    await awaitMessage(page, 'A PLEASURE DOING BUSINESS WITH YOU AND', 120_000);
    await awaitMessage(page, 'PLEASE GO THROUGH TO THE TRADING ROOM', 120_000);
    // Into the trading room (region 9), face EXPLOSIVE 77, and purchase it for 3,600.00 credits.
    const explosive = await residentAt(page, EXPLOSIVE);
    await walkThrough(
      page,
      trading,
      {
        x: explosive.x - trading.origin.x,
        z: explosive.z - REACH - trading.origin.z
      },
      'EXPLOSIVE 3 in the trading room'
    );
    await face(page, explosive);
    await pressUntil(
      page,
      'KeyT',
      async () => /^EXPLOSIVE$/.test(await head(page)),
      'Take EXPLOSIVE 3'
    );
    expect(
      BigInt(await attribute(page, 'cash')),
      '3,600.00 credits debited for EXPLOSIVE 3'
    ).toBe(cashAfterOffer - EXPLOSIVE_PRICE);
  });

  await chapter.finish();
});
