import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { DION_STORAGE } from '../src/dion/save.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { encodeTourcraftRecord } from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { payloadBytes } from '../test/payload-bytes.ts';
import { installDionClock } from './dion-clock.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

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
  /// The System state at the original's Body Landing entry `$5A15E` over Eris (#1065),
  /// stopped with hold cleared so the next space frame runs Body Landing through the scan.
  /// Mirrors `overEris` in `test/dion-eris.test.ts`: manual flight holds no pending arrival (#1075).
  overEris() {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          arrival: null,
          craft: {
            ...f.craft,
            speed: 0xff_00_10_00,
            throttle: 0xff_00_10_00
          },
          space: {
            ...f.space,
            hold: 0,
            x: 238_813,
            y: 93,
            z: 719_032
          }
        },
        // The Save carries the craft owner too, so it must agree with the stopped craft.
        owners: {
          ...e.owners,
          craft: {
            ...e.owners['craft'],
            speed: 0xff_00_10_00,
            throttle: 0xff_00_10_00
          }
        },
        // Subtract four ticks of Eris's rotation rate (321) so `phases[11]` equals `$1D727C`
        // when the next EAGLE frame runs.
        phases: e.phases.map((p, i) =>
          i === 44 / 4 ? 0x1d_72_7c - 4 * 321 : p
        )
      }
    };
  }
}

// Board the EAGLE on METIS and fly it into space in the session, as the unit tests do; the
// state over Eris is set from #1065's landing entry (synthetic admission, ADR 0075).
const seed = await Seed.create(content);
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
  await installDionClock(page);
  await page.addInitScript(
    ({ encoded, key }) => {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, encoded);
      }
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
