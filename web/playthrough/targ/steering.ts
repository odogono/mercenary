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
  readState,
  waitForSettled
} from './session.ts';

/// Steering Targ on foot and across Rooms by player inputs alone.
///
/// Reference heading convention (ADR 0038): heading 0 faces -Z, +X is to the right,
/// ArrowLeft increases heading, ArrowRight decreases heading.
///
/// The tight control loops (`turnTo`, `walkTo`, and `crossDoorway`'s wall push) run in the page
/// on its own `requestAnimationFrame` cadence (matching Damocles and Dion) so keys release on the
/// exact frame of arrival without Playwright IPC lag. Because `FixedStepClock` can catch up to
/// 0.25 s (15 × 1/60 s steps) in a single `rAF` on slow software-rendered CI runners, each loop
/// measures live per-frame `Δelapsed` / pose deltas, scales deadbands and off-axis walk recovery
/// from the observed step size, budgets timeouts in simulation `elapsed` time with a stall
/// detector and wall-clock backstop, and attaches a rolling trace to `SteeringError`.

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
///
/// Runs in-page on `requestAnimationFrame`, measuring the actual heading change per rendered
/// frame so slow CI runners (~4–8 FPS, where one catch-up frame can turn 0.6–1.4 rad) pulse
/// single frames when close and widen `effectiveTolerance` on a sign-flip bounce rather than
/// oscillating until timeout.
export const turnTo = async (
  page: Page,
  targetHeading: number,
  tolerance = 0.08,
  timeoutMs = 10_000
): Promise<void> => {
  const outcome = await page.evaluate(
    async ({ targetHeading, timeoutMs, tolerance }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => ({
        elapsed: Number(frame.dataset['elapsed'] ?? '0'),
        heading: Number(frame.dataset['heading'] ?? '0'),
        worldFlipped: frame.dataset['worldFlipped'] === 'true'
      });
      const held = new Set<string>();
      const key = (code: string, down: boolean) => {
        if (down === held.has(code)) {
          return;
        }
        if (down) {
          held.add(code);
        } else {
          held.delete(code);
        }
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code })
        );
      };
      const releaseAll = () => {
        for (const code of held) {
          key(code, false);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const wrap = (angle: number) =>
        Math.atan2(Math.sin(angle), Math.cos(angle));

      const simBudget = timeoutMs / 1000;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 3, 60_000);
      const start = read();
      const startElapsed = start.elapsed;
      let prevElapsed = startElapsed;
      let prevHeading = start.heading;
      let lastTurnStep = 0.08;
      let lastSign = 0;
      let effectiveTolerance = tolerance;
      let pulseKeyCode: string | null = null;
      const trace: string[] = [];

      try {
        for (;;) {
          await nextFrame();
          const wasPulsed = pulseKeyCode !== null;
          if (pulseKeyCode !== null) {
            key(pulseKeyCode, false);
            pulseKeyCode = null;
          }
          const now = read();
          const dt = Math.max(0, now.elapsed - prevElapsed);
          const dHdg = Math.abs(wrap(now.heading - prevHeading));
          if ((held.size > 0 || wasPulsed) && dHdg > 0.005) {
            lastTurnStep = dHdg;
          }
          prevElapsed = now.elapsed;
          prevHeading = now.heading;

          const diff = wrap(targetHeading - now.heading);
          if (trace.length >= 10) {
            trace.shift();
          }
          trace.push(
            `t=${(now.elapsed - startElapsed).toFixed(2)}s dt=${Math.round(dt * 1000)}ms hdg=${now.heading.toFixed(2)} err=${diff.toFixed(2)} step=${lastTurnStep.toFixed(2)}`
          );

          if (Math.abs(diff) <= effectiveTolerance) {
            releaseAll();
            return { ok: true as const };
          }
          const simElapsed = now.elapsed - startElapsed;
          if (simElapsed > simBudget || performance.now() > wallDeadline) {
            releaseAll();
            return {
              error: `turnTo(${targetHeading.toFixed(2)}) timed out at heading=${now.heading.toFixed(2)} (sim=${simElapsed.toFixed(1)}s, trace: ${trace.slice(-6).join(' | ')})`,
              ok: false as const
            };
          }

          const sign = Math.sign(diff);
          if (lastSign !== 0 && sign !== lastSign) {
            effectiveTolerance = Math.min(
              Math.max(0.45, lastTurnStep * 0.6),
              Math.max(effectiveTolerance + 0.08, lastTurnStep * 0.55)
            );
            if (Math.abs(diff) <= effectiveTolerance) {
              releaseAll();
              return { ok: true as const };
            }
          }
          lastSign = sign;

          const leftIsPositive = !now.worldFlipped;
          const want = diff > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
          const other = want === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
          key(other, false);

          if (Math.abs(diff) <= Math.max(0.4, lastTurnStep * 1.6)) {
            key(want, true);
            pulseKeyCode = want;
          } else {
            key(want, true);
          }
        }
      } finally {
        releaseAll();
      }
    },
    { targetHeading, timeoutMs, tolerance }
  );

  if (!outcome.ok) {
    throw new SteeringError(outcome.error);
  }
};

