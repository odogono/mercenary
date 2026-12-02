import { expect, type Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import {
  CELL_SIZE,
  doorwayApproach,
  findRoomPath,
  type TargWorldData
} from './planner.ts';
import {
  assertNoHostile,
  ensureRunning,
  pressUntil,
  pulseKey,
  readState,
  waitForSettled
} from './session.ts';

/// Steering Targ on foot and across Rooms by player inputs alone.
///
/// Reference heading convention (ADR 0038): heading 0 faces -Z, +X is to the right,
/// ArrowLeft increases heading, ArrowRight decreases heading.

const SURFACE_MODULUS = 16_777_216;
const HALF_MODULUS = SURFACE_MODULUS / 2;

export const wrapPi = (angle: number): number => {
  let a = (angle + Math.PI) % (2 * Math.PI);
  if (a < 0) {
    a += 2 * Math.PI;
  }
  return a - Math.PI;
};

/// Shortest signed delta on Targ's 24-bit toroidal surface.
export const surfaceDelta = (from: number, to: number): number => {
  let d = (to - from) % SURFACE_MODULUS;
  if (d > HALF_MODULUS) {
    d -= SURFACE_MODULUS;
  } else if (d < -HALF_MODULUS) {
    d += SURFACE_MODULUS;
  }
  return d;
};

/// Reference heading pointing along `(dx, dz)`.
export const headingTo = (dx: number, dz: number): number =>
  Math.atan2(-dx, -dz);

/// Release all held arrow keys cleanly.
export const releaseArrows = async (page: Page): Promise<void> => {
  for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
    await page.keyboard.up(key);
  }
};

/// Turn on foot (or grounded craft) to face `targetHeading` within `tolerance` radians.
export const turnTo = async (
  page: Page,
  targetHeading: number,
  tolerance = 0.08,
  timeoutMs = 10_000
): Promise<void> => {
  const deadline = Date.now() + timeoutMs;
  let held: 'ArrowLeft' | 'ArrowRight' | null = null;
  let lastPulseSign = 0;
  let effectiveTolerance = tolerance;
  try {
    while (Date.now() < deadline) {
      const state = await readState(page);
      const diff = wrapPi(targetHeading - state.heading);
      if (Math.abs(diff) <= effectiveTolerance) {
        return;
      }
      const want: 'ArrowLeft' | 'ArrowRight' =
        diff > 0 ? 'ArrowLeft' : 'ArrowRight';
      if (Math.abs(diff) < 0.45) {
        if (held !== null) {
          await page.keyboard.up(held);
          held = null;
        }
        // On slow CI runners (~8 FPS), a single pulseKey can turn 0.6-0.7 rad (`walk.turnStep = 16`),
        // bouncing across `±tolerance`. Widen the tolerance slightly on each sign-flip bounce so
        // `turnTo` always converges instead of oscillating symmetrically until timeout.
        const sign = Math.sign(diff);
        if (lastPulseSign !== 0 && sign !== lastPulseSign) {
          effectiveTolerance = Math.min(0.45, effectiveTolerance + 0.08);
          if (Math.abs(diff) <= effectiveTolerance) {
            return;
          }
        }
        lastPulseSign = sign;
        await pulseKey(page, want);
        continue;
      }
      lastPulseSign = 0;
      if (held !== want) {
        if (held !== null) {
          await page.keyboard.up(held);
        }
        await page.keyboard.down(want);
        held = want;
      }
      await page.waitForTimeout(60);
    }
    const finalState = await readState(page);
    throw new SteeringError(
      `turnTo(${targetHeading.toFixed(2)}) timed out at heading=${finalState.heading.toFixed(2)}`
    );
  } finally {
    if (held !== null) {
      await page.keyboard.up(held);
    }
  }
};

