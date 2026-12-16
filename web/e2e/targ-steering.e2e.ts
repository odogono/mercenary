import { expect, test } from '@playwright/test';

import { flyToSurfacePoint } from '../playthrough/targ/flight.ts';
import { readState } from '../playthrough/targ/session.ts';
import { startFrom } from '../playthrough/targ/starts.ts';

test('the Dart turns and taxis when two frames render per simulation step', async ({
  page
}) => {
  // Align the first turn pulse with a render between simulation steps, as at 120 Hz.
  await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let last: number | undefined;
    let time = 0;
    let hz = 60;
    window.addEventListener('keydown', event => {
      if (event.code === 'ArrowRight') {
        hz = 120;
      }
    });
    window.requestAnimationFrame = callback =>
      raf(timestamp => {
        if (timestamp !== last) {
          last = timestamp;
          time += 1000 / hz;
        }
        callback(time);
      });
  });

  await startFrom(page, {
    assumes: [
      'Aboard the Dominion Dart at 09-06 facing 0.7 radians west of north'
    ],
    board: 1,
    heading: 0.7,
    place: { cellX: 9, cellZ: 6, kind: 'surface' }
  });
  const { x, z } = await readState(page);
  await flyToSurfacePoint(page, x, z - 500, { timeoutMs: 3000 });
  const end = await readState(page);
  expect(Math.hypot(end.x - x, end.z - (z - 500))).toBeLessThanOrEqual(220);
});
