import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { readTourcraftResume } from '../src/dion/talk/engine.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import type { TourcraftScriptState } from '../src/dion/tourcraftNarrative.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { Resumes, press, saved, until } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1254: B at the TOURCRAFT on TOLOSA flies the return to METIS, held to the strict atomic
/// run of the original (docs/research/mercenary-iii-tourcraft-return-timing.md, #1269).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const METIS = 60;
const TOLOSA = 100;
const SPACEPORT = 0x02;

class ClockSession extends TourcraftSession {
  /// The strict run's clock at the top of B's frame: `$6FCE` and the fraction.
  setClock(seconds: number, accumulator: number): void {
    this.state = {
      ...this.state,
      clock: { ...this.state.clock, accumulator, seconds }
    };
  }
}

const restore = (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return decodeTourcraftRecord(
    encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
    content
  );
};
const resident13 = (s: TourcraftSession) =>
  s.snapshot.tourcraft!.residents.find(r => r.slot === 13)!;
const flight = (s: TourcraftSession) => s.snapshot.tourcraft!.flight;

/// Fly the TOURCRAFT from where the player stands facing it, to the first on-foot frame.
const fly = (s: TourcraftSession) => {
  expect(s.snapshot.candidate?.slot).toBe(13);
  press(s, 'board');
  until(s, () => flight(s) !== null && flight(s)!.mode !== 'foot', 5);
  const launchClock = s.snapshot.clock.seconds;
  until(s, () => flight(s)!.mode === 'foot', 1200);
  return s.snapshot.clock.seconds - launchClock;
};

const onTolosa = async () => {
  const s = await ClockSession.create(content);
  s.advance(11 / 50);
  expect(s.switchToBody('tolosa')).toMatchObject({ kind: 'switched' });
  expect(s.snapshot.location).toBe(TOLOSA);
  return s;
};

test('the return lands on METIS and sets the player down at METIS SPACEPORT 02-00', async () => {
  const s = await onTolosa();
  // Let the running script finish, as before B in the original (flags `$0000A000`).
  until(s, () => !s.snapshot.narrative.flags[6], 2000);
  const cash = s.snapshot.cash;
  const flags = [...s.snapshot.narrative.flags];
  // A Save on TOLOSA before B loads.
  expect(() => restore(s)).not.toThrow();
  expect(s.snapshot.candidate?.slot).toBe(13);
  // A Dion frame runs its eleven ticks before its rules, so the strict top of B's frame
  // (14,877 s, fraction 947) is the state one frame of ticks (11 × 32) after this seed.
  s.setClock(14_877, 947 + 11 * 32);
  press(s, 'board');
  // From B to the automatic exit a Save loads (#1257).
  expect(
    (await TourcraftSession.create(content, restore(s).snapshot)).snapshot
  ).toEqual(s.snapshot);
  until(s, () => flight(s) !== null, 5);
  expect(flight(s)!.stream).toBe('$66E4E');
  const launchClock = 14_877;
  let landed: number | null = null;
  let leave: readonly [number, number] | null = null;
  const requests: number[] = [];
  for (let n = 0; n < 1200 && flight(s)!.mode !== 'foot'; n += 1) {
    const serial = s.snapshot.narrative.message.serial;
    const frameWord = flight(s)!.frameWord;
    s.advance(11 / 50);
    if (s.snapshot.narrative.message.serial !== serial) {
      requests.push(frameWord);
    }
    const { accumulator, seconds } = s.snapshot.clock;
    if (flight(s)!.frameWord === 351 && flight(s)!.mode === 'space') {
      // 27,329 s at the top of 351. (Dion charges the landing's rate one frame later, so
      // the fraction there is 617 against the original's 584; it agrees again by Leave.)
      expect(seconds).toBe(27_329);
    }
    if (landed === null && s.snapshot.location === METIS) {
      landed = flight(s)!.frameWord;
      expect(
        (await TourcraftSession.create(content, restore(s).snapshot)).snapshot
      ).toEqual(s.snapshot);
    }
    if (flight(s)!.frameWord === 856 && flight(s)!.mode !== 'foot') {
      leave = [seconds, accumulator];
    }
  }
  // Body Entry runs in frame 351, so METIS is bound from the top of 352.
  expect(landed).toBe(352);
  // The recorded Leave's frame: 27,440 s, fraction 424.
  expect(leave).toEqual([27_440, 424]);
  // Pilot script `$2A`'s requests, frame 100's included (its reentry call is busy-blocked).
  expect(requests.filter(frame => frame <= 622)).toEqual([
    16, 38, 81, 100, 122, 180, 202, 456, 475, 497, 554, 573, 592, 614
  ]);
  expect(flight(s)!.mode).toBe('foot');
  // 14,877 s (fraction 947) at B → 27,440 s (fraction 72) at the first on-foot top: +12,563 s.
  expect(s.snapshot.clock.seconds - launchClock).toBe(12_563);
  expect([s.snapshot.clock.seconds, s.snapshot.clock.accumulator]).toEqual([
    27_440, 72
  ]);
  expect(s.snapshot.location).toBe(METIS);
  expect(s.snapshot.cell).toBe(SPACEPORT);
  expect(s.snapshot.eye).toEqual([0x09_e1_79_98, 63, 0x04_2a_7c_0b]);
  expect(s.snapshot.heading).toBe(0xfd_f5);
  expect(s.snapshot.region).toBe(5);
  expect(s.snapshot.cash).toBe(cash);
  expect(s.snapshot.narrative.flags).toEqual(flags);
  const narrative = s.snapshot.narrative as TourcraftScriptState;
  expect(new Map(narrative.availabilityBytes).get(0x2a)).toBe(0xc0);
  // `$55970`: resident 13 is left at METIS, cell 02, at the exit point with Y 0.
  expect(resident13(s)).toMatchObject({
    bodyOffset: METIS,
    cell: SPACEPORT,
    position: [0x09_e1_79_98, 0, 0x04_2a_7c_0b],
    yaw: 0x7d,
    zone: 0
  });
  // On foot again, a Save loads.
  expect(() => restore(s)).not.toThrow();
});

