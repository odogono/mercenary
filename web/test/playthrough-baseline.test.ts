import { expect, test } from 'bun:test';

import {
  chapterSummary,
  committedSections,
  compareToBaseline,
  mergeBaseline,
  regressionMessage,
  verifyRun,
  type Baseline
} from '../playthrough/core/baseline.ts';
import type { ChapterLedger, StepRecord } from '../playthrough/core/ledger.ts';

const step = (
  id: string,
  outcome: StepRecord['outcome'],
  gap: StepRecord['gap'] = null
): StepRecord => ({
  cite: { section: '¶1', solution: 'stf14' },
  evidence: null,
  gap,
  id,
  notes: [],
  outcome,
  proves: '',
  says: '',
  target: null
});

const ledger = (
  chapter: string,
  steps: readonly StepRecord[]
): ChapterLedger => ({
  chapter,
  pageErrors: [],
  setup: { assumes: [], how: '' },
  started: '2026-11-30T00:00:00.000Z',
  steps,
  title: chapter
});

const committed: Baseline = {
  'chapter-1': {
    started: '2026-11-29T00:00:00.000Z',
    steps: { '1.1': 'passed', '1.2': 'passed' }
  },
  'chapter-2': {
    started: '2026-11-29T00:00:00.000Z',
    steps: {
      '2.1': 'passed',
      '2.2': 'passed',
      '2.3': 'failed',
      '2.4': 'not reached'
    }
  }
};

const lead = {
  class: 'unconfirmed lead' as const,
  detail: 'the session stopped\nsecond line'
};

test('a step the baseline records as passed that does not pass is a Step Regression', () => {
  const run = ledger('chapter-2', [
    step('2.1', 'failed', lead),
    step('2.2', 'not reached'),
    step('2.3', 'not reached'),
    step('2.4', 'not reached')
  ]);
  const { improvements, regressions } = compareToBaseline(committed, run);
  expect(regressions.map(s => s.id)).toEqual(['2.1', '2.2']);
  expect(improvements).toEqual([]);
  expect(regressionMessage(run, regressions)).toContain(
    '- 2.1: failed, unconfirmed lead: the session stopped\n- 2.2: not reached'
  );
});

test('standing gaps, changed gap classes and improvements are not regressions', () => {
  const run = ledger('chapter-2', [
    step('2.1', 'passed'),
    step('2.2', 'passed'),
    step('2.3', 'failed', { class: 'harness gap', detail: 'timed out' }),
    step('2.4', 'passed'),
    step('2.5', 'failed', lead)
  ]);
  const { improvements, regressions } = compareToBaseline(committed, run);
  expect(regressions).toEqual([]);
  expect(improvements.map(s => s.id)).toEqual(['2.4']);
});

test('a chapter the baseline does not hold cannot regress', () => {
  const run = ledger('chapter-9', [step('9.1', 'failed', lead)]);
  expect(compareToBaseline(committed, run).regressions).toEqual([]);
});

test('a run replaces only the chapters it played, in chapter order', () => {
  const merged = mergeBaseline(committed, [
    ledger('chapter-10', [step('10.1', 'passed')]),
    ledger('chapter-2', [step('2.1', 'failed', lead)])
  ]);
  expect(Object.keys(merged)).toEqual(['chapter-1', 'chapter-2', 'chapter-10']);
  expect(merged['chapter-1']).toBe(committed['chapter-1']!);
  expect(merged['chapter-2']).toEqual({
    started: '2026-11-30T00:00:00.000Z',
    steps: { '2.1': 'failed' }
  });
});

test('the committed note splits into its chapter sections without the closing paragraph', () => {
  const note = [
    '# Title',
    '',
    'Intro.',
    '',
    '## One (`chapter-1`)',
    '',
    'Body one.',
    '',
    '## Two (`chapter-2`)',
    '',
    '### Gaps',
    '',
    'None in this chapter.',
    '',
    'Run time is wall-clock time.',
    ''
  ].join('\n');
  const sections = committedSections(note);
  expect([...sections.keys()]).toEqual(['chapter-1', 'chapter-2']);
  expect(sections.get('chapter-1')).toBe('## One (`chapter-1`)\n\nBody one.');
  expect(sections.get('chapter-2')).toBe(
    '## Two (`chapter-2`)\n\n### Gaps\n\nNone in this chapter.'
  );
});

test('the summary says when a chapter has no baseline to fail against', () => {
  const played = ledger('chapter-9', [
    step('9.1', 'failed', lead),
    step('9.2', 'not reached')
  ]);
  expect(chapterSummary(committed, played)).toBe(
    'chapter-9: 0/2 passed; 1 failed; 1 not reached; 0 regressed; no baseline yet, so gaps cannot fail the run; first gap 9.1 (unconfirmed lead): the session stopped'
  );
});

test('the summary counts regressions against the baseline', () => {
  const played = ledger('chapter-1', [
    step('1.1', 'passed'),
    step('1.2', 'failed', lead)
  ]);
  expect(chapterSummary(committed, played)).toBe(
    'chapter-1: 1/2 passed; 1 failed; 0 not reached; 1 regressed; first gap 1.2 (unconfirmed lead): the session stopped'
  );
});

test('full runs require every chapter once and preserve step order, outcomes and page health', () => {
  const first = ledger('chapter-1', [
    step('1.1', 'passed'),
    step('1.2', 'passed')
  ]);
  const second = ledger('chapter-2', [
    step('2.1', 'passed'),
    step('2.2', 'passed'),
    step('2.3', 'failed'),
    step('2.4', 'not reached')
  ]);
  expect(verifyRun(committed, [second, first])).toEqual([]);
  expect(verifyRun({}, [])).toHaveLength(1);
  expect(verifyRun(committed, [second])).toEqual([
    'chapter-1: missing chapter'
  ]);
  for (const invalid of [
    [first, first, second],
    [first, second, ledger('extra', [])],
    [{ ...first, pageErrors: ['exception'] }, second],
    [ledger('chapter-1', first.steps.slice(0, 1)), second],
    [ledger('chapter-1', [...first.steps].reverse()), second],
    [
      ledger('chapter-1', [step('1.1', 'failed'), step('1.2', 'passed')]),
      second
    ],
    [ledger('chapter-1', [...first.steps, step('1.3', 'passed')]), second]
  ]) {
    expect(verifyRun(committed, invalid).length).toBeGreaterThan(0);
  }
});

test('full verification refuses step IDs whose order is lost in a JSON object', () => {
  const played = ledger('route', [step('10', 'passed'), step('2', 'passed')]);
  const baseline = mergeBaseline({}, [played]);
  expect(
    verifyRun(baseline, [{ ...played, steps: [...played.steps].reverse() }])
  ).toEqual(['route: array-index step IDs cannot preserve baseline order']);
});
