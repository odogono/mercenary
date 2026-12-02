import { test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import { liftCar, type Point } from '../core/planner.ts';
import { crossTo, flyTo, launch, reboard, standsIn } from './flight.ts';
import { residentAt, structureAt, world, type Place } from './places.ts';
import { CHAPTER_3 as STEP } from './route.ts';
import {
  attribute,
  awaitMessage,
  head,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, ride, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 3 of ACAR's solution: from Snow Isle on ERIS, where Chapter 2 ends, to VESTA by keys
/// alone, and the election
/// registration at the ELECTION REGISTRAR, Politburo City 05-04.
///
/// The VESTA Body Landing report (docs/research/mercenary-iii-vesta-body-landing.md) gives the
/// building: the ELECTION REGISTRAR, Floors G to 8, its doorway on −Z; the receptionist's
/// location trigger on Floor 1 (`$17`); the CANDIDATE'S LOG on Floor 1, and its REGISTRATION
/// CARD, which takes a name and Return. Dion lands on VESTA far from the city (the report's
/// "Dion's fixed cadence"), so the flight steers there from wherever it comes down.

const VESTA = 56;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON = 41;
const POWERGLOVE = 157;
const EAGLE = 3;

const REGISTRAR: Place = { cell: 0x45, floor: 0, group: 5 };
const LOG = 89;

/// The doorway (region flags `$83F8`) is on −Z, so the craft lands this far out on that side and
/// the walk in starts just outside it, as at E.T.A. HOUSE.
const LAND_OUT = 1500;
const OUTSIDE: Point = { x: -160, z: 300 };

/// Stand this far short of the log, on the lift's side, and face it to Take it.
const REACH = 90;

/// The name typed on the REGISTRATION CARD, on the ST keyboard's letters.
const NAME = ['KeyA', 'KeyC', 'KeyA', 'KeyR'];

test('Chapter 3: ERIS to VESTA, and standing in the election', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, {
    actions: [
      { action: 'place', slot: POWERGLOVE },
      { action: 'take', slot: KEY_EAGLE },
      { action: 'take', slot: A_TO_Z },
      { action: 'take', slot: RED_BEACON },
      { action: 'take', slot: POWERGLOVE },
      { action: 'fetch', slot: EAGLE }
    ],
    assumes: [
      'standing on Snow Isle on ERIS, where the POWERGLOVE lay, as Chapter 2 step 2.6 leaves the player (the console’s goto object)',
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'the Eagle 9SE parked where the player stands, as Chapter 2 step 2.5 lands it nearby (the console’s fetch object)',
      'the BUS PASS still carried: step 1.1’s Drop is left out'
    ]
  });
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-3',
    'Vesta: standing in the election',
    setup
  );

  await chapter.step(STEP.fly, async () => {
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, VESTA);
    const registrar = await structureAt(page, REGISTRAR);
    const landing = await flyTo(
      page,
      world(registrar, { x: OUTSIDE.x, z: -LAND_OUT }),
      'the ELECTION REGISTRAR, Politburo City 05-04',
      1200
    );
    if (!(await standsIn(page, VESTA, REGISTRAR.cell))) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from the ELECTION REGISTRAR, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
      );
    }
  });

  await chapter.step(STEP.receptionist, async () => {
    await listenToMessages(page);
    const registrar = await structureAt(page, REGISTRAR);
    // The landing can come down anywhere in the cell, so the way to the doorway is planned
    // through the cell's outdoor regions, round the building.
    await walkThrough(
      page,
      registrar,
      OUTSIDE,
      'outside the ELECTION REGISTRAR',
      60
    );
    const car = liftCar(registrar.regions);
    if (car === null) {
      throw new SteeringError(
        'the ELECTION REGISTRAR’s Floor 0 has no lift car'
      );
    }
    await walkThrough(page, registrar, car, 'the lift car');
    await ride(page, 1);
    // `$17`, on the lift's arrival at Floor 1: the greeting, then the instruction.
    await awaitMessage(page, 'DO COME IN', 30_000);
    await awaitMessage(page, 'PICK UP AND USE', 30_000);
  });

  await chapter.step(STEP.register, async () => {
    const floor1 = await structureAt(page, { ...REGISTRAR, floor: 1 });
    const at = await residentAt(page, LOG);
    const to = { x: at.x, z: at.z + REACH };
    await walkThrough(
      page,
      floor1,
      { x: to.x - floor1.origin.x, z: to.z - floor1.origin.z },
      'the CANDIDATE’S LOG'
    );
    await face(page, at);
    await pressUntil(
      page,
      'KeyT',
      async () => /^CANDIDATE/.test(await head(page)),
      'Take the CANDIDATE’S LOG'
    );
    // Use it: keypad Enter opens the carried head, the log's REGISTRATION CARD.
    await page.keyboard.press('NumpadEnter');
    await page.waitForTimeout(500);
    for (const key of NAME) {
      await page.keyboard.press(key);
      await page.waitForTimeout(100);
    }
    await page.keyboard.press('Enter');
    // `$0F`: the registrar thanks the candidate, then the news names them.
    await awaitMessage(page, 'THANK YOU FOR ENTERING THE ELECTION', 120_000);
    await awaitMessage(page, 'NEW ELECTION CANDIDATE - ACAR', 120_000);
  });

  await chapter.finish();
});