test('a second outward flight from the return’s exit lands on TOLOSA as the first did', async () => {
  const s = await onTolosa();
  const arrival = {
    cell: s.snapshot.cell,
    eye: s.snapshot.eye,
    heading: s.snapshot.heading
  };
  fly(s);
  expect(s.snapshot.location).toBe(METIS);
  // A Save during the second outward flight loads: the resident keeps the yaw the
  // return's exit left it until TOLOSA's Body Entry.
  press(s, 'board');
  until(s, () => flight(s) !== null && flight(s)!.mode === 'space', 400);
  expect(flight(s)!.stream).toBe('$66D2A');
  expect(() => restore(s)).not.toThrow();
  until(s, () => flight(s)!.mode === 'foot', 1200);
  expect(s.snapshot.location).toBe(TOLOSA);
  expect({
    cell: s.snapshot.cell,
    eye: s.snapshot.eye,
    heading: s.snapshot.heading
  }).toEqual(arrival);
  expect(flight(s)!.stream).toBe('$66D2A');
  expect(() => restore(s)).not.toThrow();
});

/// #1257: a Save at each phase of the return resumes to the uninterrupted run's first on-foot
/// frame on METIS, Session State for Session State.
test('Save and Resume on the return: after B on TOLOSA, in space, after the METIS Body Landing and in the descent', async () => {
  const r = new Resumes(content, await onTolosa());
  const s = r.run;
  until(s, () => !s.snapshot.narrative.flags[6], 2000);
  s.setClock(14_877, 947 + 11 * 32);
  press(s, 'board');
  expect(s.snapshot.tourcraft!.armed).toBe(true);
  expect(flight(s)).toBeNull();
  await r.save();
  const step = (until: (x: TourcraftSession) => boolean) =>
    r.play(x => {
      for (let n = 0; n < 1200 && !until(x); n += 1) {
        x.advance(11 / 50);
      }
      expect(until(x)).toBe(true);
    });
  step(x => flight(x)?.mode === 'space');
  expect(s.snapshot.location).toBe(65_535);
  // In space no group is bound, so the card names no cell, not even one of METIS's (#1263).
  const inSpace = structuredClone(s.captureResume());
  saved(inSpace)['cardDestination'] = 0x62;
  expect(() => readTourcraftResume(inSpace, content)).toThrow(
    'unknown card destination'
  );
  await r.save();
  step(x => x.snapshot.location === METIS);
  expect(flight(s)!.frameWord).toBe(352);
  await r.save();
  // Landed on METIS, a flight in space contradicts its Body.
  s.deliverEvents(() => true);
  const landed = structuredClone(s.captureResume());
  saved(landed, 'tourcraft', 'flight')['mode'] = 'space';
  expect(() => readTourcraftResume(landed, content)).toThrow(
    'Flight Location disagrees'
  );
  step(x => flight(x)!.frameWord >= 700);
  expect(flight(s)!.mode).toBe('surface');
  await r.save();
  step(x => flight(x)!.mode === 'foot');
  expect(s.snapshot.cell).toBe(SPACEPORT);
  expect([s.snapshot.clock.seconds, s.snapshot.clock.accumulator]).toEqual([
    27_440, 72
  ]);
  r.expectSame();
});

