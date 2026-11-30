import { expect, test } from 'bun:test';

import {
  committedSections,
  compareToBaseline,
  mergeBaseline,
  regressionMessage,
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
