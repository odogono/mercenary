import { test, type Page } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import { liftCar, type Point } from '../core/planner.ts';
import { crossTo, flyTo, launch, reboard, standsIn } from './flight.ts';
import { residentAt, structureAt, world, type Place } from './places.ts';
import { CHAPTER_2 as STEP } from './route.ts';
import { attribute, head, number, pressUntil } from './session.ts';
import { startFrom } from './starts.ts';
import { face, ride, walk, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 2 of ACAR's solution: from METIS to ERIS by keys alone, and the A TO Z COMPUTER, the
/// RED BEACON LOCATOR and the POWERGLOVE there.
///
/// ACAR gives the cells and Floors. The buildings are the two the Eris Body Landing report rode
/// (docs/research/mercenary-iii-eris-body-landing.md, Lifts): E.T.A. HOUSE at Capital City
/// 08-03, Floors G to 9, and PLAYTESTER STORES at 09-02, G to B. Where each object lies is its
/// resident's place in the content (docs/dion-object-locations.md), and the way through each
/// building is the shared planner's route through its region boxes.

const ERIS = 44;
const KEY_EAGLE = 181;
const EAGLE = 3;

const ETA_HOUSE: Place = { cell: 0x38, floor: 0, group: 18 };
const STORES: Place = { cell: 0x29, floor: 0, group: 18 };
const SNOW_ISLE_CELL = 0x43;

const A_TO_Z = 46;
const RED_BEACON = 41;
const POWERGLOVE = 157;

/// E.T.A. HOUSE is entered from −Z, walking +Z into the hall; PLAYTESTER STORES from +Z, walking
/// −Z (the report's hall poses). The craft lands this far out on that side, and the walk in
/// starts from a point just outside it.
const LAND_OUT = 1500;
const ETA_OUTSIDE: Point = { x: -160, z: 300 };
const STORES_OUTSIDE: Point = { x: 0, z: 700 };

/// Stand this far short of an object, on the side the walk comes from, and face it to Take it.
const REACH = 90;

const carCentre = async (page: Page, place: Place) => {
  const structure = await structureAt(page, place);
  const car = liftCar(structure.regions);
  if (car === null) {
    throw new SteeringError(`Floor ${place.floor} has no lift car`);
  }
  return { car, structure };
};

test('Chapter 2: METIS to ERIS, and the A–Z computer, the Red Beacon Locator and the Powerglove', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, {
    actions: [
      { action: 'take', slot: KEY_EAGLE },
      { action: 'board', slot: EAGLE }
    ],
    assumes: [
      'KEY - EAGLE 9SE taken, as Chapter 1 step 1.2 does',
      'aboard the Eagle 9SE where it stands on METIS, as step 1.3 does',
      'the BUS PASS still carried: step 1.1’s Drop is left out'
    ]
  });
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-2',
    'Eris: the A–Z computer, the Red Beacon Locator and the Powerglove',
    setup
  );

  const eta = await structureAt(page, ETA_HOUSE);
  const stores = await structureAt(page, STORES);
  let parked: Point = { x: 0, z: 0 };

  /// Take the object in `slot`, which lies on this Floor of `structure`, coming at it from `side`.
  const take = async (
    slot: number,
    name: RegExp,
    approach: (at: Point) => Point,
    walkTo: (to: Point) => Promise<void>
  ) => {
    const at = await residentAt(page, slot);
    await walkTo(approach(at));
    await face(page, at);
    await pressUntil(
      page,
      'KeyT',
      async () => name.test(await head(page)),
      `Take ${name.source}`
    );
  };

  await chapter.step(STEP.capital, async () => {
    await launch(page);
    await crossTo(page, ERIS);
    const landing = await flyTo(
      page,
      world(eta, { x: ETA_OUTSIDE.x, z: -LAND_OUT }),
      'E.T.A. HOUSE, Capital City 08-03'
    );
    parked = landing.at;
    if (!(await standsIn(page, ERIS, ETA_HOUSE.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from E.T.A. HOUSE, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
  });

  await chapter.step(STEP.azComputer, async () => {
    await walk(page, [
      { name: 'outside E.T.A. HOUSE', radius: 60, to: world(eta, ETA_OUTSIDE) }
    ]);
    const { car } = await carCentre(page, ETA_HOUSE);
    await walkThrough(page, eta, car, 'the lift car');
    await ride(page, 9);
    const floor9 = await structureAt(page, { ...ETA_HOUSE, floor: 9 });
    await take(
      A_TO_Z,
      /^A TO Z COMPUTER$/,
      at => ({ x: at.x, z: at.z + REACH }),
      to =>
        walkThrough(
          page,
          floor9,
          { x: to.x - floor9.origin.x, z: to.z - floor9.origin.z },
          'the A TO Z COMPUTER'
        )
    );
  });

  await chapter.step(STEP.stores, async () => {
    const { car, structure } = await carCentre(page, {
      ...ETA_HOUSE,
      floor: 9
    });
    await walkThrough(page, structure, car, 'the lift car');
    await ride(page, 0);
    await walkThrough(page, eta, ETA_OUTSIDE, 'out of E.T.A. HOUSE');
    await reboard(page, parked);
    const landing = await flyTo(
      page,
      world(stores, { x: STORES_OUTSIDE.x, z: LAND_OUT }),
      'PLAYTESTER STORES, Capital City 09-02'
    );
    parked = landing.at;
    if (!(await standsIn(page, ERIS, STORES.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from PLAYTESTER STORES, in cell ${(await number(page, 'cell')).toString(16)}`
      );
    }
  });

  await chapter.step(STEP.beacon, async () => {
    await walk(page, [
      {
        name: 'outside PLAYTESTER STORES',
        radius: 60,
        to: world(stores, STORES_OUTSIDE)
      }
    ]);
    const { car } = await carCentre(page, STORES);
    await walkThrough(page, stores, car, 'the lift car');
    await ride(page, 10);
    const basement = await structureAt(page, { ...STORES, floor: 10 });
    await take(
      RED_BEACON,
      /^RED BEACON/,
      at => ({ x: at.x, z: at.z + 144 }),
      to =>
        walkThrough(
          page,
          basement,
          { x: to.x - basement.origin.x, z: to.z - basement.origin.z },
          'the back of the basement'
        )
    );
  });

  await chapter.step(STEP.snowIsle, async () => {
    const { car, structure } = await carCentre(page, {
      ...STORES,
      floor: 10
    });
    await walkThrough(page, structure, car, 'the lift car');
    await ride(page, 0);
    await walkThrough(page, stores, STORES_OUTSIDE, 'out of PLAYTESTER STORES');
    await reboard(page, parked);
    const glove = await residentAt(page, POWERGLOVE);
    const landing = await flyTo(
      page,
      { x: glove.x, z: glove.z - LAND_OUT },
      'Snow Isle 03-04'
    );
    parked = landing.at;
    if (!(await standsIn(page, ERIS, SNOW_ISLE_CELL))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from the POWERGLOVE, in cell ${(await number(page, 'cell')).toString(16)}`
      );
    }
  });

  await chapter.step(STEP.powerglove, () =>
    take(
      POWERGLOVE,
      /^POWERGLOVE$/,
      at => ({ x: at.x, z: at.z - 300 }),
      to => walk(page, [{ name: 'beside the POWERGLOVE', radius: 40, to }])
    )
  );

  await chapter.finish();
});
