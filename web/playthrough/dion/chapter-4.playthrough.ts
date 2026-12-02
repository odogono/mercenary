import { test } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import { crossTo, flyTo, launch, reboard } from './flight.ts';
import { residentAt } from './places.ts';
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
import { face, walk } from './steering.ts';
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
      { action: 'place', slot: CANDIDATES_LOG },
      { action: 'take', slot: CANDIDATES_LOG },
      { action: 'activate' },
      { action: 'register', name: 'ACAR' },
      { action: 'cell', x: 5, z: 4 },
      { action: 'fetch', slot: EAGLE }
    ],
    assumes: [
      'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
      'registered as candidate ACAR at the ELECTION REGISTRAR on VESTA, the CANDIDATE’S LOG carried, as Chapter 3 does (the console’s goto object to the log, then Take, Open, the name and Return)',
      'standing outside the ELECTION REGISTRAR, at the centre of cell 05-04 (the console’s goto 5 4), with the Eagle 9SE parked there (the console’s fetch object), as Chapter 3 lands it nearby',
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
    await reboard(page, setup.fetched[EAGLE]!);
    await launch(page);
    await crossTo(page, DAMOCLES, 1800, true);
    // The light is found by flying to where it stands, as Chapter 2 flies to the POWERGLOVE.
    const beacon = await residentAt(page, BEACON);
    const landing = await flyTo(
      page,
      { x: beacon.x, z: beacon.z - LAND_OUT },
      'the flashing light on DAMOCLES',
      1800
    );
    if ((await number(page, 'location')) !== DAMOCLES) {
      throw new SteeringError(
        `landed on Body ${await attribute(page, 'location')}, not DAMOCLES`
      );
    }
    if (landing.off > BESIDE) {
      throw new SteeringError(
        `landed ${Math.round(landing.off)} from the flashing light`
      );
    }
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
      { timeoutSeconds: 900 }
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
