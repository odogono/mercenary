import { expect } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  flyToColonyCraft,
  flyToLiftPad,
  leaveColonyCraftToSurface
} from './flight.ts';
import { liftPadPosition } from './planner.ts';
import { THEFT_1, THEFT_2, THEFT_3, THEFT_4 } from './route.ts';
import type { TargPlaying } from './run.ts';
import {
  pressUntil,
  readState,
  skipMessages,
  waitForBenson,
  waitForSettled
} from './session.ts';
import type { TargStart } from './starts.ts';
import {
  boardCraftAt,
  dropSlot,
  leaveCraft,
  navigateRooms,
  rideLift,
  takeObject,
  tryRideLift,
  useRandomRewiredRoomTo,
  walkTo
} from './steering.ts';

/// Szymon Ender's Theft solution played in four chapters, plus the shared helpers they reuse in
/// the Unbroken Run (`unbroken-theft.playthrough.ts`).

export const NEW_GAME: Setup = {
  assumes: [],
  how: 'a New Game: / with no Session Resume record, Departure and Arrival skipped via #departure-skip'
};

/// Shared opening: wait for Benson's Dart sales pitch, buy the Dart for 5,000 CR, and board it.
export const buyAndBoardDart = async ({
  page,
  world
}: TargPlaying): Promise<void> => {
  await waitForBenson(page, 'DO YOU WANT TO BUY?', 90);
  await pressUntil(
    page,
    'KeyY',
    async () => (await readState(page)).credits === 4000,
    'buy the Dominion Dart'
  );
  await skipMessages(page, 4);
  const dart = world.objects.get(1)!;
  await boardCraftAt(page, 1, dart.position[0]!, dart.position[2]!, true);
  expect((await readState(page)).craft).toBe(1);
};

/// Wait for the Escape launch prompt, press Y, and verify the 21-point starfield matures.
export const launchAndVerifyEscape = async (
  page: TargPlaying['page']
): Promise<void> => {
  await waitForBenson(page, 'PRESS Y TO LAUNCH', 45);
  await pressUntil(
    page,
    'KeyY',
    async () => (await readState(page)).ending !== 'activePlay',
    'confirm Escape launch with Y',
    25_000
  );
  await expect
    .poll(async () => (await readState(page)).ending, {
      intervals: [100],
      timeout: 20_000
    })
    .toBe('escape 255');
};

/// Chapter T1: New Game → buy & board Dart → 09-06 → Key 18, Photon Emitter, Poweramp → drop Key 18.
export const playTheft1 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(THEFT_1.boardDart, async () => {
    await buyAndBoardDart(playing);
  });

  await chapter.step(THEFT_1.enter0906, async () => {
    await flyToLiftPad(page, 9, 6, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 1 });
  });

  await chapter.step(THEFT_1.photonEmitter, async () => {
    await takeObject(page, world, 18); // Key 18 in Room 58
    await takeObject(page, world, 16); // Photon Emitter in Room 74 (via R126 Rewired Room)
    const carried = (await readState(page)).carried;
    expect(carried).toContain(18);
    expect(carried).toContain(16);
  });

  await chapter.step(THEFT_1.poweramp, async () => {
    await takeObject(page, world, 28); // Poweramp in Room 67
    expect((await readState(page)).carried).toContain(28);
  });

  await chapter.step(THEFT_1.dropKey18, async () => {
    await navigateRooms(page, world, 1);
    await rideLift(page, { kind: 'surface' });
    await dropSlot(page, world, 18);
    const pad = liftPadPosition(9, 6);
    await boardCraftAt(page, 1, pad.x, pad.z, true);
    const state = await readState(page);
    expect(state.room).toBeNull();
    expect(state.carried).not.toContain(18);
    expect(state.craft).toBe(1);
  });
};

export const THEFT_2_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and boarded on surface cell 09-06 after Theft Chapter 1',
    'Photon Emitter (slot 16) and Poweramp (slot 28) carried; Key 18 dropped'
  ],
  board: 1,
  carried: [16, 28],
  place: { cellX: 9, cellZ: 6, kind: 'surface' }
};

/// Chapter T2: fly to remote lift 81-35 and take the Colony Craft key (Key 23).
export const playTheft2 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(THEFT_2.fly8135, async () => {
    await flyToLiftPad(page, 81, 35, { airborneHop: true, timeoutMs: 180_000 });
    const state = await readState(page);
    expect(state.cell).toBe('81-35');
    expect(state.mode).toBe('grounded');
  });

  await chapter.step(THEFT_2.colonyKey, async () => {
    await leaveCraft(page);
    const descended8135 = await tryRideLift(page, { kind: 'room', room: 6 });
    if (descended8135) {
      await takeObject(page, world, 23); // Key 23 in Room 57
      await navigateRooms(page, world, 6);
      await rideLift(page, { kind: 'surface' });
      const pad = liftPadPosition(81, 35);
      await boardCraftAt(page, 1, pad.x, pad.z, true);
    } else {
      const pad8135 = liftPadPosition(81, 35);
      await boardCraftAt(page, 1, pad8135.x, pad8135.z, true);
      await flyToLiftPad(page, 9, 5, { airborneHop: true, timeoutMs: 240_000 });
      await leaveCraft(page);
      await rideLift(page, { kind: 'room', room: 2 });
      await takeObject(page, world, 23); // Key 23 in Room 57 via Room 2 -> 117 -> 33 -> 119 -> 6
      await navigateRooms(page, world, 2);
      await rideLift(page, { kind: 'surface' });
      const pad0905 = liftPadPosition(9, 5);
      await boardCraftAt(page, 1, pad0905.x, pad0905.z, true);
      chapter.note(
        'Pressing E on the remote lift pad at 81-35 (Room 6) did not start a lift journey (#1100); worked around via 09-05 (Room 2 -> 117 -> 33 -> 119 -> 6 -> 57).'
      );
    }
    expect((await readState(page)).carried).toContain(23);
  });
};

