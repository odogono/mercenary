import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  VESTA_CADENCE_SHIFT,
  VESTA_ROUTE,
  replayRoute
} from './dion-eris-route.ts';
import { frames } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1086: playing on VESTA. #1084's recorded route lands the EAGLE there from a New Game on
/// the original's inputs, and Politburo City's taxis drive as the original's do
/// (docs/research/mercenary-iii-vesta-body-landing.md; the ledger
/// research/mercenary-iii-st/vesta-body-landing-evidence.json).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const ledger = JSON.parse(
  readFileSync(
    new URL(
      '../../research/mercenary-iii-st/vesta-body-landing-evidence.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  readonly registration: {
    readonly taxiTrace: readonly {
      readonly frame: number;
      readonly taxis: readonly {
        readonly slot: number;
        readonly x: number;
        readonly yaw: number;
        readonly z: number;
      }[];
    }[];
  };
};

const { boarded, landingFrame, landingSystem, trace } = VESTA_ROUTE;
const aboard = (word: number) => (w: number, given: number) =>
  given >= boarded && w === word;
const restore = async (s: TourcraftSession) =>
  TourcraftSession.create(content, s.captureResume());
const taxis = (s: TourcraftSession) =>
  s.snapshot.tourcraft!.buses!.buses.map(b => ({
    slot: b.slot,
    x: b.position[0],
    yaw: b.yaw,
    z: b.position[2]
  }));

test('the recorded route lands the EAGLE on VESTA, with Politburo City’s services installed', async () => {
  const s = await TourcraftSession.create(content);
  const given = replayRoute(s, aboard(landingFrame), 0, VESTA_ROUTE);
  // Body Landing `$5A15E`: the System position the original lands from, and the exact
  // landing point published at `landingFrame` (#1075).
  const flight = s.snapshot.tourcraft!.flight!;
  expect([flight.space.x, flight.space.y, flight.space.z]).toEqual([
    ...landingSystem
  ]);
  expect(s.snapshot.location).toBe(56);
  expect(flight.mode).toBe('surface');
  const [lx, ly, lz] = trace.get(landingFrame)!;
  expect(s.snapshot.eye).toEqual([(lx - VESTA_CADENCE_SHIFT) >>> 0, ly, lz]);
  expect(flight.priorPose).toEqual(s.snapshot.eye);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  for (let word = landingFrame + 1; word <= landingFrame + 5; word += 1) {
    replayRoute(s, aboard(word), given, VESTA_ROUTE);
    // VESTA has turned further by Dion's fixed cadence; every other value is the original's.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([(x - VESTA_CADENCE_SHIFT) >>> 0, y, z]);
  }
  expect(s.snapshot.location).toBe(56);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(5);
  // The f1247 capture: the taxis at their routes' first points, Y 25, and the passenger rows.
  expect(taxis(s)).toEqual([
    { slot: 16, x: 0x4_3b_80_00, yaw: 192, z: 0x1_37_80_80 },
    { slot: 17, x: 0x4_42_80_00, yaw: 64, z: 0x1_37_7f_80 },
    { slot: 18, x: 0x4_42_80_00, yaw: 64, z: 0x1_36_7f_80 }
  ]);
  const residents = new Map(
    s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
  );
  for (const slot of [16, 17, 18]) {
    expect(residents.get(slot)).toMatchObject({
      bodyOffset: 56,
      model: 318
    });
    expect(residents.get(slot)!.position[1]).toBe(25);
  }
  expect(residents.get(13)).toMatchObject({ bodyOffset: 56, cell: 4 });
  expect(residents.get(14)).toMatchObject({ bodyOffset: 56, cell: 55 });
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('Politburo City’s taxis drive the original’s routes at the original’s pace', async () => {
  // The registration run stood the player at the CANDIDATE'S LOG (89), ELECTION REGISTRAR
  // Floor 1, through the object-destination path; Dion stands there the same way.
  const s = await TourcraftSession.create(content);
  frames(s);
  expect(s.placeAtObject(89).kind).toBe('placed');
  expect(s.snapshot.location).toBe(56);
  expect(s.snapshot.cell).toBe(0x45);
  const [first, ...rest] = ledger.registration.taxiTrace;
  // The stand and the first capture are not frame-locked: find the frame the first matches.
  let found = false;
  for (let i = 0; i < 40 && !found; i += 1) {
    found = Bun.deepEquals(taxis(s), first!.taxis);
    if (!found) {
      frames(s);
    }
  }
  expect(found).toBe(true);
  // From there every capture matches at its own frame word, through stretches with a taxi in
  // the player's cell (one step a frame) and without one (sixteen).
  let at = first!.frame;
  for (const capture of rest) {
    frames(s, capture.frame - at);
    at = capture.frame;
    expect(taxis(s), `frame ${capture.frame}`).toEqual([...capture.taxis]);
  }
});

test('a Save made while Politburo City’s taxis drive Resumes to the same future', async () => {
  const s = await TourcraftSession.create(content);
  frames(s);
  s.placeAtObject(89);
  frames(s, 37);
  const resumed = await restore(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
  frames(s, 200);
  frames(resumed, 200);
  expect(resumed.snapshot).toEqual(s.snapshot);
  expect(taxis(resumed)).toEqual(taxis(s));
});
