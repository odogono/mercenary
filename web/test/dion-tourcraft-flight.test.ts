import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftFlight } from '../src/dion/tourcraftFlight.ts';
import { payloadBytes } from './payload-bytes.ts';

const root = resolve(import.meta.dir, '../..');
const content = await loadTourcraftContent(async path => {
  const text = readFileSync(resolve(root, `.${path}`), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

test('replays the supported craft journey without steering or phase deadlines', () => {
  const flight = new TourcraftFlight(content);
  const transitions: [number, string][] = [];
  const keys: number[] = [];
  for (let frame = 0; frame <= 928; frame += 1) {
    const before = flight.state.mode;
    flight.frame(0);
    if (flight.consumedKey !== null) {
      keys.push(flight.consumedKey);
    }
    if (flight.state.mode !== before) {
      transitions.push([frame, flight.state.mode]);
    }
  }
  expect(transitions).toEqual([
    [139, 'space'],
    [462, 'surface'],
    [927, 'foot']
  ]);
  expect(flight.state.craft).toMatchObject({
    x: 0x0a_b2_93_c2,
    y: 63,
    yaw: 0xfd_79,
    z: 0x06_23_8b_ef
  });
  expect(flight.state.nextAction).toBe(134);
  // The recorded keys reach the last-key latch as consumed (`$56610`), ending with Leave `$26`
  // (#1099).
  expect(keys.at(-1)).toBe(0x26);
  expect(flight.state.body).toBe(100);
});

test('replays the return from TOLOSA to METIS at the strict atomic frames (#1254)', () => {
  // docs/research/mercenary-iii-tourcraft-return-timing.md (#1269): space entry at 100,
  // Body Landing and Body Entry on METIS at 351 with the rotation subtraction skipped,
  // recorded Leave at 856, first on-foot top at 857.
  const flight = new TourcraftFlight(content, '$66E4E');
  expect(flight.state.body).toBe(100);
  const transitions: [number, string][] = [];
  const keys: number[] = [];
  let contact: number | null = null;
  for (let frame = 0; frame <= 857; frame += 1) {
    const before = flight.state.mode;
    // A Body Rotation the playback must ignore: `$4EF3C` skips the subtraction.
    flight.frame(0, undefined, undefined, () => 0x12_34);
    if (flight.consumedKey !== null) {
      keys.push(flight.consumedKey);
    }
    if (flight.state.mode !== before) {
      transitions.push([frame, flight.state.mode]);
    }
    if (
      contact === null &&
      flight.state.body === 60 &&
      flight.state.craft.contact !== 0
    ) {
      contact = frame + 1;
    }
  }
  expect(transitions).toEqual([
    [100, 'space'],
    [351, 'surface'],
    [856, 'foot']
  ]);
  // Contact is first nonzero at the top of frame 820.
  expect(contact).toBe(820);
  expect(flight.state.craft).toMatchObject({
    x: 0x09_e1_79_98,
    y: 63,
    yaw: 0xfd_f5,
    z: 0x04_2a_7c_0b
  });
  expect(flight.state.nextAction).toBe(113);
  expect(keys.at(-1)).toBe(0x26);
  expect(flight.state.body).toBe(60);
  expect(flight.state.stream).toBe('$66E4E');
});
