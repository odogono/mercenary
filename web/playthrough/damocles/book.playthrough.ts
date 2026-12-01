import { test } from '@playwright/test';

import {
  playCrystal,
  playMiracle,
  playSaveBoth,
  playSaveEris
} from './book.ts';
import { recordRun, type Playing } from './run.ts';
import {
  BOOK_HOUSE,
  BOOK_START,
  CRYSTAL_PYRAMID,
  CRYSTAL_START,
  startOutside
} from './starts.ts';

/// The BOOK endings, an Evidence Playthrough (#1050): the MAGIC CRYSTAL taken on MIDAS, then one
/// Playthrough Chapter per wish, since every wish takes the crystal.

const CHAPTERS: readonly {
  readonly id: string;
  readonly instance: string;
  readonly minutes: number;
  readonly play: (playing: Playing) => Promise<void>;
  readonly start: typeof BOOK_START | typeof CRYSTAL_START;
  readonly title: string;
}[] = [
  {
    id: 'book-crystal',
    instance: CRYSTAL_PYRAMID,
    minutes: 8,
    play: playCrystal,
    start: CRYSTAL_START,
    title: 'The MAGIC CRYSTAL taken on MIDAS'
  },
  {
    id: 'book-save-both',
    instance: BOOK_HOUSE,
    minutes: 10,
    play: playSaveBoth,
    start: BOOK_START,
    title: 'The BOOK’s page 5: SAVE BOTH ERIS AND DAMOCLES'
  },
  {
    id: 'book-save-eris',
    instance: BOOK_HOUSE,
    minutes: 10,
    play: playSaveEris,
    start: BOOK_START,
    title: 'The BOOK’s page 3: SAVE ERIS FROM DAMOCLES'
  },
  {
    id: 'book-miracle',
    instance: BOOK_HOUSE,
    minutes: 8,
    play: playMiracle,
    start: BOOK_START,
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
        setup: await startOutside(page, chapter.start, chapter.instance),
        title: chapter.title
      },
      chapter.play
    );
  });
}
