import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  UR_CITY_09_02,
  balance,
  detonate,
  landTheNovabomb,
  takeTheNovabomb
} from './novabomb.ts';
import { boardFromCarried, rotateTo, switchOn } from './objects.ts';
import { CHAPTER_4, ENDINGS } from './route.ts';
import type { Playing } from './run.ts';
import { attribute, message, rowShows } from './session.ts';
import { launch } from './space.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_ROOM,
  startFrom,
  type StartWithoutStand
} from './starts.ts';
import { local, structureOrigin } from './steering.ts';
import { takeOffClear } from './travel.ts';

/// The losing Damocles Endings and the carried NOVABOMB's deaths (#1048), an Evidence
/// Playthrough: no published solution describes them, so each ending's step cites
/// docs/research/damocles-endgame.md. Each is its own Playthrough Chapter from Chapter 4's start,
/// so one ending cannot spoil the next. Where an ending's lead-up is Chapter 4's, its steps are
/// Chapter 4's, cited to ST Format 20 as there.

const ICARUS = 'body-1';
const GAEA = 'body-8';
const ERIS = 'body-11';
const DAMOCLES = 'body-29';
/// Capital Spaceport on ERIS: the craft arrives over sea, and flies on to land here.
const CAPITAL_SPACEPORT = 'eris-surface-87';

/// A start in MEGA TRADING's trading room, from one of Chapter 4's built starts.
export const startEnding = async (
  page: Page,
  start: StartWithoutStand
): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    ...start,
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM)
  });
};

const destroyed = async (page: Page): Promise<string[]> =>
  (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean);

/// Wait for each of a Script's lines in turn, as the message bar presents them.
const linesShow = async (
  page: Page,
  ids: readonly string[],
  firstTimeout = 180
): Promise<void> => {
  for (const [index, id] of ids.entries()) {
    await rowShows(
      page,
      await message(page, id),
      index === 0 ? firstTimeout : 60
    );
  }
};

/// Aboard on the ground: climb off it and launch into space.
const intoSpace = async (page: Page): Promise<void> => {
  await takeOffClear(page);
  await launch(page);
};

/// With the NOVABOMB's last NOVA TRIGGER, the HI-FI, carried: switch it on.
const lastTrigger = async (page: Page): Promise<void> => {
  await rotateTo(page, 'HI-FI');
  await switchOn(page, 3);
};

/// 9.1: Chapter 4's route with under 5,990 s left. ICARUS falls, the drift is not armed, and
/// `$11` says it is too late; nothing is credited.
export const playTooLate = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  let parked: Awaited<ReturnType<typeof landTheNovabomb>> | undefined;
  await chapter.step(CHAPTER_4.novabomb, () =>
    takeTheNovabomb(page, areas, CHAPTER_4.novabomb.target)
  );
  await chapter.step(CHAPTER_4.icarus, async () => {
    parked = await landTheNovabomb(page, ICARUS, 'ICARUS');
  });
  await chapter.step(ENDINGS.tooLate, async () => {
    if (parked === undefined) {
      throw new Error('the Eagle was not left on ICARUS');
    }
    const before = await detonate(page, parked, ICARUS, 'ICARUS');
    expect(await attribute(page, 'drift'), 'too late: no drift armed').toBe('');
    await linesShow(page, ['script17-inline-1', 'script17-inline-2']);
    expect(await balance(page), 'nothing credited').toBe(before);
    expect(await destroyed(page), 'ICARUS alone destroyed').toEqual([ICARUS]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 9.2 and 9.3: on GAEA, wait for the impact. DAMOCLES and ERIS fall and `$0F` presents the
/// accepted or the refusal text; the balance does not change.
export const playClockOut =
  (accepted: boolean) =>
  async ({ chapter, page }: Playing): Promise<void> => {
    await chapter.step(
      accepted ? ENDINGS.clockAccepted : ENDINGS.clockRefused,
      async () => {
        const before = await balance(page);
        await expect
          .poll(() => destroyed(page), {
            message: 'DAMOCLES and ERIS destroyed at zero',
            timeout: 240_000
          })
          .toEqual(expect.arrayContaining([DAMOCLES, ERIS]));
        await linesShow(
          page,
          accepted
            ? [1, 2, 3, 4, 5].map(line => `script15-inline-${line}`)
            : [6, 7, 8, 9, 10].map(line => `script15-inline-${line}`),
          120
        );
        expect(await balance(page), 'no change to the balance').toBe(before);
        expect(
          new Set(await destroyed(page)),
          'DAMOCLES and ERIS alone destroyed'
        ).toEqual(new Set([DAMOCLES, ERIS]));
        expect(await attribute(page, 'screen')).not.toBe('dead');
      }
    );
  };

/// 9.4: the NOVABOMB landed on ERIS and set off from space. ERIS alone falls and `$13` asks
/// whether the mission was understood.
export const playOnEris = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(CHAPTER_4.novabomb, () =>
    takeTheNovabomb(page, areas, CHAPTER_4.novabomb.target)
  );
  await chapter.step(ENDINGS.onEris, async () => {
    const parked = await landTheNovabomb(page, ERIS, 'ERIS', CAPITAL_SPACEPORT);
    await detonate(page, parked, ERIS, 'ERIS');
    await linesShow(
      page,
      [1, 2, 3, 4].map(line => `script19-inline-${line}`)
    );
    expect(await destroyed(page), 'ERIS alone destroyed').toEqual([ERIS]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 9.5: the last trigger switched on from space while the NOVABOMB still lies in Ur City. GAEA
/// alone falls and `$0E` reports the disaster.
export const playGaea = async ({ chapter, page }: Playing): Promise<void> => {
  await chapter.step(ENDINGS.gaea, async () => {
    await boardFromCarried(page, MEGA_TRADING);
    await intoSpace(page);
    await lastTrigger(page);
    await expect
      .poll(() => destroyed(page), {
        message: 'GAEA destroyed',
        timeout: 10_000
      })
      .toEqual([GAEA]);
    await linesShow(
      page,
      [1, 2, 3, 4].map(line => `script14-inline-${line}`)
    );
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 9.6: the NOVABOMB carried, the last trigger switched on in Ur City 09-02. GAEA falls with
/// the player on it, who dies too close.
export const playCarriedOnBody = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(CHAPTER_4.novabomb, () =>
    takeTheNovabomb(page, areas, CHAPTER_4.novabomb.target)
  );
  await chapter.step(ENDINGS.carriedOnBody, async () => {
    await lastTrigger(page);
    await expect
      .poll(() => destroyed(page), {
        message: 'GAEA destroyed',
        timeout: 10_000
      })
      .toEqual([GAEA]);
    await linesShow(page, ['system-string-35'], 30);
    await expect
      .poll(() => attribute(page, 'screen'), { timeout: 30_000 })
      .toBe('dead');
  });
};

/// 9.7: the NOVABOMB carried into space and the last trigger switched on. No Body falls and the
/// player blows themselves up.
export const playCarriedInSpace = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(CHAPTER_4.novabomb, () =>
    takeTheNovabomb(page, areas, CHAPTER_4.novabomb.target)
  );
  await chapter.step(ENDINGS.carriedInSpace, async () => {
    await boardFromCarried(page, UR_CITY_09_02);
    await intoSpace(page);
    await lastTrigger(page);
    await linesShow(page, ['system-string-34'], 30);
    await expect
      .poll(() => attribute(page, 'screen'), { timeout: 30_000 })
      .toBe('dead');
    expect(await destroyed(page), 'no Body destroyed').toEqual([]);
  });
};
