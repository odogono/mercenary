import {
  craftAdd,
  craftLongFloat,
  craftMotionPass,
  craftNegate,
  craftPass,
  craftSqrt,
  craftSquare,
  insideBox,
  launch,
  stopPreset,
  throttleDown,
  throttleForEntry,
  throttleNotchKey,
  throttleUp,
  type CraftConstants,
  type CraftProgram,
  type CraftState
} from '../craft/pass.ts';
import {
  enterSpace,
  land,
  landingPoint,
  spacePass,
  type SpaceState
} from '../craft/space.ts';
import type { CraftBody, CraftSlot } from '../craft/types.ts';
import { int, list, record } from './read.ts';
import { tourcraftBoxes } from './tourcraftBoxes.ts';
import {
  OUTWARD_FLIGHT,
  flightBody,
  type TourcraftBody,
  type TourcraftContent
} from './tourcraftContent.ts';

/// Dion's low-frame-byte playback and unrotated Body scan over the evidenced common
/// numeric passes. R6 documents the matching cores and Dion's different callers.
/// There are no destination steering rules or frame-count transition overrides.

// Immediate operands in the aligned R6 surface/space cores. Launch is Dion's
// header initializer, rather than the Damocles reverse-throttle launch wrapper.
const CONSTANTS: CraftConstants = {
  altitudeCap: 0x5_10_00,
  altitudeScale: 0x10_00_00,
  arrivalGap: -7,
  collisionExponent: 0xff_f0,
  contact: 63,
  contactQuarter: 0x2_00_00,
  groundEye: 63,
  groundY: 64,
  landingPitch: 160,
  landingStep: -100,
  landingY: 0x1_80_00_00,
  launchGate: 100,
  launchSpeedExponent: 0xf0_00,
  launchThrottle: 0xe_f0_00,
  levelPitch: 511,
  nearestStart: 0x20_10_00,
  panelFastBound: 188,
  panelHalfLightScaled: 2_496_508,
  panelLight: 804_749_254,
  panelLightSquared: 3_871_226,
  panelLightSquaredScaled: 4_526_586,
  panelSlowBound: 32,
  panelSlowScale: 1_579_004,
  pitchMask: 1023,
  spaceAltitudeScale: 0x2_00_00,
  spaceDilationBias: 0xa_10_00,
  spaceEntry: 496,
  spaceHold: 50,
  spaceLevelPitch: 512,
  spacePitch: 511,
  spaceRangeScale: 0x10_10_00,
  spaceSpeedExponent: 16,
  spaceThrottleExponent: 14,
  spaceY: 64,
  supported: 63,
  supportEye: 63,
  swingBias: 128,
  swingHigh: 768,
  swingLow: 384,
  swingMask: 1023,
  swingStep: 16,
  takeOff: 0x4_ff_ff,
  throttleCap: 0xe_00_00,
  throttleDouble: 0x1_00_00,
  throttleDown: 0xff_ff_1f_80,
  throttleKeyBound: 68,
  throttleUp: 0x10_80,
  verticalHigh: 384,
  verticalLow: 128,
  wheeledDrop: 64,
  zero: 0xff_00_10_00
};

/// ROM `$59CC6`: live atmospheric pressure `$6F30 > $40` (`64`) triggers emergency
/// space escape (`$56ADC`, docs/research/mercenary-iii-remaining-bodies.md §1).
export const PRESSURE_ESCAPE_THRESHOLD = 64;

/// ROM `$59CAC..$59CC2`: live atmospheric pressure `$6F30` on a surface pass.
/// `basePressure` is byte 3 (`$6FDD`) of the bound Body's `environment` longword
/// (`120` on `TRITON`, `180` on `JUNO`, `0` on vacuum Bodies, `3` on `SOLON`).
/// Above `alt_hi = 256`, pressure is `0`; otherwise `(basePressure * (256 - alt_hi)) >> 8`.
export const atmosphericPressure = (
  basePressure: number,
  y: number
): number => {
  const altHi = y >>> 16;
  return altHi > 256 ? 0 : (basePressure * (256 - altHi)) >> 8;
};

