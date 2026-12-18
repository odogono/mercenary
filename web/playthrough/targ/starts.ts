import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import { CELL_SIZE, liftPadPosition } from './planner.ts';
import { installSimFps, readState, surface } from './session.ts';

/// A Targ Playthrough Chapter's built start: a fresh `GameplaySession` instantiated inside the
/// browser page, driven through the real opening/state transitions so its opaque NorthTalk group
/// snapshot is coherent, round-tripped through the schema-24 Save codec, and restored through the
/// Browser Shell's ordinary Session Resume.
///
/// Every edit is stated in `assumes` so the Gap Ledger records exactly what was given rather than
/// played.

export interface TargStart {
  /// One line per assumption, for the Gap Ledger.
  readonly assumes: readonly string[];
  /// Craft slot to start aboard (optional; on foot if omitted).
  readonly board?: number;
  /// Whether to run the opening Dart purchase (`Y` at `DO YOU WANT TO BUY?`) so `commerce.talk`
  /// records the Dart as bought and clears the opening pitch. Defaults to true.
  readonly buyDart?: boolean;
  /// Object slots carried in bottom-to-top LIFO order.
  readonly carried?: readonly number[];
  /// Override credit balance after the opening purchase.
  readonly credits?: number;
  /// Pre-destroy this many Mechanoid sites via real `fire()` calls (excluding `excludeCells`) so
  /// an Evidence Playthrough can trigger Palyar gratitude (105th site) by player input alone.
  readonly destroyMechanoidSites?: {
    readonly count: number;
    readonly excludeCells?: readonly number[];
  };
  /// Non-craft objects dropped at specific surface coordinates so a chapter can pick them up in
  /// order by player input alone.
  readonly dropOnSurface?: readonly {
    readonly slot: number;
    readonly x: number;
    readonly z: number;
  }[];
  /// Heading in radians (defaults to PI).
  readonly heading?: number;
  /// Craft/objects parked at specific surface cells (e.g. leaving the Dart outside a lift pad).
  readonly parkOnSurface?: readonly {
    readonly cellX: number;
    readonly cellZ: number;
    readonly slot: number;
    readonly x?: number;
    readonly z?: number;
  }[];
  /// Where the player stands: either inside a Room or on the surface.
  readonly place:
    | {
        readonly kind: 'room';
        readonly room: number;
        readonly x?: number;
        readonly z?: number;
      }
    | {
        readonly cellX: number;
        readonly cellZ: number;
        readonly kind: 'surface';
        readonly x?: number;
        readonly z?: number;
      };
}

const RESUME_MARKER = 'playthrough-targ-start';

