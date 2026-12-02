import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Page, TestInfo } from '@playwright/test';

import {
  baselinePath,
  chapterSummary,
  compareToBaseline,
  readBaseline,
  regressionMessage
} from './baseline.ts';
import type { PlaythroughTitle } from './title.ts';

/// The Gap Ledger of one Playthrough Chapter: every step it ran, and for each one it could not
/// complete, the class a reviewer starts triage from.

/// Where a step comes from: one of its Title's published `solutions`, for a Solution Playthrough,
/// or a research note under `docs/research/`, for an Evidence Playthrough.
export type Citation = NoteCitation | SolutionCitation;

export interface SolutionCitation {
  /// Where in it: a numbered step or a paragraph.
  readonly section: string;
  readonly solution: string;
}

export interface NoteCitation {
  /// The note's file name under `docs/research/`, such as `damocles-endgame.md`.
  readonly note: string;
  /// Where in it: a heading, and an item where the heading holds several.
  readonly section: string;
}

/// A citation as the Gap Ledger note prints it: the solution's id, or a link to the research
/// note, which sits beside the ledger note under `docs/research/`.
export const citationText = (cite: Citation): string =>
  'note' in cite
    ? `[${cite.note}](${cite.note}) ${cite.section}`
    : `${cite.solution} ${cite.section}`;

