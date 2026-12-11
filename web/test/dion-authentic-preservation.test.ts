import { createHash } from 'node:crypto';
import { expect, test } from 'bun:test';

import { dionRenderCheckpoints } from './dion-render-checkpoints.ts';
import baseline from './fixtures/dion-authentic-672.json';

const hash = (bytes: Uint8Array | Uint8ClampedArray) =>
  createHash('sha256').update(bytes).digest('hex');
/// The candidate's distance comes from `Math.hypot`, which is not correctly rounded: its
/// last bit differs between platforms, so it is compared to a millionth.
const settled = <C extends { readonly distance: number } | null>(
  candidate: C
): C =>
  candidate && { ...candidate, distance: Math.round(candidate.distance * 1e6) };

test('Authentic preserves every captured index, palette, composed pixel and planner result along the #672 journeys', async () => {
  let count = 0;
  for await (const { name, planned, rgba } of dionRenderCheckpoints()) {
    const expected = baseline.checkpoints.find(item => item.name === name)!;
    // `lit` (#1114) is a readout, not a planner result the baseline pins.
    const { lit: _lit, ...stats } = planned.stats;
    expect({
      candidate: settled(planned.candidate),
      horizonRow: planned.horizonRow,
      indexed: hash(planned.frame.pixels),
      land: planned.land,
      name,
      palette: planned.palette,
      rgba: hash(rgba),
      stats
    }).toEqual({ ...expected, candidate: settled(expected.candidate) });
    count += 1;
  }
  expect(count).toBe(18);
});
