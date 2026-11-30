import { test } from '@playwright/test';

import {
  playCarriedInSpace,
  playCarriedOnBody,
  playClockOut,
  playGaea,
  playOnEris,
  playTooLate,
  startEnding
} from './endings.ts';
import { recordRun, type Playing } from './run.ts';
import {
  CLOCK_OUT_REFUSED_START,
  CLOCK_OUT_START,
  MEGA_TRADING_START,
  TOO_LATE_START,
  type StartWithoutStand
} from './starts.ts';

/// The losing Damocles Endings, an Evidence Playthrough (#1048): one Playthrough Chapter per
/// ending, each from its own built start. The unravelling is #1069.

const ENDINGS: readonly {
  readonly id: string;
  readonly minutes: number;
  readonly play: (playing: Playing) => Promise<void>;
  readonly start: StartWithoutStand;
  readonly title: string;
}[] = [
  {
    id: 'ending-too-late',
    minutes: 40,
    play: playTooLate,
    start: TOO_LATE_START,
    title: 'ICARUS destroyed too late'
  },
  {
    id: 'ending-clock-out-accepted',
    minutes: 15,
    play: playClockOut(true),
    start: CLOCK_OUT_START,
    title: 'The impact with the offer accepted'
  },
  {
    id: 'ending-clock-out-refused',
    minutes: 15,
    play: playClockOut(false),
    start: CLOCK_OUT_REFUSED_START,
    title: 'The impact with the offer refused'
  },
  {
    id: 'ending-bomb-on-eris',
    minutes: 40,
    play: playOnEris,
    start: MEGA_TRADING_START,
    title: 'The NOVABOMB set off on ERIS'
  },
  {
    id: 'ending-gaea',
    minutes: 15,
    play: playGaea,
    start: MEGA_TRADING_START,
    title: 'The last trigger switched on before the NOVABOMB is moved'
  },
  {
    id: 'ending-bomb-carried-on-a-body',
    minutes: 20,
    play: playCarriedOnBody,
    start: MEGA_TRADING_START,
    title: 'The NOVABOMB set off carried, on GAEA'
  },
  {
    id: 'ending-bomb-carried-in-space',
    minutes: 20,
    play: playCarriedInSpace,
    start: MEGA_TRADING_START,
    title: 'The NOVABOMB set off carried, in space'
  }
];

for (const ending of ENDINGS) {
  test(`Ending: ${ending.title}`, async ({ page }, testInfo) => {
    test.setTimeout(ending.minutes * 60_000);
    await recordRun(
      page,
      testInfo,
      {
        id: ending.id,
        setup: await startEnding(page, ending.start),
        title: ending.title
      },
      ending.play
    );
  });
}
