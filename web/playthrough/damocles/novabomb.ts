import { expect, type Page } from '@playwright/test';

import type { Target } from '../core/ledger.ts';
import { flyTo } from './flight.ts';
import {
  boardFromCarried,
  placement,
  rotateTo,
  switchOn,
  takeTheEagle
} from './objects.ts';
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
import { crossTo, descend, launch } from './space.ts';
import { MEGA_TRADING } from './starts.ts';
import { walkTo } from './steering.ts';
import {
  entranceOf,
  flyToEntrance,
  reboard,
  rideTo,
  takeOffClear,
  type Parked
} from './travel.ts';

/// The NOVABOMB endings' shared legs (docs/research/damocles-endgame.md): fetch the bomb from Ur
/// City, land it on a Body, then switch the last NOVA TRIGGER on from space. Chapter 4 lands it on
/// ICARUS, Chapter 6 on DAMOCLES.

/// The building at Ur City 09-02 whose Floor 10 holds the NOVABOMB, slot 163.
export const UR_CITY_09_02 = 'gaea-ur-city-surface-29';
const EAGLE = 'object-slot-3';
/// All four NOVA TRIGGER bits of `$7872`, as `data-switches` prints them.
const ALL_SWITCHES = '78';
/// How far from the landed Eagle to walk before dropping the NOVABOMB, in world units.
const CLEAR_OF_THE_EAGLE = 500;

/// The built start's reward: a fresh session's accepted offer, which credits nothing.
export const BUILT_START_REWARD = 0;
/// The 20 million Chapter 1's haggle reaches, in hundredths.
export const HAGGLED_REWARD = 2_000_000_000;

/// The panel's cash field, in hundredths.
export const balance = async (page: Page): Promise<number> =>
  Number(
    ((await field(page, 'cash').textContent()) ?? '').replaceAll(/\D/g, '')
  );

/// Aboard on the ground: climb off it and launch into space.
const intoSpace = async (page: Page): Promise<void> => {
  await takeOffClear(page);
  await launch(page);
};

/// From MEGA TRADING's trading room with the Eagle carried: fly it to Ur City 09-02 and take the
/// NOVABOMB from Floor 10.
export const takeTheNovabomb = async (
  page: Page,
  areas: ReadonlyMap<string, string>,
  target: Target
): Promise<void> => {
  await boardFromCarried(page, MEGA_TRADING);
  await takeOffClear(page);
  const parked = await flyToEntrance(page, UR_CITY_09_02);
  await takeTheEagle(page, parked);
  await rideTo(page, UR_CITY_09_02, 10);
  await expectAt(page, areas, target);
  await walkTo(
    page,
    UR_CITY_09_02,
    await placement(page, 163),
    'beside the NOVABOMB',
    300
  );
  await takeUntilHead(page, 'NOVABOMB');
};

/// With the NOVABOMB carried in Ur City 09-02: launch, cross space to `body`, land, and drop the
/// bomb a walk away from the Eagle. Resolves where the Eagle was left, to walk back to. The craft
/// lands where it arrives, unless `landAt` names a structure to fly on to: a Body that is mostly
/// sea, such as ERIS, may have none below the arrival.
export const landTheNovabomb = async (
  page: Page,
  body: string,
  name: string,
  landAt?: string
): Promise<Parked> => {
  await boardFromCarried(page, UR_CITY_09_02);
  await intoSpace(page);
  await crossTo(page, body);
  expect(await attribute(page, 'body')).toBe(body);
  // From space the descent can drift a long way short of the door, so a landing on the way
  // counts: the bomb needs only solid ground on the Body.
  await (landAt === undefined
    ? descend(page, name)
    : flyTo(page, await entranceOf(page, landAt), landAt, {
        landAnywhere: true,
        timeoutSeconds: 600
      }));
  expect(await attribute(page, 'body'), `landed on ${name}`).toBe(body);
  expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
  const parked = {
    at: {
      x: Number(await attribute(page, 'x')),
      z: Number(await attribute(page, 'z'))
    },
    craft: EAGLE
  };
  // A Drop within 128 units of a selection rests on it, and the Eagle supports nothing, so the
  // NOVABOMB is put down a walk away from it.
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
  return parked;
};

/// Back aboard the Eagle where it was left: launch into space and switch NOVA TRIGGER 3, the
/// HI-FI, on, then wait for `body` to be destroyed. Resolves the balance before the switch.
export const detonate = async (
  page: Page,
  parked: Parked,
  body: string,
  name: string
): Promise<number> => {
  await reboard(page, parked);
  await intoSpace(page);
  await rotateTo(page, 'HI-FI');
  const before = await balance(page);
  await switchOn(page, 3);
  expect(await attribute(page, 'switches')).toBe(ALL_SWITCHES);
  await expect
    .poll(async () => (await attribute(page, 'destroyed-bodies')).split(' '), {
      message: `${name} destroyed`,
      timeout: 10_000
    })
    .toContain(body);
  return before;
};

/// Lloyds' special reward, `$10`'s: wait for `system-string-50` and for the balance to have
/// risen by `amount` alone since `before`, before the State President's message pays the promised
/// reward. The credit can lag the line by more than a few seconds where the game runs slowly, as
/// on a CI runner, so the wait is a minute.
export const lloydsReward = async (
  page: Page,
  before: number,
  amount: number
): Promise<void> => {
  await rowShows(page, await message(page, 'system-string-50'), 60);
  await expect
    .poll(async () => (await balance(page)) - before, {
      message: 'Lloyds’ special reward alone',
      timeout: 60_000
    })
    .toBe(amount);
};

/// The State President's message and promised reward (`$12`'s body, which `$10` runs after
/// Lloyds' lines): wait for its last line to clear, so the reward is credited.
export const presidentsReward = async (page: Page): Promise<void> => {
  await rowShows(page, await message(page, 'script16-inline-5'), 180);
  await rowShows(page, await message(page, 'script16-inline-6'), 60);
  const last = await message(page, 'script16-inline-7');
  await rowShows(page, last, 120);
  await expect.poll(() => row(page), { timeout: 60_000 }).not.toBe(last);
};
