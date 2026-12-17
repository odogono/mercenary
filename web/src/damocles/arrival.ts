import { craftPanelSpeed } from '../craft/pass.ts';
import type { SkyPass, StarPixel } from '../enhanced/sky.ts';
import type { GammaSystemDocument } from '../flyover/documents.ts';
import type { Vector3 } from '../orientation/index.ts';
import type { PresentationPreset } from '../settings/index.ts';
import type { FixedStepClock } from '../shell/clock.ts';
import {
  CueCursor,
  resolveTimeline,
  sampleWaypoints,
  type CueTime
} from '../shell/presentationTimeline.ts';
import type { ImpactTime } from './comet.ts';
import {
  BLANK_DAMOCLES_DISPLAY,
  advanceDisplay,
  beneathOf,
  displayCells,
  startDisplay,
  type DamoclesDisplay,
  type DamoclesMessageId
} from './display.ts';
import type { ErisPresentationDocument } from './documents.ts';
import { classifyPosition } from './islands.ts';
import type { DamoclesProgramme } from './psg.ts';
import type { DamoclesSnapshot } from './session.ts';
import type { Effect } from './story.ts';
import { presentedText, type DamoclesStrings } from './strings.ts';
import {
  SURFACE_CELLS,
  bearingFromYaw,
  bodyCellOf,
  inIslandFrame,
  islandLocalCell,
  pitchFromWord
} from './world.ts';

/// Damocles's recovered opening Arrival sequence and `script070110` briefing (ADR 0099, #1210,
/// #1216).
///
/// Pre-handover Browser Shell presentation only: this module never touches `DamoclesSession` or
/// `DamoclesSaveSnapshot`. While the Arrival runs, `DamoclesSession` stays idle at its exact
/// `02-47-28` Capital Spaceport on-foot handover state, so watching the sequence to completion and
/// skipping it at any point land on identical New Game Save Snapshots.
///
/// Facts and VBL timings come from `docs/research/damocles-opening-arrival.md` and
/// `docs/research/damocles-noise-draws.md`. The `script070110` schedule, VBL milestones, space
/// and Eris flight waypoints preserve the recovered counts. ADR 0102 ties the briefing
/// to the flight instead of replaying independent waits. The 80 Novadrive
/// descent streaks are a presentation-only authored radial approximation of `$051476`–`$0516CA`
/// (matching the 607-VBL duration, 80-streak count and 320×136 ST view bounds rather than the
/// 5-word noise-table draws).

export type DamoclesArrivalPhase =
  'approach' | 'descent' | 'done' | 'landing' | 'space';

export type DamoclesArrivalEntry = 'done' | 'fresh';

/// The Working Authority's PAL field rate (`eris.json` `time.vblHertz`), which paces cues, streaks and the Authentic view.
export const ARRIVAL_VBL_HERTZ = 50;
export const ARRIVAL_VBL_SECONDS = 1 / ARRIVAL_VBL_HERTZ;

/// Key VBL milestones measured from New Game (`$051052`, sample 1,677 in #1210):
/// - `0..607`: Novadrive descent streaks (`$0511B2`–`$05121C`)
/// - `607..1512`: Gamma System space flight and relativistic sweep (`$051220` to Body Landing)
/// - `1512..6991`: Eris atmospheric approach over sea and Capital City island
/// - `6991..7355`: Capital Spaceport runway touchdown, braking, leave (`7332`) and release (`7355`)
export const ARRIVAL_DESCENT_END_VBL = 607;
export const ARRIVAL_SWEEP_START_VBL = 1003;
export const ARRIVAL_ERIS_LANDING_VBL = 1512;
export const ARRIVAL_TOUCHDOWN_VBL = 6991;
/// The craft comes to rest on the runway (`erisWaypoints` speed 0 from here).
export const ARRIVAL_REST_VBL = 7233;
export const ARRIVAL_LEAVE_VBL = 7332;
export const RECORDED_HANDOVER_VBL = 7355;

/// The Impact Clock at New Game (`-15560`, `04-19-20`) and at handover (`-10048`, `02-47-28`).
export const ARRIVAL_START_CLOCK_SECONDS = -15_560;
export const ARRIVAL_HANDOVER_CLOCK_SECONDS = -10_048;

/// The 15 inline briefing messages of `script070110` in payload order.
export const ARRIVAL_SCRIPT_MESSAGES = [
  'script070110-inline-1',
  'script070110-inline-2',
  'script070110-inline-3',
  'script070110-inline-4',
  'script070110-inline-5',
  'script070110-inline-6',
  'script070110-inline-7',
  'script070110-inline-8',
  'script070110-inline-9',
  'script070110-inline-10',
  'script070110-inline-11',
  'script070110-inline-12',
  'script070110-inline-13',
  'script070110-inline-14',
  'script070110-inline-15'
] as const satisfies readonly DamoclesMessageId[];

/// The recording counts from the title checkpoint. New Game is sample 1677.
/// The script table counts from 1 at sample 1682, five fields later.
export const recordedBriefing = [
  6, 157, 362, 621, 773, 929, 985, 1138, 1289, 1440, 1592, 1962, 2277, 2947,
  3101, 3254, 3408, 3682, 4598, 5133, 5816, 6156, 6316
].map(field => (field - 1 + 5) / ARRIVAL_VBL_HERTZ);

