import { test, type Page } from '@playwright/test';

import { SteeringError } from '../core/ledger.ts';
import { bodyLandingDistance, systemBodies, systemBody } from './catalogue.ts';
import { flyTo } from './flight.ts';
import { attribute } from './session.ts';

/// Flying a Damocles craft from one Body to another by keys alone (#1038), from what `#frame`
/// publishes, after `web/e2e/damocles-craft.e2e.ts`'s crossing from DION to LACHESIS.
///
/// What it relies on (docs/research/damocles-space-flight.md): Backspace launches a craft in the
/// air, and the climb enters space at the departed Body's centre, publishing the nearest Body as
/// `data-space-nearest` and the craft's System position as `data-space-position`. In space a
/// throttle digit drives the craft and Left and Right turn it; it arrives over a Body once close
/// enough to its centre, still aboard, about 25 million units up, where `data-body` names it and
/// `data-space-nearest` empties. From there it is ordinary flight down.

/// Aboard a craft standing on the ground, turn it to face `heading` (radians, as `data-heading`
/// publishes it) before a climb: a craft boarded beside a building may face its wall, and the
/// climb flies forward. Left and Right turn a grounded craft.
export const faceHeading = async (
  page: Page,
  heading: number
): Promise<void> => {
  const off = async () => {
    const now = Number(await attribute(page, 'heading'));
    return Math.atan2(Math.sin(heading - now), Math.cos(heading - now));
  };
  const deadline = Date.now() + 20_000;
  let error = await off();
  while (Math.abs(error) > 0.15) {
    if (Date.now() > deadline) {
      throw new SteeringError(`the craft did not turn to heading ${heading}`);
    }
    const key = error > 0 ? 'ArrowRight' : 'ArrowLeft';
    await page.keyboard.down(key);
    await page.waitForTimeout(Math.min(400, Math.abs(error) * 300));
    await page.keyboard.up(key);
    await page.waitForTimeout(100);
    error = await off();
  }
};

/// Aboard a craft on the ground or in the air: climb off the ground with the nose up, then
/// Backspace, and resolve once the craft is in space. The launch flies on along the craft's
/// facing.
export const launch = async (page: Page): Promise<void> => {
  if ((await attribute(page, 'occupancy')) === '') {
    throw new SteeringError('not aboard a craft to launch');
  }
  if (Number(await attribute(page, 'y')) < 2000) {
    await page.keyboard.press('4');
    await page.keyboard.down('ArrowDown');
    try {
      await page.waitForFunction(
        () =>
          Number(document.querySelector<HTMLElement>('#frame')!.dataset['y']) >
          2000,
        undefined,
        { timeout: 30_000 }
      );
    } catch {
      throw new SteeringError('the craft did not leave the ground to launch');
    } finally {
      await page.keyboard.up('ArrowDown');
    }
  }
  await page.keyboard.press('Backspace');
  try {
    await page.waitForFunction(
      () =>
        /^body-\d+$/.test(
          document.querySelector<HTMLElement>('#frame')!.dataset[
            'spaceNearest'
          ] ?? ''
        ),
      undefined,
      { timeout: 120_000 }
    );
  } catch {
    throw new SteeringError('the launch did not reach space');
  }
};

export interface CrossingOptions {
  readonly timeoutSeconds?: number;
}

/// How close, in System units, the craft may pass a Body it is not flying to: `CLEARANCE`, or
/// `CLEARANCE_LANDINGS` times its Body Landing distance where that is wider, as ERIS's 2,048
/// is. DIALIS, which no craft arrives at, keeps `CLEARANCE`: twice its Body Landing distance would
/// reach ICARUS.
const CLEARANCE = 1500;
const CLEARANCE_LANDINGS = 2;
const DIALIS = 'body-0';

/// Within this many System units of the aim the craft slows from full reverse, F10, to `SLOW`.
/// The craft turns at a fixed rate, and near any Body its speed scales with the range, so at F10
/// its turning circle is wider than that range: a pass that missed DION's arrival circled some
/// 6,000 units out and swept over LACHESIS or body-6 (#1093). Each notch halves the speed and
/// the circle with it; F7's is an eighth of F10's. Not for DAMOCLES: the comet moves, and at F7
/// the craft only keeps pace with it, holding about 1,060 units off until the crossing times out
/// (Chapter 6's 6.2 after #1093), so it is chased at full speed as before.
const SLOW_WITHIN = 20_000;
const SLOW = 'F7';

/// DAMOCLES, the comet, the one Body that moves.
const COMET = 'body-29';

/// A Body this close to the one flown to, such as ERIS's neighbours some 2,400 units off, can be
/// the nearest when the craft arrives, so the aim moves `SHIFT` units to the far side of it.
const NEIGHBOUR = 5000;
const SHIFT = 600;

