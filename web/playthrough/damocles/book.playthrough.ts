import { test } from '@playwright/test';

import { playMiracle, playSaveBoth, playSaveEris } from './book.ts';
import { recordRun, type Playing } from './run.ts';
import { MEGA_TRADING_HAGGLED_START, startInTradingRoom } from './starts.ts';

/// The BOOK endings, an Evidence Playthrough (#1050): one Playthrough Chapter per wish, since every
/// wish takes the crystal. Each plays the whole route from Chapter 4's start (#1094, #1105): a Sale
/// for the BOOK's Price, the MAGIC CRYSTAL fetched from MIDAS and flown to ERIS, the BOOK bought.

const CHAPTERS: readonly {
  readonly id: string;
  readonly play: (playing: Playing) => Promise<void>;
  readonly title: string;
}[] = [
  {
    id: 'book-save-both',
    play: playSaveBoth,
    title: 'The BOOK’s page 5: SAVE BOTH ERIS AND DAMOCLES'
  },
  {
    id: 'book-save-eris',
    play: playSaveEris,
    title: 'The BOOK’s page 3: SAVE ERIS FROM DAMOCLES'
  },
  {
    id: 'book-miracle',
    play: playMiracle,
    title: 'The BOOK’s page 8: MERCENARY III NOW'
  }
];

/// The route's own deadlines add up to 100 minutes: two crossings of three ten-minute attempts, the
/// MIDAS landing's ten and the ERIS landing's three ten-minute attempts. The cap stays above them,
/// with room for the start, the walks and the read, so a stalled step is classified and the ledger
/// written before Playwright stops the chapter. CI gives each chapter its own job.
const MINUTES = 120;

for (const chapter of CHAPTERS) {
  test(`Evidence Playthrough: ${chapter.title}`, async ({ page }, testInfo) => {
    test.setTimeout(MINUTES * 60_000);
    await recordRun(
      page,
      testInfo,
      {
        id: chapter.id,
        setup: await startInTradingRoom(page, MEGA_TRADING_HAGGLED_START),
        title: chapter.title
      },
      chapter.play
    );
  });
}
