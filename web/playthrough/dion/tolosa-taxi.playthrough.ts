import { expect, test, type Page } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import {
  attribute,
  listenToMessages,
  messages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, walk } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for TOLOSA's taxi (#1253; `docs/research/mercenary-iii-services-census.md`
/// and `docs/research/mercenary-iii-tolosa-onward-services.md`):
///
/// 1. Start on foot at the end of the TOURCRAFT arrival on `TOLOSA` (`$64`), cell `01-00`, where
///    the TOURCRAFT pilot tells the player to call Mr Bil's taxi service.
/// 2. Show the TAXICARD (`NumpadEnter`) and call (`NumpadMultiply`): the free taxi in slot 16
///    stops in the player's cell and waits.
/// 3. Board it (`B`) and step the destinations (`NumpadAdd`): the only one is
///    `P C BIL HQ BUILDING` (`02-01`).
/// 4. Start (`NumpadMultiply`): the taxi drives route points 1 to 6 and stops at the destination;
///    `L` sets the player down on foot at `02-01`. The ride is free, so the cash does not change.
///    The driver plays the first trip's Driver Script `$35` once (#1262), as the original did.

const TOLOSA = 0x64;
const ARRIVAL_CELL = 0x01;
const BIL_HQ = 0x12;
const TAXI = 16;

const CENSUS = 'mercenary-iii-services-census.md';
const TOLOSA_NOTE = 'mercenary-iii-tolosa-onward-services.md';

const STEP = {
  board: {
    cite: { note: TOLOSA_NOTE, section: 'Question 1: the TOLOSA taxi' },
    id: 'T.2',
    proves:
      'B admits the player to slot 16, and + offers one destination, P C BIL HQ BUILDING (02-01)',
    says: 'Walk up to the taxi, board it with B and select a destination with +.',
    target: { body: 'TOLOSA' }
  },
  call: {
    cite: { note: CENSUS, section: 'Question 3: why a called taxi stops' },
    id: 'T.1',
    proves:
      'the call is set at once and TOLOSA’s taxi (slot 16) stops in the player’s cell, 01-00, and waits (C = 2)',
    says: 'Show the TAXICARD and press * to call the taxi.',
    target: { body: 'TOLOSA' }
  },
  ride: {
    cite: { note: TOLOSA_NOTE, section: 'Question 1: the TOLOSA taxi' },
    id: 'T.3',
    proves:
      'Start drives the taxi through route points 1 to 6 to P C BIL HQ BUILDING while the driver plays the first trip’s Driver Script $35, and L sets the player down on foot at 02-01 with the cash unchanged',
    says: 'Press * to start, wait for the taxi to stop, and leave it with L.',
    target: { body: 'TOLOSA' }
  }
} as const satisfies Record<string, SolutionStep>;

/// Each fleet service's position, from `data-services` (`slot:x:z`).
const service = async (page: Page, slot: number) => {
  const entry = (await attribute(page, 'services'))
    .split(' ')
    .map(item => item.split(':').map(Number))
    .find(([s]) => s === slot);
  if (entry === undefined) {
    throw new Error(`no service in slot ${slot}`);
  }
  return { x: entry[1]!, z: entry[2]! };
};

/// The ridden taxi's route points, each once, until the ride's stop settles at its destination.
const ridePoints = (page: Page): Promise<readonly number[]> =>
  page.evaluate(async () => {
    const screen = document.querySelector<HTMLElement>('#screen')!;
    const points: number[] = [];
    const deadline = performance.now() + 120_000;
    for (;;) {
      await new Promise<void>(resolve =>
        requestAnimationFrame(() => resolve())
      );
      const { counter, destination, start, taxiPoint } = screen.dataset;
      if (taxiPoint !== undefined && taxiPoint !== '') {
        const point = Number(taxiPoint);
        if (points.at(-1) !== point) {
          points.push(point);
        }
      }
      if (start === 'false' && destination === '0' && counter === '2') {
        return points;
      }
      if (performance.now() > deadline) {
        throw new Error(`the ride did not settle; points ${points.join(',')}`);
      }
    }
  });

