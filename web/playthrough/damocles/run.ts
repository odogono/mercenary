import type { Page, TestInfo } from '@playwright/test';

import { TALK_SCHEMA } from '../../src/damocles/story.ts';
import { Chapter, type Setup } from '../core/ledger.ts';
import { islandAreas } from './session.ts';
import { DAMOCLES } from './title.ts';

/// What a chapter's steps play with: the page, the recorder they are recorded in, and the
/// islands' area names. A Playthrough Chapter's test and the Unbroken Run share them.
export interface Playing {
  readonly areas: ReadonlyMap<string, string>;
  readonly chapter: Chapter;
  readonly page: Page;
}

/// Record one run under `id`: play its steps, then write its ledger and hold it to the baseline,
/// however the steps went.
export const recordRun = async (
  page: Page,
  testInfo: TestInfo,
  run: { readonly id: string; readonly setup: Setup; readonly title: string },
  play: (playing: Playing) => Promise<void>
): Promise<void> => {
  // A missed import map would otherwise give the candidate a green run on
  // the original interpreter. Check the loaded module before playing.
  if (process.env['DAMOCLES_TALK'] === '1') {
    const version: number = await page.evaluate(
      async () =>
        (await import('../../src/damocles/save.ts'))
          .DAMOCLES_SAVE_SCHEMA_VERSION
    );
    if (version !== TALK_SCHEMA) {
      throw new Error('Damocles did not load the NorthTalk candidate');
    }
  }
  const chapter = new Chapter(
    DAMOCLES,
    page,
    testInfo,
    run.id,
    run.title,
    run.setup
  );
  try {
    await play({ areas: await islandAreas(page), chapter, page });
  } finally {
    await chapter.finish();
  }
};