export const arrivalMoments = {
  bodyLanding: ARRIVAL_ERIS_LANDING_VBL / ARRIVAL_VBL_HERTZ,
  rest: ARRIVAL_REST_VBL / ARRIVAL_VBL_HERTZ,
  stepOut: ARRIVAL_LEAVE_VBL / ARRIVAL_VBL_HERTZ,
  touchdown: ARRIVAL_TOUCHDOWN_VBL / ARRIVAL_VBL_HERTZ
};

type FlightTime = CueTime<keyof typeof arrivalMoments>;
const readingTime = 3;

const line = (ordinal: number, at: FlightTime) => ({
  at,
  minimum: readingTime,
  name: `line ${ordinal}`,
  value: ARRIVAL_SCRIPT_MESSAGES[ordinal - 1]!
});
const clear = (ordinal: number, at: FlightTime) =>
  ({
    at,
    name: `blank after line ${ordinal}`,
    value: 'system-string-50'
  }) as const;
const countdown = (after: number): FlightTime => ({
  moment: 'touchdown',
  offset: -80 + after
});

// Start the President's briefing three seconds after the countdown clears.
// Keep each subsequent gap from the recorded script, including both blanks.
const countdownClear = recordedBriefing[12]! - recordedBriefing[11]!;
const president = (index: number) =>
  countdown(
    countdownClear + 3 + (recordedBriefing[index]! - recordedBriefing[13]!)
  );

/// See docs/design/damocles-arrival-timing.md. The atmosphere blank moves
/// after the autopilot line. Handover itself clears the last line.
export const arrivalBriefing = (flight: typeof arrivalMoments) =>
  resolveTimeline<keyof typeof flight, DamoclesMessageId | null>(flight, [
    line(1, recordedBriefing[0]!),
    line(2, recordedBriefing[1]!),
    line(3, recordedBriefing[2]!),
    line(4, recordedBriefing[3]!),
    line(5, recordedBriefing[4]!),
    clear(5, recordedBriefing[5]!),
    line(6, recordedBriefing[6]!),
    clear(6, recordedBriefing[7]!),
    line(7, { moment: 'bodyLanding' }),
    line(8, { moment: 'bodyLanding', offset: 3.02 }),
    clear(8, { moment: 'bodyLanding', offset: 3.02 + 7.4 }),
    line(9, countdown(0)),
    clear(9, countdown(countdownClear)),
    line(10, president(13)),
    clear(10, president(14)),
    line(11, president(15)),
    line(12, president(16)),
    clear(12, president(17)),
    line(13, recordedBriefing[18]!),
    clear(13, recordedBriefing[19]!),
    line(14, { moment: 'touchdown' }),
    line(15, { moment: 'stepOut' }),
    {
      at: { moment: 'stepOut', offset: readingTime },
      name: 'handover',
      value: null
    }
  ]);

const handoverField = (briefing: ReturnType<typeof arrivalBriefing>) =>
  Math.round(briefing.at(-1)!.at * ARRIVAL_VBL_HERTZ);
const defaultBriefing = arrivalBriefing(arrivalMoments);
export const ARRIVAL_TOTAL_VBLS = handoverField(defaultBriefing);
export type ArrivalEffect = { readonly at: number } & (
  | Extract<Effect, { type: 'message' }>
  | {
      readonly cue: Extract<DamoclesProgramme, `descent-${string}`>;
      readonly type: 'sound-request';
    }
);

export interface DronePosition {
  readonly at: number;
  readonly steps: number;
}

interface SpaceWaypoint {
  readonly at: number;
  readonly clock: number;
  readonly dilation: number;
  readonly panelSpeed: number;
  readonly pitch: number;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly z: number;
}

