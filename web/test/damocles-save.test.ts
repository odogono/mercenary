import { describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import { createDamoclesResumePersistence } from '../src/damocles/resume.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  damoclesWhere,
  decodeDamoclesSave,
  encodeDamoclesSave
} from '../src/damocles/save.ts';
import { createDamoclesSavePersistence } from '../src/damocles/saves.ts';
import { DamoclesSession } from '../src/damocles/session.ts';
import { takeIntoStack } from '../src/damocles/stackBytes.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import { presentationIdentity } from '../src/damocles/title.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { createNewGameAction } from '../src/shell/menu.ts';
import { titleStorageKeys } from '../src/shell/title.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { comparable, storyAt } from './damocles-story.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

const load = async () => {
  const [rawCatalogue, presentationText, rawStrings] = await Promise.all([
    loadCatalogue(),
    Bun.file(new URL('../damocles/eris.json', import.meta.url)).text(),
    Bun.file('../payload/damocles/strings.json').json()
  ]);
  const catalogue = rawCatalogue;
  const doc = readErisPresentation(JSON.parse(presentationText));
  const presentationSha256 = await sha256(presentationText);
  return {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    identity: damoclesSaveIdentity(catalogue, presentationSha256),
    models: modelsOf(catalogue),
    poses: await arrivalPoses(),
    presentationSha256,
    strings: parseDamoclesStrings(rawStrings),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
};

const sha256 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
};

