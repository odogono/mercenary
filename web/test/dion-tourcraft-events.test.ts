import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { comparableResume, until } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);
test('a declined ordered delivery survives Save and repeated R13 retriggers retain identity', async () => {
  const control = await TourcraftSession.create(content);
  until(control, () => control.snapshot.reveal === 0);
  control.press('activate');
  control.advance(11 / 50);
  control.advance(64 / 50);
  control.press('star');
  control.advance(11 / 50);
  const before = control.captureResume();
  control.deliverEvents(() => false);
  expect(comparableResume(control.captureResume())).toEqual(
    comparableResume(before)
  );
  const restored = await TourcraftSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, before, 'pending'),
      content
    ).snapshot
  );
  const requests = before.snapshot.tourcraft!.events.pending.flatMap(b =>
    b.writes.filter(w => w.register === 13)
  );
  expect(requests).toEqual([
    { register: 13, value: 9 },
    { register: 13, value: 9 }
  ]);
  const left: unknown[] = [],
    right: unknown[] = [];
  control.deliverEvents(batch => {
    left.push(batch);
    return true;
  });
  restored.deliverEvents(batch => {
    right.push(batch);
    return true;
  });
  expect(right).toEqual(left);
  expect(comparableResume(restored.captureResume())).toEqual(
    comparableResume(control.captureResume())
  );
  expect(restored.snapshot.tourcraft!.events.deliveredEnvelope).not.toBeNull();
  for (let tick = 0; tick < 100; tick++) {
    control.advance(1 / 50);
    restored.advance(1 / 50);
    expect(restored.drainSound()).toEqual(control.drainSound());
    expect(comparableResume(restored.captureResume())).toEqual(
      comparableResume(control.captureResume())
    );
  }
});
