import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  balance,
  detonate,
  landTheNovabomb,
  presidentsReward,
  takeTheNovabomb
} from './novabomb.ts';
import { rotateTo } from './objects.ts';
import { CHAPTER_4 as STEP } from './route.ts';
import type { Playing } from './run.ts';
import { attribute } from './session.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_ROOM,
  MEGA_TRADING_START,
  startFrom
} from './starts.ts';
import { local, structureOrigin } from './steering.ts';
import type { Parked } from './travel.ts';

/// Playthrough Chapter 4: from Chaldea on Gaea to the destruction of ICARUS, after ST Format 20
/// steps 7 and 8. Every leg is flown by keys from the built start; nothing is teleported.

const ICARUS = 'body-1';
/// The balance in hundredths, as the start sets it and a played Chapter 3 leaves it, and Lloyds'
/// special reward for ICARUS destroyed in time (docs/research/damocles-endgame.md).
const OPENING_BALANCE = 1_400_000;
const SPECIAL_REWARD = 2_500_000_000;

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

/// Play Chapter 4's steps from MEGA TRADING's trading room to ICARUS destroyed.
export const playChapter4 = async (
  { areas, chapter, page }: Playing,
  { alsoCarried = [], sessionReward }: Chapter4Expectations
): Promise<void> => {
  /// Where the Eagle lands on ICARUS, to walk back to.
  let parked: Parked | undefined;

  await chapter.step(STEP.novabomb, () =>
    takeTheNovabomb(page, areas, STEP.novabomb.target)
  );

  await chapter.step(STEP.icarus, async () => {
    parked = await landTheNovabomb(page, ICARUS, 'ICARUS');
  });

  await chapter.step(STEP.detonate, async () => {
    if (parked === undefined) {
      throw new Error('the Eagle was not left on ICARUS');
    }
    const before = await detonate(page, parked, ICARUS, 'ICARUS');
    expect(before, 'the start’s balance').toBe(OPENING_BALANCE);
    if ((await attribute(page, 'drift')) === '') {
      throw new Error(
        'ICARUS was destroyed but the drift was not armed: too late on the impact clock?'
      );
    }
    // Lloyds' credit comes before the State President's message and the promised reward after
    // it, with the last line, so the balance is read once that line has cleared.
    await presidentsReward(page);
    expect((await balance(page)) - before).toBe(SPECIAL_REWARD + sessionReward);
    expect(await attribute(page, 'screen')).not.toBe('dead');
    for (const name of alsoCarried) {
      await rotateTo(page, name);
    }
  });
};
