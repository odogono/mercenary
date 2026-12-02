import { expect, test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import { liftCar, type Point } from '../core/planner.ts';
import { crossTo, flyTo, launch, reboard } from './flight.ts';
import { residentAt, structureAt, type Place } from './places.ts';
import { CHAPTER_4 as STEP } from './route.ts';
import {
  attribute,
  awaitMessage,
  head,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, ride, walk, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 4 of ACAR's solution: from VESTA, where Chapter 3 ends, to DAMOCLES by keys alone,
/// the flashing light, and the PULVIN ORE.
///
/// The DAMOCLES landing report (docs/research/mercenary-iii-damocles-body-landing.md) gives the
/// Body: an open black surface with no workspace, the RED BEACON (179) 207 units west of the
/// PULVIN ORE (127), flashing while the RED BEACON LOCATOR (41) is carried, and pickup script
/// `$18`, which for a registered candidate ends the election on Bil's default.

const DAMOCLES = 116;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON_LOCATOR = 41;
const POWERGLOVE = 157;
const CANDIDATES_LOG = 89;
const EAGLE = 3;
const BEACON = 179;
const ORE = 127;

/// Land this far south of the beacon, beside it, and walk to the ore from the east: the beacon
/// stands west of the ore. The descent ends within a third of a cell of where it aims, as on
/// VESTA, and the surface is open, so the rest is a walk.
const LAND_OUT = 600;
const BESIDE = 20_000;
const REACH = 90;
/// Where the light is watched from: this far east of it, on the ore's side.
const WATCH = 600;

/// Chapter 3's ELECTION REGISTRAR, Politburo City 05-04, and the point outside its doorway.
const REGISTRAR: Place = { cell: 0x45, floor: 0, group: 5 };
const OUTSIDE: Point = { x: -160, z: 300 };

/// Each flight's deadline, within the chapter's hour, with time over for the walks, the ore's
/// script and the ledger.
const CROSSING_SECONDS = 900;
const SURFACE_SECONDS = 900;

test('Chapter 4: VESTA to DAMOCLES, the flashing light and the Pulvin ore', async ({
  page
}, testInfo) => {
  test.setTimeout(3_600_000);
  const setup = await startFrom(page, {
    actions: [
      { action: 'take', slot: KEY_EAGLE },
      { action: 'take', slot: A_TO_Z },
      { action: 'take', slot: RED_BEACON_LOCATOR },
      { action: 'take', slot: POWERGLOVE },
      // The Eagle first, parked outside the registrar, then the player back at the log.
      { action: 'place', slot: CANDIDATES_LOG },
      { action: 'cell', x: 5, z: 4 },
      { action: 'fetch', slot: EAGLE },
      { action: 'place', slot: CANDIDATES_LOG },
      { action: 'take', slot: CANDIDATES_LOG },
      { action: 'activate' },
      { action: 'register', name: 'ACAR' }
    ],
    assumes: [
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'the Eagle 9SE parked outside the ELECTION REGISTRAR, at the centre of cell 05-04, as Chapter 3 lands it nearby (the console’s goto 5 4 and fetch object)',
      'standing at the CANDIDATE’S LOG on the registrar’s Floor 1, registered as candidate ACAR with the log carried, where Chapter 3 ends (the console’s goto object to the log, then Take, Open, the name and Return)',
      'the BUS PASS still carried: step 1.1’s Drop is left out'
    ]
  });
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-4',
    'Damocles: the Pulvin ore',
    setup
  );

  await chapter.step(STEP.light, async () => {
    // Out of the registrar as Chapter 3 came in: the lift down to the hall, out of the doorway,
    // and to the Eagle.
    const floor1 = await structureAt(page, { ...REGISTRAR, floor: 1 });
    const car = liftCar(floor1.regions);
    if (car === null) {
      throw new SteeringError(
        'the ELECTION REGISTRAR’s Floor 1 has no lift car'
      );
    }
    await walkThrough(page, floor1, car, 'the lift car');
    await ride(page, 0);
    const registrar = await structureAt(page, REGISTRAR);
    await walkThrough(
      page,
      registrar,
      OUTSIDE,
      'outside the ELECTION REGISTRAR',
      60
    );
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, DAMOCLES, CROSSING_SECONDS, true);
    // The light is found by flying to where it stands, as Chapter 2 flies to the POWERGLOVE.
    const beacon = await residentAt(page, BEACON);
    const landing = await flyTo(
      page,
      { x: beacon.x, z: beacon.z - LAND_OUT },
      'the flashing light on DAMOCLES',
      SURFACE_SECONDS
    );
    if ((await number(page, 'location')) !== DAMOCLES) {
      throw new SteeringError(
        `landed on Body ${await attribute(page, 'location')}, not DAMOCLES`
      );
    }
    const off = Math.hypot(landing.at.x - beacon.x, landing.at.z - beacon.z);
    if (off > BESIDE) {
      throw new SteeringError(
        `landed ${Math.round(off)} from the flashing light`
      );
    }
    // Watch it flash: from beside it, facing it, the frame draws RED BEACON 179 lit on some
    // frames and dark on others (`data-lit`, `$543DE`).
    await walk(
      page,
      [
        {
          name: 'beside the flashing light',
          radius: 60,
          to: { x: beacon.x + WATCH, z: beacon.z }
        }
      ],
      { timeoutSeconds: 600 }
    );
    await face(page, beacon);
    const seen = await page.evaluate(async slot => {
      const screen = document.getElementById('screen')!;
      const states = new Set<string>();
      const end = performance.now() + 3000;
      while (performance.now() < end) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const drawn = (screen.dataset['models'] ?? '').split(' ');
        if (drawn.includes(String(slot))) {
          const lit = (screen.dataset['lit'] ?? '').split(' ');
          states.add(lit.includes(String(slot)) ? 'lit' : 'dark');
        }
      }
      return [...states].sort();
    }, BEACON);
    expect(seen, 'the RED BEACON drawn both lit and dark').toEqual([
      'dark',
      'lit'
    ]);
  });

  await chapter.step(STEP.ore, async () => {
    await listenToMessages(page);
    const ore = await residentAt(page, ORE);
    await walk(
      page,
      [
        {
          name: 'beside the PULVIN ORE',
          radius: 40,
          to: { x: ore.x + REACH, z: ore.z }
        }
      ],
      { timeoutSeconds: 600 }
    );
    await face(page, ore);
    await pressUntil(
      page,
      'KeyT',
      async () => /^PULVIN/.test(await head(page)),
      'Take the PULVIN ORE'
    );
    // `$18`: the find, then P C BIL flees, then the registered candidate wins on his default.
    await awaitMessage(page, 'FLEES AS CREDITORS MOVE IN', 180_000);
    await awaitMessage(page, "WINS ELECTION ON BIL'S DEFAULT", 180_000);
  });

  await chapter.finish();
});
