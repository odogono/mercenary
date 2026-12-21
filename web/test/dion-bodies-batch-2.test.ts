import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame, type DionFrameWorld } from '../src/dion/frame.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  PRESSURE_ESCAPE_THRESHOLD,
  TourcraftFlight,
  atmosphericPressure,
  isGasGiantBody
} from '../src/dion/tourcraftFlight.ts';
import { tourcraftFrameWorld } from '../src/dion/tourcraftFrame.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1226 (Map 5 Batch 2): offer gas giants TRITON (`body-19`, `$4C`, `$6FDD = 120`)
/// and JUNO (`body-22`, `$58`, `$6FDD = 180`), implement the `$59CAC..$59CCA -> $56ADC`
/// atmospheric pressure auto-escape, and handle Dion Console `switch` cleanly
/// (docs/research/mercenary-iii-remaining-bodies.md §1 & §5).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const PRESSURE_MESSAGE = 'PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED';

const GAS_GIANTS = [
  {
    basePressure: 120,
    drawList: [0, 29, 20, 21],
    environment: [0x00, 0x0e, 0x0e, 0x78],
    escapeAltHi: 117,
    id: 'body-19',
    land: 0x07_40,
    name: 'TRITON',
    offset: 76,
    origin: [3337, 3213] as const,
    safeAltHi: 118,
    skyDay: 0x05_05,
    skyNight: 0x01_01
  },
  {
    basePressure: 180,
    drawList: [0, 29, 23, 24, 25, 26],
    environment: [0x00, 0x04, 0x04, 0xb4],
    escapeAltHi: 163,
    id: 'body-22',
    land: 0x02_46,
    name: 'JUNO',
    offset: 88,
    origin: [3475, 854] as const,
    safeAltHi: 164,
    skyDay: 0x06_00,
    skyNight: 0x01_00
  }
] as const;

class Batch2Session extends TourcraftSession {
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
  moveInSpace(x: number, y: number, z: number): void {
    const e = this.state.tourcraft!;
    const f = e.flight!;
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
            x: x >>> 0,
            y: y >>> 0,
            z: z >>> 0
          }
        }
      }
    };
  }
  /// Set surface craft altitude (32-bit Y) with zero speed/throttle so a test can
  /// probe an exact `alt_hi = y >>> 16` boundary.
  setSurfaceAltitude(y: number, contact = 0): void {
    const e = this.state.tourcraft!;
    const f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          craft: {
            ...f.craft,
            contact,
            pitch: 511,
            speed: 0xff_00_10_00,
            swing: false,
            throttle: 0xff_00_10_00,
            y: y >>> 0
          }
        }
      }
    };
  }
  get world(): DionFrameWorld {
    return this.content.world as DionFrameWorld;
  }
}

const eagleInSpace = async (): Promise<Batch2Session> => {
  const s = await Batch2Session.create(content);
  s.target(181);
  press(s, 'take');
  s.target(3);
  press(s, 'board');
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  frames(s, 10);
  s.intent = IDLE;
  s.launchCraft();
  for (
    let i = 0;
    i < 1000 && s.snapshot.tourcraft!.flight!.mode !== 'space';
    i += 1
  ) {
    frames(s);
    s.drainSound();
  }
  expect(s.snapshot.location).toBe(65_535);
  return s;
};

const landOnBody = async (offset: number): Promise<Batch2Session> => {
  const body = content.system.bodies.find(b => b.offset === offset)!;
  const s = await eagleInSpace();
  s.moveInSpace(body.centre[0], body.centre[1], body.centre[2] + 32);
  frames(s, 4);
  expect(s.snapshot.location).toBe(offset);
  return s;
};

const waitNarrativeIdle = (s: Batch2Session): void => {
  for (
    let i = 0;
    i < 5000 &&
    (s.snapshot.narrative.flags[6] || s.snapshot.narrative.message.busy);
    i += 1
  ) {
    frames(s);
    s.drainSound();
  }
  expect(s.snapshot.narrative.flags[6]).toBe(false);
  expect(s.snapshot.narrative.message.busy).toBe(false);
};

