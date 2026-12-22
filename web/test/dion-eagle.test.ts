import { readFileSync } from 'node:fs';
import { expect, spyOn, test } from 'bun:test';

import { World } from '@odgn/ecs/world';

import { TAXI_WAIT } from '../src/dion/buses.ts';
import { dionControlActions } from '../src/dion/controls.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftFlight } from '../src/dion/tourcraftFlight.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { BrowserControlProfile } from '../src/shell/input.ts';
import { frames, press, until } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);
class EagleSession extends TourcraftSession {
  protected override admissionFlags(): number {
    return 0x40_00;
  }
  /// B's countdown against METIS's fleet, waiting at its stop (#1263).
  boardTaxi() {
    this.target(16);
    const tourcraft = this.state.tourcraft!;
    this.state = {
      ...this.state,
      admission: 10,
      tourcraft: {
        ...tourcraft,
        buses: { ...tourcraft.buses!, counter: TAXI_WAIT }
      }
    };
    (this as unknown as { admitFleet(): void }).admitFleet();
  }
  target(slot: number) {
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
  supportedContact() {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: { ...f, craft: { ...f.craft, contact: 63, y: 300 } }
      }
    };
  }
  phase(body: number, phase: number) {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        phases: e.phases.map((p, i) => (i === body / 4 ? phase : p))
      }
    };
  }
  /// Place EAGLE in space inside a Body's arrival range, stopped with hold cleared,
  /// so the next space frame runs Body Landing directly through the range scan.
  approach(bodyOffset: number) {
    const body = content.system.bodies.find(b => b.offset === bodyOffset)!;
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          arrival: null,
          craft: {
            ...f.craft,
            speed: 0xff_00_10_00,
            throttle: 0xff_00_10_00
          },
          space: {
            ...f.space,
            hold: 0,
            x: body.centre[0]!,
            y: 64,
            z: (body.centre[2]! + 32) >>> 0
          }
        }
      }
    };
  }
  descent() {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          craft: {
            ...f.craft,
            contact: 0,
            pitch: 768,
            speed: 0x8_10_00,
            throttle: 0x8_10_00,
            trig: { pitch: 768, yaw: 0 },
            x: 0,
            y: 100,
            z: 0
          }
        }
      }
    };
  }
}
const eagle = async (key = true) => {
  const s = await EagleSession.create(content);
  if (key) {
    s.target(181);
    press(s, 'take');
  }
  s.target(3);
  press(s, 'board');
  return s;
};
const flight = (s: TourcraftSession) => s.snapshot.tourcraft!.flight;
const resident = (s: TourcraftSession) =>
  s.snapshot.tourcraft!.residents.find(r => r.slot === 3)!;
