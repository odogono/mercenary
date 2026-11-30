import { test } from '@playwright/test';

import { NEW_GAME, newGame, playChapter1 } from './chapter-1.ts';
import { playChapter2 } from './chapter-2.ts';
import { playChapter3 } from './chapter-3.ts';
import { playChapter4 } from './chapter-4.ts';
import { HAGGLED_REWARD } from './novabomb.ts';
import { recordRun } from './run.ts';

/// The Unbroken Run: Playthrough Chapters 1 to 4 played in order in one session from a New Game,
/// with no built start between them (#1046). It checks what the built starts assume away:
///
/// - ICARUS destroyed with at least 5,990 s left on the impact clock, after the time the earlier
///   chapters spend. Step 4.3 passes only if the drift is armed, which the game does only in time.
/// - The haggled 20 million credited with Lloyds' reward at the ending.
/// - The NOVA TRIGGERs counting where Chapters 2 and 3 dropped them: 4.3 checks all four are on.
/// - The DAMOCLES FILE and KEY- V.I.P. LIMO, carried since Chapter 1, still carried at the end.
///
/// It replays every chapter, so it stays out of `bun run test:playthrough`; run it with
/// `bun run test:playthrough:unbroken`.

test('Unbroken Run: New Game to the destruction of ICARUS', async ({
  page
}, testInfo) => {
  // The four chapters back to back at the game's own speed, with headroom for a slower CI.
  test.setTimeout(90 * 60_000);
  await newGame(page);
  await recordRun(
    page,
    testInfo,
    {
      id: 'unbroken',
      setup: NEW_GAME,
      title: 'New Game to the destruction of ICARUS, unbroken'
    },
    async playing => {
      await playChapter1(playing);
      await playChapter2(playing);
      await playChapter3(playing);
      await playChapter4(playing, {
        alsoCarried: ['DAMOCLES FILE', 'KEY- V.I.P. LIMO'],
        sessionReward: HAGGLED_REWARD
      });
    }
  );
});