/// Space-half waypoints recovered from New Game through the relativistic sweep to Eris Body
/// Landing (`docs/research/damocles-opening-arrival.md`). `panelSpeed` is the 4.28 fixed-point
/// speed field (`$04DFEC`); near-c sweep peaks near `2.99792458 × 2^28`.
const SPACE_WAYPOINTS: readonly SpaceWaypoint[] = [
  {
    at: ARRIVAL_DESCENT_END_VBL / ARRIVAL_VBL_HERTZ,
    clock: -15_548,
    dilation: 32,
    panelSpeed: 0,
    pitch: 587,
    x: -2_287_201,
    y: 20_985,
    yaw: 1024,
    z: 2_104_755
  },
  {
    at: 700 / ARRIVAL_VBL_HERTZ,
    clock: -15_546,
    dilation: 32,
    panelSpeed: 0,
    pitch: 587,
    x: -2_287_201,
    y: 20_985,
    yaw: 998,
    z: 2_104_755
  },
  {
    at: 800 / ARRIVAL_VBL_HERTZ,
    clock: -15_544,
    dilation: 32,
    panelSpeed: 0,
    pitch: 584,
    x: -2_287_201,
    y: 20_985,
    yaw: 971,
    z: 2_104_755
  },
  {
    at: 900 / ARRIVAL_VBL_HERTZ,
    clock: -15_542,
    dilation: 32,
    panelSpeed: 0,
    pitch: 573,
    x: -2_287_201,
    y: 20_985,
    yaw: 946,
    z: 2_104_755
  },
  {
    at: ARRIVAL_SWEEP_START_VBL / ARRIVAL_VBL_HERTZ,
    clock: -15_540,
    dilation: 0x7f_ff,
    panelSpeed: 0x2f_f7_7c_76,
    pitch: 513,
    x: -2_287_201,
    y: 20_985,
    yaw: 920,
    z: 2_104_755
  },
  {
    at: 1053 / ARRIVAL_VBL_HERTZ,
    clock: -14_516,
    dilation: 0x7f_ff,
    panelSpeed: 0x2f_f7_7c_76,
    pitch: 513,
    x: -1_893_997,
    y: 10_840,
    yaw: 908,
    z: 1_711_539
  },
  {
    at: 1103 / ARRIVAL_VBL_HERTZ,
    clock: -13_494,
    dilation: 30_040,
    panelSpeed: 0x2f_f7_7a_00,
    pitch: 513,
    x: -1_519_103,
    y: 1962,
    yaw: 899,
    z: 1_334_531
  },
  {
    at: 1153 / ARRIVAL_VBL_HERTZ,
    clock: -12_759,
    dilation: 21_976,
    panelSpeed: 0x2f_f7_76_00,
    pitch: 512,
    x: -1_330_143,
    y: 113,
    yaw: 901,
    z: 1_135_239
  },
  {
    at: 1203 / ARRIVAL_VBL_HERTZ,
    clock: -12_089,
    dilation: 20_784,
    panelSpeed: 0x2f_f7_72_00,
    pitch: 512,
    x: -1_140_463,
    y: -739,
    yaw: 901,
    z: 932_351
  },
  {
    at: 1253 / ARRIVAL_VBL_HERTZ,
    clock: -11_460,
    dilation: 19_456,
    panelSpeed: 0x2f_f7_6c_00,
    pitch: 511,
    x: -976_167,
    y: -1477,
    yaw: 901,
    z: 756_611
  },
  {
    at: 1303 / ARRIVAL_VBL_HERTZ,
    clock: -10_871,
    dilation: 17_504,
    panelSpeed: 0x2f_f7_60_00,
    pitch: 511,
    x: -809_699,
    y: -730,
    yaw: 900,
    z: 579_023
  },
  {
    at: 1353 / ARRIVAL_VBL_HERTZ,
    clock: -10_409,
    dilation: 11_000,
    panelSpeed: 0x2f_f7_00_00,
    pitch: 511,
    x: -690_707,
    y: -200,
    yaw: 899,
    z: 453_799
  },
  {
    at: 1403 / ARRIVAL_VBL_HERTZ,
    clock: -10_214,
    dilation: 2150,
    panelSpeed: 0x2f_e0_00_00,
    pitch: 511,
    x: -639_029,
    y: 30,
    yaw: 899,
    z: 399_815
  },
  {
    at: 1453 / ARRIVAL_VBL_HERTZ,
    clock: -10_177,
    dilation: 504,
    panelSpeed: 0x2d_00_00_00,
    pitch: 509,
    x: -632_149,
    y: 140,
    yaw: 896,
    z: 392_806
  },
  {
    at: 1511 / ARRIVAL_VBL_HERTZ,
    clock: -10_165,
    dilation: 251,
    panelSpeed: 0x18_00_00_00,
    pitch: 506,
    x: -630_485,
    y: 199,
    yaw: 896,
    z: 391_132
  }
];

interface SurfaceWaypoint {
  readonly at: number;
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly z: number;
}

