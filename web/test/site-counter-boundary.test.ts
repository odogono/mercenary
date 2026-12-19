import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import type { GameplaySession, WorldEvent } from '../src/session/index.ts';
import {
  SAVE_SCHEMA_VERSION,
  decodeSave,
  encodeSave,
  type SaveSnapshot
} from '../src/session/save.ts';
import {
  SESSION_RESUME_STORAGE_KEY,
  readSessionResume,
  restoreSessionResume,
  type SessionResumeStorage
} from '../src/shell/resume.ts';
import {
  createWalkabout,
  requiredSettings,
  saveEnvironment
} from '../src/shell/session.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';
import { positionOverCell } from './site-position.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const rules = bundle.endgame.combat.siteDestruction;

type Counter = 'mechanoidDestroyed' | 'palyarDestroyed';
type Combat = NonNullable<SaveSnapshot['combat']>;

class MemoryStorage implements SessionResumeStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

const encoded = (session: GameplaySession): string =>
  encodeSave({
    environment,
    location: session.location,
    savedAt: '2026-12-19T00:00:00.000Z',
    schemaVersion: SAVE_SCHEMA_VERSION,
    snapshot: session.captureSaveSnapshot()
  });

/// The two ways a Save comes back: the player's own Save, and Session Resume.
const reloads: readonly [
  string,
  (session: GameplaySession) => Promise<GameplaySession>
][] = [
  [
    'a manual Save',
    async session =>
      (
        await createWalkabout(
          bundle,
          settings,
          decodeSave(encoded(session), environment).snapshot,
          []
        )
      ).session
  ],
  [
    'Session Resume',
    async session => {
      const storage = new MemoryStorage();
      storage.setItem(SESSION_RESUME_STORAGE_KEY, encoded(session));
      const resumed = await restoreSessionResume(
        readSessionResume(storage, environment),
        async snapshot =>
          (await createWalkabout(bundle, settings, snapshot, [])).session
      );
      if (resumed.kind !== 'restored') {
        throw new Error(`Session Resume ${JSON.stringify(resumed)}`);
      }
      return resumed.session;
    }
  ]
];

/// A session aboard, carrying the Anti Time Bomb, with its combat block changed.
const seeded = async (
  change: (combat: Combat) => Combat
): Promise<GameplaySession> => {
  const initial = (await createWalkabout(bundle, settings, undefined, []))
    .session;
  initial.board(1);
  initial.carry(rules.restorationSlot);
  const saved = initial.captureSaveSnapshot();
  await initial.close();
  return (
    await createWalkabout(
      bundle,
      settings,
      { ...saved, combat: change(saved.combat!) },
      []
    )
  ).session;
};

/// One shot at `cell`, played until it has landed.
const strike = (session: GameplaySession, cell: number): WorldEvent[] => {
  positionOverCell(session, cell);
  expect(session.fire().outcome.kind).toBe('fired');
  const events: WorldEvent[] = [];
  for (let i = 0; i < rules.impactFrames + 2; i++) {
    events.push(...session.advance(1 / 20).worldEvents);
  }
  return events;
};

const destroyed = (events: readonly WorldEvent[]) =>
  events.filter(event => event.kind === 'destroyed');

/// The Anti Time Bomb puts `cell` back, then the next shot destroys it again.
const cycle = (session: GameplaySession, cell: number): WorldEvent[] => {
  session.carry(rules.restorationSlot);
  expect(destroyed(strike(session, cell))).toEqual([]);
  expect(session.captureSaveSnapshot().combat!.siteTable[cell]!).toBe(
    rules.initialTable[cell]! &
      rules.reactionWipeMask &
      rules.restorationKeepMask
  );
  session.drop(rules.restorationSlot);
  return strike(session, cell);
};

const factionOf = (cell: number): 'mechanoid' | 'palyar' =>
  (rules.initialTable[cell]! & rules.mechanoidMask) !== 0
    ? 'mechanoid'
    : 'palyar';

