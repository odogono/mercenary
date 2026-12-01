import type { Page } from '@playwright/test';

/// Dion's frame loop under the test's hand: `requestAnimationFrame` only queues, and
/// `window.dionClock.step(ms)` advances the clock by `ms` and runs what was queued, so every
/// pass a test sees is one it stepped. Install it before `page.goto`.

declare global {
  interface Window {
    dionClock: { step: (milliseconds: number) => void };
  }
}

export const installDionClock = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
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
  });
};