/// Eris atmospheric flight and landing waypoints from Body Landing (`vbl 1512`, `02-49-25`) to
/// stepping out at Capital Spaceport (`vbl 7332`, `02-47-28`). X and Z wrap across Eris's 4,096-
/// cell torus (`0x10000000` raw units) and are unwrapped smoothly during interpolation.
const erisWaypoints = (
  flight: typeof arrivalMoments
): readonly SurfaceWaypoint[] => [
  {
    at: flight.bodyLanding,
    pitch: 506,
    roll: 0,
    speed: 0x00_07_1f_28,
    x: 116_916_224,
    y: 25_165_824,
    yaw: 896,
    z: 254_279_680
  },
  {
    at: 1600 / ARRIVAL_VBL_HERTZ,
    pitch: 522,
    roll: 45,
    speed: 0x00_13_18_fc,
    x: 125_231_528,
    y: 24_582_122,
    yaw: 7,
    z: 239_844_224
  },
  {
    at: 1750 / ARRIVAL_VBL_HERTZ,
    pitch: 532,
    roll: -3,
    speed: 0x00_13_18_fc,
    x: 101_515_800,
    y: 22_478_650,
    yaw: 299,
    z: 229_576_853
  },
  {
    at: 1950 / ARRIVAL_VBL_HERTZ,
    pitch: 544,
    roll: 5,
    speed: 0x00_13_18_fc,
    x: 65_322_520,
    y: 15_061_562,
    yaw: 332,
    z: 240_057_237
  },
  {
    at: 2150 / ARRIVAL_VBL_HERTZ,
    pitch: 544,
    roll: 0,
    speed: 0x00_13_18_fc,
    x: 33_828_376,
    y: 7_923_002,
    yaw: 332,
    z: 256_029_589
  },
  {
    at: 2323 / ARRIVAL_VBL_HERTZ,
    pitch: 546,
    roll: 3,
    speed: 0x00_11_19_aa,
    x: 7_936_664,
    y: 974_426,
    yaw: 367,
    z: 2_787_317
  },
  {
    at: 2500 / ARRIVAL_VBL_HERTZ,
    pitch: 528,
    roll: -3,
    speed: 0x00_10_15_00,
    x: 5_483_656,
    y: 423_166,
    yaw: 423,
    z: 6_216_501
  },
  {
    at: 2700 / ARRIVAL_VBL_HERTZ,
    pitch: 542,
    roll: 0,
    speed: 0x00_0f_12_6a,
    x: 4_467_552,
    y: 178_628,
    yaw: 418,
    z: 7_802_781
  },
  {
    at: 2900 / ARRIVAL_VBL_HERTZ,
    pitch: 540,
    roll: 12,
    speed: 0x00_0c_1f_38,
    x: 4_214_028,
    y: 19_921,
    yaw: 534,
    z: 8_468_359
  },
  {
    at: 3100 / ARRIVAL_VBL_HERTZ,
    pitch: 526,
    roll: 21,
    speed: 0x00_0b_18_fc,
    x: 4_257_998,
    y: 6693,
    yaw: 611,
    z: 8_591_842
  },
  {
    at: 3323 / ARRIVAL_VBL_HERTZ,
    pitch: 510,
    roll: 23,
    speed: 0x00_0a_18_fc,
    x: 4_300_332,
    y: 2507,
    yaw: 762,
    z: 8_619_833
  },
  {
    at: 3600 / ARRIVAL_VBL_HERTZ,
    pitch: 508,
    roll: 7,
    speed: 0x00_0a_18_fc,
    x: 4_391_296,
    y: 3477,
    yaw: 778,
    z: 8_623_112
  },
  {
    at: 3900 / ARRIVAL_VBL_HERTZ,
    pitch: 508,
    roll: -2,
    speed: 0x00_0a_18_fc,
    x: 4_458_216,
    y: 4905,
    yaw: 760,
    z: 8_619_249
  },
  {
    at: 4200 / ARRIVAL_VBL_HERTZ,
    pitch: 518,
    roll: -12,
    speed: 0x00_0a_18_fc,
    x: 4_542_564,
    y: 4357,
    yaw: 739,
    z: 8_618_340
  },
  {
    at: 4500 / ARRIVAL_VBL_HERTZ,
    pitch: 508,
    roll: 0,
    speed: 0x00_0a_18_fc,
    x: 4_620_460,
    y: 8168,
    yaw: 610,
    z: 8_692_971
  },
  {
    at: 4823 / ARRIVAL_VBL_HERTZ,
    pitch: 516,
    roll: 5,
    speed: 0x00_0a_18_fc,
    x: 4_669_304,
    y: 7193,
    yaw: 511,
    z: 8_803_270
  },
  {
    at: 5100 / ARRIVAL_VBL_HERTZ,
    pitch: 520,
    roll: 0,
    speed: 0x00_08_19_46,
    x: 4_674_715,
    y: 4296,
    yaw: 525,
    z: 8_880_923
  },
  {
    at: 5400 / ARRIVAL_VBL_HERTZ,
    pitch: 520,
    roll: 7,
    speed: 0x00_08_18_fc,
    x: 4_677_241,
    y: 3036,
    yaw: 534,
    z: 8_904_668
  },
  {
    at: 5700 / ARRIVAL_VBL_HERTZ,
    pitch: 524,
    roll: 1,
    speed: 0x00_08_18_fc,
    x: 4_679_941,
    y: 2191,
    yaw: 534,
    z: 8_920_393
  },
  {
    at: 6000 / ARRIVAL_VBL_HERTZ,
    pitch: 534,
    roll: 0,
    speed: 0x00_07_18_fc,
    x: 4_681_145,
    y: 1316,
    yaw: 534,
    z: 8_929_058
  },
  {
    at: 6300 / ARRIVAL_VBL_HERTZ,
    pitch: 528,
    roll: -1,
    speed: 0x00_06_18_fc,
    x: 4_681_525,
    y: 771,
    yaw: 523,
    z: 8_933_000
  },
  {
    at: 6600 / ARRIVAL_VBL_HERTZ,
    pitch: 534,
    roll: 0,
    speed: 0x00_06_18_fc,
    x: 4_681_735,
    y: 444,
    yaw: 523,
    z: 8_935_970
  },
  {
    at: 6850 / ARRIVAL_VBL_HERTZ,
    pitch: 526,
    roll: -3,
    speed: 0x00_06_18_fc,
    x: 4_681_897,
    y: 147,
    yaw: 516,
    z: 8_938_441
  },
  {
    at: flight.touchdown,
    pitch: 512,
    roll: 0,
    speed: 0x00_06_18_fc,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_939_941
  },
  {
    at: flight.touchdown + (7120 - ARRIVAL_TOUCHDOWN_VBL) / ARRIVAL_VBL_HERTZ,
    pitch: 512,
    roll: 0,
    speed: 0x00_04_18_fc,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_365
  },
  {
    at: flight.rest,
    pitch: 512,
    roll: 0,
    speed: 0,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_589
  },
  {
    at: flight.stepOut,
    pitch: 512,
    roll: 0,
    speed: 0,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_589
  }
];

const STREAK_COUNT = 80;
const STREAK_COLOURS = ['#ffffff', '#c8e4ff', '#92b8e8', '#688cc0'] as const;
const VIEW_COLUMNS = 320;
const VIEW_ROWS = 136;
const CENTRE_COLUMN = 160;
const CENTRE_ROW = 68;
const ARRIVAL_CRAFT_SLOT = 7;
const ARRIVAL_CRAFT_INSTANCE = `object-slot-${ARRIVAL_CRAFT_SLOT}`;
const TORUS_SPAN = SURFACE_CELLS * 65_536;
const YAW_TURN = 1024;
const UNMEASURED_ALTITUDE = 100 * 0x1_00_00;
const UNMEASURED_CELL = { x: 100, z: 100 };
/// The altitude, in raw units, below which the Arrival draws Eris's Haze at its ordinary
/// thickness: four Region cells, the authored Haze half distance (`atmosphere.ts`). Above it the
/// Haze thins with the square of the altitude, so the descent through Eris's atmosphere shows
/// the ground below rather than a wall of sky colour.
const ARRIVAL_HAZE_ALTITUDE = 0x4_00_00;

