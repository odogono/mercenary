import type { Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import {
  CELL_SIZE,
  COLONY_CRAFT_BOX_CENTRE,
  COLONY_CRAFT_PAD,
  COLONY_CRAFT_Y_TARGET,
  liftPadPosition
} from './planner.ts';
import { assertNoHostile, readState, waitForSettled } from './session.ts';
import { headingTo, releaseArrows, surfaceDelta, wrapPi } from './steering.ts';

/// Surface flight, landing on lift pads, and Colony Craft climb/landing/descent for Targ,
/// driven purely by player keyboard inputs (`Arrow*`, `Digit0`–`Digit9`, `Space`).
///
/// Key rules from `web/src/shell/input.ts` and `web/src/gameCore/index.ts`:
/// - `Digit1`..`Digit9` set throttle notches 1..9; `Digit0` sets notch 10; `Space` shuts throttle.
/// - `ArrowLeft` increases heading; `ArrowRight` decreases heading.
/// - `ArrowDown` pitches nose UP (positive pitch → climbs); `ArrowUp` pitches nose DOWN (dives).
/// - Safe landing requires `|descentRate| < 256` and `pitch > -PI/4`.

const THROTTLE_KEYS: readonly string[] = [
  'Space',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'Digit5',
  'Digit6',
  'Digit7',
  'Digit8',
  'Digit9',
  'Digit0'
];

export const setThrottle = async (page: Page, notch: number): Promise<void> => {
  const clamped = Math.max(0, Math.min(10, Math.round(notch)));
  const key = THROTTLE_KEYS[clamped]!;
  const state = await readState(page);
  if (state.throttle !== clamped) {
    await page.keyboard.press(key);
  }
};

/// Adjust pitch toward `targetPitch` (radians: positive = nose up / climb, negative = nose down).
const nudgePitch = async (
  page: Page,
  currentPitch: number,
  targetPitch: number,
  heldPitch: 'ArrowDown' | 'ArrowUp' | null
): Promise<'ArrowDown' | 'ArrowUp' | null> => {
  const diff = targetPitch - currentPitch;
  const deadband = 0.04;
  const want: 'ArrowDown' | 'ArrowUp' | null =
    diff > deadband ? 'ArrowDown' : diff < -deadband ? 'ArrowUp' : null;
  if (heldPitch !== want) {
    if (heldPitch !== null) {
      await page.keyboard.up(heldPitch);
    }
    if (want !== null) {
      await page.keyboard.down(want);
    }
  }
  return want;
};

const nudgeTurn = async (
  page: Page,
  currentHeading: number,
  targetHeading: number,
  heldTurn: 'ArrowLeft' | 'ArrowRight' | null,
  deadband = 0.06
): Promise<'ArrowLeft' | 'ArrowRight' | null> => {
  const diff = wrapPi(targetHeading - currentHeading);
  const want: 'ArrowLeft' | 'ArrowRight' | null =
    diff > deadband ? 'ArrowLeft' : diff < -deadband ? 'ArrowRight' : null;
  if (heldTurn !== want) {
    if (heldTurn !== null) {
      await page.keyboard.up(heldTurn);
    }
    if (want !== null) {
      await page.keyboard.down(want);
    }
  }
  return want;
};

/// Assert we are still aboard the expected craft (fail immediately on crash ejection or attacker).
const assertAboard = async (page: Page, craftSlot: number): Promise<void> => {
  await assertNoHostile(page);
  const state = await readState(page);
  if (state.craft !== craftSlot) {
    throw new Error(
      `craft ejection during flight: expected craft ${craftSlot}, now craft=${state.craft}, mode=${state.mode}, benson="${state.benson}"`
    );
  }
};

/// Stop the craft completely (`Space`) and wait for speed to reach near zero.
export const stopCraft = async (
  page: Page,
  timeoutMs = 8000
): Promise<void> => {
  await releaseArrows(page);
  await setThrottle(page, 0);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await readState(page);
    if (Math.abs(state.speed) < 2) {
      return;
    }
    if (state.throttle !== 0) {
      await page.keyboard.press('Space');
    }
    await page.waitForTimeout(50);
  }
};

