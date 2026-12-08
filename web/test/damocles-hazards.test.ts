import { beforeAll, describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import {
  CLEAR,
  countdown,
  readHazardEnvironment,
  readingAt,
  stepGauge,
  warningFor,
  type HazardEnvironment,
  type HazardRules
} from '../src/damocles/hazards.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  decodeDamoclesSave,
  encodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import type { Effect } from '../src/damocles/script.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import { stackBytesUnder } from '../src/damocles/stackBytes.ts';
import { parseDamoclesStrings } from '../src/damocles/strings.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// Damocles's Environmental Hazards and the live T and P gauges (#1214), against the #1209
/// decode and Hatari runs (docs/research/damocles-environmental-hazards.md).

let content: DamoclesContent;
let environment: HazardEnvironment;
let rules: HazardRules;

beforeAll(async () => {
  const catalogue = await loadCatalogue();
  const doc = readErisPresentation(await Bun.file('damocles/eris.json').json());
  environment = readHazardEnvironment(
    await Bun.file('../payload/damocles/system.json').json()
  );
  rules = environment.rules;
  content = {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    environment,
    models: modelsOf(catalogue),
    poses: await arrivalPoses(),
    presentationSha256: 'test',
    strings: parseDamoclesStrings(
      await Bun.file('../payload/damocles/strings.json').json()
    ),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
});

const ERIS = 'body-11';
const TRITON = 'body-19';
const BACCHUS = 'body-23';
const ICARUS = 'body-1';
const ACME_UNIVERSAL = 135;
const PRESSURE_SUIT = 134;
const THERMAL_UNDIES = 137;
const HEAT_RESIST_SUIT = 136;
/// Height words, as the high word of `$7AB6`.
const height = (altHi: number): number => altHi * 0x1_00_00;
const carrying =
  (...slots: number[]) =>
  (slot: number): boolean =>
    slots.includes(slot);

const vbls = (s: DamoclesSession, count: number): Effect[] => {
  const effects: Effect[] = [];
  for (let vbl = 0; vbl < count; vbl += 1) {
    s.advance(1 / 50);
    effects.push(...s.drainEffects());
  }
  return effects;
};
const cues = (effects: readonly Effect[], cue: string): number =>
  effects.filter(
    effect => effect.type === 'sound-request' && effect.cue === cue
  ).length;
const messages = (effects: readonly Effect[]): string[] =>
  effects.flatMap(effect => (effect.type === 'message' ? [effect.text] : []));

/// On foot beside EAGLE NINE S E with its key on an ERIS given `surfacePressure`, as the space
/// harness stands.
const besideTheEagle = (surfacePressure: number): DamoclesSession => {
  const bodies = new Map(environment.bodies);
  bodies.set(ERIS, { ...bodies.get(ERIS)!, surfacePressure });
  const airless = { ...content, environment: { ...environment, bodies } };
  const EAGLE = 'object-slot-3';
  const first = new DamoclesSession(airless);
  const at = first.snapshot.surface.placements.find(
    item => item.id === EAGLE
  )!.position;
  const key = content.catalogue.instances.find(item => item.id === EAGLE)!
    .boarding!.pairedInstance!;
  // With no saved structure the restore binds whatever the new cell holds.
  const { structure: _, ...saved } = first.captureResume();
  return new DamoclesSession(airless, {
    ...saved,
    carried: [key],
    pose: {
      ...saved.pose,
      position: {
        x: at.x + 150,
        y: at.y + content.doc.eye.heightUnits,
        z: at.z
      }
    },
    residence: [
      ...saved.residence.filter(entry => entry.instance !== key),
      { instance: key, residence: { kind: 'carried', placementClass: 4 } }
    ],
    stackBytes: stackBytesUnder(saved.stackBytes!, [181])
  } as unknown as DamoclesSaveSnapshot);
};

describe('the readings `$058F2C` (#1214)', () => {
  test('read the day or night temperature and the surface pressure on the ground', () => {
    const eris = environment.bodies.get(ERIS);
    expect(eris).toEqual({
      dayTemperature: 24,
      nightTemperature: 23,
      sea: true,
      surfacePressure: 36
    });
    expect(readingAt(eris, rules, 63, true)).toEqual({
      pressure: 36,
      temperature: 24
    });
    expect(readingAt(eris, rules, 63, false)).toEqual({
      pressure: 36,
      temperature: 23
    });
    expect(environment.bodies.size).toBe(30);
  });

  test('take the pressure off with height, to 0 above 256, as the #1209 checkpoints read', () => {
    const eris = environment.bodies.get(ERIS);
    // `36 × (256 − 128) >> 8`.
    expect(readingAt(eris, rules, height(128), true).pressure).toBe(18);
    expect(readingAt(eris, rules, height(257), true).pressure).toBe(0);
    // `SUB.W` wraps: a height word of `$FFFF` is 257 below the ceiling.
    expect(readingAt(eris, rules, height(0xff_ff), true).pressure).toBe(36);
    // TRITON at 118: `120 × 138 >> 8` is 64, the last safe pressure; at 117 it is 65.
    const triton = environment.bodies.get(TRITON);
    expect(readingAt(triton, rules, height(118), true).pressure).toBe(64);
    expect(readingAt(triton, rules, height(117), true).pressure).toBe(65);
  });

  test('read 0 and 0 with no environment, in space and VOID', () => {
    expect(readingAt(undefined, rules, 63, true)).toEqual({
      pressure: 0,
      temperature: 0
    });
  });
});

describe('the evaluator `$0543FA` (#1214)', () => {
  test('raises no air, then too cold, then too hot, each countered by its own objects', () => {
    const none = carrying();
    expect(warningFor({ pressure: 36, temperature: 23 }, rules, none)).toBe(0);
    expect(warningFor({ pressure: 10, temperature: 23 }, rules, none)).toBe(6);
    expect(warningFor({ pressure: 11, temperature: 20 }, rules, none)).toBe(4);
    expect(warningFor({ pressure: 11, temperature: 35 }, rules, none)).toBe(5);
    expect(warningFor({ pressure: 11, temperature: 34 }, rules, none)).toBe(0);
    // No air before cold.
    expect(warningFor({ pressure: 0, temperature: 2 }, rules, none)).toBe(6);
    expect(
      warningFor(
        { pressure: 0, temperature: 2 },
        rules,
        carrying(PRESSURE_SUIT)
      )
    ).toBe(4);
    expect(
      warningFor(
        { pressure: 0, temperature: 64 },
        rules,
        carrying(PRESSURE_SUIT, HEAT_RESIST_SUIT)
      )
    ).toBe(0);
    expect(
      warningFor(
        { pressure: 0, temperature: 2 },
        rules,
        carrying(ACME_UNIVERSAL)
      )
    ).toBe(0);
  });

  test('passes the cold test with THERMAL UNDIES where the ST loops for ever', () => {
    // BACCHUS at night: 16 degrees and 11 of pressure, enough air.
    const bacchus = readingAt(
      environment.bodies.get(BACCHUS),
      rules,
      63,
      false
    );
    expect(bacchus).toEqual({ pressure: 11, temperature: 16 });
    expect(warningFor(bacchus, rules, carrying())).toBe(4);
    expect(warningFor(bacchus, rules, carrying(THERMAL_UNDIES))).toBe(0);
  });
});

describe('the countdown `$050F0E` (#1214)', () => {
  test('holds indoors, alarms outdoors and kills after 500 VBLs with the warning’s death string', () => {
    const armed = { kind: 'armed' } as const;
    expect(countdown(CLEAR, 0, true, rules).state).toBe(CLEAR);
    expect(countdown(armed, 6, false, rules)).toEqual({
      alarm: false,
      death: null,
      silence: false,
      state: armed
    });
    const started = countdown(armed, 6, true, rules);
    expect(started).toEqual({
      alarm: true,
      death: null,
      silence: false,
      state: { kind: 'counting', vbls: 0 }
    });
    // Indoors again, the count is held and the alarm silenced; out again, it starts afresh.
    expect(countdown({ kind: 'counting', vbls: 300 }, 6, false, rules)).toEqual(
      { alarm: false, death: null, silence: true, state: armed }
    );
    expect(
      countdown({ kind: 'counting', vbls: 499 }, 6, true, rules).death
    ).toBeNull();
    for (const [warning, death] of [
      [4, 30],
      [5, 31],
      [6, 32]
    ] as const) {
      expect(
        countdown({ kind: 'counting', vbls: 500 }, warning, true, rules)
      ).toEqual({ alarm: false, death, silence: true, state: CLEAR });
    }
  });

  test('the gauges step a row a VBL toward the reading, clamped to 48', () => {
    expect(stepGauge(0, 36, rules)).toBe(1);
    expect(stepGauge(40, 36, rules)).toBe(39);
    expect(stepGauge(36, 36, rules)).toBe(36);
    expect(stepGauge(48, 64, rules)).toBe(48);
  });
});

describe('Environmental Hazards in a session (#1214)', () => {
  test('ERIS is safe, and its gauges stand at its readings', () => {
    const s = new DamoclesSession(content);
    const hazard = s.snapshot.hazard;
    expect(hazard.state).toEqual(CLEAR);
    expect(hazard.reading.pressure).toBe(36);
    expect([23, 24]).toContain(hazard.reading.temperature);
    expect(hazard.gauges).toEqual({
      p: 36,
      t: hazard.reading.temperature
    });
  });

  test('on ICARUS, NO AIR sounds the alarm and ten seconds later the player is suffocated', () => {
    const s = new DamoclesSession(content);
    expect(s.switchToPose('icarus').kind).toBe('switched');
    expect(s.snapshot.hazard.warning).toBe(6);
    expect(s.snapshot.hazard.reading.pressure).toBe(0);
    const warned = vbls(s, 50);
    expect(cues(warned, 'hazard-alarm')).toBe(1);
    expect(messages(warned).join(' ')).toMatch(/NO AIR/);
    expect(s.snapshot.hazard.state.kind).toBe('counting');
    // The ICARUS gauges step up toward 39 or 64, clamped to 48.
    expect(s.snapshot.hazard.gauges.t).toBeGreaterThan(0);
    const died = vbls(s, 500);
    expect(messages(died).join(' ')).toMatch(/SUFFOCATED/);
    expect(cues(died, 'channel-c-off')).toBe(1);
    expect(s.snapshot.screen.fade).toBeGreaterThan(0);
    const frozen = s.snapshot.hazard.gauges;
    vbls(s, 200);
    expect(s.snapshot.screen.dead).toBe(true);
    expect(s.snapshot.hazard.gauges).toEqual(frozen);
    expect(s.snapshot.hazard.reading).toEqual({ pressure: 0, temperature: 0 });
  });

  test('the ACME UNIVERSAL protects on ICARUS', () => {
    const saved = new DamoclesSession(content).captureResume();
    const s = new DamoclesSession(content, {
      ...saved,
      carried: [`object-slot-${ACME_UNIVERSAL}`],
      residence: [
        ...saved.residence.filter(
          entry => entry.instance !== `object-slot-${ACME_UNIVERSAL}`
        ),
        {
          instance: `object-slot-${ACME_UNIVERSAL}`,
          residence: { kind: 'carried', placementClass: 4 }
        }
      ],
      stackBytes: stackBytesUnder(saved.stackBytes!, [ACME_UNIVERSAL])
    });
    expect(s.switchToPose('icarus').kind).toBe('switched');
    expect(s.snapshot.hazard.state).toEqual(CLEAR);
    expect(cues(vbls(s, 100), 'hazard-alarm')).toBe(0);
  });

  test('a Resume taken mid-countdown, with its warning showing, restores and re-arms it, as the ST’s load does', async () => {
    const s = new DamoclesSession(content);
    expect(s.switchToPose('icarus').kind).toBe('switched');
    vbls(s, 100);
    expect(s.snapshot.hazard.state.kind).toBe('counting');
    expect(s.snapshot.message?.id).toBe('system-string-6');
    const identity = damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    );
    const decoded = decodeDamoclesSave(
      encodeDamoclesSave({
        identity,
        savedAt: '2026-12-08T12:00:00Z',
        schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
        snapshot: s.captureResume(),
        where: 'ICARUS'
      }),
      identity,
      content
    ).snapshot;
    await DamoclesSession.prepare(content, decoded);
    const restored = new DamoclesSession(content, decoded);
    expect(restored.snapshot.pose.body).toBe(ICARUS);
    expect(restored.snapshot.hazard.state).toEqual({ kind: 'armed' });
    expect(restored.snapshot.hazard.warning).toBe(6);
  });

  test('a pressure past 64 asks for the emergency escape, which on foot launches nothing', () => {
    // ERIS made a TRITON: 120 of surface pressure, so the ground reads 120.
    const bodies = new Map(environment.bodies);
    bodies.set(ERIS, { ...bodies.get(ERIS)!, surfacePressure: 120 });
    const s = new DamoclesSession({
      ...content,
      environment: { ...environment, bodies }
    });
    const effects = vbls(s, 50);
    expect(s.snapshot.hazard.reading.pressure).toBe(120);
    expect(messages(effects).join(' ')).toMatch(/PRESSURE TOO HIGH/);
    expect(s.snapshot.craft).toBeNull();
  });

  test('a Save restored into the Death State keeps the readings at 0 and 0', () => {
    const s = new DamoclesSession(content);
    expect(s.switchToPose('icarus').kind).toBe('switched');
    vbls(s, 700);
    expect(s.snapshot.screen.dead).toBe(true);
    const restored = new DamoclesSession(content, s.captureResume());
    expect(restored.snapshot.screen.dead).toBe(true);
    expect(restored.snapshot.hazard.reading).toEqual({
      pressure: 0,
      temperature: 0
    });
  });

  test('a schema-31 record migrates unchanged', () => {
    const identity = damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    );
    const record = JSON.parse(
      encodeDamoclesSave({
        identity,
        savedAt: '2026-12-08T12:00:00Z',
        schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
        snapshot: new DamoclesSession(content).captureResume(),
        where: 'ERIS'
      })
    ) as Record<string, unknown>;
    expect(DAMOCLES_SAVE_SCHEMA_VERSION).toBe(32);
    const decoded = decodeDamoclesSave(
      JSON.stringify({ ...record, schemaVersion: 31 }),
      identity,
      content
    );
    expect(decoded.schemaVersion).toBe(32);
  });

  test('boarding during a countdown ends it and silences the alarm', () => {
    // ERIS made airless.
    const s = besideTheEagle(0);
    vbls(s, 50);
    expect(s.snapshot.hazard.state.kind).toBe('counting');
    expect(s.board()).toEqual({ kind: 'boarded' });
    expect(cues(s.drainEffects(), 'channel-c-off')).toBe(1);
    expect(s.snapshot.hazard.state).toEqual(CLEAR);
  });

  test('a pressure past 64 aboard and airborne launches a space-capable craft into space', () => {
    // ERIS made a JUNO: 255 of surface pressure, past 64 at any height the climb reaches.
    const s = besideTheEagle(255);
    // On foot the escape's path leaves the temperature unread, 0, which warns TOO COLD (as the
    // ST's `$058F2C` does); boarding once the countdown runs ends it.
    vbls(s, 50);
    expect(s.snapshot.hazard.state.kind).toBe('counting');
    expect(s.board()).toEqual({ kind: 'boarded' });
    expect(s.snapshot.hazard.state).toEqual(CLEAR);
    const pass = content.doc.time.ticksPerPass;
    // Key 4, then the nose up off the ground, as the boarding suite's `aloft` flies.
    s.throttleKey(0x05);
    vbls(s, 30 * pass);
    s.intent = { ...s.intent, pitch: 1 };
    let launched = false;
    for (
      let count = 0;
      count < 420 && s.snapshot.craft?.space == null;
      count += 1
    ) {
      vbls(s, pass);
      if (count === 20) {
        s.intent = { ...s.intent, pitch: 0 };
      }
      launched ||= s.snapshot.craft?.swing === true;
    }
    expect(launched, 'the escape set the launch swing').toBe(true);
    expect(s.snapshot.craft?.space, 'into space').not.toBeNull();
  });
});
