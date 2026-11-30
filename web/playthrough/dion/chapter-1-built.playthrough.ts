import { expect, test } from '@playwright/test';

import { Chapter } from '../core/ledger.ts';
import { CHAPTER_1 as STEP } from './route.ts';
import { attribute, head } from './session.ts';
import { startFrom } from './starts.ts';
import { takeOff } from './steering.ts';
import { DION } from './title.ts';

/// Chapter 1's last step again, from a built start: aboard the Eagle 9SE with its key, as Chapter
/// 1's walk leaves the player. It checks that a built start restores to a session that plays on,
/// which every later chapter's start will rely on once Dion offers its Body.

const KEY_EAGLE = 181;
const EAGLE = 3;

test('Chapter 1, built: take off from a built start aboard the Eagle 9SE', async ({
  page
}, testInfo) => {
  const setup = await startFrom(page, {
    actions: [
      { action: 'take', slot: KEY_EAGLE },
      { action: 'board', slot: EAGLE }
    ],
    assumes: [
      'KEY - EAGLE 9SE taken, as Chapter 1 step 1.2 does',
      'aboard the Eagle 9SE where it stands, as step 1.3 does',
      'the BUS PASS still carried: step 1.1’s Drop is left out'
    ]
  });
  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'chapter-1-built',
    'METIS: take off from a built start aboard the Eagle 9SE',
    setup
  );
  expect(await attribute(page, 'pilot')).toBe('eagle');
  expect(await head(page)).toBe('KEY - EAGLE 9SE');
  await chapter.step(STEP.takeOff, () => takeOff(page));
  await chapter.finish();
});