// eslint-disable-next-line no-control-regex -- the terminal colour codes expect writes into messages
const ANSI = /\u001B\[[\d;]*m/g;

/// A failure the harness itself caused, as opposed to one the session caused: the steering could
/// not get there, which says nothing yet about whether a player could. The ledger classes it as a
/// harness gap.
export class SteeringError extends Error {
  override name = 'SteeringError';
}

/// Where a step aims, as a solution names it: a Body (or the Colony Craft on Targ), an island by
/// the area its workspace publishes, the Cell Readout, and a Floor or Targ Room where the step
/// needs one.
export interface Target {
  readonly body: string;
  readonly cell?: string;
  readonly floor?: number;
  readonly island?: string;
  readonly room?: number;
}

export interface SolutionStep {
  readonly cite: Citation;
  readonly id: string;
  /// What the step must leave observable for it to count as done.
  readonly proves: string;
  /// The step, in our own words.
  readonly says: string;
  readonly target?: Target;
}

/// A step the run could not complete starts as one of two classes: a harness gap when the
/// steering could not get there, an unconfirmed lead when the session refused what the step
/// asked. Triage refines a lead into a missing feature, a confirmed divergence or a solution
/// error after checking it against the Title's research authority.
export type GapClass =
  | 'confirmed divergence'
  | 'harness gap'
  | 'missing feature'
  | 'solution error'
  | 'unconfirmed lead';

/// A failure already triaged: thrown from the one check whose failure is known, such as a Sale
/// the session does not have yet, so that a failure elsewhere in the step keeps its own class.
export class KnownGapError extends Error {
  override name = 'KnownGapError';
  constructor(
    readonly gapClass: GapClass,
    message: string
  ) {
    super(message);
  }
}

export interface Setup {
  readonly assumes: readonly string[];
  /// What the chapter's start assumed, and how it got there: a built Save, a console command.
  readonly how: string;
}

export interface StepRecord {
  readonly cite: Citation;
  readonly evidence: Evidence | null;
  readonly gap: { readonly class: GapClass; readonly detail: string } | null;
  readonly id: string;
  /// Findings that did not stop the step: something the session refused that a player can work
  /// around, as the run then did. Each is a lead like a gap, without stopping the chapter.
  readonly notes: readonly string[];
  readonly outcome: 'failed' | 'not reached' | 'passed';
  readonly proves: string;
  readonly says: string;
  readonly target: Target | null;
}

export interface Evidence {
  readonly frame: Readonly<Record<string, string>>;
  readonly panel: Readonly<Record<string, string>>;
  readonly screenshot: string;
  readonly sessionSeconds: number;
  readonly wallSeconds: number;
}

export interface ChapterLedger {
  readonly chapter: string;
  readonly pageErrors: readonly string[];
  readonly setup: Setup;
  readonly started: string;
  readonly steps: readonly StepRecord[];
  readonly title: string;
}

/// One chapter's run. `step` runs the steps in order; once one fails, the rest are recorded as
/// not reached, so one gap stops only its own chapter.
export class Chapter {
  readonly #records: StepRecord[] = [];
  readonly #errors: string[] = [];
  readonly #startedAt = Date.now();
  #stopped = false;

  constructor(
    readonly playthrough: PlaythroughTitle,
    readonly page: Page,
    readonly testInfo: TestInfo,
    readonly id: string,
    readonly title: string,
    readonly setup: Setup
  ) {
    page.on('pageerror', error => this.#errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') {
        this.#errors.push(message.text());
      }
    });
  }

  #notes: string[] = [];

  /// Record a non-blocking finding against the step now running.
  note(finding: string): void {
    this.#notes.push(finding);
  }

  get stopped(): boolean {
    return this.#stopped;
  }

  async step(
    definition: SolutionStep,
    play: () => Promise<void>
  ): Promise<void> {
    const base = {
      cite: definition.cite,
      id: definition.id,
      proves: definition.proves,
      says: definition.says,
      target: definition.target ?? null
    };
    if (this.#stopped) {
      this.#records.push({
        ...base,
        evidence: null,
        gap: null,
        notes: [],
        outcome: 'not reached'
      });
      return;
    }
    let gap: StepRecord['gap'] = null;
    this.#notes = [];
    try {
      await this.#untilStopped(play());
    } catch (error) {
      const detail = (
        error instanceof Error ? error.message : String(error)
      ).replaceAll(ANSI, '');
      gap = {
        class:
          error instanceof SteeringError
            ? 'harness gap'
            : error instanceof KnownGapError
              ? error.gapClass
              : 'unconfirmed lead',
        detail: detail.split('\n').slice(0, 6).join('\n')
      };
      this.#stopped = true;
    }
    const evidence = await this.#evidence(definition.id);
    this.#records.push({
      ...base,
      evidence,
      gap,
      notes: this.#notes,
      outcome: gap === null ? 'passed' : 'failed'
    });
  }

  /// Settle with `playing`, or reject as soon as the session stops itself. `boot.ts`'s `fail`
  /// catches the error, stops the frame loop and shows `#failure`, so no page error is raised and
  /// a steering loop would read a frozen frame until its own deadline (#1042). The step fails
  /// with the session's message, an unconfirmed lead.
  async #untilStopped(playing: Promise<void>): Promise<void> {
    try {
      await Promise.race([playing, this.#sessionStopped()]);
    } finally {
      // The step can settle before the watch sees `#failure`, so a session already stopped
      // decides the outcome whichever way the step went.
      const shown = await this.page
        .locator('#failure')
        .isVisible()
        .catch(() => false);
      if (shown) {
        await this.#sessionStopped();
      }
    }
  }

  #stop: Promise<never> | undefined;

  /// One watch on `#failure` for the whole chapter, so the session's message is recorded as a
  /// page error once, however many steps wait on it.
  #sessionStopped(): Promise<never> {
    if (this.#stop === undefined) {
      const failure = this.page.locator('#failure');
      this.#stop = failure.waitFor({ state: 'visible', timeout: 0 }).then(
        async () => {
          const message = `the session stopped: ${(await failure.textContent()) ?? ''}`;
          this.#errors.push(message);
          throw new Error(message);
        },
        // The page closed first: nothing stopped, and no step is waiting any more.
        () => new Promise<never>(() => {})
      );
    }
    return this.#stop;
  }

  async #evidence(id: string): Promise<Evidence | null> {
    try {
      const state = {
        ...(await this.playthrough.capture(this.page)),
        wallSeconds: (Date.now() - this.#startedAt) / 1000
      };
      const name = `${this.id}-${id}.png`;
      const body = await this.page.screenshot();
      await this.testInfo.attach(`step ${id}`, {
        body,
        contentType: 'image/png'
      });
      const directory = join(ledgerDirectory(this.playthrough.id), 'screens');
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, name), body);
      return { ...state, screenshot: `screens/${name}` };
    } catch {
      return null;
    }
  }

  async finish(): Promise<ChapterLedger> {
    const ledger: ChapterLedger = {
      chapter: this.id,
      pageErrors: this.#errors,
      setup: this.setup,
      started: new Date(this.#startedAt).toISOString(),
      steps: this.#records,
      title: this.title
    };
    await mkdir(ledgerDirectory(this.playthrough.id), { recursive: true });
    await writeFile(
      join(ledgerDirectory(this.playthrough.id), `${this.id}.json`),
      `${JSON.stringify(ledger, null, 2)}\n`
    );
    await this.testInfo.attach('gap ledger', {
      body: JSON.stringify(ledger, null, 2),
      contentType: 'application/json'
    });
    // A gap the committed Gap Ledger already records stops only its chapter; a step it records
    // as passed that this run did not complete is a Step Regression, and fails the run.
    const committed = await readBaseline(baselinePath(this.playthrough.id));
    const { improvements, regressions } = compareToBaseline(committed, ledger);
    process.stdout.write(`${chapterSummary(committed, ledger)}\n`);
    for (const step of improvements) {
      process.stdout.write(
        `${this.id}: ${step.id} now passes; regenerate the ledger to record it\n`
      );
    }
    if (regressions.length > 0) {
      throw new Error(regressionMessage(ledger, regressions));
    }
    return ledger;
  }
}

/// Generated output, gitignored with the report: the reviewed note under `docs/research/` is
/// written from it by `tools/playthrough-ledger.ts`, one directory per Title.
export const ledgerRoot = (): string =>
  join(import.meta.dirname, '..', '..', 'playthrough-results', 'ledger');

export const ledgerDirectory = (title: string): string =>
  join(ledgerRoot(), title);

/// A duration in seconds as the note prints it, `h:mm:ss`, with a minus sign when negative.
export const clock = (seconds: number | undefined): string => {
  if (seconds === undefined || Number.isNaN(seconds)) {
    return '';
  }
  const sign = seconds < 0 ? '−' : '';
  const total = Math.round(Math.abs(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${sign}${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