export const THEFT_3_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and boarded at surface cell 08-08 ready to climb to the Colony Craft',
    'Photon Emitter (slot 16), Poweramp (slot 28) and Colony Craft key (Key 23, slot 23) carried'
  ],
  board: 1,
  carried: [16, 28, 23],
  place: { cellX: 8, cellZ: 8, kind: 'surface' }
};

/// Chapter T3: Colony Craft (Key 19) → 03-00 (drop Poweramp, Key 20) → 09-05 (Keys 17 & 22,
/// Room 114 random Rewired Room → Room 104).
export const playTheft3 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(THEFT_3.climbColony, async () => {
    await flyToColonyCraft(page);
    const state = await readState(page);
    expect(state.colonyCraft).toBe(true);
    expect(state.mode).toBe('grounded');
  });

  await chapter.step(THEFT_3.colonyKey19, async () => {
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 8 });
    await takeObject(page, world, 19); // Key 19 in Room 164
    await navigateRooms(page, world, 8);
    await rideLift(page, { kind: 'surface' });
    const state = await readState(page);
    expect(state.colonyCraft).toBe(true);
    await boardCraftAt(page, 1, state.x, state.z, true);
    await leaveColonyCraftToSurface(page);
    const landed = await readState(page);
    expect(landed.colonyCraft).toBe(false);
    expect(landed.carried).toContain(19);
  });

  await chapter.step(THEFT_3.mechanoidKey20, async () => {
    await flyToLiftPad(page, 3, 0, { airborneHop: true });
    await leaveCraft(page);
    await dropSlot(page, world, 28); // Leave Poweramp outside 03-00
    const pad = liftPadPosition(3, 0);
    await walkTo(page, pad.x, pad.z, {
      onSurface: true,
      run: true,
      tolerance: 180
    });
    await rideLift(page, { kind: 'room', room: 3 });
    await takeObject(page, world, 20); // Key 20 in Room 66
    await navigateRooms(page, world, 3);
    await rideLift(page, { kind: 'surface' });
    await boardCraftAt(page, 1, pad.x, pad.z, true);
    const state = await readState(page);
    expect(state.carried).not.toContain(28);
    expect(state.carried).toContain(20);
  });

  await chapter.step(THEFT_3.twoKeys0905, async () => {
    await flyToLiftPad(page, 9, 5, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 2 });
    await takeObject(page, world, 17); // Key 17 in Room 62
    await takeObject(page, world, 22); // Key 22 in Room 82
    const carried = (await readState(page)).carried;
    expect(carried).toContain(17);
    expect(carried).toContain(22);
  });

  await chapter.step(THEFT_3.randomRewiredRoom, async () => {
    await useRandomRewiredRoomTo(page, world, 104, 48);
    expect((await readState(page)).room).toBe(104);
  });
};

export const THEFT_4_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and parked on surface at 09-05',
    'standing on foot in Room 104 (restricted 03-15 complex) after crossing Room 114 random Rewired Room',
    'carrying Photon Emitter (16), Keys 23, 19, 20, 17 and 22'
  ],
  carried: [16, 23, 19, 20, 17, 22],
  parkOnSurface: [{ cellX: 9, cellZ: 5, slot: 1 }],
  place: { kind: 'room', room: 104 }
};

/// Chapter T4: Room 104 → Key 21 (R109) → Ti Rewired Room (R130) → Novadrive (R137) → Room 5 →
/// board Interstellar Ship (slot 7) → ride Lift 5 up → launch Escape.
export const playTheft4 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(THEFT_4.key21, async () => {
    await takeObject(page, world, 21); // Key 21 in Room 109
    expect((await readState(page)).carried).toContain(21);
  });

  await chapter.step(THEFT_4.novadrive, async () => {
    await takeObject(page, world, 25); // Novadrive in Room 137 via R130 two-way Rewired Room
    expect((await readState(page)).carried).toContain(25);
  });

  await chapter.step(THEFT_4.boardShip, async () => {
    await navigateRooms(page, world, 5);
    const ship = world.objects.get(7)!;
    await boardCraftAt(page, 7, ship.position[0]!, ship.position[2]!, false);
    const state = await waitForSettled(page);
    expect(state.room).toBe(5);
    expect(state.craft).toBe(7);
  });

  await chapter.step(THEFT_4.launchEscape, async () => {
    await rideLift(page, { kind: 'surface' });
    const state = await readState(page);
    expect(state.room).toBeNull();
    expect(state.craft).toBe(7);
    await launchAndVerifyEscape(page);
  });
};
