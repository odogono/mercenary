import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { GameplaySession, sessionContent } from '../src/session/index.ts';
import {
  SAVE_SCHEMA_VERSION,
  decodeSave,
  encodeSave,
  type SaveSnapshot
} from '../src/session/save.ts';
import { flightModel, loadSettings } from '../src/settings/index.ts';
import { saveEnvironment } from '../src/shell/session.ts';
import { World } from '../src/world/index.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const world = new World(bundle);
if (bundle.flight === undefined) {
  throw new Error('the Data Payload is incomplete');
}
const rules = bundle.endgame.combat.siteDestruction;
const settings = loadSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const content = sessionContent(
  world,
  bundle,
  flightModel(settings.flight, bundle.flight, world.groundExtent)
);
const environment = saveEnvironment(bundle, settings);

/// A Save built around one tampered combat block, for the codec to refuse.
const envelopeWith = async (combat: SaveSnapshot['combat']): Promise<string> =>
  encodeSave({
    environment,
    location: { kind: 'surface' },
    savedAt: '2026-08-23T00:00:00.000Z',
    schemaVersion: SAVE_SCHEMA_VERSION,
    snapshot: { ...(await session()).captureSaveSnapshot(), combat }
  });

/// Restoring with one field of the combat block changed.
const restoreWith = async (
  change: (
    combat: NonNullable<SaveSnapshot['combat']>
  ) => SaveSnapshot['combat']
): Promise<void> => {
  const snapshot = (await session()).captureSaveSnapshot();
  await GameplaySession.restore(content, undefined, {
    ...snapshot,
    combat: change(snapshot.combat!)
  });
};

const session = (): Promise<GameplaySession> =>
  GameplaySession.create(content, {
    heading: 0,
    pitch: 0,
    position: { x: 0, y: 0, z: 0 },
    roll: 0,
    speed: 0,
    yawVelocity: 0
  });

/// A Site of each kind, taken from the decoded census.
const mechanoidCell = rules.initialTable.findIndex(
  byte => (byte & rules.mechanoidMask) !== 0 && (byte & rules.neutralMask) === 0
);

describe('the Site Ledger a Gameplay Session owns', () => {
  test('starts from the decoded partition with nothing destroyed', async () => {
    const observed = (await session()).observations().observations;

    expect(observed['destroyedCells']).toBe('');
    expect(observed['palyarDestroyed']).toBe(0);
    expect(observed['mechanoidDestroyed']).toBe(0);
  });

  test('is carried in the session half of a Save Snapshot', async () => {
    const snapshot = (await session()).captureSaveSnapshot();

    expect(snapshot.combat).not.toBeNull();
    expect(snapshot.combat!.siteTable).toHaveLength(256);
    expect(snapshot.combat!.siteTable).toEqual([...rules.initialTable]);
    expect(snapshot.combat!.palyarDestroyed).toBe(0);
    expect(snapshot.combat!.mechanoidDestroyed).toBe(0);
  });

  test('restores a struck ledger, counters and all', async () => {
    const original = await session();
    const struck = original.captureSaveSnapshot();
    const table = [...struck.combat!.siteTable];
    table[mechanoidCell] = table[mechanoidCell]! | rules.destroyedMask;
    const wounded = {
      ...struck,
      combat: {
        approachSeconds: 0,
        attackerVelocity: null,
        hostileShot: null,
        impact: null,
        mechanoidDestroyed: 7,
        palyarDestroyed: 3,
        playerShot: null,
        siteTable: table
      }
    };

    const restored = await GameplaySession.restore(content, undefined, wounded);
    const observed = restored.observations().observations;

    expect(observed['destroyedCells']).toBe(
      mechanoidCell.toString(16).padStart(2, '0')
    );
    expect(observed['mechanoidDestroyed']).toBe(7);
    expect(observed['palyarDestroyed']).toBe(3);
    // The counters came back as stored rather than recounted from the table,
    // which is the only way a restored Site's history survives.
    expect(restored.captureSaveSnapshot().combat).toEqual(wounded.combat);
  });
});

