import { expect, test, type Page } from '@playwright/test';

import {
  CADENCE_SHIFT,
  CLOTHO_CADENCE_SHIFT,
  CLOTHO_ROUTE,
  DAMOCLES_CADENCE_SHIFT,
  DAMOCLES_ROUTE,
  DION_CADENCE_SHIFT,
  DION_ROUTE,
  ERIS_ROUTE,
  GAEA_CADENCE_SHIFT,
  GAEA_ROUTE,
  KEY_CODES,
  VESTA_CADENCE_SHIFT,
  VESTA_ROUTE,
  stickCodes,
  type RecordedRoute
} from '../test/dion-eris-route.ts';
import { installDionClock } from './dion-clock.ts';

/// #1076: a New Game flown from METIS to ERIS on #1065's recorded inputs alone, pressed as keys
/// at the top of each input's frame, as `$7180` counts it. Nothing is seeded: no Save, no
/// position, no arrival. The clock is stepped one tick at a time, so every input lands on its
/// frame.

/// Step a tick at a time until the frame word reads `word`: the top of that frame.
const toFrame = async (page: Page, word: number): Promise<void> => {
  const reached = await page.evaluate(word => {
    const screen = document.getElementById('screen')!;
    for (let tick = 0; tick < 12_000; tick += 1) {
      if (screen.dataset['frameWord'] === String(word)) {
        return true;
      }
      window.dionClock.step(20);
    }
    return false;
  }, word);
  expect(reached, `frame ${word} reached`).toBe(true);
};

/// Give the route's inputs from `from`, stopping at the top of `until` with its inputs not yet
/// given; returns how many have been given.
const replay = async (
  page: Page,
  held: Set<string>,
  until: { readonly given: number; readonly word: number } | null,
  from: number,
  route: RecordedRoute = ERIS_ROUTE
): Promise<number> => {
  let given = from;
  for (const input of route.inputs.slice(from)) {
    if (until !== null && given >= until.given && input.frame >= until.word) {
      break;
    }
    await toFrame(page, input.frame);
    if (input.kind === 'stick') {
      const codes = stickCodes(input.value);
      for (const code of [...held].filter(code => !codes.includes(code))) {
        await page.keyboard.up(code);
        held.delete(code);
      }
      for (const code of codes.filter(code => !held.has(code))) {
        await page.keyboard.down(code);
        held.add(code);
      }
    } else {
      await page.keyboard.press(KEY_CODES[input.value]!);
    }
    given += 1;
  }
  if (until !== null) {
    await toFrame(page, until.word);
  }
  return given;
};

const readouts = (page: Page) =>
  page.evaluate(() => {
    const { frameWord, location, playback, tick, x, z } =
      document.getElementById('screen')!.dataset;
    return { frameWord, location, playback, tick, x, z };
  });

test('the EAGLE flies from METIS to ERIS on the recorded route’s keys, and Resumes on the way and on landing', async ({
  page
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await expect(screen).toHaveAttribute('data-location', '60');
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();

  // Halfway across, under throttle 9: a reload Resumes in space and the route goes on.
  const given = await replay(
    page,
    held,
    { given: ERIS_ROUTE.boarded, word: 720 },
    0
  );
  await expect(screen).toHaveAttribute('data-playback', 'space');
  const inSpace = await readouts(page);
  // A reload lets go of every key; the route holds none at either point.
  expect([...held]).toEqual([]);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => window.dionClock.step(0));
  expect(await readouts(page)).toEqual(inSpace);

  await replay(page, held, null, given);
  await toFrame(page, ERIS_ROUTE.landingFrame + 1);
  const [x, , z] = ERIS_ROUTE.trace.get(ERIS_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(ERIS_ROUTE.landingFrame + 1),
    location: '44',
    playback: 'surface',
    tick: '8466',
    x: String(x - CADENCE_SHIFT),
    z: String(z)
  });
  // A reload lets go of every key; the route holds none at either point.
  expect([...held]).toEqual([]);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => window.dionClock.step(0));
  expect(await readouts(page)).toEqual(landed);
  expect(errors).toEqual([]);
});

test('the EAGLE flies on from ERIS to VESTA on the recorded route’s keys, lands among Politburo City’s taxis, and Resumes there (#1086)', async ({
  page
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();
  await replay(page, held, null, 0, VESTA_ROUTE);
  await toFrame(page, VESTA_ROUTE.landingFrame + 1);
  const [x, , z] = VESTA_ROUTE.trace.get(VESTA_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(VESTA_ROUTE.landingFrame + 1),
    location: '56',
    playback: 'surface',
    tick: '9282',
    x: String((x - VESTA_CADENCE_SHIFT) >>> 0),
    z: String(z)
  });
  expect([...held]).toEqual([]);
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => window.dionClock.step(0));
  expect(await readouts(page)).toEqual(landed);
  expect(errors).toEqual([]);
});

