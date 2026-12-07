import { existsSync, statSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  baselinePath,
  committedSections,
  mergeBaseline,
  notePath,
  readBaseline
} from '../playthrough/core/baseline.ts';
import {
  citationText,
  clock,
  ledgerDirectory,
  ledgerRoot,
  type ChapterLedger,
  type StepRecord
} from '../playthrough/core/ledger.ts';
import type {
  PendingChapter,
  PlaythroughTitle
} from '../playthrough/core/title.ts';
import { TITLES } from '../playthrough/titles.ts';

/// Write each Title's Gap Ledger note under `docs/research/`, and the baseline beside it that a later run
/// is held to, from the last run's chapter ledgers (`bun run test:playthrough` writes them to
/// `playthrough-results/ledger/`). Chapters the run played replace their own section and baseline
/// entry; the others keep what is committed, so rerunning one chapter does not drop the rest.
/// `bun run playthrough:ledger damocles` writes one Title's; with no Title, every Title the run
/// played.
///
/// The note is generated: triage happens in the step table and in the issues it files, never by
/// editing the note. It carries no text the game displayed, so no game text enters it from a run.

const cell = (text: string): string => text.replaceAll('|', String.raw`\|`);

/// A run's messages quote what the game displayed. That text stays in the local chapter
/// JSON; the tracked note keeps only that something was quoted.
const redacted = (text: string): string => text.replaceAll(/"[^"]*"/g, '"…"');

const where = (step: Pick<StepRecord, 'target'>): string => {
  const target = step.target;
  if (target === null) {
    return '';
  }
  return [
    target.body,
    target.island,
    target.cell,
    target.floor === undefined ? undefined : `Floor ${target.floor}`,
    target.room === undefined ? undefined : `Room ${target.room}`
  ]
    .filter(part => part !== undefined)
    .join(' · ');
};

const chapterSection = (
  title: PlaythroughTitle,
  ledger: ChapterLedger
): string => {
  const counts = {
    failed: ledger.steps.filter(step => step.outcome === 'failed').length,
    notReached: ledger.steps.filter(step => step.outcome === 'not reached')
      .length,
    passed: ledger.steps.filter(step => step.outcome === 'passed').length
  };
  const lines = [
    `## ${ledger.title} (\`${ledger.chapter}\`)`,
    '',
    `Run ${ledger.started}. Start: ${ledger.setup.how}.`,
    ledger.setup.assumes.length === 0
      ? 'It assumes nothing a New Game does not give.'
      : `It assumes: ${ledger.setup.assumes.join('; ')}.`,
    '',
    `${counts.passed} passed, ${counts.failed} failed, ${counts.notReached} not reached. Page errors: ${ledger.pageErrors.length}.`,
    ...(title.summary?.(ledger) ?? []).flatMap(line => ['', line]),
    '',
    '| Step | Source | The step | Target | Outcome | Run time | Panel clock |',
    '| --- | --- | --- | --- | --- | --- | --- |'
  ];
  for (const step of ledger.steps) {
    lines.push(
      `| ${step.id} | ${cell(citationText(step.cite))} | ${cell(step.says)} | ${cell(where(step))} | ${step.outcome} | ${clock(step.evidence?.wallSeconds)} | ${step.evidence?.panel['clock'] ?? ''} |`
    );
  }
  const gaps = ledger.steps.filter(
    step => step.gap !== null || step.notes.length > 0
  );
  lines.push('', '### Gaps', '');
  if (gaps.length === 0) {
    lines.push('None in this chapter.');
  }
  for (const step of gaps) {
    for (const note of step.notes) {
      lines.push(
        `- **${step.id}, noted (did not stop the step).** ${cell(redacted(note))}`
      );
    }
    if (step.gap !== null) {
      lines.push(
        `- **${step.id}, ${step.gap.class}.** ${cell(redacted(step.gap.detail.split('\n')[0]!).replace(/[\s.]*$/, '.'))} The step had to prove that ${step.proves}.`
      );
    }
  }
  return lines.join('\n');
};

/// A chapter the Title cannot begin yet: its steps, unplayed, and what it lacks.
const pendingSection = (chapter: PendingChapter): string =>
  [
    `## ${chapter.title} (\`${chapter.id}\`)`,
    '',
    `Not played: ${chapter.missing}.`,
    '',
    '| Step | Source | The step | Target |',
    '| --- | --- | --- | --- |',
    ...chapter.steps.map(
      step =>
        `| ${step.id} | ${cell(citationText(step.cite))} | ${cell(step.says)} | ${cell(where({ target: step.target ?? null }))} |`
    ),
    '',
    '### Gaps',
    '',
    `- **${chapter.id}, ${chapter.gapClass ?? 'missing feature'}.** ${cell(chapter.missing)}.`
  ].join('\n');

