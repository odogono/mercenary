import { expect, type Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { bodies, type Structure } from './places.ts';
import { attribute, number, pressUntil, screen } from './session.ts';
import { face, takeOff, walk, walkThrough } from './steering.ts';

/// Flying the EAGLE by the player's keys, from what `#screen` publishes: off a Body into space,
/// across to another Body, and over its surface to a point, landing there. It follows Damocles's
/// harness (`damocles/space.ts`, `damocles/flight.ts`), with what Dion's flight was measured to
/// do (#1068):
///
/// - In space, Left and Right turn the heading, and under throttle the craft moves along
///   −(sin θ, cos θ), θ = 2π·heading/1024 (docs/research/mercenary-iii-eris-body-landing.md).
///   Space shuts the throttle and the craft stops. Braking near the Body left lands back on it
///   once the scan's hold runs out, so the crossing waits until it is clear.
/// - Over a surface, Left and Right bank the craft and the bank turns it; Down raises the nose
///   and Up lowers it, and the pitch holds when released, 512 level and 768 straight down. The
///   craft travels on bearing 2π(heading − 512)/1024 from +Z towards +X, faster the higher it is.
///   Space stops it where it is, hovering. Any touch of the ground lands it and puts the player
///   on foot beside it.

/// The Body surface wraps at 4096 cells of 65,536 units.
const SURFACE = 4096 * 0x1_00_00;

/// Aboard and airborne: Backspace launches, and the climb enters space. Resolves in space.
export const launch = async (page: Page): Promise<void> => {
  if ((await attribute(page, 'pilot')) === 'none') {
    throw new SteeringError('not aboard a craft to launch');
  }
  if ((await attribute(page, 'contact')) !== '0') {
    await takeOff(page);
  }
  await page.keyboard.press('Backspace');
  try {
    await expect(screen(page)).toHaveAttribute('data-playback', 'space', {
      timeout: 60_000
    });
  } catch {
    throw new SteeringError('the launch did not reach space');
  }
};

/// A Body this close to another can be the nearest as the craft closes, and the arrival lands on
/// the nearest; the crossing comes in from the side its neighbours leave most open.
const APPROACH = 4500;

/// In space, fly to the Body at table offset `offset` until the craft arrives over it. The
/// crossing first draws clear of the Body it left, then flies to a point `APPROACH` out on the
/// open side of the Body, stops, and flies at the centre. Resolves aboard, over the Body.
export const crossTo = async (
  page: Page,
  offset: number,
  timeoutSeconds = 600,
  /// Hold the craft level with the Body's centre on the way. Space pitch is the level pitch plus
  /// the held pitch rate, so the climb or dive key is held while the height is off; DAMOCLES's
  /// arrival limit, about 256 units counting height, needs it after a long crossing drifts
  /// (docs/research/mercenary-iii-damocles-body-landing.md, the approach).
  level = false
): Promise<void> => {
  const all = await bodies(page);
  const target = all.find(body => body.offset === offset);
  if (target === undefined) {
    throw new SteeringError(`no Body at offset ${offset}`);
  }
  const [cx, , cz] = target.centre as [number, number, number];
  const neighbours = all.filter(
    body =>
      body.offset !== offset &&
      Math.hypot(body.centre[0]! - cx, body.centre[2]! - cz) < 4 * APPROACH
  );
  const outcome = await page.evaluate(
    async ({ centre, level, neighbours, offset, radius, timeoutSeconds }) => {
      /// How near the segment from `a` to `b` passes `point`.
      const segmentDistance = (a: Point, b: Point, point: Point): number => {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = dx * dx + dz * dz;
        const t =
          length === 0
            ? 0
            : Math.max(
                0,
                Math.min(
                  1,
                  ((point.x - a.x) * dx + (point.z - a.z) * dz) / length
                )
              );
        return Math.hypot(a.x + t * dx - point.x, a.z + t * dz - point.z);
      };

      // Choose the route when the departure leg ends. On a return to DION
      // the launch point is near the destination and the intervening flight
      // can put ATROPOS directly between the turn and the planned approach.
      const approachFrom = (from: Point) => {
        const { x: cx, z: cz } = centre;
        // Of the eight ways in, the one whose two legs, from the turn to the approach point and in to the
        // centre, pass farthest outside every neighbour's arrival. The approach point alone is not
        // enough: from GAEA, DION's north approach point is clear, but the way to it passes 262
        // units outside CLOTHO's arrival, which a few units of heading error carry the craft into
        // (#1277).
        let approach = { x: cx, z: cz - radius };
        let clearest = -Infinity;
        for (let eighth = 0; eighth < 8; eighth += 1) {
          const angle = (eighth * Math.PI) / 4;
          const point = {
            x: cx + Math.sin(angle) * radius,
            z: cz + Math.cos(angle) * radius
          };
          const clearance = Math.min(
            ...neighbours.map(body => {
              const at = { x: body.centre[0]!, z: body.centre[2]! };
              return (
                Math.min(
                  segmentDistance(from, point, at),
                  segmentDistance(point, centre, at)
                ) - body.arrival
              );
            })
          );
          if (clearance > clearest) {
            clearest = clearance;
            approach = point;
          }
        }

        return approach;
      };
      let approach: Point = centre;
      const node = document.querySelector<HTMLElement>('#screen')!;
      const position = () => {
        const text = node.dataset['space'] ?? '';
        if (text === '') {
          return null;
        }
        const [x, y, z] = text.split(' ').map(Number);
        return { x: x!, y: y!, z: z! };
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
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code })
        );
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const tap = (code: string) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      let setting = '';
      const throttle = (code: string) => {
        if (code !== setting) {
          tap(code);
          setting = code;
        }
      };
      const deadline = performance.now() + timeoutSeconds * 1000;
      const left = position();
      if (left === null) {
        return { error: 'not in space' };
      }
      const trace: string[] = [];
      let sampledAt = 0;
      let sampledPosition: { x: number; z: number } | undefined;
      let leg: 'approach' | 'centre' | 'leave' = 'leave';
      let last: { x: number; y: number; z: number } | null = null;
      for (;;) {
        await nextFrame();
        const at = position();
        if (at !== null) {
          last = at;
        }
        if (at === null) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          key('ArrowUp', false);
          key('ArrowDown', false);
          return {
            arrived: Number(node.dataset['location']),
            pilot: node.dataset['pilot'] ?? '',
            trace: `${trace.join(' | ')} | ${leg} at ${last?.x}, ${last?.y}, ${last?.z}`
          };
        }
        if (performance.now() > deadline) {
          key('ArrowLeft', false);
          key('ArrowRight', false);
          key('ArrowUp', false);
          key('ArrowDown', false);
          return {
            error: `timed out crossing to Body ${offset} on leg ${leg} at ${at.x}, ${at.y}, ${at.z}; last: ${trace.slice(-6).join(' | ')}`
          };
        }
        if (level) {
          // Down raises the nose (a climb), Up lowers it, while held.
          const dy = centre.y - at.y;
          key('ArrowDown', dy > 80);
          key('ArrowUp', dy < -80);
        }
        if (leg === 'leave') {
          // Clear of the Body left, so the scan's hold has nowhere near to land it.
          if (Math.hypot(at.x - left.x, at.z - left.z) < 3 * radius) {
            continue;
          }
          throttle('Space');
          approach = approachFrom(at);
          leg = 'approach';
        }
        const aim = leg === 'approach' ? approach : centre;
        const dx = aim.x - at.x;
        const dz = aim.z - at.z;
        const distance = Math.hypot(dx, dz);
        if (leg === 'approach' && distance < 600) {
          throttle('Space');
          leg = 'centre';
          continue;
        }
        // Under throttle the craft moves along −(sin θ, cos θ).
        const want = (Math.atan2(-dx, -dz) / (2 * Math.PI)) * 1024;
        const heading = Number(node.dataset['heading']);
        const error = ((((want - heading + 512) % 1024) + 1024) % 1024) - 512;
        key('ArrowRight', error > 4);
        key('ArrowLeft', error < -4);
        throttle(
          Math.abs(error) >= 8
            ? 'Space'
            : distance > 60_000
              ? 'Digit9'
              : distance > 8000
                ? 'Digit7'
                : 'Digit5'
        );
        if (performance.now() - sampledAt > 3000) {
          // A throttle change can coincide with braking on the turn out of
          // the departure leg. If the craft is still stationary at the next
          // sample, repeat the selected speed using the player's key.
          if (
            setting.startsWith('Digit') &&
            sampledPosition?.x === at.x &&
            sampledPosition.z === at.z
          ) {
            tap(setting);
          }
          sampledPosition = at;
          sampledAt = performance.now();
          trace.push(
            `${leg} ${Math.round(distance)} y${at.y} off ${Math.round(error)}`
          );
        }
      }
    },
    {
      centre: { x: cx, y: target.centre[1]!, z: cz },
      level,
      neighbours,
      offset,
      radius: APPROACH,
      timeoutSeconds
    }
  );
  if ('error' in outcome) {
    throw new SteeringError(outcome.error);
  }
  if (outcome.arrived !== offset) {
    throw new SteeringError(
      `left space over Body ${outcome.arrived}, not ${offset}; trace: ${outcome.trace}`
    );
  }
  if (outcome.pilot === 'none') {
    throw new SteeringError(`arrived over Body ${offset} no longer aboard`);
  }
};