/// Walk on foot to `(targetX, targetZ)` inside the current Room or on the Surface.
export const walkTo = async (
  page: Page,
  targetX: number,
  targetZ: number,
  options?: {
    readonly onSurface?: boolean;
    readonly run?: boolean;
    readonly timeoutMs?: number;
    readonly tolerance?: number;
  }
): Promise<void> => {
  const tolerance = options?.tolerance ?? 90;
  const timeoutMs = options?.timeoutMs ?? 25_000;
  const onSurface = options?.onSurface ?? false;
  const wantRun = options?.run ?? true;

  await waitForSettled(page);
  const initialRoom = (await readState(page)).room;
  await ensureRunning(page, wantRun);

  const deadline = Date.now() + timeoutMs;
  let forwardHeld = false;
  let turnHeld: 'ArrowLeft' | 'ArrowRight' | null = null;
  let lastPulseDist: number | null = null;
  let lastPulseHeading: number | null = null;

  try {
    while (Date.now() < deadline) {
      const state = await readState(page);
      if (state.room !== initialRoom) {
        // Crossed a doorway unexpectedly while walking.
        return;
      }
      const dx = onSurface ? surfaceDelta(state.x, targetX) : targetX - state.x;
      const dz = onSurface ? surfaceDelta(state.z, targetZ) : targetZ - state.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= tolerance) {
        if (forwardHeld) {
          await page.keyboard.up('ArrowUp');
          forwardHeld = false;
          // Re-check after releasing ArrowUp so a slow CI frame cannot coast past the target.
          continue;
        }
        return;
      }
      // Drop out of run mode well before the target so slow CI polls never run past it, then
      // re-read state immediately so the close-step branch sees the updated `running` flag.
      const slowDownDist = onSurface ? 1600 : 320;
      if (wantRun && dist < slowDownDist && state.running) {
        if (forwardHeld) {
          await page.keyboard.up('ArrowUp');
          forwardHeld = false;
        }
        await ensureRunning(page, false);
        continue;
      }
      if (wantRun && dist > slowDownDist + 150 && !state.running) {
        await ensureRunning(page, true);
        continue;
      }

      const desired = headingTo(dx, dz);
      const diff = wrapPi(desired - state.heading);
      if (Math.abs(diff) > 0.35) {
        if (forwardHeld) {
          await page.keyboard.up('ArrowUp');
          forwardHeld = false;
        }
        if (turnHeld !== null) {
          await page.keyboard.up(turnHeld);
          turnHeld = null;
        }
        await turnTo(page, desired, 0.22);
        continue;
      }

      // Close to a tight target (doorway approach, lift pad, surface drop spot or parked craft):
      // pulse single-tick walk steps rather than holding ArrowUp across polling intervals,
      // guaranteeing zero post-return coasting when `dist <= tolerance` is reached.
      const pulseDist = onSurface ? 900 : 300;
      if (dist < pulseDist && !state.running) {
        if (forwardHeld) {
          await page.keyboard.up('ArrowUp');
          forwardHeld = false;
        }
        if (turnHeld !== null) {
          await page.keyboard.up(turnHeld);
          turnHeld = null;
        }
        // On slow CI runners (~8 FPS), a single pulseKey can step 640+ units (> 2 * tolerance)
        // and bounce symmetrically across the target. Break any detected overshoot with one
        // off-axis step so the following straight step lands cleanly inside `tolerance`.
        const bounced =
          lastPulseDist !== null &&
          lastPulseHeading !== null &&
          (Math.abs(wrapPi(desired - lastPulseHeading)) > 1.5 ||
            dist >= lastPulseDist - 10);
        if (bounced) {
          await turnTo(page, wrapPi(desired + 0.85), 0.2);
          await pulseKey(page, 'ArrowUp');
          lastPulseDist = null;
          lastPulseHeading = null;
          continue;
        }
        if (Math.abs(diff) > 0.22) {
          await turnTo(page, desired, 0.2);
          continue;
        }
        lastPulseDist = dist;
        lastPulseHeading = desired;
        await pulseKey(page, 'ArrowUp');
        continue;
      }
      lastPulseDist = null;
      lastPulseHeading = null;

      const wantTurn: 'ArrowLeft' | 'ArrowRight' | null =
        Math.abs(diff) > 0.08 ? (diff > 0 ? 'ArrowLeft' : 'ArrowRight') : null;
      if (turnHeld !== wantTurn) {
        if (turnHeld !== null) {
          await page.keyboard.up(turnHeld);
        }
        if (wantTurn !== null) {
          await page.keyboard.down(wantTurn);
        }
        turnHeld = wantTurn;
      }
      if (!forwardHeld) {
        await page.keyboard.down('ArrowUp');
        forwardHeld = true;
      }
      await page.waitForTimeout(dist < 250 ? 35 : 70);
    }
    const end = await readState(page);
    throw new SteeringError(
      `walkTo(${targetX}, ${targetZ}) timed out at (${Math.round(end.x)}, ${Math.round(end.z)}) in room=${end.room}`
    );
  } finally {
    if (forwardHeld) {
      await page.keyboard.up('ArrowUp');
    }
    if (turnHeld !== null) {
      await page.keyboard.up(turnHeld);
    }
  }
};