/// Base atmospheric pressure byte (`$6FDD`, byte 3 of the Body's `environment` longword).
export const basePressure = (body: Pick<TourcraftBody, 'flags'>): number =>
  body.flags[3] ?? 0;

/// Whether a Body's sea-level pressure (`alt_hi = 0`, `$6FDD`) exceeds the
/// emergency escape threshold (`64`), making it a fly-in-only gas giant (`TRITON`, `JUNO`).
export const isGasGiantBody = (body: Pick<TourcraftBody, 'flags'>): boolean =>
  basePressure(body) > PRESSURE_ESCAPE_THRESHOLD;

/// Promoted Bodies that the Dion Console `switch` command can place the player on foot on
/// (every promoted Body except fly-in-only gas giants whose sea-level pressure exceeds 64).
export const switchableBodies = (
  content: TourcraftContent
): readonly TourcraftContent['promotion']['bodyPlacements'][number][] =>
  content.promotion.bodyPlacements.filter(b => {
    const body = content.system.bodies.find(s => s.offset === b.offset);
    return body === undefined || !isGasGiantBody(body);
  });

const bodyForPass = (body: TourcraftBody): CraftBody => ({
  extent: body.encodedSize,
  turn: 0,
  x: body.centre[0],
  y: body.centre[1],
  z: body.centre[2]
});

export interface TourcraftFlightState {
  readonly arrival: number | null;
  readonly body: number;
  readonly cabinOffset: number;
  readonly craft: CraftState;
  readonly frameWord: number;
  readonly heldControl: number;
  readonly mode: 'surface' | 'space' | 'foot';
  readonly nextAction: number;
  readonly pilot: 'tourcraft' | 'eagle';
  readonly priorPose: readonly [number, number, number];
  readonly rate: number;
  readonly space: SpaceState;
  /// The TOURCRAFT Flight's stream (`$709E`, #1254); the outward one for EAGLE, which
  /// plays none.
  readonly stream: string;
}

export class TourcraftFlight {
  state: TourcraftFlightState;
  private readonly program: CraftProgram;
  private readonly actions: readonly {
    frame: number;
    kind: string;
    value: number;
  }[];
  /// `from` is a state to resume, or the stream of the TOURCRAFT Flight to start.
  /// `selectedIsland` is the session's Selected Island, whose workspace binds the craft's
  /// collision boxes over the Body in hand.
  constructor(
    private readonly content: TourcraftContent,
    from: TourcraftFlightState | string = OUTWARD_FLIGHT,
    private readonly selectedIsland: string | null = null
  ) {
    const restore = typeof from === 'string' ? undefined : from;
    const stream = typeof from === 'string' ? from : from.stream;
    const slots: CraftSlot[] = list(
      content.craft['parameters'],
      'craft.parameters'
    ).map(v => {
      const p = record(v, 'parameters');
      return {
        class: p['slot'] === 0 ? 'space' : 'flying',
        fall: null,
        parameters: {
          ceiling: int(p['ceiling'], 'ceiling'),
          pitchStep: int(p['pitch'], 'pitch'),
          rollExponent: int(p['rollPitchExponent'], 'rollPitchExponent'),
          speedLag: int(p['lag'], 'lag', 0, 0xff_ff_ff_ff),
          thrustGain: int(p['gain'], 'gain', 0, 0xff_ff_ff_ff),
          turnAcceleration: int(
            p['acceleration'],
            'acceleration',
            0,
            0xff_ff_ff_ff
          ),
          turnDamping: int(p['damping'], 'damping', 0, 0xff_ff_ff_ff)
        },
        routine: 0,
        slot: int(p['slot'], 'slot')
      };
    });
    this.program = {
      arithmetic: content.arithmetic,
      constants: CONSTANTS,
      slots,
      throttleKeys: []
    };
    // R4: EAGLE slot3's parameter tail equals slot1 ($56F3A..$56F56).
    slots.push({ ...slots[1]!, slot: 3 });
    const flight = content.flights.get(stream);
    if (flight === undefined) {
      throw new Error(`no TOURCRAFT Flight ${stream}`);
    }
    this.actions = flight.actions;
    const h = flight.header;
    const { systemEye, yaw } = h;
    this.state = restore ?? {
      arrival: null,
      body: flightBody(content, flight),
      cabinOffset: 0,
      craft: {
        contact: 63,
        panelSpeed: 0,
        pitch: 511,
        roll: 0,
        speed: 0xff_f0_10_00,
        supported: 0,
        supportLevel: 0,
        swing: false,
        throttle: 0xff_f0_10_00,
        trig: { pitch: 511, yaw },
        turnRate: CONSTANTS.zero,
        x: h.x,
        y: 63,
        yaw,
        z: h.z
      },
      frameWord: 0,
      heldControl: 0,
      mode: 'surface',
      nextAction: 0,
      pilot: 'tourcraft',
      priorPose: [h.x, 63, h.z],
      rate: 32,
      space: {
        dilation: 32,
        hold: 0,
        nearest: 0,
        pitchRate: CONSTANTS.zero,
        range: 0x6_17_e8,
        x: systemEye[0],
        y: systemEye[1],
        z: systemEye[2]
      },
      stream: flight.stream
    };
  }