/// #1273: after the return, waiting on foot on METIS runs the default election and mining
/// chains as on TOLOSA, and leaves the state the original continues from
/// (docs/research/mercenary-iii-campaign-after-return.md, #1255).
test('waiting on METIS after the return runs the election and mining: flags, availability, zero cash, and B refused', async () => {
  const s = await onTolosa();
  fly(s);
  expect(s.snapshot.location).toBe(METIS);
  expect(s.snapshot.clock.seconds).toBeLessThan(32_400);
  const waitTo = (seconds: number) => {
    while (s.snapshot.clock.seconds < seconds) {
      s.advance(Math.min(60, seconds - s.snapshot.clock.seconds));
      s.drainSound();
    }
  };
  waitTo(32_399);
  expect(s.snapshot.narrative.flags[9]).toBe(false);
  // The election chain's last continuation requests the passive OBSERVER (`$FFDB`), which
  // lasts only a few frames, so the window is played frame by frame.
  let requested = false;
  while (s.snapshot.clock.seconds < 32_600) {
    s.advance(11 / 50);
    s.drainSound();
    const { encounter } = s.snapshot.tourcraft!;
    requested ||= encounter.request === 0xff_db || encounter.programme === 36;
  }
  expect(requested).toBe(true);
  expect(s.snapshot.narrative.flags[9]).toBe(true);
  waitTo(61_199);
  expect(BigInt(s.snapshot.cash)).toBeGreaterThan(0n);
  waitTo(61_300);
  expect(s.snapshot.location).toBe(METIS);
  const set = [9, 15, 23]; // The face is idle after the last message.
  expect(s.snapshot.narrative.flags.map((f, n) => [n, f])).toEqual(
    s.snapshot.narrative.flags.map((_, n) => [n, set.includes(n)])
  );
  const availability = new Map(
    (s.snapshot.narrative as TourcraftScriptState).availabilityBytes
  );
  expect([0x77, 0x13, 0x29, 0x2a].map(n => availability.get(n))).toEqual([
    0x20, 0x20, 0xc0, 0xc0
  ]);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.tourcraft!.encounter.request).toBe(0);
  // B at the TOURCRAFT is refused for zero cash: the guard's message, and no flight.
  expect(s.snapshot.candidate?.slot).toBe(13);
  const serial = s.snapshot.narrative.message.serial;
  // The return's finished flight stays recorded in foot mode; a refused B starts no other.
  const landed = flight(s);
  expect(landed!.mode).toBe('foot');
  press(s, 'board');
  expect(s.snapshot.tourcraft!.armed).toBe(false);
  expect(flight(s)).toEqual(landed);
  expect(s.snapshot.narrative.message.serial).toBe(serial + 1);
}, 600_000);
