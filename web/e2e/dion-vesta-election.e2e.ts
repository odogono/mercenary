import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { DION_STORAGE } from '../src/dion/save.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { encodeTourcraftRecord } from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';

/// #1086: the REGISTRATION CARD in the browser. The CANDIDATE'S LOG is taken and opened in a
/// seeded session at the ELECTION REGISTRAR (synthetic admission, ADR 0075); the name and
/// Return are real keys.

const content = await loadTourcraftContent(
  async path => {
    const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
    return { text, value: JSON.parse(text) };
  },
  async pathname => new Uint8Array(await (await fetch(pathname)).arrayBuffer())
);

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
}

const seed = new Seed(content);
seed.advance(11 / 50);
seed.placeAtObject(89);
seed.target(89);
seed.press('take');
seed.advance(44 * (11 / 50));
seed.press('activate');
seed.advance(10 * (11 / 50));
seed.drainSound();
if (!seed.registrationOpen) {
  throw new Error('the REGISTRATION CARD did not open in the seed');
}
const encoded = encodeTourcraftRecord(
  content,
  seed.captureResume(),
  'VESTA · REGISTRAR'
);

const saved = (page: import('@playwright/test').Page) =>
  page.evaluate(
    key => JSON.parse(localStorage.getItem(key)!).snapshot.snapshot.narrative,
    DION_STORAGE.resume
  );

test('a name typed on the REGISTRATION CARD and Return register the candidate, and Resume (#1086)', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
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
  await expect(screen).toHaveAttribute('data-location', '56');
  for (const key of ['KeyA', 'KeyC', 'KeyA', 'KeyR']) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Backspace');
  await page.keyboard.press('KeyR');
  await expect
    .poll(async () => (await saved(page)).name, { timeout: 10_000 })
    .toBe('ACAR      ');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await saved(page)).flags[10], { timeout: 10_000 })
    .toBe(true);
  const registered = await saved(page);
  expect(registered.nameCursor).toBe(4);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  const resumed = await saved(page);
  expect(resumed.flags[10]).toBe(true);
  expect(resumed.name).toBe('ACAR      ');
  expect(errors).toEqual([]);
});
