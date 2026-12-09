import { expect, type Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import { linesShow, scriptDone } from './endings.ts';
import { flyTo } from './flight.ts';
import { balance, lloydsReward, presidentsReward } from './novabomb.ts';
import {
  boardFromCarried,
  placement,
  rotateTo,
  takeTheEagle
} from './objects.ts';
import { BOOK as STEP } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  centreBox,
  expectAt,
  inventoryHead,
  message,
  panelReady,
  pressUntil,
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
import { entranceOf, flyToEntrance, takeOffClear } from './travel.ts';

/// The BOOK endings (#1050), an Evidence Playthrough after docs/research/damocles-endgame.md,
/// "What was found", item 2: a Read of a BOOK page with the MAGIC CRYSTAL carried grants that
/// page's wish, and every wish takes the crystal.

const MIDAS = 'body-2';
const CRYSTAL_SLOT = 95;
/// Farther than this from THE MIDAS PROJECT's door, in world units, a touchdown is flown on from
/// rather than walked from.
const FAR_FROM_THE_DOOR = 3000;
const BOOK_SLOT = 131;
const CRYSTAL = 'MAGIC CRYSTAL';
const BOOK = 'BOOK';
const DAMOCLES = 'body-29';
const ERIS = 'body-11';
const EAGLE = 'object-slot-3';
const HI_FI = 'HI-FI';
/// The HI-FI sold back where Chapter 3 bought it: still the post's Last Offered Object, it quotes
/// at Buy Rate 16, its whole Price, 2,500.00 × 16, in hundredths.
const HI_FI_REFUND = 4_000_000;
/// What the played route carries to the BOOK besides the crystal: the HI-FI is sold, the Eagle
/// is parked outside, and the suits MIDAS asks for are kept.
const ROUTE_ALSO_CARRIED = [
  'KEY - EAGLE 9SE',
  'ANTIGRAV',
  'PRESSURE SUIT',
  'HEAT RESIST SUIT'
] as const;
/// Turns enough to see the whole Carried Stack: the route's objects, the crystal and the BOOK.
const STACK_TURNS = ROUTE_ALSO_CARRIED.length + 2;
/// Lloyds' special reward and the 20 million the start's accepted offer promised, in hundredths.
const SPECIAL_REWARD = 2_500_000_000;
const PROMISED_REWARD = 2_000_000_000;
/// `WISH_DRIFT`, `$FFFFEDCC`: page 5 arms the drift with it.
const WISH_DRIFT = String(-0x12_34);

const destroyed = async (page: Page): Promise<string[]> =>
  (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean);

/// Each name the Carried Stack shows at its head as it is turned round once more than `turns`.
/// A first rotation that never moves the head is a stack of one; a stall after the head has moved
/// fails, so a partial scan is never taken for the whole stack.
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
    // A rotation pressed while the label still scrolls moves nothing, so press until the head
    // changes. A stack of one never changes its head.
    try {
      await pressUntil(
        page,
        '[',
        async () => (await inventoryHead(page)) !== head,
        'rotate the Carried Stack',
        3000
      );
    } catch (error) {
      if (turn > 0) {
        throw error;
      }
      return names;
    }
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

/// 8.0: in MEGA TRADING's trading room, where Chapter 4's start stands with the HI-FI just bought,
/// sell it back for its whole Price: the BOOK route has no use for it, and the start's balance,
/// 9,800.00, is short of the BOOK's. The ANTIGRAV is kept, so the Eagle can be carried.
const sellTheHiFi = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.sale, async () => {
    await expectAt(page, areas, STEP.sale.target);
    // The frame publishes the region's index: the trading room, region 9, is index 8.
    expect(await attribute(page, 'region'), 'in the trading room').toBe('8');
    const before = await balance(page);
    await rotateTo(page, HI_FI);
    await pressUntil(
      page,
      'd',
      async () => (await inventoryHead(page)) !== HI_FI,
      'sell the HI-FI back'
    );
    await expect
      .poll(() => balance(page), { timeout: 5000 })
      .toBe(before + HI_FI_REFUND);
    expect(await balance(page), 'enough for the BOOK').toBeGreaterThanOrEqual(
      BOOK_PRICE
    );
  });
};

