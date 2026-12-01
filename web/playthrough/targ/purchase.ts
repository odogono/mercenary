import { expect } from '@playwright/test';

import {
  flyToColonyCraft,
  flyToLiftPad,
  flyToSurfacePoint,
  leaveColonyCraftToSurface
} from './flight.ts';
import { liftPadPosition } from './planner.ts';
import {
  PURCHASE_1,
  PURCHASE_2,
  PURCHASE_3,
  PURCHASE_4,
  PURCHASE_5
} from './route.ts';
import type { TargPlaying } from './run.ts';
import {
  pressUntil,
  readState,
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
  walkTo
} from './steering.ts';
import { buyAndBoardDart, launchAndVerifyEscape } from './theft.ts';

/// Roy Griffiths's Purchase solution played in five chapters, plus the shared helpers reused in
/// the Unbroken Run (`unbroken-purchase.playthrough.ts`).

/// Navigate to a Palyar delivery room, drop `slot` using authentic LIFO juggling, and wait for
/// `deliveries.talk` to pay the reward.
const deliverItem = async (
  playing: TargPlaying,
  room: number,
  slot: number,
  expectedReward: number
): Promise<void> => {
  const { page, world } = playing;
  const beforeCredits = (await readState(page)).credits;
  await navigateRooms(page, world, room);
  await dropSlot(page, world, slot, async () => {
    await expect
      .poll(async () => (await readState(page)).credits, {
        intervals: [100],
        timeout: 45_000
      })
      .toBe(beforeCredits + expectedReward);
  });
};

/// Chapter P1: New Game → buy & board Dart → 09-06 → collect Sights (40), Energy Crystal (31),
/// Medical Supplies (41), Photon Emitter (16), Catering Provisions (44), Large Box (34).
export const playPurchase1 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(PURCHASE_1.boardDart, async () => {
    await buyAndBoardDart(playing);
  });

  await chapter.step(PURCHASE_1.enter0906, async () => {
    await flyToLiftPad(page, 9, 6, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 1 });
  });

  await chapter.step(PURCHASE_1.gather0906, async () => {
    // Take Key 18 temporarily to open Room 68 (Large Box), then drop Key 18 on the surface.
    await takeObject(page, world, 40); // Sights (Room 9)
    await takeObject(page, world, 31); // Energy Crystal (Room 72)
    await takeObject(page, world, 41); // Medical Supplies (Room 12)
    await takeObject(page, world, 16); // Photon Emitter (Room 74 via R126)
    await takeObject(page, world, 44); // Catering Provisions (Room 15)
    await takeObject(page, world, 18); // Key 18 (Room 58) — needed for Room 68
    await takeObject(page, world, 34); // Large Box (Room 68)
    await navigateRooms(page, world, 1);
    await rideLift(page, { kind: 'surface' });
    await dropSlot(page, world, 18);
    const pad = liftPadPosition(9, 6);
    await boardCraftAt(page, 1, pad.x, pad.z, true);
    const state = await readState(page);
    for (const slot of [40, 31, 41, 16, 44, 34]) {
      expect(state.carried).toContain(slot);
    }
    expect(state.carried).not.toContain(18);
  });
};

export const PURCHASE_2_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and boarded at surface cell 09-06 after Purchase Chapter 1',
    'carrying Sights (40), Energy Crystal (31), Medical Supplies (41), Photon Emitter (16), Catering Provisions (44) and Large Box (34)'
  ],
  board: 1,
  carried: [40, 31, 41, 16, 44, 34],
  place: { cellX: 9, cellZ: 6, kind: 'surface' }
};