  /// Board uses the resident's current placement, with the same stop preset as Leave.
  boardEagle(body: number, position: readonly number[], yaw: number): void {
    const craft = stopPreset(
      {
        ...this.state.craft,
        contact: 63,
        pitch: 511,
        roll: 0,
        supported: 0,
        supportLevel: 0,
        trig: { pitch: 511, yaw },
        x: position[0]!,
        y: position[1]! + 63,
        yaw,
        z: position[2]!
      },
      CONSTANTS
    );
    this.state = {
      ...this.state,
      arrival: null,
      body,
      cabinOffset: 0,
      craft,
      frameWord: 0,
      heldControl: 0,
      mode: 'surface',
      nextAction: 0,
      pilot: 'eagle',
      priorPose: [craft.x, craft.y, craft.z]
    };
  }

  leaveEagle(): boolean {
    if (
      this.state.pilot !== 'eagle' ||
      this.state.mode !== 'surface' ||
      this.state.craft.contact === 0
    ) {
      return false;
    }
    this.state = {
      ...this.state,
      craft: stopPreset(
        { ...this.state.craft, pitch: 511, roll: 0 },
        CONSTANTS
      ),
      mode: 'foot'
    };
    return true;
  }

  throttleKey(key: number): void {
    const entry =
      key >= 2 && key <= 11
        ? 8 + (key - 2) * 2
        : key >= 59 && key <= 68
          ? 9 + (key - 59) * 2
          : key === 57
            ? 128
            : undefined;
    if (entry === undefined) {
      return;
    }
    const throttle = throttleForEntry(this.state.craft, entry, CONSTANTS);
    if (throttle !== undefined) {
      this.state = {
        ...this.state,
        craft: { ...this.state.craft, swing: false, throttle }
      };
    }
  }
  throttleScale(direction: -1 | 1): void {
    const craft =
      direction < 0
        ? throttleDown(this.program, this.state.craft)
        : throttleUp(this.program, this.state.craft);
    if (craft) {
      this.state = { ...this.state, craft: { ...craft, swing: false } };
    }
  }
  throttleNotch(direction: -1 | 1): void {
    const key = throttleNotchKey(
      {
        ...this.program,
        throttleKeys: [
          ...Array.from({ length: 10 }, (_, i) => ({
            entry: 8 + i * 2,
            scancode: i + 2
          })),
          ...Array.from({ length: 10 }, (_, i) => ({
            entry: 9 + i * 2,
            scancode: i + 59
          })),
          { entry: 128, scancode: 57 }
        ]
      },
      this.state.craft,
      direction
    );
    if (key !== undefined) {
      this.throttleKey(key);
    }
  }
  launchEagle(): void {
    const result = launch(
      this.program,
      this.program.slots.find(s => s.slot === 3)!,
      this.state.craft,
      this.state.mode !== 'surface'
    );
    this.state = { ...this.state, craft: result.state };
  }