/// The factor the Arrival scales Eris's Haze half distance by at `altitude`: 1 at or below
/// `ARRIVAL_HAZE_ALTITUDE`, growing with the square of the altitude above it.
export const arrivalHazeScale = (altitude: number): number =>
  altitude <= ARRIVAL_HAZE_ALTITUDE
    ? 1
    : (altitude / ARRIVAL_HAZE_ALTITUDE) ** 2;

interface Streak {
  readonly colour: string;
  x: number;
  y: number;
  z: number;
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const lerpAngle = (
  a: number,
  b: number,
  t: number,
  turn = YAW_TURN
): number => {
  let delta = (b - a) % turn;
  if (delta > turn / 2) {
    delta -= turn;
  } else if (delta < -turn / 2) {
    delta += turn;
  }
  return (((a + delta * t) % turn) + turn) % turn;
};

const lerpTorus = (a: number, b: number, t: number): number => {
  let delta = (b - a) % TORUS_SPAN;
  if (delta > TORUS_SPAN / 2) {
    delta -= TORUS_SPAN;
  } else if (delta < -TORUS_SPAN / 2) {
    delta += TORUS_SPAN;
  }
  return (((a + delta * t) % TORUS_SPAN) + TORUS_SPAN) % TORUS_SPAN;
};

const nearestSystemBody = (
  system: GammaSystemDocument,
  eye: Vector3
): { readonly id: string; readonly name: string; readonly range: number } => {
  let best = system.bodies[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const body of system.bodies) {
    const distance = Math.hypot(
      body.position.x - eye.x,
      body.position.y - eye.y,
      body.position.z - eye.z
    );
    if (distance < bestDistance) {
      bestDistance = distance;
      best = body;
    }
  }
  return {
    id: `body-${best.sourceIndex}`,
    name: best.name.toUpperCase(),
    range: bestDistance
  };
};

export interface DamoclesArrivalOptions {
  readonly doc: ErisPresentationDocument;
  readonly entry: DamoclesArrivalEntry;
  readonly flight?: Readonly<typeof arrivalMoments>;
  readonly noiseWords?: Uint16Array;
  readonly strings: DamoclesStrings;
  readonly system: GammaSystemDocument;
}

/// Pre-handover director for Damocles's recovered Arrival sequence (ADR 0099).
///
/// The recovered 50 Hz fields drive the briefing, streaks and sound. Enhanced also samples
/// flight between fields. The director holds no reference to the Gameplay Session, which
/// stays at its New Game state until handover.
export class DamoclesArrivalDirector {
  private readonly doc: ErisPresentationDocument;
  private readonly noiseWords: Uint16Array;
  private readonly strings: DamoclesStrings;
  private readonly system: GammaSystemDocument;

  private accumulator = 0;
  private currentVbl = 0;
  private display: DamoclesDisplay = BLANK_DAMOCLES_DISPLAY;
  private effects: ArrivalEffect[] = [];
  private noiseCursor = 0;
  private readonly flight: Readonly<typeof arrivalMoments>;
  private readonly waypoints: readonly SurfaceWaypoint[];
  private readonly handover: number;
  private readonly cues: CueCursor<DamoclesMessageId | null>;
  private readonly streaks: Streak[] = [];
  private finished: boolean;

  constructor(options: DamoclesArrivalOptions) {
    this.flight = { ...(options.flight ?? arrivalMoments) };
    const briefing = options.flight
      ? arrivalBriefing(this.flight)
      : defaultBriefing;
    this.handover = handoverField(briefing);
    this.cues = new CueCursor(briefing);
    this.waypoints = erisWaypoints(this.flight);
    this.doc = options.doc;
    this.noiseWords = options.noiseWords ?? new Uint16Array();
    this.strings = options.strings;
    this.system = options.system;
    this.finished = options.entry === 'done';
    if (!this.finished) {
      // The first pitch change is at zero, before the streaks move.
      this.effects.push({ at: 0, cue: 'descent-start', type: 'sound-request' });
      this.beginDescentField();
      for (let index = 0; index < STREAK_COUNT; index += 1) {
        this.streaks.push(this.spawnStreak(true));
      }
    }
  }

  get phase(): DamoclesArrivalPhase {
    if (this.finished) {
      return 'done';
    }
    if (this.currentVbl < ARRIVAL_DESCENT_END_VBL) {
      return 'descent';
    }
    if (this.seconds < this.flight.bodyLanding) {
      return 'space';
    }
    if (this.seconds < this.flight.touchdown) {
      return 'approach';
    }
    return 'landing';
  }

  private get seconds(): number {
    return this.currentVbl / ARRIVAL_VBL_HERTZ;
  }

  /// Keep the fractional field in the audio timebase so a late unlock does not
  /// postpone the next step or the end.
  get descent(): DronePosition | null {
    return this.phase === 'descent'
      ? {
          at: this.seconds + Math.max(0, this.accumulator),
          steps: this.currentVbl + 1
        }
      : null;
  }

  get vbl(): number {
    return this.currentVbl;
  }

  isActive(): boolean {
    return !this.finished;
  }