const readText = async (path: string): Promise<string> =>
  readFile(path, 'utf8').catch(() => '');

const write = async (title: PlaythroughTitle): Promise<void> => {
  const directory = ledgerDirectory(title.id);
  const names = (await readdir(directory))
    .filter(name => name.endsWith('.json'))
    .sort((left, right) =>
      left
        .replace(/\.json$/, '')
        .localeCompare(right.replace(/\.json$/, ''), 'en', { numeric: true })
    );
  const ledgers = await Promise.all(
    names.map(
      async name =>
        JSON.parse(
          await readFile(join(directory, name), 'utf8')
        ) as ChapterLedger
    )
  );
  if (ledgers.length === 0) {
    throw new Error(`${directory} holds no chapter ledgers`);
  }
  for (const step of [
    ...ledgers.flatMap(ledger => ledger.steps),
    ...(title.pending ?? []).flatMap(chapter => chapter.steps)
  ]) {
    if ('note' in step.cite) {
      const cited = join(dirname(notePath(title.id)), step.cite.note);
      // Either a research note directly beside the ledger note or an ADR under `docs/adr/`.
      if (
        !/^(?:\.\.\/adr\/)?[\w-][\w.-]*\.md$/.test(step.cite.note) ||
        !existsSync(cited) ||
        !statSync(cited).isFile()
      ) {
        throw new Error(
          `${step.id} cites ${step.cite.note}, which is not a Markdown file directly under docs/research/ or docs/adr/`
        );
      }
    } else if (!Object.hasOwn(title.solutions, step.cite.solution)) {
      throw new Error(
        `${step.id} cites ${step.cite.solution}, not one of ${title.name}'s solutions`
      );
    }
  }
  const note = notePath(title.id);
  const baseline = baselinePath(title.id);
  const kept = committedSections(await readText(note));
  // A chapter the Title cannot begin yet is always listed; a run of it replaces its entry.
  for (const chapter of title.pending ?? []) {
    kept.set(chapter.id, pendingSection(chapter));
  }
  for (const ledger of ledgers) {
    kept.set(ledger.chapter, chapterSection(title, ledger));
  }
  const sections = [...kept.entries()]
    .sort(([left], [right]) =>
      left.localeCompare(right, 'en', { numeric: true })
    )
    .map(([, section]) => section);
  const sources = Object.entries(title.solutions).map(
    ([id, source]) =>
      `- \`${id}\`: [${source.title}](${source.url})${source.continued === undefined ? '' : `, continued [here](${source.continued})`}`
  );
  const text = [
    `# ${title.name} Solution Playthrough: Gap Ledger`,
    '',
    'Generated by `bun run playthrough:ledger` in `web/`, each chapter from its last',
    '`bun run test:playthrough`, with the baseline a run is held to beside it',
    `(\`${title.id}-solution-playthrough-ledger.json\`). Do not edit either by hand. A step this note`,
    'records as passed that a later run does not complete is a Step Regression, and fails that',
    'chapter’s run.',
    '',
    ...title.method,
    '',
    'Steps are paraphrased with a citation; no solution text is copied here. An Evidence',
    'Playthrough chapter cites a research note beside this one instead. Sources:',
    '',
    ...sources,
    '',
    ...sections.flatMap(section => [section, '']),
    ...title.closing,
    ''
  ].join('\n');
  await writeFile(note, text);
  await writeFile(
    baseline,
    `${JSON.stringify(mergeBaseline(await readBaseline(baseline), ledgers), null, 2)}\n`
  );
  process.stdout.write(
    `wrote ${note} and its baseline from ${ledgers.length} chapter ledger(s)\n`
  );
};

const main = async (): Promise<void> => {
  const named = process.argv[2];
  if (named !== undefined && !Object.hasOwn(TITLES, named)) {
    throw new Error(
      `no Solution Playthrough for ${named}; one of: ${Object.keys(TITLES).join(', ')}`
    );
  }
  // With no Title named, write every Title the run played: one with no ledger directory did not.
  const titles =
    named === undefined
      ? Object.values(TITLES).filter(title =>
          existsSync(ledgerDirectory(title.id))
        )
      : [TITLES[named]!];
  if (titles.length === 0) {
    throw new Error(`${ledgerRoot()} holds no Title's chapter ledgers`);
  }
  for (const title of titles) {
    await write(title);
  }
};

await main();