/// In space, fly at `bodyId`'s centre until the craft arrives over it. Each frame turns the
/// craft's motion onto the Body: Left when the Body lies to the left of the way it is moving,
/// Right otherwise, as the e2e crossing does. Within the clearance of any other Body, which
/// includes the one launched from, the craft instead flies straight while it moves away from it
/// and turns away while it closes, so no launch heading or frame rate lands it short. Flying to
/// a Body that stands still, within `SLOW_WITHIN` of the aim it slows to `SLOW`, so a missed pass
/// turns back inside its neighbours. Arrived over another Body, the error carries the crossing's
/// trace. DAMOCLES moves along its waypoints with the impact clock, so for it the aim is re-read
/// every frame from `data-comet`, where the range scan that decides the arrival also has it, and
/// the craft keeps full speed, F10, to catch it.
/// Resolves aboard, over the Body.
export const flyToBody = async (
  page: Page,
  bodyId: string,
  options: CrossingOptions = {}
): Promise<void> => {
  const target = await systemBody(page, bodyId);
  if (target === undefined) {
    throw new SteeringError(`no System entry for ${bodyId}`);
  }
  if ((await attribute(page, 'space-nearest')) === '') {
    throw new SteeringError(`not in space to fly to ${bodyId}`);
  }
  const others = await Promise.all(
    (await systemBodies(page))
      .filter(body => body.id !== bodyId)
      .map(async body => ({
        ...body,
        clearance:
          body.id === DIALIS
            ? CLEARANCE
            : Math.max(
                CLEARANCE,
                CLEARANCE_LANDINGS * (await bodyLandingDistance(page, body))
              )
      }))
  );
  const aim = { ...target };
  for (const other of others) {
    const dx = target.x - other.x;
    const dz = target.z - other.z;
    const apart = Math.hypot(dx, dz);
    if (apart > 0 && apart < NEIGHBOUR) {
      aim.x += (dx / apart) * SHIFT;
      aim.z += (dz / apart) * SHIFT;
    }
  }
  const outcome = await page.evaluate(
    async ({
      bodyId,
      fixed,
      follow,
      others,
      slow,
      slowWithin,
      timeoutSeconds
    }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
      const target = { ...fixed };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const nextFrame = () =>
        new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const position = () => {
        const text = frame.dataset['spacePosition'] ?? '';
        if (text === '') {
          return null;
        }
        const [x, y, z] = text.split(' ').map(Number);
        return { x: x!, y: y!, z: z! };
      };
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const key = (code: string, down: boolean) =>
        window.dispatchEvent(
          new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code })
        );
      /// One held key per channel: the turn, and the pitch.
      const held: Record<'pitch' | 'turn', string | null> = {
        pitch: null,
        turn: null
      };
      const hold = (channel: 'pitch' | 'turn', code: string | null) => {
        const was = held[channel];
        if (code === was) {
          return;
        }
        if (was !== null) {
          key(was, false);
        }
        if (code !== null) {
          key(code, true);
        }
        held[channel] = code;
      };
      const release = () => {
        hold('turn', null);
        hold('pitch', null);
      };
      const started = performance.now();
      const deadline = started + timeoutSeconds * 1000;
      /// `data-space-range` is the range scan's craft float, the exponent in the high word and a
      /// 4.12 mantissa in the low: in System units, beside the packed value.
      // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
      const systemRange = (packed: string) => {
        if (packed === '') {
          return 'none';
        }
        const float = Number(packed);
        const exponent = ((float >>> 16) << 16) >> 16;
        const mantissa = ((float & 0xff_ff) << 16) >> 16;
        return `${Math.round((mantissa / 0x10_00) * 2 ** exponent)} (packed ${packed})`;
      };
      const trace: string[] = [];
      let sampledAt = 0;
      /// The last frames before the craft leaves space, where an arrival is decided.
      const recent: string[] = [];
      let slowed = false;
      // Which pitch key climbs: learned from the craft's own motion, flipped when holding it
      // drives the craft the wrong way.
      let climb = 'ArrowDown';
      let wrongWay = 0;
      let before = position();
      // Full reverse throttle, F10, at once. A reverse throttle flies the craft along its facing,
      // out of the Body it left, as the launch's own does, and a forward one would turn it back
      // through that Body's centre (docs/research/damocles-space-flight.md). The craft slows
      // near any Body by itself.
      key('F10', true);
      key('F10', false);
      for (;;) {
        await nextFrame();
        if (follow) {
          const [x, z] = (frame.dataset['comet'] ?? '').split(' ').map(Number);
          if (
            x !== undefined &&
            z !== undefined &&
            !Number.isNaN(x) &&
            !Number.isNaN(z)
          ) {
            target.x = x;
            target.z = z;
          }
        }
        const at = position();
        if (at === null) {
          release();
          return {
            arrived: frame.dataset['body'] ?? '',
            occupancy: frame.dataset['occupancy'] ?? '',
            trace: [...trace, ...recent].join(' | ')
          };
        }
        const now = performance.now();
        if (now > deadline) {
          release();
          return {
            error: `timed out flying to ${bodyId} at ${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)}; last: ${trace.slice(-8).join(' | ')}`
          };
        }
        if (before === null) {
          before = at;
          continue;
        }
        const moving = {
          x: at.x - before.x,
          y: at.y - before.y,
          z: at.z - before.z
        };
        if (moving.x === 0 && moving.y === 0 && moving.z === 0) {
          continue;
        }
        before = at;
        const wanted = {
          x: target.x - at.x,
          y: target.y - at.y,
          z: target.z - at.z
        };
        // The closest other Body, if the craft is within the clearance of it.
        let near: { id: string; x: number; y: number; z: number } | null = null;
        let nearDistance = Infinity;
        for (const body of others) {
          const distance = Math.hypot(
            body.x - at.x,
            body.y - at.y,
            body.z - at.z
          );
          if (distance < body.clearance && distance < nearDistance) {
            near = body;
            nearDistance = distance;
          }
        }
        // Left when the point lies to the left of the way the craft is moving.
        const leftOf = (point: { x: number; z: number }) =>
          moving.x * (point.z - at.z) - moving.z * (point.x - at.x) > 0;
        if (near === null) {
          hold('turn', leftOf(target) ? 'ArrowLeft' : 'ArrowRight');
        } else if (
          moving.x * (near.x - at.x) + moving.z * (near.z - at.z) <=
          0
        ) {
          // Moving away from it: straight on until clear.
          hold('turn', null);
        } else {
          // Closing on it: turn away.
          hold('turn', leftOf(near) ? 'ArrowRight' : 'ArrowLeft');
        }
        // Onto the Body's Y: the arrival is within a radius or two of its centre, in all three
        // axes.
        const across = Math.hypot(wanted.x, wanted.z);
        if (!slowed && across < slowWithin) {
          slowed = true;
          key(slow, true);
          key(slow, false);
        }
        const tolerance = Math.max(20, across / 50);
        if (Math.abs(wanted.y) < tolerance) {
          hold('pitch', null);
          wrongWay = 0;
        } else {
          const descend = climb === 'ArrowDown' ? 'ArrowUp' : 'ArrowDown';
          hold('pitch', wanted.y > 0 ? climb : descend);
          wrongWay = moving.y * wanted.y < 0 ? wrongWay + 1 : 0;
          if (wrongWay > 30) {
            climb = descend;
            wrongWay = 0;
          }
        }
        const sample = `${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)}: ${Math.round(across)} across, ${Math.round(wanted.y)} up${near === null ? '' : `, clearing ${near.id} at ${Math.round(nearDistance)}`}, nearest ${frame.dataset['spaceNearest']}, range ${systemRange(frame.dataset['spaceRange'] ?? '')}`;
        recent.push(sample);
        if (recent.length > 8) {
          recent.shift();
        }
        if (now - sampledAt > 5000) {
          sampledAt = now;
          trace.push(sample);
        }
      }
    },
    {
      bodyId,
      fixed: aim,
      follow: bodyId === COMET,
      others,
      slow: SLOW,
      slowWithin: bodyId === COMET ? 0 : SLOW_WITHIN,
      timeoutSeconds: options.timeoutSeconds ?? 600
    }
  );
  if ('error' in outcome) {
    throw new SteeringError(outcome.error);
  }
  if (outcome.arrived !== bodyId) {
    throw new SteeringError(
      `left space over ${outcome.arrived || 'nothing'}, not ${bodyId}; trace: ${outcome.trace}`
    );
  }
  if (outcome.occupancy === '') {
    throw new SteeringError(`arrived over ${bodyId} no longer aboard`);
  }
};