  /// Between fields only the flight moves. Streaks and the final hold stay at 50 Hz.
  movesBetweenFields(preset: PresentationPreset): boolean {
    return (
      preset === 'enhanced' &&
      !this.finished &&
      this.currentVbl >= ARRIVAL_DESCENT_END_VBL &&
      this.seconds < this.flight.rest
    );
  }

  /// Advance the Arrival by `seconds` of frame time. Returns true when this call transitioned the
  /// Arrival into `'done'`.
  step(seconds: number): boolean {
    if (this.finished || seconds <= 0) {
      return false;
    }
    this.accumulator += seconds;
    let completed = false;
    while (this.accumulator + 1e-9 >= ARRIVAL_VBL_SECONDS && !this.finished) {
      this.accumulator -= ARRIVAL_VBL_SECONDS;
      this.stepOneVbl();
      if (this.finished) {
        completed = true;
      }
    }
    return completed;
  }

  /// Skip immediately to the handover. Leaves no pending Arrival effects.
  skip(): void {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.currentVbl = this.handover;
    this.display = BLANK_DAMOCLES_DISPLAY;
    this.effects = [];
  }

  /// Drain audio and console effects emitted since the last drain.
  drainEffects(): readonly ArrivalEffect[] {
    if (this.effects.length === 0) {
      return [];
    }
    const drained = this.effects;
    this.effects = [];
    return drained;
  }

  /// The 80 Novadrive descent streaks (an authored radial approximation of `$051476`–`$0516CA`)
  /// as ST screen pixels for `SkyPass`.
  descentSkyPass(): SkyPass {
    const stars: StarPixel[] = [];
    for (const streak of this.streaks) {
      if (streak.z <= 1) {
        continue;
      }
      const headX = Math.round(CENTRE_COLUMN + (streak.x * 120) / streak.z);
      const headY = Math.round(CENTRE_ROW + (streak.y * 120) / streak.z);
      const tailZ = streak.z + 18;
      const tailX = Math.round(CENTRE_COLUMN + (streak.x * 120) / tailZ);
      const tailY = Math.round(CENTRE_ROW + (streak.y * 120) / tailZ);
      const steps = Math.max(
        1,
        Math.min(12, Math.max(Math.abs(headX - tailX), Math.abs(headY - tailY)))
      );
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        const column = Math.round(lerp(tailX, headX, t));
        const row = Math.round(lerp(tailY, headY, t));
        if (
          column >= 0 &&
          column < VIEW_COLUMNS &&
          row >= 0 &&
          row < VIEW_ROWS
        ) {
          stars.push({ colour: streak.colour, column, row });
        }
      }
    }
    return {
      bodies: [],
      halfWidthDivisor: this.system.sky.halfWidthDivisor,
      horizonCut: false,
      projectionScale: this.system.sky.projectionScale,
      stars
    };
  }

