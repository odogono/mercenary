import { expect, type Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import { liftCar, planRoute, type Point } from '../core/planner.ts';
import { structureAt, type Place, type Structure } from './places.ts';
import { attribute, number, screen } from './session.ts';

/// Walking a Dion session by the player's own keys, from what `#screen` publishes.
///
/// The published heading counts 1,024 to a turn, and forward travel's bearing is
/// `2π(heading + 512.5) / 1024` from +Z towards +X (`dion/session.ts`, `walkSubstep`): at the
/// opening's 1024, Up walks towards −Z. Right raises the heading. The loop runs in the page, on
/// its own frames, so a held key is released on the frame the walker arrives.

export interface Leg {
  /// What the leg is for, so a stuck report names it.
  readonly name: string;
  /// How close counts as arrived.
  readonly radius: number;
  readonly to: Point;
}

export interface WalkOptions {
  /// A leg that has not closed this much distance in `stallSeconds` has stalled.
  readonly progress?: number;
  readonly stallSeconds?: number;
  readonly timeoutSeconds?: number;
}

export const walk = async (
  page: Page,
  legs: readonly Leg[],
  options: WalkOptions = {}
): Promise<void> => {
  const outcome = await page.evaluate(
    async ({ legs, options }) => {
      const screen = document.querySelector<HTMLElement>('#screen')!;
      const read = () => ({
        bearing:
          (2 * Math.PI * (Number(screen.dataset['heading']) + 512.5)) / 1024,
        x: Number(screen.dataset['x']),
        z: Number(screen.dataset['z'])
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
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code })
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

      const progress = options.progress ?? 40;
      const stallMs = (options.stallSeconds ?? 8) * 1000;
      const deadline =
        performance.now() + (options.timeoutSeconds ?? 240) * 1000;
      let turning: 'left' | 'right' | null = null;
      for (const leg of legs) {
        let best = Infinity;
        let bestAt = performance.now();
        for (;;) {
          await nextFrame();
          const now = read();
          const dx = leg.to.x - now.x;
          const dz = leg.to.z - now.z;
          const distance = Math.hypot(dx, dz);
          if (distance <= leg.radius) {
            break;
          }
          if (performance.now() > deadline) {
            releaseAll();
            return {
              at: now,
              error: `timed out on leg "${leg.name}" ${Math.round(distance)} short`
            };
          }
          if (distance < best - progress) {
            best = distance;
            bestAt = performance.now();
          } else if (performance.now() - bestAt > stallMs) {
            releaseAll();
            return {
              at: now,
              error: `stalled on leg "${leg.name}" ${Math.round(distance)} short`
            };
          }
          const error = wrap(Math.atan2(dx, dz) - now.bearing);
          // Near a half turn the error's sign flips with each frame; a turn keeps its direction
          // until the error is clearly on one side.
          const turnRight: boolean =
            turning !== null && Math.abs(error) > 2.6
              ? turning === 'right'
              : error > 0;
          const tolerance = Math.max(
            0.03,
            Math.atan2(leg.radius / 2, distance)
          );
          if (Math.abs(error) > tolerance) {
            turning = turnRight ? 'right' : 'left';
            key(turnRight ? 'ArrowRight' : 'ArrowLeft', true);
            key(turnRight ? 'ArrowLeft' : 'ArrowRight', false);
          } else {
            turning = null;
            key('ArrowRight', false);
            key('ArrowLeft', false);
          }
          const aligned =
            Math.abs(error) <
            Math.max(0.1, Math.min(0.5, Math.atan2(leg.radius * 2, distance)));
          if (!aligned) {
            // Turning where it stands makes no progress, and is not a stall.
            bestAt = performance.now();
          }
          key('ArrowUp', aligned);
        }
        releaseAll();
      }
      releaseAll();
      return { at: read() };
    },
    { legs, options }
  );
  if ('error' in outcome) {
    throw new SteeringError(
      `${outcome.error} at ${Math.round(outcome.at.x)}, ${Math.round(outcome.at.z)}`
    );
  }
};

/// Turn on the spot until the walking bearing points at `to`, so the view faces it.
export const face = async (page: Page, to: Point): Promise<void> => {
  const outcome = await page.evaluate(
    async ({ to }) => {
      const screen = document.querySelector<HTMLElement>('#screen')!;
      const deadline = performance.now() + 20_000;
      let held: string | null = null;
      const set = (code: string | null) => {
        if (code === held) {
          return;
        }
        if (held !== null) {
          window.dispatchEvent(new KeyboardEvent('keyup', { code: held }));
        }
        if (code !== null) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        }
        held = code;
      };
      for (;;) {
        await new Promise<void>(resolve =>
          requestAnimationFrame(() => resolve())
        );
        const bearing =
          (2 * Math.PI * (Number(screen.dataset['heading']) + 512.5)) / 1024;
        const want = Math.atan2(
          to.x - Number(screen.dataset['x']),
          to.z - Number(screen.dataset['z'])
        );
        const error = Math.atan2(
          Math.sin(want - bearing),
          Math.cos(want - bearing)
        );
        if (Math.abs(error) < 0.05) {
          set(null);
          return null;
        }
        if (performance.now() > deadline) {
          set(null);
          return Math.round((error * 180) / Math.PI);
        }
        set(error > 0 ? 'ArrowRight' : 'ArrowLeft');
      }
    },
    { to }
  );
  if (outcome !== null) {
    throw new SteeringError(`could not face the target: ${outcome}° off`);
  }
};

