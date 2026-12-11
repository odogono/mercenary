import { craftPanelSpeed } from '../craft/pass.ts';
import type { SkyPass, StarPixel } from '../enhanced/sky.ts';
import type { GammaSystemDocument } from '../flyover/documents.ts';
import type { Vector3 } from '../orientation/index.ts';
import type { FixedStepClock } from '../shell/clock.ts';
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
import type { DamoclesSnapshot } from './session.ts';
import type { DamoclesSoundEffect } from './sound.ts';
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
/// and Eris flight waypoints and clock sweep follow the recovered ST run, except that the last
/// two messages wait for touchdown and rest (see `SCRIPT_SCHEDULE`); the 80 Novadrive
/// descent streaks are a presentation-only authored radial approximation of `$051476`–`$0516CA`
/// (matching the 607-VBL duration, 80-streak count and 320×136 ST view bounds rather than the
/// 5-word noise-table draws).

export type DamoclesArrivalPhase =
  'approach' | 'descent' | 'done' | 'landing' | 'space';

export type DamoclesArrivalEntry = 'done' | 'fresh';

/// The Working Authority's PAL field rate (`eris.json` `time.vblHertz`), which paces the Arrival.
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
/// The craft comes to rest on the runway (`ERIS_WAYPOINTS` speed 0 from here).
export const ARRIVAL_REST_VBL = 7233;
export const ARRIVAL_LEAVE_VBL = 7332;
export const ARRIVAL_TOTAL_VBLS = 7355;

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

interface ScriptCue {
  readonly id: DamoclesMessageId;
  /// VBLs since New Game (`$051052`), matching `docs/research/damocles-opening-arrival.md`
  /// (`From VBL + 4` because New Game installs `$070110` 5 VBLs after `$051052`).
  readonly vbl: number;
}

/// The measured `script070110` message and blank-line schedule: 15 inline messages and 8 indexed
/// clearing lines (`system-string-50`), parking idle at `$0703FC` 17 seconds before handover.
const SCRIPT_SCHEDULE: readonly ScriptCue[] = [
  { id: 'script070110-inline-1', vbl: 10 },
  { id: 'script070110-inline-2', vbl: 161 },
  { id: 'script070110-inline-3', vbl: 366 },
  { id: 'script070110-inline-4', vbl: 625 },
  { id: 'script070110-inline-5', vbl: 777 },
  { id: 'system-string-50', vbl: 933 },
  { id: 'script070110-inline-6', vbl: 989 },
  { id: 'system-string-50', vbl: 1142 },
  { id: 'script070110-inline-7', vbl: 1293 },
  { id: 'system-string-50', vbl: 1444 },
  { id: 'script070110-inline-8', vbl: 1596 },
  { id: 'script070110-inline-9', vbl: 1966 },
  { id: 'system-string-50', vbl: 2281 },
  { id: 'script070110-inline-10', vbl: 2951 },
  { id: 'system-string-50', vbl: 3105 },
  { id: 'script070110-inline-11', vbl: 3258 },
  { id: 'script070110-inline-12', vbl: 3412 },
  { id: 'system-string-50', vbl: 3686 },
  { id: 'script070110-inline-13', vbl: 4602 },
  { id: 'system-string-50', vbl: 5137 },
  // Retimed from the recovered 5820, 6160 and a blank at 6320. The script waits count VBLs, but
  // the replayed flight is keyed to frames, which run slower over Eris, so on the ST `LANDING
  // COMPLETED` shows 24 seconds before touchdown. Here it shows at touchdown, `YOU ARE
  // DISEMBARKED` once the craft is at rest, and handover clears the row.
  { id: 'script070110-inline-14', vbl: ARRIVAL_TOUCHDOWN_VBL },
  { id: 'script070110-inline-15', vbl: ARRIVAL_REST_VBL }
];

