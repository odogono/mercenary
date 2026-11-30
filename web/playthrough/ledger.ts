import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Page, TestInfo } from '@playwright/test';

import {
  compareToBaseline,
  readBaseline,
  regressionMessage
} from './baseline.ts';
import { SteeringError } from './steering.ts';

/// The Gap Ledger of one Playthrough Chapter: every step it ran, and for each one it could not
/// complete, the class a reviewer starts triage from.

/// Where a solution step comes from. The step table paraphrases; it never copies a solution's
/// text into the repository (the source is third-party and the repository is public).
export interface Citation {
  /// Where in it: a numbered step or a paragraph.
  readonly section: string;
  readonly solution: SolutionId;
}

// eslint-disable-next-line no-control-regex -- the terminal colour codes expect writes into messages
const ANSI = /\u001B\[[\d;]*m/g;

export type SolutionId = 'stf14' | 'stf15' | 'stf20';

export const SOLUTIONS: Readonly<
  Record<SolutionId, { readonly title: string; readonly url: string }>
> = {
  stf14: {
    title: 'ST Format 14 (September 1990), p. 71, Leisure cheating: Damocles',
    url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf14_3.jpg'
  },
  stf15: {
    title: 'ST Format 15 (October 1990), p. 93, Neil Charley',
    url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf15_damocles.jpg'
  },
  stf20: {
    title: 'ST Format 20 (March 1991), p. 90, Tom O’Toole',
    url: 'https://www.atarimania.com/st/infos/hi_res/damocles_solution.jpg'
  }
};

/// Where a step aims, as a solution names it: a Body, an island by the area its workspace
/// publishes, the Cell Readout, and a Floor where the step needs one.
export interface Target {
  readonly body: string;
  readonly cell?: string;
  readonly floor?: number;
  readonly island?: string;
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
/// error after checking it against the Working Authority.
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
  readonly impactSeconds: number;
  readonly panel: Readonly<Record<string, string>>;
  readonly row: string;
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

const capture = async (
  page: Page,
  startedAt: number
): Promise<Omit<Evidence, 'screenshot'>> => {
  const { frame, panel } = await page.evaluate(() => {
    const frame = { ...document.querySelector<HTMLElement>('#frame')!.dataset };
    const panel: Record<string, string> = {};
    for (const node of document.querySelectorAll<HTMLElement>(
      '#panel-damocles [data-field]'
    )) {
      panel[node.dataset['field']!] = (node.textContent ?? '').trim();
    }
    const inventory = document.querySelector(
      '#panel-damocles [data-panel-control=inventory]'
    );
    panel['inventory'] = (inventory?.textContent ?? '').trim();
    return { frame, panel };
  });
  const cleaned = Object.fromEntries(
    Object.entries(frame).filter(
      (entry): entry is [string, string] => entry[1] !== undefined
    )
  );
  return {
    frame: cleaned,
    impactSeconds: Number(cleaned['impactSeconds']),
    panel,
    row: cleaned['damoclesRow'] ?? '',
    sessionSeconds: Number(cleaned['elapsed']),
    wallSeconds: (Date.now() - startedAt) / 1000
  };
};

/// One chapter's run. `step` runs the steps in order; once one fails, the rest are recorded as
/// not reached, so one gap stops only its own chapter.
export class Chapter {
  readonly #records: StepRecord[] = [];
  readonly #errors: string[] = [];
  readonly #startedAt = Date.now();
  #stopped = false;

  constructor(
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
      const state = await capture(this.page, this.#startedAt);
      const name = `${this.id}-${id}.png`;
      const body = await this.page.screenshot();
      await this.testInfo.attach(`step ${id}`, {
        body,
        contentType: 'image/png'
      });
      const directory = join(ledgerDirectory(), 'screens');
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
    await mkdir(ledgerDirectory(), { recursive: true });
    await writeFile(
      join(ledgerDirectory(), `${this.id}.json`),
      `${JSON.stringify(ledger, null, 2)}\n`
    );
    await this.testInfo.attach('gap ledger', {
      body: JSON.stringify(ledger, null, 2),
      contentType: 'application/json'
    });
    // A gap the committed Gap Ledger already records stops only its chapter; a step it records
    // as passed that this run did not complete is a Step Regression, and fails the run.
    const { improvements, regressions } = compareToBaseline(
      await readBaseline(),
      ledger
    );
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
/// written from it by `tools/playthrough-ledger.ts`.
export const ledgerDirectory = (): string =>
  join(import.meta.dirname, '..', 'playthrough-results', 'ledger');
