import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { tourcraftContentIdentity } from '../src/dion/tourcraftContent.ts';

const MANIFEST = '/payload/dion/tourcraft/manifest.json';
const PREFIX = '/payload/dion/tourcraft/';
/// Historical D1 code and content: its pins stay fixed, so `--write` leaves it alone.
const HISTORICAL = 'research/mercenary-iii-st/scripts/taxi-source.ts';
interface Pin {
  /// Set when the pin is one served document's own sha256, not the content identity: for
  /// example `programmesSha256` in `taxi-face-rebuild-evidence.json`.
  readonly document?: string;
  readonly identity: 'baseline' | 'current';
  readonly lines: readonly number[];
  readonly path: string;
}
/// A baseline hash and the current hash that replaces it.
interface Change {
  readonly baseline: string;
  readonly current: string;
  readonly document?: string;
}
interface IdentityReport {
  readonly baseline: string | null;
  readonly changes: readonly Change[];
  readonly current: string;
  readonly documents: number;
  readonly pins: readonly Pin[];
}

/// Hash the manifest's ordered, exact served bytes with the runtime encoder. A git
/// revision supplies the comparison identity, and every served document whose bytes changed
/// since it is searched for too; pin files are read without mutation.
export const payloadIdentityReport = async (
  root: string,
  ref?: string
): Promise<IdentityReport> => {
  const revision = ref
    ? execFileSync(
        'git',
        ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`],
        { cwd: root, encoding: 'utf8' }
      ).trim()
    : null;
  const read = (path: string, commit: string | null): string =>
    commit
      ? execFileSync('git', ['show', `${commit}:${path.slice(1)}`], {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024
        })
      : readFileSync(resolve(root, '.' + path), 'utf8');
  const identity = async (commit: string | null) => {
    const text = read(MANIFEST, commit);
    const manifest = JSON.parse(text) as {
      readonly playableDocuments?: unknown;
    };
    if (!Array.isArray(manifest.playableDocuments)) {
      throw new Error('Invalid playableDocuments inventory');
    }
    const paths = new Set<string>();
    for (const entry of manifest.playableDocuments as {
      path?: unknown;
      sha256?: unknown;
    }[]) {
      if (
        !entry ||
        typeof entry.path !== 'string' ||
        !entry.path.startsWith(PREFIX) ||
        entry.path.split('/').some(part => part === '..' || part === '.') ||
        entry.path === MANIFEST ||
        !/^[\w./-]+\.json$/.test(entry.path)
      ) {
        throw new Error('Invalid playable document path');
      }
      if (paths.has(entry.path)) {
        throw new Error('Duplicate playable document path');
      }
      paths.add(entry.path);
    }
    const documents = (
      manifest.playableDocuments as { path: string; sha256: unknown }[]
    ).map(entry => {
      const bytes = read(entry.path, commit);
      if (
        new Bun.CryptoHasher('sha256').update(bytes).digest('hex') !==
        entry.sha256
      ) {
        throw new Error(`${entry.path}: manifest hash differs`);
      }
      return { path: entry.path, text: bytes };
    });
    documents.push({ path: MANIFEST, text });
    return {
      count: documents.length,
      hash: await tourcraftContentIdentity(documents),
      hashes: new Map(
        (manifest.playableDocuments as { path: string; sha256: string }[]).map(
          entry => [entry.path, entry.sha256]
        )
      )
    };
  };
  const current = await identity(null);
  const previous = revision ? await identity(revision) : null;
  const baseline = previous?.hash ?? null;
  const changes: Change[] = [];
  if (baseline && baseline !== current.hash) {
    changes.push({ baseline, current: current.hash });
  }
  for (const [path, hash] of current.hashes) {
    const before = previous?.hashes.get(path);
    if (before && before !== hash) {
      changes.push({ baseline: before, current: hash, document: path });
    }
  }
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--',
      'web/test',
      'web/e2e',
      'research/mercenary-iii-st',
      'docs/dion-tourcraft-content-contract.md'
    ],
    { cwd: root, encoding: 'utf8' }
  )
    .split('\0')
    .filter(path => /\.(?:ts|py|json|md)$/.test(path));
  const pins: Pin[] = [];
  for (const path of files) {
    const lines = readFileSync(resolve(root, path), 'utf8').split('\n');
    const searches: {
      document?: string | undefined;
      hash: string;
      kind: Pin['identity'];
    }[] = [
      { hash: current.hash, kind: 'current' },
      ...changes.flatMap(change => [
        ...(change.document
          ? [
              {
                document: change.document,
                hash: change.current,
                kind: 'current' as const
              }
            ]
          : []),
        {
          document: change.document,
          hash: change.baseline,
          kind: 'baseline' as const
        }
      ])
    ];
    for (const { document, hash, kind } of searches) {
      const matches = lines.flatMap((line, index) =>
        line.includes(hash) ? [index + 1] : []
      );
      if (matches.length) {
        pins.push({
          ...(document ? { document } : {}),
          identity: kind,
          lines: matches,
          path
        });
      }
    }
  }
  return {
    baseline,
    changes,
    current: current.hash,
    documents: current.count,
    pins
  };
};

/// Rewrite each baseline pin of the content identity to the current identity, except in the
/// historical D1 archive. A pin of one document's own hash is reported, never written: some
/// are immutable inputs (`legacyDocuments`) or recorded runs, which are regenerated, not
/// relabelled. Returns the rewritten paths.
export const writeIdentityPins = (
  root: string,
  report: IdentityReport
): string[] => {
  const paths = [
    ...new Set(
      report.pins
        .filter(
          pin =>
            pin.identity === 'baseline' &&
            !pin.document &&
            pin.path !== HISTORICAL
        )
        .map(pin => pin.path)
    )
  ];
  for (const path of paths) {
    const file = resolve(root, path);
    let text = readFileSync(file, 'utf8');
    for (const change of report.changes.filter(change => !change.document)) {
      text = text.replaceAll(change.baseline, change.current);
    }
    writeFileSync(file, text);
  }
  return paths;
};

if (import.meta.main) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const rest = args.filter(arg => arg !== '--write');
  if (
    (rest.length && !(rest.length === 2 && rest[0] === '--ref' && rest[1])) ||
    (write && !rest.length)
  ) {
    process.stderr.write(
      'Usage: bun run dion:identity [--ref <git revision> [--write]]\n'
    );
    process.exitCode = 1;
  } else {
    const root = resolve(import.meta.dir, '../..');
    const report = await payloadIdentityReport(root, rest[1]);
    process.stdout.write(
      `Current:  ${report.current} (${report.documents} documents, manifest included)\n`
    );
    if (report.baseline) {
      process.stdout.write(`Baseline: ${report.baseline}\n`);
    }
    for (const change of report.changes.filter(change => change.document)) {
      process.stdout.write(
        `Changed:  ${change.document} ${change.baseline.slice(0, 12)}… -> ${change.current.slice(0, 12)}…\n`
      );
    }
    process.stdout.write(
      `Tracked pins (${write ? 'rewriting baseline identity pins' : 'report only; --write rewrites baseline identity pins'}):\n`
    );
    for (const pin of report.pins) {
      process.stdout.write(
        `${pin.path}:${pin.lines.join(',')} (${pin.identity}${pin.document ? ` ${pin.document}` : ''})\n`
      );
    }
    if (write) {
      for (const path of writeIdentityPins(root, report)) {
        process.stdout.write(`Rewrote ${path}\n`);
      }
    }
  }
}
