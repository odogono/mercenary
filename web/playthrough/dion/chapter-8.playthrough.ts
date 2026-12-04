import { expect, test, type Page } from '@playwright/test';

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
import { CHAPTER_8 as STEP } from './route.ts';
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

/// Chapter 8 of ACAR's solution: from GAEA CHALDEA METROPOLIS 11-03 (`PYROTECH SUPPLIES 2`),
/// where Chapter 7 ends, across space to DION (offset 16, clearing moons ATROPOS, CLOTHO and
/// LACHESIS), to `BIL'S FARM MACHINERY` (`BIRMINGHAM ISLAND 09-14`, `2:E9`, Buy Rate 25) to buy
/// `EXPLOSIVE` 1 (slot 81, `5,625.00` credits), then north to `DION NORTH 05-02` (`COMPANY STORE`,
/// `27:25`, Buy Rate 12) to buy `EXPLOSIVE` 2 (slot 75, `2,700.00` credits), and across
/// `DION NORTH` to `02-05` (`COMPANY STORE`, `27:52`, Buy Rate 15) to buy `JULES TROPHY`
/// (slot 129, `37,500.00` credits).

const DION_BODY = 16;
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
const EAGLE = 3;

/// PYROTECH SUPPLIES 2, GAEA CHALDEA METROPOLIS 11-03 (`15:3B`, `structure-019610`, scales `[-4, -3]`),
/// where Chapter 7 ends.
const PYROTECH_2: Place = { cell: 0x3b, floor: 0, group: 15 };
/// North doorway outside keyless door 592 (`x=[-129,129], z=[660,720]`, exterior region 11
/// `x=[-640,640], z=[720,960]`).
const PYROTECH_2_OUTSIDE: Point = { x: 0, z: 840 };

/// All three Chapter 8 Trading Posts share `structure-013d42` (`alias 182`, scales `[2, 3]`),
/// with keyless south door 596 (`region 0`, `x=[2061,2139], z=[960,990]`) opening onto exterior
/// region 16 (`x=[2000,2200], z=[-600,960]`) and keyless trading-room door 592 (`region 7`,
/// `x=[2661,2739], z=[1770,1800]`) on the +Z side of trading room region 8 (`x=[2420,2960],
/// z=[1020,1770]`).
const BILS_FARM: Place = { cell: 0xe9, floor: 0, group: 2 };
const STORE_05_02: Place = { cell: 0x25, floor: 0, group: 27 };
const STORE_02_05: Place = { cell: 0x52, floor: 0, group: 27 };
const TRADING_OUTSIDE: Point = { x: 2100, z: 700 };

const LAND_OUT = 1500;
const REACH = 90;

/// 12-digit BCD credit amounts in hundredths (`030100540000` = `301,005,400.00`).
const START_CASH = 30_100_540_000n;
const EXPLOSIVE_1_PRICE = 562_500n; // 5,625.00 (Buy Rate 25 * base 225.00)
const EXPLOSIVE_2_PRICE = 270_000n; // 2,700.00 (Buy Rate 12 * base 225.00)
const JULES_TROPHY_PRICE = 3_750_000n; // 37,500.00 (Buy Rate 15 * base 2,500.00)

/// Each flight's deadline, within the chapter's hour, with time over for the walks and ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

