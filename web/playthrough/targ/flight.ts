import type { Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import {
  CELL_SIZE,
  COLONY_CRAFT_BOX_CENTRE,
  COLONY_CRAFT_PAD,
  COLONY_CRAFT_Y_TARGET,
  liftPadPosition,
  siteFiringPosition
} from './planner.ts';
import { readState, waitForSettled, type SafetyOverrides } from './session.ts';
import { surfaceDelta, turnTo } from './steering.ts';

/// Surface flight, landing on lift pads, and Colony Craft climb/landing/descent for Targ,
/// driven purely by player keyboard inputs (`Arrow*`, `Digit0`–`Digit9`, `Space`).
///
/// Key rules from `web/src/shell/input.ts` and `web/src/gameCore/index.ts`:
/// - `Digit1`..`Digit9` set throttle notches 1..9; `Digit0` sets notch 10; `Space` shuts throttle.
/// - `ArrowLeft` increases heading; `ArrowRight` decreases heading.
/// - `ArrowDown` pitches nose UP (positive pitch → climbs); `ArrowUp` pitches nose DOWN (dives).
/// - Safe landing requires `|descentRate| < 256` and `pitch > -PI/4`.
///
/// Every flight loop runs in-page on `requestAnimationFrame` (matching Damocles and Dion) so keys
/// release on the exact rendered frame without Playwright IPC lag. Because `FixedStepClock` can
/// catch up to 0.25 s (15 × 1/60 s steps) in one `rAF` on slow software-rendered CI runners, each
/// loop measures live per-frame `pitchStep` and `yawStep` from `#frame`, scales deadbands and
/// pulse thresholds dynamically, budgets timeouts in simulation `elapsed` time with a stall
/// detector and wall-clock backstop, and attaches a rolling trace to `SteeringError`.

const SURFACE_MODULUS = 16_777_216;
const HALF_MODULUS = SURFACE_MODULUS / 2;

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

interface DescentBand {
  readonly brakeDeadband?: number;
  readonly brakePitch?: number;
  readonly brakeSpeed?: number;
  readonly brakeThrottle?: number;
  readonly deadband: number;
  readonly minY: number;
  readonly pitch: number;
  readonly pullUpBelowPitch?: number;
  readonly throttle: number;
}

/// Shared altitude/speed descent schedule for both `landOnSurface` (from the Colony Craft) and
/// `flyToSurfacePoint`'s landing phase.
const DESCENT_BANDS: readonly DescentBand[] = [
  { deadband: 0.15, minY: 250_000, pitch: -1.3, throttle: 10 },
  { deadband: 0.15, minY: 60_000, pitch: -0.65, throttle: 8 },
  {
    brakeDeadband: 0.12,
    brakePitch: 0,
    brakeSpeed: 450,
    brakeThrottle: 4,
    deadband: 0.2,
    minY: 10_000,
    pitch: -0.35,
    pullUpBelowPitch: -0.5,
    throttle: 5
  },
  {
    brakeDeadband: 0.12,
    brakePitch: 0,
    brakeSpeed: 400,
    brakeThrottle: 4,
    deadband: 0.2,
    minY: 0,
    pitch: -0.25,
    pullUpBelowPitch: -0.45,
    throttle: 5
  }
];

export const setThrottle = async (page: Page, notch: number): Promise<void> => {
  const clamped = Math.max(0, Math.min(10, Math.round(notch)));
  const key = THROTTLE_KEYS[clamped]!;
  const state = await readState(page);
  if (state.throttle !== clamped) {
    await page.keyboard.press(key);
  }
};

type FlightOutcome =
  | { readonly error: string; readonly kind: 'fatal' }
  | { readonly error: string; readonly kind: 'steering' }
  | { readonly kind: 'ok' };

const unwrapOutcome = (outcome: FlightOutcome): void => {
  if (outcome.kind === 'fatal') {
    throw new Error(outcome.error);
  }
  if (outcome.kind === 'steering') {
    throw new SteeringError(outcome.error);
  }
};

/// Stop the craft completely (`Space`) and wait for speed to reach near zero.
export const stopCraft = async (
  page: Page,
  timeoutMs = 8000
): Promise<void> => {
  await page.evaluate(
    async ({ timeoutMs }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => ({
        elapsed: Number(frame.dataset['elapsed'] ?? '0'),
        speed: Number(frame.dataset['speed'] ?? '0'),
        throttle: Number(frame.dataset['throttle'] ?? '0')
      });
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const dispatch = (code: string, down: boolean) => {
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code })
        );
      };
      for (const arrow of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
        dispatch(arrow, false);
      }
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

      const startElapsed = read().elapsed;
      const simBudget = timeoutMs / 1000;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 3, 30_000);
      for (;;) {
        const now = read();
        if (Math.abs(now.speed) < 2) {
          return;
        }
        if (now.throttle !== 0) {
          dispatch('Space', true);
          dispatch('Space', false);
        }
        if (
          now.elapsed - startElapsed > simBudget ||
          performance.now() > wallDeadline
        ) {
          return;
        }
        await nextFrame();
      }
    },
    { timeoutMs }
  );
};

