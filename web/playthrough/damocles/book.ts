import { expect, type Page } from '@playwright/test';

import { linesShow, scriptDone } from './endings.ts';
import { flyTo } from './flight.ts';
import { balance, presidentsReward } from './novabomb.ts';
import { boardFromCarried, placement, rotateTo } from './objects.ts';
import { BOOK as STEP } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  expectAt,
  inventoryHead,
  message,
  rowShows,
  takeUntilHead
} from './session.ts';
import { crossTo, launch } from './space.ts';
import {
  BOOK_HOUSE,
  BOOK_PRICE,
  CRYSTAL_PYRAMID,
  MEGA_TRADING
} from './starts.ts';
import { walkTo } from './steering.ts';
import { entranceOf, takeOffClear } from './travel.ts';

/// The BOOK endings (#1050), an Evidence Playthrough after docs/research/damocles-endgame.md,
/// "What was found", item 2: a Read of a BOOK page with the MAGIC CRYSTAL carried grants that
/// page's wish, and every wish takes the crystal.

const MIDAS = 'body-2';
const CRYSTAL_SLOT = 95;
const BOOK_SLOT = 131;
const CRYSTAL = 'MAGIC CRYSTAL';
const BOOK = 'BOOK';
const DAMOCLES = 'body-29';
/// Lloyds' special reward and the 20 million the start's accepted offer promised, in hundredths.
const SPECIAL_REWARD = 2_500_000_000;
const PROMISED_REWARD = 2_000_000_000;
/// `WISH_DRIFT`, `$FFFFEDCC`: page 5 arms the drift with it.
const WISH_DRIFT = String(-0x12_34);

const centreBox = (page: Page) =>
  page.locator('#panel-damocles [data-panel-control=centre]');

const destroyed = async (page: Page): Promise<string[]> =>
  (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean);

/// Each name the Carried Stack shows at its head as it is turned round once more than `turns`.
const carriedNames = async (page: Page, turns = 3): Promise<Set<string>> => {
  const names = new Set<string>();
  for (let turn = 0; turn <= turns; turn += 1) {
    // The label scrolls in, so the head is read once it has settled.
    let head = '';
    await expect
      .poll(async () => {
        const now = await inventoryHead(page);
        const settled = now === head;
        head = now;
        return settled;
      })
      .toBe(true);
    names.add(head);
    await page.keyboard.press('[');
  }
  return names;
};

/// Walk to a resident's placement inside `instance` and take it.
const fetchResident = async (
  page: Page,
  instance: string,
  slot: number,
  name: string
): Promise<void> => {
  await walkTo(
    page,
    instance,
    await placement(page, slot),
    `beside the ${name}`,
    300
  );
  await takeUntilHead(page, name);
};

/// 8.1: from Chapter 4's start in MEGA TRADING, board the carried Eagle, cross space to MIDAS,
/// land at THE MIDAS PROJECT's copy at 2364,376, walk in and take the MAGIC CRYSTAL. MIDAS is one
/// field of that structure, so the craft lands wherever it touches down near the door.
export const playCrystal = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.crystal, async () => {
    await boardFromCarried(page, MEGA_TRADING);
    await takeOffClear(page);
    await launch(page);
    await crossTo(page, MIDAS);
    await flyTo(
      page,
      await entranceOf(page, CRYSTAL_PYRAMID),
      CRYSTAL_PYRAMID,
      { landAnywhere: true, timeoutSeconds: 600 }
    );
    expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
    await expectAt(page, areas, STEP.crystal.target);
    await fetchResident(page, CRYSTAL_PYRAMID, CRYSTAL_SLOT, CRYSTAL);
    expect(await inventoryHead(page)).toBe(CRYSTAL);
  });
};

/// 8.2: walk into the Trading Post at Eris 13,15 and buy the BOOK.
const fetchBook = async ({ areas, chapter, page }: Playing): Promise<void> => {
  await chapter.step(STEP.book, async () => {
    await expectAt(page, areas, STEP.book.target);
    const before = await balance(page);
    await fetchResident(page, BOOK_HOUSE, BOOK_SLOT, BOOK);
    expect(before - (await balance(page)), 'the BOOK’s Price paid').toBe(
      BOOK_PRICE
    );
    expect(await carriedNames(page), 'the BOOK and the crystal').toEqual(
      new Set([BOOK, CRYSTAL])
    );
  });
};