const expectLandedIn = async (
  page: Page,
  body: number,
  cell: number,
  landing: Landing,
  label: string
): Promise<void> => {
  if (!(await standsIn(page, body, cell))) {
    throw new SteeringError(
      `landed ${Math.round(landing.off)} from ${label}, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
    );
  }
};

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
  // Route around the building through its exterior regions in case the Eagle landed on another
  // side before approaching it to board.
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

interface PurchaseSpec {
  readonly buildingLabel: string;
  readonly expectedCashAfter: bigint;
  readonly expectedCashBefore: bigint;
  readonly expectedExplosives: number;
  readonly itemLabel: string;
  readonly itemName: string;
  readonly price: bigint;
  readonly rotateAfterTakeTo?: string;
  readonly rotateBeforeTake: boolean;
  readonly slot: number;
}

const enterTradingRoomAndBuy = async (
  page: Page,
  building: Structure,
  spec: PurchaseSpec
): Promise<void> => {
  const cashBefore = BigInt(await attribute(page, 'cash'));
  expect(
    cashBefore,
    `expected credits carried into ${spec.buildingLabel}`
  ).toBe(spec.expectedCashBefore);
  const item = await residentAt(page, spec.slot);
  await walkThrough(
    page,
    building,
    TRADING_OUTSIDE,
    `outside ${spec.buildingLabel}`,
    60
  );
  await walkThrough(
    page,
    building,
    {
      x: item.x - building.origin.x,
      z: item.z + REACH - building.origin.z
    },
    `${spec.itemLabel} inside ${spec.buildingLabel}`
  );
  if (spec.rotateBeforeTake) {
    // Rotate EXPLOSIVE off the head so Taking another EXPLOSIVE is unambiguously observed on
    // the carried-stack head.
    await rotateTo(page, 'KEY - EAGLE 9SE');
  }
  await face(page, item);
  await pressUntil(
    page,
    'KeyT',
    async () => (await head(page)) === spec.itemName,
    `Buy ${spec.itemLabel}`
  );
  expect(
    BigInt(await attribute(page, 'cash')),
    `${spec.itemLabel} purchase debits exact Trading Post price`
  ).toBe(spec.expectedCashBefore - spec.price);
  expect(
    BigInt(await attribute(page, 'cash')),
    `credits remaining after buying ${spec.itemLabel}`
  ).toBe(spec.expectedCashAfter);
  if (spec.rotateAfterTakeTo !== undefined) {
    // Rotate KEY - EAGLE 9SE back to the head so the next EXPLOSIVE Take is distinguishable on
    // the stack head.
    await rotateTo(page, spec.rotateAfterTakeTo);
  }
  const stack = await carried(page);
  expect(
    stack.filter(name => name === 'EXPLOSIVE'),
    `${spec.expectedExplosives} EXPLOSIVEs carried`
  ).toHaveLength(spec.expectedExplosives);
  if (spec.itemName === 'JULES TROPHY') {
    expect(stack, 'JULES TROPHY carried').toContain('JULES TROPHY');
  }
};

test('Chapter 8: GAEA to DION, Explosives 1 & 2 and the Jules Trophy', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
      // Drop BUS PASS (as Chapter 1 step 1.1 does), plus TAXICARD and ACME UNIVERSAL on METIS,
      // so the 10-slot carried stack holds 6 objects entering Chapter 8 and has room for
      // EXPLOSIVE 1, EXPLOSIVE 2, JULES TROPHY and Chapter 9's TIMED DETONATOR.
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
      // Chapters 2–5 are done so the 10-slot carried stack stays at 6 objects entering Chapter 8.
      { action: 'rotate', slot: RED_BEACON_LOCATOR },
      { action: 'drop' },
      { action: 'rotate', slot: CANDIDATES_LOG },
      { action: 'drop' },
      { action: 'rotate', slot: PULVIN_ORE },
      { action: 'drop' },
      { action: 'rotate', slot: A_TO_Z },
      { action: 'drop' },
      // Take EXPLOSIVE 4 on CLOTHO and EXPLOSIVE 5 on GAEA.
      { action: 'place', slot: EXPLOSIVE_4 },
      { action: 'take', slot: EXPLOSIVE_4 },
      { action: 'settle' },
      { action: 'place', slot: EXPLOSIVE_5 },
      { action: 'take', slot: EXPLOSIVE_5 },
      { action: 'settle' },
      // Park the Eagle outside PYROTECH SUPPLIES 2 at GAEA Chaldea Met 11-03's centre and stand
      // at EXPLOSIVE 6 inside PYROTECH SUPPLIES 2 with EXPLOSIVE 6 taken, as Chapter 7 ends.
      { action: 'place', slot: EXPLOSIVE_6 },
      { action: 'cell', x: 11, z: 3 },
      { action: 'fetch', slot: EAGLE },
      { action: 'place', slot: EXPLOSIVE_6 },
      { action: 'take', slot: EXPLOSIVE_6 },
      { action: 'settle' }
    ],
    assumes: [
      'the BUS PASS (as Chapter 1 step 1.1 does), TAXICARD and ACME UNIVERSAL dropped on METIS at the start so the 10-slot carried stack holds 6 objects entering Chapter 8 (leaving room for EXPLOSIVE 1, EXPLOSIVE 2, the JULES TROPHY and Chapter 9’s TIMED DETONATOR)',
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
      'the PULVIN ORE taken on DAMOCLES, having won the election on Bil’s default, as Chapter 4 ends',
      'MINERAL TRADING’s $9D offer of 250,000,000.00 credits accepted and EXPLOSIVE 3 (slot 77) purchased for 3,600.00 credits (301,005,400.00 credits remaining), as Chapter 5 ends',
      'the RED BEACON LOCATOR, CANDIDATE’S LOG, PULVIN ORE and A TO Z COMPUTER (already used in Chapters 2–5) dropped on ERIS after MINERAL TRADING',
      'EXPLOSIVE 4 (slot 76) taken on CLOTHO and EXPLOSIVE 5 (slot 78) taken on GAEA, as Chapters 6 and 7 step 7.1 do',
      'the Eagle 9SE parked outside PYROTECH SUPPLIES 2 at the centre of GAEA CHALDEA METROPOLIS 11-03 (the console’s goto 11 3 and fetch object), and standing at EXPLOSIVE 6 (slot 79) inside PYROTECH SUPPLIES 2 with EXPLOSIVE 6 taken, as Chapter 7 ends'
    ]
  });
  expect(setup.flags[9], 'election finished (flag 9)').toBe(true);
  expect(setup.flags[10], 'candidate flag cleared on win (flag 10)').toBe(
    false
  );
  expect(setup.flags[21], 'Pulvin ore found (flag 21)').toBe(true);
  expect(setup.flags[22], 'Bil left the election (flag 22)').toBe(true);
  expect(setup.cash, '301,005,400.00 credits carried out of Chapter 7').toBe(
    '030100540000'
  );
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-8',
    'Dion: the last two explosives and the trophy',
    setup
  );

  let bilsFarm: Structure | null = null;
  let landing1: Landing | null = null;
  let store0502: Structure | null = null;
  let landing2: Landing | null = null;

  const cashAfter1 = START_CASH - EXPLOSIVE_1_PRICE;
  const cashAfter2 = cashAfter1 - EXPLOSIVE_2_PRICE;
  const cashAfter3 = cashAfter2 - JULES_TROPHY_PRICE;

  await chapter.step(STEP.explosive1, async () => {
    const pyrotech2 = await structureAt(page, PYROTECH_2);
    await exitAndReboard(
      page,
      pyrotech2,
      PYROTECH_2_OUTSIDE,
      setup.fetched[EAGLE]!,
      'PYROTECH SUPPLIES 2'
    );
    await launch(page);
    await crossTo(page, DION_BODY, CROSSING_SECONDS, true);
    bilsFarm = await structureAt(page, BILS_FARM);
    landing1 = await flyTo(
      page,
      world(bilsFarm, { x: TRADING_OUTSIDE.x, z: -LAND_OUT }),
      "BIL'S FARM MACHINERY, Dion Birmingham 09-14",
      SURFACE_SECONDS
    );
    await expectLandedIn(
      page,
      DION_BODY,
      BILS_FARM.cell,
      landing1,
      "BIL'S FARM MACHINERY"
    );
    await enterTradingRoomAndBuy(page, bilsFarm, {
      buildingLabel: "BIL'S FARM MACHINERY",
      expectedCashAfter: cashAfter1,
      expectedCashBefore: START_CASH,
      expectedExplosives: 5,
      itemLabel: 'EXPLOSIVE 1',
      itemName: 'EXPLOSIVE',
      price: EXPLOSIVE_1_PRICE,
      rotateAfterTakeTo: 'KEY - EAGLE 9SE',
      rotateBeforeTake: true,
      slot: EXPLOSIVE_1
    });
  });

  await chapter.step(STEP.explosive2, async () => {
    if (bilsFarm === null || landing1 === null) {
      throw new SteeringError("step 8.1 did not land at BIL'S FARM MACHINERY");
    }
    await exitAndReboard(
      page,
      bilsFarm,
      TRADING_OUTSIDE,
      landing1.at,
      "BIL'S FARM MACHINERY"
    );
    store0502 = await structureAt(page, STORE_05_02);
    landing2 = await flyTo(
      page,
      world(store0502, { x: TRADING_OUTSIDE.x, z: -LAND_OUT }),
      'COMPANY STORE, Dion North 05-02',
      SURFACE_SECONDS
    );
    await expectLandedIn(
      page,
      DION_BODY,
      STORE_05_02.cell,
      landing2,
      'COMPANY STORE (05-02)'
    );
    await enterTradingRoomAndBuy(page, store0502, {
      buildingLabel: 'COMPANY STORE (05-02)',
      expectedCashAfter: cashAfter2,
      expectedCashBefore: cashAfter1,
      expectedExplosives: 6,
      itemLabel: 'EXPLOSIVE 2',
      itemName: 'EXPLOSIVE',
      price: EXPLOSIVE_2_PRICE,
      rotateAfterTakeTo: 'KEY - EAGLE 9SE',
      rotateBeforeTake: false,
      slot: EXPLOSIVE_2
    });
  });

  await chapter.step(STEP.trophy, async () => {
    if (store0502 === null || landing2 === null) {
      throw new SteeringError('step 8.2 did not land at COMPANY STORE (05-02)');
    }
    await exitAndReboard(
      page,
      store0502,
      TRADING_OUTSIDE,
      landing2.at,
      'COMPANY STORE (05-02)'
    );
    const store0205 = await structureAt(page, STORE_02_05);
    const landing3 = await flyTo(
      page,
      world(store0205, { x: TRADING_OUTSIDE.x, z: -LAND_OUT }),
      'COMPANY STORE, Dion North 02-05',
      SURFACE_SECONDS
    );
    await expectLandedIn(
      page,
      DION_BODY,
      STORE_02_05.cell,
      landing3,
      'COMPANY STORE (02-05)'
    );
    await enterTradingRoomAndBuy(page, store0205, {
      buildingLabel: 'COMPANY STORE (02-05)',
      expectedCashAfter: cashAfter3,
      expectedCashBefore: cashAfter2,
      expectedExplosives: 6,
      itemLabel: 'JULES TROPHY',
      itemName: 'JULES TROPHY',
      price: JULES_TROPHY_PRICE,
      rotateBeforeTake: false,
      slot: JULES_TROPHY
    });
  });

  await chapter.finish();
});