/// Walk through a specific doorway out of the current Room until the session enters `expectedRoom`
/// (or any other Room when `expectedRoom` is undefined, e.g. Room 114's random Rewired Room).
export const crossDoorway = async (
  page: Page,
  world: TargWorldData,
  doorwayIndex: number,
  expectedRoom?: number
): Promise<number> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.room === null) {
    throw new SteeringError('crossDoorway called while on the surface');
  }
  const room = world.rooms.get(start.room);
  const doorway = room?.doorways[doorwayIndex];
  if (room === undefined || doorway === undefined) {
    throw new SteeringError(
      `Room ${start.room} has no doorway index ${doorwayIndex}`
    );
  }
  const approach = doorwayApproach(room, doorway, world.doorwayRules);

  // Approach just inside the wall centred on the doorway trigger window, then face squarely into
  // the wall and push forward until the Room changes. Retry if momentum drifted off centre.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await walkTo(page, approach.approachX, approach.approachZ, {
      run: attempt === 0,
      tolerance: 42
    });
    await ensureRunning(page, false);
    await turnTo(page, approach.heading, 0.18);

    const pushDeadline = Date.now() + 8000;
    while (Date.now() < pushDeadline) {
      await pulseKey(page, 'ArrowUp');
      const now = await readState(page);
      if (now.room !== start.room) {
        await waitForSettled(page);
        const settled = await readState(page);
        if (settled.room === null) {
          throw new SteeringError(
            `crossing doorway ${doorwayIndex} from Room ${start.room} left underground`
          );
        }
        if (expectedRoom !== undefined && settled.room !== expectedRoom) {
          throw new Error(
            `crossing doorway ${doorwayIndex} from Room ${start.room} landed in Room ${settled.room}, expected Room ${expectedRoom}`
          );
        }
        return settled.room;
      }
      if (now.benson.includes('LOCKED')) {
        throw new Error(
          `doorway ${doorwayIndex} in Room ${start.room} reported locked ("${now.benson}")`
        );
      }
      const offAxis =
        doorway.plane === 'xy'
          ? Math.abs(now.x - approach.wallX)
          : Math.abs(now.z - approach.wallZ);
      if (offAxis > 56) {
        // Slid off the doorway window along the wall; break to re-centre cleanly.
        break;
      }
    }
  }
  const stuck = await readState(page);
  throw new SteeringError(
    `pushing into doorway ${doorwayIndex} of Room ${start.room} never crossed (at ${Math.round(stuck.x)}, ${Math.round(stuck.z)}, hdg=${stuck.heading.toFixed(2)}, benson="${stuck.benson}")`
  );
};

/// Navigate underground from the current Room to `targetRoom` along the shortest legal path.
export const navigateRooms = async (
  page: Page,
  world: TargWorldData,
  targetRoom: number,
  initialPreviousRoom?: number
): Promise<void> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.room === null) {
    throw new SteeringError('navigateRooms called on the surface');
  }
  if (start.room === targetRoom) {
    return;
  }
  const hops = findRoomPath(
    world,
    start.room,
    targetRoom,
    start.carried,
    initialPreviousRoom
  );
  if (hops === null) {
    throw new SteeringError(
      `no legal room path from Room ${start.room} to Room ${targetRoom} with carried=[${start.carried.join(',')}]`
    );
  }
  for (const hop of hops) {
    const record = world.rooms.get(hop.from)!;
    const index = record.doorways.findIndex(
      d =>
        d.plane === hop.doorway.plane &&
        d.position.x === hop.doorway.position.x &&
        d.position.z === hop.doorway.position.z
    );
    if (index === -1) {
      throw new SteeringError(
        `could not match doorway in Room ${hop.from} -> ${hop.to}`
      );
    }
    await crossDoorway(page, world, index, hop.to);
    await assertNoHostile(page);
  }
};

/// Retry Room 114's random Rewired Room until `dw[0]` sends us into `targetRoom` (e.g. Room 104).
///
/// Every possible destination of Room 114 (`[4, 6, 20, 33, 46, 61, 104, 112]`) has a direct
/// doorway right back into Room 114, so each retry is a single hop back into 114 and out `dw[0]`.
export const useRandomRewiredRoomTo = async (
  page: Page,
  world: TargWorldData,
  targetRoom: number,
  maxAttempts = 40
): Promise<void> => {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const here = await waitForSettled(page);
    if (here.room === targetRoom) {
      return;
    }
    if (here.room !== 114) {
      await navigateRooms(page, world, 114);
    }
    const landed = await crossDoorway(page, world, 0);
    if (landed === targetRoom) {
      return;
    }
  }
  throw new SteeringError(
    `Room 114 random Rewired Room did not reach Room ${targetRoom} within ${maxAttempts} attempts`
  );
};

