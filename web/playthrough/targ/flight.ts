import type { Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import {
  CELL_SIZE,
  COLONY_CRAFT_BOX_CENTRE,
  COLONY_CRAFT_PAD,
  COLONY_CRAFT_Y_TARGET,
  liftPadPosition
} from './planner.ts';
import {
  assertNoHostile,
  pulseKey,
  readState,
  waitForSettled
} from './session.ts';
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
///
/// Craft pitch moves 0.049–0.074 rad per step, so holding `ArrowUp`/`ArrowDown` across a slow
/// poll loop on software-rendered runners overshoots by 0.3–0.5 rad and can dive into the ground.
/// When close to `targetPitch` (or whenever `allowHold` is false, e.g. near the surface), pulse
/// the key for one rendered simulation tick via `pulseKey` so the input is neither missed between
/// rAF callbacks nor left held across multiple callbacks.
const adjustPitch = async (
  page: Page,
  currentPitch: number,
  targetPitch: number,
  heldPitch: 'ArrowDown' | 'ArrowUp' | null,
  allowHold = true,
  deadband = 0.05
): Promise<'ArrowDown' | 'ArrowUp' | null> => {
  const diff = targetPitch - currentPitch;
  if (Math.abs(diff) <= deadband) {
    if (heldPitch !== null) {
      await page.keyboard.up(heldPitch);
    }
    return null;
  }
  const want: 'ArrowDown' | 'ArrowUp' = diff > 0 ? 'ArrowDown' : 'ArrowUp';
  if (!allowHold || Math.abs(diff) < 0.35) {
    if (heldPitch !== null) {
      await page.keyboard.up(heldPitch);
    }
    await pulseKey(page, want);
    return null;
  }
  if (heldPitch !== want) {
    if (heldPitch !== null) {
      await page.keyboard.up(heldPitch);
    }
    await page.keyboard.down(want);
  }
  return want;
};

interface TurnOptions {
  readonly deadband?: number;
  readonly pulseBelow?: number;
  readonly settleMs?: number;
}

/// Adjust heading toward `targetHeading`, using the same frame-aware `pulseKey` policy once within
/// `pulseBelow` radians so high-yaw craft (e.g. slot 3, `yawAuthority = 2`) settle cleanly on slow
/// runners without missing frames or oscillating. Optional `settleMs` pauses after a pulse so yaw
/// velocity decays under `yawDamping` (`0.89–0.9375`) before the next turn decision.
const adjustTurn = async (
  page: Page,
  currentHeading: number,
  targetHeading: number,
  heldTurn: 'ArrowLeft' | 'ArrowRight' | null,
  options?: TurnOptions
): Promise<'ArrowLeft' | 'ArrowRight' | null> => {
  const deadband = options?.deadband ?? 0.06;
  const pulseBelow = options?.pulseBelow ?? 0.45;
  const settleMs = options?.settleMs ?? 0;
  const diff = wrapPi(targetHeading - currentHeading);
  if (Math.abs(diff) <= deadband) {
    if (heldTurn !== null) {
      await page.keyboard.up(heldTurn);
    }
    return null;
  }
  const want: 'ArrowLeft' | 'ArrowRight' =
    diff > 0 ? 'ArrowLeft' : 'ArrowRight';
  if (Math.abs(diff) < pulseBelow) {
    if (heldTurn !== null) {
      await page.keyboard.up(heldTurn);
    }
    await pulseKey(page, want);
    if (settleMs > 0) {
      await page.waitForTimeout(settleMs);
    }
    return null;
  }
  if (heldTurn !== want) {
    if (heldTurn !== null) {
      await page.keyboard.up(heldTurn);
    }
    await page.keyboard.down(want);
  }
  return want;
};

/// Shared altitude/speed descent schedule for `landOnSurface` (from the Colony Craft) and
/// `flyToSurfacePoint`'s landing phase. Begins pulling out of steep Colony Craft dives at `300_000`
/// (allowing held nose-UP whenever `currentPitch < -0.35` so craft slot 3 levels out quickly) and
/// brakes to `speed <= 450` at level pitch before final touchdown below `10_000`, keeping descent
/// strictly below `crashDescentRate` (256/frame) for every craft at any runner FPS.
const descentControl = (
  y: number,
  speed: number,
  poweramp: boolean,
  currentPitch: number
): {
  readonly allowHold: boolean;
  readonly deadband: number;
  readonly pitch: number;
  readonly throttle: number;
} => {
  const absSpeed = Math.abs(speed);
  if (y > 300_000) {
    return { allowHold: true, deadband: 0.15, pitch: -1.3, throttle: 10 };
  }
  if (y > 100_000) {
    return { allowHold: true, deadband: 0.15, pitch: -0.65, throttle: 8 };
  }
  if (y > 10_000) {
    // Allow holding ArrowDown (nose UP) to pull out of a steep Colony Craft dive immediately;
    // nose-DOWN adjustments remain pulsed with a 0.20 rad deadband (`[-0.50, -0.10]`, wider than
    // a 5-step slot-3 pitch pulse of 0.37 rad) at speed <= 450 so even craft slot 3 (liftFactor
    // = 1.0) stays below crashDescentRate (450 * sin(0.50) = 215 < 256) without bouncing.
    const pullUpHold = currentPitch < -0.5;
    if (absSpeed > 450) {
      return {
        allowHold: pullUpHold,
        deadband: 0.12,
        pitch: 0,
        throttle: 4
      };
    }
    return {
      allowHold: pullUpHold,
      deadband: 0.2,
      pitch: -0.3,
      throttle: poweramp ? 4 : 5
    };
  }
  // Below 10,000: bleed speed to <= 400 at level pitch before gently pitching down into
  // `[-0.45, -0.05]` (`deadband: 0.20`) so slot 3 settles in one pulse (`400 * sin(0.45) = 174 < 256`).
  const pullUpHold = currentPitch < -0.45;
  if (absSpeed > 400) {
    return {
      allowHold: pullUpHold,
      deadband: 0.12,
      pitch: 0,
      throttle: 4
    };
  }
  return {
    allowHold: pullUpHold,
    deadband: 0.2,
    pitch: -0.25,
    throttle: poweramp ? 4 : 5
  };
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
      const control = descentControl(
        state.y,
        state.speed,
        state.poweramp,
        state.pitch
      );
      await setThrottle(page, control.throttle);
      heldPitch = await adjustPitch(
        page,
        state.pitch,
        control.pitch,
        heldPitch,
        control.allowHold,
        control.deadband
      );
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
  const timeoutMs = options?.timeoutMs ?? 180_000;
  const wantAirborne = options?.airborneHop ?? false;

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
        // Climb to >= 3,500 and level pitch into [0, 0.24] while still at safe low speed
        // (<= 500) so a 20 FPS catch-up pulse on ArrowUp can never accelerate at negative pitch.
        // The 0.24 rad window exceeds one 3-step pulse on craft slot 3 (0.22 rad) so levelling
        // always converges. Once levelled and fast (speed > 500), never pitch nose-down in cruise.
        // Note: Dart with Poweramp needs notch 4 (speed 200 > takeoffSpeed 128; notch 3 is 100).
        const climbingOrLevelling =
          state.y < 3500 || state.pitch < 0 || state.pitch > 0.24;
        const notch = climbingOrLevelling
          ? state.poweramp
            ? 4
            : 5
          : headingErr > 0.6
            ? 4
            : dist > 400_000
              ? 10
              : dist > 120_000
                ? 9
                : dist > 40_000
                  ? 7
                  : 5;
        await setThrottle(page, notch);
        heldTurn = await adjustTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          { deadband: 0.12, pulseBelow: 0.5 }
        );
        if (state.mode === 'flying' || Math.abs(state.speed) >= 130) {
          const wantPitch = state.y < 3500 ? 0.14 : 0.08;
          // Only pitch nose-down (wantPitch < state.pitch) when speed is safely <= 500.
          if (wantPitch >= state.pitch || Math.abs(state.speed) <= 500) {
            heldPitch = await adjustPitch(
              page,
              state.pitch,
              wantPitch,
              heldPitch,
              false
            );
          }
        }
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
        const control = descentControl(
          state.y,
          state.speed,
          state.poweramp,
          state.pitch
        );
        await setThrottle(page, control.throttle);
        heldTurn = await adjustTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          { deadband: 0.08 }
        );
        heldPitch = await adjustPitch(
          page,
          state.pitch,
          control.pitch,
          heldPitch,
          control.allowHold
        );
        await page.waitForTimeout(50);
        continue;
      }

      // `phase === 'taxi'`: grounded final approach onto exact target point.
      if (dist <= tolerance) {
        await stopCraft(page);
        const stopped = await readState(page);
        const stopDist = Math.hypot(
          surfaceDelta(stopped.x, targetX),
          surfaceDelta(stopped.z, targetZ)
        );
        if (stopDist <= tolerance) {
          return;
        }
        continue;
      }
      // Craft slot 3 (`yawAuthority = 2.0`, `yawDamping = 0.89`) can rotate ~0.9 rad in one 6-step
      // pulse + coast at ~10-12 FPS; keeping the stop-and-turn threshold at `0.65 rad` ensures a
      // pulse cannot ping-pong symmetrically across `±threshold` while stationary.
      if (headingErr > 0.65) {
        await setThrottle(page, 0);
        heldTurn = await adjustTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          { deadband: 0.3, pulseBelow: 0.9, settleMs: 120 }
        );
        await page.waitForTimeout(35);
        continue;
      }
      const notch =
        dist > 400_000
          ? 10
          : dist > 120_000
            ? 9
            : dist > 30_000
              ? 7
              : dist > 8000
                ? 5
                : dist > 3000
                  ? 2
                  : 1;
      await setThrottle(page, notch);
      heldTurn = await adjustTurn(
        page,
        state.heading,
        desiredHeading,
        heldTurn,
        { deadband: 0.18, pulseBelow: 0.7 }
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
    tolerance: 250
  });
};