/// An unspent Site with a reaction of its own, of the same faction as `cell`.
const freshSite = (cell: number): number =>
  rules.initialTable.findIndex(
    (byte, other) =>
      other !== cell &&
      (byte & rules.neutralMask) === 0 &&
      (byte & rules.lowIdMask) !== 0 &&
      factionOf(other) === factionOf(cell)
  );

// #1353: The Anti Time Bomb restores a Site without uncounting it, so a spent
// Site destroyed again counts once more. The census never bounded the counter.
describe('a Save whose counter passed its faction census (#1353)', () => {
  for (const [cell, counter, census] of [
    [5, 'palyarDestroyed', rules.initialCounts.palyar],
    [1, 'mechanoidDestroyed', rules.initialCounts.mechanoid]
  ] as const) {
    for (const [route, reload] of reloads) {
      test(`restores from ${route} after a spent Site pushes ${counter} past ${census}`, async () => {
        // Both counters level, so the lead stays below the Gratitude
        // Threshold and the Faction Reactions dispatch as usual.
        const session = await seeded(combat => {
          const siteTable = [...combat.siteTable];
          siteTable[cell] =
            (siteTable[cell]! | rules.destroyedMask) & rules.reactionWipeMask;
          return {
            ...combat,
            mechanoidDestroyed: census,
            palyarDestroyed: census,
            siteTable
          };
        });
        let restored: GameplaySession | undefined;
        try {
          // The spent Site counts again and reacts to nothing.
          const again = destroyed(cycle(session, cell));
          expect(again).toEqual([
            {
              cell,
              faction: factionOf(cell),
              kind: 'destroyed',
              reacting: false,
              site: 0
            }
          ]);
          expect(session.captureSaveSnapshot().combat![counter]).toBe(
            census + 1
          );

          restored = await reload(session);
          const combat = restored.captureSaveSnapshot().combat!;
          expect(combat).toEqual(session.captureSaveSnapshot().combat!);

          // Play goes on: a fresh Site of the faction still dispatches its
          // own reaction, and the counter keeps counting.
          const fresh = freshSite(cell);
          const next = destroyed(strike(restored, fresh));
          expect(next).toEqual([
            {
              cell: fresh,
              faction: factionOf(cell),
              kind: 'destroyed',
              reacting: true,
              site: rules.initialTable[fresh]! & rules.lowIdMask
            }
          ]);
          expect(restored.captureSaveSnapshot().combat![counter]).toBe(
            census + 2
          );
          // And the spent Site stays spent across the reload.
          expect(destroyed(cycle(restored, cell))[0]).toMatchObject({
            reacting: false,
            site: 0
          });
          expect(restored.captureSaveSnapshot().combat![counter]).toBe(
            census + 3
          );
        } finally {
          await session.close();
          await restored?.close();
        }
      });
    }
  }

  for (const [cell, counter] of [
    [5, 'palyarDestroyed'],
    [1, 'mechanoidDestroyed']
  ] as const satisfies readonly (readonly [number, Counter])[]) {
    test(`${counter} wraps past 0xff and the Save still restores`, async () => {
      const session = await seeded(combat => {
        const siteTable = [...combat.siteTable];
        siteTable[cell] =
          (siteTable[cell]! | rules.destroyedMask) & rules.reactionWipeMask;
        return {
          ...combat,
          mechanoidDestroyed: 0xff,
          palyarDestroyed: 0xff,
          siteTable
        };
      });
      const reloaded: GameplaySession[] = [];
      try {
        cycle(session, cell);
        expect(session.captureSaveSnapshot().combat![counter]).toBe(0);
        for (const [, reload] of reloads) {
          const restored = await reload(session);
          reloaded.push(restored);
          expect(restored.captureSaveSnapshot().combat![counter]).toBe(0);
          cycle(restored, cell);
          expect(restored.captureSaveSnapshot().combat![counter]).toBe(1);
        }
      } finally {
        await session.close();
        for (const restored of reloaded) {
          await restored.close();
        }
      }
    });
  }
});