/// Gently land a flying craft onto Targ's surface without exceeding the crash descent threshold.
export const landOnSurface = async (
  page: Page,
  craftSlot: number,
  timeoutMs = 240_000
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  let heldPitch: 'ArrowDown' | 'ArrowUp' | null = null;
  try {
    while (Date.now() < deadline) {
      await assertAboard(page, craftSlot);
      const state = await readState(page);
      if (state.mode === 'grounded' && !state.colonyCraft) {
        await setThrottle(page, 0);
        return;
      }
      // Pick throttle and pitch based on altitude so descent stays fast high up and very gentle
      // near the ground (crashDescentRate = 256/frame). Minimum airborne throttle is notch 4
      // (speed ~200 > takeoffSpeed 128; notch 3 drops below 128 and freezes altitude!).
      let desiredThrottle: number;
      let desiredPitch: number;
      if (state.y > 180_000) {
        desiredThrottle = 10;
        desiredPitch = -1.42;
      } else if (state.y > 30_000) {
        desiredThrottle = 8;
        desiredPitch = -0.75;
      } else if (state.y > 8000) {
        desiredThrottle = 5;
        desiredPitch = -0.32;
      } else if (Math.abs(state.speed) > 400) {
        desiredThrottle = 4;
        desiredPitch = 0;
      } else {
        desiredThrottle = 4;
        desiredPitch = -0.2;
      }
      await setThrottle(page, desiredThrottle);
      heldPitch = await nudgePitch(page, state.pitch, desiredPitch, heldPitch);
      await page.waitForTimeout(50);
    }
    const end = await readState(page);
    throw new SteeringError(
      `landOnSurface timed out at y=${Math.round(end.y)}, mode=${end.mode}`
    );
  } finally {
    await releaseArrows(page);
  }
};

/// Fly to surface coordinates `(targetX, targetZ)` (cruising airborne for longer hops, then landing
/// cleanly and taxiing onto the exact target point such as a lift pad).
export const flyToSurfacePoint = async (
  page: Page,
  targetX: number,
  targetZ: number,
  options?: {
    readonly airborneHop?: boolean;
    readonly timeoutMs?: number;
    readonly tolerance?: number;
  }
): Promise<void> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.craft === null) {
    throw new SteeringError('flyToSurfacePoint called while on foot');
  }
  const craftSlot = start.craft;
  const tolerance = options?.tolerance ?? 220;
  const timeoutMs = options?.timeoutMs ?? 90_000;
  const initialDist = Math.hypot(
    surfaceDelta(start.x, targetX),
    surfaceDelta(start.z, targetZ)
  );
  const wantAirborne = options?.airborneHop ?? initialDist > 20_000;

  let heldTurn: 'ArrowLeft' | 'ArrowRight' | null = null;
  let heldPitch: 'ArrowDown' | 'ArrowUp' | null = null;
  let phase: 'cruise' | 'land' | 'taxi' = wantAirborne ? 'cruise' : 'taxi';
  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      await assertAboard(page, craftSlot);
      const state = await readState(page);
      const dx = surfaceDelta(state.x, targetX);
      const dz = surfaceDelta(state.z, targetZ);
      const dist = Math.hypot(dx, dz);
      const desiredHeading = headingTo(dx, dz);
      const headingErr = Math.abs(wrapPi(desiredHeading - state.heading));

      if (phase === 'cruise') {
        if (dist < 14_000) {
          phase = 'land';
          if (heldPitch !== null) {
            await page.keyboard.up(heldPitch);
            heldPitch = null;
          }
          continue;
        }
        // Choose throttle proportional to distance and alignment.
        const notch =
          headingErr > 0.6
            ? 4
            : dist > 400_000
              ? 10
              : dist > 120_000
                ? 9
                : dist > 40_000
                  ? 7
                  : 5;
        await setThrottle(page, notch);
        heldTurn = await nudgeTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          0.05
        );
        // Hold cruise altitude inside [2500, 4500] so slight residual positive pitch never climbs
        // to tens of thousands of units over multi-minute cross-map flights.
        const wantPitch = state.y < 2500 ? 0.14 : state.y > 4500 ? -0.1 : 0;
        heldPitch = await nudgePitch(page, state.pitch, wantPitch, heldPitch);
        await page.waitForTimeout(50);
        continue;
      }

      if (phase === 'land') {
        if (state.mode === 'grounded' && !state.colonyCraft) {
          phase = 'taxi';
          if (heldPitch !== null) {
            await page.keyboard.up(heldPitch);
            heldPitch = null;
          }
          continue;
        }
        // Descend briskly while high up, then bleed cruise speed below 550 before final touchdown
        // so high-lift craft (slot 3, liftFactor=1.0) never exceed crashDescentRate (256/frame)
        // while slower craft (Dart without Poweramp: notch 4 = 100 < takeoffSpeed 128) stay
        // above takeoffSpeed using notch 5.
        let desiredThrottle: number;
        let desiredPitch: number;
        if (state.y > 12_000) {
          desiredThrottle = 8;
          desiredPitch = -0.6;
        } else if (state.y > 4000) {
          desiredThrottle = 6;
          desiredPitch = -0.35;
        } else if (Math.abs(state.speed) > 550) {
          desiredThrottle = 4;
          desiredPitch = 0;
        } else {
          desiredThrottle = Math.abs(state.speed) < 150 ? 5 : 4;
          desiredPitch = -0.22;
        }
        await setThrottle(page, desiredThrottle);
        heldTurn = await nudgeTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          0.08
        );
        heldPitch = await nudgePitch(
          page,
          state.pitch,
          desiredPitch,
          heldPitch
        );
        await page.waitForTimeout(50);
        continue;
      }

      // `phase === 'taxi'`: grounded final approach onto exact target point.
      if (dist <= tolerance && Math.abs(state.speed) < 30) {
        await stopCraft(page);
        return;
      }
      if (headingErr > 0.35) {
        await setThrottle(page, 0);
        heldTurn = await nudgeTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          0.06
        );
        await page.waitForTimeout(35);
        continue;
      }
      const notch =
        dist > 15_000
          ? 7
          : dist > 4000
            ? 5
            : dist > 1200
              ? 3
              : dist > 400
                ? 2
                : 1;
      await setThrottle(page, notch);
      heldTurn = await nudgeTurn(
        page,
        state.heading,
        desiredHeading,
        heldTurn,
        0.05
      );
      await page.waitForTimeout(40);
    }
    const end = await readState(page);
    throw new SteeringError(
      `flyToSurfacePoint(${targetX}, ${targetZ}) timed out at (${Math.round(end.x)}, ${Math.round(end.z)}, y=${Math.round(end.y)})`
    );
  } finally {
    await releaseArrows(page);
    await setThrottle(page, 0);
  }
};