/// Chapter P2: fly to 81-35 for Gold & Key 23, then fly to **-** (136-136) for Winchester &
/// high-altitude craft slot 3.
export const playPurchase2 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(PURCHASE_2.fly8135, async () => {
    await flyToLiftPad(page, 81, 35, { airborneHop: true, timeoutMs: 240_000 });
    const state = await readState(page);
    expect(state.cell).toBe('81-35');
    expect(state.mode).toBe('grounded');
  });

  await chapter.step(PURCHASE_2.goldAndKey, async () => {
    await leaveCraft(page);
    const descended8135 = await tryRideLift(page, { kind: 'room', room: 6 });
    if (descended8135) {
      await takeObject(page, world, 38); // Gold (Room 51)
      await takeObject(page, world, 23); // Key 23 (Room 57)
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
      await takeObject(page, world, 38); // Gold (Room 51 via Room 6)
      await takeObject(page, world, 23); // Key 23 (Room 57 via Room 6)
      await navigateRooms(page, world, 2);
      await rideLift(page, { kind: 'surface' });
      const pad0905 = liftPadPosition(9, 5);
      await boardCraftAt(page, 1, pad0905.x, pad0905.z, true);
      chapter.note(
        'Pressing E on the remote lift pad at 81-35 (Room 6) did not start a lift journey (#1100); worked around via 09-05 (Room 2 -> 117 -> 33 -> 119 -> 6 -> 51/57).'
      );
    }
    const carried = (await readState(page)).carried;
    expect(carried).toContain(38);
    expect(carried).toContain(23);
  });

  await chapter.step(PURCHASE_2.winchesterAndConcord, async () => {
    await flyToLiftPad(page, 136, 136, {
      airborneHop: true,
      timeoutMs: 420_000
    });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 7 });
    await takeObject(page, world, 43); // Winchester (Room 142)
    await navigateRooms(page, world, 7);
    const craft = world.objects.get(3)!;
    await boardCraftAt(page, 3, craft.position[0]!, craft.position[2]!, false);
    await rideLift(page, { kind: 'surface' });
    const state = await readState(page);
    expect(state.craft).toBe(3);
    expect(state.carried).toContain(43);
  });
};

export const PURCHASE_3_START: TargStart = {
  assumes: [
    'Dominion Dart bought (4,000 CR) and high-altitude craft slot 3 boarded at surface cell 08-08 after Purchase Chapter 2',
    'carrying Sights (40), Photon Emitter (16), Large Box (34), Key 23 (23), Energy Crystal (31), Gold (38), Medical Supplies (41), Catering Provisions (44) and Winchester (43)'
  ],
  board: 3,
  carried: [40, 16, 34, 23, 31, 38, 41, 44, 43],
  place: { cellX: 8, cellZ: 8, kind: 'surface' }
};

/// Chapter P3: climb to Colony Craft aboard slot 3 → deliver Batch 1 (400,000 CR) → take Kitchen
/// Sink (47) → return to 09-06 → take Skeleton Key (48) and drop Key 23.
export const playPurchase3 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(PURCHASE_3.climbColony, async () => {
    await flyToColonyCraft(page);
    const state = await readState(page);
    expect(state.colonyCraft).toBe(true);
    expect(state.mode).toBe('grounded');
  });

  await chapter.step(PURCHASE_3.deliverBatch1, async () => {
    const startCredits = (await readState(page)).credits;
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 8 });
    // Deliver in reverse LIFO stack order to minimize juggling while still exercising LIFO drops.
    await deliverItem(playing, 144, 43, 100_000); // Winchester -> Laboratory
    await deliverItem(playing, 163, 44, 60_000); // Catering Provisions -> Kitchen
    await deliverItem(playing, 165, 41, 40_000); // Medical Supplies -> Infirmary
    await deliverItem(playing, 162, 38, 100_000); // Gold -> Exchequer
    await deliverItem(playing, 173, 31, 100_000); // Energy Crystal -> Power Room
    expect((await readState(page)).credits).toBe(startCredits + 400_000);
  });

  await chapter.step(PURCHASE_3.kitchenSink, async () => {
    await takeObject(page, world, 47); // Kitchen Sink (Room 163)
    await navigateRooms(page, world, 8);
    await rideLift(page, { kind: 'surface' });
    const state = await readState(page);
    expect(state.colonyCraft).toBe(true);
    await boardCraftAt(page, 3, state.x, state.z, true);
    await leaveColonyCraftToSurface(page);
    const landed = await readState(page);
    expect(landed.colonyCraft).toBe(false);
    expect(landed.carried).toContain(47);
  });

  await chapter.step(PURCHASE_3.skeletonKey, async () => {
    await flyToLiftPad(page, 9, 6, { airborneHop: true });
    await leaveCraft(page);
    await dropSlot(page, world, 23); // Key 23 no longer needed once Skeleton Key is taken
    const pad = liftPadPosition(9, 6);
    await walkTo(page, pad.x, pad.z, {
      onSurface: true,
      run: true,
      tolerance: 180
    });
    await rideLift(page, { kind: 'room', room: 1 });
    await takeObject(page, world, 48); // Skeleton Key / Web (Room 88, fixed -> needs Kitchen Sink)
    await navigateRooms(page, world, 1);
    await rideLift(page, { kind: 'surface' });
    await boardCraftAt(page, 3, pad.x, pad.z, true);
    const state = await readState(page);
    expect(state.carried).toContain(48);
    expect(state.craft).toBe(3);
  });
};