interface SpaceWaypoint {
  readonly clock: number;
  readonly dilation: number;
  readonly panelSpeed: number;
  readonly pitch: number;
  readonly vbl: number;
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
    clock: -15_548,
    dilation: 32,
    panelSpeed: 0,
    pitch: 587,
    vbl: 607,
    x: -2_287_201,
    y: 20_985,
    yaw: 1024,
    z: 2_104_755
  },
  {
    clock: -15_546,
    dilation: 32,
    panelSpeed: 0,
    pitch: 587,
    vbl: 700,
    x: -2_287_201,
    y: 20_985,
    yaw: 998,
    z: 2_104_755
  },
  {
    clock: -15_544,
    dilation: 32,
    panelSpeed: 0,
    pitch: 584,
    vbl: 800,
    x: -2_287_201,
    y: 20_985,
    yaw: 971,
    z: 2_104_755
  },
  {
    clock: -15_542,
    dilation: 32,
    panelSpeed: 0,
    pitch: 573,
    vbl: 900,
    x: -2_287_201,
    y: 20_985,
    yaw: 946,
    z: 2_104_755
  },
  {
    clock: -15_540,
    dilation: 0x7f_ff,
    panelSpeed: 0x2f_f7_7c_76,
    pitch: 513,
    vbl: 1003,
    x: -2_287_201,
    y: 20_985,
    yaw: 920,
    z: 2_104_755
  },
  {
    clock: -14_516,
    dilation: 0x7f_ff,
    panelSpeed: 0x2f_f7_7c_76,
    pitch: 513,
    vbl: 1053,
    x: -1_893_997,
    y: 10_840,
    yaw: 908,
    z: 1_711_539
  },
  {
    clock: -13_494,
    dilation: 30_040,
    panelSpeed: 0x2f_f7_7a_00,
    pitch: 513,
    vbl: 1103,
    x: -1_519_103,
    y: 1962,
    yaw: 899,
    z: 1_334_531
  },
  {
    clock: -12_759,
    dilation: 21_976,
    panelSpeed: 0x2f_f7_76_00,
    pitch: 512,
    vbl: 1153,
    x: -1_330_143,
    y: 113,
    yaw: 901,
    z: 1_135_239
  },
  {
    clock: -12_089,
    dilation: 20_784,
    panelSpeed: 0x2f_f7_72_00,
    pitch: 512,
    vbl: 1203,
    x: -1_140_463,
    y: -739,
    yaw: 901,
    z: 932_351
  },
  {
    clock: -11_460,
    dilation: 19_456,
    panelSpeed: 0x2f_f7_6c_00,
    pitch: 511,
    vbl: 1253,
    x: -976_167,
    y: -1477,
    yaw: 901,
    z: 756_611
  },
  {
    clock: -10_871,
    dilation: 17_504,
    panelSpeed: 0x2f_f7_60_00,
    pitch: 511,
    vbl: 1303,
    x: -809_699,
    y: -730,
    yaw: 900,
    z: 579_023
  },
  {
    clock: -10_409,
    dilation: 11_000,
    panelSpeed: 0x2f_f7_00_00,
    pitch: 511,
    vbl: 1353,
    x: -690_707,
    y: -200,
    yaw: 899,
    z: 453_799
  },
  {
    clock: -10_214,
    dilation: 2150,
    panelSpeed: 0x2f_e0_00_00,
    pitch: 511,
    vbl: 1403,
    x: -639_029,
    y: 30,
    yaw: 899,
    z: 399_815
  },
  {
    clock: -10_177,
    dilation: 504,
    panelSpeed: 0x2d_00_00_00,
    pitch: 509,
    vbl: 1453,
    x: -632_149,
    y: 140,
    yaw: 896,
    z: 392_806
  },
  {
    clock: -10_165,
    dilation: 251,
    panelSpeed: 0x18_00_00_00,
    pitch: 506,
    vbl: 1511,
    x: -630_485,
    y: 199,
    yaw: 896,
    z: 391_132
  }
];

interface SurfaceWaypoint {
  readonly pitch: number;
  readonly roll: number;
  readonly speed: number;
  readonly vbl: number;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly z: number;
}

