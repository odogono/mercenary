import { expect, type Page } from '@playwright/test';

/// Reading and pressing a Targ session in the player's terms. Everything here reads what `#frame`
/// and `#panel-targ` publish; nothing writes play.

export const frame = (page: Page) => page.locator('#frame');
export const surface = (page: Page) => page.locator('#game-surface');

export interface TargState {
  readonly attacker: boolean;
  readonly benson: string;
  readonly carried: readonly number[];
  readonly cell: string;
  readonly clock: string;
  readonly colonyCraft: boolean;
  readonly craft: number | null;
  readonly credits: number;
  readonly doorwayTransition: string;
  readonly elapsed: number;
  readonly ending: string;
  readonly heading: number;
  readonly lift: string;
  readonly mode: string;
  readonly pitch: number;
  readonly poweramp: boolean;
  readonly room: number | null;
  readonly running: boolean;
  readonly ship: string;
  readonly speed: number;
  readonly throttle: number;
  readonly worldFlipped: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const readState = async (page: Page): Promise<TargState> =>
  page.evaluate(() => {
    const d = document.querySelector<HTMLElement>('#frame')!.dataset;
    const carriedText = (d['carried'] ?? '').trim();
    const roomText = d['room'] ?? '';
    const craftText = d['craft'] ?? '';
    return {
      attacker: d['attacker'] === 'true',
      benson: d['benson'] ?? '',
      carried: carriedText === '' ? [] : carriedText.split(' ').map(Number),
      cell: d['cell'] ?? '',
      clock: d['clock'] ?? '',
      colonyCraft: d['colonyCraft'] === 'true',
      craft: craftText === '' ? null : Number(craftText),
      credits: Number(d['credits'] ?? '0'),
      doorwayTransition: d['doorwayTransition'] ?? '',
      elapsed: Number(d['elapsed'] ?? '0'),
      ending: d['ending'] ?? 'activePlay',
      heading: Number(d['heading'] ?? '0'),
      lift: d['lift'] ?? '',
      mode: d['mode'] ?? 'grounded',
      pitch: Number(d['pitch'] ?? '0'),
      poweramp: d['poweramp'] === 'true',
      room: roomText === '' ? null : Number(roomText),
      running: d['running'] === 'true',
      ship: d['ship'] ?? '',
      speed: Number(d['speed'] ?? '0'),
      throttle: Number(d['throttle'] ?? '0'),
      worldFlipped: d['worldFlipped'] === 'true',
      x: Number(d['x'] ?? '0'),
      y: Number(d['y'] ?? '0'),
      z: Number(d['z'] ?? '0')
    };
  });

const simFpsInstalled = new WeakSet<Page>();

/// When `PLAYTHROUGH_SIM_FPS` is set (e.g. `PLAYTHROUGH_SIM_FPS=6`), pace `requestAnimationFrame`
/// callbacks to at most that cadence so `FixedStepClock` exercises multi-step catch-up frames
/// (10–15 × 1/60 s per rAF) deterministically. Completely inert when the env var is unset.
export const installSimFps = async (page: Page): Promise<void> => {
  const raw = process.env['PLAYTHROUGH_SIM_FPS'];
  if (raw === undefined || raw === '' || simFpsInstalled.has(page)) {
    return;
  }
  const fps = Number(raw);
  if (!Number.isFinite(fps) || fps <= 0) {
    return;
  }
  simFpsInstalled.add(page);
  await page.addInitScript(targetFps => {
    const nativeRaf = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    const frameMs = 1000 / targetFps;
    let nextId = 1;
    let lastDispatch = 0;
    let pending = false;
    const queue = new Map<number, FrameRequestCallback>();

    const flush = () => {
      nativeRaf(timestamp => {
        pending = false;
        lastDispatch = performance.now();
        const batch = [...queue.values()];
        queue.clear();
        for (const cb of batch) {
          cb(timestamp);
        }
      });
    };

    window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
      const id = nextId;
      nextId += 1;
      queue.set(id, callback);
      if (!pending) {
        pending = true;
        const wait = Math.max(0, lastDispatch + frameMs - performance.now());
        setTimeout(flush, wait);
      }
      return id;
    };

    window.cancelAnimationFrame = (id: number): void => {
      if (!queue.delete(id)) {
        nativeCancel(id);
      }
    };
  }, fps);
};