describe('Damocles Saves', () => {
  test('restores a pending briefcase Drop and its stored contents exactly', async () => {
    const loaded = await load();
    const initial = (await DamoclesSession.create(loaded)).captureResume();
    const carried = [
      'object-slot-108',
      'object-slot-92',
      'object-slot-178',
      'object-slot-151',
      'object-slot-157',
      'object-slot-158',
      'object-slot-180',
      'object-slot-202',
      'object-slot-203',
      'object-slot-204',
      'object-slot-215'
    ];
    const original = await DamoclesSession.create(loaded, {
      ...initial,
      carried,
      pendingBriefcaseDrop: {
        head: 'object-slot-108',
        residence: {
          body: 'body-11',
          kind: 'surface',
          placementClass: 4,
          position: { x: 0, y: 0, z: 0 }
        }
      },
      pose: {
        body: 'body-11',
        heading: 0,
        pitch: 0,
        position: { x: 0, y: loaded.doc.eye.heightUnits, z: 0 }
      },
      residence: carried.map(instance => ({
        instance,
        residence: {
          kind: 'carried',
          placementClass: loaded.catalogue.instances.find(
            item => item.id === instance
          )!.placementClass!
        }
      })),
      structure: null
    });
    const roundTrip = async (session: DamoclesSession) =>
      DamoclesSession.create(
        loaded,
        decodeDamoclesSave(
          encodeDamoclesSave({
            identity: loaded.identity,
            savedAt: '2026-09-18T17:00:00.000Z',
            schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
            snapshot: session.captureResume(),
            where: 'ERIS'
          }),
          loaded.identity,
          { catalogue: loaded.catalogue }
        ).snapshot
      );
    const restored = await roundTrip(original);
    expect(comparable(restored.captureResume())).toEqual(
      comparable(original.captureResume())
    );
    expect(original.drop()).toEqual({ kind: 'dropped' });
    expect(restored.drop()).toEqual({ kind: 'dropped' });
    expect(comparable(restored.captureResume())).toEqual(
      comparable(original.captureResume())
    );
    expect(restored.captureResume().briefcaseStore).toEqual([
      'object-slot-215'
    ]);
    const stored = await roundTrip(restored);
    expect(comparable(stored.captureResume())).toEqual(
      comparable(restored.captureResume())
    );
    original.advance(16 / 50);
    stored.advance(16 / 50);
    expect(original.take()).toEqual({ kind: 'took' });
    expect(stored.take()).toEqual({ kind: 'took' });
    expect(comparable(stored.captureResume())).toEqual(
      comparable(original.captureResume())
    );
    expect(stored.snapshot.carried).toEqual(carried);
  });

  test('round-trip the same envelope Session Resume uses', async () => {
    const loaded = await load();
    const session = await DamoclesSession.create(loaded);
    session.teleportToCell(2, 3);
    const record = {
      identity: loaded.identity,
      savedAt: '2026-09-12T08:00:00.000Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot: session.captureResume(),
      where: damoclesWhere(session.snapshot)
    };
    const decoded = decodeDamoclesSave(
      encodeDamoclesSave(record),
      loaded.identity
    );
    expect(decoded).toEqual(record);
    expect(decoded.where).toBe('ERIS 02-03');
  });

  test('refuses old schemas, invalid attachment state and a Catalogue mismatch', async () => {
    const loaded = await load();
    expect(() =>
      decodeDamoclesSave('{"schemaVersion":1}', loaded.identity)
    ).toThrow(/schema 1/);
    const session = await DamoclesSession.create(loaded);
    const encoded = encodeDamoclesSave({
      identity: loaded.identity,
      savedAt: '2026-09-12T08:00:00.000Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot: session.captureResume(),
      where: damoclesWhere(session.snapshot)
    });
    expect(() =>
      decodeDamoclesSave(encoded, {
        ...loaded.identity,
        catalogueProgramSha256: 'other'
      })
    ).toThrow(/payload identity/);
    expect(() =>
      decodeDamoclesSave(
        JSON.stringify({ ...JSON.parse(encoded), schemaVersion: 3 }),
        loaded.identity
      )
    ).toThrow(/schema 3/);
    const invalidEntrance = JSON.parse(encoded);
    invalidEntrance.snapshot.structure.attachments[0].openUnits = -1;
    expect(() =>
      decodeDamoclesSave(JSON.stringify(invalidEntrance), loaded.identity)
    ).toThrow(/attachment state/);
    const editedPresentation = encodeDamoclesSave({
      identity: { ...loaded.identity, presentationSha256: 'other' },
      savedAt: '2026-09-12T08:00:00.000Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot: session.captureResume(),
      where: damoclesWhere(session.snapshot)
    });
    expect(() =>
      decodeDamoclesSave(editedPresentation, loaded.identity)
    ).toThrow(/payload identity/);
    const bodilessPose = JSON.parse(encoded);
    delete bodilessPose.snapshot.pose.body;
    expect(() =>
      decodeDamoclesSave(JSON.stringify(bodilessPose), loaded.identity)
    ).toThrow(/names no Body/);
    const incomplete = JSON.parse(encoded);
    delete incomplete.snapshot.script;
    expect(() =>
      decodeDamoclesSave(JSON.stringify(incomplete), loaded.identity)
    ).toThrow(/snapshot.script/);
  });

  test('round-trips a suspended response without replaying effects', async () => {
    const loaded = await load();
    const session = await DamoclesSession.create(loaded);
    const initial = session.captureResume();
    const suspended = {
      ...initial,
      carried: ['object-slot-183'],
      residence: [
        {
          instance: 'object-slot-183',
          residence: { kind: 'carried' as const, placementClass: 4 }
        }
      ],
      script: storyAt(2, 10),
      stackBytes: takeIntoStack(initial.stackBytes!, 0, 183)
    };
    const record = {
      identity: loaded.identity,
      savedAt: '2026-09-18T17:00:00.000Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot: suspended,
      where: 'ERIS 07-08'
    };
    expect(
      decodeDamoclesSave(encodeDamoclesSave(record), loaded.identity)
    ).toEqual(record);
    const stale = JSON.parse(encodeDamoclesSave(record));
    stale.snapshot.script.talk.group = 'AAAA';
    await expect(
      DamoclesSession.create(
        loaded,
        decodeDamoclesSave(JSON.stringify(stale), loaded.identity).snapshot
      )
    ).rejects.toThrow('New Game');
    const foreignResidence = {
      ...record,
      snapshot: {
        ...record.snapshot,
        carried: [],
        residence: [
          {
            instance: 'object-slot-183',
            // The State Office's Floor 0 lists groups 1 and 7 only (#1000).
            residence: {
              body: 'body-11',
              insertionGroup: 3,
              kind: 'structure' as const,
              level: 0,
              parent: 'eris-surface-89',
              placementClass: 4,
              position: { x: 0, y: 0, z: 0 }
            }
          }
        ]
      }
    };
    expect(() =>
      decodeDamoclesSave(
        encodeDamoclesSave(foreignResidence),
        loaded.identity,
        { catalogue: loaded.catalogue }
      )
    ).toThrow(/Catalogue/);
    const restored = await DamoclesSession.create(loaded, suspended);
    expect(restored.drainEffects()).toEqual([]);
    restored.advance(190 / 50);
    expect(restored.captureResume().script.display.text).toBe(
      presentedText(loaded.strings, 'script2-inline-2')!
    );
  });

  test('identity pins the presentation by content, not by a declared version', async () => {
    const text = await Bun.file(
      new URL('../damocles/eris.json', import.meta.url)
    ).text();
    const loaded = await load();

    // The loader hashes the bytes it served, so the suite and the Title agree.
    expect(await presentationIdentity([text])).toBe(loaded.presentationSha256);

    // An edit that leaves every declared schema version alone still changes identity. That is
    // the whole reason this replaced erisSchemaVersion, which such an edit would not move.
    const edited = text.replace('"ERIS"', '"ERIS "');
    expect(edited).not.toBe(text);
    expect(await presentationIdentity([edited])).not.toBe(
      loaded.presentationSha256
    );

    // Documents join in a fixed order, and the separator keeps concatenation from colliding.
    expect(await presentationIdentity(['a', 'b'])).not.toBe(
      await presentationIdentity(['b', 'a'])
    );
    expect(await presentationIdentity(['ab', ''])).not.toBe(
      await presentationIdentity(['a', 'b'])
    );
  });

  test('New Game leaves player Saves standing', async () => {
    const loaded = await load();
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      removeItem: (key: string) => {
        map.delete(key);
      },
      setItem: (key: string, value: string) => {
        map.set(key, value);
      }
    };
    const keys = titleStorageKeys('damocles');
    let session = await DamoclesSession.create(loaded);
    session.teleportToCell(1, 1);
    const persistence = createDamoclesSavePersistence({
      capture: () => ({
        snapshot: session.captureResume(),
        where: damoclesWhere(session.snapshot)
      }),
      catalogue: loaded.catalogue,
      identity: loaded.identity,
      release: () => undefined,
      restore: async snapshot => {
        session = await DamoclesSession.create(loaded, snapshot);
      },
      slotKey: keys.save,
      storage
    });
    expect(persistence.save(1).kind).toBe('done');
    let started: Promise<DamoclesSession> | undefined;
    const newGame = createNewGameAction(() => {
      started = DamoclesSession.create(loaded);
    });
    expect(newGame.press().kind).toBe('armed');
    expect(newGame.press().kind).toBe('started');
    await session.close();
    session = await started!;
    expect(session.snapshot.cell).toEqual({ x: 7, z: 8 });
    expect(persistence.describe(1).state).toBe('saved');
    expect(keys.save(1)).not.toBe(titleStorageKeys('targ').save(1));
  });

  test('a Resume write failure is reported, not swallowed', async () => {
    const loaded = await load();
    const session = await DamoclesSession.create(loaded);
    const failures: string[] = [];
    const persistence = createDamoclesResumePersistence({
      identity: loaded.identity,
      onFailure: reason => failures.push(reason),
      session: () => session,
      storage: {
        getItem: () => null,
        removeItem: () => undefined,
        setItem: () => {
          throw new Error('quota exceeded');
        }
      }
    });
    persistence.dirty();
    expect(persistence.checkpoint(true)).toEqual({
      kind: 'failed',
      reason: 'quota exceeded'
    });
    expect(failures).toEqual(['quota exceeded']);
  });
});