/// 8.1: from Chapter 4's start in MEGA TRADING, board the carried Eagle, cross space to MIDAS,
/// land at THE MIDAS PROJECT's copy at 2364,376, walk in and take the MAGIC CRYSTAL. MIDAS is one
/// field of that structure, so the craft lands wherever it touches down near the door. The Eagle is
/// taken where it lands and carried in, so there is no walk back to it.
const fetchCrystal = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.crystal, async () => {
    await boardFromCarried(page, MEGA_TRADING);
    await takeOffClear(page);
    await launch(page);
    await crossTo(page, MIDAS);
    const door = await entranceOf(page, CRYSTAL_PYRAMID);
    await flyTo(page, door, CRYSTAL_PYRAMID, {
      landAnywhere: true,
      timeoutSeconds: 600
    });
    expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
    // The descent from space can touch down a long walk short of the door, too long to walk;
    // the player boards again where the craft stands and flies the rest, a short hop.
    const short = Math.hypot(
      Number(await attribute(page, 'x')) - door.x,
      Number(await attribute(page, 'z')) - door.z
    );
    if (short > FAR_FROM_THE_DOOR) {
      await pressUntil(
        page,
        'b',
        async () => (await attribute(page, 'occupancy')) === EAGLE,
        'board the Eagle again'
      );
      await flyToEntrance(page, CRYSTAL_PYRAMID, { timeoutSeconds: 600 });
    }
    await takeTheEagle(page, {
      at: {
        x: Number(await attribute(page, 'x')),
        z: Number(await attribute(page, 'z'))
      },
      craft: EAGLE
    });
    await expectAt(page, areas, STEP.crystal.target);
    await fetchResident(page, CRYSTAL_PYRAMID, CRYSTAL_SLOT, CRYSTAL);
    expect(await inventoryHead(page)).toBe(CRYSTAL);
  });
};

/// Over ERIS from space, fly to the door of the Trading Post that sells the BOOK and land. The
/// descent from space can still touch down short of it; the player then boards again where the
/// craft stands and flies the rest, a short hop, as a player would.
const landAtTheBook = async (page: Page): Promise<void> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await flyToEntrance(page, BOOK_HOUSE, { timeoutSeconds: 600 });
      return;
    } catch (error) {
      if (
        attempt === 3 ||
        !(error instanceof SteeringError) ||
        !error.message.startsWith('touched down')
      ) {
        throw error;
      }
    }
    await pressUntil(
      page,
      'b',
      async () => (await attribute(page, 'occupancy')) === EAGLE,
      'board the Eagle again'
    );
  }
};

/// 8.1b: out of THE MIDAS PROJECT's copy, drop the carried Eagle and board it, launch, cross space
/// to ERIS and land at the door of the Trading Post that sells the BOOK.
const crystalToEris = async ({ chapter, page }: Playing): Promise<void> => {
  await chapter.step(STEP.toEris, async () => {
    await boardFromCarried(page, CRYSTAL_PYRAMID);
    await takeOffClear(page);
    await launch(page);
    await crossTo(page, ERIS);
    expect(await attribute(page, 'body')).toBe(ERIS);
    await landAtTheBook(page);
    expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
    await walkTo(
      page,
      null,
      await entranceOf(page, BOOK_HOUSE),
      'outside the Trading Post',
      150
    );
    expect(
      await carriedNames(page, STACK_TURNS),
      'the crystal carried'
    ).toContain(CRYSTAL);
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
    const carried = new Set([BOOK, CRYSTAL, ...ROUTE_ALSO_CARRIED]);
    expect(
      await carriedNames(page, Math.max(3, carried.size)),
      'the BOOK, the crystal and what else was brought'
    ).toEqual(carried);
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
  await panelReady(page, BOOK);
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
  expect(
    await carriedNames(page, STACK_TURNS),
    'the crystal taken'
  ).not.toContain(CRYSTAL);
};

/// 8.0 to 8.2, the route every wish is read at the end of, from Chapter 4's start (#1094, #1105):
/// sell the HI-FI back, fetch the MAGIC CRYSTAL from MIDAS, fly it to ERIS and buy the BOOK. Each
/// wish takes the crystal, so each chapter plays the route again.
const playRoute = async (playing: Playing): Promise<void> => {
  await sellTheHiFi(playing);
  await fetchCrystal(playing);
  await crystalToEris(playing);
  await fetchBook(playing);
};

/// 8.3: page 5 saves both. `$3C` grants the wish, Lloyds pays its special reward before
/// `system-string-50`, and `$12`'s tail pays the promised reward after the State President's.
export const playSaveBoth = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await playRoute(playing);
  await chapter.step(STEP.saveBoth, async () => {
    const before = await balance(page);
    await readPage(page, 5, 'script21-inline-1');
    await linesShow(
      page,
      [1, 2, 3, 4, 5].map(line => `script60-inline-${line}`),
      120
    );
    await lloydsReward(page, before, SPECIAL_REWARD);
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

/// 8.4: page 3 saves ERIS. DAMOCLES falls, and `$17` grants the wish, then the State
/// President's lines and `$12`'s tail from its reward line.
export const playSaveEris = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await playRoute(playing);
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

/// 8.5: page 8 asks for MERCENARY III. `$19` refuses with no grant line, and the crystal
/// goes all the same.
export const playMiracle = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await playRoute(playing);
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