test('boarding centers Free Look and a tilted view after leaving never tilts the parked craft', async () => {
  const s = await EagleSession.create(content);
  s.target(181);
  press(s, 'take');
  s.intent = { ...IDLE, look: 1 };
  frames(s, 2);
  expect(s.snapshot.pitch).not.toBe(511);
  s.target(3);
  press(s, 'board');
  expect(s.snapshot.pitch).toBe(flight(s)!.craft.pitch);
  frames(s);
  expect(s.snapshot.pitch).toBe(flight(s)!.craft.pitch);
  press(s, 'leave');
  const parked = flight(s)!.craft;
  frames(s, 2);
  expect(s.snapshot.pitch).not.toBe(parked.pitch);
  expect(flight(s)!.craft.pitch).toBe(parked.pitch);
  expect(flight(s)!.craft.trig.pitch).toBe(parked.pitch);
  const restored = await TourcraftSession.create(content, s.captureResume());
  expect(restored.snapshot.pitch).toBe(parked.pitch);
  expect(restored.expandedFrameState().pitch).toBe(parked.pitch);
});
test('the right stick pitches EAGLE through the browser Control Profile', async () => {
  const s = await eagle();
  const controls = new BrowserControlProfile(
    dionControlActions({
      act: action => s.press(action),
      extendedControls: () => false,
      passenger: () => s.aboard
    })
  );
  const before = flight(s)!.craft.pitch;
  controls.pollPads([{ axes: [0, 0, 0, 1], buttons: [], mapping: 'standard' }]);
  s.intent = controls.intent;
  expect(s.intent.pitch).toBe(1);
  expect(s.intent.walk).toBe(0);
  s.throttleKey(11);
  frames(s, 12);
  expect(flight(s)!.craft.pitch).not.toBe(before);
  controls.pollPads([
    { axes: [0, 0, 0, -1], buttons: [], mapping: 'standard' }
  ]);
  s.intent = controls.intent;
  const raised = flight(s)!.craft.pitch;
  frames(s, 2);
  expect(flight(s)!.craft.pitch).toBeGreaterThan(raised);
});
test('Board requires KEY181 and stages EAGLE in VOID without consuming the key', async () => {
  expect(flight(await eagle(false))).toBeNull();
  const s = await eagle();
  expect(flight(s)).toMatchObject({
    craft: { contact: 63 },
    mode: 'surface',
    pilot: 'eagle'
  });
  expect(resident(s).bodyOffset).toBe(120);
  expect(s.snapshot.tourcraft!.carry.stack).toContain(181);
});
test('Leave places EAGLE at its current pose, and it can be boarded again', async () => {
  const s = await eagle(),
    c = flight(s)!.craft;
  press(s, 'leave');
  expect(flight(s)?.mode).toBe('foot');
  expect(resident(s)).toMatchObject({
    bodyOffset: 60,
    position: [c.x, c.y - 63, c.z],
    yaw: (c.yaw >>> 2) & 255
  });
  s.target(3);
  press(s, 'board');
  expect(flight(s)?.mode).toBe('surface');
});
test('manual throttle, pitch and yaw fly EAGLE; airborne Leave refuses', async () => {
  const s = await eagle(),
    before = flight(s)!.craft;
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1, turn: 1 };
  frames(s, 12);
  expect(flight(s)!.craft.pitch).not.toBe(before.pitch);
  expect(flight(s)!.craft.yaw).not.toBe(before.yaw);
  expect(flight(s)!.craft.y).toBeGreaterThan(63);
  expect(flight(s)!.craft.contact).toBe(0);
  press(s, 'leave');
  expect(flight(s)?.mode).toBe('surface');
});
test('hard touchdown stops and disembarks EAGLE', async () => {
  const s = await eagle();
  s.descent();
  frames(s);
  expect(flight(s)).toMatchObject({
    craft: { contact: 63, y: 63 },
    mode: 'foot'
  });
  expect(resident(s).bodyOffset).toBe(60);
});
test('midflight Save retains raw craft words and produces the same future', async () => {
  const s = await eagle();
  s.throttleKey(10);
  s.intent = { ...IDLE, pitch: 1, turn: -1 };
  frames(s, 10);
  const saved = decodeTourcraftRecord(
    encodeTourcraftRecord(content, s.captureResume(), 'METIS · EAGLE'),
    content
  );
  const restored = await TourcraftSession.create(content, saved.snapshot);
  expect(flight(restored)).toEqual(flight(s));
  frames(s, 10);
  frames(restored, 10);
  expect(restored.captureResume()).toEqual(s.captureResume());
});

const restore = async (s: TourcraftSession) =>
  TourcraftSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), 'EAGLE'),
      content
    ).snapshot
  );

test('ground launch is inert; airborne launch reaches space and preserves a saved future', async () => {
  const s = await eagle();
  s.launchCraft();
  expect(flight(s)!.craft.swing).toBe(false);
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  frames(s, 10);
  s.intent = IDLE;
  s.launchCraft();
  expect(flight(s)!.craft.swing).toBe(true);
  // A key change is itself a Save boundary, before the next numeric pass.
  expect(flight(await restore(s))).toEqual(flight(s));
  for (let i = 0; i < 1000 && flight(s)!.mode !== 'space'; i++) {
    frames(s);
    s.drainSound();
  }
  expect(flight(s)!.mode).toBe('space');
  expect(s.snapshot.location).toBe(65_535);
  const before = s.snapshot;
  expect(s.takeObject(165).kind).toBe('busy');
  expect(s.snapshot).toEqual(before);
  const resumed = await restore(s);
  frames(s, 5);
  frames(resumed, 5);
  expect(resumed.captureResume()).toEqual(s.captureResume());
});

test('manual Body Landing binds promoted Bodies and refuses unpromoted content with a note', async () => {
  const s = await eagle();
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  frames(s, 10);
  s.intent = IDLE;
  s.launchCraft();
  for (let i = 0; i < 1000 && flight(s)!.mode !== 'space'; i++) {
    frames(s);
    s.drainSound();
  }
  const withoutTolosa = {
    ...content,
    promotion: {
      ...content.promotion,
      bodyPlacements: content.promotion.bodyPlacements.filter(
        b => b.offset !== 100
      )
    }
  };
  const refused = await EagleSession.create(withoutTolosa, s.captureResume());
  refused.approach(100);
  frames(refused);
  expect(flight(refused)).toMatchObject({
    arrival: null,
    mode: 'space',
    space: { hold: 50 }
  });
  expect(refused.drainNotes()).toContain('Body 100 has no promoted content');

  s.approach(100);
  frames(s);
  expect(flight(s)).toMatchObject({
    arrival: null,
    body: 100,
    mode: 'surface'
  });
  expect(s.snapshot.location).toBe(100);
  expect(s.snapshot.eye[1]).toBe(0x1_80_00_00);
  expect(flight(s)!.priorPose).toEqual(s.snapshot.eye);
  expect(flight(await restore(s))).toEqual(flight(s));
});