/// Eris atmospheric flight and landing waypoints from Body Landing (`vbl 1512`, `02-49-25`) to
/// Capital Spaceport runway handover (`vbl 7355`, `02-47-28`). X and Z wrap across Eris's 4,096-
/// cell torus (`0x10000000` raw units) and are unwrapped smoothly during interpolation.
const ERIS_WAYPOINTS: readonly SurfaceWaypoint[] = [
  {
    pitch: 506,
    roll: 0,
    speed: 0x00_07_1f_28,
    vbl: 1512,
    x: 116_916_224,
    y: 25_165_824,
    yaw: 896,
    z: 254_279_680
  },
  {
    pitch: 522,
    roll: 45,
    speed: 0x00_13_18_fc,
    vbl: 1600,
    x: 125_231_528,
    y: 24_582_122,
    yaw: 7,
    z: 239_844_224
  },
  {
    pitch: 532,
    roll: -3,
    speed: 0x00_13_18_fc,
    vbl: 1750,
    x: 101_515_800,
    y: 22_478_650,
    yaw: 299,
    z: 229_576_853
  },
  {
    pitch: 544,
    roll: 5,
    speed: 0x00_13_18_fc,
    vbl: 1950,
    x: 65_322_520,
    y: 15_061_562,
    yaw: 332,
    z: 240_057_237
  },
  {
    pitch: 544,
    roll: 0,
    speed: 0x00_13_18_fc,
    vbl: 2150,
    x: 33_828_376,
    y: 7_923_002,
    yaw: 332,
    z: 256_029_589
  },
  {
    pitch: 546,
    roll: 3,
    speed: 0x00_11_19_aa,
    vbl: 2323,
    x: 7_936_664,
    y: 974_426,
    yaw: 367,
    z: 2_787_317
  },
  {
    pitch: 528,
    roll: -3,
    speed: 0x00_10_15_00,
    vbl: 2500,
    x: 5_483_656,
    y: 423_166,
    yaw: 423,
    z: 6_216_501
  },
  {
    pitch: 542,
    roll: 0,
    speed: 0x00_0f_12_6a,
    vbl: 2700,
    x: 4_467_552,
    y: 178_628,
    yaw: 418,
    z: 7_802_781
  },
  {
    pitch: 540,
    roll: 12,
    speed: 0x00_0c_1f_38,
    vbl: 2900,
    x: 4_214_028,
    y: 19_921,
    yaw: 534,
    z: 8_468_359
  },
  {
    pitch: 526,
    roll: 21,
    speed: 0x00_0b_18_fc,
    vbl: 3100,
    x: 4_257_998,
    y: 6693,
    yaw: 611,
    z: 8_591_842
  },
  {
    pitch: 510,
    roll: 23,
    speed: 0x00_0a_18_fc,
    vbl: 3323,
    x: 4_300_332,
    y: 2507,
    yaw: 762,
    z: 8_619_833
  },
  {
    pitch: 508,
    roll: 7,
    speed: 0x00_0a_18_fc,
    vbl: 3600,
    x: 4_391_296,
    y: 3477,
    yaw: 778,
    z: 8_623_112
  },
  {
    pitch: 508,
    roll: -2,
    speed: 0x00_0a_18_fc,
    vbl: 3900,
    x: 4_458_216,
    y: 4905,
    yaw: 760,
    z: 8_619_249
  },
  {
    pitch: 518,
    roll: -12,
    speed: 0x00_0a_18_fc,
    vbl: 4200,
    x: 4_542_564,
    y: 4357,
    yaw: 739,
    z: 8_618_340
  },
  {
    pitch: 508,
    roll: 0,
    speed: 0x00_0a_18_fc,
    vbl: 4500,
    x: 4_620_460,
    y: 8168,
    yaw: 610,
    z: 8_692_971
  },
  {
    pitch: 516,
    roll: 5,
    speed: 0x00_0a_18_fc,
    vbl: 4823,
    x: 4_669_304,
    y: 7193,
    yaw: 511,
    z: 8_803_270
  },
  {
    pitch: 520,
    roll: 0,
    speed: 0x00_08_19_46,
    vbl: 5100,
    x: 4_674_715,
    y: 4296,
    yaw: 525,
    z: 8_880_923
  },
  {
    pitch: 520,
    roll: 7,
    speed: 0x00_08_18_fc,
    vbl: 5400,
    x: 4_677_241,
    y: 3036,
    yaw: 534,
    z: 8_904_668
  },
  {
    pitch: 524,
    roll: 1,
    speed: 0x00_08_18_fc,
    vbl: 5700,
    x: 4_679_941,
    y: 2191,
    yaw: 534,
    z: 8_920_393
  },
  {
    pitch: 534,
    roll: 0,
    speed: 0x00_07_18_fc,
    vbl: 6000,
    x: 4_681_145,
    y: 1316,
    yaw: 534,
    z: 8_929_058
  },
  {
    pitch: 528,
    roll: -1,
    speed: 0x00_06_18_fc,
    vbl: 6300,
    x: 4_681_525,
    y: 771,
    yaw: 523,
    z: 8_933_000
  },
  {
    pitch: 534,
    roll: 0,
    speed: 0x00_06_18_fc,
    vbl: 6600,
    x: 4_681_735,
    y: 444,
    yaw: 523,
    z: 8_935_970
  },
  {
    pitch: 526,
    roll: -3,
    speed: 0x00_06_18_fc,
    vbl: 6850,
    x: 4_681_897,
    y: 147,
    yaw: 516,
    z: 8_938_441
  },
  {
    pitch: 512,
    roll: 0,
    speed: 0x00_06_18_fc,
    vbl: 6991,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_939_941
  },
  {
    pitch: 512,
    roll: 0,
    speed: 0x00_04_18_fc,
    vbl: 7120,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_365
  },
  {
    pitch: 512,
    roll: 0,
    speed: 0x00_00_18_fc,
    vbl: 7233,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_588
  },
  {
    pitch: 512,
    roll: 0,
    speed: 0,
    vbl: 7332,
    x: 4_681_905,
    y: 63,
    yaw: 512,
    z: 8_940_589
  },
  {
    pitch: 512,
    roll: 0,
    speed: 0,
    vbl: 7355,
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
/// the ground below rather than a wall of sky colour (Enhanced presentation only).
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
  return Math.round((((a + delta * t) % TORUS_SPAN) + TORUS_SPAN) % TORUS_SPAN);
};

const bracket = <T extends { readonly vbl: number }>(
  table: readonly T[],
  vbl: number
): readonly [T, T, number] => {
  if (vbl <= table[0]!.vbl) {
    return [table[0]!, table[0]!, 0];
  }
  const last = table.at(-1)!;
  if (vbl >= last.vbl) {
    return [last, last, 0];
  }
  for (let index = 0; index + 1 < table.length; index += 1) {
    const a = table[index]!;
    const b = table[index + 1]!;
    if (vbl <= b.vbl) {
      return [a, b, (vbl - a.vbl) / Math.max(1, b.vbl - a.vbl)];
    }
  }
  return [last, last, 0];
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
  readonly noiseWords?: Uint16Array;
  readonly strings: DamoclesStrings;
  readonly system: GammaSystemDocument;
}

/// Pre-handover director for Damocles's recovered Arrival sequence (ADR 0099).
///
/// Advances strictly on the recovered 50 Hz VBL clock (`ARRIVAL_VBL_HERTZ`) and holds no
/// reference to `DamoclesSession`. The Browser Shell renders `arrival.present(session.snapshot)`
/// while `arrival.isActive()` and hands over directly to the untouched `DamoclesSession` once
/// `phase === 'done'`.
export class DamoclesArrivalDirector {
  private readonly doc: ErisPresentationDocument;
  private readonly noiseWords: Uint16Array;
  private readonly strings: DamoclesStrings;
  private readonly system: GammaSystemDocument;

  private accumulator = 0;
  private currentVbl = 0;
  private display: DamoclesDisplay = BLANK_DAMOCLES_DISPLAY;
  private effects: DamoclesSoundEffect[] = [];
  private noiseCursor = 0;
  private nextCueIndex = 0;
  private started = false;
  private readonly streaks: Streak[] = [];
  private finished: boolean;

  constructor(options: DamoclesArrivalOptions) {
    this.doc = options.doc;
    this.noiseWords = options.noiseWords ?? new Uint16Array();
    this.strings = options.strings;
    this.system = options.system;
    this.finished = options.entry === 'done';
    if (!this.finished) {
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
    if (this.currentVbl < ARRIVAL_ERIS_LANDING_VBL) {
      return 'space';
    }
    if (this.currentVbl < ARRIVAL_TOUCHDOWN_VBL) {
      return 'approach';
    }
    return 'landing';
  }

  get vbl(): number {
    return this.currentVbl;
  }

  isActive(): boolean {
    return !this.finished;
  }

  /// The factor to scale the Body's Haze half distance by for this VBL: 1 outside the Eris
  /// approach and landing, and thinning with altitude during them (`arrivalHazeScale`).
  hazeScale(): number {
    if (this.finished || this.currentVbl < ARRIVAL_ERIS_LANDING_VBL) {
      return 1;
    }
    const [a, b, t] = bracket(ERIS_WAYPOINTS, this.currentVbl);
    return arrivalHazeScale(lerp(a.y, b.y, t));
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
    this.currentVbl = ARRIVAL_TOTAL_VBLS;
    this.display = BLANK_DAMOCLES_DISPLAY;
    this.effects = [];
  }

  /// Drain audio and console effects emitted since the last drain.
  drainEffects(): readonly DamoclesSoundEffect[] {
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
  present(base: DamoclesSnapshot): DamoclesSnapshot {
    if (this.finished) {
      return base;
    }
    const vbl = this.currentVbl;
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

    if (vbl < ARRIVAL_DESCENT_END_VBL) {
      const elapsedSeconds = vbl / ARRIVAL_VBL_HERTZ;
      const whole = Math.floor(elapsedSeconds + 1e-9);
      const impact: ImpactTime = {
        fraction: Math.floor((elapsedSeconds - whole) * 32),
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

    if (vbl < ARRIVAL_ERIS_LANDING_VBL) {
      const [a, b, t] = bracket(SPACE_WAYPOINTS, vbl);
      const position: Vector3 = {
        x: Math.round(lerp(a.x, b.x, t)),
        y: Math.round(lerp(a.y, b.y, t)),
        z: Math.round(lerp(a.z, b.z, t))
      };
      const yaw = Math.round(lerpAngle(a.yaw, b.yaw, t)) & 0x3_ff;
      const pitch = Math.round(lerp(a.pitch, b.pitch, t)) & 0x3_ff;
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
        vbl < ARRIVAL_SWEEP_START_VBL
          ? { id: 'body-18', name: 'SAPPHIRE', range: 2_073_288 }
          : nearestSystemBody(this.system, position);
      const rangeAltitude =
        vbl < ARRIVAL_SWEEP_START_VBL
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

    // Eris atmospheric approach and runway landing (`vbl 1512..7355`).
    const [a, b, t] = bracket(ERIS_WAYPOINTS, vbl);
    const rawPosition: Vector3 = {
      x: lerpTorus(a.x, b.x, t),
      y: Math.round(lerp(a.y, b.y, t)),
      z: lerpTorus(a.z, b.z, t)
    };
    const position = inIslandFrame(rawPosition, base.surface);
    const yaw = Math.round(lerpAngle(a.yaw, b.yaw, t)) & 0x3_ff;
    const pitch = Math.round(lerp(a.pitch, b.pitch, t)) & 0x3_ff;
    const roll = Math.round(lerp(a.roll, b.roll, t));
    const speedWord = t < 0.5 ? a.speed : b.speed;
    const panelSpeed =
      speedWord === 0
        ? 0
        : Math.round(
            lerp(
              a.speed === 0 ? 0 : craftPanelSpeed(a.speed),
              b.speed === 0 ? 0 : craftPanelSpeed(b.speed),
              t
            )
          );
    // Impact Clock ticks at its ordinary 50 VBLs/second rate from Body Landing (-10165, 30 VBLs
    // into that second after the relativistic sweep) to handover (-10048 at VBL 7332).
    const vblsOnEris = vbl - ARRIVAL_ERIS_LANDING_VBL + 30;
    const erisSeconds = vblsOnEris / ARRIVAL_VBL_HERTZ;
    const whole = Math.floor(erisSeconds + 1e-9);
    const clockSeconds = Math.min(
      ARRIVAL_HANDOVER_CLOCK_SECONDS,
      -10_165 + whole
    );
    const impact: ImpactTime = {
      fraction:
        clockSeconds === ARRIVAL_HANDOVER_CLOCK_SECONDS
          ? 0
          : Math.floor((erisSeconds - whole) * 32),
      seconds: clockSeconds
    };
    const onFoot = vbl >= ARRIVAL_LEAVE_VBL;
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
            contact: vbl >= ARRIVAL_TOUCHDOWN_VBL ? 0x3f : 0,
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

  private stepOneVbl(): void {
    if (!this.started) {
      this.started = true;
      this.effects.push({ cue: 'descent-start', type: 'sound-request' });
    }
    if (this.currentVbl < ARRIVAL_DESCENT_END_VBL) {
      this.stepStreaks();
      this.effects.push({ cue: 'descent-step', type: 'sound-request' });
    } else if (this.currentVbl === ARRIVAL_DESCENT_END_VBL) {
      this.effects.push({ cue: 'descent-end', type: 'sound-request' });
    }

    // Advance the Damocles Display's 8-pixel-per-VBL scroll.
    if (this.display.kind === 'scrolling') {
      const text = presentedText(this.strings, this.display.id) ?? '';
      this.display = advanceDisplay(this.display, text);
    }

    // Fire any `script070110` message or clearing blank line scheduled for this VBL.
    while (this.nextCueIndex < SCRIPT_SCHEDULE.length) {
      const cue = SCRIPT_SCHEDULE[this.nextCueIndex]!;
      if (cue.vbl > this.currentVbl) {
        break;
      }
      this.nextCueIndex += 1;
      const text = presentedText(this.strings, cue.id) ?? '';
      this.display = startDisplay(cue.id, beneathOf(this.display));
      this.effects.push({ text, type: 'message' });
    }

    this.currentVbl += 1;
    if (this.currentVbl >= ARRIVAL_TOTAL_VBLS) {
      this.finished = true;
      this.display = BLANK_DAMOCLES_DISPLAY;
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
    effects: readonly DamoclesSoundEffect[],
    at: number
  ) => void;
  readonly onHandover: () => void;
  readonly onSessionStep: (seconds: number) => void;
}

/// Run one animation frame through the pre-handover Arrival / active-play gate (ADR 0099).
///
/// While the Arrival is active, fixed steps advance only the director and never `DamoclesSession`.
/// On the step that reaches handover (`phase === 'done'`), any remaining substeps in the same
/// frame are skipped, the fixed-step clock is reset, and `onHandover` runs once so the first
/// active frame begins from the untouched `02-47-28` handover state.
export const stepDamoclesFrame = (
  host: DamoclesArrivalFrameHost,
  timestamp: number
): { readonly handedOver: boolean; readonly steps: number } => {
  let handedOver = false;
  const steps = host.clock.frame(timestamp, seconds => {
    if (!host.canAdvance() || handedOver) {
      return;
    }
    if (host.arrival.isActive()) {
      if (host.arrival.step(seconds)) {
        handedOver = true;
        host.arrival.drainEffects();
      } else {
        host.onArrivalEffects(
          host.arrival.drainEffects(),
          host.arrival.vbl / ARRIVAL_VBL_HERTZ
        );
      }
      return;
    }
    host.onSessionStep(seconds);
  });
  if (handedOver) {
    host.clock.reset();
    host.onHandover();
  }
  return { handedOver, steps };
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
