import { expect, test } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import {
  attribute,
  awaitMessage,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for the TOURCRAFT's return flight (#1254;
/// `docs/research/mercenary-iii-tolosa-onward-services.md` "Question 2" and
/// `docs/research/mercenary-iii-tourcraft-return-timing.md`):
///
/// 1. Start on foot on TOLOSA at the end of the outward TOURCRAFT Flight, facing the TOURCRAFT.
/// 2. Board it with B: the return flight's pilot script `$2A` starts.
/// 3. The recorded flight lands on METIS and sets the player down on foot at METIS SPACEPORT
///    `02-00`, with the cash unchanged.

const METIS = 60;
const TOLOSA = 100;
const SPACEPORT = 0x02;

const NOTE = 'mercenary-iii-tolosa-onward-services.md';
const SECTION = 'Question 2: the TOURCRAFT return';

const STEP = {
  board: {
    cite: { note: NOTE, section: SECTION },
    id: 'R.1',
    proves:
      'B at the TOURCRAFT on TOLOSA boards the return flight, and its pilot offers the craft for the return flight',
    says: 'Board the TOURCRAFT with B.',
    target: { body: 'TOLOSA' }
  },
  land: {
    cite: { note: NOTE, section: SECTION },
    id: 'R.2',
    proves:
      'the return flight lands on METIS and sets the player down on foot at METIS SPACEPORT 02-00 with the cash unchanged',
    says: 'Ride the flight until it sets you down on METIS.',
    target: { body: 'METIS' }
  }
} as const satisfies Record<string, SolutionStep>;

test('Evidence Playthrough: the TOURCRAFT back from TOLOSA to METIS', async ({
  page
}, testInfo) => {
  test.setTimeout(900_000);
  const setup = await startFrom(page, {
    actions: [{ action: 'body', name: 'TOLOSA' }, { action: 'settle' }],
    assumes: [
      'standing on foot on TOLOSA at 01-00 at the end of the outward TOURCRAFT Flight, facing the TOURCRAFT (the console’s switch to TOLOSA runs the recorded outward flight to its terminal frame)'
    ]
  });
  expect(await number(page, 'location'), 'on TOLOSA ($64)').toBe(TOLOSA);
  expect(await attribute(page, 'pilot'), 'on foot').toBe('none');
  await listenToMessages(page);
  const cash = await attribute(page, 'cash');

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'tourcraft-return',
    'The TOURCRAFT back from TOLOSA to METIS',
    setup
  );

  await chapter.step(STEP.board, async () => {
    await pressUntil(
      page,
      'KeyB',
      async () => (await attribute(page, 'pilot')) === 'tourcraft',
      'Board the TOURCRAFT'
    );
    await awaitMessage(page, 'RETURN FLIGHT', 120_000);
  });

  await chapter.step(STEP.land, async () => {
    await expect
      .poll(async () => number(page, 'location'), {
        intervals: [500],
        timeout: 600_000
      })
      .toBe(METIS);
    await expect
      .poll(async () => attribute(page, 'pilot'), {
        intervals: [500],
        timeout: 300_000
      })
      .toBe('none');
    expect(await number(page, 'cell'), 'on foot at 02-00').toBe(SPACEPORT);
    expect(await attribute(page, 'cash'), 'the flight is free').toBe(cash);
  });

  await chapter.finish();
});
