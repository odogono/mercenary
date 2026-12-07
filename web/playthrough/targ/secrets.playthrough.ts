import { expect, test } from '@playwright/test';

import { flyToColonyCraft } from './flight.ts';
import { CELL_SIZE, liftPadPosition } from './planner.ts';
import { SECRETS_SHRINE, SECRETS_WORLD_FLIP } from './route.ts';
import { recordRun } from './run.ts';
import {
  pressUntil,
  readState,
  waitForBenson,
  waitForSimSeconds
} from './session.ts';
import { startFrom, type TargStart } from './starts.ts';
import {
  boardCraftAt,
  crossDoorway,
  leaveCraft,
  navigateRooms,
  rideLift,
  walkTo
} from './steering.ts';

/// Evidence Playthrough: the authored surface Shrine at 20-20 and Room 127 World Flip recovery
/// (#1218).

const SHRINE_X = 20 * CELL_SIZE + CELL_SIZE / 2; // 1_343_488
const SHRINE_Z = 20 * CELL_SIZE + CELL_SIZE / 2; // 1_343_488
const SHRINE_OUTSIDE_Z = SHRINE_Z + 32_000;
const SHRINE_INSIDE_Z = SHRINE_Z;
const KEY_18_SLOT = 18;
const CRYSTAL_SLOT = 31;

const SHRINE_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and player standing on foot just outside the Shrine region at 20-20',
    'carrying Energy Crystal (31) below Key 18 (18) in the LIFO Carried Stack'
  ],
  carried: [CRYSTAL_SLOT, KEY_18_SLOT],
  place: {
    cellX: 20,
    cellZ: 20,
    kind: 'surface',
    x: SHRINE_X,
    z: SHRINE_OUTSIDE_Z
  }
};

const WORLD_FLIP_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and player standing in Colony Craft Room 144',
    'carrying Skeleton Key (48) so every doorway on the recovery path opens cleanly',
    'high-altitude craft slot 3 parked on the 09-06 surface lift pad for the return climb'
  ],
  carried: [48],
  parkOnSurface: [{ cellX: 9, cellZ: 6, slot: 3 }],
  place: { kind: 'room', room: 144 }
};

test('Evidence Playthrough: surface Shrine at 20-20', async ({
  page
}, testInfo) => {
  test.setTimeout(10 * 60_000);
  const setup = await startFrom(page, SHRINE_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'secrets-shrine',
      setup,
      title: 'Evidence: authored surface Shrine at 20-20'
    },
    async ({ chapter }) => {
      await chapter.step(SECRETS_SHRINE.approachShrine, async () => {
        await walkTo(page, SHRINE_X, SHRINE_INSIDE_Z, {
          onSurface: true,
          run: true,
          tolerance: 400
        });
        await waitForBenson(page, 'A SHRINE STANDS HERE', 30);
      });

      await chapter.step(SECRETS_SHRINE.indifferentDrop, async () => {
        await pressUntil(
          page,
          'KeyD',
          async () => !(await readState(page)).carried.includes(KEY_18_SLOT),
          'drop Key 18 at Shrine'
        );
        await waitForBenson(page, 'THE SHRINE IS INDIFFERENT', 30);
        // Non-crystal item is not fixed: pick it back up and leave it outside the Shrine region.
        await pressUntil(
          page,
          'KeyT',
          async () => (await readState(page)).carried.includes(KEY_18_SLOT),
          're-take Key 18 at Shrine'
        );
        await walkTo(page, SHRINE_X, SHRINE_OUTSIDE_Z, {
          onSurface: true,
          run: true,
          tolerance: 400
        });
        await pressUntil(
          page,
          'KeyD',
          async () => !(await readState(page)).carried.includes(KEY_18_SLOT),
          'drop Key 18 outside Shrine'
        );
      });

      await chapter.step(SECRETS_SHRINE.offerCrystal, async () => {
        await walkTo(page, SHRINE_X, SHRINE_INSIDE_Z, {
          onSurface: true,
          run: true,
          tolerance: 400
        });
        await pressUntil(
          page,
          'KeyD',
          async () => !(await readState(page)).carried.includes(CRYSTAL_SLOT),
          'drop Energy Crystal at Shrine'
        );
        await waitForBenson(page, 'ACCEPTS THE CRYSTAL', 30);
        await waitForBenson(page, 'IT WILL NOT BE MOVED', 30);
        // Crystal is now FIXED (`fixedInPlace` is silent): press KeyT repeatedly across 1.5 s of
        // simulation time so the key is guaranteed to register even at low FPS, and verify the
        // crystal remains un-carried.
        for (let attempt = 0; attempt < 3; attempt += 1) {
          await page.keyboard.press('KeyT');
          await waitForSimSeconds(page, 0.5);
        }
        expect((await readState(page)).carried).not.toContain(CRYSTAL_SLOT);
        // Re-approaching the Shrine now announces peace.
        await walkTo(page, SHRINE_X, SHRINE_OUTSIDE_Z, {
          onSurface: true,
          run: true,
          tolerance: 400
        });
        await walkTo(page, SHRINE_X, SHRINE_INSIDE_Z, {
          onSurface: true,
          run: true,
          tolerance: 400
        });
        await waitForBenson(page, 'THE SHRINE IS AT PEACE', 30);
      });
    }
  );
});

test('Evidence Playthrough: Room 127 World Flip and recovery', async ({
  page
}, testInfo) => {
  test.setTimeout(20 * 60_000);
  const setup = await startFrom(page, WORLD_FLIP_START);
  await recordRun(
    page,
    testInfo,
    {
      id: 'secrets-world-flip',
      setup,
      title: 'Evidence: Room 127 World Flip and recovery'
    },
    async ({ chapter, world }) => {
      await chapter.step(SECRETS_WORLD_FLIP.enterRoom127, async () => {
        expect((await readState(page)).worldFlipped).toBe(false);
        const landed = await crossDoorway(page, world, 0, 127);
        expect(landed).toBe(127);
        expect((await readState(page)).worldFlipped).toBe(true);
      });

      await chapter.step(SECRETS_WORLD_FLIP.navigateFlipped, async () => {
        // Exit Room 127 into Room 86 and walk back to Lift 1 (Room 1) under flipped controls.
        const exited = await crossDoorway(page, world, 0, 86);
        expect(exited).toBe(86);
        await navigateRooms(page, world, 1, 127, { allowWorldFlip: true });
        await rideLift(page, { kind: 'surface' });
        const pad = liftPadPosition(9, 6);
        await boardCraftAt(page, 3, pad.x, pad.z, true);
        await flyToColonyCraft(page, 360_000, { allowWorldFlip: true });
        await leaveCraft(page);
        await rideLift(page, { kind: 'room', room: 8 });
        const here = await readState(page);
        expect(here.room).toBe(8);
        expect(here.worldFlipped).toBe(true);
      });

      await chapter.step(SECRETS_WORLD_FLIP.recoverWorldFlip, async () => {
        await navigateRooms(page, world, 144, undefined, {
          allowWorldFlip: true
        });
        const landed = await crossDoorway(page, world, 0, 127);
        expect(landed).toBe(127);
        expect((await readState(page)).worldFlipped).toBe(false);
      });
    }
  );
});