/// A New Game: navigate to `/`, commit Departure and click Skip to land at the crash site (08-08).
export const newGame = async (page: Page): Promise<void> => {
  await installSimFps(page);
  await page.goto('/');
  await expect(surface(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  if ((await surface(page).getAttribute('data-arrival')) === 'done') {
    return;
  }
  await page.keyboard.press('Space');
  await page.locator('#departure-skip').click();
  await expect(surface(page)).toHaveAttribute('data-arrival', 'done', {
    timeout: 30_000
  });
};

export const nextFrame = async (page: Page): Promise<void> => {
  await page.evaluate(
    () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  );
};

/// Wait for any in-progress Lift Journey or Doorway Transition to finish.
export const waitForSettled = async (
  page: Page,
  timeout = 15_000
): Promise<TargState> => {
  await expect
    .poll(
      async () => {
        const state = await readState(page);
        return state.lift === '' && state.doorwayTransition === '';
      },
      { intervals: [50], timeout }
    )
    .toBe(true);
  return readState(page);
};

/// Wait for the Benson Display to show `substring` (or match it exactly when `exact` is true),
/// polling on animation frames.
export const waitForBenson = async (
  page: Page,
  substring: string,
  timeoutSeconds = 60,
  options?: { readonly exact?: boolean }
): Promise<void> => {
  const exact = options?.exact ?? false;
  const seen = await page.evaluate(
    ({ exact, substring, timeout }) =>
      new Promise<boolean>(resolve => {
        const frameNode = document.querySelector<HTMLElement>('#frame')!;
        const panelNode = document.querySelector<HTMLElement>(
          '#panel-targ [data-field="message"]'
        );
        const deadline = performance.now() + timeout;
        const tick = () => {
          const frameText = (frameNode.dataset['benson'] ?? '').trim();
          const panelText = (panelNode?.textContent ?? '').trim();
          const matched = exact
            ? frameText === substring || panelText === substring
            : `${frameText} ${panelText}`.includes(substring);
          if (matched) {
            resolve(true);
          } else if (performance.now() > deadline) {
            resolve(false);
          } else {
            requestAnimationFrame(tick);
          }
        };
        tick();
      }),
    { exact, substring, timeout: timeoutSeconds * 1000 }
  );
  if (!seen) {
    const state = await readState(page);
    throw new Error(
      `the Benson Display never showed "${substring}"; it reads "${state.benson}"`
    );
  }
};

/// Wait for the session's simulation clock (`#frame[data-elapsed]`) to advance by `seconds`.
export const waitForSimSeconds = async (
  page: Page,
  seconds: number,
  wallTimeoutMs = 30_000
): Promise<void> => {
  const start = (await readState(page)).elapsed;
  await expect
    .poll(async () => (await readState(page)).elapsed - start, {
      intervals: [100],
      timeout: wallTimeoutMs
    })
    .toBeGreaterThanOrEqual(seconds);
};

/// Hurry Benson messages along on foot with Space (on foot only: aboard, Space shuts throttle).
export const skipMessages = async (
  page: Page,
  count: number
): Promise<void> => {
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press('Space');
    await nextFrame(page);
  }
};

/// Toggle the Run mode (`KeyR`) to match `want`.
export const ensureRunning = async (
  page: Page,
  want: boolean
): Promise<void> => {
  const state = await readState(page);
  if (state.running !== want) {
    await page.keyboard.press('KeyR');
    await expect
      .poll(async () => (await readState(page)).running, { timeout: 3000 })
      .toBe(want);
  }
};

/// Press a key repeatedly until `done` succeeds.
export const pressUntil = async (
  page: Page,
  key: string,
  done: () => Promise<boolean>,
  what: string,
  timeout = 15_000
): Promise<void> => {
  try {
    await expect
      .poll(
        async () => {
          if (await done()) {
            return true;
          }
          await page.keyboard.press(key);
          await page.waitForTimeout(150);
          return done();
        },
        { intervals: [150], timeout }
      )
      .toBe(true);
  } catch {
    const state = await readState(page);
    throw new Error(
      `${what}: pressing ${key} never took; room=${state.room}, craft=${state.craft}, carried=[${state.carried.join(',')}], benson="${state.benson}"`
    );
  }
};

/// Opt-in overrides for Evidence Playthroughs that intentionally trigger a hostile craft or Room
/// 127's World Flip. Both default to `false` so Solution Playthroughs fail fast.
export interface SafetyOverrides {
  readonly allowHostile?: boolean;
  readonly allowWorldFlip?: boolean;
}

/// Fail fast if a hostile attacking craft spawned or Room 127 flipped world controls, unless the
/// corresponding override is explicitly enabled.
export const assertNoHostile = async (
  page: Page,
  options?: SafetyOverrides
): Promise<void> => {
  const state = await readState(page);
  if (state.attacker && !options?.allowHostile) {
    throw new Error('a hostile attacking craft spawned during the run');
  }
  if (state.worldFlipped && !options?.allowWorldFlip) {
    throw new Error('entered Room 127 and flipped world controls unexpectedly');
  }
};
