import { describe, expect, test } from 'bun:test';

import { decodeDamoclesSave } from '../src/damocles/save.ts';
import { damoclesTitle } from '../src/damocles/title.ts';
import { DION_STORAGE, DionRecordRefused } from '../src/dion/save.ts';
import { dionTitle } from '../src/dion/title.ts';
import type { TourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  TOURCRAFT_SAVE_SCHEMA_VERSION,
  createTourcraftSavePersistence,
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { decodeSave, type SaveEnvironment } from '../src/session/save.ts';
import { titleStorageKeys } from '../src/shell/title.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';

/// Mercenary III's reserved identity (#647, D1 item 7): its own Title, storage keys and
/// record identity, and refusal in both directions between it and the other Titles.

const memory = (entries: Record<string, string>): Storage => {
  const map = new Map(Object.entries(entries));
  return {
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
    removeItem: key => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    }
  };
};

const content: TourcraftContent = await loadTestTourcraftContent();

/// A New Game's record as the Save codec writes it.
const newGameRecord = async (): Promise<Record<string, unknown>> => {
  const session = await TourcraftSession.create(content);
  return JSON.parse(
    encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session),
      '2026-10-01T00:00:00Z'
    )
  );
};
const identity = (await newGameRecord())['identity'] as Record<string, unknown>;

const decode = (encoded: string) => () =>
  decodeTourcraftRecord(encoded, content);

const dionRecord = (identity: object): string =>
  JSON.stringify({
    identity,
    savedAt: '2026-10-01T00:00:00Z',
    schemaVersion: TOURCRAFT_SAVE_SCHEMA_VERSION,
    where: 'METIS'
  });

describe('the Mercenary III Title identity', () => {
  test('is its own Title with storage keys of its own', () => {
    expect(dionTitle.slug).toBe('dion');
    const keys = [
      DION_STORAGE.resume,
      DION_STORAGE.lock,
      DION_STORAGE.ownershipChannel,
      DION_STORAGE.save(1)
    ];
    for (const other of [titleStorageKeys('targ'), damoclesTitle.storage]) {
      const theirs = [
        other.resume,
        other.lock,
        other.ownershipChannel,
        other.save(1),
        other.save(2),
        other.save(3)
      ];
      expect(keys.some(key => theirs.includes(key))).toBe(false);
    }
    expect(DION_STORAGE.resume).toBe(
      'mercenary.browser-shell.dion.session-resume.v1'
    );
    expect(DION_STORAGE.save(3)).toBe(
      'mercenary.browser-shell.dion.save.v1.slot-3'
    );
  });

  test('names the Title, the pinned program and the content', () => {
    expect(identity).toEqual({
      contentSha256: content.contentSha256,
      destination: 'metis',
      programSha256:
        '4e8b74122910bcaa109b944eebb6f0ec18fdeb1175c34eea3c932d0e1b18b62c',
      title: 'dion'
    });
  });

  test('refuses Damocles and Targ records as foreign', () => {
    expect(
      decode(
        JSON.stringify({
          identity: { destination: 'damocles', title: 'damocles' },
          schemaVersion: 26
        })
      )
    ).toThrow(new DionRecordRefused('a damocles record, not Mercenary III'));
    expect(
      decode(JSON.stringify({ environment: {}, schemaVersion: 18 }))
    ).toThrow(new DionRecordRefused('identity is not a record'));
    expect(decode('{')).toThrow(DionRecordRefused);
    expect(decode('{')).toThrow('JSON');
  });

  test('refuses a Mercenary III record of other content or missing snapshot', () => {
    expect(
      decode(dionRecord({ ...identity, programSha256: 'f'.repeat(64) }))
    ).toThrow('Incompatible Mercenary III content');
    expect(
      decode(dionRecord({ ...identity, contentSha256: 'e'.repeat(64) }))
    ).toThrow('Incompatible Mercenary III content');
    expect(decode(dionRecord(identity))).toThrow('Invalid Save envelope');
  });

  test('is refused by the Damocles and Targ decoders', async () => {
    const record = JSON.stringify(await newGameRecord());
    expect(() =>
      decodeDamoclesSave(record, {
        catalogueProgramSha256:
          '8d512ac60792eeae7b18afdc724ff27ac6028a1e08f7647e62842bea08e9a2ef',
        destination: 'damocles',
        presentationSha256: 'test',
        title: 'damocles'
      })
    ).toThrow();
    expect(() => decodeSave(record, {} as SaveEnvironment)).toThrow();
  });

  test('describes its own slots, saves and restores only Mercenary III', async () => {
    let session = await TourcraftSession.create(content);
    const storage = memory({
      [DION_STORAGE.save(2)]: JSON.stringify({
        identity: { title: 'damocles' }
      }),
      [titleStorageKeys('damocles').save(1)]: dionRecord(identity)
    });
    const persistence = createTourcraftSavePersistence({
      capture: () => ({
        snapshot: session.captureResume(),
        where: tourcraftWhere(session)
      }),
      content,
      release: () => {},
      restore: async record => {
        session = await TourcraftSession.create(content, record);
      },
      storage
    });
    // A Damocles slot holding an MIII record is not an MIII slot: slot 1 here is empty.
    expect(persistence.describe(1)).toEqual({ slot: 1, state: 'empty' });
    expect(persistence.describe(2)).toMatchObject({ state: 'invalid' });
    session.advance(1.24);
    const saved = session.snapshot;
    expect(persistence.save(1)).toEqual({ kind: 'done' });
    expect(storage.getItem(DION_STORAGE.save(1))).not.toBeNull();
    session.advance(2);
    const load = persistence.load(1);
    expect(load.kind === 'pending' && (await load.completed)).toEqual({
      kind: 'done'
    });
    expect(session.snapshot).toEqual(saved);

    const old = JSON.stringify({
      ...JSON.parse(storage.getItem(DION_STORAGE.save(1))!),
      schemaVersion: 23
    });
    storage.setItem(DION_STORAGE.save(1), old);
    session.advance(2);
    const active = session.snapshot;
    expect(persistence.load(1)).toMatchObject({
      kind: 'failed',
      reason: expect.stringContaining('Start a New Game')
    });
    expect(session.snapshot).toEqual(active);
    expect(storage.getItem(DION_STORAGE.save(1))).toBe(old);
  });
});