/// Climb from Targ's surface to the Colony Craft deck (`08-08`, `y ∈ [4_258_816, 4_259_840)`),
/// touch down on its deck, and taxi onto the Colony Craft lift pad.
export const flyToColonyCraft = async (
  page: Page,
  timeoutMs = 360_000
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
      const headingErr = Math.abs(wrapPi(desiredHeading - state.heading));
      if (horizDist > 400) {
        heldTurn = await adjustTurn(
          page,
          state.heading,
          desiredHeading,
          heldTurn,
          {
            deadband: 0.28,
            pulseBelow: 0.9,
            settleMs: headingErr > 0.85 ? 80 : 0
          }
        );
      } else if (heldTurn !== null) {
        await page.keyboard.up(heldTurn);
        heldTurn = null;
      }

      // Altitude profile: climb steeply right over 08-08 until within 40k of the deck, then slow
      // down so our per-frame vertical step is much smaller than the 1,024-unit landing band.
      let notch: number;
      let desiredPitch: number;
      if (dy > 250_000) {
        notch = 10;
        desiredPitch = 1.45; // steep climb well clear of wrapPitch (±PI/2)
      } else if (dy > 40_000) {
        notch = 8;
        desiredPitch = 1.35;
      } else if (dy > 4000) {
        notch = 5;
        desiredPitch = 0.45;
      } else if (dy < -4000) {
        notch = 5;
        desiredPitch = -0.35;
      } else {
        // Inside the altitude band [4258816, 4259840) — turn toward the pad at low throttle
        // before accelerating, capping approach speed at notch 7 (1,600/step) so a 6-step CI
        // frame stays narrower than the 24,576-wide Colony Craft deck box and never skips over
        // or orbits past it.
        notch =
          headingErr > 0.65
            ? 4
            : horizDist > 40_000
              ? 7
              : horizDist > 8000
                ? 5
                : 4;
        desiredPitch = Math.max(-0.18, Math.min(0.18, dy / 10_000));
      }
      await setThrottle(page, notch);
      heldPitch = await adjustPitch(
        page,
        state.pitch,
        desiredPitch,
        heldPitch,
        Math.abs(dy) > 40_000
      );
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
  timeoutMs = 45_000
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
      if (dist <= 200) {
        await stopCraft(page);
        return (await readState(page)).colonyCraft;
      }
      const desired = headingTo(dx, dz);
      const err = Math.abs(wrapPi(desired - state.heading));
      if (err > 0.65) {
        await setThrottle(page, 0);
        heldTurn = await adjustTurn(page, state.heading, desired, heldTurn, {
          deadband: 0.28,
          pulseBelow: 0.9,
          settleMs: 120
        });
        await page.waitForTimeout(35);
        continue;
      }
      await setThrottle(page, dist > 600 ? 2 : 1);
      heldTurn = await adjustTurn(page, state.heading, desired, heldTurn, {
        deadband: 0.18,
        pulseBelow: 0.7
      });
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
