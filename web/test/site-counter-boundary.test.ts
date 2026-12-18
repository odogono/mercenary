import { join } from 'node:path';
import { expect, test } from 'bun:test';

import {
  SAVE_SCHEMA_VERSION,
  decodeSave,
  encodeSave
} from '../src/session/save.ts';
import {
  createWalkabout,
  requiredSettings,
  saveEnvironment
} from '../src/shell/session.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const rules = bundle.endgame.combat.siteDestruction;

// #1353: The existing validator bounds cumulative losses by the initial census.
// Exercise the last accepted value and the next real counted destruction.
for (const [cell, counter, limit] of [
  [5, 'palyarDestroyed', 114],
  [1, 'mechanoidDestroyed', 115]
] as const) {
  test(`restoring and destroying a spent Site can exceed the Save limit for ${counter}`, async () => {
    const initial = (await createWalkabout(bundle, settings, undefined, []))
      .session;
    initial.board(1);
    initial.carry(rules.restorationSlot);
    const saved = initial.captureSaveSnapshot();
    const siteTable = [...saved.combat!.siteTable];
    siteTable[cell] =
      (siteTable[cell]! | rules.destroyedMask) & rules.reactionWipeMask;
    const { session } = await createWalkabout(
      bundle,
      settings,
      {
        ...saved,
        combat: { ...saved.combat!, [counter]: limit, siteTable }
      },
      []
    );
    await initial.close();
    try {
      session.game = {
        ...session.game,
        player: {
          ...session.game.player,
          heading: Math.PI,
          position: { x: cell * 65_536 + 0x70_00, y: 0, z: 0x70_00 }
        }
      };
      expect(session.fire().outcome.kind).toBe('fired');
      for (let i = 0; i < rules.impactFrames + 2; i++) {
        session.advance(1 / 20);
      }
      const restored = session.captureSaveSnapshot().combat!;
      expect(restored[counter]).toBe(limit);
      expect(restored.siteTable[cell]! & rules.destroyedMask).toBe(0);
      session.drop(rules.restorationSlot);
      expect(session.fire().outcome.kind).toBe('fired');
      session.advance(1 / 20);
      const snapshot = session.captureSaveSnapshot();
      expect(snapshot.combat![counter]).toBe(limit + 1);
      const encoded = encodeSave({
        environment,
        location: session.location,
        savedAt: '2026-12-18T00:00:00.000Z',
        schemaVersion: SAVE_SCHEMA_VERSION,
        snapshot
      });
      const decoded = decodeSave(encoded, environment);
      await expect(
        createWalkabout(bundle, settings, decoded.snapshot, [])
      ).rejects.toThrow('faction counter is beyond its Sites');
    } finally {
      await session.close();
    }
  });
}
