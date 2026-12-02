import { test, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import { playMiracle, playSaveBoth, playSaveEris } from './book.ts';
import { recordRun, type Playing } from './run.ts';
import {
  BOOK_HOUSE,
  BOOK_START,
  MEGA_TRADING_HAGGLED_START,
  startInTradingRoom,
  startOutside
} from './starts.ts';

/// The BOOK endings, an Evidence Playthrough (#1050): one Playthrough Chapter per wish, since every
/// wish takes the crystal. Page 5's plays the whole route from Chapter 4's start (#1094): a Sale for
/// the BOOK's Price, the MAGIC CRYSTAL fetched from MIDAS and flown to ERIS. The other two start
/// outside the BOOK's post with the crystal carried.

const atTheBook = (page: Page): Promise<Setup> =>
  startOutside(page, BOOK_START, BOOK_HOUSE);

const CHAPTERS: readonly {
  readonly id: string;
  readonly minutes: number;
  readonly play: (playing: Playing) => Promise<void>;
  readonly setup: (page: Page) => Promise<Setup>;
  readonly title: string;
}[] = [
  {
    id: 'book-save-both',
    // Two space crossings and two landings, each with retries of up to ten minutes: the cap stays
    // above a slow run's step deadlines, so a stalled step is classified and the ledger written.
    minutes: 75,
    play: playSaveBoth,
    setup: page => startInTradingRoom(page, MEGA_TRADING_HAGGLED_START),
    title: 'The BOOK’s page 5: SAVE BOTH ERIS AND DAMOCLES'
  },
  {
    id: 'book-save-eris',
    minutes: 10,
    play: playSaveEris,
    setup: atTheBook,
    title: 'The BOOK’s page 3: SAVE ERIS FROM DAMOCLES'
  },
  {
    id: 'book-miracle',
    minutes: 8,
    play: playMiracle,
    setup: atTheBook,
    title: 'The BOOK’s page 8: MERCENARY III NOW'
  }
];

for (const chapter of CHAPTERS) {
  test(`Evidence Playthrough: ${chapter.title}`, async ({ page }, testInfo) => {
    test.setTimeout(chapter.minutes * 60_000);
    await recordRun(
      page,
      testInfo,
      {
        id: chapter.id,
        setup: await chapter.setup(page),
        title: chapter.title
      },
      chapter.play
    );
  });
}
