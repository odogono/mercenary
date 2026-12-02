import type { Page } from '@playwright/test';

import type { ChapterLedger, SolutionStep } from './ledger.ts';

/// What a Title brings to a Solution Playthrough: the published solutions its steps cite, how a
/// step's evidence is read from its page, and the wording its Gap Ledger note needs. Everything
/// else, the chapter run, the baseline and the note's shape, is the same for every Title.

/// A published solution a step cites. The step table paraphrases; it never copies a solution's
/// text into the repository (the source is third-party and the repository is public).
export interface Solution {
  /// Where the solution continues, when it runs on to a page `url` does not show.
  readonly continued?: string;
  readonly title: string;
  readonly url: string;
}

/// What the page published when a step ended, read without touching play. `panel` carries
/// `clock` when the Title's panel shows one; the note prints it beside each step.
export interface PageState {
  readonly frame: Readonly<Record<string, string>>;
  readonly panel: Readonly<Record<string, string>>;
  /// The session's own elapsed time, in seconds.
  readonly sessionSeconds: number;
}

/// A Playthrough Chapter the Title cannot begin yet, such as one on a Body it does not offer: the
/// note lists its steps as a missing feature, unplayed, and the baseline holds nothing for it.
export interface PendingChapter {
  /// How the note classes the chapter's gap: a missing feature (the default) when the Gameplay
  /// Session cannot begin it, a harness gap when it could but no Playthrough Chapter plays it yet.
  readonly gapClass?: 'harness gap' | 'missing feature';
  readonly id: string;
  /// What the Title lacks for the chapter to start, as the note's gap.
  readonly missing: string;
  readonly steps: readonly SolutionStep[];
  readonly title: string;
}

export interface PlaythroughTitle {
  readonly capture: (page: Page) => Promise<PageState>;
  /// The note's closing paragraph, one line each: what its Run time and Panel clock columns show.
  /// It starts `Run time is `, where the generator finds the end of the last chapter's section.
  readonly closing: readonly string[];
  /// The Title's id, as its route and its Gap Ledger's file names use it.
  readonly id: string;
  /// The note's paragraph on what a failed step is checked against, one line each: each Title
  /// has its own research authority.
  readonly method: readonly string[];
  /// The Title's name, as the note's heading uses it.
  readonly name: string;
  readonly pending?: readonly PendingChapter[];
  readonly solutions: Readonly<Record<string, Solution>>;
  /// Lines the note adds under a chapter's counts, read from what its steps captured: the
  /// Title's own account of the run, such as the time a deadline left.
  readonly summary?: (ledger: ChapterLedger) => readonly string[];
}