test('Leave and hard touchdown Saves retain placed EAGLE while the player walks away', async () => {
  for (const hard of [false, true]) {
    const s = await eagle();
    if (hard) {
      s.descent();
      frames(s);
    } else {
      press(s, 'leave');
    }
    const placed = resident(s);
    s.intent = { ...IDLE, walk: 1 };
    frames(s, 4);
    expect(resident(s)).toEqual(placed);
    expect(resident(await restore(s))).toEqual(placed);
  }
});

test('firing launches Player Projectiles in slots 50..52 and notes firing', async () => {
  const s = await eagle();
  expect(s.drainNotes()).toContain('EAGLE hostile encounters');
  s.fire();
  s.fire();
  frames(s, 3);
  expect(s.drainNotes()).toEqual(['EAGLE firing']);
  const bolts = s.snapshot.tourcraft!.encounter.actors.filter(
    a => a.slot >= 50 && a.slot <= 52 && a.state > 0
  );
  expect(bolts.length).toBeGreaterThan(0);
});

test('after leaving EAGLE, taxi and TOURCRAFT boarding keep Saves valid', async () => {
  for (const taxi of [true, false]) {
    const s = await eagle();
    press(s, 'leave');
    const placed = resident(s);
    if (taxi) {
      s.boardTaxi();
      frames(s);
    } else {
      s.target(13);
      press(s, 'board');
    }
    expect(s.snapshot.tourcraft!.flight).toBeNull();
    expect(resident(await restore(s))).toEqual(placed);
  }
});

test('refused Board while piloting keeps the flight counter and Save valid', async () => {
  const s = await eagle();
  frames(s, 2);
  s.target(3);
  press(s, 'board');
  expect(flight(s)!.frameWord).toBe(3);
  expect(flight(await restore(s))).toEqual(flight(s));
});

test('manual Body Landing subtracts the destination Body Rotation', async () => {
  const s = await eagle();
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  frames(s, 10);
  s.intent = IDLE;
  s.launchCraft();
  for (let i = 0; i < 1000 && flight(s)!.mode !== 'space'; i++) {
    frames(s);
    s.drainSound();
  }
  const unturned = await EagleSession.create(content, s.captureResume());
  s.phase(100, 0x01_00_00_00);
  unturned.phase(100, 0);
  s.approach(100);
  unturned.approach(100);
  frames(s);
  frames(unturned);
  // One quarter-turn shifts longitude by 256 Body Coordinate Steps, wrapped in 28 bits.
  expect((flight(unturned)!.craft.x - flight(s)!.craft.x) & 0x0f_ff_ff_ff).toBe(
    0x04_00_00_00
  );
  expect(flight(s)!.craft.z).toBe(flight(unturned)!.craft.z);
});

test('Leave preserves the eye height when EAGLE rests on a raised support', async () => {
  const s = await eagle();
  s.supportedContact();
  press(s, 'leave');
  expect(s.snapshot.eye[1]).toBe(300);
  expect(resident(s).position[1]).toBe(237);
  expect((await restore(s)).snapshot.eye[1]).toBe(300);
});

test('manual Save refuses unknown pilots, pending Body Landings and contradictory custody', async () => {
  const s = await eagle();
  for (const mutate of [
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(v.snapshot.tourcraft!.flight!, { pilot: ['eagle'] });
    },
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(v.snapshot.tourcraft!.flight!, { arrival: '100' });
    },
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(v.snapshot.tourcraft!.flight!, { arrival: 100 });
    },
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(
        v.snapshot.tourcraft!.residents.find(r => r.slot === 3)!,
        { bodyOffset: 60 }
      );
    }
  ]) {
    const record = structuredClone(s.captureResume());
    mutate(record);
    await expect(TourcraftSession.create(content, record)).rejects.toThrow();
  }
});