/// Take off in the craft the player is aboard. Set the throttle and pull back until it leaves the
/// ground and climbs clear of it (at least `minAltitude` when given), as the published ground
/// contact and height show.
export const takeOff = async (
  page: Page,
  minAltitude?: number,
  throttle = 'Digit0'
): Promise<void> => {
  const grounded = await number(page, 'y');
  const targetY =
    minAltitude === undefined
      ? grounded + 64
      : Math.max(grounded + 64, minAltitude);
  await page.keyboard.press(throttle);
  await page.keyboard.down('ArrowDown');
  try {
    await expect
      .poll(
        async () =>
          (await attribute(page, 'contact')) === '0' &&
          (await number(page, 'y')) > targetY,
        { intervals: [250], timeout: 30_000 }
      )
      .toBe(true);
  } finally {
    await page.keyboard.up('ArrowDown');
  }
  expect(await attribute(page, 'pilot')).not.toBe('none');
};

/// Walk through a structure on the current Floor to a structure-local point, along the region
/// route the shared planner finds (`core/planner.ts`), crossing each door square on. A door
/// region opens as the walker comes into its box, so a leg may wait at a doorway.
export const walkThrough = async (
  page: Page,
  structure: Structure,
  to: Point,
  name: string,
  radius = 30
): Promise<void> => {
  const here = {
    x: (await number(page, 'x')) - structure.origin.x,
    z: (await number(page, 'z')) - structure.origin.z
  };
  const route = planRoute(structure.regions, here, to);
  if (route === null) {
    throw new SteeringError(
      `no route through the structure from ${Math.round(here.x)}, ${Math.round(here.z)} to ${name}`
    );
  }
  await walk(
    page,
    route.map((point, index) => ({
      name: index === route.length - 1 ? name : `towards ${name}`,
      radius,
      to: { x: structure.origin.x + point.x, z: structure.origin.z + point.z }
    })),
    { stallSeconds: 20 }
  );
};

/// The Floor key the lift takes: G for Floor 0, B for Floor 10, the digit otherwise
/// (`shell/input.ts`).
const floorKey = (floor: number): string =>
  floor === 0 ? 'KeyG' : floor === 10 ? 'KeyB' : `Digit${floor}`;

/// Standing in a lift car, ride it to `floor` and wait for the ride to end there. A key pressed
/// while the car's door still moves is not the lift's, so a player presses again.
const ride = async (page: Page, floor: number): Promise<void> => {
  for (let press = 0; press < 3; press += 1) {
    if ((await number(page, 'floor')) === floor) {
      return;
    }
    await page.keyboard.press(floorKey(floor));
    try {
      await expect(screen(page)).toHaveAttribute('data-floor', String(floor), {
        timeout: 20_000
      });
      return;
    } catch {
      // Pressed again below.
    }
  }
  throw new SteeringError(
    `the lift did not reach Floor ${floor}; it stands at ${await attribute(page, 'floor')}`
  );
};

/// Walk into the lift car on `place`'s Floor and ride it to `floor`.
export const rideFrom = async (
  page: Page,
  place: Place,
  floor: number
): Promise<void> => {
  const structure = await structureAt(page, place);
  const car = liftCar(structure.regions);
  if (car === null) {
    throw new SteeringError(`Floor ${place.floor} has no lift car`);
  }
  await walkThrough(page, structure, car, 'the lift car');
  await ride(page, floor);
};