describe('a Save whose combat state could not have happened', () => {
  test('is refused when a counter stands beyond a byte', async () => {
    await expect(
      restoreWith(combat => ({ ...combat, mechanoidDestroyed: 0x1_00 }))
    ).rejects.toThrow('faction counter is beyond its Sites');
    await expect(
      restoreWith(combat => ({ ...combat, palyarDestroyed: -1 }))
    ).rejects.toThrow('faction counter is beyond its Sites');
  });

  // #1353: the Anti Time Bomb lets a Site be counted again, so with it in the
  // world every byte is reachable; without it, each Site counts at most once.
  test('accepts any byte while the Anti Time Bomb is in the world', async () => {
    await restoreWith(combat => ({
      ...combat,
      mechanoidDestroyed: 0xff,
      palyarDestroyed: rules.initialCounts.palyar + 1
    }));
  });

  test('is refused beyond the census when no Anti Time Bomb exists', async () => {
    const bombless = {
      ...content,
      objects: content.objects.filter(
        object => object.slot !== rules.restorationSlot
      )
    };
    const snapshot = (
      await GameplaySession.create(bombless, {
        heading: 0,
        pitch: 0,
        position: { x: 0, y: 0, z: 0 },
        roll: 0,
        speed: 0,
        yawVelocity: 0
      })
    ).captureSaveSnapshot();
    const withCounter = (mechanoidDestroyed: number) =>
      GameplaySession.restore(bombless, undefined, {
        ...snapshot,
        combat: { ...snapshot.combat!, mechanoidDestroyed }
      });

    await withCounter(rules.initialCounts.mechanoid);
    await expect(
      withCounter(rules.initialCounts.mechanoid + 1)
    ).rejects.toThrow('faction counter is beyond its Sites');
  });

  test('is refused when the Site Ledger has gained state', async () => {
    await expect(
      restoreWith(combat => {
        const siteTable = [...combat.siteTable];
        // A reaction id no cell ever carried.
        siteTable[0] = (siteTable[0]! | rules.lowIdMask) & 0xff;
        return { ...combat, siteTable };
      })
    ).rejects.toThrow('gained state at cell 0');
  });

  test('is refused when a shot is flying with nowhere to be', async () => {
    await expect(
      restoreWith(combat => ({
        ...combat,
        playerShot: { secondsLeft: 0.2, velocity: { x: 1, y: 0, z: 0 } }
      }))
    ).rejects.toThrow('Player Projectile and its place disagree');
  });

  test('is refused when a hostile shot is flying with nowhere to be', async () => {
    await expect(
      restoreWith(combat => ({
        ...combat,
        hostileShot: { secondsLeft: 0.2, velocity: { x: 1, y: 0, z: 0 } }
      }))
    ).rejects.toThrow('Hostile Projectile and its place disagree');
  });

  test('is refused when an impact outlives its own lifecycle', async () => {
    await expect(
      restoreWith(combat => ({
        ...combat,
        impact: { cell: 1, secondsLeft: (rules.impactFrames + 1) / 20 }
      }))
    ).rejects.toThrow('impact outlives its own lifecycle');
  });

  test('is refused when it installs a mover the payload has not got', async () => {
    const snapshot = (await session()).captureSaveSnapshot();
    await expect(
      GameplaySession.restore(content, undefined, {
        ...snapshot,
        game: { ...snapshot.game, mover: 200 }
      })
    ).rejects.toThrow('installs missing mover 200');
  });

  test('is refused when a world with Sites carries no combat state at all', async () => {
    const snapshot = (await session()).captureSaveSnapshot();
    await expect(
      GameplaySession.restore(content, undefined, { ...snapshot, combat: null })
    ).rejects.toThrow('no combat state for a world with Sites');
  });
});

describe('the closed codec the combat block travels in', () => {
  test('will not even write a Site Ledger of the wrong size', async () => {
    const snapshot = (await session()).captureSaveSnapshot();

    // Encoding reads its own output back, so a Save this wrong never reaches
    // storage to be refused later.
    expect(() =>
      encodeSave({
        environment,
        location: { kind: 'surface' },
        savedAt: '2026-08-23T00:00:00.000Z',
        schemaVersion: SAVE_SCHEMA_VERSION,
        snapshot: {
          ...snapshot,
          combat: {
            ...snapshot.combat!,
            siteTable: snapshot.combat!.siteTable.slice(0, 255)
          }
        }
      })
    ).toThrow('siteTable must contain 256 bytes');
  });

  test('refuses a field it was not expecting', async () => {
    const saved = JSON.parse(
      await envelopeWith((await session()).captureSaveSnapshot().combat)
    );
    saved.snapshot.combat.morale = 3;

    expect(() => decodeSave(JSON.stringify(saved), environment)).toThrow(
      'unexpected field morale'
    );
  });

  test('refuses a field it was expecting', async () => {
    const saved = JSON.parse(
      await envelopeWith((await session()).captureSaveSnapshot().combat)
    );
    delete saved.snapshot.combat.palyarDestroyed;

    expect(() => decodeSave(JSON.stringify(saved), environment)).toThrow(
      'palyarDestroyed'
    );
  });

  test('refuses schemas before the supported heading migration', async () => {
    const saved = JSON.parse(
      await envelopeWith((await session()).captureSaveSnapshot().combat)
    );
    saved.schemaVersion = 10;

    expect(() => decodeSave(JSON.stringify(saved), environment)).toThrow(
      'unsupported Save schemaVersion 10'
    );
  });
});