export const PURCHASE_4_START: TargStart = {
  assumes: [
    'high-altitude craft slot 3 boarded at surface cell 09-06 after Purchase Chapter 3',
    'credits set to 404,000 CR (4,000 CR after buying Dart + 400,000 CR from Batch 1 deliveries)',
    'carrying Sights (40), Photon Emitter (16), Large Box (34), Kitchen Sink (47) and Skeleton Key (48)'
  ],
  board: 3,
  carried: [40, 16, 34, 47, 48],
  credits: 404_000,
  place: { cellX: 9, cellZ: 6, kind: 'surface' }
};

/// Chapter P4: gather Antenna & Neutron Fuel (09-05), Essential Supply & Captured Mechanoid
/// (03-00), Useful Armament (11-13), then climb to Colony Craft and deliver Batch 2 (≥1,000,000 CR).
export const playPurchase4 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(PURCHASE_4.gather0905, async () => {
    await flyToLiftPad(page, 9, 5, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 2 });
    await takeObject(page, world, 30); // Antenna (Room 98)
    await takeObject(page, world, 29); // Neutron Fuel (Room 69, heavy -> Kitchen Sink lifts it)
    await navigateRooms(page, world, 2);
    await rideLift(page, { kind: 'surface' });
    const pad = liftPadPosition(9, 5);
    await boardCraftAt(page, 3, pad.x, pad.z, true);
    const carried = (await readState(page)).carried;
    expect(carried).toContain(30);
    expect(carried).toContain(29);
  });

  await chapter.step(PURCHASE_4.gather0300, async () => {
    await flyToLiftPad(page, 3, 0, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 3 });
    await takeObject(page, world, 42); // Essential 12939 Supply (Room 50)
    await takeObject(page, world, 12); // Captured Mechanoid (Room 102)
    await navigateRooms(page, world, 3);
    await rideLift(page, { kind: 'surface' });
    const pad = liftPadPosition(3, 0);
    await boardCraftAt(page, 3, pad.x, pad.z, true);
    const carried = (await readState(page)).carried;
    expect(carried).toContain(42);
    expect(carried).toContain(12);
  });

  await chapter.step(PURCHASE_4.gather1113, async () => {
    await flyToLiftPad(page, 11, 13, { airborneHop: true });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 4 });
    await takeObject(page, world, 35); // Useful Armament (Room 71)
    await navigateRooms(page, world, 4);
    await rideLift(page, { kind: 'surface' });
    const pad = liftPadPosition(11, 13);
    await boardCraftAt(page, 3, pad.x, pad.z, true);
    expect((await readState(page)).carried).toContain(35);
  });

  await chapter.step(PURCHASE_4.deliverBatch2, async () => {
    await flyToColonyCraft(page);
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 8 });
    await deliverItem(playing, 146, 35, 65_000); // Useful Armament -> Armoury
    await deliverItem(playing, 154, 12, 250_000); // Captured Mechanoid -> Interview Room
    await deliverItem(playing, 155, 42, 50_000); // Essential Supply -> Conference Room
    await deliverItem(playing, 136, 29, 200_000); // Neutron Fuel -> Engine Room
    await deliverItem(playing, 147, 34, 35_000); // Large Box -> Stores
    await navigateRooms(page, world, 8);
    await rideLift(page, { kind: 'surface' });
    const deck = await readState(page);
    expect(deck.colonyCraft).toBe(true);
    await boardCraftAt(page, 3, deck.x, deck.z, true);
    await leaveColonyCraftToSurface(page);
    const landed = await readState(page);
    expect(landed.colonyCraft).toBe(false);
    expect(landed.credits).toBeGreaterThanOrEqual(1_000_000);
  });
};

