import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import {
  baselinePath,
  readBaseline,
  verifyRun
} from '../playthrough/core/baseline.ts';
import { ledgerRoot, type ChapterLedger } from '../playthrough/core/ledger.ts';
import { TITLES } from '../playthrough/titles.ts';

/// Compare a complete ledger directory without merging it into the baseline.
/// Keep game text, screenshots and page error details in the local archive.
const root = process.argv[2] ?? ledgerRoot();
const summary = [];
for (const entry of await readdir(root, { withFileTypes: true })) {
  if (entry.isDirectory() && !Object.hasOwn(TITLES, entry.name)) {
    throw new Error(`Unexpected Title directory ${entry.name}`);
  }
}
for (const title of Object.keys(TITLES)) {
  const path = join(root, title);
  const files = await readdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  });
  const chapters: ChapterLedger[] = [];
  for (const file of files.sort()) {
    if (!file.endsWith('.json')) {
      continue;
    }
    const ledger: ChapterLedger = JSON.parse(
      await readFile(join(path, file), 'utf8')
    );
    if (!Array.isArray(ledger.steps) || !Array.isArray(ledger.pageErrors)) {
      throw new Error(`${title}/${file}: missing steps or page error log`);
    }
    if (file !== ledger.chapter + '.json') {
      throw new Error(`${title}/${file}: chapter name mismatch`);
    }
    chapters.push(ledger);
  }
  const problems = verifyRun(await readBaseline(baselinePath(title)), chapters);
  if (problems.length) {
    process.exitCode = 1;
  }
  const recorded = chapters.map(({ chapter, steps }) => [
    chapter,
    steps.map(({ id, outcome }) => [id, outcome])
  ]);
  summary.push({
    chapters: chapters.length,
    pageErrors: chapters.reduce((n, c) => n + c.pageErrors.length, 0),
    problems,
    sha256: createHash('sha256').update(JSON.stringify(recorded)).digest('hex'),
    steps: chapters.reduce((n, c) => n + c.steps.length, 0),
    title
  });
}
process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