test('dropping KEY181 aboard on the ground makes the next Board refuse', async () => {
  const s = await eagle();
  // `$55794` refuses a Drop while the Take's label still scrolls, a tick-counted rule that
  // outlasts the EAGLE's four-tick frames.
  until(s, () => s.snapshot.tourcraft!.carry.scroll === 0);
  press(s, 'drop');
  press(s, 'leave');
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(181);
  s.target(3);
  press(s, 'board');
  expect(flight(s)!.mode).toBe('foot');
});

test('fire held before boarding is noted when EAGLE becomes occupied', async () => {
  const s = await EagleSession.create(content);
  s.target(181);
  press(s, 'take');
  s.fire();
  s.target(3);
  press(s, 'board');
  s.fire();
  expect(s.drainNotes()).toContain('EAGLE firing');
});

test('EAGLE flight runs a frame every four ticks, and on foot every eleven (ADR 0058)', async () => {
  const s = await eagle();
  expect(s.snapshot.tourcraft!.frameTicks).toBe(0);
  let frame = s.snapshot.frame;
  s.advance(1);
  expect(s.snapshot.frame - frame).toBe(12);
  expect(s.snapshot.tourcraft!.frameTicks).toBe(2);
  // Leave ends the next four-tick frame; the frames after it are eleven.
  s.press('leave');
  s.advance(2 / 50);
  expect(flight(s)!.mode).toBe('foot');
  frame = s.snapshot.frame;
  s.advance(1);
  expect(s.snapshot.frame - frame).toBe(4);
  expect(s.snapshot.tourcraft!.frameTicks).toBe(6);
});

test('a second of held stick aboard EAGLE is twelve craft passes', async () => {
  const s = await eagle();
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1, turn: 1 };
  const passes = new TourcraftFlight(content, flight(s)!);
  s.advance(1);
  for (let pass = 0; pass < 12; pass += 1) {
    passes.frame(2 | 8);
  }
  expect(flight(s)!.craft).toEqual(passes.state.craft);
});

test('a Save between EAGLE frames keeps the phase and the same future', async () => {
  const s = await eagle();
  s.throttleKey(10);
  s.intent = { ...IDLE, turn: -1 };
  s.advance(7 / 50);
  expect(s.snapshot.tourcraft!.frameTicks).toBe(3);
  const restored = await restore(s);
  restored.intent = s.intent;
  expect(restored.snapshot.tourcraft!.frameTicks).toBe(3);
  for (const session of [s, restored]) {
    session.advance(1 / 50);
    session.press('leave');
    session.advance(1);
  }
  expect(restored.captureResume()).toEqual(s.captureResume());
});

test('a record from before the EAGLE cadence restores at eleven ticks a frame', async () => {
  const s = await EagleSession.create(content);
  frames(s, 3);
  s.advance(5 / 50);
  const record = structuredClone(s.captureResume());
  delete (record.snapshot.tourcraft as { frameTicks?: number }).frameTicks;
  const restored = await TourcraftSession.create(content, record);
  expect(restored.snapshot.tourcraft!.frameTicks).toBe(5);
  expect(restored.captureResume()).toEqual(s.captureResume());
});

test('a Save refuses a phase its cadence or frame count contradicts', async () => {
  const s = await eagle();
  s.advance(6 / 50);
  for (const mutate of [
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(v.snapshot.tourcraft!, { frameTicks: 4 });
    },
    (v: ReturnType<typeof s.captureResume>) => {
      Object.assign(v.snapshot, { frame: v.snapshot.frame + 1 });
    },
    (v: ReturnType<typeof s.captureResume>) => {
      delete (v.snapshot.tourcraft as { frameTicks?: number }).frameTicks;
    }
  ]) {
    const record = structuredClone(s.captureResume());
    mutate(record);
    await expect(TourcraftSession.create(content, record)).rejects.toThrow();
  }
});

test('a failed flight commit restores the craft, fleet and Resident placements together', async () => {
  const session = await eagle();
  const before = session.snapshot.tourcraft!;
  expect(before.flight?.mode).toBe('surface');
  const flush = spyOn(World.prototype, 'flush').mockImplementationOnce(() => {
    throw new Error('flight commit interrupted');
  });
  try {
    expect(() => frames(session, 1)).toThrow('flight commit interrupted');
    const after = session.snapshot.tourcraft!;
    expect(after.flight).toEqual(before.flight);
    expect(after.buses).toEqual(before.buses);
    expect(after.residents).toEqual(before.residents);
    expect(() => session.captureResume()).toThrow('session stopped');
  } finally {
    flush.mockRestore();
    await session.close();
  }
});
