import { expect, test, type Page } from '@playwright/test';

import { Chapter, SteeringError } from '../core/ledger.ts';
import { takeOff } from './flight.ts';
import {
  boardFromCarried,
  placement,
  rotateTo,
  switchOn,
  takeTheEagle
} from './objects.ts';
import { CHAPTER_4 as STEP } from './route.ts';
import {
  attribute,
  expectAt,
  field,
  inventoryHead,
  islandAreas,
  message,
  pressUntil,
  row,
  rowShows,
  takeUntilHead
} from './session.ts';
import { descend, faceHeading, flyToBody, launch } from './space.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_ROOM,
  MEGA_TRADING_START,
  startFrom
} from './starts.ts';
import { local, structureOrigin, walkTo } from './steering.ts';
import { DAMOCLES } from './title.ts';
import { flyToEntrance, reboard, rideTo, type Parked } from './travel.ts';

/// Playthrough Chapter 4: from Chaldea on Gaea to the destruction of ICARUS, after ST Format 20
/// steps 7 and 8. Every leg is flown by keys from the built start; nothing is teleported.

const ICARUS = 'body-1';
/// The building at Ur City 09-02 whose Floor 10 holds the NOVABOMB, slot 163.
const UR_CITY_09_02 = 'gaea-ur-city-surface-29';
const EAGLE = 'object-slot-3';
/// The balance in hundredths, as the start sets it, and Lloyds' special reward for ICARUS
/// destroyed in time (docs/research/damocles-endgame.md). The start's accepted reward is a fresh
/// session's, which credits nothing.
const OPENING_BALANCE = 1_400_000;
const SPECIAL_REWARD = 2_500_000_000;
const SESSION_REWARD = 0;
/// All four NOVA TRIGGER bits of `$7872`, as `data-switches` prints them.
const ALL_SWITCHES = '78';
/// How far from the landed Eagle to walk before dropping the NOVABOMB, in world units.
const CLEAR_OF_THE_EAGLE = 500;

/// The panel's cash field, in hundredths.
const balance = async (page: Page): Promise<number> =>
  Number(
    ((await field(page, 'cash').textContent()) ?? '').replaceAll(/\D/g, '')
  );

/// Aboard on the ground: climb off it. A craft boarded at a door may face the building's wall,
/// and the climb flies forward, so where it does not leave the ground the player stops and turns
/// a quarter turn, as often as it takes.
const takeOffClear = async (page: Page): Promise<void> => {
  for (let turns = 0; ; turns += 1) {
    try {
      await takeOff(page);
      return;
    } catch (error) {
      if (!(error instanceof SteeringError) || turns === 3) {
        throw error;
      }
    }
    await page.keyboard.press('Space');
    await faceHeading(
      page,
      Number(await attribute(page, 'heading')) + Math.PI / 2
    );
  }
};

/// Aboard on the ground: climb off it and launch into space.
const intoSpace = async (page: Page): Promise<void> => {
  await takeOffClear(page);
  await launch(page);
};

test('Chapter 4: Chaldea to the destruction of ICARUS', async ({
  page
}, testInfo) => {
  // Two flights across Gaea and a crossing of space at the game's own speed.
  test.setTimeout(40 * 60_000);
  await page.goto('/damocles');
  const setup = await startFrom(page, {
    ...MEGA_TRADING_START,
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM)
  });
  const chapter = new Chapter(
    DAMOCLES,
    page,
    testInfo,
    'chapter-4',
    'Chaldea to the destruction of ICARUS',
    setup
  );
  const areas = await islandAreas(page);
  /// Where the Eagle lands on ICARUS, to walk back to.
  let parked: Parked | undefined;

  try {
    await chapter.step(STEP.novabomb, async () => {
      await boardFromCarried(page, MEGA_TRADING);
      await takeOffClear(page);
      const parked = await flyToEntrance(page, UR_CITY_09_02);
      await takeTheEagle(page, parked);
      await rideTo(page, UR_CITY_09_02, 10);
      await expectAt(page, areas, STEP.novabomb.target);
      await walkTo(
        page,
        UR_CITY_09_02,
        await placement(page, 163),
        'beside the NOVABOMB',
        300
      );
      await takeUntilHead(page, 'NOVABOMB');
    });

    await chapter.step(STEP.icarus, async () => {
      await boardFromCarried(page, UR_CITY_09_02);
      await intoSpace(page);
      await flyToBody(page, ICARUS);
      expect(await attribute(page, 'body')).toBe(ICARUS);
      await descend(page, 'ICARUS');
      expect(await attribute(page, 'body'), 'landed on ICARUS').toBe(ICARUS);
      expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
      parked = {
        at: {
          x: Number(await attribute(page, 'x')),
          z: Number(await attribute(page, 'z'))
        },
        craft: EAGLE
      };
      // A Drop within 128 units of a selection rests on it, and the Eagle supports nothing, so
      // the NOVABOMB is put down a walk away from it.
      await walkTo(
        page,
        null,
        { x: parked.at.x + CLEAR_OF_THE_EAGLE, z: parked.at.z },
        'clear of the Eagle',
        60
      );
      await rotateTo(page, 'NOVABOMB');
      await pressUntil(
        page,
        'd',
        async () => (await inventoryHead(page)) !== 'NOVABOMB',
        'drop the NOVABOMB'
      );
    });

    await chapter.step(STEP.detonate, async () => {
      if (parked === undefined) {
        throw new Error('the Eagle was not left on ICARUS');
      }
      await reboard(page, parked);
      await intoSpace(page);
      await rotateTo(page, 'HI-FI');
      const before = await balance(page);
      expect(before, 'the start’s balance').toBe(OPENING_BALANCE);
      await switchOn(page, 3);
      expect(await attribute(page, 'switches')).toBe(ALL_SWITCHES);
      await expect
        .poll(
          async () => (await attribute(page, 'destroyed-bodies')).split(' '),
          { message: 'ICARUS destroyed', timeout: 10_000 }
        )
        .toContain(ICARUS);
      if ((await attribute(page, 'drift')) === '') {
        throw new Error(
          'ICARUS was destroyed but the drift was not armed: too late on the impact clock?'
        );
      }
      await rowShows(page, await message(page, 'script16-inline-5'), 180);
      // Lloyds' credit comes before the State President's message and the promised reward
      // after it, with the last line, so the balance is read once that line has cleared.
      const last = await message(page, 'script16-inline-7');
      await rowShows(page, last, 120);
      await expect.poll(() => row(page), { timeout: 60_000 }).not.toBe(last);
      expect((await balance(page)) - before).toBe(
        SPECIAL_REWARD + SESSION_REWARD
      );
      expect(await attribute(page, 'screen')).not.toBe('dead');
    });
  } finally {
    await chapter.finish();
  }
});
