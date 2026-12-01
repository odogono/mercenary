import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { DION_STORAGE } from '../src/dion/save.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { encodeTourcraftRecord } from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

class Seed extends TourcraftSession {
  target(slot: number) {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 0, slot },
      tourcraft: {
        ...this.state.tourcraft!,
        owners: {
          ...this.state.tourcraft!.owners,
          candidate: { regionFlags: 0x40_00 }
        }
      }
    };
  }
  /// The System state at the original's landing entry over Eris (#1065), arrival raised.
  overEris() {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          arrival: 44,
          space: { ...f.space, x: 238_813, y: 93, z: 719_032 }
        },
        phases: e.phases.map((p, i) => (i === 44 / 4 ? 0x1d_72_7c : p))
      }
    };
  }
}

// Board the EAGLE on METIS and fly it into space in the session, as the unit tests do; the
// arrival over Eris is set from #1065's landing entry (synthetic admission, ADR 0075).
const seed = new Seed(content);
for (const [slot, action] of [
  [181, 'take'],
  [3, 'board']
] as const) {
  seed.target(slot);
  seed.press(action);
  seed.advance(11 / 50);
}
seed.throttleKey(11);
seed.intent = { ...IDLE, pitch: 1 };
seed.advance(110 / 50);
seed.intent = IDLE;
seed.launchCraft();
for (
  let i = 0;
  i < 1000 && seed.snapshot.tourcraft!.flight!.mode !== 'space';
  i++
) {
  seed.advance(4 / 50);
  seed.drainSound();
}
seed.overEris();
const encoded = encodeTourcraftRecord(
  content,
  seed.captureResume(),
  'SPACE · EAGLE'
);

test('the EAGLE lands on ERIS from space, and a Save there Resumes after a reload', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(
    ({ encoded, key }) => {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, encoded);
      }
      let time = 0,
        next = 0;
      const callbacks = new Map<number, FrameRequestCallback>();
      window.requestAnimationFrame = callback => {
        callbacks.set(++next, callback);
        return next;
      };
      window.cancelAnimationFrame = id => {
        callbacks.delete(id);
      };
      window.dionClock = {
        step: milliseconds => {
          time += milliseconds;
          const pending = [...callbacks.values()];
          callbacks.clear();
          for (const callback of pending) {
            callback(time);
          }
        }
      };
    },
    { encoded, key: DION_STORAGE.resume }
  );
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await expect(screen).toHaveAttribute('data-playback', 'space');
  await page.evaluate(() => {
    for (let i = 0; i < 4; i++) {
      window.dionClock.step(220);
    }
  });
  await expect(screen).toHaveAttribute('data-location', '44');
  await expect(screen).toHaveAttribute('data-playback', 'surface');
  await page.keyboard.press('Space');
  const saved = await page.evaluate(
    key => JSON.parse(localStorage.getItem(key)!).snapshot.snapshot,
    DION_STORAGE.resume
  );
  expect(saved.location).toBe(44);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await expect(screen).toHaveAttribute('data-location', '44');
  await expect(screen).toHaveAttribute('data-playback', 'surface');
  const resumed = await page.evaluate(
    key => JSON.parse(localStorage.getItem(key)!).snapshot.snapshot,
    DION_STORAGE.resume
  );
  expect(resumed).toEqual(saved);
  expect(errors).toEqual([]);
});