  /// Build the Arrival's presentation-only `DamoclesSnapshot` over the untouched handover snapshot.
  present(
    base: DamoclesSnapshot,
    preset: PresentationPreset
  ): DamoclesSnapshot {
    if (this.finished) {
      return base;
    }
    // Only the moving view samples between fields. The director owns all discrete cues.
    const enhanced = this.movesBetweenFields(preset);
    const seconds =
      this.seconds + (enhanced ? Math.max(0, this.accumulator) : 0);
    const coordinate = enhanced ? (value: number) => value : Math.round;
    const activeText =
      this.display.kind === 'scrolling'
        ? (presentedText(this.strings, this.display.id) ?? '')
        : '';
    const cells = displayCells(this.display, activeText);
    const orientation = this.doc.orientation;

    // The handover surface has the Arrival craft parked on the runway, where the player steps out
    // of it. Aboard, the player is inside that craft, so its parked copy is not drawn.
    const surface = {
      ...base.surface,
      placements: base.surface.placements.filter(
        placement => placement.id !== ARRIVAL_CRAFT_INSTANCE
      )
    };
    const common = {
      bodyTurn: 0,
      display: this.display,
      displayCells: cells,
      structure: null,
      surface
    } as const;

    if (seconds < ARRIVAL_DESCENT_END_VBL / ARRIVAL_VBL_HERTZ) {
      const whole = Math.floor(seconds + 1e-9);
      const impact: ImpactTime = {
        fraction: Math.floor((seconds - whole) * 32),
        seconds: ARRIVAL_START_CLOCK_SECONDS + whole
      };
      return {
        ...base,
        ...common,
        bodyName: 'DAMOCLES',
        craft: {
          contact: 0,
          held: null,
          panelSpeed: 0,
          slot: ARRIVAL_CRAFT_SLOT,
          space: {
            altitude: UNMEASURED_ALTITUDE,
            dilation: 32,
            nearest: 'body-29',
            position: { x: -2_287_201, y: 20_985, z: 2_104_755 },
            range: 0
          },
          speed: 0,
          swing: false,
          throttle: 0x00_10
        },
        daylight: false,
        impact,
        island: null,
        islandCell: UNMEASURED_CELL,
        locationName: 'DAMOCLES',
        occupancy: { instance: ARRIVAL_CRAFT_INSTANCE, kind: 'aboard' },
        pose: {
          body: base.pose.body,
          heading: bearingFromYaw(0, orientation),
          pitch: pitchFromWord(587, orientation),
          position: base.pose.position
        }
      };
    }

    if (seconds < this.flight.bodyLanding) {
      const [a, b, t] = sampleWaypoints(SPACE_WAYPOINTS, seconds);
      const position: Vector3 = {
        x: coordinate(lerp(a.x, b.x, t)),
        y: coordinate(lerp(a.y, b.y, t)),
        z: coordinate(lerp(a.z, b.z, t))
      };
      const yaw = coordinate(lerpAngle(a.yaw, b.yaw, t));
      const pitch = coordinate(lerp(a.pitch, b.pitch, t));
      const clockFloat = lerp(a.clock, b.clock, t);
      const whole = Math.floor(clockFloat + 1e-9);
      const impact: ImpactTime = {
        fraction: Math.max(
          0,
          Math.min(31, Math.floor((clockFloat - whole) * 32))
        ),
        seconds: whole
      };
      const nearest =
        seconds < ARRIVAL_SWEEP_START_VBL / ARRIVAL_VBL_HERTZ
          ? { id: 'body-18', name: 'SAPPHIRE', range: 2_073_288 }
          : nearestSystemBody(this.system, position);
      const rangeAltitude =
        seconds < ARRIVAL_SWEEP_START_VBL / ARRIVAL_VBL_HERTZ
          ? UNMEASURED_ALTITUDE
          : Math.round((nearest.range / 16_384) * 0x1_00_00);
      return {
        ...base,
        ...common,
        bodyName: nearest.name,
        craft: {
          contact: 0,
          held: null,
          panelSpeed: Math.round(lerp(a.panelSpeed, b.panelSpeed, t)),
          slot: ARRIVAL_CRAFT_SLOT,
          space: {
            altitude: rangeAltitude,
            dilation: Math.round(lerp(a.dilation, b.dilation, t)),
            nearest: nearest.id,
            position,
            range: nearest.range
          },
          speed: 0,
          swing: false,
          throttle: 0x00_0e
        },
        daylight: false,
        impact,
        island: null,
        islandCell: UNMEASURED_CELL,
        locationName: nearest.name,
        occupancy: { instance: ARRIVAL_CRAFT_INSTANCE, kind: 'aboard' },
        pose: {
          body: base.pose.body,
          heading: bearingFromYaw(yaw, orientation),
          pitch: pitchFromWord(pitch, orientation),
          position: base.pose.position
        }
      };
    }

    // Hold the last waypoint while the player reads the final line.
    const [a, b, t] = sampleWaypoints(this.waypoints, seconds);
    const rawPosition: Vector3 = {
      x: coordinate(lerpTorus(a.x, b.x, t)),
      y: coordinate(lerp(a.y, b.y, t)),
      z: coordinate(lerpTorus(a.z, b.z, t))
    };
    const position = inIslandFrame(rawPosition, base.surface);
    const yaw = coordinate(lerpAngle(a.yaw, b.yaw, t));
    const pitch = coordinate(lerp(a.pitch, b.pitch, t));
    const roll = coordinate(lerp(a.roll, b.roll, t));
    // Keep the last moving word until rest. One displayed unit in the 4.28
    // speed field needs three raw counts (2^28 / 10^8, rounded up).
    const stopped = seconds >= this.flight.rest;
    const speedWord = stopped
      ? 0
      : t < 0.5 || b.speed === 0
        ? a.speed
        : b.speed;
    const panelSpeed = stopped
      ? 0
      : Math.max(
          3,
          Math.round(
            lerp(
              craftPanelSpeed(a.speed),
              b.speed === 0 ? 0 : craftPanelSpeed(b.speed),
              t
            )
          )
        );
    // Impact Clock ticks at its ordinary 50 VBLs/second rate from Body Landing (-10165, 30 VBLs
    // into that second after the relativistic sweep) to handover (-10048 at VBL 7332).
    const erisSeconds =
      seconds - this.flight.bodyLanding + 30 / ARRIVAL_VBL_HERTZ;
    const whole = Math.floor(erisSeconds + 1e-9);
    const clockSeconds = Math.min(
      ARRIVAL_HANDOVER_CLOCK_SECONDS,
      -10_165 + whole
    );
    const impact: ImpactTime = {
      fraction:
        clockSeconds === ARRIVAL_HANDOVER_CLOCK_SECONDS
          ? 0
          : Math.floor((erisSeconds - whole) * 32 + 1e-9),
      seconds: clockSeconds
    };
    const onFoot = seconds >= this.flight.stepOut;
    const classification = classifyPosition(base.surface, position);
    const island = classification.island ?? null;
    const cell = bodyCellOf(position, base.surface.grid);
    const islandCell =
      island === null
        ? cell
        : islandLocalCell(position, base.surface.grid, island);
    return {
      ...base,
      ...common,
      // From the leave VBL the player is on foot, and the craft they stepped out of is drawn.
      ...(onFoot ? { surface: base.surface } : {}),
      bodyName: base.bodyName,
      cell,
      craft: onFoot
        ? null
        : {
            contact: seconds >= this.flight.touchdown ? 0x3f : 0,
            held: null,
            panelSpeed,
            slot: ARRIVAL_CRAFT_SLOT,
            space: null,
            speed: speedWord,
            swing: false,
            throttle: 0
          },
      daylight: true,
      impact,
      island,
      islandCell,
      landSea: classification.kind,
      locationName: base.bodyName,
      occupancy: onFoot
        ? { kind: 'onFoot' }
        : { instance: ARRIVAL_CRAFT_INSTANCE, kind: 'aboard' },
      pose: {
        body: base.pose.body,
        heading: bearingFromYaw(yaw, orientation),
        pitch: pitchFromWord(pitch, orientation),
        position,
        ...(roll === 0 || onFoot
          ? {}
          : { roll: (roll / orientation.yawUnitsPerTurn) * 2 * Math.PI })
      }
    };
  }