/// Walk to an object's initial position inside its Room and take it with `KeyT`.
export const takeObject = async (
  page: Page,
  world: TargWorldData,
  slot: number
): Promise<void> => {
  const instance = world.objects.get(slot);
  if (instance === undefined) {
    throw new SteeringError(`no object slot ${slot} in payload`);
  }
  const ox = instance.position[0]!;
  const oz = instance.position[2]!;
  if (instance.placement === 'room') {
    await navigateRooms(page, world, instance.room);
    await walkTo(page, ox, oz, {
      run: true,
      tolerance: 180
    });
  } else {
    await walkTo(page, ox, oz, {
      onSurface: true,
      run: true,
      tolerance: 220
    });
  }
  await pressUntil(
    page,
    'KeyT',
    async () => (await readState(page)).carried.includes(slot),
    `take object slot ${slot}`
  );
};

/// Walk to a craft's position and board it with `KeyB`.
export const boardCraftAt = async (
  page: Page,
  slot: number,
  x: number,
  z: number,
  onSurface: boolean
): Promise<void> => {
  await walkTo(page, x, z, {
    onSurface,
    run: true,
    // On Targ's surface (`walk.step = 80`), a 5-step catch-up pulse at ~12 FPS moves 400 units,
    // so `tolerance = 220` (> 400 / 2) prevents ping-ponging while `250 + 220 = 470 < 511`
    // (`boardRange`) stays strictly inside boarding range of a craft parked by `flyToLiftPad`.
    tolerance: onSurface ? 220 : 160
  });
  await pressUntil(
    page,
    'KeyB',
    async () => (await readState(page)).craft === slot,
    `board craft slot ${slot}`
  );
};

/// Leave the currently boarded craft (`KeyL`).
export const leaveCraft = async (page: Page): Promise<void> => {
  await pressUntil(
    page,
    'KeyL',
    async () => (await readState(page)).craft === null,
    'leave craft'
  );
};

/// Try pressing `KeyE` to ride a lift. Returns `true` once the destination is reached, or `false`
/// if the session did not start a lift journey (so a chapter with a legal player workaround can
/// record a note via `chapter.note` and continue).
export const tryRideLift = async (
  page: Page,
  expected:
    | { readonly kind: 'room'; readonly room: number }
    | { readonly kind: 'surface' }
): Promise<boolean> => {
  await waitForSettled(page);
  const before = await readState(page);
  await page.keyboard.press('KeyE');
  // Give the session a brief window to start the lift journey or show a refusal.
  let started = false;
  const startDeadline = Date.now() + 1500;
  while (Date.now() < startDeadline) {
    const now = await readState(page);
    if (now.lift !== '' || now.room !== before.room) {
      started = true;
      break;
    }
    await page.waitForTimeout(50);
  }
  if (!started) {
    return false;
  }
  await waitForSettled(page, 25_000);
  const after = await readState(page);
  if (expected.kind === 'room') {
    expect(after.room).toBe(expected.room);
  } else {
    expect(after.room).toBeNull();
  }
  return true;
};

/// Press `KeyE` to ride a lift and wait until the destination is reached. Throws a plain `Error`
/// (`unconfirmed lead` in the Gap Ledger) if pressing `KeyE` does not start a lift journey.
export const rideLift = async (
  page: Page,
  expected:
    | { readonly kind: 'room'; readonly room: number }
    | { readonly kind: 'surface' }
): Promise<void> => {
  if (await tryRideLift(page, expected)) {
    return;
  }
  const now = await readState(page);
  const cellInfo =
    now.room === null
      ? `surface cell ${Math.trunc(now.x / CELL_SIZE)}-${Math.trunc(now.z / CELL_SIZE)} (${Math.round(now.x)}, ${Math.round(now.z)})`
      : `Room ${now.room}`;
  throw new Error(
    `pressing E at ${cellInfo} did not start a lift journey (benson="${now.benson}")`
  );
};

