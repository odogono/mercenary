import { expect } from '@playwright/test';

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
import type { Parked } from './travel.ts';

/// Playthrough Chapter 6: from Chaldea on Gaea to DAMOCLES destroyed, with the NOVABOMB landed on
/// the comet itself, after ST Format 14's closing paragraphs (#1051). It starts where Chapter 4
/// does. The comet moves along its waypoints as the impact clock runs, so the crossing re-aims at
/// it every frame.
///
/// docs/research/damocles-endgame.md: DAMOCLES destroyed with ERIS alive and no drift fires `$12`,
/// the State President's congratulations and, with the offer accepted, the promised reward; no
/// Lloyds' special reward is paid.

const DAMOCLES = 'body-29';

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
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