export const PURCHASE_5_START: TargStart = {
  assumes: [
    'high-altitude craft slot 3 boarded at surface cell 09-06 after Purchase Chapter 4',
    'credits set to 1,004,000 CR (after both Colony Craft delivery batches)',
    'carrying Sights (40), Photon Emitter (16), Kitchen Sink (47), Skeleton Key (48) and Antenna (30)'
  ],
  board: 3,
  carried: [40, 16, 47, 48, 30],
  credits: 1_004_000,
  place: { cellX: 9, cellZ: 6, kind: 'surface' }
};

/// Chapter P5: enter Room 16 with Antenna → hire Interstellar Ship for 999,999 CR → fly to 08-08
/// → wait for Ship Delivery landing → board slot 7 → launch Escape without Novadrive.
export const playPurchase5 = async (playing: TargPlaying): Promise<void> => {
  const { chapter, page, world } = playing;

  await chapter.step(PURCHASE_5.hireShip, async () => {
    await flyToLiftPad(page, 9, 6, { airborneHop: false });
    await leaveCraft(page);
    await rideLift(page, { kind: 'room', room: 1 });
    const creditsBefore = (await readState(page)).credits;
    await navigateRooms(page, world, 16); // Ship Rental Communication Room
    // `commerce.talk` waits only 833 ms after `DO YOU WANT TO HIRE?`, so watch tightly and press Y.
    await waitForBenson(page, 'DO YOU WANT TO HIRE?', 45);
    await pressUntil(
      page,
      'KeyY',
      async () => (await readState(page)).credits === creditsBefore - 999_999,
      'confirm ship hire with Y',
      10_000
    );
    await waitForBenson(page, 'SHIP DESPATCHED', 20);
  });

  await chapter.step(PURCHASE_5.waitDelivery, async () => {
    await navigateRooms(page, world, 1);
    await rideLift(page, { kind: 'surface' });
    const pad = liftPadPosition(9, 6);
    await boardCraftAt(page, 3, pad.x, pad.z, true);
    // Fly near the Ship Delivery landing spot on 08-08 (563456, 559872) and wait for y === 0.
    await flyToSurfacePoint(page, 563_456, 559_872, {
      airborneHop: true,
      tolerance: 1200
    });
    await expect
      .poll(
        async () => {
          const ship = (await readState(page)).ship;
          const parts = ship.split(' ');
          return parts[0] === 'surface' && Number(parts[2]) === 0;
        },
        { intervals: [200], timeout: 45_000 }
      )
      .toBe(true);
  });

  await chapter.step(PURCHASE_5.boardAndLaunch, async () => {
    await leaveCraft(page);
    const shipText = (await readState(page)).ship;
    const [, sx, , sz] = shipText.split(' ');
    await boardCraftAt(page, 7, Number(sx), Number(sz), true);
    const aboard = await waitForSettled(page);
    expect(aboard.craft).toBe(7);
    expect(aboard.room).toBeNull();
    await launchAndVerifyEscape(page);
  });
};