/// Save to slot 1, advance 200 frames, Load slot 1 back, and verify Session Resume on reload.
const saveLoadAndResume = async (
  page: Page,
  screen: ReturnType<Page['locator']>,
  landed: Awaited<ReturnType<typeof readouts>>,
  landingFrame: number
): Promise<void> => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'SAVE / LOAD' }).click();
  await page.locator('[data-slot="1"] [data-action="save"]').click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await toFrame(page, landingFrame + 201);
  expect(await readouts(page)).not.toEqual(landed);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'SAVE / LOAD' }).click();
  await page.locator('[data-slot="1"] [data-action="load"]').click();
  await expect(screen).toHaveAttribute(
    'data-frame-word',
    String(landingFrame + 1)
  );
  await page.evaluate(() => window.dionClock.step(0));
  expect(await readouts(page)).toEqual(landed);
  // Session Resume: a reload stands where the Load left it.
  await page.reload();
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => window.dionClock.step(0));
  expect(await readouts(page)).toEqual(landed);
};

test('the EAGLE flies on from VESTA to DAMOCLES on the recorded route’s keys, lands on its open surface, and Resumes there (#1113)', async ({
  page
}) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();
  await replay(page, held, null, 0, DAMOCLES_ROUTE);
  await toFrame(page, DAMOCLES_ROUTE.landingFrame + 1);
  const [x, , z] = DAMOCLES_ROUTE.trace.get(DAMOCLES_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(DAMOCLES_ROUTE.landingFrame + 1),
    location: '116',
    playback: 'surface',
    tick: '33470',
    x: String((x - DAMOCLES_CADENCE_SHIFT) >>> 0),
    z: String(z)
  });
  expect([...held]).toEqual([]);
  // A Slot Save and Session Resume on DAMOCLES (ADR 0073).
  await saveLoadAndResume(page, screen, landed, DAMOCLES_ROUTE.landingFrame);
  expect(errors).toEqual([]);
});

test('the EAGLE flies on from ERIS to CLOTHO on the recorded route’s keys, lands in CLOTHO NEW TOWN’s workspace, and Resumes there (#1136)', async ({
  page
}) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();
  await replay(page, held, null, 0, CLOTHO_ROUTE);
  await toFrame(page, CLOTHO_ROUTE.landingFrame + 1);
  const [x, , z] = CLOTHO_ROUTE.trace.get(CLOTHO_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(CLOTHO_ROUTE.landingFrame + 1),
    location: '24',
    playback: 'surface',
    tick: '12342',
    x: String((x - CLOTHO_CADENCE_SHIFT) >>> 0),
    z: String(z)
  });
  expect([...held]).toEqual([]);
  // A Slot Save and Session Resume on CLOTHO (ADR 0073).
  await saveLoadAndResume(page, screen, landed, CLOTHO_ROUTE.landingFrame);
  expect(errors).toEqual([]);
});

test('the EAGLE flies on from ERIS to GAEA on the recorded route’s keys, lands in UR CITY’s workspace, and Resumes there (#1154)', async ({
  page
}) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();
  await replay(page, held, null, 0, GAEA_ROUTE);
  await toFrame(page, GAEA_ROUTE.landingFrame + 1);
  const [x, , z] = GAEA_ROUTE.trace.get(GAEA_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(GAEA_ROUTE.landingFrame + 1),
    location: '32',
    playback: 'surface',
    // GAEA lands at tick 11,350, so landingFrame + 1 is 11,354 (+4 flown cadence under
    // ADR 0058). FixedStepClock steps at 60 Hz while the session steps at 50 Hz, so every
    // 5th 20 ms step runs two 1/60 s sub-steps and advances two ticks (11,353 -> 11,355).
    tick: '11355',
    x: String((x - GAEA_CADENCE_SHIFT) >>> 0),
    z: String(z)
  });
  expect([...held]).toEqual([]);
  // A Slot Save and Session Resume on GAEA (ADR 0073).
  await saveLoadAndResume(page, screen, landed, GAEA_ROUTE.landingFrame);
  expect(errors).toEqual([]);
});

test('the EAGLE flies on from ERIS to DION on the recorded route’s keys, lands in DION EAST’s workspace, and Resumes there (#1163)', async ({
  page
}) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await installDionClock(page);
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  await page.evaluate(() => window.dionClock.step(0));
  const held = new Set<string>();
  await replay(page, held, null, 0, DION_ROUTE);
  await toFrame(page, DION_ROUTE.landingFrame + 1);
  const [x, , z] = DION_ROUTE.trace.get(DION_ROUTE.landingFrame + 1)!;
  const landed = await readouts(page);
  expect(landed).toEqual({
    frameWord: String(DION_ROUTE.landingFrame + 1),
    location: '16',
    playback: 'surface',
    tick: '12098',
    x: String((x - DION_CADENCE_SHIFT) >>> 0),
    z: String(z)
  });
  expect([...held]).toEqual([]);
  // A Slot Save and Session Resume on DION (ADR 0073).
  await saveLoadAndResume(page, screen, landed, DION_ROUTE.landingFrame);
  expect(errors).toEqual([]);
});
