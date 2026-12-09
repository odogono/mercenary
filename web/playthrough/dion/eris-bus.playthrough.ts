import { expect, test, type Page } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import {
  attribute,
  awaitMessage,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, walk } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for ERIS's route-15 bus (#1261; `docs/research/mercenary-iii-services-census.md`,
/// "Question 2: the ERIS bus"):
///
/// 1. Start on foot at ERIS Capital City BUS STATION (`09-08`) with the BUS PASS at the head,
///    and open it (`NumpadEnter`). Walk to where the original's ride stood, beside the stop
///    point route 15 uses.
/// 2. Board route 15's slot 16 with `B` while it stands at the stop: the BUS PASS
///    names WILMOT AD AGENCY (`09-14`) as the next stop.
/// 3. Press `L` while the bus is moving: it sets the player down on foot at `09-14`. The ride
///    is free, and script `$88`'s NEWSFLASH shows on the way.

const ERIS = 0x2c;
const BUS_STATION = 0x89;
const WILMOT_AD_AGENCY = 0xe9;
/// Route 15's slot 16, the bus the original's ride took. Slots 17..19 also run route 15 but
/// reach BUS STATION at other points of their loops, heading elsewhere next.
const SLOT = 16;
/// BUS STATION's centre, and the stop point route 15 halts at from the south, `(−256,+2048)`
/// from it; the original's rider stood at `(−448,+1580)` (`eris` ride, frame 2621).
const CENTRE = { x: 4_816_896, z: 8_945_664 };
const STOP = { x: CENTRE.x - 256, z: CENTRE.z + 2048 };
const STAND = { x: CENTRE.x - 448, z: CENTRE.z + 1580 };

const CENSUS = 'mercenary-iii-services-census.md';
const SECTION = 'Question 2: the ERIS bus';

const STEP = {
  board: {
    cite: { note: CENSUS, section: SECTION },
    id: 'B.1',
    proves:
      'with the BUS PASS open, B admits the player to route 15’s slot 16 standing at BUS STATION (09-08), and the pass names WILMOT AD AGENCY (09-14) as the next stop',
    says: 'Open the BUS PASS, wait at the stop for route 15’s slot 16 and board it with B.',
    target: { body: 'ERIS' }
  },
  ride: {
    cite: { note: CENSUS, section: SECTION },
    id: 'B.2',
    proves:
      'L while the bus moves sets the Stop Request, and the bus sets the player down on foot at WILMOT AD AGENCY (09-14) with the cash unchanged, script $88’s NEWSFLASH having shown on the way',
    says: 'Press L while the bus is moving and ride to the next stop.',
    target: { body: 'ERIS' }
  }
} as const satisfies Record<string, SolutionStep>;

/// Each fleet service's position, from `data-services` (`slot:x:z`).
const services = async (page: Page) =>
  (await attribute(page, 'services'))
    .split(' ')
    .map(item => item.split(':').map(Number))
    .map(([slot, x, z]) => ({ slot: slot!, x: x!, z: z! }));

/// A route-15 bus standing at the stop point inside B's window (C 2..30).
const waitingBus = async (page: Page) => {
  const counter = await number(page, 'counter');
  if (counter < 2 || counter > 30) {
    return null;
  }
  return (
    (await services(page)).find(
      s => s.slot === SLOT && Math.hypot(s.x - STOP.x, s.z - STOP.z) < 512
    ) ?? null
  );
};

test('Evidence Playthrough: ERIS route 15 from BUS STATION to WILMOT AD AGENCY', async ({
  page
}, testInfo) => {
  test.setTimeout(1_800_000);
  const setup = await startFrom(page, {
    actions: [
      { action: 'body', name: 'ERIS' },
      { action: 'cell', x: 9, z: 8 },
      { action: 'rotate', slot: 103 },
      { action: 'settle' }
    ],
    assumes: [
      'standing on foot at the centre of ERIS CAPITAL CITY 09-08 (BUS STATION) on the New Game’s cash and clock, carrying the New Game’s BUS PASS at the head (the console’s switch to ERIS and goto 9 8; #1259 reaches the stop naturally from a cold boot, a route this chapter does not replay)'
    ]
  });
  expect(await number(page, 'location'), 'on ERIS ($2C)').toBe(ERIS);
  expect(await number(page, 'cell'), 'at 09-08').toBe(BUS_STATION);
  expect(await attribute(page, 'pilot'), 'on foot').toBe('none');
  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'eris-bus',
    'ERIS route 15 from BUS STATION to WILMOT AD AGENCY',
    setup
  );

  await chapter.step(STEP.board, async () => {
    await page.keyboard.press('NumpadEnter');
    await expect
      .poll(async () => number(page, 'reveal'), { intervals: [100] })
      .toBeGreaterThan(0);
    await expect
      .poll(async () => number(page, 'reveal'), {
        intervals: [100],
        timeout: 10_000
      })
      .toBe(0);
    await walk(page, [{ name: 'beside the stop', radius: 60, to: STAND }]);
    await face(page, STOP);
    await expect
      .poll(async () => (await waitingBus(page)) !== null, {
        intervals: [100],
        timeout: 900_000
      })
      .toBe(true);
    const bus = (await waitingBus(page))!;
    await face(page, bus);
    await pressUntil(
      page,
      'KeyB',
      async () => (await attribute(page, 'passenger')) === 'true',
      'Board the bus',
      20_000
    );
    expect(await number(page, 'taxi-slot'), 'aboard slot 16').toBe(SLOT);
    expect(await attribute(page, 'stop-request'), 'no Stop Request').toBe(
      'false'
    );
    await expect
      .poll(async () => number(page, 'panel-stop'), { intervals: [100] })
      .toBe(WILMOT_AD_AGENCY);
  });

  const cash = await attribute(page, 'cash');
  await chapter.step(STEP.ride, async () => {
    await expect
      .poll(async () => number(page, 'cell'), {
        intervals: [100],
        timeout: 120_000
      })
      .not.toBe(BUS_STATION);
    await pressUntil(
      page,
      'KeyL',
      async () => (await attribute(page, 'stop-request')) === 'true',
      'Ask for the next stop'
    );
    expect(await attribute(page, 'passenger'), 'still aboard').toBe('true');
    await expect
      .poll(async () => attribute(page, 'passenger'), {
        intervals: [250],
        timeout: 300_000
      })
      .toBe('false');
    expect(await number(page, 'cell'), 'on foot at 09-14').toBe(
      WILMOT_AD_AGENCY
    );
    expect(await attribute(page, 'pilot'), 'on foot').toBe('none');
    expect(await attribute(page, 'cash'), 'the ride is free').toBe(cash);
    expect(
      await attribute(page, 'stop-request'),
      'the Stop Request outlasts the ride'
    ).toBe('true');
    await awaitMessage(page, 'NEWSFLASH', 10_000);
  });

  await chapter.finish();
});