  /// The recorded key this frame consumed, if any: the playback reader `$56610` stores it in
  /// the last-key latch `$71FB` as a live key would be (#1099).
  consumedKey: number | null = null;
  /// The promoted Body offset EAGLE landed on at the end of this space frame, if any (#1075).
  landedBody: number | null = null;
  /// Whether this frame triggered ROM `$59CCA -> $56ADC` atmospheric pressure auto-escape
  /// (so the session displays system message `$08`).
  pressureEscaped = false;
  /// The unpromoted Body offset EAGLE refused at the end of this space frame, if any (#1075).
  refusedBody: number | null = null;

  private consume(kind: string): number | null {
    if (this.state.pilot === 'eagle') {
      return null;
    }
    const a = this.actions[this.state.nextAction];
    if (
      !a ||
      a.kind !== kind ||
      (a.frame & 255) !== (this.state.frameWord & 255)
    ) {
      return null;
    }
    this.state = { ...this.state, nextAction: this.state.nextAction + 1 };
    if (kind === 'key') {
      this.consumedKey = a.value;
    }
    return a.value;
  }

  /// One original input/pass invocation. Space entry's second pass shares its
  /// frame word and ticks; the caller runs the matching interpreter reentry.
  frame(
    liveStick: number,
    service: () => void = () => {},
    collision: () => void = () => {},
    bodyRotation: (body: number) => number = () => 0,
    outdoors = true
  ): void {
    this.consumedKey = null;
    this.landedBody = null;
    this.pressureEscaped = false;
    this.refusedBody = null;
    if (this.state.mode === 'foot') {
      return;
    }
    // ADR 0058: TOURCRAFT playback keeps its post-wait Body Landing at frame 462;
    // manual EAGLE Body Landing runs at the end of the triggering space frame below.
    if (this.state.pilot === 'tourcraft' && this.state.arrival !== null) {
      const b = this.content.system.bodies.find(
        b => b.offset === this.state.arrival
      )!;
      const point = landingPoint(
        this.program.arithmetic,
        this.state.space,
        bodyForPass(b),
        0
      );
      this.state = {
        ...this.state,
        arrival: null,
        body: b.offset,
        craft: land(
          this.program,
          this.state.craft,
          point,
          tourcraftBoxes(this.content, b.offset, point)
        ),
        mode: 'surface'
      };
    }
    let { cabinOffset, craft } = this.state;
    const key = this.consume('key');
    if (key !== null) {
      if (key >= 2 && key <= 11) {
        const throttle = throttleForEntry(craft, 8 + (key - 2) * 2, CONSTANTS);
        if (throttle !== undefined) {
          craft = { ...craft, swing: false, throttle };
        }
      } else if (key === 0x14) {
        craft = { ...craft, throttle: (craft.throttle + 0x1_00_00) >>> 0 };
      } else if (key === 0x39) {
        craft = { ...craft, swing: false, throttle: CONSTANTS.zero };
      } else if (key === 0x26 && craft.contact !== 0) {
        this.state = {
          ...this.state,
          craft: {
            ...stopPreset(craft, CONSTANTS),
            yaw: (craft.yaw + cabinOffset) & 65_535
          },
          mode: 'foot'
        };
        // The recorded Leave joins `$5A506`'s foot service pass before wait.
        service();
        return;
      }
    }
    if (this.state.pilot === 'tourcraft' && liveStick & 8) {
      cabinOffset = (cabinOffset + 16) & 65_535;
    } else if (this.state.pilot === 'tourcraft' && liveStick & 4) {
      cabinOffset = (cabinOffset - 16) & 65_535;
    }
    this.state = { ...this.state, cabinOffset, craft };
    this.pass(service, collision, liveStick, outdoors, bodyRotation);
    this.state = {
      ...this.state,
      frameWord: (this.state.frameWord + 1) & 65_535
    };
  }

