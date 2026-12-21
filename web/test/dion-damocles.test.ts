import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame, type DionFrameWorld } from '../src/dion/frame.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import {
  DAMOCLES_CADENCE_SHIFT,
  DAMOCLES_ROUTE,
  replayRoute
} from './dion-eris-route.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1113: playing on DAMOCLES, the first admitted Body with no workspace. #1110's recorded
/// route lands the EAGLE there from a New Game on the original's inputs; the RED BEACON
/// flashes while its locator is carried; and taking the PULVIN ORE runs pickup script `$18`
/// (docs/research/mercenary-iii-damocles-body-landing.md; the ledger
/// research/mercenary-iii-st/damocles-body-landing-evidence.json).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const DAMOCLES = 116;
const LOCATOR = 41;
const ORE = 127;

class DamoclesSession extends TourcraftSession {
  /// Select `slot` as the candidate in reach, as standing beside it does.
  target(slot: number): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 0, slot },
      tourcraft: {
        ...this.state.tourcraft!,
        owners: {
          ...this.state.tourcraft!.owners,
          candidate: { regionFlags: 0x40_00 }
        }
      }
    };
  }
  /// The bound frame world, as the planners read it.
  get world(): DionFrameWorld {
    return this.content.world as DionFrameWorld;
  }
  /// Turn on the spot, as the turn keys do, until the heading is within 6 of `heading`.
  face(heading: number): void {
    for (let i = 0; i < 400; i += 1) {
      const off =
        ((((heading - this.snapshot.heading) % 1024) + 1536) % 1024) - 512;
      if (Math.abs(off) <= 6) {
        break;
      }
      this.intent = { ...IDLE, turn: off > 0 ? 1 : -1 };
      frames(this);
    }
    this.intent = IDLE;
    frames(this);
  }
  /// Register as a candidate, as Chapter 3 does: flag 10 and a name.
  registered(name: string): void {
    const flags = [...this.narrative.state.flags];
    flags[10] = true;
    this.narrative.state = {
      ...this.narrative.state,
      flags,
      name: name.padEnd(10),
      nameCursor: name.length
    };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
}

/// A Save through the codec, restored as a Load would.
const restore = async (s: TourcraftSession) =>
  DamoclesSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );
/// Every message the bar shows over `count` frames.
const messages = (s: TourcraftSession, count: number): string[] => {
  const seen: string[] = [];
  let serial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < count; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    if (s.snapshot.narrative.message.serial !== serial) {
      serial = s.snapshot.narrative.message.serial;
      seen.push(s.snapshot.narrative.message.text);
    }
  }
  return seen;
};
/// Take `slot` where it lies, stood there by the console's `goto object`.
const take = (s: DamoclesSession, slot: number) => {
  expect(s.placeAtObject(slot).kind).toBe('placed');
  s.target(slot);
  press(s, 'take');
  frames(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(slot);
};

test('the recorded route lands the EAGLE on DAMOCLES, 64 cells west of the original', async () => {
  const s = await TourcraftSession.create(content);
  const { boarded, landingFrame, landingSystem, trace } = DAMOCLES_ROUTE;
  const aboard = (word: number) => (w: number, given: number) =>
    given >= boarded && w === word;
  let given = replayRoute(s, aboard(landingFrame), 0, DAMOCLES_ROUTE);
  // `$5A15E`: the System position the original lands from, and the exact landing point
  // published at `landingFrame` (#1075), after leaving VESTA and the crossing.
  const flight = s.snapshot.tourcraft!.flight!;
  // Space words are stored unsigned; DAMOCLES's X is negative.
  expect(
    [flight.space.x, flight.space.y, flight.space.z].map(v => v | 0)
  ).toEqual([...landingSystem]);
  expect(s.snapshot.location).toBe(DAMOCLES);
  expect(flight.mode).toBe('surface');
  const [lx, ly, lz] = trace.get(landingFrame)!;
  expect(s.snapshot.eye).toEqual([(lx - DAMOCLES_CADENCE_SHIFT) >>> 0, ly, lz]);
  expect(flight.priorPose).toEqual(s.snapshot.eye);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  for (let word = landingFrame + 1; word <= landingFrame + 3; word += 1) {
    given = replayRoute(s, aboard(word), given, DAMOCLES_ROUTE);
    // DAMOCLES has turned 16 steps of R further by Dion's fixed cadence, 64 cells of X; every
    // other value is the original's.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([(x - DAMOCLES_CADENCE_SHIFT) >>> 0, y, z]);
  }
  expect(s.snapshot.location).toBe(DAMOCLES);
  // Body Entry binds group 0, the bare group: no workspace, no services.
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(0);
  expect(s.snapshot.tourcraft!.buses!.buses).toEqual([]);
  expect(tourcraftWhere(s)).toMatch(/^DAMOCLES .* · EAGLE$/);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('on DAMOCLES’s surface the player walks the open ground by the PULVIN ORE', async () => {
  const s = await DamoclesSession.create(content);
  frames(s);
  expect(s.placeAtObject(ORE)).toMatchObject({
    body: 'DAMOCLES',
    kind: 'placed'
  });
  expect(s.snapshot.location).toBe(DAMOCLES);
  const start = s.snapshot.eye;
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 40);
  s.intent = IDLE;
  frames(s);
  expect(s.snapshot.eye).not.toEqual(start);
  expect(s.snapshot.eye[1]).toBe(start[1]);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

/// RED BEACON 179's drawn primitives on eight consecutive frames, seen from the ore facing
/// west, where it stands; each frame's are fingerprinted.
const beaconFrames = (s: DamoclesSession): string[] => {
  expect(s.placeAtObject(ORE).kind).toBe('placed');
  // West, towards −X: Dion's heading 768 (forward is 2π(heading + 512.5)/1024 from +Z).
  s.face(768);
  const seen: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    frames(s);
    const drawn = planDionFrame(
      s.world,
      s.expandedFrameState()
    ).description.primitives.filter(p =>
      String((p as { source?: unknown }).source).startsWith('resident:179')
    );
    expect(drawn.length).toBeGreaterThan(0);
    seen.push(
      JSON.stringify(drawn.map(p => (p as { colour?: unknown }).colour))
    );
  }
  return seen;
};

test('the RED BEACON on DAMOCLES stays dark without its locator, and flashes four frames lit, four dark, with it', async () => {
  const bare = await DamoclesSession.create(content);
  frames(bare);
  expect(new Set(beaconFrames(bare)).size).toBe(1);
  const carried = await DamoclesSession.create(content);
  frames(carried);
  take(carried, LOCATOR);
  expect(carried.expandedFrameState().beaconGates?.get(4)).toBe(true);
  // BLUE BEACON LOCATOR 40 is not carried, so gate 5 stays false.
  expect(carried.expandedFrameState().beaconGates?.get(5)).toBe(false);
  const seen = beaconFrames(carried);
  // `$543DE`: lit while bit 2 of the frame counter plus 179's phase word (0) is clear.
  const counter = carried.snapshot.frameCounter;
  const lit = seen.map((_, i) => ((counter - 7 + i) & 4) === 0);
  expect(new Set(seen).size).toBe(2);
  expect(
    seen.filter((_, i) => lit[i]).every(f => f === seen[lit.indexOf(true)])
  ).toBe(true);
  expect(
    seen.filter((_, i) => !lit[i]).every(f => f === seen[lit.indexOf(false)])
  ).toBe(true);
  // Dark is the form drawn without the locator.
  expect(seen[lit.indexOf(false)]).toBe(beaconFrames(bare)[0]);
});

test('DAMOCLES’s sky is its own `$0001`, in the Authentic and Enhanced planners alike', async () => {
  const s = await DamoclesSession.create(content);
  frames(s);
  s.placeAtObject(ORE);
  frames(s);
  for (const day of [true, false]) {
    const state = { ...s.expandedFrameState(), day };
    expect(planDionFrame(s.world, state).palette[8]).toBe(1);
  }
  const sky = dionEnhancedScene(s.world, s.expandedFrameState()).surface.sky;
  expect([sky!.day.sourceColour, sky!.night.sourceColour]).toEqual([1, 1]);
});

test('taking the PULVIN ORE unregistered: the Pulvin find, P C BIL flees, and the Mercenary is a state hero', async () => {
  const s = await DamoclesSession.create(content);
  frames(s);
  take(s, ORE);
  const seen = messages(s, 2500);
  expect(seen).toContain('NEWSFLASH - MASSIVE PULVIN FIND');
  expect(seen).toContain('P C BIL FLEES AS CREDITORS MOVE IN');
  expect(seen).toContain('MERCENARY DECLARED STATE HERO');
  const flags = s.snapshot.narrative.flags;
  expect([flags[0x15], flags[0x16], flags[10], flags[9]]).toEqual([
    true,
    true,
    false,
    false
  ]);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('taking the PULVIN ORE as a registered candidate wins the election on Bil’s default', async () => {
  const s = await DamoclesSession.create(content);
  frames(s);
  s.registered('ACAR');
  take(s, ORE);
  const seen = messages(s, 3000);
  expect(seen).toContain("ACAR WINS ELECTION ON BIL'S DEFAULT");
  expect(seen).toContain('MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:');
  expect(s.snapshot.narrative.flags[10]).toBe(false);
  expect(s.snapshot.narrative.flags[9]).toBe(true);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});
