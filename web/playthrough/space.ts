import type { Page } from '@playwright/test';

import { systemBody } from './catalogue.ts';
import { flyTo } from './flight.ts';
import { SteeringError } from './steering.ts';

/// Flying a Damocles craft from one Body to another by keys alone (#1038), from what `#frame`
/// publishes, after `web/e2e/damocles-craft.e2e.ts`'s crossing from DION to LACHESIS.
///
/// What it relies on (docs/research/damocles-space-flight.md): Backspace launches a craft in the
/// air, and the climb enters space at the departed Body's centre, publishing the nearest Body as
/// `data-space-nearest` and the craft's System position as `data-space-position`. In space a
/// throttle digit drives the craft and Left and Right turn it; it arrives over a Body once close
/// enough to its centre, still aboard, about 25 million units up, where `data-body` names it and
/// `data-space-nearest` empties. From there it is ordinary flight down.

const frameData = (page: Page, name: string): Promise<string> =>
  page
    .locator('#frame')
    .getAttribute(`data-${name}`)
    .then(value => value ?? '');

/// Aboard a craft standing on the ground, turn it to face `heading` (radians, as `data-heading`
/// publishes it) before a climb: a craft boarded beside a building may face its wall, and the
/// climb flies forward. Left and Right turn a grounded craft.
export const faceHeading = async (
  page: Page,
  heading: number
): Promise<void> => {
  const off = async () => {
    const now = Number(await frameData(page, 'heading'));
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
/// Backspace, and resolve once the craft is in space.
export const launch = async (page: Page): Promise<void> => {
  if ((await frameData(page, 'occupancy')) === '') {
    throw new SteeringError('not aboard a craft to launch');
  }
  if (Number(await frameData(page, 'y')) < 2000) {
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

/// In space, fly at `bodyId`'s centre until the craft arrives over it. Each frame turns the
/// craft's motion onto the Body: Left when the Body lies to the left of the way it is moving,
/// Right otherwise, as the e2e crossing does. Resolves aboard, over the Body.
export const flyToBody = async (
  page: Page,
  bodyId: string,
  options: CrossingOptions = {}
): Promise<void> => {
  const target = await systemBody(page, bodyId);
  if (target === undefined) {
    throw new SteeringError(`no System entry for ${bodyId}`);
  }
  if ((await frameData(page, 'space-nearest')) === '') {
    throw new SteeringError(`not in space to fly to ${bodyId}`);
  }
  const outcome = await page.evaluate(
    async ({ bodyId, target, timeoutSeconds }) => {
      const frame = document.querySelector<HTMLElement>('#frame')!;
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
      const trace: string[] = [];
      let sampledAt = 0;
      // Which pitch key climbs: learned from the craft's own motion, flipped when holding it
      // drives the craft the wrong way.
      let climb = 'ArrowDown';
      let wrongWay = 0;
      let throttled = false;
      let before = position();
      for (;;) {
        await nextFrame();
        const at = position();
        if (at === null) {
          release();
          return {
            arrived: frame.dataset['body'] ?? '',
            occupancy: frame.dataset['occupancy'] ?? ''
          };
        }
        const now = performance.now();
        if (now > deadline) {
          release();
          return {
            error: `timed out flying to ${bodyId} at ${Math.round(at.x)}, ${Math.round(at.y)}, ${Math.round(at.z)}; last: ${trace.slice(-8).join(' | ')}`
          };
        }
        // Coast clear of the Body launched from on the launch throttle first: until the arrival
        // hold has run out, a craft still in that Body's arrival range lands back on it.
        if (now - started < 3000) {
          before = at;
          continue;
        }
        if (!throttled) {
          // Full throttle: the craft slows near any Body by itself.
          key('Digit9', true);
          key('Digit9', false);
          throttled = true;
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
        hold(
          'turn',
          moving.x * wanted.z - moving.z * wanted.x > 0
            ? 'ArrowLeft'
            : 'ArrowRight'
        );
        // Onto the Body's Y: the arrival is within a radius or two of its centre, in all three
        // axes.
        const across = Math.hypot(wanted.x, wanted.z);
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
        if (now - sampledAt > 5000) {
          sampledAt = now;
          trace.push(
            `${Math.round(across)} across, ${Math.round(wanted.y)} up, nearest ${frame.dataset['spaceNearest']}, range ${frame.dataset['spaceRange']}`
          );
        }
      }
    },
    { bodyId, target, timeoutSeconds: options.timeoutSeconds ?? 600 }
  );
  if ('error' in outcome) {
    throw new SteeringError(outcome.error);
  }
  if (outcome.arrived !== bodyId) {
    throw new SteeringError(
      `left space over ${outcome.arrived || 'nothing'}, not ${bodyId}`
    );
  }
  if (outcome.occupancy === '') {
    throw new SteeringError(`arrived over ${bodyId} no longer aboard`);
  }
};

/// Over a Body after a crossing, aboard: stop, nose down and fly down wherever the craft is,
/// landing there. Resolves on foot, or throws where the ground is sea, which keeps the player
/// aboard (`flyTo` would time out).
export const descend = async (page: Page, name: string): Promise<void> => {
  const here = {
    x: Number(await frameData(page, 'x')),
    z: Number(await frameData(page, 'z'))
  };
  // Arrived over the Body, the craft has nowhere to go but down: a radius this wide starts the
  // descent at once.
  await flyTo(page, here, name, { radius: 1_000_000, timeoutSeconds: 600 });
};
