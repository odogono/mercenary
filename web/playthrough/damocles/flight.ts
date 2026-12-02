import type { Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { SURFACE_UNITS } from './steering.ts';

/// Flying a Damocles craft to a point on the Body and setting it down there, by the throttle
/// digits, the stick and Space, from what `#frame` publishes.
///
/// What the steering relies on was measured, not assumed: aboard, a throttle digit sets the
/// speed at once and each digit roughly doubles it (9 cruises at about 2.6 million units a
/// second); Space stops the craft where it is and it hovers; Down raises the nose and Up lowers
/// it, and the pitch holds when released; Right banks right, and the bank turns the heading
/// while it lasts; any touch of the ground is a landing that puts the player on foot.

export interface FlightOptions {
  /// Take bearings the short way round the wrapping surface, as a player would (the default),
  /// or never cross the seam, keeping to the unwrapped coordinates the Catalogue places
  /// Instances at.
  readonly crossSeam?: boolean;
  /// Height to cruise at, in world units. The craft is faster the higher it flies, and reaches
  /// its top speed only above about 2.6 million (measured).
  readonly cruise?: number;
  /// Accept a touchdown anywhere on the way, short of the point: for a landing that needs only
  /// solid ground on the Body, not a door.
  readonly landAnywhere?: boolean;
  /// How close above the point counts as arrived before the descent.
  readonly radius?: number;
  readonly timeoutSeconds?: number;
}

/// Fly from wherever the craft is, aboard, to `to`, and land there. Resolves on foot.
export const flyTo = async (
  page: Page,
  to: Point,
  name: string,
  options: FlightOptions = {}
): Promise<void> => {
  const outcome = await page.evaluate(
    async ({ name, options, surface, to }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const read = () => ({
        aboard: (frame.dataset['occupancy'] ?? '') !== '',
        heading: Number(frame.dataset['heading']),
        pitch: Number(frame.dataset['pitch']),
        roll: Number(frame.dataset['roll']),
        x: Number(frame.dataset['x']),
        y: Number(frame.dataset['y']),
        z: Number(frame.dataset['z'])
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
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const wrapAngle = (angle: number) =>
        Math.atan2(Math.sin(angle), Math.cos(angle));
      const wrapUnits = (delta: number) =>
        options.crossSeam === false
          ? delta
          : ((((delta + surface / 2) % surface) + surface) % surface) -
            surface / 2;
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const clamp = (value: number, limit: number) =>
        Math.max(-limit, Math.min(limit, value));
      // Hold one of a pair of keys to bring a value to a target, or neither once within reach.
      const towards = (
        value: number,
        target: number,
        tolerance: number,
        raise: string,
        lower: string
      ) => {
        key(raise, value < target - tolerance);
        key(lower, value > target + tolerance);
      };

      const cruise = options.cruise ?? 3_000_000;
      const radius = options.radius ?? 500;
      const deadline =
        performance.now() + (options.timeoutSeconds ?? 300) * 1000;
      let setting = -1;
      let sampledAt = 0;
      const trace: string[] = [];
      let phase: 'climb-out' | 'cruise' | 'descend' | 'nose-down' = 'cruise';
      let descendLowY = Infinity;
      let descendProgressAt = 0;
      let climbTargetY = 0;
      let prevPitchError = 0;
      let prevPitch: number | null = null;
      let pitchKeyHeld = false;
      let pitchStep = 0.05;
      const throttle = (digit: number) => {
        if (digit !== setting) {
          tap(digit === 0 ? 'Space' : `Digit${digit}`);
          setting = digit;
        }
      };
      if (!read().aboard) {
        return { error: 'not aboard a craft' };
      }
      for (;;) {
        await nextFrame();
        const now = read();
        if (pitchKeyHeld && prevPitch !== null) {
          const moved = Math.abs(wrapAngle(now.pitch - prevPitch));
          if (moved > 0.01) {
            pitchStep = Math.min(0.35, Math.max(0.05, pitchStep * 0.8, moved));
          }
        }
        prevPitch = now.pitch;
        if (!now.aboard) {
          releaseAll();
          return {
            landed: {
              off: Math.hypot(wrapUnits(to.x - now.x), wrapUnits(to.z - now.z)),
              x: now.x,
              z: now.z
            }
          };
        }
        if (performance.now() > deadline) {
          releaseAll();
          return {
            at: now,
            error: `timed out flying to ${name} in phase ${phase}; last: ${trace.slice(-8).join(' | ')}`
          };
        }
        const dx = wrapUnits(to.x - now.x);
        const dz = wrapUnits(to.z - now.z);
        const distance = Math.hypot(dx, dz);
        if (phase === 'cruise') {
          // High up, a wider arrival radius starts the vertical drop at once; low down, aim
          // tightly over the open ground at the target before the final descent.
          const arriveRadius = now.y > 40_000 ? Math.max(radius, 4000) : radius;
          if (distance < arriveRadius) {
            throttle(0);
            key('ArrowLeft', false);
            key('ArrowRight', false);
            key('ArrowDown', false);
            key('ArrowUp', false);
            pitchKeyHeld = false;
            prevPitchError = 0;
            phase = 'nose-down';
            continue;
          }
          // Low on the approach, so the vertical descent has little height to drift over.
          const height =
            distance < 150_000
              ? 15_000
              : distance < 1_500_000
                ? 40_000
                : cruise;
          // Level to climb or sink towards the height, gentler near the ground so a slow runner's
          // multi-step frame never dives into the surface short of the target. Scale the deadband
          // above half the measured per-frame pitch step (2 * tol > step) so pitch never oscillates
          // across the target on low-fps runners.
          const desiredPitch = clamp((height - now.y) / 200_000, 0.5);
          const pitchTolerance = Math.max(0.05, pitchStep * 0.65);
          towards(
            now.pitch,
            now.y < 80_000 ? Math.max(-0.25, desiredPitch) : desiredPitch,
            pitchTolerance,
            'ArrowDown',
            'ArrowUp'
          );
          pitchKeyHeld = held.has('ArrowDown') || held.has('ArrowUp');
          // Keep throttle at zero until the nose rises out of a vertical dive (e.g. right after
          // re-entering cruise from descend) so forward thrust never drives the craft into the
          // ground while still pitched nose-down.
          const pullingOut =
            now.pitch < -0.6 || (now.y < 80_000 && now.pitch < -0.35);
          // Bank to turn: the turn rate follows the bank, so the bank is asked of the error.
          const error = wrapAngle(Math.atan2(dx, dz) - now.heading);
          if (pullingOut) {
            key('ArrowRight', false);
            key('ArrowLeft', false);
          } else {
            towards(
              now.roll,
              clamp(error * 0.2, 0.12),
              0.01,
              'ArrowRight',
              'ArrowLeft'
            );
          }
          // Slower as it closes, and hover to turn on the spot when badly misaligned so a tight
          // approach never circles the point. Below 65,536 there is no altitude speed multiplier,
          // so low-altitude approaches use higher throttle notches to close at the same pace.
          const off = Math.abs(error);
          const bySpeed =
            now.y < 100_000
              ? distance > 100_000
                ? 8
                : distance > 30_000
                  ? 6
                  : distance > 8000
                    ? 4
                    : distance > 2000
                      ? 2
                      : 1
              : distance > 6_000_000
                ? 9
                : distance > 1_500_000
                  ? 7
                  : distance > 300_000
                    ? 5
                    : distance > 60_000
                      ? 3
                      : 2;
          throttle(
            pullingOut || off > 1 || (distance < 20_000 && off > 0.4)
              ? 0
              : off > 0.3
                ? Math.min(bySpeed, 4)
                : bySpeed
          );
          if (performance.now() - sampledAt > 2000) {
            sampledAt = performance.now();
            trace.push(
              `${Math.round(distance / 1000)}k e${error.toFixed(2)} r${now.roll.toFixed(2)} p${now.pitch.toFixed(2)} y${Math.round(now.y / 1000)}k t${setting}`
            );
          }
        } else if (phase === 'nose-down') {
          key('ArrowRight', false);
          key('ArrowLeft', false);
          // Aim bidirectionally at straight down (-pi/2). Stop as soon as pitch is within 0.06 rad
          // or crosses -pi/2 within 0.25 rad so a slow runner's multi-step frame never oscillates.
          const pitchError = wrapAngle(-Math.PI / 2 - now.pitch);
          const crossed =
            prevPitchError !== 0 &&
            Math.sign(pitchError) !== Math.sign(prevPitchError) &&
            Math.abs(pitchError) <= 0.25;
          if (Math.abs(pitchError) <= 0.06 || crossed) {
            key('ArrowUp', false);
            key('ArrowDown', false);
            pitchKeyHeld = false;
            descendLowY = now.y;
            descendProgressAt = performance.now();
            phase = 'descend';
          } else {
            prevPitchError = pitchError;
            towards(pitchError, 0, 0.06, 'ArrowUp', 'ArrowDown');
            pitchKeyHeld = held.has('ArrowDown') || held.has('ArrowUp');
          }
        } else if (phase === 'descend') {
          key('ArrowRight', false);
          key('ArrowLeft', false);
          // After a high-altitude drop reaches low altitude, re-centre over the target if pitch
          // drift carried the craft outside the landing radius.
          if (
            !options.landAnywhere &&
            now.y <= 25_000 &&
            now.y > 4000 &&
            distance > radius
          ) {
            throttle(0);
            key('ArrowUp', false);
            key('ArrowDown', false);
            pitchKeyHeld = false;
            phase = 'cruise';
            continue;
          }
          // If altitude stops falling while still aboard, the craft is resting on a roof or
          // support box: climb clear and re-approach the open ground at the target.
          if (now.y < descendLowY - 50) {
            descendLowY = now.y;
            descendProgressAt = performance.now();
          } else if (performance.now() - descendProgressAt > 2500) {
            throttle(0);
            key('ArrowUp', false);
            key('ArrowDown', false);
            pitchKeyHeld = false;
            climbTargetY = now.y + 5000;
            phase = 'climb-out';
            continue;
          }
          const pitchError = wrapAngle(-Math.PI / 2 - now.pitch);
          towards(pitchError, 0, 0.25, 'ArrowUp', 'ArrowDown');
          pitchKeyHeld = held.has('ArrowDown') || held.has('ArrowUp');
          throttle(now.y > 5000 ? 6 : 3);
          if (performance.now() - sampledAt > 2000) {
            sampledAt = performance.now();
            trace.push(
              `descend y${Math.round(now.y)} d${Math.round(distance)} p${now.pitch.toFixed(2)} t${setting}`
            );
          }
        } else {
          // Climb clear of a roof before returning to cruise: grounded craft hold level pitch
          // until speed passes takeOff, so throttle must be applied while raising the nose.
          key('ArrowRight', false);
          key('ArrowLeft', false);
          towards(
            now.pitch,
            0.5,
            Math.max(0.08, pitchStep * 0.65),
            'ArrowDown',
            'ArrowUp'
          );
          pitchKeyHeld = held.has('ArrowDown') || held.has('ArrowUp');
          throttle(6);
          if (now.y >= climbTargetY) {
            throttle(0);
            key('ArrowUp', false);
            key('ArrowDown', false);
            pitchKeyHeld = false;
            phase = 'cruise';
          }
        }
      }
    },
    { name, options, surface: SURFACE_UNITS, to }
  );
  if ('error' in outcome) {
    throw new SteeringError(
      `${outcome.error}${outcome.at === undefined ? '' : ` at ${Math.round(outcome.at.x)}, ${Math.round(outcome.at.y)}, ${Math.round(outcome.at.z)}`}`
    );
  }
  // A touchdown anywhere is a landing, so one short of the point is the steering's failure, not
  // an arrival: what is checked next would be checked in the wrong place.
  const tolerance = Math.max(8000, (options.radius ?? 500) + 6000);
  if (!options.landAnywhere && outcome.landed.off > tolerance) {
    throw new SteeringError(
      `touched down ${Math.round(outcome.landed.off)} short of ${name}, beyond the ${tolerance} the landing allows`
    );
  }
};

/// Climb off the ground aboard: throttle up and raise the nose until airborne.
export const takeOff = async (page: Page): Promise<void> => {
  await page.keyboard.press('9');
  await page.keyboard.down('ArrowDown');
  try {
    await page.waitForFunction(
      () =>
        Number(document.querySelector<HTMLElement>('#frame')!.dataset['y']) >
        5000,
      undefined,
      { timeout: 30_000 }
    );
  } catch {
    throw new SteeringError('the craft did not leave the ground');
  } finally {
    await page.keyboard.up('ArrowDown');
  }
};
