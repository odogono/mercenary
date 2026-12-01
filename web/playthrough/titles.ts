import type { PlaythroughTitle } from './core/title.ts';
import { DAMOCLES } from './damocles/title.ts';
import { DION } from './dion/title.ts';
import { TARG } from './targ/title.ts';

/// Every Title with a Solution Playthrough, by id: each is a Playwright project of the same name
/// and has its own Gap Ledger.
export const TITLES: Readonly<Record<string, PlaythroughTitle>> = {
  damocles: DAMOCLES,
  dion: DION,
  targ: TARG
};