/// Walk on foot to `(targetX, targetZ)` inside the current Room or on the Surface.
///
/// Runs in-page on `requestAnimationFrame`. Measures live per-frame walk step size from
/// `#frame` so when a slow CI runner's single catch-up frame steps farther than `2 * tolerance`,
/// an exact isosceles-triangle off-axis step positions the player one step away from the target
/// so the following straight step lands inside `tolerance`.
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

  const outcome = await page.evaluate(
    async ({
      halfModulus,
      initialRoom,
      onSurface,
      surfaceModulus,
      targetX,
      targetZ,
      timeoutMs,
      tolerance,
      wantRun
    }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => {
        const d = frame.dataset;
        const roomText = d['room'] ?? '';
        return {
          elapsed: Number(d['elapsed'] ?? '0'),
          heading: Number(d['heading'] ?? '0'),
          room: roomText === '' ? null : Number(roomText),
          running: d['running'] === 'true',
          worldFlipped: d['worldFlipped'] === 'true',
          x: Number(d['x'] ?? '0'),
          z: Number(d['z'] ?? '0')
        };
      };
      const held = new Set<string>();
      const key = (code: string, down: boolean) => {
        if (down === held.has(code)) {
          return;
        }
        if (down) {
          held.add(code);
        } else {
          held.delete(code);
        }
        const name = code === 'KeyR' ? 'r' : code;
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: name })
        );
      };
      const tap = (code: string) => {
        key(code, true);
        key(code, false);
      };
      const releaseAll = () => {
        for (const code of held) {
          key(code, false);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const wrap = (angle: number) =>
        Math.atan2(Math.sin(angle), Math.cos(angle));
      const delta = (from: number, to: number) => {
        if (!onSurface) {
          return to - from;
        }
        let d = (to - from) % surfaceModulus;
        if (d > halfModulus) {
          d -= surfaceModulus;
        } else if (d < -halfModulus) {
          d += surfaceModulus;
        }
        return d;
      };

      const simBudget = timeoutMs / 1000;
      const stallSimBudget = Math.min(20, Math.max(14, simBudget * 0.6));
      const wallDeadline = performance.now() + Math.max(timeoutMs * 3, 90_000);
      const start = read();
      const startElapsed = start.elapsed;
      let prev = start;
      let walkStep = onSurface ? 80 : 30;
      let runStep = onSurface ? 240 : 80;
      let turnStep = 0.08;
      let bestDist = Infinity;
      let bestAtElapsed = startElapsed;
      let turningTo: number | null = null;
      let turnLastSign = 0;
      let turnTol = 0.18;
      let offAxisAim: number | null = null;
      let triSign = 1;
      let justTriStepped = false;
      let pulseKeyCode: string | null = null;
      const trace: string[] = [];

      const recordTrace = (
        now: ReturnType<typeof read>,
        dt: number,
        dist: number,
        hdgErr: number,
        phase: string
      ) => {
        if (trace.length >= 10) {
          trace.shift();
        }
        trace.push(
          `t=${(now.elapsed - startElapsed).toFixed(2)}s dt=${Math.round(dt * 1000)}ms ${phase} d=${Math.round(dist)} err=${hdgErr.toFixed(2)} step=${Math.round(walkStep)} run=${now.running ? 1 : 0}`
        );
      };

      try {
        for (;;) {
          await nextFrame();
          if (pulseKeyCode !== null) {
            key(pulseKeyCode, false);
            pulseKeyCode = null;
          }
          const now = read();
          if (now.room !== initialRoom) {
            releaseAll();
            return { ok: true as const };
          }

          const dt = Math.max(0, now.elapsed - prev.elapsed);
          const moved = Math.hypot(delta(prev.x, now.x), delta(prev.z, now.z));
          const turned = Math.abs(wrap(now.heading - prev.heading));
          if (moved > 1) {
            if (prev.running) {
              runStep = moved;
            } else if (!justTriStepped || moved >= walkStep * 0.6) {
              walkStep = moved;
            }
          }
          if (justTriStepped) {
            if (moved < walkStep * 0.55) {
              // Clamped against a room wall; flip the triangle side on the next attempt.
              triSign = -triSign;
            }
            justTriStepped = false;
          }
          if (turned > 0.005) {
            turnStep = turned;
          }
          prev = now;

          const dx = delta(now.x, targetX);
          const dz = delta(now.z, targetZ);
          const dist = Math.hypot(dx, dz);
          const desired = Math.atan2(-dx, -dz);
          const diff = wrap(desired - now.heading);

          if (dist <= tolerance) {
            releaseAll();
            return { ok: true as const };
          }

          if (dist < bestDist - Math.min(20, tolerance * 0.4)) {
            bestDist = dist;
            bestAtElapsed = now.elapsed;
          }

          const simElapsed = now.elapsed - startElapsed;
          if (
            simElapsed > simBudget ||
            now.elapsed - bestAtElapsed > stallSimBudget ||
            performance.now() > wallDeadline
          ) {
            const reason =
              now.elapsed - bestAtElapsed > stallSimBudget
                ? 'stalled'
                : 'timed out';
            releaseAll();
            return {
              error: `walkTo(${targetX}, ${targetZ}) ${reason} at (${Math.round(now.x)}, ${Math.round(now.z)}) in room=${now.room} (d=${Math.round(dist)}, tol=${tolerance}, sim=${simElapsed.toFixed(1)}s, trace: ${trace.slice(-6).join(' | ')})`,
              ok: false as const
            };
          }

          // Toggle run mode off before entering the close-approach zone so a catch-up frame
          // cannot sprint past the target.
          const slowDownDist = Math.max(onSurface ? 1600 : 320, runStep * 2.5);
          if (wantRun && dist < slowDownDist && now.running) {
            releaseAll();
            tap('KeyR');
            recordTrace(now, dt, dist, diff, 'slow');
            continue;
          }
          if (wantRun && dist > slowDownDist + 150 && !now.running) {
            releaseAll();
            tap('KeyR');
            recordTrace(now, dt, dist, diff, 'run');
            continue;
          }

          // Active in-place turn (either toward target or toward an off-axis triangle heading).
          const aimHeading = offAxisAim ?? desired;
          const aimDiff = wrap(aimHeading - now.heading);
          const needTurnInPlace =
            turningTo !== null ||
            offAxisAim !== null ||
            Math.abs(aimDiff) > 0.35 ||
            (dist < Math.max(onSurface ? 900 : 300, walkStep * 2.5) &&
              Math.abs(aimDiff) > 0.22);

          if (needTurnInPlace) {
            key('ArrowUp', false);
            const target: number = turningTo ?? aimHeading;
            const err = wrap(target - now.heading);
            const effectiveTol = Math.max(turnTol, turnStep * 0.55);
            if (Math.abs(err) <= effectiveTol) {
              key('ArrowLeft', false);
              key('ArrowRight', false);
              turningTo = null;
              turnLastSign = 0;
              turnTol = 0.18;
              if (offAxisAim !== null) {
                offAxisAim = null;
                justTriStepped = true;
                recordTrace(now, dt, dist, err, 'tri-step');
                key('ArrowUp', true);
                pulseKeyCode = 'ArrowUp';
                continue;
              }
            } else {
              turningTo = target;
              const sign = Math.sign(err);
              if (turnLastSign !== 0 && sign !== turnLastSign) {
                turnTol = Math.min(0.55, turnTol + 0.08);
              }
              turnLastSign = sign;
              const leftIsPositive = !now.worldFlipped;
              const wantTurn =
                err > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
              const otherTurn =
                wantTurn === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
              key(otherTurn, false);
              recordTrace(now, dt, dist, err, 'turn');
              if (Math.abs(err) <= Math.max(0.4, turnStep * 1.6)) {
                key(wantTurn, true);
                pulseKeyCode = wantTurn;
              } else {
                key(wantTurn, true);
              }
              continue;
            }
          }

          // Close-approach single-frame stepping when within ~2.5 steps of the target.
          const closeDist = Math.max(onSurface ? 900 : 300, walkStep * 2.5);
          if (dist < closeDist && !now.running) {
            key('ArrowLeft', false);
            key('ArrowRight', false);
            // If a straight single-frame step of length `walkStep` would jump over the tolerance
            // circle (`|dist - walkStep| > tolerance` while `dist < 2 * walkStep`), compute the
            // isosceles triangle heading `desired + triSign * acos(dist / (2 * walkStep))` so one
            // step lands at distance `walkStep` from the target and the next straight step lands at 0.
            if (
              walkStep > tolerance * 1.4 &&
              dist < walkStep * 1.95 &&
              Math.abs(dist - walkStep) > tolerance
            ) {
              key('ArrowUp', false);
              const cosAlpha = Math.max(-1, Math.min(1, dist / (2 * walkStep)));
              offAxisAim = wrap(desired + triSign * Math.acos(cosAlpha));
              recordTrace(now, dt, dist, diff, 'tri-plan');
              continue;
            }
            recordTrace(now, dt, dist, diff, 'step');
            key('ArrowUp', true);
            pulseKeyCode = 'ArrowUp';
            continue;
          }

          // Cruise walking/running: hold ArrowUp and gently steer heading on-the-fly.
          const steerDeadband = Math.max(0.08, turnStep * 0.55);
          if (Math.abs(diff) > steerDeadband) {
            const leftIsPositive = !now.worldFlipped;
            const wantTurn =
              diff > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
            const otherTurn =
              wantTurn === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
            key(wantTurn, true);
            key(otherTurn, false);
          } else {
            key('ArrowLeft', false);
            key('ArrowRight', false);
          }
          key('ArrowUp', true);
          recordTrace(now, dt, dist, diff, 'walk');
        }
      } finally {
        releaseAll();
      }
    },
    {
      halfModulus: HALF_MODULUS,
      initialRoom,
      onSurface,
      surfaceModulus: SURFACE_MODULUS,
      targetX,
      targetZ,
      timeoutMs,
      tolerance,
      wantRun
    }
  );

  if (!outcome.ok) {
    throw new SteeringError(outcome.error);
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

  // Approach near the doorway first (generous tolerance so even 4–6 FPS catch-up steps arrive in
  // one pass), then align along the doorway's corridor (`|offAxis| <= 42`) and push straight into
  // the wall in-page on `rAF` until the Room changes.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await walkTo(page, approach.approachX, approach.approachZ, {
      run: attempt === 0,
      tolerance: 180
    });
    await ensureRunning(page, false);

    const push = await page.evaluate(
      async ({
        approachHeading,
        approachX,
        approachZ,
        plane,
        startRoom,
        wallX,
        wallZ
      }) => {
        const frame = document.querySelector<HTMLElement>('#frame')!;
        const read = () => {
          const d = frame.dataset;
          const roomText = d['room'] ?? '';
          return {
            benson: d['benson'] ?? '',
            elapsed: Number(d['elapsed'] ?? '0'),
            heading: Number(d['heading'] ?? '0'),
            room: roomText === '' ? null : Number(roomText),
            worldFlipped: d['worldFlipped'] === 'true',
            x: Number(d['x'] ?? '0'),
            z: Number(d['z'] ?? '0')
          };
        };
        const held = new Set<string>();
        const key = (code: string, down: boolean) => {
          if (down === held.has(code)) {
            return;
          }
          if (down) {
            held.add(code);
          } else {
            held.delete(code);
          }
          window.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code })
          );
        };
        const releaseAll = () => {
          for (const code of held) {
            key(code, false);
          }
        };
        // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
        const nextFrame = () =>
          new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
        const wrap = (angle: number) =>
          Math.atan2(Math.sin(angle), Math.cos(angle));

        const startState = read();
        const startElapsed = startState.elapsed;
        const wallDeadline = performance.now() + 30_000;
        let prev = startState;
        let walkStep = 60;
        let turnStep = 0.1;
        let pulseKeyCode: string | null = null;
        let turnLastSign = 0;
        let turnTol = 0.18;

        try {
          for (;;) {
            await nextFrame();
            if (pulseKeyCode !== null) {
              key(pulseKeyCode, false);
              pulseKeyCode = null;
            }
            const now = read();
            if (now.room !== startRoom) {
              return { kind: 'crossed' as const };
            }
            if (now.benson.includes('LOCKED')) {
              return { benson: now.benson, kind: 'locked' as const };
            }
            if (
              now.elapsed - startElapsed > 12 ||
              performance.now() > wallDeadline
            ) {
              return { kind: 'timeout' as const };
            }

            const moved = Math.hypot(now.x - prev.x, now.z - prev.z);
            const turned = Math.abs(wrap(now.heading - prev.heading));
            if (moved > 1) {
              walkStep = moved;
            }
            if (turned > 0.005) {
              turnStep = turned;
            }
            prev = now;

            // Signed lateral error along the wall from the doorway centre.
            const offAxis = plane === 'xy' ? wallX - now.x : wallZ - now.z;
            const absOff = Math.abs(offAxis);

            let wantHeading = approachHeading;
            if (absOff > 42) {
              // Steer diagonally into the doorway corridor: aim toward `(approachX, approachZ)`
              // if far, or pick an oblique angle whose lateral component equals `offAxis` so one
              // step lands inside `|offAxis| <= 42` even when `walkStep` is 250–400 units at 4–6 FPS.
              const dx = approachX - now.x;
              const dz = approachZ - now.z;
              const dist = Math.hypot(dx, dz);
              if (dist > walkStep * 0.9) {
                wantHeading = Math.atan2(-dx, -dz);
              } else {
                const sinTheta = Math.max(
                  -0.95,
                  Math.min(0.95, absOff / Math.max(walkStep, absOff + 1))
                );
                const cosTheta = Math.sqrt(1 - sinTheta * sinTheta);
                const stepDx =
                  plane === 'xy'
                    ? Math.sign(offAxis) * sinTheta
                    : Math.sign(wallX - now.x || approachX - wallX) * cosTheta;
                const stepDz =
                  plane === 'xy'
                    ? Math.sign(wallZ - now.z || approachZ - wallZ) * cosTheta
                    : Math.sign(offAxis) * sinTheta;
                wantHeading = Math.atan2(-stepDx, -stepDz);
              }
            }

            const err = wrap(wantHeading - now.heading);
            const effectiveTol = Math.max(turnTol, turnStep * 0.55);
            if (Math.abs(err) > effectiveTol) {
              key('ArrowUp', false);
              const sign = Math.sign(err);
              if (turnLastSign !== 0 && sign !== turnLastSign) {
                turnTol = Math.min(0.45, turnTol + 0.08);
              }
              turnLastSign = sign;
              const leftIsPositive = !now.worldFlipped;
              const wantTurn =
                err > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
              const otherTurn =
                wantTurn === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
              key(otherTurn, false);
              if (Math.abs(err) <= Math.max(0.4, turnStep * 1.6)) {
                key(wantTurn, true);
                pulseKeyCode = wantTurn;
              } else {
                key(wantTurn, true);
              }
              continue;
            }

            key('ArrowLeft', false);
            key('ArrowRight', false);
            turnLastSign = 0;
            turnTol = 0.18;
            key('ArrowUp', true);
            if (absOff > 42) {
              pulseKeyCode = 'ArrowUp';
            }
          }
        } finally {
          releaseAll();
        }
      },
      {
        approachHeading: approach.heading,
        approachX: approach.approachX,
        approachZ: approach.approachZ,
        plane: doorway.plane,
        startRoom: start.room,
        wallX: approach.wallX,
        wallZ: approach.wallZ
      }
    );

    if (push.kind === 'locked') {
      throw new Error(
        `doorway ${doorwayIndex} in Room ${start.room} reported locked ("${push.benson}")`
      );
    }
    if (push.kind === 'crossed') {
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
  initialPreviousRoom?: number,
  options?: {
    readonly allowHostile?: boolean;
    readonly allowWorldFlip?: boolean;
  }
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
    if (!options?.allowHostile && !options?.allowWorldFlip) {
      await assertNoHostile(page);
    }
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
