import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  balance,
  detonate,
  landTheNovabomb,
  presidentsReward,
  takeTheNovabomb
} from './novabomb.ts';
import { CHAPTER_6 as STEP } from './route.ts';
import type { Playing } from './run.ts';
import { attribute } from './session.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_HAGGLED_START,
  MEGA_TRADING_ROOM,
  startFrom
} from './starts.ts';
import { local, structureOrigin } from './steering.ts';
import type { Parked } from './travel.ts';

/// Playthrough Chapter 6: from Chaldea on Gaea to DAMOCLES destroyed, with the NOVABOMB landed on
/// the comet itself, after ST Format 14's closing paragraphs (#1051). It starts where Chapter 4
/// does, with the haggled 20 million accepted. The comet moves along its waypoints as the impact clock runs, so the crossing re-aims at
/// it every frame.
///
/// docs/research/damocles-endgame.md: DAMOCLES destroyed with ERIS alive and no drift fires `$12`,
/// the State President's congratulations and, with the offer accepted, the promised reward; no
/// Lloyds' special reward is paid.

const DAMOCLES = 'body-29';

/// Chapter 6's built start: Chapter 4's, with the 20 million the haggle reaches accepted, so the
/// promised reward `$12` pays shows in the balance.
export const startChapter6 = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    ...MEGA_TRADING_HAGGLED_START,
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM)
  });
};

/// Play Chapter 6's steps from MEGA TRADING's trading room to DAMOCLES destroyed. `sessionReward`
/// is the State President's promised reward, in hundredths.
export const playChapter6 = async (
  { areas, chapter, page }: Playing,
  sessionReward: number
): Promise<void> => {
  /// Where the Eagle lands on DAMOCLES, to walk back to.
  let parked: Parked | undefined;

  await chapter.step(STEP.novabomb, () =>
    takeTheNovabomb(page, areas, STEP.novabomb.target)
  );

  await chapter.step(STEP.damocles, async () => {
    parked = await landTheNovabomb(page, DAMOCLES, 'DAMOCLES');
  });

  await chapter.step(STEP.detonate, async () => {
    if (parked === undefined) {
      throw new Error('the Eagle was not left on DAMOCLES');
    }
    const before = await detonate(page, parked, DAMOCLES, 'DAMOCLES');
    expect(
      await attribute(page, 'drift'),
      'destroying DAMOCLES arms no drift'
    ).toBe('');
    await presidentsReward(page);
    expect(
      (await balance(page)) - before,
      'the promised reward alone, with no Lloyds’ special reward'
    ).toBe(sessionReward);
    expect(
      (await attribute(page, 'destroyed-bodies')).split(' '),
      'DAMOCLES alone destroyed: ERIS saved'
    ).toEqual([DAMOCLES]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