export interface Landing {
  /// Where the craft touched down, in world units: the player stands there beside it.
  readonly at: Point;
  /// How far that is from the point flown to.
  readonly off: number;
}

/// Aboard over a Body, fly to `to` and land there. A craft on the ground climbs off it first.
/// The cruise climbs while far off, since the craft is faster the higher it flies, and glides
/// down to a low approach; over the point it stops, noses straight down and descends. Resolves
/// on foot.
export const flyTo = async (
  page: Page,
  to: Point,
  name: string,
  timeoutSeconds = 600
): Promise<Landing> => {
  if ((await attribute(page, 'pilot')) === 'none') {
    throw new SteeringError(`not aboard a craft to fly to ${name}`);
  }
  if ((await attribute(page, 'contact')) !== '0') {
    await takeOff(page);
  }
  const outcome = await page.evaluate(
    async ({ name, surface, timeoutSeconds, to }) => {
      const node = document.querySelector<HTMLElement>('#screen')!;
      const read = () => ({
        heading: Number(node.dataset['heading']),
        pilot: node.dataset['pilot'] ?? '',
        pitch: Number(node.dataset['pitch']),
        roll: Number(node.dataset['roll']),
        x: Number(node.dataset['x']),
        y: Number(node.dataset['y']),
        z: Number(node.dataset['z'])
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
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const tap = (code: string) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      };
      const releaseAll = () => {
        for (const code of held) {
          key(code, false);
        }
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const wrap = (delta: number) =>
        ((((delta + surface / 2) % surface) + surface) % surface) - surface / 2;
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
      let setting = '';
      const throttle = (code: string) => {
        if (code !== setting) {
          tap(code);
          setting = code;
        }
      };
      const deadline = performance.now() + timeoutSeconds * 1000;
      const trace: string[] = [];
      let sampledAt = 0;
      let phase: 'cruise' | 'descend' | 'nose-down' = 'cruise';
      let last = read();
      for (;;) {
        await nextFrame();
        const now = read();
        if (now.pilot === 'none') {
          releaseAll();
          return {
            landed: {
              off: Math.hypot(wrap(to.x - now.x), wrap(to.z - now.z)),
              x: now.x,
              z: now.z
            }
          };
        }
        if (performance.now() > deadline) {
          releaseAll();
          return {
            error: `timed out flying to ${name} in phase ${phase} at ${now.x}, ${now.y}, ${now.z}; last: ${trace.slice(-6).join(' | ')}`
          };
        }
        const dx = wrap(to.x - now.x);
        const dz = wrap(to.z - now.z);
        const distance = Math.hypot(dx, dz);
        const step = Math.hypot(wrap(now.x - last.x), wrap(now.z - last.z));
        last = now;
        // Nose down from level, in pitch words: positive down, 256 straight down.
        const down = ((((now.pitch - 512) % 1024) + 1536) % 1024) - 512;
        if (phase === 'cruise') {
          if (distance < Math.max(3000, 3 * step)) {
            key('ArrowLeft', false);
            key('ArrowRight', false);
            key('ArrowDown', false);
            throttle('Space');
            phase = 'nose-down';
            continue;
          }
          const bearing = Math.atan2(dx, dz);
          const heading = (2 * Math.PI * (now.heading - 512)) / 1024;
          const error = Math.atan2(
            Math.sin(bearing - heading),
            Math.cos(bearing - heading)
          );
          // Bank to turn: the turn rate follows the bank, so the bank is asked of the error.
          const roll = ((now.roll + 0x80_00) & 0xff_ff) - 0x80_00;
          towards(
            roll,
            Math.max(-40, Math.min(40, error * 60)),
            4,
            'ArrowRight',
            'ArrowLeft'
          );
          // High while far, since the craft is faster the higher it flies; low on the approach.
          const height =
            distance < 300_000 ? 20_000 : Math.min(3_000_000, distance / 3);
          const glide =
            ((Math.atan2(now.y - height, Math.max(distance, 1)) * 1024) /
              (2 * Math.PI)) *
            1.5;
          towards(
            down,
            Math.max(-100, Math.min(200, glide)),
            8,
            'ArrowUp',
            'ArrowDown'
          );
          throttle(
            Math.abs(error) > 1
              ? 'Digit2'
              : distance > 2_000_000
                ? 'Digit0'
                : 'Digit9'
          );
        } else if (phase === 'nose-down') {
          key('ArrowUp', down < 250);
          if (down >= 250) {
            key('ArrowUp', false);
            phase = 'descend';
          }
        } else {
          throttle(
            now.y > 20_000 ? 'Digit7' : now.y > 5000 ? 'Digit4' : 'Digit2'
          );
        }
        if (performance.now() - sampledAt > 3000) {
          sampledAt = performance.now();
          trace.push(
            `${phase} ${Math.round(distance)} y${now.y} p${down} r${now.roll} ${setting}`
          );
        }
      }
    },
    { name, surface: SURFACE, timeoutSeconds, to }
  );
  if ('error' in outcome) {
    throw new SteeringError(outcome.error);
  }
  return {
    at: { x: outcome.landed.x, z: outcome.landed.z },
    off: outcome.landed.off
  };
};

/// On foot, walk back to the craft left at `at` and board it. The player comes at it from
/// `side`, a few hundred units off, and faces it to board.
export const reboard = async (
  page: Page,
  at: Point,
  side: Point = { x: 0, z: 400 }
): Promise<void> => {
  await walk(page, [
    {
      name: 'beside the craft',
      radius: 60,
      to: { x: at.x + side.x, z: at.z + side.z }
    }
  ]);
  await face(page, at);
  await pressUntil(
    page,
    'KeyB',
    async () => (await attribute(page, 'pilot')) === 'eagle',
    'Board the EAGLE'
  );
};

const APPROACH_EAGLE_RADIUS = 500;
const EAGLE_BOARDING_OFFSET: Point = { x: 400, z: 0 };

/// Route around `building` through its exterior regions towards the Eagle parked at `eagleAt`,
/// and board it.
export const approachAndReboard = async (
  page: Page,
  building: Structure,
  eagleAt: Point
): Promise<void> => {
  // Route around the building through its exterior regions in case the Eagle landed on another
  // side before approaching it to board.
  await walkThrough(
    page,
    building,
    {
      x: eagleAt.x - building.origin.x,
      z: eagleAt.z - building.origin.z
    },
    'towards the Eagle',
    APPROACH_EAGLE_RADIUS
  );
  await reboard(page, eagleAt, EAGLE_BOARDING_OFFSET);
};

/// Exit `building` via `outside`, route around its exterior regions towards the Eagle parked at
/// `eagleAt`, and board it.
export const exitAndReboard = async (
  page: Page,
  building: Structure,
  outside: Point,
  eagleAt: Point,
  buildingLabel: string
): Promise<void> => {
  // Use the default 30-unit waypoint radius so narrow 78-unit doors (`structure-013d42`) are
  // entered square on rather than clipping a jamb.
  await walkThrough(page, building, outside, `outside ${buildingLabel}`);
  await approachAndReboard(page, building, eagleAt);
};

/// Assert the craft landed in Body `offset` and `cell`, throwing a `SteeringError` with the
/// actual offset, cell and Body otherwise.
export const expectLandedIn = async (
  page: Page,
  offset: number,
  cell: number,
  landing: Landing,
  label: string
): Promise<void> => {
  if (!(await standsIn(page, offset, cell))) {
    throw new SteeringError(
      `landed ${Math.round(landing.off)} from ${label}, in cell ${(await number(page, 'cell')).toString(16)} of Body ${await attribute(page, 'location')}`
    );
  }
};

/// Whether the session stands on Body `offset` in `cell`, as `#screen` publishes it.
export const standsIn = async (
  page: Page,
  offset: number,
  cell: number
): Promise<boolean> =>
  (await number(page, 'location')) === offset &&
  (await number(page, 'cell')) === cell;
