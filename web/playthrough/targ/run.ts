import type { Page, TestInfo } from '@playwright/test';

import { Chapter, type Setup } from '../core/ledger.ts';
import { loadWorldData, type TargWorldData } from './planner.ts';
import { TARG } from './title.ts';

/// What a Targ Playthrough Chapter's steps play with: the page, the recorder they are recorded in,
/// and the static Data Payload room/object catalogue. Chapters and Unbroken Runs share this.
export interface TargPlaying {
  readonly chapter: Chapter;
  readonly page: Page;
  readonly world: TargWorldData;
}

/// Record one Targ run under `id`: play its steps, then write its ledger and hold it to the
/// committed Gap Ledger baseline, however the steps went.
export const recordRun = async (
  page: Page,
  testInfo: TestInfo,
  run: { readonly id: string; readonly setup: Setup; readonly title: string },
  play: (playing: TargPlaying) => Promise<void>
): Promise<void> => {
  const chapter = new Chapter(
    TARG,
    page,
    testInfo,
    run.id,
    run.title,
    run.setup
  );
  try {
    await play({ chapter, page, world: await loadWorldData(page) });
  } finally {
    await chapter.finish();
  }
};