test('Evidence Playthrough: TOLOSA’s taxi to P C BIL HQ BUILDING', async ({
  page
}, testInfo) => {
  test.setTimeout(600_000);
  const setup = await startFrom(page, {
    actions: [{ action: 'body', name: 'TOLOSA' }, { action: 'settle' }],
    assumes: [
      'standing on foot on TOLOSA at 01-00 at the end of the TOURCRAFT arrival (the console’s switch to TOLOSA runs the recorded arrival to its terminal frame)'
    ]
  });
  expect(await number(page, 'location'), 'on TOLOSA ($64)').toBe(TOLOSA);
  expect(await number(page, 'cell'), 'at 01-00').toBe(ARRIVAL_CELL);
  expect(await attribute(page, 'pilot'), 'on foot').toBe('none');
  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'tolosa-taxi',
    'TOLOSA’s taxi to P C BIL HQ BUILDING',
    setup
  );

  await chapter.step(STEP.call, async () => {
    // The TAXICARD opens its panel once (`activate` does nothing when it is open), and keys
    // are taken once its reveal has finished.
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
    await pressUntil(
      page,
      'NumpadMultiply',
      async () => (await attribute(page, 'call')) === 'true',
      'Call the taxi'
    );
    await expect
      .poll(async () => attribute(page, 'counter'), {
        intervals: [250],
        timeout: 120_000
      })
      .toBe('2');
  });

  const cash = await attribute(page, 'cash');
  await chapter.step(STEP.board, async () => {
    const at = await service(page, TAXI);
    const x = Number(await attribute(page, 'x'));
    const z = Number(await attribute(page, 'z'));
    const away = Math.hypot(x - at.x, z - at.z) || 1;
    await walk(page, [
      {
        name: 'up to the taxi',
        radius: 60,
        to: {
          x: at.x + ((x - at.x) * 250) / away,
          z: at.z + ((z - at.z) * 250) / away
        }
      }
    ]);
    await face(page, at);
    await pressUntil(
      page,
      'KeyB',
      async () => (await attribute(page, 'passenger')) === 'true',
      'Board the taxi'
    );
    expect(await attribute(page, 'taxi-slot'), 'aboard slot 16').toBe(
      String(TAXI)
    );
    for (let press = 0; press < 3; press += 1) {
      await pressUntil(
        page,
        'NumpadAdd',
        async () => (await number(page, 'destination')) === BIL_HQ,
        'Select P C BIL HQ BUILDING'
      );
      await page.waitForTimeout(250);
    }
    expect(
      await number(page, 'destination'),
      'P C BIL HQ BUILDING is the only destination'
    ).toBe(BIL_HQ);
  });

  await chapter.step(STEP.ride, async () => {
    // A Start while another script runs drops its Driver Script (`$55A1A`): the New Game's
    // opening messages, still running after the switch, must finish first.
    await expect
      .poll(async () => attribute(page, 'script-active'), {
        intervals: [250],
        timeout: 180_000
      })
      .toBe('false');
    const heard = (await messages(page)).length;
    await pressUntil(
      page,
      'NumpadMultiply',
      async () => (await attribute(page, 'start')) === 'true',
      'Start the ride'
    );
    expect(await ridePoints(page), 'route points 1 to 6').toEqual([
      0, 1, 2, 3, 4, 5, 6
    ]);
    await pressUntil(
      page,
      'KeyL',
      async () => (await attribute(page, 'passenger')) === 'false',
      'Leave the taxi'
    );
    expect(await number(page, 'cell'), 'on foot at 02-01').toBe(BIL_HQ);
    expect(await attribute(page, 'pilot'), 'on foot').toBe('none');
    expect(await attribute(page, 'cash'), 'the ride is free').toBe(cash);
    // `$35` greets the player as Mr Bil's guest and ends at his headquarters.
    // Only what was heard since Start: `awaitMessage` searches the whole history.
    await expect
      .poll(
        async () =>
          (await messages(page))
            .slice(heard)
            .some(m => m.includes('DO PLEASE GO STRAIGHT INTO RECEPTION')),
        { intervals: [250], timeout: 180_000 }
      )
      .toBe(true);
    expect(
      (await messages(page)).slice(heard).some(m => m.includes('HELLO AGAIN')),
      'the first trip plays $35, not $43'
    ).toBe(false);
  });

  await chapter.finish();
});