const restore = async (s: TourcraftSession) =>
  Batch2Session.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );

describe('Map 5 Batch 2 — TRITON and JUNO gas giants & atmospheric pressure auto-escape (#1226)', () => {
  test('atmosphericPressure matches ROM $59CAC..$59CC2 integer-shift formula across boundaries', () => {
    expect(PRESSURE_ESCAPE_THRESHOLD).toBe(64);
    // TRITON (`$6FDD = 120`): safe at alt_hi = 118 (64), escape at alt_hi = 117 (65).
    expect(atmosphericPressure(120, 0x01_80_00_00)).toBe(0);
    expect(atmosphericPressure(120, 0x01_01_00_00)).toBe(0);
    expect(atmosphericPressure(120, 0x01_00_00_00)).toBe(0);
    expect(atmosphericPressure(120, 118 << 16)).toBe(64);
    expect(atmosphericPressure(120, 117 << 16)).toBe(65);
    expect(atmosphericPressure(120, 110 << 16)).toBe(68);
    expect(atmosphericPressure(120, 0)).toBe(120);

    // JUNO (`$6FDD = 180`): safe at alt_hi = 164 (64), escape at alt_hi = 163 (65).
    expect(atmosphericPressure(180, 0x01_80_00_00)).toBe(0);
    expect(atmosphericPressure(180, 164 << 16)).toBe(64);
    expect(atmosphericPressure(180, 163 << 16)).toBe(65);
    expect(atmosphericPressure(180, 160 << 16)).toBe(67);
    expect(atmosphericPressure(180, 0)).toBe(180);

    // Vacuum Bodies (0) and SOLON (3) never reach the escape threshold.
    expect(atmosphericPressure(0, 0)).toBe(0);
    expect(atmosphericPressure(3, 0)).toBe(3);
  });

  test('TRITON and JUNO are offered with shared group 0, sky draw lists, environment bytes, and gas-giant classification', () => {
    const group0 = content.promotion.surfaceCells.filter(c => c.group === 0);
    expect(group0).toHaveLength(256);

    for (const spec of GAS_GIANTS) {
      const placement = content.promotion.bodyPlacements.find(
        b => b.offset === spec.offset
      );
      expect(placement).toBeDefined();
      expect(placement!.id).toBe(spec.id);
      expect(placement!.name).toBe(spec.name);
      expect(placement!.islands).toHaveLength(1);
      expect(placement!.islands[0]!.group).toBe(0);
      expect([...placement!.islands[0]!.origin]).toEqual([...spec.origin]);

      const body = content.system.bodies.find(b => b.offset === spec.offset)!;
      expect(body.flags).toEqual([...spec.environment]);
      expect(body.skyNight).toBe(spec.skyNight);
      expect(body.skyDay).toBe(spec.skyDay);
      expect(isGasGiantBody(body)).toBe(true);
      expect(content.system.drawLists.get(spec.offset)).toEqual([
        ...spec.drawList
      ]);

      const world = tourcraftFrameWorld(content, 0, [], spec.offset);
      expect(world.metisGroup).toBe(0);
      expect(world.opening.groupOrigin).toEqual(spec.origin);
      expect(world.framePalette.land).toBe(spec.land);
      expect(world.framePalette.skyDay).toBe(spec.skyDay);
      expect(world.framePalette.skyNight).toBe(spec.skyNight);
    }

    // Only TRITON and JUNO in the entire Gamma System exceed the pressure escape threshold.
    const gasGiantNames = content.system.bodies
      .filter(b => isGasGiantBody(b))
      .map(b => b.name);
    expect(gasGiantNames).toEqual(['TRITON', 'JUNO']);
  });

  for (const spec of GAS_GIANTS) {
    test(`${spec.name} (${spec.id}, offset ${spec.offset}) is landable from space at Y=$01800000, renders, and survives Save/Resume`, async () => {
      const s = await landOnBody(spec.offset);
      const flight = s.snapshot.tourcraft!.flight!;
      expect(flight.mode).toBe('surface');
      expect(flight.craft.y >>> 16).toBeGreaterThan(256);
      expect(atmosphericPressure(spec.basePressure, flight.craft.y)).toBe(0);
      expect(flight.craft.swing).toBe(false);
      expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(0);
      expect(s.world.opening.groupOrigin).toEqual(spec.origin);
      expect(s.world.framePalette.land).toBe(spec.land);

      const [frameWorld, frameState] = s.frameInputs();
      expect(frameWorld.opening.groupOrigin).toEqual(spec.origin);
      const planned = planDionFrame(frameWorld, frameState);
      expect<readonly number[]>([spec.skyDay, spec.skyNight]).toContain(
        planned.palette[8]!
      );
      const enhancedSky = dionEnhancedScene(frameWorld, frameState).surface.sky;
      expect([
        enhancedSky!.day.sourceColour,
        enhancedSky!.night.sourceColour
      ]).toEqual([spec.skyDay, spec.skyNight]);

      const resumed = await restore(s);
      expect(resumed.snapshot).toEqual(s.snapshot);
      expect(resumed.world.opening.groupOrigin).toEqual(spec.origin);
    });

    test(`${spec.name} stays safe at alt_hi=${spec.safeAltHi} (64) and auto-escapes at alt_hi=${spec.escapeAltHi} (65) with message $08 even while carrying ACME UNIVERSAL`, async () => {
      const s = await landOnBody(spec.offset);
      // Confirm ACME UNIVERSAL (slot 135) is carried — it must NOT bypass pressure auto-escape.
      expect(s.snapshot.tourcraft!.carry.stack).toContain(135);

      // At minimum safe altitude (`pressure === 64`), craft stays on surface with no escape.
      s.setSurfaceAltitude(spec.safeAltHi << 16);
      frames(s, 4);
      expect(s.snapshot.location).toBe(spec.offset);
      expect(s.snapshot.tourcraft!.flight!.mode).toBe('surface');
      expect(s.snapshot.tourcraft!.flight!.craft.swing).toBe(false);
      expect(s.snapshot.narrative.message.text).not.toContain(PRESSURE_MESSAGE);

      // Wait for any opening/ambient message bar hold to clear before crossing the threshold.
      waitNarrativeIdle(s);

      // One unit of alt_hi lower (`pressure === 65 > 64`), auto-escape triggers immediately.
      s.setSurfaceAltitude(spec.escapeAltHi << 16);
      frames(s, 1);
      expect(s.snapshot.tourcraft!.flight!.craft.swing).toBe(true);
      expect(s.snapshot.tourcraft!.flight!.craft.throttle).toBe(0x00_0e_f0_00);
      expect(s.snapshot.narrative.message.text).toContain(PRESSURE_MESSAGE);

      // Continuing with no player input automatically climbs out and returns to space.
      for (
        let i = 0;
        i < 600 && s.snapshot.tourcraft!.flight!.mode !== 'space';
        i += 1
      ) {
        frames(s);
        s.drainSound();
      }
      expect(s.snapshot.location).toBe(65_535);
      expect(s.snapshot.tourcraft!.flight!.mode).toBe('space');
      expect(s.snapshot.tourcraft!.flight!.body).toBe(-1);
      expect(s.snapshot.tourcraft!.flight!.space.hold).toBeGreaterThan(0);
    });
  }

  test('$56ADC craft eligibility checks: indoors, ground contact, and non-space-capable craft do not trigger escape, and active swing does not re-trigger', () => {
    const setupOnTriton = (
      flight: TourcraftFlight,
      overrides: Partial<TourcraftFlight['state']['craft']> = {}
    ) => {
      flight.state = {
        ...flight.state,
        arrival: null,
        body: 76,
        craft: {
          ...flight.state.craft,
          contact: 0,
          pitch: 511,
          speed: 0xff_00_10_00,
          swing: false,
          throttle: 0xff_00_10_00,
          y: 117 << 16,
          ...overrides
        },
        mode: 'surface',
        pilot: 'eagle'
      };
    };

    // 1. Indoors (`outdoors = false`) still prints `$08` (`$56ADC`) but refuses launch (`$56AE2`).
    const indoor = new TourcraftFlight(content);
    setupOnTriton(indoor);
    indoor.frame(
      0,
      () => {},
      () => {},
      () => 0,
      false
    );
    expect(indoor.pressureEscaped).toBe(true);
    expect(indoor.state.craft.swing).toBe(false);

    // 2. Ground contact (`contact !== 0`) at ground level (`y = 63`, `alt_hi = 0`, `pressure = 120 > 64`)
    // still prints `$08` (`$56ADC`) but refuses launch (`$56AE8`).
    const grounded = new TourcraftFlight(content);
    setupOnTriton(grounded, { contact: 63, y: 63 });
    grounded.frame(0);
    expect(grounded.state.craft.contact).toBe(63);
    expect(grounded.pressureEscaped).toBe(true);
    expect(grounded.state.craft.swing).toBe(false);

    // 3. Non-space-capable craft (`ceiling < 100`, below `+$1A` launch gate) still prints `$08`
    // (`$56ADC`) but refuses launch (`$56AFC..$56B02`).
    const lowCeilingContent = {
      ...content,
      craft: {
        ...content.craft,
        parameters: (
          content.craft['parameters'] as readonly Record<string, unknown>[]
        ).map(p => (p['slot'] === 1 ? { ...p, ceiling: 99 } : p))
      }
    };
    const atmosphericCraft = new TourcraftFlight(lowCeilingContent);
    setupOnTriton(atmosphericCraft);
    atmosphericCraft.frame(0);
    expect(atmosphericCraft.pressureEscaped).toBe(true);
    expect(atmosphericCraft.state.craft.swing).toBe(false);

    // 4. Eligible airborne craft prints `$08` and engages the launch swing; subsequent passes
    // while pressure stays > 64 re-enter `$56ADC` (message `$08` is naturally ignored while
    // `message.busy`) without restarting the swing.
    const eligible = new TourcraftFlight(content);
    setupOnTriton(eligible);
    eligible.frame(0);
    expect(eligible.pressureEscaped).toBe(true);
    expect(eligible.state.craft.swing).toBe(true);
    eligible.frame(0);
    expect(eligible.pressureEscaped).toBe(true);
    expect(eligible.state.craft.swing).toBe(true);
  });

  test('Dion Console switch declines TRITON and JUNO cleanly without throwing or placing the player on foot', async () => {
    const s = await Batch2Session.create(content);
    frames(s);
    const startLocation = s.snapshot.location;
    const host = {
      persistence: {
        disarm: () => undefined,
        load: () => ({ kind: 'done' }),
        save: () => ({ kind: 'done' })
      },
      preferences: {
        update: () => undefined
      },
      session: () => s,
      typeface: () => undefined
    } as unknown as DionConsoleHost;

    for (const spec of GAS_GIANTS) {
      const outcome = s.switchToBody(spec.name);
      expect(outcome.kind).toBe('declined');
      if (outcome.kind === 'declined') {
        expect(outcome.reason).toContain(spec.name);
        expect(outcome.reason).toMatch(/gas giant|fly there/i);
      }
      expect(s.snapshot.location).toBe(startLocation);

      const cmd = parseDionConsoleCommand(`switch ${spec.name.toLowerCase()}`)!;
      const lines = executeDionConsoleCommand(cmd, host);
      expect(lines[0]).toMatch(/^switch declined:/);
      expect(s.snapshot.location).toBe(startLocation);
    }

    // Console help omits non-touchdown gas giants from `switch <...>`.
    const helpLines = executeDionConsoleCommand(
      parseDionConsoleCommand('help')!,
      host
    );
    const switchLine = helpLines.find(l => l.startsWith('switch <'))!;
    expect(switchLine).toBeDefined();
    expect(switchLine).not.toContain('triton');
    expect(switchLine).not.toContain('juno');
    expect(switchLine).toContain('aurora');
  });
});
