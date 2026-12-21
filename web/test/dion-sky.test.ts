import { expect, test } from 'bun:test';

import { dionDay, dionStars } from '../src/dion/sky.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';

const content = await loadTestTourcraftContent();

test('samples the full fractional METIS phase and keeps coordinate caches through restore', async () => {
  const initial = await TourcraftSession.create(content);
  // One frame in: the opening's restore checks every Body's phase against the fresh game.
  initial.advance(11 / 50);
  initial.deliverEvents(() => true);
  const record = initial.captureResume();
  const [{ sky }] = initial.frameInputs();
  const phase = 0x00_bc_ff_f0;
  expect(dionDay({ ...sky, phase })).toBe(true);
  expect(dionDay({ ...sky, phase: phase + 0x3_b0 })).toBe(false);
  const metis = record.snapshot.location / 4;
  const uninterrupted = await TourcraftSession.create(content, {
    ...record,
    snapshot: {
      ...record.snapshot,
      phase,
      // TOURCRAFT keeps every Body's phase; the snapshot's is the bound Body's.
      tourcraft: {
        ...record.snapshot.tourcraft!,
        phases: record.snapshot.tourcraft!.phases.map((p, i) =>
          i === metis ? phase : p
        )
      }
    }
  });
  uninterrupted.advance(1 / 50);
  expect(uninterrupted.snapshot.phase).toBe(phase + 0x3_b0);
  expect(uninterrupted.snapshot.day).toBe(true); // the sampled frame has not run.
  uninterrupted.deliverEvents(() => true);
  const restored = await TourcraftSession.create(
    content,
    uninterrupted.captureResume()
  );
  uninterrupted.advance(10 / 50);
  restored.advance(10 / 50);
  uninterrupted.deliverEvents(() => true);
  restored.deliverEvents(() => true);
  expect(restored.captureResume()).toEqual(uninterrupted.captureResume());
  expect(restored.snapshot.day).toBe(false);
  expect(dionStars(sky, 0, 511).length).toBe(44);
  expect(dionStars(sky, 768, 511).length).toBe(49);
});