/// Fly to a surface cell's lift pad and stop squarely on it.
export const flyToLiftPad = async (
  page: Page,
  cellX: number,
  cellZ: number,
  options?: { readonly airborneHop?: boolean; readonly timeoutMs?: number }
): Promise<void> => {
  const pad = liftPadPosition(cellX, cellZ);
  await flyToSurfacePoint(page, pad.x, pad.z, {
    ...options,
    tolerance: 240
  });
};

/// Climb from Targ's surface to the Colony Craft deck (`08-08`, `y ∈ [4_258_816, 4_259_840)`),
/// touch down on its deck, and taxi onto the Colony Craft lift pad.
export const flyToColonyCraft = async (
  page: Page,
  timeoutMs = 120_000
): Promise<void> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.craft === null) {
    throw new SteeringError('flyToColonyCraft called while on foot');
  }
  const craftSlot = start.craft;
  // First position near cell 08-08 so we climb straight toward the Colony Craft box.
  const startDist = Math.hypot(
    surfaceDelta(start.x, COLONY_CRAFT_BOX_CENTRE),
    surfaceDelta(start.z, COLONY_CRAFT_BOX_CENTRE)
  );
  if (startDist > 2 * CELL_SIZE) {
    await flyToSurfacePoint(
      page,
      COLONY_CRAFT_BOX_CENTRE,
      COLONY_CRAFT_BOX_CENTRE,
      {
        airborneHop: true,
        timeoutMs: Math.max(timeoutMs, 240_000),
        tolerance: 8000
      }
    );
  }

  let heldTurn: 'ArrowLeft' | 'ArrowRight' | null = null;
  let heldPitch: 'ArrowDown' | 'ArrowUp' | null = null;
  const deadline = Date.now() + timeoutMs;

  try {
    while (Date.now() < deadline) {
      await assertAboard(page, craftSlot);
      const state = await readState(page);
      if (state.colonyCraft && state.mode === 'grounded') {
        await releaseArrows(page);
        await stopCraft(page);
        if (!(await readState(page)).colonyCraft) {
          // Momentum coasted off the edge of the deck box while braking; re-approach.
          continue;
        }
        // Taxi onto the Colony Craft lift pad (553472, 553472) while staying inside the deck box.
        const parked = await taxiOnColonyDeck(
          page,
          COLONY_CRAFT_PAD,
          COLONY_CRAFT_PAD
        );
        if (parked) {
          return;
        }
        continue;
      }

      const dx = surfaceDelta(state.x, COLONY_CRAFT_PAD);
      const dz = surfaceDelta(state.z, COLONY_CRAFT_PAD);
      const horizDist = Math.hypot(dx, dz);
      const dy = COLONY_CRAFT_Y_TARGET - state.y;

      // Steer horizontally toward the Colony Craft pad centre whenever we drift away.
      const desiredHeading = headingTo(dx, dz);
      if (horizDist > 400) {
        heldTurn = await nudgeTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          0.08
        );
      } else if (heldTurn !== null) {
        await page.keyboard.up(heldTurn);
        heldTurn = null;
      }

      // Altitude profile: climb steeply at max throttle until within 120k of deck, then slow down
      // so our per-frame vertical step is much smaller than the 1,024-unit landing altitude band!
      let notch: number;
      let desiredPitch: number;
      if (dy > 250_000) {
        notch = 10;
        desiredPitch = 1.38; // ~79 deg up
      } else if (dy > 40_000) {
        notch = 8;
        desiredPitch = 0.65;
      } else if (dy > 4000) {
        notch = 5;
        desiredPitch = 0.35;
      } else if (dy < -4000) {
        notch = 5;
        desiredPitch = -0.35;
      } else {
        // Inside the altitude band [4258816, 4259840) — fly level and gently toward box centre!
        // Keep notch >= 4 so speed stays above takeoffSpeed (128).
        notch = horizDist > 4000 ? 5 : 4;
        desiredPitch = Math.max(-0.18, Math.min(0.18, dy / 10_000));
      }
      await setThrottle(page, notch);
      heldPitch = await nudgePitch(page, state.pitch, desiredPitch, heldPitch);
      await page.waitForTimeout(45);
    }
    const end = await readState(page);
    throw new SteeringError(
      `flyToColonyCraft timed out at (${Math.round(end.x)}, ${Math.round(end.y)}, ${Math.round(end.z)}), colonyCraft=${end.colonyCraft}`
    );
  } finally {
    await releaseArrows(page);
    await setThrottle(page, 0);
  }
};