/// Drop a specific carried slot using authentic LIFO unstacking (`D`) and re-taking (`T`),
/// separating the temporary pile from the dropped target by more than `takeRange` (511 units) so
/// re-taking never accidentally picks the dropped target back up (even while carrying the Kitchen
/// Sink, which overrides `FIXED`).
export const dropSlot = async (
  page: Page,
  world: TargWorldData,
  slot: number,
  afterDrop?: () => Promise<void>
): Promise<void> => {
  await waitForSettled(page);
  const before = await readState(page);
  const index = before.carried.indexOf(slot);
  if (index === -1) {
    throw new Error(
      `cannot drop slot ${slot}: not carried ([${before.carried.join(', ')}])`
    );
  }
  const above = before.carried.slice(index + 1).reverse();
  if (above.length === 0) {
    await pressUntil(
      page,
      'KeyD',
      async () => !(await readState(page)).carried.includes(slot),
      `drop slot ${slot}`
    );
    if (afterDrop !== undefined) {
      await afterDrop();
    }
    return;
  }

  // Pick well-separated drop spots along the room's long axis (or on the surface) so:
  // 1. Every unstacked item in `above` gets its own coordinate (so re-taking in reverse order
  //    picks up Kitchen Sink slot 47 BEFORE fixed Skeleton Key slot 48 or heavy items, avoiding
  //    Interaction.nearest tie-breaking on slot 48).
  // 2. The target drop spot sits well beyond `takeRange` (511) from the temporary pile.
  const onSurface = before.room === null;
  const pileSpots: {
    readonly slot: number;
    readonly x: number;
    readonly z: number;
  }[] = [];
  let dropX = before.x;
  let dropZ = before.z;

  if (onSurface) {
    // Step clear of any parked craft (`takeRange = 511`) before dropping the temporary pile so
    // re-taking never targets the parked craft as "TOO HEAVY". With a 220-unit walk tolerance
    // (exceeding half of a 12-15 FPS 5-step catch-up pulse), spacing planned spots by 900
    // guarantees at least 900 - 2*220 = 460 units between recorded drops (> 2 * 220), so
    // re-taking within 220 is always strictly closer to the intended item.
    const surfaceDropTolerance = 220;
    const surfaceDropSpacing = 900;
    const pileBaseX = before.x - 1400;
    for (const [i, upper] of above.entries()) {
      const sx = pileBaseX - i * surfaceDropSpacing;
      const sz = before.z;
      await walkTo(page, sx, sz, {
        onSurface: true,
        run: true,
        tolerance: surfaceDropTolerance
      });
      const here = await readState(page);
      await pressUntil(
        page,
        'KeyD',
        async () => !(await readState(page)).carried.includes(upper),
        `unstack slot ${upper} above ${slot}`
      );
      pileSpots.push({ slot: upper, x: here.x, z: here.z });
    }
    dropX = before.x + 1200;
    dropZ = before.z;
  } else {
    const room = world.rooms.get(before.room!)!;
    const near = world.doorwayRules.nearMargin + 120;
    const maxX = Math.max(near, room.bounds.max[0]! - 160);
    const maxZ = Math.max(near, room.bounds.max[2]! - 160);
    const midX = (near + maxX) / 2;
    const midZ = (near + maxZ) / 2;
    const alongX = maxX - near >= maxZ - near;
    const span = alongX ? maxX - near : maxZ - near;
    const step = Math.min(
      140,
      Math.max(40, Math.floor((span - 650) / Math.max(1, above.length)))
    );
    for (const [i, upper] of above.entries()) {
      const sx = alongX ? near + i * step : midX;
      const sz = alongX ? midZ : near + i * step;
      await walkTo(page, sx, sz, { run: true, tolerance: 45 });
      const here = await readState(page);
      await pressUntil(
        page,
        'KeyD',
        async () => !(await readState(page)).carried.includes(upper),
        `unstack slot ${upper} above ${slot}`
      );
      pileSpots.push({ slot: upper, x: here.x, z: here.z });
    }
    dropX = alongX ? maxX : midX;
    dropZ = alongX ? midZ : maxZ;
  }

  await walkTo(page, dropX, dropZ, {
    onSurface,
    run: true,
    tolerance: onSurface ? 220 : 70
  });
  await pressUntil(
    page,
    'KeyD',
    async () => !(await readState(page)).carried.includes(slot),
    `drop target slot ${slot}`
  );
  if (afterDrop !== undefined) {
    await afterDrop();
  }

  // Re-take unstacked items in reverse drop order so lower-stack utilities (such as Kitchen Sink
  // slot 47) are picked up before fixed/heavy items that sat above them (Skeleton Key slot 48).
  for (const spot of [...pileSpots].reverse()) {
    await walkTo(page, spot.x, spot.z, {
      onSurface,
      run: true,
      tolerance: onSurface ? 220 : 45
    });
    await pressUntil(
      page,
      'KeyT',
      async () => (await readState(page)).carried.includes(spot.slot),
      `re-take unstacked slot ${spot.slot}`
    );
  }
};