/// Gently land a flying craft onto Targ's surface without exceeding the crash descent threshold.
export const landOnSurface = async (
  page: Page,
  craftSlot: number,
  timeoutMs = 240_000,
  options?: SafetyOverrides
): Promise<void> => {
  const allowHostile = options?.allowHostile ?? false;
  const allowWorldFlip = options?.allowWorldFlip ?? false;
  const outcome: FlightOutcome = await page.evaluate(
    async ({
      allowHostile,
      allowWorldFlip,
      craftSlot,
      descentBands,
      throttleKeys,
      timeoutMs
    }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => {
        const d = frame.dataset;
        const craftText = d['craft'] ?? '';
        return {
          attacker: d['attacker'] === 'true',
          benson: d['benson'] ?? '',
          colonyCraft: d['colonyCraft'] === 'true',
          craft: craftText === '' ? null : Number(craftText),
          elapsed: Number(d['elapsed'] ?? '0'),
          mode: d['mode'] ?? 'grounded',
          pitch: Number(d['pitch'] ?? '0'),
          speed: Number(d['speed'] ?? '0'),
          throttle: Number(d['throttle'] ?? '0'),
          worldFlipped: d['worldFlipped'] === 'true',
          y: Number(d['y'] ?? '0')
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
        const name = code.startsWith('Digit') ? code.slice(5) : code;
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
      const setNotch = (current: number, notch: number) => {
        const clamped = Math.max(0, Math.min(10, Math.round(notch)));
        if (current !== clamped) {
          tap(throttleKeys[clamped]!);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

      const simBudget = timeoutMs / 1000;
      const stallSimBudget = 30;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 2, 300_000);
      const start = read();
      const startElapsed = start.elapsed;
      let prev = start;
      let pitchStep = 0.06;
      let bestY = start.y;
      let bestAtElapsed = startElapsed;
      let pulsePitchCode: string | null = null;
      const trace: string[] = [];

      try {
        for (;;) {
          await nextFrame();
          const wasPitchPulsed = pulsePitchCode !== null;
          if (pulsePitchCode !== null) {
            key(pulsePitchCode, false);
            pulsePitchCode = null;
          }
          const now = read();
          if (now.attacker && !allowHostile) {
            releaseAll();
            return {
              error: 'a hostile attacking craft spawned during the run',
              kind: 'fatal' as const
            };
          }
          if (now.worldFlipped && !allowWorldFlip) {
            releaseAll();
            return {
              error: 'entered Room 127 and flipped world controls unexpectedly',
              kind: 'fatal' as const
            };
          }
          if (now.craft !== craftSlot) {
            releaseAll();
            return {
              error: `craft ejection during flight: expected craft ${craftSlot}, now craft=${now.craft}, mode=${now.mode}, benson="${now.benson}"`,
              kind: 'fatal' as const
            };
          }

          const dt = Math.max(0, now.elapsed - prev.elapsed);
          const dPitch = Math.abs(now.pitch - prev.pitch);
          if (
            (held.has('ArrowDown') || held.has('ArrowUp') || wasPitchPulsed) &&
            dPitch > 0.005
          ) {
            pitchStep = dPitch;
          }
          prev = now;

          if (trace.length >= 10) {
            trace.shift();
          }
          trace.push(
            `t=${(now.elapsed - startElapsed).toFixed(1)}s dt=${Math.round(dt * 1000)}ms y=${Math.round(now.y)} p=${now.pitch.toFixed(2)} spd=${Math.round(now.speed)} pStep=${pitchStep.toFixed(2)}`
          );

          if (now.mode === 'grounded' && !now.colonyCraft) {
            releaseAll();
            setNotch(now.throttle, 0);
            return { kind: 'ok' as const };
          }

          if (now.y < bestY - 500) {
            bestY = now.y;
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
              error: `landOnSurface ${reason} at y=${Math.round(now.y)}, mode=${now.mode} (sim=${simElapsed.toFixed(1)}s, trace: ${trace.slice(-6).join(' | ')})`,
              kind: 'steering' as const
            };
          }

          const band =
            descentBands.find(b => now.y > b.minY) ?? descentBands.at(-1)!;
          const braking =
            band.brakeSpeed !== undefined &&
            Math.abs(now.speed) > band.brakeSpeed;
          const allowHold =
            band.pullUpBelowPitch === undefined
              ? true
              : now.pitch < band.pullUpBelowPitch;
          const baseDeadband = braking
            ? (band.brakeDeadband ?? band.deadband)
            : band.deadband;
          const targetPitch = braking
            ? (band.brakePitch ?? band.pitch)
            : band.pitch;
          const throttle = braking
            ? (band.brakeThrottle ?? band.throttle)
            : band.throttle;

          setNotch(now.throttle, throttle);
          const wrongSign =
            (targetPitch < -0.05 && now.pitch >= -0.02) ||
            (targetPitch > 0.05 && now.pitch <= 0.02);
          const deadband = wrongSign
            ? 0.05
            : Math.max(baseDeadband, pitchStep * 0.6);
          const diff = targetPitch - now.pitch;
          if (Math.abs(diff) <= deadband) {
            key('ArrowDown', false);
            key('ArrowUp', false);
          } else {
            const want = diff > 0 ? 'ArrowDown' : 'ArrowUp';
            const other = diff > 0 ? 'ArrowUp' : 'ArrowDown';
            key(other, false);
            if (
              !allowHold ||
              Math.abs(diff) < Math.max(0.35, pitchStep * 1.5)
            ) {
              key(want, true);
              pulsePitchCode = want;
            } else {
              key(want, true);
            }
          }
        }
      } finally {
        releaseAll();
      }
    },
    {
      allowHostile,
      allowWorldFlip,
      craftSlot,
      descentBands: DESCENT_BANDS,
      throttleKeys: THROTTLE_KEYS,
      timeoutMs
    }
  );

  unwrapOutcome(outcome);
};

/// Fly to surface coordinates `(targetX, targetZ)` (cruising airborne for longer hops, then landing
/// cleanly and taxiing onto the exact target point such as a lift pad).
export const flyToSurfacePoint = async (
  page: Page,
  targetX: number,
  targetZ: number,
  options?: SafetyOverrides & {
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
  const allowHostile = options?.allowHostile ?? false;
  const allowWorldFlip = options?.allowWorldFlip ?? false;

  const outcome: FlightOutcome = await page.evaluate(
    async ({
      allowHostile,
      allowWorldFlip,
      craftSlot,
      descentBands,
      halfModulus,
      surfaceModulus,
      targetX,
      targetZ,
      throttleKeys,
      timeoutMs,
      tolerance,
      wantAirborne
    }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => {
        const d = frame.dataset;
        const craftText = d['craft'] ?? '';
        return {
          attacker: d['attacker'] === 'true',
          benson: d['benson'] ?? '',
          colonyCraft: d['colonyCraft'] === 'true',
          craft: craftText === '' ? null : Number(craftText),
          elapsed: Number(d['elapsed'] ?? '0'),
          heading: Number(d['heading'] ?? '0'),
          mode: d['mode'] ?? 'grounded',
          pitch: Number(d['pitch'] ?? '0'),
          poweramp: d['poweramp'] === 'true',
          speed: Number(d['speed'] ?? '0'),
          throttle: Number(d['throttle'] ?? '0'),
          worldFlipped: d['worldFlipped'] === 'true',
          x: Number(d['x'] ?? '0'),
          y: Number(d['y'] ?? '0'),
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
        const name = code.startsWith('Digit') ? code.slice(5) : code;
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
      const setNotch = (current: number, notch: number) => {
        const clamped = Math.max(0, Math.min(10, Math.round(notch)));
        if (current !== clamped) {
          tap(throttleKeys[clamped]!);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const wrap = (angle: number) =>
        Math.atan2(Math.sin(angle), Math.cos(angle));
      const delta = (from: number, to: number) => {
        let d = (to - from) % surfaceModulus;
        if (d > halfModulus) {
          d -= surfaceModulus;
        } else if (d < -halfModulus) {
          d += surfaceModulus;
        }
        return d;
      };

      const simBudget = timeoutMs / 1000;
      const stallSimBudget = 35;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 2, 300_000);
      const startState = read();
      const startElapsed = startState.elapsed;
      let prev = startState;
      let phase: 'cruise' | 'land' | 'taxi' = wantAirborne ? 'cruise' : 'taxi';
      let pitchStep = 0.06;
      let yawStep = 0.1;
      let bestMetric = Infinity;
      let bestAtElapsed = startElapsed;
      let pulsePitchCode: string | null = null;
      let pulseTurnCode: string | null = null;
      let settleTurnFrames = 0;
      let brakingToStop = false;
      const trace: string[] = [];

      const applyTurn = (
        currentHeading: number,
        desiredHeading: number,
        baseDeadband: number,
        basePulseBelow: number,
        settleFrames: number,
        worldFlipped = false
      ) => {
        const deadband = Math.max(baseDeadband, yawStep * 0.6);
        const pulseBelow = Math.max(basePulseBelow, yawStep * 1.6);
        const diff = wrap(desiredHeading - currentHeading);
        if (Math.abs(diff) <= deadband) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          return;
        }
        if (settleTurnFrames > 0) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          settleTurnFrames -= 1;
          return;
        }
        const leftIsPositive = !worldFlipped;
        const want = diff > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
        const other = want === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
        key(other, false);
        if (Math.abs(diff) < pulseBelow) {
          key(want, true);
          pulseTurnCode = want;
          settleTurnFrames = settleFrames;
        } else {
          key(want, true);
        }
      };

      const applyPitch = (
        currentPitch: number,
        targetPitch: number,
        allowHold: boolean,
        baseDeadband: number
      ) => {
        const wrongSign =
          (targetPitch < -0.05 && currentPitch >= -0.02) ||
          (targetPitch > 0.05 && currentPitch <= 0.02);
        const deadband = wrongSign
          ? Math.min(baseDeadband, 0.05)
          : Math.max(baseDeadband, pitchStep * 0.6);
        const diff = targetPitch - currentPitch;
        if (Math.abs(diff) <= deadband) {
          key('ArrowDown', false);
          key('ArrowUp', false);
          return;
        }
        const want = diff > 0 ? 'ArrowDown' : 'ArrowUp';
        const other = diff > 0 ? 'ArrowUp' : 'ArrowDown';
        key(other, false);
        if (!allowHold || Math.abs(diff) < Math.max(0.35, pitchStep * 1.5)) {
          key(want, true);
          pulsePitchCode = want;
        } else {
          key(want, true);
        }
      };

      try {
        for (;;) {
          await nextFrame();
          const now = read();
          if (now.attacker && !allowHostile) {
            releaseAll();
            return {
              error: 'a hostile attacking craft spawned during the run',
              kind: 'fatal' as const
            };
          }
          if (now.worldFlipped && !allowWorldFlip) {
            releaseAll();
            return {
              error: 'entered Room 127 and flipped world controls unexpectedly',
              kind: 'fatal' as const
            };
          }
          if (now.craft !== craftSlot) {
            releaseAll();
            return {
              error: `craft ejection during flight: expected craft ${craftSlot}, now craft=${now.craft}, mode=${now.mode}, benson="${now.benson}"`,
              kind: 'fatal' as const
            };
          }

          const dt = Math.max(0, now.elapsed - prev.elapsed);
          // A render between simulation steps neither samples a pulse nor counts
          // as a settling frame. Keep the wall timeout live if play stops.
          if (dt === 0 && performance.now() <= wallDeadline) {
            continue;
          }
          const wasPitchPulsed = pulsePitchCode !== null;
          if (pulsePitchCode !== null) {
            key(pulsePitchCode, false);
            pulsePitchCode = null;
          }
          const wasTurnPulsed = pulseTurnCode !== null;
          if (pulseTurnCode !== null) {
            key(pulseTurnCode, false);
            pulseTurnCode = null;
          }
          const dPitch = Math.abs(now.pitch - prev.pitch);
          const dYaw = Math.abs(wrap(now.heading - prev.heading));
          if (
            (held.has('ArrowDown') || held.has('ArrowUp') || wasPitchPulsed) &&
            dPitch > 0.005
          ) {
            pitchStep = dPitch;
          }
          if (
            (held.has('ArrowLeft') ||
              held.has('ArrowRight') ||
              wasTurnPulsed) &&
            dYaw > 0.005
          ) {
            yawStep = dYaw;
          }
          prev = now;

          const dx = delta(now.x, targetX);
          const dz = delta(now.z, targetZ);
          const dist = Math.hypot(dx, dz);
          const desiredHeading = Math.atan2(-dx, -dz);
          const headingErr = Math.abs(wrap(desiredHeading - now.heading));

          if (trace.length >= 10) {
            trace.shift();
          }
          trace.push(
            `t=${(now.elapsed - startElapsed).toFixed(1)}s dt=${Math.round(dt * 1000)}ms ${phase} d=${Math.round(dist)} y=${Math.round(now.y)} err=${headingErr.toFixed(2)} p=${now.pitch.toFixed(2)} spd=${Math.round(now.speed)}`
          );

          const metric = phase === 'land' ? now.y : dist;
          const progressThreshold =
            phase === 'land' ? 500 : Math.min(100, tolerance * 0.4);
          if (metric < bestMetric - progressThreshold) {
            bestMetric = metric;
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
            setNotch(now.throttle, 0);
            return {
              error: `flyToSurfacePoint(${targetX}, ${targetZ}) ${reason} at (${Math.round(now.x)}, ${Math.round(now.z)}, y=${Math.round(now.y)}) (phase=${phase}, d=${Math.round(dist)}, sim=${simElapsed.toFixed(1)}s, trace: ${trace.slice(-6).join(' | ')})`,
              kind: 'steering' as const
            };
          }

          if (phase === 'cruise') {
            if (dist < 14_000) {
              phase = 'land';
              key('ArrowUp', false);
              key('ArrowDown', false);
              bestMetric = now.y;
              bestAtElapsed = now.elapsed;
              continue;
            }
            const levelUpper = Math.max(0.24, pitchStep * 1.1);
            const climbingOrLevelling =
              now.y < 3500 || now.pitch < 0 || now.pitch > levelUpper;
            const notch = climbingOrLevelling
              ? now.poweramp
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
            setNotch(now.throttle, notch);
            applyTurn(
              now.heading,
              desiredHeading,
              0.12,
              0.5,
              0,
              now.worldFlipped
            );
            if (now.mode === 'flying' || Math.abs(now.speed) >= 130) {
              const wantPitch = now.y < 3500 ? 0.14 : 0.08;
              if (wantPitch >= now.pitch || Math.abs(now.speed) <= 500) {
                applyPitch(now.pitch, wantPitch, false, 0.05);
              }
            }
            continue;
          }

          if (phase === 'land') {
            if (now.mode === 'grounded' && !now.colonyCraft) {
              phase = 'taxi';
              key('ArrowUp', false);
              key('ArrowDown', false);
              bestMetric = dist;
              bestAtElapsed = now.elapsed;
              continue;
            }
            const band =
              descentBands.find(b => now.y > b.minY) ?? descentBands.at(-1)!;
            const braking =
              band.brakeSpeed !== undefined &&
              Math.abs(now.speed) > band.brakeSpeed;
            const allowHold =
              band.pullUpBelowPitch === undefined
                ? true
                : now.pitch < band.pullUpBelowPitch;
            const baseDeadband = braking
              ? (band.brakeDeadband ?? band.deadband)
              : band.deadband;
            const targetPitch = braking
              ? (band.brakePitch ?? band.pitch)
              : band.pitch;
            const throttle = braking
              ? (band.brakeThrottle ?? band.throttle)
              : band.throttle;
            setNotch(now.throttle, throttle);
            applyTurn(
              now.heading,
              desiredHeading,
              0.08,
              0.45,
              0,
              now.worldFlipped
            );
            applyPitch(now.pitch, targetPitch, allowHold, baseDeadband);
            continue;
          }

          // `phase === 'taxi'`: grounded final approach onto exact target point.
          if (brakingToStop) {
            releaseAll();
            setNotch(now.throttle, 0);
            if (Math.abs(now.speed) < 2) {
              if (dist <= tolerance) {
                return { kind: 'ok' as const };
              }
              brakingToStop = false;
            }
            continue;
          }

          if (dist <= tolerance) {
            releaseAll();
            setNotch(now.throttle, 0);
            if (Math.abs(now.speed) < 2) {
              return { kind: 'ok' as const };
            }
            brakingToStop = true;
            continue;
          }

          const stopTurnThreshold = Math.max(0.65, yawStep * 1.15);
          if (headingErr > stopTurnThreshold) {
            setNotch(now.throttle, 0);
            applyTurn(
              now.heading,
              desiredHeading,
              0.3,
              0.9,
              1,
              now.worldFlipped
            );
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
          setNotch(now.throttle, notch);
          applyTurn(
            now.heading,
            desiredHeading,
            0.18,
            0.7,
            0,
            now.worldFlipped
          );
        }
      } finally {
        releaseAll();
        const end = read();
        setNotch(end.throttle, 0);
      }
    },
    {
      allowHostile,
      allowWorldFlip,
      craftSlot,
      descentBands: DESCENT_BANDS,
      halfModulus: HALF_MODULUS,
      surfaceModulus: SURFACE_MODULUS,
      targetX,
      targetZ,
      throttleKeys: THROTTLE_KEYS,
      timeoutMs,
      tolerance,
      wantAirborne
    }
  );

  unwrapOutcome(outcome);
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
  timeoutMs = 360_000,
  options?: SafetyOverrides
): Promise<void> => {
  await waitForSettled(page);
  const start = await readState(page);
  if (start.craft === null) {
    throw new SteeringError('flyToColonyCraft called while on foot');
  }
  const craftSlot = start.craft;
  const allowHostile = options?.allowHostile ?? false;
  const allowWorldFlip = options?.allowWorldFlip ?? false;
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
        allowHostile,
        allowWorldFlip,
        timeoutMs: Math.max(timeoutMs, 240_000),
        tolerance: 8000
      }
    );
  }

  const outcome: FlightOutcome = await page.evaluate(
    async ({
      allowHostile,
      allowWorldFlip,
      colonyPad,
      colonyYTarget,
      craftSlot,
      halfModulus,
      surfaceModulus,
      throttleKeys,
      timeoutMs
    }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => {
        const d = frame.dataset;
        const craftText = d['craft'] ?? '';
        return {
          attacker: d['attacker'] === 'true',
          benson: d['benson'] ?? '',
          colonyCraft: d['colonyCraft'] === 'true',
          craft: craftText === '' ? null : Number(craftText),
          elapsed: Number(d['elapsed'] ?? '0'),
          heading: Number(d['heading'] ?? '0'),
          mode: d['mode'] ?? 'grounded',
          pitch: Number(d['pitch'] ?? '0'),
          poweramp: d['poweramp'] === 'true',
          speed: Number(d['speed'] ?? '0'),
          throttle: Number(d['throttle'] ?? '0'),
          worldFlipped: d['worldFlipped'] === 'true',
          x: Number(d['x'] ?? '0'),
          y: Number(d['y'] ?? '0'),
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
        const name = code.startsWith('Digit') ? code.slice(5) : code;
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
      const setNotch = (current: number, notch: number) => {
        const clamped = Math.max(0, Math.min(10, Math.round(notch)));
        if (current !== clamped) {
          tap(throttleKeys[clamped]!);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const wrap = (angle: number) =>
        Math.atan2(Math.sin(angle), Math.cos(angle));
      const delta = (from: number, to: number) => {
        let d = (to - from) % surfaceModulus;
        if (d > halfModulus) {
          d -= surfaceModulus;
        } else if (d < -halfModulus) {
          d += surfaceModulus;
        }
        return d;
      };

      const simBudget = timeoutMs / 1000;
      const stallSimBudget = 45;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 2, 480_000);
      const startState = read();
      const startElapsed = startState.elapsed;
      let prev = startState;
      let pitchStep = 0.06;
      let yawStep = 0.1;
      let pulsePitchCode: string | null = null;
      let pulseTurnCode: string | null = null;
      let settleTurnFrames = 0;
      let brakingOnDeck = false;
      let deckTaxiing = false;
      let bestProgress = Infinity;
      let bestAtElapsed = startElapsed;
      const trace: string[] = [];

      const applyTurn = (
        currentHeading: number,
        desiredHeading: number,
        baseDeadband: number,
        basePulseBelow: number,
        settleFrames: number,
        worldFlipped = false
      ) => {
        const deadband = Math.max(baseDeadband, yawStep * 0.6);
        const pulseBelow = Math.max(basePulseBelow, yawStep * 1.6);
        const diff = wrap(desiredHeading - currentHeading);
        if (Math.abs(diff) <= deadband) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          return;
        }
        if (settleTurnFrames > 0) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          settleTurnFrames -= 1;
          return;
        }
        const leftIsPositive = !worldFlipped;
        const want = diff > 0 === leftIsPositive ? 'ArrowLeft' : 'ArrowRight';
        const other = want === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft';
        key(other, false);
        if (Math.abs(diff) < pulseBelow) {
          key(want, true);
          pulseTurnCode = want;
          settleTurnFrames = settleFrames;
        } else {
          key(want, true);
        }
      };

      const applyPitch = (
        currentPitch: number,
        targetPitch: number,
        allowHold: boolean,
        baseDeadband: number
      ) => {
        const wrongSign =
          (targetPitch < -0.05 && currentPitch >= -0.02) ||
          (targetPitch > 0.05 && currentPitch <= 0.02);
        const deadband = wrongSign
          ? Math.min(baseDeadband, 0.05)
          : Math.max(baseDeadband, pitchStep * 0.6);
        const diff = targetPitch - currentPitch;
        if (Math.abs(diff) <= deadband) {
          key('ArrowDown', false);
          key('ArrowUp', false);
          return;
        }
        const want = diff > 0 ? 'ArrowDown' : 'ArrowUp';
        const other = diff > 0 ? 'ArrowUp' : 'ArrowDown';
        key(other, false);
        if (!allowHold || Math.abs(diff) < Math.max(0.35, pitchStep * 1.5)) {
          key(want, true);
          pulsePitchCode = want;
        } else {
          key(want, true);
        }
      };

      try {
        for (;;) {
          await nextFrame();
          const now = read();
          if (now.attacker && !allowHostile) {
            releaseAll();
            return {
              error: 'a hostile attacking craft spawned during the run',
              kind: 'fatal' as const
            };
          }
          if (now.worldFlipped && !allowWorldFlip) {
            releaseAll();
            return {
              error: 'entered Room 127 and flipped world controls unexpectedly',
              kind: 'fatal' as const
            };
          }
          if (now.craft !== craftSlot) {
            releaseAll();
            return {
              error: `craft ejection during flight: expected craft ${craftSlot}, now craft=${now.craft}, mode=${now.mode}, benson="${now.benson}"`,
              kind: 'fatal' as const
            };
          }

          const dt = Math.max(0, now.elapsed - prev.elapsed);
          // A render between simulation steps neither samples a pulse nor counts
          // as a settling frame. Keep the wall timeout live if play stops.
          if (dt === 0 && performance.now() <= wallDeadline) {
            continue;
          }
          const wasPitchPulsed = pulsePitchCode !== null;
          if (pulsePitchCode !== null) {
            key(pulsePitchCode, false);
            pulsePitchCode = null;
          }
          const wasTurnPulsed = pulseTurnCode !== null;
          if (pulseTurnCode !== null) {
            key(pulseTurnCode, false);
            pulseTurnCode = null;
          }
          const dPitch = Math.abs(now.pitch - prev.pitch);
          const dYaw = Math.abs(wrap(now.heading - prev.heading));
          if (
            (held.has('ArrowDown') || held.has('ArrowUp') || wasPitchPulsed) &&
            dPitch > 0.005
          ) {
            pitchStep = dPitch;
          }
          if (
            (held.has('ArrowLeft') ||
              held.has('ArrowRight') ||
              wasTurnPulsed) &&
            dYaw > 0.005
          ) {
            yawStep = dYaw;
          }
          prev = now;

          const dx = delta(now.x, colonyPad);
          const dz = delta(now.z, colonyPad);
          const horizDist = Math.hypot(dx, dz);
          const dy = colonyYTarget - now.y;
          const dist3d = Math.hypot(horizDist, dy);
          const desiredHeading = Math.atan2(-dx, -dz);
          const headingErr = Math.abs(wrap(desiredHeading - now.heading));

          if (trace.length >= 10) {
            trace.shift();
          }
          trace.push(
            `t=${(now.elapsed - startElapsed).toFixed(1)}s dt=${Math.round(dt * 1000)}ms ${deckTaxiing ? 'deck' : 'climb'} h=${Math.round(horizDist)} dy=${Math.round(dy)} err=${headingErr.toFixed(2)} p=${now.pitch.toFixed(2)} spd=${Math.round(now.speed)} cc=${now.colonyCraft ? 1 : 0}`
          );

          if (dist3d < bestProgress - 100) {
            bestProgress = dist3d;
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
            setNotch(now.throttle, 0);
            return {
              error: `flyToColonyCraft ${reason} at (${Math.round(now.x)}, ${Math.round(now.y)}, ${Math.round(now.z)}), colonyCraft=${now.colonyCraft} (h=${Math.round(horizDist)}, dy=${Math.round(dy)}, sim=${simElapsed.toFixed(1)}s, trace: ${trace.slice(-6).join(' | ')})`,
              kind: 'steering' as const
            };
          }

          // Grounded on the Colony Craft deck: brake to a stop, then taxi onto the lift pad.
          if (now.colonyCraft && now.mode === 'grounded') {
            key('ArrowUp', false);
            key('ArrowDown', false);
            if (!deckTaxiing) {
              releaseAll();
              setNotch(now.throttle, 0);
              if (Math.abs(now.speed) < 2) {
                deckTaxiing = true;
                bestProgress = horizDist;
                bestAtElapsed = now.elapsed;
              }
              continue;
            }
            if (brakingOnDeck) {
              releaseAll();
              setNotch(now.throttle, 0);
              if (Math.abs(now.speed) < 2) {
                if (horizDist <= 200) {
                  return { kind: 'ok' as const };
                }
                brakingOnDeck = false;
              }
              continue;
            }
            if (horizDist <= 200) {
              releaseAll();
              setNotch(now.throttle, 0);
              if (Math.abs(now.speed) < 2) {
                return { kind: 'ok' as const };
              }
              brakingOnDeck = true;
              continue;
            }
            const stopTurnThreshold = Math.max(0.65, yawStep * 1.15);
            if (headingErr > stopTurnThreshold) {
              setNotch(now.throttle, 0);
              applyTurn(
                now.heading,
                desiredHeading,
                0.28,
                0.9,
                1,
                now.worldFlipped
              );
              continue;
            }
            setNotch(now.throttle, horizDist > 600 ? 2 : 1);
            applyTurn(
              now.heading,
              desiredHeading,
              0.18,
              0.7,
              0,
              now.worldFlipped
            );
            continue;
          }

          // If momentum carried us off the deck edge while braking/taxiing, resume airborne approach.
          if (deckTaxiing || brakingOnDeck) {
            deckTaxiing = false;
            brakingOnDeck = false;
            bestProgress = dist3d;
            bestAtElapsed = now.elapsed;
          }

          // Steer horizontally toward the Colony Craft pad centre whenever we drift away.
          if (horizDist > 400) {
            applyTurn(
              now.heading,
              desiredHeading,
              0.28,
              0.9,
              headingErr > 0.85 ? 1 : 0,
              now.worldFlipped
            );
          } else {
            key('ArrowLeft', false);
            key('ArrowRight', false);
          }

          // Altitude profile: pitch steeply up at moderate throttle BEFORE ramping to notch 10 so
          // we climb almost vertically over 08-08 instead of rocketing sideways while nose-level.
          // Near deck altitude, allow brisk horizontal recovery if drifted far, slowing to notch 4
          // as we enter the 24,576-wide deck box.
          let notch: number;
          let desiredPitch: number;
          if (dy > 250_000) {
            desiredPitch = 1.45;
            notch = now.pitch < 1.15 ? (now.poweramp ? 5 : 6) : 10;
          } else if (dy > 40_000) {
            desiredPitch = 1.35;
            notch = now.pitch < 1.0 ? 5 : 8;
          } else if (dy > 4000) {
            desiredPitch = 0.45;
            notch = 5;
          } else if (dy < -4000) {
            desiredPitch = -0.35;
            notch = 5;
          } else {
            notch =
              headingErr > Math.max(0.65, yawStep * 1.1)
                ? 4
                : horizDist > 120_000
                  ? 9
                  : horizDist > 30_000
                    ? 7
                    : horizDist > 8000
                      ? 5
                      : 4;
            desiredPitch =
              dy > 400 && now.pitch <= 0.02
                ? Math.max(0.2, pitchStep * 0.7)
                : dy < -400 && now.pitch >= -0.02
                  ? -Math.max(0.2, pitchStep * 0.7)
                  : Math.max(-0.18, Math.min(0.18, dy / 10_000));
          }
          setNotch(now.throttle, notch);
          applyPitch(now.pitch, desiredPitch, Math.abs(dy) > 40_000, 0.05);
        }
      } finally {
        releaseAll();
        const end = read();
        setNotch(end.throttle, 0);
      }
    },
    {
      allowHostile,
      allowWorldFlip,
      colonyPad: COLONY_CRAFT_PAD,
      colonyYTarget: COLONY_CRAFT_Y_TARGET,
      craftSlot,
      halfModulus: HALF_MODULUS,
      surfaceModulus: SURFACE_MODULUS,
      throttleKeys: THROTTLE_KEYS,
      timeoutMs
    }
  );

  unwrapOutcome(outcome);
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

  const outcome: FlightOutcome = await page.evaluate(
    async ({ craftSlot, throttleKeys, timeoutMs }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => {
        const d = frame.dataset;
        const craftText = d['craft'] ?? '';
        return {
          attacker: d['attacker'] === 'true',
          benson: d['benson'] ?? '',
          colonyCraft: d['colonyCraft'] === 'true',
          craft: craftText === '' ? null : Number(craftText),
          elapsed: Number(d['elapsed'] ?? '0'),
          mode: d['mode'] ?? 'grounded',
          throttle: Number(d['throttle'] ?? '0'),
          worldFlipped: d['worldFlipped'] === 'true'
        };
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const tap = (code: string) => {
        const name = code.startsWith('Digit') ? code.slice(5) : code;
        window.dispatchEvent(new KeyboardEvent('keydown', { code, key: name }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code, key: name }));
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

      const startElapsed = read().elapsed;
      const simBudget = timeoutMs / 1000;
      const wallDeadline = performance.now() + Math.max(timeoutMs * 2, 180_000);
      for (;;) {
        const now = read();
        if (now.attacker) {
          return {
            error: 'a hostile attacking craft spawned during the run',
            kind: 'fatal' as const
          };
        }
        if (now.worldFlipped) {
          return {
            error: 'entered Room 127 and flipped world controls unexpectedly',
            kind: 'fatal' as const
          };
        }
        if (now.craft !== craftSlot) {
          return {
            error: `craft ejection during flight: expected craft ${craftSlot}, now craft=${now.craft}, mode=${now.mode}, benson="${now.benson}"`,
            kind: 'fatal' as const
          };
        }
        if (!now.colonyCraft && now.mode === 'flying') {
          return { kind: 'ok' as const };
        }
        if (now.throttle !== 6) {
          tap(throttleKeys[6]!);
        }
        if (
          now.elapsed - startElapsed > simBudget ||
          performance.now() > wallDeadline
        ) {
          return {
            error: `leaveColonyCraftToSurface timed out before leaving deck (colonyCraft=${now.colonyCraft}, mode=${now.mode})`,
            kind: 'steering' as const
          };
        }
        await nextFrame();
      }
    },
    { craftSlot, throttleKeys: THROTTLE_KEYS, timeoutMs }
  );

  unwrapOutcome(outcome);
  await landOnSurface(page, craftSlot, timeoutMs);
};

/// Taxi a craft inside surface cell `(cellX, cellZ)` just south of its site hit band
/// (`[28672, 36864)`), face north (`heading = 0`, `-Z`), and fire (`KeyF`) so the shot lands inside
/// the cell's site window while `requiresPlayerCell` is satisfied.
export const shootSurfaceSite = async (
  page: Page,
  cellX: number,
  cellZ: number,
  options?: SafetyOverrides & {
    readonly timeoutMs?: number;
  }
): Promise<void> => {
  const target = siteFiringPosition(cellX, cellZ);
  await flyToSurfacePoint(page, target.x, target.z, {
    airborneHop: false,
    allowHostile: options?.allowHostile ?? false,
    allowWorldFlip: options?.allowWorldFlip ?? false,
    timeoutMs: options?.timeoutMs ?? 180_000,
    tolerance: 600
  });
  await turnTo(page, 0, 0.08);
  await page.keyboard.press('KeyF');
};