  private beginDescentField(): void {
    this.effects.push({
      at: this.seconds,
      cue: 'descent-step',
      type: 'sound-request'
    });
  }

  private stepOneVbl(): void {
    if (this.currentVbl < ARRIVAL_DESCENT_END_VBL) {
      this.stepStreaks();
    }
    this.currentVbl += 1;
    const seconds = this.seconds;
    if (this.currentVbl === ARRIVAL_DESCENT_END_VBL) {
      this.effects.push({
        at: seconds,
        cue: 'descent-end',
        type: 'sound-request'
      });
    }

    // Advance the Damocles Display's 8-pixel-per-VBL scroll.
    if (this.display.kind === 'scrolling') {
      const text = presentedText(this.strings, this.display.id) ?? '';
      this.display = advanceDisplay(this.display, text);
    }

    this.cues.through(seconds, ({ at, value: id }) => {
      if (id === null) {
        this.finished = true;
        this.display = BLANK_DAMOCLES_DISPLAY;
        return;
      }
      const text = presentedText(this.strings, id) ?? '';
      this.display = startDisplay(id, beneathOf(this.display));
      this.effects.push({ at, text, type: 'message' });
    });
    // Deliver the pitch change with this field's scroll, never one field later.
    if (this.currentVbl < ARRIVAL_DESCENT_END_VBL) {
      this.beginDescentField();
    }
  }

  private nextNoise(): number {
    if (this.noiseWords.length > 0) {
      const word = this.noiseWords[this.noiseCursor % this.noiseWords.length]!;
      this.noiseCursor += 1;
      return word;
    }
    // Deterministic LCG fallback when no noise table is present.
    this.noiseCursor =
      (Math.imul(this.noiseCursor + 1, 1_103_515_245) + 12_345) >>> 0;
    return (this.noiseCursor >>> 16) & 0xff_ff;
  }

  private spawnStreak(initial: boolean): Streak {
    const colourWord = this.nextNoise();
    const xWord = this.nextNoise();
    const yWord = this.nextNoise();
    const zWord = this.nextNoise();
    const x = ((xWord & 0x3_ff) - 512) * 0.6;
    const y = ((yWord & 0x1_ff) - 256) * 0.6;
    const z = initial ? 20 + (zWord % 240) : 180 + (zWord % 100);
    return {
      colour: STREAK_COLOURS[(colourWord >> 2) & 3]!,
      x: Math.abs(x) < 6 && Math.abs(y) < 6 ? 18 : x,
      y,
      z
    };
  }

  private stepStreaks(): void {
    for (let index = 0; index < this.streaks.length; index += 1) {
      const streak = this.streaks[index]!;
      streak.z -= 4.5;
      const screenX = CENTRE_COLUMN + (streak.x * 120) / Math.max(1, streak.z);
      const screenY = CENTRE_ROW + (streak.y * 120) / Math.max(1, streak.z);
      if (
        streak.z <= 2 ||
        screenX < 0 ||
        screenX >= VIEW_COLUMNS - 1 ||
        screenY < 0 ||
        screenY >= VIEW_ROWS - 1
      ) {
        this.streaks[index] = this.spawnStreak(false);
      }
    }
  }
}

export interface DamoclesArrivalFrameHost {
  readonly arrival: DamoclesArrivalDirector;
  readonly canAdvance: () => boolean;
  readonly clock: FixedStepClock;
  readonly onArrivalEffects: (
    effects: readonly ArrivalEffect[],
    descent: DronePosition | null
  ) => void;
  readonly onHandover: () => void;
  readonly onSessionStep: (seconds: number) => void;
}

/// Run one animation frame through the pre-handover Arrival / active-play gate (ADR 0099).
///
/// The returned `steps` counts 50 Hz fields during Arrival and 60 Hz gameplay steps afterwards.
/// Reset the clock at handover so no part of that frame reaches the session.
export const stepDamoclesFrame = (
  host: DamoclesArrivalFrameHost,
  timestamp: number
): { readonly handedOver: boolean; readonly steps: number } => {
  if (host.arrival.isActive()) {
    if (!host.canAdvance()) {
      host.clock.reset();
      return { handedOver: false, steps: 0 };
    }
    const before = host.arrival.vbl;
    const handedOver = host.arrival.step(
      host.clock.consumeFrameSeconds(timestamp)
    );
    const effects = host.arrival.drainEffects();
    if (handedOver) {
      host.clock.reset();
      host.onHandover();
    } else {
      host.onArrivalEffects(effects, host.arrival.descent);
    }
    return { handedOver, steps: host.arrival.vbl - before };
  }
  const steps = host.clock.frame(timestamp, seconds => {
    if (host.canAdvance()) {
      host.onSessionStep(seconds);
    }
  });
  return { handedOver: false, steps };
};

/// Skip an active Arrival immediately through the same handover boundary (`clock.reset()` +
/// `onHandover()`) that watching to completion takes. Returns true when a skip occurred.
export const skipDamoclesArrival = (
  host: Pick<
    DamoclesArrivalFrameHost,
    'arrival' | 'canAdvance' | 'clock' | 'onHandover'
  >
): boolean => {
  if (!host.arrival.isActive() || !host.canAdvance()) {
    return false;
  }
  host.arrival.skip();
  host.clock.reset();
  host.onHandover();
  return true;
};