/// Open the BOOK, page to `pageNumber` with `.` (the keypad `+`) and Read it with `P` (`*`).
/// `firstLine`, the id of the wish's first line, is watched for from before the Read.
const readPage = async (
  page: Page,
  pageNumber: number,
  firstLine: string
): Promise<void> => {
  await rotateTo(page, BOOK);
  await page.keyboard.press('Enter');
  await expect(centreBox(page)).toHaveAttribute('data-panel', BOOK, {
    timeout: 10_000
  });
  // The panel ignores its keys while the centre box is still opening.
  await expect(page.locator('#frame')).toHaveAttribute(
    'data-centre-box-steps',
    '0',
    { timeout: 10_000 }
  );
  for (let step = 0; step < pageNumber; step += 1) {
    await page.keyboard.press('.');
  }
  await expect(centreBox(page)).toHaveAttribute(
    'data-item',
    `PAGE ${pageNumber}`
  );
  const line = await message(page, firstLine);
  await Promise.all([rowShows(page, line, 120), page.keyboard.press('p')]);
};

const crystalGone = async (page: Page): Promise<void> => {
  expect(await carriedNames(page), 'the crystal taken').not.toContain(CRYSTAL);
};

/// 8.2 and 8.3: page 5 saves both. `$3C` grants the wish, Lloyds pays its special reward before
/// `system-string-50`, and `$12`'s tail pays the promised reward after the State President's.
export const playSaveBoth = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await fetchBook(playing);
  await chapter.step(STEP.saveBoth, async () => {
    const before = await balance(page);
    await readPage(page, 5, 'script21-inline-1');
    await linesShow(
      page,
      [1, 2, 3, 4, 5].map(line => `script60-inline-${line}`),
      120
    );
    await rowShows(page, await message(page, 'system-string-50'), 60);
    await expect
      .poll(async () => (await balance(page)) - before, {
        message: 'Lloyds’ special reward alone',
        timeout: 5000
      })
      .toBe(SPECIAL_REWARD);
    await presidentsReward(page);
    expect(
      (await balance(page)) - before,
      'the promised reward after the State President’s line'
    ).toBe(SPECIAL_REWARD + PROMISED_REWARD);
    expect(await attribute(page, 'drift'), 'the drift armed').toBe(WISH_DRIFT);
    expect(await destroyed(page), 'no Body destroyed').toEqual([]);
    await crystalGone(page);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 8.2 and 8.4: page 3 saves ERIS. DAMOCLES falls, and `$17` grants the wish, then the State
/// President's lines and `$12`'s tail from its reward line.
export const playSaveEris = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await fetchBook(playing);
  await chapter.step(STEP.saveEris, async () => {
    const before = await balance(page);
    await readPage(page, 3, 'script21-inline-1');
    await linesShow(
      page,
      [
        'script23-inline-1',
        'script23-inline-2',
        'script23-inline-3',
        'script16-inline-7'
      ],
      120
    );
    await scriptDone(page, 'script16-inline-7');
    expect(
      (await balance(page)) - before,
      'the promised reward alone, with no Lloyds’ special reward'
    ).toBe(PROMISED_REWARD);
    expect(await destroyed(page), 'DAMOCLES alone destroyed').toEqual([
      DAMOCLES
    ]);
    expect(await attribute(page, 'drift'), 'no drift armed').toBe('');
    await crystalGone(page);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 8.2 and 8.5: page 8 asks for MERCENARY III. `$19` refuses with no grant line, and the crystal
/// goes all the same.
export const playMiracle = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await fetchBook(playing);
  await chapter.step(STEP.miracle, async () => {
    const before = await balance(page);
    await readPage(page, 8, 'script25-inline-1');
    await scriptDone(page, 'script25-inline-1');
    expect(await balance(page), 'nothing credited').toBe(before);
    expect(await destroyed(page), 'no Body destroyed').toEqual([]);
    expect(await attribute(page, 'drift'), 'no drift armed').toBe('');
    await crystalGone(page);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
