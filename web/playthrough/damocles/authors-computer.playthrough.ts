import { test } from '@playwright/test';

import {
  playComputerDamocles,
  playComputerIcarus
} from './authors-computer.ts';
import { recordRun, type Playing } from './run.ts';
import { startBesideAuthorsHouse } from './starts.ts';

/// The AUTHORS COMPUTER endings, an Evidence Playthrough (#1049): one Playthrough Chapter per
/// Body the computer destroys, each from the built start outside Authors House on DION.

const ENDINGS: readonly {
  readonly id: string;
  readonly minutes: number;
  readonly play: (playing: Playing) => Promise<void>;
  readonly title: string;
}[] = [
  {
    id: 'ending-authors-computer-icarus',
    minutes: 10,
    play: playComputerIcarus,
    title: 'ICARUS destroyed from the AUTHORS COMPUTER'
  },
  {
    id: 'ending-authors-computer-damocles',
    minutes: 10,
    play: playComputerDamocles,
    title: 'DAMOCLES destroyed from the AUTHORS COMPUTER'
  }
];

for (const ending of ENDINGS) {
  test(`Evidence Playthrough: ${ending.title}`, async ({ page }, testInfo) => {
    test.setTimeout(ending.minutes * 60_000);
    await recordRun(
      page,
      testInfo,
      {
        id: ending.id,
        setup: await startBesideAuthorsHouse(page),
        title: ending.title
      },
      ending.play
    );
  });
}