/// Taxi a grounded craft gently on the Colony Craft deck without crossing off its edge.
const taxiOnColonyDeck = async (
  page: Page,
  targetX: number,
  targetZ: number,
  timeoutMs = 20_000
): Promise<boolean> => {
  const deadline = Date.now() + timeoutMs;
  let heldTurn: 'ArrowLeft' | 'ArrowRight' | null = null;
  try {
    while (Date.now() < deadline) {
      const state = await readState(page);
      if (!state.colonyCraft) {
        return false;
      }
      const dx = targetX - state.x;
      const dz = targetZ - state.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 220) {
        await stopCraft(page);
        return (await readState(page)).colonyCraft;
      }
      const desired = headingTo(dx, dz);
      const err = Math.abs(wrapPi(desired - state.heading));
      if (err > 0.25) {
        await setThrottle(page, 0);
        heldTurn = await nudgeTurn(
          page,
          state.heading,
          desired,
          heldTurn,
          0.06
        );
        await page.waitForTimeout(35);
        continue;
      }
      await setThrottle(page, 1);
      heldTurn = await nudgeTurn(page, state.heading, desired, heldTurn, 0.05);
      await page.waitForTimeout(35);
    }
    throw new SteeringError('taxiOnColonyDeck timed out');
  } finally {
    await releaseArrows(page);
    await setThrottle(page, 0);
  }
};

/// Leave the Colony Craft deck aboard a craft and fly smoothly down to Targ's surface.
export const leaveColonyCraftToSurface = async (
  page: Page,
  timeoutMs = 240_000
): Promise<void> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.craft === null) {
    throw new SteeringError('leaveColonyCraftToSurface called while on foot');
  }
  const craftSlot = start.craft;
  const deadline = Date.now() + timeoutMs;
  // Drive straight off the deck edge so `releasedFromDeck` promotes us to flying.
  await setThrottle(page, 6);
  try {
    while (Date.now() < deadline) {
      await assertAboard(page, craftSlot);
      const state = await readState(page);
      if (!state.colonyCraft && state.mode === 'flying') {
        break;
      }
      await page.waitForTimeout(50);
    }
  } finally {
    await releaseArrows(page);
  }
  await landOnSurface(page, craftSlot, timeoutMs);
};
