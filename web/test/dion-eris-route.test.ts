import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { CADENCE_SHIFT, ERIS_ROUTE, replayRoute } from './dion-eris-route.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1076: Dion replays #1065's recorded METIS-to-ERIS route from a New Game on the route's own
/// inputs, with no seeded position or arrival
/// (docs/research/mercenary-iii-eris-body-landing.md, The route).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const { boarded, landingFrame, landingSystem, trace } = ERIS_ROUTE;
const before = (word: number) => (w: number, given: number) =>
  given < boarded && w === word;
const aboard = (word: number) => (w: number, given: number) =>
  given >= boarded && w === word;

test('the recorded route takes KEY181, boards the EAGLE and leaves METIS on the original’s frames', async () => {
  const s = await TourcraftSession.create(content);
  // Backed up to the prison's rear wall: eye Z 70,290,288 at frame 75.
  let given = replayRoute(s, before(75));
  expect(s.snapshot.eye).toEqual([165_773_321, 63, 70_290_288]);
  given = replayRoute(s, before(83), given);
  expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(181);
  // Boarded at frame 390: the eye snaps to the EAGLE's seat, yaw 700.
  given = replayRoute(s, aboard(0), given);
  expect(s.snapshot.eye).toEqual([165_773_187, 63, 70_290_566]);
  expect(s.snapshot.tourcraft!.flight).toMatchObject({
    craft: { yaw: 700 },
    mode: 'surface',
    pilot: 'eagle'
  });
  // Selector 2 and Body `$FFFF` at frame 491.
  given = replayRoute(s, aboard(491), given);
  expect(s.snapshot.location).toBe(60);
  replayRoute(s, aboard(492), given);
  expect(s.snapshot.location).toBe(65_535);
  expect(s.snapshot.tourcraft!.flight!.mode).toBe('space');
});

test('the recorded route lands the EAGLE on ERIS, and the Body Landing Resumes', async () => {
  const s = await TourcraftSession.create(content);
  const given = replayRoute(s, aboard(landingFrame - 1));
  // The original's loop top before Body Landing, in System units.
  expect(s.snapshot.eye).toEqual([...trace.get(landingFrame - 1)!]);
  replayRoute(s, aboard(landingFrame), given);
  // #1075: Body Landing `$5A15E` completes at the end of the triggering space frame,
  // publishing the exact landing point at `landingFrame` (f1043), with priorPose equal to it.
  const flight = s.snapshot.tourcraft!.flight!;
  expect([flight.space.x, flight.space.y, flight.space.z]).toEqual([
    ...landingSystem
  ]);
  expect(flight.craft.yaw).toBe(683);
  expect(s.snapshot.location).toBe(44);
  expect(flight).toMatchObject({
    arrival: null,
    body: 44,
    mode: 'surface',
    pilot: 'eagle'
  });
  expect(s.snapshot.tick).toBe(8462);
  const [lx, ly, lz] = trace.get(landingFrame)!;
  expect(s.snapshot.eye).toEqual([lx - CADENCE_SHIFT, ly, lz]);
  expect(flight.priorPose).toEqual(s.snapshot.eye);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(18);
  expect(s.snapshot.tourcraft!.carry.stack).toContain(181);
  expect(
    (await TourcraftSession.create(content, s.captureResume())).snapshot
  ).toEqual(s.snapshot);
  for (let word = landingFrame + 1; word <= landingFrame + 5; word += 1) {
    replayRoute(s, aboard(word), ERIS_ROUTE.inputs.length);
    // Subsequent surface passes match the original's loop tops but for Eris's turn.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([x - CADENCE_SHIFT, y, z]);
  }
  expect(
    (await TourcraftSession.create(content, s.captureResume())).snapshot
  ).toEqual(s.snapshot);
});

test('a Save made in space Resumes to the same Body Landing on ERIS', async () => {
  const s = await TourcraftSession.create(content);
  // Between the second and third legs of the crossing, under throttle 9.
  const given = replayRoute(s, aboard(720));
  expect(s.snapshot.location).toBe(65_535);
  const resumed = await TourcraftSession.create(content, s.captureResume());
  expect(resumed.snapshot).toEqual(s.snapshot);
  replayRoute(s, aboard(landingFrame), given);
  replayRoute(resumed, aboard(landingFrame), given);
  expect(resumed.snapshot.location).toBe(44);
  expect(resumed.snapshot).toEqual(s.snapshot);
});