export const startFrom = async (
  page: Page,
  start: TargStart
): Promise<Setup> => {
  await installSimFps(page);
  await page.goto('/');
  await expect(surface(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });

  const built = await page.evaluate(
    async ({ cellSize, padOf, parkedPads, start }) => {
      const { fetchAssets, fetchReader, load } =
        await import('../../src/payload/load.ts');
      const { decodeSave, encodeSave, SAVE_SCHEMA_VERSION } =
        await import('../../src/session/save.ts');
      const { SESSION_RESUME_STORAGE_KEY } =
        await import('../../src/shell/resume.ts');
      const { createWalkabout, requiredSettings, saveEnvironment } =
        await import('../../src/shell/session.ts');
      const { room, SURFACE } = await import('../../src/world/index.ts');

      const [bundle, settingsText] = await Promise.all([
        load(
          fetchReader(new URL('/payload/', location.href).href),
          fetchAssets(new URL('/assets/targ.json', location.href).href)
        ),
        fetch('/settings.json').then(r => r.text())
      ]);
      const settings = requiredSettings(settingsText);
      const environment = saveEnvironment(bundle, settings);
      const { session } = await createWalkabout(bundle, settings);

      // Drive the opening Talk Script through buying the Dart so NorthTalk's `opening` and
      // `commerce` scripts settle cleanly without interrupting later chapters.
      if (start.buyDart !== false) {
        let bought = false;
        for (let step = 0; step < 400; step += 1) {
          session.advance(0.25);
          const text = session.snapshot.bensonMessage?.displayText ?? '';
          const completed = session.snapshot.bensonMessage?.completedText ?? '';
          if (
            text.includes('DO YOU WANT TO BUY') ||
            completed.includes('DO YOU WANT TO BUY')
          ) {
            session.input('KeyY');
            session.advance(0.5);
            if (session.snapshot.credits === 4000) {
              bought = true;
              break;
            }
          }
        }
        if (!bought) {
          throw new Error(
            `built start could not complete the opening Dart purchase (credits=${session.snapshot.credits})`
          );
        }
        // Let the post-purchase lines finish cleanly and disarm the Dart's first-boarding script
        // by boarding and stepping out once on the surface.
        session.board(1);
        session.advance(10);
        session.leaveCraft();
        session.advance(15);
      }

      if (start.destroyMechanoidSites !== undefined) {
        const rules = bundle.endgame.combat.siteDestruction;
        const excluded = new Set(
          start.destroyMechanoidSites.excludeCells ?? []
        );
        const mechanoidCells: number[] = [];
        for (let cell = 0; cell < rules.initialTable.length; cell += 1) {
          const entry = rules.initialTable[cell]!;
          if ((entry & rules.mechanoidMask) !== 0 && !excluded.has(cell)) {
            mechanoidCells.push(cell);
          }
        }
        const savedLoc = session.location;
        session.teleport(SURFACE);
        session.board(1);
        let bombed = 0;
        for (const cell of mechanoidCells) {
          if (bombed >= start.destroyMechanoidSites.count) {
            break;
          }
          const across = cell & 0x0f;
          const depth = (cell >> 4) & 0x0f;
          session.game = {
            ...session.game,
            player: {
              ...session.game.player,
              heading: 0,
              pitch: 0,
              position: {
                x: across * cellSize + 32_768,
                y: 63,
                z: depth * cellSize + 36_000
              },
              speed: 0
            }
          };
          session.fire();
          for (let t = 0; t < 20; t += 1) {
            session.advance(0.1);
            session.skipMessage();
          }
          session.adjust({ attackingShip: false });
          bombed += 1;
        }
        session.leaveCraft();
        session.teleport(savedLoc);
      }

      if (start.credits !== undefined) {
        session.adjust({ credits: start.credits });
      }

      for (const slot of start.carried ?? []) {
        session.carry(slot);
      }

      if (start.place.kind === 'room') {
        session.teleport(room(start.place.room));
        if (start.place.x !== undefined && start.place.z !== undefined) {
          session.game = {
            ...session.game,
            player: {
              ...session.game.player,
              heading: start.heading ?? Math.PI,
              position: {
                ...session.game.player.position,
                x: start.place.x,
                z: start.place.z
              }
            }
          };
        }
      } else {
        session.teleport(SURFACE);
        const pad = padOf;
        const x = start.place.x ?? pad.x;
        const z = start.place.z ?? pad.z;
        session.game = {
          ...session.game,
          player: {
            ...session.game.player,
            heading: start.heading ?? Math.PI,
            position: { ...session.game.player.position, x, z }
          }
        };
      }

      if (start.board !== undefined) {
        const pos = session.game.player.position;
        session.board(start.board);
        session.game = {
          ...session.game,
          player: {
            ...session.game.player,
            heading: start.heading ?? Math.PI,
            position: {
              ...pos,
              y: session.game.player.position.y
            }
          }
        };
      }

      // Park any auxiliary craft on the surface by temporarily moving it via board/leave if not
      // already aboard.
      for (const parked of parkedPads) {
        const savedLoc = session.location;
        const savedGame = session.game;
        const savedCraft =
          session.snapshot.occupancy.kind === 'aboard'
            ? session.snapshot.occupancy.slot
            : undefined;
        if (savedCraft === parked.slot) {
          continue;
        }
        if (savedCraft !== undefined) {
          session.leaveCraft();
        }
        session.teleport(SURFACE);
        session.board(parked.slot);
        session.game = {
          ...session.game,
          player: {
            ...session.game.player,
            position: {
              x: parked.x,
              y: 63,
              z: parked.z
            }
          }
        };
        session.leaveCraft();
        session.teleport(savedLoc);
        session.game = savedGame;
        if (savedCraft !== undefined) {
          session.board(savedCraft);
        }
      }

      for (const dropped of start.dropOnSurface ?? []) {
        const savedLoc = session.location;
        const savedGame = session.game;
        const savedCraft =
          session.snapshot.occupancy.kind === 'aboard'
            ? session.snapshot.occupancy.slot
            : undefined;
        if (savedCraft !== undefined) {
          session.leaveCraft();
        }
        session.teleport(SURFACE);
        session.game = {
          ...session.game,
          player: {
            ...session.game.player,
            position: { x: dropped.x, y: 0, z: dropped.z }
          }
        };
        session.carry(dropped.slot);
        session.drop();
        session.teleport(savedLoc);
        session.game = savedGame;
        if (savedCraft !== undefined) {
          session.board(savedCraft);
        }
      }

      // Settle any triggered room messages briefly without advancing far.
      session.advance(0.1);

      const encoded = encodeSave({
        environment,
        location: session.location,
        savedAt: new Date().toISOString(),
        schemaVersion: SAVE_SCHEMA_VERSION,
        snapshot: session.captureSaveSnapshot()
      });
      // Validate through the real Save decoder so an invalid built start fails fast here.
      const decoded = decodeSave(encoded, environment);
      return {
        carried: decoded.snapshot.carriedStack,
        craft: decoded.snapshot.game.craft,
        credits: decoded.snapshot.credits,
        encoded,
        key: SESSION_RESUME_STORAGE_KEY,
        room: decoded.snapshot.game.room
      };
    },
    {
      cellSize: CELL_SIZE,
      padOf:
        start.place.kind === 'surface'
          ? liftPadPosition(start.place.cellX, start.place.cellZ)
          : { x: 0, z: 0 },
      parkedPads: (start.parkOnSurface ?? []).map(parked => {
        const pad = liftPadPosition(parked.cellX, parked.cellZ);
        return {
          slot: parked.slot,
          x: parked.x ?? pad.x,
          z: parked.z ?? pad.z
        };
      }),
      start
    }
  );

  await page.addInitScript(
    ({ encoded, key, marker }) => {
      if (sessionStorage.getItem(marker) === null) {
        sessionStorage.setItem(marker, '1');
        localStorage.clear();
        localStorage.setItem(key, encoded);
      }
    },
    { encoded: built.encoded, key: built.key, marker: RESUME_MARKER }
  );
  await page.reload();
  await expect(surface(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await expect(surface(page)).toHaveAttribute('data-arrival', 'done', {
    timeout: 30_000
  });

  const shown = await readState(page);
  if (
    shown.room !== built.room ||
    shown.craft !== built.craft ||
    shown.credits !== built.credits
  ) {
    throw new Error(
      `the built start did not restore: room=${shown.room} (expected ${built.room}), craft=${shown.craft} (expected ${built.craft}), credits=${shown.credits} (expected ${built.credits})`
    );
  }
  return {
    assumes: start.assumes,
    how: 'a built Session Resume record: a fresh GameplaySession moved through the stated assumptions and round-tripped through the schema-24 Save codec'
  };
};