/// Over a Body after a crossing, aboard: stop, nose down and fly down wherever the craft is,
/// landing there. Resolves on foot, or throws where the ground is sea, which keeps the player
/// aboard (`flyTo` would time out).
/// `flyToBody`, launching again whenever the craft leaves space over another Body: among close
/// neighbours, such as DION's, the arrival can now and then carry past the Body to the next one.
/// Each wrong Body's trace is attached to the test report before the relaunch.
export const crossTo = async (
  page: Page,
  bodyId: string,
  attempts = 3
): Promise<void> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await flyToBody(page, bodyId);
      return;
    } catch (error) {
      if (
        attempt >= attempts ||
        !(error instanceof SteeringError) ||
        !error.message.startsWith('left space over body-')
      ) {
        throw error;
      }
      // The relaunch discards this crossing, so its trace goes to the report first.
      await test.info().attach(`wrong Body, crossing ${attempt} to ${bodyId}`, {
        body: error.message,
        contentType: 'text/plain'
      });
      await launch(page);
    }
  }
};

export const descend = async (page: Page, name = 'the Body'): Promise<void> => {
  const here = {
    x: Number(await attribute(page, 'x')),
    z: Number(await attribute(page, 'z'))
  };
  // Arrived over the Body, the craft has nowhere to go but down: a radius this wide starts the
  // descent at once.
  await flyTo(page, here, name, { radius: 1_000_000, timeoutSeconds: 600 });
};