  private pass(
    service: () => void,
    collision: () => void,
    liveStick = 0,
    outdoors = true,
    bodyRotation: (body: number) => number = () => 0
  ): void {
    const held =
      this.state.pilot === 'eagle'
        ? liveStick
        : (this.consume('stick') ?? this.state.heldControl);
    let { body, craft, mode, space } = this.state;
    let rate = 32;
    if (mode === 'surface') {
      this.state = { ...this.state, priorPose: [craft.x, craft.y, craft.z] };
      const prior = craft;
      const priorY = craft.y;
      const boxes = tourcraftBoxes(
        this.content,
        body,
        craft,
        this.selectedIsland
      );
      const slot = this.program.slots.find(
        s => s.slot === (this.state.pilot === 'eagle' ? 3 : 1)
      )!;
      const run =
        this.state.pilot === 'eagle' || craft.swing
          ? craftMotionPass
          : (
              program: CraftProgram,
              slot: CraftSlot,
              from: CraftState,
              stick: number,
              boxes: import('../craft/pass.ts').BoundBoxes
            ) => {
              const moved = craftPass(program, slot, from, stick, boxes);
              if (moved.landing) {
                throw new Error('Unsupported playback touchdown');
              }
              return { outcome: 'moved', state: moved.state };
            };
      const moved = run(this.program, slot, craft, held, boxes);
      craft = {
        ...moved.state,
        x: moved.state.x & 0x0f_ff_ff_ff,
        z: moved.state.z & 0x0f_ff_ff_ff
      };
      if (moved.outcome === 'landed') {
        mode = 'foot';
      }
      service();
      if (mode !== 'foot' && insideBox(boxes, craft)) {
        const retry = run(
          this.program,
          slot,
          {
            ...craft,
            speed: craftNegate(craft.speed),
            throttle: craftNegate(craft.throttle),
            x: prior.x,
            y: prior.y,
            z: prior.z
          },
          held,
          boxes
        );
        if (retry.outcome === 'landed') {
          mode = 'foot';
        }
        const retried = retry.state;
        craft = {
          ...retried,
          throttle:
            ((CONSTANTS.collisionExponent << 16) |
              (retried.throttle & 65_535)) >>>
            0,
          x: retried.x & 0x0f_ff_ff_ff,
          z: retried.z & 0x0f_ff_ff_ff
        };
        collision();
      }
      if (mode === 'surface') {
        const boundBody = this.content.system.bodies.find(
          b => b.offset === body
        );
        if (
          boundBody !== undefined &&
          atmosphericPressure(basePressure(boundBody), craft.y) >
            PRESSURE_ESCAPE_THRESHOLD
        ) {
          // ROM `$59CAC..$59CCA -> $56ADC`: live atmospheric pressure `$6F30 > $40` prints
          // system message `$08` unconditionally (`$56ADC`, `$55B00` drops repeats while the
          // bar is busy), then `$56AE2..$56B0E` triggers the emergency space-launch swing
          // when outdoors, airborne (`contact === 0`), and space-capable (`+$1A >= 100`,
          // checked by `launch`). Carrying ACME UNIVERSAL does not bypass this check.
          this.pressureEscaped = true;
          if (outdoors && !craft.swing) {
            const escaped = launch(this.program, slot, craft, false);
            if (escaped.outcome === 'launched') {
              craft = escaped.state;
            }
          }
        }
      }
      if (mode !== 'foot' && priorY >>> 16 >= CONSTANTS.spaceEntry) {
        const entered = enterSpace(
          this.program,
          craft,
          space,
          bodyForPass(this.content.system.bodies.find(b => b.offset === body)!)
        );
        craft = entered.craft;
        space = entered.space;
        mode = 'space';
        this.state = {
          ...this.state,
          body: -1,
          craft,
          heldControl: held,
          mode,
          rate,
          space
        };
        // Recovered zero-tick loop reentry, with no new live input delivery.
        this.pass(service, collision, liveStick, outdoors, bodyRotation);
        return;
      }
    } else {
      const moved = spacePass(
        this.program,
        this.program.slots[0]!,
        craft,
        space,
        held
      );
      craft = {
        ...moved.craft,
        panelSpeed: moved.craft.panelSpeed >>> 0,
        x: moved.craft.x >>> 0,
        y: moved.craft.y >>> 0,
        z: moved.craft.z >>> 0
      };
      space = {
        ...moved.space,
        x: moved.space.x >>> 0,
        y: moved.space.y >>> 0,
        z: moved.space.z >>> 0
      };
      rate = space.dilation;
      let range = CONSTANTS.nearestStart;
      let nearest = space.nearest;
      for (const i of this.content.system.spaceScan) {
        const b = this.content.system.bodies[i]!;
        if (b.centre[1] < 0) {
          continue;
        }
        const squares = [0, 1, 2].map(axis =>
          craftSquare(
            this.program.arithmetic,
            craftLongFloat(b.centre[axis]! - [space.x, space.y, space.z][axis]!)
          )
        );
        const length = craftSqrt(
          this.program.arithmetic,
          craftAdd(craftAdd(squares[0]!, squares[1]!), squares[2]!)
        );
        if (((length - range) | 0) < 0) {
          range = length;
          nearest = b.offset;
        }
      }
      if (space.hold !== 0) {
        space = { ...space, hold: space.hold - 1 };
      } else if (nearest !== 0) {
        // ROM `$53F54`: `move.w a0, d0; beq.w $53f70` unconditionally excludes DIALIS
        // (`body-00`, offset 0) from Body Landing; approaching DIALIS keeps the craft
        // in space with no heat death (docs/research/mercenary-iii-remaining-bodies.md).
        const b = this.content.system.bodies.find(b => b.offset === nearest)!;
        if ((range >>> 16) - (b.encodedSize >>> 16) < CONSTANTS.arrivalGap) {
          if (this.state.pilot === 'eagle') {
            if (
              this.content.promotion.bodyPlacements.some(
                p => p.offset === b.offset
              )
            ) {
              // ADR 0058 (#1075): manual EAGLE Body Landing completes at the end of the
              // triggering space frame, keeping `rate = space.dilation` until the next
              // frame's first surface pass (`$5A8E8 -> $5A15E -> bra $5A41A`).
              const point = landingPoint(
                this.program.arithmetic,
                space,
                bodyForPass(b),
                bodyRotation(b.offset)
              );
              craft = land(
                this.program,
                craft,
                point,
                tourcraftBoxes(this.content, b.offset, point)
              );
              body = b.offset;
              mode = 'surface';
              this.landedBody = b.offset;
              this.state = {
                ...this.state,
                arrival: null,
                priorPose: [craft.x, craft.y, craft.z]
              };
            } else {
              this.refusedBody = b.offset;
              space = { ...space, hold: CONSTANTS.spaceHold };
            }
          } else {
            this.state = { ...this.state, arrival: b.offset };
          }
        }
      }
      space = { ...space, nearest, range };
    }
    craft = { ...craft, trig: { pitch: craft.pitch, yaw: craft.yaw } };
    this.state = {
      ...this.state,
      body,
      craft,
      heldControl: held,
      mode,
      rate,
      space
    };
  }
}
