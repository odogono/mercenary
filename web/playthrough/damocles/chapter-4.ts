import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  boardFromCarried,
  placement,
  rotateTo,
  switchOn,
  takeTheEagle
} from './objects.ts';
import { CHAPTER_4 as STEP } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  expectAt,
  field,
  inventoryHead,
  message,
  pressUntil,
  row,
  rowShows,
  takeUntilHead
} from './session.ts';
import { descend, flyToBody, launch } from './space.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_ROOM,
  MEGA_TRADING_START,
  startFrom
} from './starts.ts';
import { local, structureOrigin, walkTo } from './steering.ts';
import {
  flyToEntrance,
  reboard,
  rideTo,
  takeOffClear,
  type Parked
} from './travel.ts';

/// Playthrough Chapter 4: from Chaldea on Gaea to the destruction of ICARUS, after ST Format 20
/// steps 7 and 8. Every leg is flown by keys from the built start; nothing is teleported.

const ICARUS = 'body-1';
/// The building at Ur City 09-02 whose Floor 10 holds the NOVABOMB, slot 163.
const UR_CITY_09_02 = 'gaea-ur-city-surface-29';
const EAGLE = 'object-slot-3';
/// The balance in hundredths, as the start sets it and a played Chapter 3 leaves it, and Lloyds'
/// special reward for ICARUS destroyed in time (docs/research/damocles-endgame.md).
const OPENING_BALANCE = 1_400_000;
const SPECIAL_REWARD = 2_500_000_000;
/// All four NOVA TRIGGER bits of `$7872`, as `data-switches` prints them.
const ALL_SWITCHES = '78';
/// How far from the landed Eagle to walk before dropping the NOVABOMB, in world units.
const CLEAR_OF_THE_EAGLE = 500;

/// The panel's cash field, in hundredths.
const balance = async (page: Page): Promise<number> =>
  Number(
    ((await field(page, 'cash').textContent()) ?? '').replaceAll(/\D/g, '')
  );

/// Aboard on the ground: climb off it and launch into space.
const intoSpace = async (page: Page): Promise<void> => {
  await takeOffClear(page);
  await launch(page);
};

/// Chapter 4's built start: in MEGA TRADING's trading room with the HI-FI just bought.
export const startChapter4 = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    ...MEGA_TRADING_START,
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM)
  });
};

interface Chapter4Expectations {
  /// Objects an earlier chapter left carried, which must still be carried once ICARUS is
  /// destroyed.
  readonly alsoCarried?: readonly string[];
  /// The State President's promised reward, in hundredths, credited after Lloyds'.
  readonly sessionReward: number;
}

/// The built start's reward: a fresh session's accepted offer, which credits nothing.
export const BUILT_START_REWARD = 0;
/// The 20 million Chapter 1's haggle reaches, in hundredths.
export const HAGGLED_REWARD = 2_000_000_000;

/// Play Chapter 4's steps from MEGA TRADING's trading room to ICARUS destroyed.
export const playChapter4 = async (
  { areas, chapter, page }: Playing,
  { alsoCarried = [], sessionReward }: Chapter4Expectations
): Promise<void> => {
  /// Where the Eagle lands on ICARUS, to walk back to.
  let parked: Parked | undefined;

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
    expect((await balance(page)) - before).toBe(SPECIAL_REWARD + sessionReward);
    expect(await attribute(page, 'screen')).not.toBe('dead');
    for (const name of alsoCarried) {
      await rotateTo(page, name);
    }
  });
};
