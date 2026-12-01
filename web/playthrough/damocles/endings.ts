import { expect, type Page } from '@playwright/test';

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
import { attribute, message, row, rowShows } from './session.ts';
import { launch } from './space.ts';
import { AUTHORS_HOUSE, MEGA_TRADING } from './starts.ts';
import { takeOffClear } from './travel.ts';

/// The losing Damocles Endings and the carried NOVABOMB's deaths (#1048), an Evidence
/// Playthrough: no published solution describes them, so each ending's step cites
/// docs/research/damocles-endgame.md. Each is its own Playthrough Chapter from Chapter 4's start,
/// so one ending cannot spoil the next. Where an ending's lead-up is Chapter 4's, its steps are
/// Chapter 4's, cited to ST Format 20 as there.

const ICARUS = 'body-1';
const GAEA = 'body-8';
const ERIS = 'body-11';
const DION = 'body-4';
const DAMOCLES = 'body-29';
/// The unravelling's cursor starts at DAMOCLES, Body 29, and steps down to DIALIS, Body 0.
const BODY_COUNT = 30;
/// Capital Spaceport on ERIS: the craft arrives over sea, and flies on to land here.
const CAPITAL_SPACEPORT = 'eris-surface-87';

const destroyed = async (page: Page): Promise<string[]> =>
  (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean);

/// Wait for each of a Script's lines in turn, as the message bar presents them.
export const linesShow = async (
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

/// Wait for a Script's last line to leave the message bar, so anything the Script credits
/// after its last line has been credited before the balance is read.
export const scriptDone = async (page: Page, lastId: string): Promise<void> => {
  const last = await message(page, lastId);
  await expect.poll(() => row(page), { timeout: 60_000 }).not.toBe(last);
};

/// The impact clock on the first frame that shows every one of `bodies` destroyed: the frame
/// publishes both together.
const clockWhenDestroyed = async (
  page: Page,
  bodies: readonly string[],
  timeout: number
): Promise<number> => {
  const handle = await page.waitForFunction(
    wanted => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const gone = (frame.dataset['destroyedBodies'] ?? '').split(' ');
      return wanted.every(body => gone.includes(body))
        ? { seconds: Number(frame.dataset['impactSeconds']) }
        : null;
    },
    bodies,
    { polling: 'raf', timeout }
  );
  return (await handle.jsonValue())!.seconds;
};

/// What the frame shows on the first frame `text` is on the message bar: the destroyed Bodies, in
/// the order they fell, the space position, empty off space, and the screen.
const frameWhenRowShows = async (
  page: Page,
  text: string,
  timeoutSeconds: number
): Promise<{ destroyed: string[]; screen: string; space: string }> => {
  const handle = await page.waitForFunction(
    wanted => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      return frame.dataset['damoclesRow'] === wanted
        ? {
            destroyed: frame.dataset['destroyedBodies'] ?? '',
            screen: frame.dataset['screen'] ?? '',
            space: frame.dataset['spacePosition'] ?? ''
          }
        : null;
    },
    text,
    { polling: 'raf', timeout: timeoutSeconds * 1000 }
  );
  const seen = (await handle.jsonValue())!;
  return { ...seen, destroyed: seen.destroyed.split(' ').filter(Boolean) };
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
    await scriptDone(page, 'script17-inline-2');
    expect(
      await balance(page),
      'nothing credited, though 20 million was promised'
    ).toBe(before);
    expect(await destroyed(page), 'ICARUS alone destroyed').toEqual([ICARUS]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 9.2 and 9.3: on GAEA, wait for the impact. DAMOCLES and ERIS fall and `$0F` presents the
/// accepted or the refusal text at zero; the balance does not change, though the accepted
/// offer promised 20 million.
export const playClockOut =
  (accepted: boolean) =>
  async ({ chapter, page }: Playing): Promise<void> => {
    await chapter.step(
      accepted ? ENDINGS.clockAccepted : ENDINGS.clockRefused,
      async () => {
        const before = await balance(page);
        expect(
          Number(await attribute(page, 'impact-seconds')),
          'the impact still ahead'
        ).toBeLessThan(0);
        const atImpact = await clockWhenDestroyed(
          page,
          [DAMOCLES, ERIS],
          240_000
        );
        expect(
          atImpact,
          'DAMOCLES and ERIS destroyed at zero'
        ).toBeGreaterThanOrEqual(0);
        expect(
          atImpact,
          'DAMOCLES and ERIS destroyed at zero'
        ).toBeLessThanOrEqual(1);
        await linesShow(
          page,
          accepted
            ? [1, 2, 3, 4, 5].map(line => `script15-inline-${line}`)
            : [6, 7, 8, 9, 10].map(line => `script15-inline-${line}`),
          120
        );
        await scriptDone(
          page,
          accepted ? 'script15-inline-5' : 'script15-inline-10'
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

/// 9.8: the NOVABOMB landed on DION, where the AUTHORS COMPUTER still is, and set off from space.
/// The craft flies on to Authors House to land: below its arrival DION may be sea.
/// DION and the computer fall, `$01` reports it, and the unravelling destroys every other Body from
/// DAMOCLES down to DIALIS, DION's turn costing nothing; the 30th fires `$1A`. In space the player
/// lives, and `$1A`'s second part follows its 4,500-frame wait.
export const playUnravelling = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(CHAPTER_4.novabomb, () =>
    takeTheNovabomb(page, areas, CHAPTER_4.novabomb.target)
  );
  await chapter.step(ENDINGS.unravelling, async () => {
    const parked = await landTheNovabomb(page, DION, 'DION', AUTHORS_HOUSE);
    // `$01` can fire in the pass after the blast, so it is watched for from before the switch.
    const unravelling = await message(page, 'script1-inline-1');
    await Promise.all([
      rowShows(page, unravelling, 600),
      detonate(page, parked, DION, 'DION')
    ]);
    await linesShow(page, ['script1-inline-2', 'script1-inline-3'], 60);
    expect(
      await attribute(page, 'unravel'),
      'the unravelling running'
    ).not.toBe('');
    const order = [
      DION,
      ...Array.from(
        { length: BODY_COUNT },
        (_, index) => `body-${BODY_COUNT - 1 - index}`
      ).filter(body => body !== DION)
    ];
    // Read on the frame `$1A` first shows: every Body down to DIALIS already fallen.
    const congratulations = await frameWhenRowShows(
      page,
      await message(page, 'script26-inline-1'),
      900
    );
    expect(
      congratulations.destroyed,
      'DION, then DAMOCLES down to DIALIS, before $1A'
    ).toEqual(order);
    expect(congratulations.space, 'in space when $1A shows').not.toBe('');
    expect(congratulations.screen).not.toBe('dead');
    await linesShow(page, ['script26-inline-2', 'script26-inline-3'], 60);
    const stillHere = await frameWhenRowShows(
      page,
      await message(page, 'script26-inline-4'),
      150
    );
    expect(stillHere.space, 'still in space after the wait').not.toBe('');
    expect(stillHere.screen).not.toBe('dead');
  });
};
