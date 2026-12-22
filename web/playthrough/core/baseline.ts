import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ChapterLedger, StepRecord } from './ledger.ts';

/// The committed Gap Ledger's outcomes, which a later run is held to: a step it records as passed
/// that the run does not complete is a Step Regression, and fails that chapter's run (#1043).
///
/// It is written beside the note by `tools/playthrough-ledger.ts`, from the same run, so the two
/// cannot disagree. It holds outcomes only, never text the game displayed.

export type Outcome = StepRecord['outcome'];

export interface ChapterBaseline {
  readonly started: string;
  readonly steps: Readonly<Record<string, Outcome>>;
}

export type Baseline = Readonly<Record<string, ChapterBaseline>>;

/// A Title's Gap Ledger note under `docs/research/`, and the baseline beside it.
export const notePath = (title: string): string =>
  join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'docs',
    'research',
    `${title}-solution-playthrough-ledger.md`
  );

export const baselinePath = (title: string): string =>
  notePath(title).replace(/\.md$/, '.json');

export const readBaseline = async (path: string): Promise<Baseline> => {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Baseline;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw error;
  }
};

export const chapterBaseline = (ledger: ChapterLedger): ChapterBaseline => ({
  started: ledger.started,
  steps: Object.fromEntries(ledger.steps.map(step => [step.id, step.outcome]))
});

/// Chapters this run played replace their own entry; the rest keep what is committed.
export const mergeBaseline = (
  committed: Baseline,
  ledgers: readonly ChapterLedger[]
): Baseline => {
  const merged: Record<string, ChapterBaseline> = { ...committed };
  for (const ledger of ledgers) {
    merged[ledger.chapter] = chapterBaseline(ledger);
  }
  return Object.fromEntries(
    Object.entries(merged).sort(([left], [right]) =>
      left.localeCompare(right, 'en', { numeric: true })
    )
  );
};

export interface Comparison {
  /// Steps that now pass where the baseline records them as not passing.
  readonly improvements: readonly StepRecord[];
  /// Steps the baseline records as passed that this run did not complete.
  readonly regressions: readonly StepRecord[];
}

/// A step or chapter the baseline does not hold yet cannot regress, and a standing gap or a gap
/// whose class changed is not a regression either.
export const compareToBaseline = (
  committed: Baseline,
  ledger: ChapterLedger
): Comparison => {
  const steps = committed[ledger.chapter]?.steps ?? {};
  return {
    improvements: ledger.steps.filter(
      step =>
        step.outcome === 'passed' &&
        steps[step.id] !== undefined &&
        steps[step.id] !== 'passed'
    ),
    regressions: ledger.steps.filter(
      step => steps[step.id] === 'passed' && step.outcome !== 'passed'
    )
  };
};

/// Why a chapter's run fails: each regressed step, the one that failed with its gap and any after
/// it as not reached.
export const regressionMessage = (
  ledger: ChapterLedger,
  regressions: readonly StepRecord[]
): string =>
  [
    `${ledger.chapter}: ${regressions.length} Step Regression(s) against the committed Gap Ledger`,
    ...regressions.map(step =>
      step.gap === null
        ? `- ${step.id}: ${step.outcome}`
        : `- ${step.id}: ${step.outcome}, ${step.gap.class}: ${step.gap.detail.split('\n')[0]!}`
    ),
    'Fix the regression, or regenerate the ledger with `bun run playthrough:ledger` if it is intended.'
  ].join('\n');

/// One line per chapter at the end of its run, so a chapter that "passed" with nothing done shows:
/// a chapter the baseline does not hold yet cannot regress, so its failed steps are Gaps and its
/// test passes however few steps it played.
export const chapterSummary = (
  committed: Baseline,
  ledger: ChapterLedger
): string => {
  const count = (outcome: Outcome): number =>
    ledger.steps.filter(step => step.outcome === outcome).length;
  const { regressions } = compareToBaseline(committed, ledger);
  const gap = ledger.steps.find(step => step.gap !== null);
  return [
    `${ledger.chapter}: ${count('passed')}/${ledger.steps.length} passed`,
    `${count('failed')} failed`,
    `${count('not reached')} not reached`,
    `${regressions.length} regressed`,
    ...(committed[ledger.chapter] === undefined
      ? ['no baseline yet, so gaps cannot fail the run']
      : []),
    ...(gap === undefined || gap.gap === null
      ? []
      : [
          `first gap ${gap.id} (${gap.gap.class}): ${gap.gap.detail.split('\n')[0]!}`
        ])
  ].join('; ');
};

/// The committed note's chapter sections, by chapter id, each as the text this tool wrote.
export const committedSections = (note: string): Map<string, string> => {
  const sections = new Map<string, string>();
  const body = note.split(/\n(?=## )/).slice(1);
  for (const part of body) {
    const id = /^## .* \(`([^`]+)`\)$/m.exec(part)?.[1];
    if (id !== undefined) {
      // The last section runs on into the note's closing paragraph; keep the section alone.
      sections.set(id, part.split(/\n\nRun time is /)[0]!.trimEnd());
    }
  }
  return sections;
};

/// A complete verification run must also catch chapters and steps which
/// never ran. Keep this separate from the single-chapter development gate.
export const verifyRun = (
  baseline: Baseline,
  chapters: readonly ChapterLedger[]
) => {
  const missing = new Set(Object.keys(baseline));
  const problems: string[] = [];
  if (missing.size === 0) {
    problems.push('Missing or empty baseline');
  }
  for (const { chapter, pageErrors, steps } of chapters) {
    if (!missing.delete(chapter)) {
      problems.push(`${chapter}: unexpected or duplicate chapter`);
      continue;
    }
    if (pageErrors.length) {
      problems.push(`${chapter}: page errors`);
    }
    const expected = Object.entries(baseline[chapter]!.steps);
    // Object keys that are array indices enumerate in numeric order, losing
    // the recorded order even when the JSON was written in play order.
    if (
      expected.some(
        ([id]) => /^(0|[1-9]\d*)$/.test(id) && Number(id) < 2 ** 32 - 1
      )
    ) {
      problems.push(
        `${chapter}: array-index step IDs cannot preserve baseline order`
      );
    }
    if (steps.length !== expected.length) {
      problems.push(
        `${chapter}: expected ${expected.length} steps, got ${steps.length}`
      );
    }
    for (const [index, { id, outcome }] of steps.entries()) {
      const target = expected[index];
      if (target && (target[0] !== id || target[1] !== outcome)) {
        problems.push(
          `${chapter} step ${index + 1}: expected ${target.join(' ')}, got ${id} ${outcome}`
        );
      }
    }
  }
  for (const chapter of missing) {
    problems.push(`${chapter}: missing chapter`);
  }
  return problems;
};
