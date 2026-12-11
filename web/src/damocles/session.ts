import {
  instanceById,
  modelSummaryById,
  type Catalogue,
  type EntranceAttachment
} from '../catalogue/data.ts';
import type { ModelStore } from '../catalogue/modelStore.ts';
import {
  NO_BOXES,
  STICK_DOWN,
  STICK_LEFT,
  STICK_RIGHT,
  STICK_UP,
  bindBoxes,
  craftFrame,
  launch,
  throttleDown,
  throttleForEntry,
  throttleNotchKey,
  throttleUp,
  type BoundBoxes,
  type CraftProgram,
  type CraftState
} from '../craft/pass.ts';
import {
  enterSpace,
  land,
  landingPoint,
  spaceAltitude,
  spaceFrame,
  subStellarLongitude,
  type SpaceFrame,
  type SpaceMemory,
  type SpaceState
} from '../craft/space.ts';
import type { FormClock } from '../enhanced/forms.ts';
import type { PassPhase } from '../enhanced/interpolation.ts';
import {
  IDLE,
  MAXIMUM_STEP,
  freeLook,
  type Intent
} from '../gameCore/index.ts';
import {
  briefcaseDrop,
  rotateBackward,
  rotateForward,
  takeRefusal
} from '../interaction/carriedStack.ts';
import { switchValue } from '../interaction/headCommands.ts';
import type { HeadCommand } from '../interaction/index.ts';
import { walk, type WalkRules } from '../onFoot/index.ts';
import type { Vector3 } from '../orientation/index.ts';
import type { TitleSession } from '../shell/title.ts';
import {
  bodyDays,
  bodyTime,
  longitudeAtBodyTime,
  wrapBodyLongitude
} from '../sky/bodyTime.ts';
import {
  ARRIVAL_PITCH_WORD,
  LIFT_REGION,
  requestLift,
  stepLift,
  type LiftRide
} from '../structure/lift.ts';
import {
  attachmentOpenLimit,
  clampStructureStep,
  insideLocalBox,
  regionIsEnclosed,
  stepAttachment,
  structureLocalPosition,
  structureRegionAt,
  type AttachmentLatch,
  type AttachmentState
} from '../structure/selection.ts';
import {
  ARRIVAL_EYE_OFFSET,
  FIRST_TRANSPORTER,
  LAST_TRANSPORTER,
  VOID_BODY,
  digitHop,
  insideTransporterCube,
  parkedPosition,
  reachesVoid,
  ringHop,
  ringStepsUp,
  transporterInstance,
  type CubeBounds,
  type SlotResidence
} from '../structure/transporter.ts';
import { aToZRows, type AToZRows, type AToZTable } from './aToZ.ts';
import {
  DESTROY_OPTION,
  initialAuthorsComputer,
  optionEffect,
  optionValue,
  selectOption,
  stepOption,
  type AuthorsComputer
} from './authorsComputer.ts';
import {
  MORE_TIME_CLOCK_LEVEL,
  NEW_GAME_CLOCK_LEVEL,
  clockLevelAtRate,
  handoverElapsed,
  impactTime,
  type ClockAnchor,
  type ImpactTime
} from './comet.ts';
import { craftProgram } from './craftProgram.ts';
import {
  displayCells,
  documentMessageId,
  isDocumentMessage,
  type DamoclesDisplay,
  type DamoclesMessageId,
  type DisplayCells
} from './display.ts';
import {
  documentBody,
  documentFor,
  type DamoclesDocuments
} from './documentBank.ts';
import type { ErisPresentationDocument } from './documents.ts';
import {
  encounterPass,
  encounterProgram,
  poolObjectShown,
  type EncounterProgram,
  type Pool,
  type PoolObject
} from './encounter.ts';
import {
  CLEAR,
  countdown,
  readingAt,
  stepGauge,
  warningFor,
  type HazardEnvironment,
  type HazardState,
  type Reading,
  type Warning
} from './hazards.ts';
import {
  AUTHORS_COMPUTER_SLOT,
  A_TO_Z_ROW,
  A_TO_Z_SLOT,
  COMPUTER_ROW,
  DETONATOR_BITS,
  GEIGER_COUNTER_BIT,
  GEIGER_COUNTER_SLOT,
  GHETTOBLASTER_BIT,
  GHETTOBLASTER_SLOT,
  NOVAGEN_SAFE_SLOT,
  SIGHTS_SLOT,
  TIMED_DETONATOR_SLOT,
  closeDocument,
  headCommand,
  initialHeadCommands,
  opensHead,
  switchBit,
  switchFor,
  tickCentreBox,
  type CentreBoxSnapshot,
  type DocumentPanel,
  type HeadCommandState
} from './headCommands.ts';
import { classifyPosition, type LandSea } from './islands.ts';
import { locationTrigger } from './locationTriggers.ts';
import { continuousBodySteps } from './panel.ts';
import {
  poseOfArrival,
  resolvePose,
  type ArrivalPoses,
  type PoseResolution
} from './poses.ts';
import {
  admissiblePlacementClass,
  admitsInsertionGroup,
  catalogueResidence,
  extentGap,
  insertionsInRegion,
  placementZone,
  structureStoreyHeight,
  validStructureResidence,
  type PlacedResidence,
  type Residence,
  type ResidenceDeparture
} from './residence.ts';
import {
  NEW_GAME_FORM_CLOCK,
  validateOccupancy,
  type BoundStructureSnapshot,
  type DamoclesSaveCraft,
  type DamoclesSaveOccupancy,
  type DamoclesSaveScript,
  type DamoclesSaveSnapshot
} from './save.ts';
import {
  fireTrigger,
  initialScriptState,
  latchKey,
  presentSystemMessage,
  queueRead,
  readPending,
  runFrame,
  settleCarried,
  stepNoise,
  wishDue,
  zapNoise,
  type Effect,
  type Presenting,
  type ScriptRules,
  type ScriptState,
  type SystemMessageId
} from './script.ts';
import {
  CHEESE_SANDWICH_SLOT,
  COLOURFUL_MASK,
  COMPUTER_WARNING_TRIGGER,
  MAGIC_CRYSTAL_SLOT,
  SCRIPT_FOR_TRIGGER,
  TRIGGER_ARMING,
  TRIGGER_FOR_RESIDENT,
  UNRAVELLING_TRIGGER,
  WISH_DRIFT
} from './scripts.ts';
import { landingTrigger, landsOn } from './spacePolicy.ts';
import {
  dropFromStack,
  newGameStackBytes,
  removeFromStack,
  stackBytesAgree,
  stackBytesUnder,
  takeBriefcaseIntoStack,
  takeIntoStack,
  withLiveSlots,
  type StackBytes
} from './stackBytes.ts';
import { presentedText, type DamoclesStrings } from './strings.ts';
import {
  advanceTurn,
  continuousSkyAngles,
  inDaylight,
  turnOnClock
} from './terminator.ts';
import {
  ARMED_EXPLOSIVE_MODEL,
  BLAST_FLASH_WORDS,
  MARKER_FLASH_WORD,
  SAFE_GATE_CHARGE,
  blastRadius,
  doorUnkeyed,
  fuseText,
  initialTimedDetonator,
  isExplosiveSlot,
  regionBlastFor,
  stepFuse,
  structureDamageFor,
  structureRemoved,
  withStructureDamage,
  withinReach,
  type BlastDoor,
  type StructureDamage,
  type TimedDetonator
} from './timedDetonator.ts';
import {
  NEW_GAME_TRADING_POST,
  TRADING_ROOM_GROUP,
  bindTradingPost,
  leaveTradingRoom,
  purchase,
  quoteHead,
  sell,
  type TradingPostState
} from './tradingPost.ts';
import {
  SURFACE_CELLS,
  bearingFromYaw,
  cellOf,
  erisSurfaceFrom,
  floorModelId,
  floorPlacement,
  floorsOf,
  inIslandFrame,
  insideCentralCellHalf,
  islandLocalCell,
  modelWaves,
  nearestIsland,
  objectReach,
  pitchFromWord,
  placementById,
  placementForms,
  placementHeading,
  residentSlot,
  selectIsland,
  startPose,
  structureInCell,
  withFieldAt,
  type ErisCell,
  type ErisIsland,
  type ErisPlacement,
  type ErisSurface,
  type Pose
} from './world.ts';

/// What the Damocles Gameplay Session can say about itself in this slice.
///
/// The player is on foot on one admitted Body, or aboard one resident object there, which the
/// craft Mover drives and flies on the Body's surface (#556, ADR 0051). Object Residence, the head-significant Carried Stack, live inventory capacity,
/// Occupancy and the bounded Damocles Script are session-owned state; the renderer receives only
/// their immutable projection.
export interface DamoclesSnapshot {
  /// Record `$00F8`, the balance, as twelve packed-decimal digits (#625).
  readonly balance: number;
  readonly blastCentre: {
    readonly body: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  } | null;
  /// The Catalogue name of the Body the player is standing on. Published because the panel and
  /// the console both name the location, and both said ERIS whatever Body a switch had reached.
  readonly bodyName: string;
  /// The current Body's rotation accumulator (`$62EA + 4 * body`), one turn every `$04000000`.
  readonly bodyTurn: number;
  readonly briefcaseStore: readonly string[];
  readonly capacity: number;
  readonly carried: readonly string[];
  readonly cell: ErisCell;
  /// The centre box the Head Commands open documents on, resolved for drawing (#598).
  readonly centreBox: CentreBoxSnapshot;
  /// The AUTHORS COMPUTER's option and its records (#628).
  readonly computer: AuthorsComputer;
  /// The craft words aboard, or null on foot (ADR 0051). `held` names a gate the port has no
  /// rule for: the craft stops there rather than run an invented one.
  readonly craft: DamoclesCraftSnapshot | null;
  /// The terminator's answer for the Pose (`$050562`): the sky takes the Body's day word and
  /// every `$80xx` colour the scene palette's day half (#494, #497).
  readonly daylight: boolean;
  readonly debrisPasses: number;
  readonly destroyedBodies: readonly string[];
  readonly display: DamoclesDisplay;
  readonly displayCells: DisplayCells;
  readonly drift: number | null;
  readonly elapsed: number;
  /// Bank word `$070104`, the encounter gate TOLOSA's landing script arms (#576). The panel's
  /// second lamp `$050A5C` reads it.
  readonly encounter: number;
  /// The counters the Enhanced planner chooses each model's form by (#805).
  readonly formClock: FormClock;
  readonly frameAccumulator: number;
  /// `$7A74`, the Geiger rate this pass set: 0 while silent (#1213).
  readonly geigerRate: number;
  /// The Environmental Hazard state (#1214): the readings `$787E` and `$7880`, the rows the T and
  /// P gauges have drawn, `$7A64` and the warning `$7A7C`.
  readonly hazard: DamoclesHazardSnapshot;
  /// The open document and the centre box's transition (#598).
  readonly headCommands: HeadCommandState;
  /// The impact clock `$793C` and its 1/32 s, at the rate level MORE TIME may have slowed.
  readonly impact: ImpactTime;
  readonly impactPassed: boolean;
  readonly inventoryLabel: string;
  /// The Damocles Island the Cell Readout is counted from, or null on a Body that carries no
  /// island record. An Island-Local Cell names a location only together with this record: the
  /// same label on two islands is two different places.
  readonly island: ErisIsland | null;
  /// Where the player stands as an Island-Local Cell: signed, unbounded, and the same as `cell`
  /// only while the player is inside the bound workspace's own 16-cell window. It falls back to
  /// `cell` on a Body with no island record.
  readonly islandCell: ErisCell;
  /// Where the player stands against `island`: on its core, elsewhere on it, or at sea. The
  /// renderer reads it to colour the ground plane, and leaving refuses on its `sea` answer. The
  /// coast a player cannot walk across is the same answer, and is not wired yet (#394). It is
  /// the answer `$78A6` publishes, so on the frame the Selected Island changes it reads the old
  /// island's cell against the new island (#1295).
  readonly landSea: LandSea;
  /// What the panel's location field shows: the Body's name, or VOID while the player stands in
  /// a Transporter (#998).
  readonly locationName: string;
  readonly message: Presenting | null;
  readonly occupancy: DamoclesOccupancy;
  /// `$7A52`, the XOR mask on the Benson Panel's palette, which the computer's option 1 writes.
  readonly panelMask: number;
  readonly pose: Pose;
  /// `$7956`, the Quote in hundredths of a credit, which every Quote Readout prints (#1027).
  readonly quote: number;
  readonly removedResidents: readonly string[];
  readonly residence: readonly ResidenceDeparture[];
  readonly residents: readonly ErisPlacement[];
  /// `$7A60`, the NOVAGEN SAFE's blast gate, which lets Open open the safe (`$04D25C`).
  readonly safeGate: boolean;
  /// What the TOLOSA encounter's zap, its flashes and the death state do to the screen (#581).
  readonly screen: DamoclesScreen;
  readonly scrollCounter: number;
  readonly selection: Selection;
  readonly structure: BoundStructureSnapshot | null;
  /// `$636A`, the structure damage table the TIMED DETONATOR's blasts write (#650).
  readonly structureDamage: readonly StructureDamage[];
  /// The workspace the player is standing on, anchored at the Body the Pose names. A switch
  /// rebuilds it, so a renderer that plans from the presentation document's own surface instead
  /// would go on drawing Eris after the session had left it (#379).
  readonly surface: ErisSurface;
  /// `$7872`, the switch bits (#627).
  readonly switches: number;
  /// The TIMED DETONATOR's charge and fuse, and the EXPLOSIVE it armed (#635).
  readonly timedDetonator: TimedDetonator;
  /// `$7A8C`, the unravelling's next Body index, -1 once past DIALIS (#628).
  readonly unravelCursor: number;
  /// Whether the unravelling runs: the AUTHORS COMPUTER is gone (`$753C` = 0).
  readonly unravelling: boolean;
  /// `$7964`'s high word, the projection's scale exponent: each step above 8 doubles the picture.
  readonly viewExponent: number;
}

export type { Residence, ResidenceDeparture } from './residence.ts';

/// An Environmental Hazard as the panel and the frame publish it (#1214).
export interface DamoclesHazardSnapshot {
  readonly gauges: { readonly p: number; readonly t: number };
  readonly reading: Reading;
  readonly state: HazardState;
  readonly warning: Warning;
}

/// The screen effects of the TOLOSA encounter (#581, ADR 0055), as the session's clock has them.
export interface DamoclesScreen {
  /// The death loop has cleared the view and named the Body VOID (`$050FF8`).
  readonly dead: boolean;
  /// Fade steps taken, each one level off every palette component (`$050FAC`), 0 to 8.
  readonly fade: number;
  /// `$7A50`, the XOR mask `$059948` applies to the view's palette as it flips the frame: page 6
  /// of the BOOK writes `$213` (#625).
  readonly mask: number;
  /// The zap's palette-noise loop `$050ECC` is running, and the main loop with it is blocked.
  readonly noise: boolean;
  /// SIGHTS (slot 57) is carried, so every render pass draws its crosshair into the frame
  /// (`$051902`, #1213). The death loop's cleared view has none.
  readonly sights: boolean;
  /// The VBL handler shifted a set bit out of the flash word `$51D24` this tick, and painted the
  /// view white.
  readonly white: boolean;
}

/// What the panel and the console read of the craft aboard.
export interface DamoclesCraftSnapshot {
  /// `$7ACA`: `$3F` in ground contact, else 0.
  readonly contact: number;
  /// `unrecovered`: the occupied slot's entry is not a surface craft pass the port runs.
  readonly held: 'unrecovered' | null;
  /// `$4DFEC`, the speed field's integer.
  readonly panelSpeed: number;
  readonly slot: number;
  /// In space (occupancy 2), the space words; null on a Body.
  readonly space: DamoclesSpaceSnapshot | null;
  /// `$797A` and `$7BAC`, as the program's floats.
  readonly speed: number;
  /// `$7B0C`: the launch swing is running.
  readonly swing: boolean;
  readonly throttle: number;
}

/// What the panel and the frame read of the craft in space (#558).
export interface DamoclesSpaceSnapshot {
  /// `$04DEEE`: the altitude window's 16.16 value, range ÷ 16,384.
  readonly altitude: number;
  /// `$7876`, 32γ.
  readonly dilation: number;
  /// The Catalogue id of the nearest Body `$7924`, `body-<index>`.
  readonly nearest: string;
  /// `$799A`/`$799E`/`$79A2`, the craft's position in the System.
  readonly position: Vector3;
  /// `$791C`, the nearest range, a float.
  readonly range: number;
}

/// What the player is inside: on foot, or aboard one resident instance, named by its instance id
/// as everything else in Damocles is. Aboard, that instance's Object Residence is `occupied`.
/// A Save carries it as it is (#417).
export type DamoclesOccupancy = DamoclesSaveOccupancy;

/// Board test 1: the nearest drawn object is under 1024 units from the Pose. Derived from
/// `$054302`'s exponent test under the selection note's float rule; the Take's reach is 512.
const BOARD_REACH = 1024;

const decline = (reason: string) => ({ kind: 'declined' as const, reason });
/// A Pose with its X and Z in the frame of the island nearest it (ADR 0095).
const inFrame = (pose: Pose, surface: ErisSurface): Pose => {
  const position = inIslandFrame(pose.position, surface);
  return position === pose.position ? pose : { ...pose, position };
};
const wrap = (coordinate: number) =>
  coordinate >= 0
    ? coordinate % SURFACE_CELLS
    : ((coordinate % SURFACE_CELLS) + SURFACE_CELLS) % SURFACE_CELLS;

/// DAMOCLES, the comet, whose centre the impact clock moves.
const COMET_BODY = 29;
const ERIS_BODY = 'body-11';

/// The Body whose rotation accumulator the session's turn is. VOID is no Body in the craft table
/// and does not turn, so while the player stands in it (#1017) the turn is Eris's, carried on the
/// clock every Body turns by, and leaving VOID carries it on to wherever they go.
const turnBodyOf = (body: string): string =>
  body === VOID_BODY ? ERIS_BODY : body;
const DAMOCLES_BODY = `body-${COMET_BODY}`;
/// The Bodies the dispatcher `$04C8D2` names, by selector: DIALIS `$00`, ICARUS `$04`, DION
/// `$10` and GAEA `$20`.
const DIALIS_BODY = 'body-0';
const ICARUS_BODY = 'body-1';
const DION_BODY = 'body-4';
const GAEA_BODY = 'body-8';
/// `$04C8F2`: ICARUS destroyed saves both only with at least this many seconds left.
export const ICARUS_SECONDS_LEFT = 5990;
/// `$04C9C2`: the destruction that fires `$1A`.
const LAST_BODY_COUNT = 30;
/// What the blast tests of an object (`$04CA20`): its Body, place, and the Association B region
/// `$73A9` and cell `$73AB` bytes. The player proxy has no Body in space.
interface BlastTarget {
  readonly body: string | null;
  readonly cell: number;
  readonly position: Vector3;
  readonly region: number;
}

/// An armed EXPLOSIVE going off, from the target it went off at, as the blast centre (slot 74)
/// copies it (`$04CBF4`).
interface ExplosiveBlast extends BlastTarget {
  readonly body: string;
  readonly source: string;
}

/// Object slot 74 holds the blast centre, and slot 29 the player proxy (`$058FB0`).
const BLAST_CENTRE = 'object-slot-74';
const PLAYER_PROXY = 'object-slot-29';
/// `$7834` = −1: the deadline has passed and the next main-loop pass runs the blast (`$04CF4E`).
export const BLAST_PENDING = -1;

/// `$04CAC4`: an EXPLOSIVE at digit 9 destroys its Body when its blast clears this many others.
export const PLANET_KILL_EXPLOSIVES = 7;
/// The NOVAGEN SAFE, which a small blast opens rather than clears.
const NOVAGEN_SAFE = `object-slot-${NOVAGEN_SAFE_SLOT}`;
/// The NOVABOMB, slot 163 (`$A3`): `$7634` is its Association B and `$7236` its handling byte.
export const NOVABOMB = 'object-slot-163';
const NOVABOMB_SLOT = 163;
/// The AUTHORS COMPUTER, whose Association B `$753C` the dispatcher reads for DION.
const AUTHORS_COMPUTER = `object-slot-${AUTHORS_COMPUTER_SLOT}`;
/// The AUTHOR'S CHAIR, the slot the computer opens from (`$7A90` = 14).
const AUTHORS_CHAIR = 'object-slot-14';
/// `$7964` = `$00080000` in every memstate: the port's field of view at scale exponent 8.
export const NEW_GAME_VIEW_EXPONENT = 8;

/// The messages the refusal chooser `$0542E0` can present. The Data Payload names which one each
/// resident takes; this only narrows its string to a presentable id.
const BOARD_REFUSALS: readonly Extract<
  DamoclesMessageId,
  'system-string-22' | 'system-string-3'
>[] = ['system-string-3', 'system-string-22'];

export type Selection =
  | { readonly kind: 'none' }
  | {
      readonly inRange: boolean;
      readonly instance: string;
      readonly kind: 'object';
    };

/// What a console Take of one object slot did, in the terms of Targ's `TakeObjectOutcome`.
export type DamoclesTakeObjectOutcome =
  | { readonly kind: 'took'; readonly slot: number }
  | { readonly kind: 'fixedInPlace'; readonly slot: number }
  | { readonly kind: 'tooHeavy'; readonly slot: number }
  | { readonly kind: 'handsFull' }
  | { readonly kind: 'alreadyCarried'; readonly slot: number }
  | { readonly kind: 'gone'; readonly slot: number }
  | { readonly kind: 'missing'; readonly slot: number }
  | { readonly kind: 'notForSale'; readonly slot: number }
  | { readonly kind: 'unaffordable'; readonly slot: number }
  | { readonly kind: 'busy'; readonly reason: string };

export type DamoclesFetchObjectOutcome =
  | { readonly kind: 'fetched'; readonly slot: number }
  | { readonly kind: 'fixedInPlace'; readonly slot: number }
  | { readonly kind: 'noRoom'; readonly slot: number }
  | { readonly kind: 'alreadyCarried'; readonly slot: number }
  | { readonly kind: 'gone'; readonly slot: number }
  | { readonly kind: 'missing'; readonly slot: number }
  | { readonly kind: 'busy'; readonly reason: string };

export interface AtlasDestination {
  readonly bodyId: string;
  readonly x: number;
  readonly z: number;
}

export interface DamoclesContent {
  /// The A TO Z COMPUTER's place-name tables (#1213). Absent, it reads OUT OF RANGE everywhere.
  readonly aToZ?: AToZTable;
  readonly catalogue: Catalogue;
  /// The comet's centre at an impact clock in level-6 seconds, which `$051E88` moves before the
  /// range scan reads the Body table. Where it is absent or the comet is gone the scan reads the
  /// Catalogue's.
  readonly cometAt?: (
    clock: number,
    endgame: { readonly drift: number | null; readonly passed: boolean }
  ) => { readonly x: number; readonly z: number } | null;
  readonly doc: ErisPresentationDocument;
  /// The documents the Head Commands open and read (#598).
  readonly documents: DamoclesDocuments;
  /// The Bodies' environment bytes and the hazard rules (#1214). Absent, no hazard is raised and
  /// the T and P gauges read 0.
  readonly environment?: HazardEnvironment;
  /// The Catalogue's Models, read a Body's islands at a time (ADR 0048).
  readonly models: ModelStore;
  /// The arrival Poses, which decide which Bodies are switchable.
  readonly poses: ArrivalPoses;
  /// One identity over every Damocles presentation document, hashed from the bytes served.
  readonly presentationSha256: string;
  readonly strings: DamoclesStrings;
  readonly surface: ErisSurface;
}

/// Damocles walks the shared on-foot step at the authored document's seconds-based rates. The
/// Working Authority applies quantized updates on its game loop instead: forward `$30` plain and
/// `$50` under the latched R mode, and an initial north-facing turn of `$10` plain and `$18`
/// under R (#205). The rates are derived averages of those.
const rulesFor = (doc: ErisPresentationDocument): WalkRules => ({
  eyeHeight: doc.eye.heightUnits,
  runMultiplier: doc.walk.runMultiplier,
  runTurnMultiplier: doc.walk.runTurnMultiplier,
  turnRadiansPerSecond: doc.walk.turnRadiansPerSecond,
  unitsPerSecond: doc.walk.unitsPerSecond
});

const inventorySourceLabel = (
  catalogue: Catalogue,
  instanceId: string,
  modelId: string | undefined
): string =>
  (modelSummaryById(catalogue, modelId)?.name ?? instanceId)
    .slice(0, 16)
    .padEnd(16);

/// A door as a structure binds it: shut, its latch `$00`.
const SHUT: AttachmentState = { latch: 'closed', openUnits: 0 };

/// Every attachment of `placement`, shut.
const shutAttachments = (
  placement: ErisPlacement | undefined
): Map<number, AttachmentState> =>
  new Map(
    placement?.selection?.structure.attachments.map(attachment => [
      attachment.slot,
      SHUT
    ]) ?? []
  );

/// `busy`, and each trigger's script, queue bit and sticky bit, are recomputed rather than
/// stored: they are content, and the recovered program has no writer that could move them.
const scriptFromSave = (saved: DamoclesSaveScript): ScriptState => ({
  ...saved,
  busy: saved.execution !== null,
  triggers: saved.triggers.map(trigger => {
    const arming = TRIGGER_ARMING.find(item => item.index === trigger.index);
    return {
      ...trigger,
      queueable: ((arming?.byte ?? 0) & 0x20) !== 0,
      script: SCRIPT_FOR_TRIGGER[trigger.index] ?? null,
      sticky: ((arming?.byte ?? 0) & 0x40) !== 0
    };
  })
});

/// The hold `$7A78` each channel B programme writes on the VBL it enters (#1213,
/// docs/research/damocles-sound-programmes.md): spell `$04BF5C`, splash `$04C016`, transporter
/// `$04C0B4`, the key effect `$04C556`, blast `$04C5A8`, shot `$04C610`, thud `$04C630`, zap
/// `$04C652` and blown up `$04C700`. The bump writes none, so the request's 3 stands.
const ENTRY_HOLD: Partial<
  Record<Extract<Effect, { readonly type: 'sound-request' }>['cue'], number>
> = {
  answer: 0x0f,
  blast: 0x1f,
  'blown-up': 0x47,
  credit: 0x0f,
  drop: 0x0f,
  shot: 0x07,
  spell: 0x40,
  splash: 0x0d,
  take: 0x0f,
  throttle: 0x0f,
  thud: 0x04,
  transporter: 0x10,
  zap: 0x20
};
/// The door tone and burst (`$05AA2A`, `$05A9DC`) and the hazard's alarm and silence (`$050F2E`,
/// `$050F46`, `$050F7C`) arm channel C: they write `$7A78` ← 3 as every arming site does, but
/// leave the programme armed on channel B, and the hold it will write, alone.
const CHANNEL_C_CUES: ReadonlySet<string> = new Set([
  'channel-c-off',
  'door-start',
  'door-stop',
  'hazard-alarm'
]);
/// `$04D9F2`, for a session given no A TO Z table.
const A_TO_Z_OUT_OF_RANGE: AToZRows = ['  OUT OF  ', '  RANGE   '];
const signedWord = (value: number): number =>
  (value & 0x80_00) === 0 ? value & 0xff_ff : (value & 0xff_ff) - 0x1_00_00;

/// A panel for the centre box, or null for the logo. A document is titled with the Catalogue's
/// name for its object; a switch with its title strip, and its lamp reads `switches`, `$7872`.
/// The A TO Z COMPUTER shows `location`, the rows `$7A70` points at. `item` is null where nothing
/// has been drawn in the field yet.
const documentPanel = (
  content: DamoclesContent,
  slot: number | null,
  item: number | null,
  switches: number,
  computer: AuthorsComputer,
  timedDetonator: TimedDetonator,
  location: AToZRows
): DocumentPanel | null => {
  if (slot === A_TO_Z_SLOT) {
    return {
      colour15: A_TO_Z_ROW.colour15,
      colour3: A_TO_Z_ROW.colour3,
      item: item === null ? null : location.join('\n'),
      kind: 'aToZ',
      parameter: null,
      slot,
      title: A_TO_Z_ROW.title
    };
  }
  if (slot === TIMED_DETONATOR_SLOT) {
    return {
      colour15: 0x6_00,
      colour3: 0x7_55,
      item:
        item === null
          ? null
          : `${timedDetonator.charge} ${fuseText(timedDetonator.fuse)}`,
      kind: 'timedDetonator',
      parameter: null,
      slot,
      title: 'TIMED DETONATOR'
    };
  }
  if (slot === AUTHORS_COMPUTER_SLOT) {
    return {
      colour15: COMPUTER_ROW.colour15,
      colour3: COMPUTER_ROW.colour3,
      item:
        item === null ? null : String(optionValue(computer)).padStart(3, '0'),
      kind: 'computer',
      parameter: item === null ? null : computer.option,
      slot,
      title: COMPUTER_ROW.title
    };
  }
  const row = switchFor(slot);
  if (row !== undefined) {
    return {
      colour15: row.colour15,
      colour3: row.colour3,
      item:
        item === null ? null : (switches >> switchBit(row)) & 1 ? 'ON' : 'OFF',
      kind: 'switch',
      parameter: null,
      slot: row.slot,
      title: row.title
    };
  }
  const document =
    slot === null ? undefined : documentFor(content.documents, slot);
  if (document === undefined) {
    return null;
  }
  const instance = instanceById(
    content.catalogue,
    `object-slot-${document.slot}`
  );
  return {
    colour15: document.colour15,
    colour3: document.colour3,
    item: item === null ? null : document.items[item]!.name.trimEnd(),
    kind: 'document',
    parameter: null,
    slot: document.slot,
    title:
      modelSummaryById(content.catalogue, instance?.model)?.name ??
      `OBJECT ${document.slot}`
  };
};

const scriptForSave = (script: ScriptState): DamoclesSaveScript => ({
  balance: script.balance,
  carried: script.carried,
  counter: script.counter,
  display: script.display,
  displayDuration: script.displayDuration,
  encounter: script.encounter,
  execution: script.execution,
  flags: script.flags,
  key: script.key,
  message: script.message,
  noise: script.noise,
  pending: script.pending,
  read: script.read,
  reward: script.reward,
  triggers: script.triggers.map(({ armed, index }) => ({ armed, index })),
  wish: script.wish,
  zaps: script.zaps
});

/// The workspace origin a Body's admitted arrival Pose publishes, if it has one.
const workspaceOriginFor = (
  content: DamoclesContent,
  bodyId: string
): { readonly x: number; readonly z: number } | undefined =>
  content.poses.poses.find(
    pose => pose.body === bodyId && pose.workspaceOrigin !== null
  )?.workspaceOrigin ?? undefined;

/// The origin a Body's surface is anchored at: its admitted Pose's workspace origin, and on a
/// Body a landing reaches without one, the Body's own origin (ADR 0052). No 16-cell window is
/// recovered there, so the local cell is the Body Coordinate. VOID, which only a carried
/// Transporter's digit reaches (#1017), has no Pose either, and its one island record is at
/// 0,0, so its INVENTORY and BRIEFCASE rooms read 00-01 and 00-02, as live (#1022).
const surfaceOriginFor = (
  content: DamoclesContent,
  bodyId: string
): { readonly x: number; readonly z: number } | undefined =>
  workspaceOriginFor(content, bodyId) ??
  (bodyId === VOID_BODY || landsOn(content.catalogue, bodyId)
    ? { x: 0, z: 0 }
    : undefined);

/// A position on a Body as `$7AB2` holds it, masked to the surface's 28 bits (`$058F64`).
const surfaceLong = (value: number): number => (value >>> 0) & 0x0f_ff_ff_ff;

/// The single owner of Damocles's Session State.
///
/// Time reaches it as seconds and is stepped at no more than the shared `MAXIMUM_STEP`, so a
/// long frame is several short steps rather than one long one, as Targ's session does.
export class DamoclesSession implements TitleSession<
  DamoclesSnapshot,
  DamoclesSaveSnapshot
> {
  intent: Intent = IDLE;
  /// The fire button, bit 7 of the joystick softcopy `$79C2`: held, not pressed. The launcher
  /// fires whenever it is held and the player's shot is not in flight (#581).
  firing = false;

  private readonly content: DamoclesContent;
  private readonly negateModelZ: boolean;
  private readonly rules: WalkRules;
  private readonly scriptRules: ScriptRules;
  private readonly soundPermitted: () => boolean;
  private attachments = new Map<number, AttachmentState>();
  /// `$7AE6`: the attachment slot of the last doorway region the region walk accepted in the
  /// bound structure, or null before one has been crossed there. A ride pins its door shut.
  private doorway: number | null = null;
  /// A Damocles Lift ride between admission and arrival, or null when none is pending.
  private ride: LiftRide | null = null;
  /// The bound structure as it stands on `floor`: the surface's own placement on Floor 0, and
  /// otherwise that placement carrying the selector of the structure the Floor binds.
  private boundPlacement: ErisPlacement | null = null;
  /// The Floor the player stands on in the bound structure, 0 when none is bound. Only a
  /// deliberate act changes it -- the console today, the lift later -- and it is never read off
  /// the Pose's height. Binding another structure puts it back to 0.
  private floor = 0;
  /// The Floor a switched-to arrival Pose was captured on (`$7AA4`), and the cell it stands in,
  /// until it lands. A Pose above Floor 0 waits unbound for the structure in its cell and for
  /// that Floor's structure to be read, and is dropped if the player leaves the cell first.
  private arrivalFloor: {
    readonly cell: ErisCell;
    readonly floor: number;
  } | null = null;
  /// The surface as published, with the bound placement on its Floor, and what it was built from.
  private floorSurface: {
    readonly bound: ErisPlacement;
    readonly surface: ErisSurface;
    readonly under: ErisSurface;
  } | null = null;
  private briefcaseStore: string[];
  /// The current Body's rotation accumulator, advanced by its rate every VBL (`$051E4E`). The
  /// clock every Body shares is carried to each destination, on a switch or landing (#567).
  private bodyTurn: number;
  /// `$79BE` as the last landing wrote it, or null where no landing has since the session
  /// started or last switched: the terminator then reads the Body's captured or derived word.
  private subStellar: number | null = null;
  private carried: string[];
  /// `$61CE`-`$61E2`, the Carried Stack's bytes with the stale ones past its count (#1035). Its
  /// live part is always the Carried Stack's slots; with empty hands its head is the Stale Head.
  private stackBytes: StackBytes;
  /// `$5A9D9`: whether any door moved on the last pass, which the next pass compares with.
  private doorsMoving: boolean;
  private elapsed: number;
  private destroyedBodies: string[] = [];
  private blastCentre: DamoclesSnapshot['blastCentre'] = null;
  private debrisPasses = 0;
  private removedResidents = new Set<string>();
  private drift: number | null = null;
  private impactPassed = false;
  /// `$7C1C`, the clock rate level `$04D616` last set: 6 from the reset, 8 after MORE TIME. A
  /// second is `$19 << level` counter units, 32 of which go every VBL.
  private clockLevel = NEW_GAME_CLOCK_LEVEL;
  private bodyTurnOrigins: readonly number[] | null = null;
  /// Where the impact clock stood, in level-6 seconds, when the level last changed, and the
  /// Session seconds then. Null while the level has never moved, and the clock is `elapsed`.
  private clockAnchor: ClockAnchor | null = null;
  /// `$7A50`, the palette XOR mask page 6 writes and `$059948` applies to the view's palette.
  private paletteMask = 0;
  /// `$7872`, the switch bits `+` and `-` set and clear on an open switch (`$04D420`). They
  /// belong to no carried object: a detonator switched on and put down stays on.
  private switches = 0;
  /// What the GHETTOBLASTER's gate `$0594A4` last asked the player for (#1213). A new session
  /// starts with the player stopped, as the presenter's reset leaves it, and asks again.
  private musicAsked = false;
  /// `$7A74`, the Geiger rate `$04C814` sets each pass: 0 for silence, else 3 and up, larger as
  /// the NOVABOMB is further away (#1213).
  private geigerRate = 0;
  /// `$7A76`, the Geiger tick's count since its last click.
  private geigerCount = 0;
  /// `$7A78`, which holds the Geiger tick off while a channel B sound starts: each request
  /// writes 3 and a programme's entry its own count, and every tick takes one off.
  private soundHold = 0;
  /// The hold the programme a request armed writes as it enters on the next VBL, if any.
  private pendingHold: number | null = null;
  /// How many of `effects` the Geiger's hold has seen.
  private effectsSeen = 0;
  /// `$787E` and `$7880`, as `$058F2C` last computed them (#1214).
  private reading: Reading = { pressure: 0, temperature: 0 };
  /// `$527C6` and `$527C8`: the rows the T and P gauges have drawn, a row a VBL toward the reading.
  private gauges = { p: 0, t: 0 };
  /// `$7A64` and `$7A7C`.
  private hazard: HazardState = CLEAR;
  private warning: Warning = 0;
  /// What started the Death State: the TOLOSA's zap, which runs the noise loop first, or an
  /// Environmental Hazard's countdown, which enters the fade at once.
  private deathCause: 'environment' | 'zap' = 'zap';
  /// `$7886`'s high byte: one a VBL (`$051E30` adds `$7944`, `$0100` in every capture).
  private vbls: number;
  /// The form counters each main-loop pass publishes (#805).
  private formClock: FormClock;
  /// The Trading Post words the last Trading Post bind and the player's trades left (#1024).
  private tradingPost: TradingPostState;
  /// Whether the player stood in a Trading Post's trading room when the region was last read,
  /// as the region scanner `$05A3B0` tells entering it from leaving it.
  private inTradingRoom = false;
  /// The AUTHORS COMPUTER's option `$786C` and its records at `$7C8C` (#628).
  private computer: AuthorsComputer = initialAuthorsComputer();
  /// The TIMED DETONATOR's charge `$7866` and fuse `$786A`, and the EXPLOSIVE it armed (#635).
  private timedDetonator: TimedDetonator = initialTimedDetonator();
  /// `$7A60`, set by a small blast that catches the NOVAGEN SAFE (`$04CBDA`).
  private safeGate = false;
  /// `$636A`, the structure damage table, which every workspace load replays (#650).
  private structureDamage: readonly StructureDamage[] = [];
  /// The EXPLOSIVE slots whose model entry holds model 257, EXPLOSIVE-ARMED!. `*` swaps it in
  /// and out; the deadline leaves it in, and the blast takes the EXPLOSIVE away a pass later.
  private readonly armedModels = new Set<number>();
  /// `$7A52`, the Benson Panel's palette XOR mask, which the computer's option 1 writes.
  private panelMask = 0;
  /// `$7964`'s high word, the projection's scale exponent, which option 2 writes: 8 at the reset.
  private viewExponent = NEW_GAME_VIEW_EXPONENT;
  /// `$7A8C`, the unravelling's cursor as a Body index: DAMOCLES first, and -1 once past DIALIS.
  private unravelCursor = COMET_BODY;
  private effects: Effect[] = [];
  /// `$5A647`: whether the clamp refused a step in the last frame, which the next frame's
  /// `$5A646` is compared with.
  private stepRefused = false;
  private frameAccumulator: number;
  /// The instance the player is aboard, or null on foot.
  private occupied: string | null = null;
  /// The craft Mover's words while aboard (ADR 0051), or null on foot.
  private craft: CraftState | null = null;
  /// The occupied slot, which indexes the craft table as `$7AB0` does.
  private craftSlot = 0;
  /// Ticks since the last pass; a pass runs on every `time.ticksPerPass`-th.
  private craftTicks = 0;
  /// Craft passes run since the session opened: which pass the Enhanced view is drawing
  /// toward (ADR 0078). Only the view reads it, and a Save does not carry it.
  private craftPasses = 0;
  /// On foot, ticks since the last main-loop pass; one runs on every
  /// `time.ticksPerPassOnFoot`-th, and all it steps is the noise pointer (ADR 0054).
  private footTicks = 0;
  /// `$7B3A`: the run toggle, which the run key latches and the run lamp shows. The Control
  /// Profile reads it into the Movement Intent, so a Save carries it rather than the page.
  private runMode = false;
  /// Why the craft stands still with no rule to run, or null while the Mover runs.
  private craftHeld: DamoclesCraftSnapshot['held'] = null;
  /// The space words while in space (occupancy 2), or null on a Body.
  private space: SpaceState | null = null;
  /// In space, where the craft left the Body: the session's Pose stays there (#566).
  private spaceEntry: Vector3 | null = null;
  /// The range, nearest Body and pitch rate the last flight left, which the next reads.
  private spaceMemory: SpaceMemory;
  /// The instance angle byte leaving writes (`$0544FA`), by instance.
  private angleBytes = new Map<string, number>();
  /// The craft pass's published numbers, or null in a document that carries none.
  private readonly craftProgram: CraftProgram | null;
  /// The TOLOSA encounter's published numbers, or null in a document that carries none.
  private readonly encounterProgram: EncounterProgram | null;
  /// Slots 8, 11 and 15 of the moving-object pool (#581).
  private pool: Pool | null;
  /// Ticks since a zap began, or null while the player is alive. A zap blocks the main loop for
  /// the noise loop, then the death sequence fades the view and the loop waits for a restore.
  private death: number | null = null;
  /// Whether the death loop's `$21` has been presented.
  private deathMessage = false;
  /// `$51D24`, the flash word the VBL handler shifts left each tick, and whether the bit it shifted
  /// out this tick was set.
  private flashWord = 0;
  private flashWhite = false;
  /// The occupied instance's Object Residence departure from before boarding, or undefined where
  /// it had none and stood at its Catalogue residence. Leaving falls back to it where the leave
  /// placement cannot be held. A Save does not carry it, so a session restored aboard falls back to
  /// the Catalogue residence. Atlas Travel validates the destination Leave residence before
  /// moving an occupied object, so authored travel never reaches this fallback.
  private boardedFrom: Residence | undefined;
  private pendingBriefcaseDrop: {
    readonly head: string;
    readonly residence: PlacedResidence;
  } | null = null;
  private pose: Pose;
  /// Free Look's share of the Pose's pitch on foot (ADR 0059), an Extension. It is written into
  /// the Pose, so drawing and picking both see it, but no Save or Session Resume carries it. It
  /// is taken out again on boarding, on leaving, on a Body or Floor change, and when the player
  /// recentres the view or turns Extended Controls off.
  private freeLookPitch = 0;
  /// The Pose's own pitch while Free Look tilts it, so levelling gives back exactly that.
  private levelPitch = 0;
  private regionIndex: number | null = null;
  private residence = new Map<string, Residence>();
  /// `$7882`: the Transporter slot the player stood in at the last frame, or 0 (#998).
  private standingIn = 0;
  /// `$7884`: the slot the player entered, held until a frame finds them in no cube.
  private transporterLatch = 0;
  /// A Transporter just dropped whose Model is not in hand yet, so its cube cannot be tested:
  /// the latch the Drop set holds until it is (#1007).
  private droppedTransporter = 0;
  /// Where a hop has just left the player, while its destination may not be drawn yet.
  private transporterArrival: {
    readonly body: string;
    readonly cell: ErisCell;
    readonly parent: string | null;
    readonly slot: number;
  } | null = null;
  /// The Body the session is standing on. A switch rebuilds it; walking never does, and nor
  /// does anything but a wave of that Body's Models landing (ADR 0048).
  private surface: ErisSurface;
  /// The Selected Island's id (#1288, ADR 0100): the record `$78A2` holds, stepped from the Pose
  /// by `stepSelectedIsland`. Null until the first step after Body entry, which searches afresh, as
  /// `$059312` does; a rebuild of the same Body's surface keeps it. The Save carries it (#1293):
  /// the original's Load restores `$78A2` and does not search.
  private selectedIslandId: string | null = null;
  /// On the frame a craft step switches the Selected Island, the island the scene cell
  /// `$7A2C`/`$7A34` is still measured from (#1295): `$058F64` measures it before `$0560F2`
  /// searches and installs the new origin, so the answer that frame publishes in `$78A6` reads
  /// the old island's cell against the new island. The next frame, or a path that measures
  /// afresh (`$057D16`), clears it.
  private switchedFrom: string | null = null;
  /// How many Models were in hand when `surface` was built.
  private surfaceModels = 0;
  /// Waves of Models that have landed, and how many of them `surface` has seen.
  private wavesLanded = 0;
  private wavesApplied = 0;
  private script: ScriptState;
  private headCommands: HeadCommandState;
  private scrollCounter: number;

  constructor(
    content: DamoclesContent,
    restore?: DamoclesSaveSnapshot,
    options: { readonly soundPermitted?: () => boolean } = {}
  ) {
    this.content = content;
    this.surface = content.surface;
    if (restore !== undefined) {
      this.validateRestore(restore);
    }
    this.rules = rulesFor(content.doc);
    this.scriptRules = {
      carries: slot => this.liveCarriedSlot(slot),
      messageFrames: content.doc.time.messageFrames,
      messageText: id => {
        const text = isDocumentMessage(id)
          ? documentBody(content.documents, id)
          : presentedText(content.strings, id);
        if (text === undefined) {
          throw new Error(`Damocles strings have no ${id}`);
        }
        return text;
      },
      noise: content.catalogue.craft?.noise.words ?? new Uint16Array(),
      waitFrames: content.doc.time.waitFrames
    };
    this.soundPermitted = options.soundPermitted ?? (() => true);
    this.negateModelZ = content.doc.orientation.modelZ === 'negate';
    this.craftProgram =
      content.catalogue.craft === null
        ? null
        : craftProgram(content.catalogue.craft);
    this.encounterProgram =
      content.catalogue.craft === null
        ? null
        : encounterProgram(content.catalogue.craft);
    this.pool =
      restore?.encounter?.pool ?? this.encounterProgram?.initial ?? null;
    if (restore?.encounter?.dead === true) {
      this.death = this.deathEnd();
    }
    const boot = content.catalogue.craft?.boot;
    this.spaceMemory = {
      nearest: boot?.nearest.value ?? 0,
      pitchRate: boot?.pitchRate.value ?? 0xff_00_10_00,
      range: boot?.range.value ?? 0
    };
    if (restore?.spaceMemory != null) {
      this.spaceMemory = { ...restore.spaceMemory };
    }
    const opening = restore?.pose ?? startPose(content.doc);
    this.pose = {
      body: opening.body,
      heading: opening.heading,
      pitch: opening.pitch,
      position: { ...opening.position }
    };
    this.elapsed = restore?.elapsed ?? handoverElapsed(content.doc.time);
    this.destroyedBodies = [...(restore?.destroyedBodies ?? [])];
    this.blastCentre = restore?.blastCentre ?? null;
    this.debrisPasses = restore?.debrisPasses ?? 0;
    this.removedResidents = new Set(restore?.removedResidents ?? []);
    this.drift = restore?.drift ?? null;
    this.impactPassed = restore?.impactPassed ?? false;
    this.bodyTurnOrigins =
      restore?.bodyTurnOrigins == null ? null : [...restore.bodyTurnOrigins];
    this.clockLevel = restore?.clockLevel ?? NEW_GAME_CLOCK_LEVEL;
    this.clockAnchor = restore?.clockAnchor ?? null;
    this.paletteMask = restore?.paletteMask ?? 0;
    this.switches = restore?.switches ?? 0;
    this.computer = restore?.computer ?? initialAuthorsComputer();
    this.timedDetonator = restore?.timedDetonator ?? initialTimedDetonator();
    this.safeGate = restore?.safeGate ?? false;
    this.structureDamage = restore?.structureDamage ?? [];
    // `$058E60`: the model table is outside the Save. A Load resets slots 75 to 82 to model 256
    // and re-arms the armed EXPLOSIVE's; a restored session starts from the reset's table, so
    // slot 83, which the loop misses, has model 256 as well.
    if (this.timedDetonator.armed && this.timedDetonator.slot !== null) {
      this.armedModels.add(this.timedDetonator.slot);
    }
    this.panelMask = restore?.panelMask ?? 0;
    this.viewExponent = restore?.viewExponent ?? NEW_GAME_VIEW_EXPONENT;
    this.unravelCursor = restore?.unravelCursor ?? COMET_BODY;
    this.bodyTurn = restore?.bodyTurn ?? content.doc.start.bodyTurn;
    this.briefcaseStore = [...(restore?.briefcaseStore ?? [])];
    this.pendingBriefcaseDrop = restore?.pendingBriefcaseDrop ?? null;
    this.carried = [...(restore?.carried ?? [])];
    // A Save from before schema 29 kept only the live slots, and a restore whose bytes do not
    // stand under its Carried Stack is rebuilt from it as one would be. The decoder refuses such
    // a schema-29 record, so only a restore built outside a Save reaches the rebuild.
    const carriedSlots = this.carried.map(item => this.slotOf(item));
    const storedSlots = this.briefcaseStore.map(item => this.slotOf(item));
    const newGame = newGameStackBytes(content.catalogue);
    this.stackBytes =
      restore === undefined
        ? newGame
        : restore.stackBytes !== undefined &&
            stackBytesAgree(restore.stackBytes, carriedSlots, storedSlots)
          ? restore.stackBytes
          : stackBytesUnder(newGame, carriedSlots, storedSlots);
    this.doorsMoving = restore?.doorsMoving ?? false;
    this.frameAccumulator = restore?.frameAccumulator ?? 0;
    const { vbls, ...formClock } = restore?.formClock ?? NEW_GAME_FORM_CLOCK;
    this.vbls = vbls;
    this.formClock = formClock;
    this.tradingPost = restore?.tradingPost ?? NEW_GAME_TRADING_POST;
    this.scrollCounter = restore?.scrollCounter ?? 0;
    this.footTicks = restore?.footTicks ?? 0;
    this.runMode = restore?.running ?? false;
    this.script =
      restore?.script === undefined
        ? initialScriptState()
        : scriptFromSave(restore.script);
    this.headCommands = restore?.headCommands ?? initialHeadCommands();
    this.residence = new Map(
      restore?.residence?.map(item => [item.instance, item.residence]) ?? []
    );
    this.occupied =
      restore?.occupancy.kind === 'aboard' ? restore.occupancy.instance : null;
    this.angleBytes = new Map(
      restore?.angleBytes.map(item => [item.instance, item.byte]) ?? []
    );
    if (this.occupied !== null) {
      const saved = restore?.craft ?? null;
      if (saved === null) {
        // A migrated schema-11 record: seated at the boarding preset, facing the saved heading.
        this.seat(this.occupied, this.pose, this.yawFrom(this.pose));
      } else {
        this.resumeCraft(this.occupied, saved);
      }
      this.pose =
        this.space === null
          ? this.poseFromCraft(this.craft!)
          : this.spacePose(this.craft!);
    }
    // A restore may name a Body other than the document's, so the surface is anchored from the
    // Pose before anything binds against it.
    this.enterSurface(this.surfaceFor(this.pose.body));
    // The original's Load restores `$78A2` as it was saved (#1293); a record from before schema
    // 33 holds none, and its first question searches.
    if (restore?.selectedIsland != null) {
      // In space the Pose still names the launch Body, so its islands are no test.
      if (
        this.space !== null ||
        !this.surface.islands.some(i => i.id === restore.selectedIsland)
      ) {
        throw new Error('saved Selected Island is not an island of this Body');
      }
      this.selectedIslandId = restore.selectedIsland;
    }
    // A Save from before ADR 0095 may hold a position across the wrap. Brought into frame, it
    // may stand in a structure its Save could not see: that one is bound afresh.
    const saved = this.pose;
    this.keepInFrame();
    // A Save made while a hop's destination was binding holds no structure (#998).
    const landing =
      restore?.structure === null && this.occupied === null
        ? this.pendingLanding(this.pose)
        : undefined;
    const landingFloor =
      landing === undefined
        ? 0
        : (this.transporterLanding(landing)?.floor ?? 0);
    if (landingFloor !== 0) {
      this.arrivalFloor = {
        cell: cellOf(this.pose.position, this.surface.grid),
        floor: landingFloor
      };
    }
    this.bindAt(
      this.pose,
      landing !== undefined ||
        (this.pose !== saved && restore?.structure === null)
        ? undefined
        : restore?.structure
    );
    // A Save from before the economy (schema 27) holds no Trading Post words: bind the post the
    // player stands at, as the original would have on arriving, and quote as entering the room.
    if (restore !== undefined && restore.tradingPost === undefined) {
      this.bindTradingPostHere();
      if (this.tradingRoomHere()) {
        this.quoteInTradingRoom();
      }
    }
    this.inTradingRoom = this.tradingRoomHere();
    this.readBody();
    // The latch is outside the Save: a restore inside a cube stands in it, and does not fire it.
    this.settleTransporter();
    if (landing !== undefined && this.standingIn === 0) {
      const residence = this.landingResidence(transporterInstance(landing));
      this.transporterArrival = {
        body: this.pose.body,
        cell: cellOf(this.pose.position, this.surface.grid),
        parent: residence?.kind === 'structure' ? residence.parent : null,
        slot: landing
      };
      this.standingIn = landing;
      this.transporterLatch = landing;
    }
    // `$058EC0`: the main loop's start, after a load as after a New Game, runs the hazard
    // evaluator unless the player is dead. A countdown is not kept: a restore outdoors on a
    // hostile Body sounds the alarm and counts ten seconds afresh, as the ST's load does. The
    // gauges start drawn at their readings.
    // A restore into the Death State keeps its cleared readings (`$051002`).
    if (this.death === null) {
      this.reading = this.computeReading();
      this.evaluateHazard();
      this.gauges = this.drawnAtReading();
    }
  }

  private drawnAtReading(): { readonly p: number; readonly t: number } {
    const max = this.content.environment?.rules.gaugeMax ?? 0;
    return {
      p: Math.min(this.reading.pressure, max),
      t: Math.min(this.reading.temperature, max)
    };
  }

  /// The Models a restore needs before a session can be built from it and are not in hand yet:
  /// the island the saved Pose stands on, and the structure it saved as bound, which the
  /// constructor refuses to restore without. Everything else streams in once the session runs.
  /// A restore the constructor will refuse whatever is read needs nothing, so it is refused at
  /// once: one naming a Body with no admitted Pose, or a bound structure on another Body.
  static missingModels(
    content: DamoclesContent,
    restore: DamoclesSaveSnapshot
  ): readonly string[] {
    const origin = surfaceOriginFor(content, restore.pose.body);
    const bound = instanceById(
      content.catalogue,
      restore.structure?.instanceId ?? undefined
    );
    if (
      origin === undefined ||
      (restore.structure != null && bound?.location?.body !== restore.pose.body)
    ) {
      return [];
    }
    const surface = erisSurfaceFrom(
      content.catalogue,
      content.models,
      content.doc,
      { bodyId: restore.pose.body, origin }
    );
    // The structure a saved Floor binds is named only by the bound Model's Floor Table, so it
    // is missing only once that Model is in hand; `prepare` reads again until nothing is.
    const floor = restore.structure?.floor ?? 0;
    const floorStructure =
      bound === undefined || floor === 0
        ? undefined
        : content.models
            .peek(bound.model)
            ?.levelBinding?.floors.find(entry => entry.level === floor);
    // VOID has no surface waves: the cube a restore there stands in is a held Transporter's,
    // whose Model must be in hand before the latch settles, or it fires once it lands (#1017).
    const held =
      restore.pose.body === VOID_BODY
        ? [...restore.carried, ...restore.briefcaseStore]
            .filter(id => reachesVoid([id]))
            .flatMap(id => instanceById(content.catalogue, id)?.model ?? [])
        : [];
    return [
      ...(modelWaves(content.catalogue, surface, restore.pose.position)[0] ??
        []),
      ...held,
      ...(bound === undefined ? [] : [bound.model]),
      ...(floorStructure === undefined ? [] : [floorModelId(floorStructure)])
    ].filter(id => content.models.peek(id) === undefined);
  }

  /// Reads what `missingModels` names, until it names nothing it has not already tried.
  static async prepare(
    content: DamoclesContent,
    restore: DamoclesSaveSnapshot
  ): Promise<void> {
    const tried = new Set<string>();
    for (;;) {
      const missing = DamoclesSession.missingModels(content, restore).filter(
        id => !tried.has(id)
      );
      if (missing.length === 0) {
        return;
      }
      for (const id of missing) {
        tried.add(id);
      }
      await content.models.prefetch(missing);
    }
  }

  /// Reads the current Body's Models island by island, nearest first, counting each wave as it
  /// lands so the next step rebuilds the surface with it.
  private readBody(): void {
    const body = this.surface.body.id;
    const waves = modelWaves(
      this.content.catalogue,
      this.surface,
      this.pose.position
    );
    void (async () => {
      for (const wave of waves) {
        await this.content.models.prefetch(wave);
        if (this.surface.body.id !== body) {
          return;
        }
        this.wavesLanded += 1;
      }
    })();
  }

  /// Rebuilds the surface once a wave has landed that brought Models it lacks, keeping the bound
  /// structure bound, or binding one the player turns out to be standing in.
  private refreshSurface(): void {
    if (this.wavesLanded === this.wavesApplied) {
      return;
    }
    this.wavesApplied = this.wavesLanded;
    if (this.content.models.size === this.surfaceModels) {
      return;
    }
    this.surface = this.buildSurface(this.surface.body.id);
    const bound = this.boundPlacement;
    if (bound === null) {
      this.bindAt(this.pose);
    } else {
      const ground = placementById(this.surface, bound.id, bound.position);
      // The Floor's structure stays bound: its selector does not change with the surface.
      this.boundPlacement =
        ground === undefined
          ? bound
          : this.floor === 0 || bound.selection === undefined
            ? ground
            : { ...ground, selection: bound.selection };
    }
  }

  /// The surface for a Body, anchored at the workspace origin its admitted Pose publishes, and
  /// built from whatever of its Models are in hand. `validateRestore` has already refused a
  /// Body with no admitted Pose, so a missing origin here is a programming error rather than a
  /// refusal.
  ///
  /// The loaded surface is reused where it names that Body and already holds every Instance
  /// whose Model is in hand, so the common case rebuilds nothing; one built before later waves
  /// landed is rebuilt instead.
  private surfaceFor(bodyId: string): ErisSurface {
    const loaded = this.content.surface;
    if (
      bodyId === loaded.body.id &&
      loaded.placements.length ===
        this.content.catalogue.instances.filter(
          instance =>
            instance.location?.body === bodyId &&
            this.content.models.peek(instance.model) !== undefined
        ).length
    ) {
      this.surfaceModels = this.content.models.size;
      return this.withDamage(loaded);
    }
    return this.buildSurface(bodyId);
  }

  /// `$04EB60`: every workspace load zeroes the cell longs, replays the authored overrides and
  /// then the damage table (`$04ED4A`), so a structure whose cell a blast cleared is not built
  /// again. Its ground stays. Islands that share a group share the damage.
  private withDamage(surface: ErisSurface): ErisSurface {
    if (!this.structureDamage.some(entry => entry.word === 0)) {
      return surface;
    }
    const placements = surface.placements.filter(placement => {
      if (placement.kind !== 'structure') {
        return true;
      }
      const island = nearestIsland(surface, placement.position);
      if (island === undefined) {
        return true;
      }
      const cell = islandLocalCell(placement.position, surface.grid, island);
      return (
        cell.x < 0 ||
        cell.x > 15 ||
        cell.z < 0 ||
        cell.z > 15 ||
        !structureRemoved(
          this.structureDamage,
          island.structureGroup,
          cell.x + 16 * cell.z
        )
      );
    });
    return placements.length === surface.placements.length
      ? surface
      : { ...surface, placements };
  }

  private buildSurface(bodyId: string): ErisSurface {
    const origin = surfaceOriginFor(this.content, bodyId);
    if (origin === undefined) {
      throw new Error(
        `Damocles Body ${bodyId} has no admitted arrival Pose and no landing reaches it`
      );
    }
    this.surfaceModels = this.content.models.size;
    return this.withDamage(
      erisSurfaceFrom(
        this.content.catalogue,
        this.content.models,
        this.content.doc,
        { bodyId, origin }
      )
    );
  }

  private validateRestore(restore: DamoclesSaveSnapshot): void {
    if (
      !this.content.catalogue.bodies.some(body => body.id === restore.pose.body)
    ) {
      throw new Error('saved Pose names an unknown Body');
    }
    if (restore.footTicks >= this.content.doc.time.ticksPerPassOnFoot) {
      throw new Error('saved on-foot pass phase is outside a pass');
    }
    // Occupancy first: an occupied craft is otherwise named only as an untracked departure.
    validateOccupancy(
      restore.occupancy,
      restore.residence,
      this.content.catalogue
    );
    if (
      new Set(restore.carried).size !== restore.carried.length ||
      new Set(restore.residence.map(item => item.instance)).size !==
        restore.residence.length ||
      restore.carried.length > 255
    ) {
      throw new Error('saved Carried Stack or Object Residence is not tracked');
    }
    const known = new Set(
      this.content.catalogue.instances.map(item => item.id)
    );
    const carried = new Set(restore.carried);
    for (const instanceId of [
      ...restore.carried,
      ...restore.residence.map(item => item.instance)
    ]) {
      const instance = instanceById(this.content.catalogue, instanceId);
      if (!known.has(instanceId) || instance?.handling === null) {
        throw new Error(
          'saved Carried Stack or Object Residence is not tracked'
        );
      }
    }
    for (const departure of restore.residence) {
      const residence = departure.residence;
      const instance = instanceById(
        this.content.catalogue,
        departure.instance
      )!;
      if (!admissiblePlacementClass(residence.placementClass, instance)) {
        throw new Error('saved Object Residence contradicts the Catalogue');
      }
      if (residence.kind === 'carried') {
        if (!carried.has(departure.instance)) {
          throw new Error('saved Carried Stack and Object Residence disagree');
        }
      } else if (
        residence.kind === 'surface' &&
        !this.content.catalogue.bodies.some(body => body.id === residence.body)
      ) {
        throw new Error('saved surface residence names an unknown Body');
      } else if (
        residence.kind === 'structure' &&
        !validStructureResidence(this.content.catalogue, residence)
      ) {
        throw new Error(
          'saved structure residence is not admitted by the Catalogue'
        );
      }
    }
    for (const instanceId of restore.carried) {
      if (
        restore.residence.find(item => item.instance === instanceId)?.residence
          .kind !== 'carried'
      ) {
        throw new Error('saved Carried Stack and Object Residence disagree');
      }
    }
    if (
      restore.residence.some(
        item => item.residence.kind === 'carried' && !carried.has(item.instance)
      )
    ) {
      throw new Error('saved Carried Stack and Object Residence disagree');
    }
  }

  private readonly latchFor = (slot: number): AttachmentLatch =>
    (this.attachments.get(slot) ?? SHUT).latch;

  private bindAt(pose: Pose, restore?: BoundStructureSnapshot | null): void {
    const placement =
      pose.body === this.surface.body.id
        ? structureInCell(this.surface, pose.position)
        : undefined;
    if (restore !== undefined) {
      if (placement?.id !== restore?.instanceId) {
        throw new Error('saved structure does not match the current cell');
      }
    }
    if (placement?.id === this.boundPlacement?.id && restore === undefined) {
      return;
    }
    const arrival = restore === undefined ? this.landingFloor(pose) : null;
    if (arrival !== null) {
      if (placement === undefined) {
        return;
      }
      if (
        floorPlacement(placement, this.content.models, arrival) === undefined
      ) {
        // The payload's Floor comes from the same capture as the structure's Floor Table, so a
        // Floor the table does not bind is a payload fault, not a refusal.
        if (!this.floorBound(placement, arrival)) {
          throw new Error(`${placement.name} binds no Floor ${arrival}`);
        }
        this.readFloors(placement);
        return;
      }
      this.arrivalFloor = null;
    }
    const floor = restore?.floor ?? arrival ?? 0;
    const floored =
      placement === undefined || floor === 0
        ? placement
        : floorPlacement(placement, this.content.models, floor);
    if (floored === undefined && placement !== undefined) {
      throw new Error('saved Floor is not one the structure binds');
    }
    this.boundPlacement = floored ?? null;
    this.floor = floored === undefined ? 0 : floor;
    if (restore === undefined) {
      this.bindTradingPostHere(placement);
    }
    // Authored: `$7AE6` is not known to be cleared here, but a slot names an attachment of one
    // structure, so the port forgets it rather than pin a same-numbered door in another.
    this.doorway = null;
    this.ride = null;
    this.attachments = shutAttachments(floored);
    if (placement !== undefined) {
      this.readFloors(placement);
    }
    if (restore !== undefined && restore !== null && floored !== undefined) {
      if (
        restore.attachments.length !== this.attachments.size ||
        new Set(restore.attachments.map(item => item.slot)).size !==
          restore.attachments.length ||
        (restore.regionIndex !== null &&
          restore.regionIndex >= floored.selection!.structure.regions.length) ||
        restore.attachments.some(({ latch, openUnits, slot }) => {
          const attachment = floored.selection!.structure.attachments.find(
            item => item.slot === slot
          );
          if (attachment === undefined) {
            return true;
          }
          const travel = attachmentOpenLimit(attachment);
          // A latch settles only at its endpoint; moving, the edge may stand anywhere.
          return (
            openUnits < 0 ||
            openUnits > travel ||
            (latch === 'closed' && openUnits !== 0) ||
            (latch === 'open' && openUnits !== travel)
          );
        })
      ) {
        throw new Error('saved attachments do not match the bound structure');
      }
      const region =
        restore.regionIndex === null
          ? undefined
          : floored.selection!.structure.regions[restore.regionIndex];
      if (
        restore.ride !== null &&
        (region === undefined ||
          (region.flags & LIFT_REGION) === 0 ||
          !this.floorBound(placement!, restore.ride.destination))
      ) {
        throw new Error('saved lift ride does not match the bound structure');
      }
      this.attachments = new Map(
        restore.attachments.map(({ latch, openUnits, slot }) => [
          slot,
          { latch, openUnits }
        ])
      );
      this.regionIndex = restore.regionIndex;
      this.doorway = restore.doorway;
      this.ride = restore.ride;
      return;
    }
    this.enterRegion(this.regionAt(pose));
  }

  /// The Floor a switch's arrival still has to land on where the Pose stands in its cell, or
  /// null. Leaving the cell first drops it: the Floor belongs to that cell's structure.
  private landingFloor(pose: Pose): number | null {
    const pending = this.arrivalFloor;
    if (pending === null) {
      return null;
    }
    const cell = cellOf(pose.position, this.surface.grid);
    if (cell.x !== pending.cell.x || cell.z !== pending.cell.z) {
      this.arrivalFloor = null;
      return null;
    }
    return pending.floor;
  }

  /// Takes the region the walk accepted, remembering a doorway's attachment slot as `$05A372`
  /// does. A doorway is a region its attachment's latch gates.
  private enterRegion(index: number | null): void {
    this.regionIndex = index;
    const region =
      index === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[index];
    if (region?.gate === 'attachmentLatch') {
      this.doorway = region.flags & 0x03_fc;
    }
  }

  /// The Selected Island, as the player-facing questions read it: the island-local cell, the
  /// Land/Sea Answer, the location table and the A TO Z COMPUTER's group. Which island owns a
  /// fixed placement is still `nearestIsland`. With none held yet, as just after Body entry, it
  /// is the search `$059312` runs there.
  private selectedIsland(): ErisIsland | undefined {
    if (this.space !== null) {
      return undefined;
    }
    return this.heldIsland() ?? this.stepSelectedIsland();
  }

  /// The island `selectedIslandId` names on the Body in hand, if any.
  private heldIsland(): ErisIsland | undefined {
    return this.surface.islands.find(i => i.id === this.selectedIslandId);
  }

  /// Enter a Body's surface: as `$059312` does, the next step searches afresh.
  private enterSurface(surface: ErisSurface): void {
    this.surface = surface;
    this.selectedIslandId = null;
    this.switchedFrom = null;
  }

  /// `$0560F2`'s selection step: keep the Selected Island while the Pose stays in its extent
  /// box, search afresh when it leaves (`selectIsland`). Only an aboard frame runs it, in the
  /// draw after the craft pass; on foot nothing does but the disembark path `$057D1A`, which
  /// follows an aboard frame at the same position (docs/research/damocles-island-census.md).
  private stepSelectedIsland(): ErisIsland | undefined {
    const held = this.heldIsland();
    const island = selectIsland(this.surface, this.pose.position, held);
    this.switchedFrom =
      held !== undefined && island !== undefined && island !== held
        ? held.id
        : null;
    this.selectedIslandId = island?.id ?? null;
    return island;
  }

  /// The Land/Sea Answer the last classify published in `$78A6`, which the leave check and the
  /// next frame's draw read: on a switch frame, measured from the old island (#1295).
  private publishedLandSea(): LandSea {
    return classifyPosition(
      this.surface,
      this.pose.position,
      this.selectedIsland(),
      this.surface.islands.find(i => i.id === this.switchedFrom)
    ).kind;
  }

  /// `$05A6EC`: fire the first location-trigger entry that names the cell, the region and the
  /// Floor the eye now stands in, through the launcher the pickups and landings use.
  private walkLocationTable(): void {
    const index = this.regionIndex;
    const region =
      index === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[index];
    const island = this.selectedIsland();
    if (index === null || region === undefined || island === undefined) {
      return;
    }
    const cell = islandLocalCell(this.pose.position, this.surface.grid, island);
    const trigger = locationTrigger(island.locationTable, {
      cell: cell.x + 16 * cell.z,
      floor: this.floor,
      region: index + 1,
      regionFlags: region.flags
    });
    if (trigger !== null) {
      const transition = fireTrigger(this.script, trigger, this.scriptRules);
      this.script = transition.state;
      this.effects.push(...transition.effects);
    }
  }

  /// Reads ahead the structures `ground`'s Floors bind, so a Floor change finds them in hand. No
  /// Floor structure is a placed Model, so neither the Body's waves nor Atlas Travel read them.
  private readFloors(ground: ErisPlacement): void {
    void this.content.models.prefetch(
      floorsOf(ground, this.content.models).map(floorModelId)
    );
  }

  /// Whether a structure's Floor Table binds `floor`.
  private floorBound(ground: ErisPlacement, floor: number): boolean {
    return floorsOf(ground, this.content.models).some(
      entry => entry.level === floor
    );
  }

  /// The surface's own placement of the bound structure, as it stands on Floor 0.
  private groundPlacement(): ErisPlacement | undefined {
    const bound = this.boundPlacement;
    return bound === null
      ? undefined
      : placementById(this.surface, bound.id, bound.position);
  }

  /// A slot's Base Price in hundredths, or null where its record has no price header.
  private basePriceOf = (slot: number): number | null => {
    const model = this.instanceFor(`object-slot-${slot}`)?.model;
    return (
      modelSummaryById(this.content.catalogue, model ?? undefined)?.basePrice ??
      null
    );
  };

  /// The rates a structure placement trades at, where its ground floor is the trading structure.
  private tradingRatesOf(placementId: string | undefined) {
    return placementId === undefined
      ? null
      : (this.instanceFor(placementId)?.tradingPost ?? null);
  }

  /// `$054CDE` and the scan `$054F18`-`$054F76`, when the cell's ground floor is a Trading Post:
  /// install its rates and offer the highest resident slot standing in its trading room. A bind
  /// anywhere else leaves the words alone.
  private bindTradingPostHere(
    placement: ErisPlacement | undefined = this.groundPlacement()
  ): void {
    const rates = this.tradingRatesOf(placement?.id);
    if (placement === undefined || rates === null) {
      return;
    }
    let stock = 0;
    for (let slot = 255; slot > 0 && stock === 0; slot -= 1) {
      const residence = this.residenceFor(`object-slot-${slot}`);
      if (
        residence?.kind === 'structure' &&
        residence.parent === placement.id &&
        residence.level === 0 &&
        residence.insertionGroup === TRADING_ROOM_GROUP
      ) {
        stock = slot;
      }
    }
    this.tradingPost = bindTradingPost(rates, stock, this.basePriceOf);
  }

  /// Whether the player stands on foot in a Trading Post's trading room: region 9 of the post's
  /// ground floor (`$7AFC` = 9 in structure `$52`).
  private tradingRoomHere(): boolean {
    return (
      this.occupied === null &&
      this.floor === 0 &&
      this.regionIndex === TRADING_ROOM_GROUP - 1 &&
      this.tradingRatesOf(this.boundPlacement?.id) !== null
    );
  }

  /// `$04E05A` in the trading room: quote the Carried Stack's head.
  /// `$04E072` reads the head byte without testing the count, so with empty hands the quote
  /// prices the Stale Head.
  private quoteInTradingRoom(): void {
    this.tradingPost = quoteHead(
      this.tradingPost,
      this.stackBytes[0]!,
      this.basePriceOf
    );
  }

  /// `$04DCE4`, and `$054266`-`$054282` first for the BRIEFCASE: a Take or a gift puts the
  /// object at the head of the Carried Stack's bytes.
  private takeIntoStackBytes(instance: string): void {
    const count = this.carried.length;
    this.stackBytes =
      instance === 'object-slot-108' && this.briefcaseStore.length > 0
        ? takeBriefcaseIntoStack(
            this.stackBytes,
            count,
            this.briefcaseStore.length
          )
        : takeIntoStack(this.stackBytes, count, this.slotOf(instance));
  }

  /// `$05A3B0`: the region scanner quotes on entering the trading room and calls `$054F52` on
  /// leaving it.
  private noticeTradingRoom(): void {
    const inRoom = this.tradingRoomHere();
    if (inRoom === this.inTradingRoom) {
      return;
    }
    this.inTradingRoom = inRoom;
    if (inRoom) {
      this.quoteInTradingRoom();
    } else {
      this.tradingPost = leaveTradingRoom(this.tradingPost, this.basePriceOf);
    }
  }

  /// The bound structure's region the Pose stands in, where the Pose is in its cell's central half.
  private regionAt(pose: Pose): number | null {
    const placement = this.boundPlacement;
    return placement !== null &&
      insideCentralCellHalf(pose.position, this.surface.grid)
      ? structureRegionAt(placement, pose, this.negateModelZ, this.latchFor)
      : null;
  }

  private structureSnapshot(): BoundStructureSnapshot | null {
    if (this.boundPlacement === null) {
      return null;
    }
    return {
      attachments: [...this.attachments].map(
        ([slot, { latch, openUnits }]) => ({ latch, openUnits, slot })
      ),
      doorway: this.doorway,
      floor: this.floor,
      instanceId: this.boundPlacement.id,
      regionIndex: this.regionIndex,
      ride: this.ride
    };
  }

  /// The surface as the renderer draws it: the bound structure on its Floor, at that Floor's
  /// height. The same object comes back until the surface or the binding changes, so a frame
  /// does not rebuild it.
  ///
  /// The game draws a bound structure from the structure-local eye (`$79A8`/`$79AC`/`$79B0`,
  /// read at `$05A756` and `$053FB4`), and every write of the local eye height makes it 63
  /// (`$055948` on foot, `$055BA6` on arrival at a Floor). The eye stands at Floor × storey
  /// + 63, so the structure is drawn Floor × storey above its placement (#487).
  private publishedSurface(): ErisSurface {
    const bound = this.boundPlacement;
    if (bound === null || this.floor === 0) {
      return this.surface;
    }
    if (
      this.floorSurface?.bound !== bound ||
      this.floorSurface.under !== this.surface
    ) {
      const storey = this.content.models.peek(bound.modelId)?.storeyHeight;
      const drawn =
        storey === undefined
          ? bound
          : {
              ...bound,
              position: {
                ...bound.position,
                y: bound.position.y + this.floor * storey
              }
            };
      this.floorSurface = {
        bound,
        surface: {
          ...this.surface,
          placements: this.surface.placements.map(placement =>
            placement.id === bound.id ? drawn : placement
          )
        },
        under: this.surface
      };
    }
    return this.floorSurface.surface;
  }

  /// Where `instanceId` resides. A surface residence on the Body in hand is read in the Pose
  /// frame (ADR 0095), whether it came from the Catalogue or a Save made before the frame.
  private residenceFor(instanceId: string): Residence | undefined {
    if (this.removedResidents.has(instanceId)) {
      return undefined;
    }
    const departure = this.residence.get(instanceId);
    if (departure !== undefined) {
      return this.framedResidence(departure);
    }
    if (this.briefcaseStore.includes(instanceId)) {
      return undefined;
    }
    const instance = this.instanceFor(instanceId);
    if (instance?.handling?.carried === true) {
      return {
        kind: 'carried',
        placementClass: instance.placementClass ?? 0
      };
    }
    const placed = catalogueResidence(this.content.catalogue, instanceId);
    return placed === undefined ? undefined : this.framedResidence(placed);
  }

  private framedResidence(residence: Residence): Residence {
    if (
      residence.kind !== 'surface' ||
      residence.body !== this.surface.body.id
    ) {
      return residence;
    }
    const position = inIslandFrame(residence.position, this.surface);
    return position === residence.position
      ? residence
      : { ...residence, position };
  }

  private instanceFor(instanceId: string) {
    return instanceById(this.content.catalogue, instanceId);
  }

  private worldPosition(
    instanceId: string,
    residence: Residence
  ): {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  } | null {
    if (residence.kind === 'carried' || residence.kind === 'occupied') {
      return null;
    }
    if (residence.kind === 'surface') {
      return residence.body === this.pose.body ? residence.position : null;
    }
    if (
      residence.body !== this.pose.body ||
      residence.parent !== this.boundPlacement?.id ||
      residence.level !== this.floor ||
      this.regionIndex === null
    ) {
      return null;
    }
    if (residence.level !== 0) {
      const parent = placementById(this.surface, residence.parent);
      if (
        parent === undefined ||
        floorPlacement(parent, this.content.models, residence.level)?.selection
          ?.structure !== this.boundPlacement.selection?.structure
      ) {
        return null;
      }
    }
    if (this.insertions(instanceId, residence) === 0) {
      return null;
    }
    return {
      x: this.boundPlacement.position.x + residence.position.x,
      y: this.boundPlacement.position.y + residence.position.y,
      z: this.boundPlacement.position.z + residence.position.z
    };
  }

  /// How many times the bound structure inserts this resident in the region the player is in.
  /// Zero means it is placed but not exposed here, which is not the same as unplaced.
  private insertions(instanceId: string, residence: Residence): number {
    return this.regionIndex === null
      ? 0
      : insertionsInRegion(
          this.content.catalogue,
          instanceId,
          residence,
          this.regionIndex + 1
        );
  }

  private candidates(): readonly {
    readonly id: string;
    readonly position: {
      readonly x: number;
      readonly y: number;
      readonly z: number;
    };
  }[] {
    const candidates: {
      id: string;
      position: { readonly x: number; readonly y: number; readonly z: number };
    }[] = [];
    const seen = new Set<string>();
    // Aboard, the original draws the surface scene, and selects only what it draws: the Body's
    // surface residents, never a structure's. Seated on the AUTHOR'S CHAIR it named slot 6, out
    // of reach, with the house's objects still in the room list (#1077,
    // docs/research/damocles-endgame.md, "Boarding the AUTHOR'S CHAIR, for #1047").
    const aboard = this.occupancy.kind === 'aboard';
    for (const placement of this.surface.placements) {
      if (placement.kind !== 'object' || seen.has(placement.id)) {
        continue;
      }
      const residence = this.residenceFor(placement.id);
      if (
        residence === undefined ||
        residence.kind === 'carried' ||
        residence.kind === 'occupied' ||
        (aboard && residence.kind === 'structure')
      ) {
        continue;
      }
      const position = this.worldPosition(placement.id, residence);
      if (position !== null) {
        candidates.push({ id: placement.id, position });
        seen.add(placement.id);
      }
    }
    // Authored (ADR 0055): a moving object is drawn but never selected. Whether a shot left in
    // the air by leaving the craft can be taken on foot is unrecovered.
    const pooled = new Set(
      this.poolObjects().map(([slot]) => `object-slot-${slot}`)
    );
    for (const resident of this.visibleResidents()) {
      if (
        seen.has(resident.id) ||
        pooled.has(resident.id) ||
        (aboard && this.residenceFor(resident.id)?.kind === 'structure')
      ) {
        continue;
      }
      candidates.push({ id: resident.id, position: resident.position });
      seen.add(resident.id);
    }
    return candidates;
  }

  private nearestCandidate(
    maximum: number,
    exclude?: string
  ):
    | {
        readonly distance: number;
        readonly id: string;
        readonly position: {
          readonly x: number;
          readonly y: number;
          readonly z: number;
        };
      }
    | undefined {
    let nearest:
      | {
          readonly distance: number;
          readonly id: string;
          readonly position: {
            readonly x: number;
            readonly y: number;
            readonly z: number;
          };
        }
      | undefined;
    for (const candidate of this.candidates()) {
      if (candidate.id === 'object-slot-74' || candidate.id === exclude) {
        continue;
      }
      const dx = candidate.position.x - this.pose.position.x;
      const dy = candidate.position.y - this.pose.position.y;
      const dz = candidate.position.z - this.pose.position.z;
      const distance = Math.hypot(dx, dy, dz);
      if (
        distance < maximum &&
        (nearest === undefined || distance <= nearest.distance)
      ) {
        nearest = { ...candidate, distance };
      }
    }
    return nearest;
  }

  private selection(): Selection {
    const nearest = this.nearestCandidate(512);
    return nearest === undefined
      ? { kind: 'none' }
      : {
          inRange: nearest.distance < 512,
          instance: nearest.id,
          kind: 'object'
        };
  }

  private visibleResidents(): readonly ErisPlacement[] {
    const residents: ErisPlacement[] = [];
    const region =
      this.regionIndex === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[this.regionIndex];
    // An enclosed region draws no object stream, so an object left on the surface is not seen
    // from it: a craft parked in the State Office lobby stays below Floor 10.
    const enclosed = region !== undefined && regionIsEnclosed(region);
    for (const instance of this.content.catalogue.instances) {
      const departure = this.residence.get(instance.id);
      // In VOID a carried object is drawn on its Floor of the INVENTORY or BRIEFCASE room.
      const residence = this.drawnResidence(instance.id);
      if (
        residence === undefined ||
        residence.kind === 'carried' ||
        residence.kind === 'occupied' ||
        (residence.kind === 'surface' && (departure === undefined || enclosed))
      ) {
        continue;
      }
      const position = this.worldPosition(instance.id, residence);
      if (position === null) {
        continue;
      }
      const placement = this.residentPlacement(instance, position);
      if (placement === undefined) {
        continue;
      }
      // One insertion is one drawn copy, and `worldPosition` has already refused zero.
      const copies =
        residence.kind === 'structure'
          ? this.insertions(instance.id, residence)
          : 1;
      residents.push(...Array.from({ length: copies }, () => placement));
    }
    // The moving-object pool (#581): a record stamped with the current Body is drawn where it
    // flies, as the surface residence list `$52C9C` draws it, and not from an enclosed region.
    for (const [slot, object] of this.poolObjects()) {
      if (enclosed || !poolObjectShown(object, this.selector())) {
        continue;
      }
      const instance = this.instanceFor(`object-slot-${slot}`);
      const placement =
        instance === undefined
          ? undefined
          : this.residentPlacement(instance, this.drawnPoolPosition(object));
      if (placement !== undefined) {
        residents.push(placement);
      }
    }
    return residents;
  }

  /// Where a pool object is drawn. On a Body the pool keeps `$7AB2`'s masked Body
  /// Coordinates, so the drawn copy is brought into the Pose frame (ADR 0095); the pool's own
  /// words are left as the simulation holds them.
  private drawnPoolPosition(object: PoolObject): Vector3 {
    const position = {
      x: object.position[0],
      y: object.position[1] | 0,
      z: object.position[2]
    };
    return this.space === null
      ? inIslandFrame(position, this.surface)
      : position;
  }

  private poolObjects(): readonly (readonly [number, PoolObject])[] {
    const pool = this.pool;
    return pool === null
      ? []
      : [
          [8, pool.shot],
          [11, pool.ship],
          [15, pool.shipShot]
        ];
  }

  /// A resident drawn at `position` in its Model's own form, once the Model is in hand.
  private residentPlacement(
    instance: NonNullable<ReturnType<DamoclesSession['instanceFor']>>,
    position: Vector3
  ): ErisPlacement | undefined {
    const modelId = this.modelIdOf(instance.id, instance.model);
    const model = this.content.models.peek(modelId);
    if (model === undefined) {
      // Drawn once its file lands: residents are recomputed every snapshot.
      void this.content.models.prefetch([modelId]);
      return undefined;
    }
    const form =
      model.variants.find(variant => variant.id === model.id) ??
      model.variants[0];
    const base = this.surface.placements.find(
      placement => placement.id === instance.id
    );
    const forms =
      form === undefined || model.kind !== 'object'
        ? undefined
        : placementForms(model, form.id, residentSlot(instance.id));
    return {
      ...(forms === undefined ? {} : { forms }),
      ...(model.kind === 'object' ? { reach: objectReach(model) } : {}),
      faceCount: form?.mesh.faces.length ?? 0,
      // A structure resident has no surface placement; it turns by its own instance angle
      // byte in the parent's frame, which structures never rotate (#361).
      heading:
        this.angleBytes.has(instance.id) || base === undefined
          ? placementHeading(
              model,
              this.angleBytes.get(instance.id) ??
                instance.placement?.heading ??
                null
            )
          : base.heading,
      id: instance.id,
      keyBase: instance.keyBase,
      kind: model.kind,
      mesh: form?.mesh,
      modelId: model.id,
      name: model.name,
      position,
      status: model.status
    };
  }

  private inventoryLabel(): string {
    const head = this.carried[0];
    if (head === undefined) {
      return this.scrollCounter > 0
        ? ''.padEnd(Math.max(0, this.scrollCounter), ' ')
        : 'EMPTY';
    }
    const instance = instanceById(this.content.catalogue, head);
    const modelId =
      instance === undefined ? undefined : this.modelIdOf(head, instance.model);
    const label = inventorySourceLabel(this.content.catalogue, head, modelId);
    if (this.scrollCounter < 0) {
      return label.slice(0, 16 + this.scrollCounter);
    }
    return modelSummaryById(this.content.catalogue, modelId)?.name ?? head;
  }

  /// The model an object's entry holds: EXPLOSIVE-ARMED! for an EXPLOSIVE `*` armed (#650).
  private modelIdOf(instanceId: string, model: string): string {
    return this.armedModels.has(this.slotOf(instanceId))
      ? ARMED_EXPLOSIVE_MODEL
      : model;
  }

  /// The Catalogue's name for the Body underfoot, falling back to its id so a Body the
  /// Catalogue does not name still reads as something a player can act on.
  private bodyName(): string {
    // `$050FF8`: the death loop names the Body by the selector it writes, VOID's.
    const id = this.screen().dead
      ? `body-${(this.encounterProgram?.constants.deathSelector ?? 0) / 4}`
      : this.pose.body;
    return this.nameOf(id);
  }

  private nameOf(id: string): string {
    const body = this.content.catalogue.bodies.find(item => item.id === id);
    return (body?.name ?? this.pose.body).toUpperCase();
  }

  /// The panel's location field. `$04DBFA`: while `$7882` names a Transporter, off space, it
  /// is drawn with selector `$78`, VOID, instead of the Body (#998). Only the field: the
  /// console and the Save slots still name the Body.
  private locationName(): string {
    return this.standingIn !== 0 && this.space === null && !this.screen().dead
      ? this.nameOf(VOID_BODY)
      : this.bodyName();
  }

  /// What the VBL handler adds to the current Body's rotation accumulator.
  private rotationRate(): number {
    return this.rateOf(turnBodyOf(this.pose.body));
  }

  /// `$04D616` fills `$835C` with `$82DC` shifted right by the level, and the Catalogue holds it
  /// at level 6, so a higher level shifts that further. `asr` composes, so this is exact.
  private rateOf(bodyId: string): number {
    const rate =
      this.content.catalogue.bodies.find(item => item.id === bodyId)
        ?.bodySurface?.rotationRate ?? 0;
    return Math.floor(rate / 2 ** (this.clockLevel - NEW_GAME_CLOCK_LEVEL));
  }

  /// The terminator for the Pose, against the sub-stellar longitude the last landing wrote, or
  /// else the one the Body's arrival Poses captured, or else `$04EA02`'s from the Body's place,
  /// which every capture's but the moving comet's matches (#567).
  private solarLongitude(): number | undefined {
    return (
      this.subStellar ??
      this.content.poses.poses.find(pose => pose.body === this.pose.body)
        ?.subStellarLongitude ??
      this.derivedSubStellar()
    );
  }

  private daylight(): boolean {
    const longitude = this.solarLongitude();
    return (
      longitude !== undefined &&
      inDaylight(longitude, this.bodyTurn, this.pose.position)
    );
  }

  private derivedSubStellar(): number | undefined {
    const body = this.catalogueBody();
    return this.craftProgram === null || body === undefined
      ? undefined
      : subStellarLongitude(this.craftProgram.arithmetic, body);
  }

  /// The local solar reading at the observer, or no reading in System space.
  bodyTime(): number | null {
    const subStellar = this.solarLongitude();
    if (this.space !== null || subStellar === undefined) {
      return null;
    }
    const { latitude, longitude } = continuousSkyAngles(
      this.bodyTurn,
      this.pose.position
    );
    return bodyTime(longitude, latitude, subStellar);
  }

  /// The observer's local Body Days, from the unwrapped accumulator and longitude, or none in
  /// System space. Weather picks one state per whole day (ADR 0090); the count repeats every
  /// 64 turns, as the accumulator wraps.
  bodyDays(): number | null {
    const subStellar = this.solarLongitude();
    if (this.space !== null || subStellar === undefined) {
      return null;
    }
    const steps = continuousBodySteps(this.pose.position);
    return bodyDays(steps.x + this.bodyTurn / 0x1_00_00, steps.z, subStellar);
  }

  /// A development action: choose an attainable turn on the shared integer VBL clock.
  /// Elapsed, scripts and the Impact Clock stay put. Other Bodies' turns are derived through
  /// turnOnClock from this one, so choosing its rate's congruence keeps them together.
  setBodyTime(secondsOfDay: number): void {
    const subStellar = this.solarLongitude();
    if (this.space !== null || subStellar === undefined) {
      throw new Error('time needs a Body underfoot');
    }
    const rate = this.rotationRate();
    if (rate === 0) {
      throw new Error('time needs a Body that turns');
    }
    const { latitude } = continuousSkyAngles(this.bodyTurn, this.pose.position);
    const longitude = longitudeAtBodyTime(secondsOfDay, latitude, subStellar);
    const target =
      wrapBodyLongitude(longitude - this.pose.position.x / 0x4_00_00) *
      0x1_00_00;
    const index = Number(this.pose.body.slice(5));
    const start = this.bodyTurnOrigins?.[index] ?? this.catalogueBody()!.turn;
    // gcd(rate, 2^32) is its lowest set bit. Round up so formatting reads the requested
    // second instead of the preceding one. The full longword is still a clock solution.
    const stride = rate & -rate;
    this.bodyTurn =
      (start + Math.ceil((target - start) / stride) * stride) >>> 0;
  }

  private capacity(): number {
    return this.carried.includes('object-slot-108') ? 20 : 10;
  }

  private liveCarriedInstance(instanceId: string): boolean {
    // A flag a script set holds until a take or a drop of the object writes it again.
    if (this.script.carried.includes(this.slotOf(instanceId))) {
      return true;
    }
    const departure = this.residence.get(instanceId);
    if (departure !== undefined) {
      return departure.kind === 'carried';
    }
    if (this.briefcaseStore.includes(instanceId)) {
      return true;
    }
    return this.instanceFor(instanceId)?.handling?.carried === true;
  }

  private liveCarriedSlot(slot: number): boolean {
    return this.liveCarriedInstance(`object-slot-${slot}`);
  }

  /// Bit 7 of the handling byte at `$6FAA + 4 * slot`, for the renderer: the font-4 wall text
  /// fallback at `$054016` reads it for slots 49 and 91.
  carriesSlot(slot: number): boolean {
    return this.liveCarriedSlot(slot);
  }

  /// `$05AA82..$05AA98`: an `$F0` Entrance Attachment inside its Proximity Box opens only
  /// while the matching door key is in the Carried Stack.
  ///
  /// The live condition word's low byte at `$5A43 + slot` is the key, written by `$059FA6` as
  /// the control's low nybble plus the cell's `$7AFB` base — which is the key object's own
  /// slot, and its printed letter less `$23`. A zero low byte, which is every non-`$F0`
  /// attachment and every `$F0` attachment in a cell that installs no base, opens on
  /// proximity alone. Otherwise `$05AA90` tests `$6FAA + 4 * slot`, whose bit 7 the Take at
  /// `$0542A4` sets and the Drop at `$04CAF0` clears. Bit clear raises `$5A9DA`, which
  /// `$0595A4` shows as system string 0, LOCKED.
  private attachmentKeyHeld(
    placement: ErisPlacement,
    attachment: EntranceAttachment
  ): boolean {
    const key = this.attachmentKey(placement, attachment);
    return key === null || this.liveCarriedSlot(key);
  }

  /// The key byte `$5A43 + slot` of a door, as the object slot of its key, or null for 0. The
  /// door builder `$059E9E` leaves it 0 where the damage table holds a door entry for the
  /// bound group, the Floor and the attachment slot (#650).
  private attachmentKey(
    placement: ErisPlacement,
    attachment: EntranceAttachment
  ): number | null {
    if (attachment.keyIndex === undefined || placement.keyBase === null) {
      return null;
    }
    const group =
      nearestIsland(this.surface, placement.position)?.structureGroup ?? 0;
    return doorUnkeyed(this.structureDamage, group, this.floor, attachment.slot)
      ? null
      : placement.keyBase + attachment.keyIndex;
  }

  /// `$05A928`'s tail: the first attachment from `$3FC` down with a key byte whose Proximity Box
  /// holds the player, into `$7A56` (its slot) and `$7A58` (its key), or none.
  private doorAround(): BlastDoor | null {
    const placement = this.boundPlacement;
    if (placement?.selection === undefined) {
      return null;
    }
    const local = structureLocalPosition(
      placement,
      this.pose.position,
      this.negateModelZ
    );
    for (const attachment of [
      ...placement.selection.structure.attachments
    ].sort((a, b) => b.slot - a.slot)) {
      const key = this.attachmentKey(placement, attachment);
      if (key !== null && insideLocalBox(local, attachment.proximityBox)) {
        return { key, level: this.floor, slot: attachment.slot };
      }
    }
    return null;
  }

  /// `$05481A`: a system message is dropped only while the display gate `$7BA0` is up, which is
  /// while a message presents. A script waiting between its lines does not hold the gate, so
  /// the message goes ahead of its next line (#628).
  private presentSystem(id: SystemMessageId): void {
    if (this.script.message === null) {
      const transition = presentSystemMessage(
        this.script,
        id,
        this.scriptRules
      );
      this.script = transition.state;
      this.effects.push(...transition.effects);
    }
  }

  get snapshot(): DamoclesSnapshot {
    const island = this.selectedIsland();
    return {
      balance: this.script.balance,
      blastCentre: this.blastCentre,
      bodyName: this.bodyName(),
      bodyTurn: this.bodyTurn,
      briefcaseStore: [...this.briefcaseStore],
      capacity: this.capacity(),
      carried: [...this.carried],
      cell: cellOf(this.pose.position, this.surface.grid),
      centreBox: this.centreBox(),
      computer: this.computer,
      craft:
        this.craft === null
          ? null
          : {
              contact: this.craft.contact,
              held: this.craftHeld,
              panelSpeed: this.craft.panelSpeed,
              slot: this.craftSlot,
              space: this.spaceSnapshot(),
              speed: this.craft.speed,
              swing: this.craft.swing,
              throttle: this.craft.throttle
            },
      daylight: this.daylight(),
      debrisPasses: this.debrisPasses,
      destroyedBodies: [...this.destroyedBodies],
      display: this.script.display,
      displayCells: displayCells(
        this.script.display,
        this.script.display.kind === 'scrolling'
          ? this.scriptRules.messageText(this.script.display.id)
          : this.script.display.cells
      ),
      drift: this.drift,
      elapsed: this.elapsed,
      encounter: this.script.encounter,
      formClock: this.formClock,
      frameAccumulator: this.frameAccumulator,
      geigerRate: this.geigerRate,
      hazard: {
        gauges: this.gauges,
        reading: this.reading,
        state: this.hazard,
        warning: this.warning
      },
      headCommands: this.headCommands,
      impact: this.impact(),
      impactPassed: this.impactPassed,
      inventoryLabel: this.inventoryLabel(),
      island: island ?? null,
      islandCell:
        island === undefined
          ? cellOf(this.pose.position, this.surface.grid)
          : islandLocalCell(this.pose.position, this.surface.grid, island),
      landSea: this.publishedLandSea(),
      locationName: this.locationName(),
      message: this.script.message,
      occupancy: this.occupancy,
      panelMask: this.panelMask,
      pose: this.pose,
      quote: this.tradingPost.quote,
      removedResidents: [...this.removedResidents],
      residence: [...this.residence].map(([instance, residence]) => ({
        instance,
        residence
      })),
      residents: this.visibleResidents(),
      safeGate: this.safeGate,
      screen: this.screen(),
      scrollCounter: this.scrollCounter,
      selection: this.selection(),
      structure: this.structureSnapshot(),
      structureDamage: this.structureDamage,
      surface: withFieldAt(this.publishedSurface(), this.pose.position),
      switches: this.switches,
      timedDetonator: this.timedDetonator,
      unravelCursor: this.unravelCursor,
      unravelling: this.unravelling(),
      viewExponent: this.viewExponent
    };
  }

  /// The impact clock in level-6 seconds, which `impactTime` reads. At level 6 it is `elapsed`;
  /// at level 8 it runs at a quarter of Session time from where MORE TIME left it.
  private clock(): number {
    const anchor = this.clockAnchor;
    return anchor === null
      ? this.elapsed
      : anchor.clock +
          (this.elapsed - anchor.elapsed) /
            2 ** (this.clockLevel - NEW_GAME_CLOCK_LEVEL);
  }

  private impact(): ImpactTime {
    return impactTime(this.clock(), this.content.doc.time);
  }

  /// Set the signed Impact Clock directly, retaining the current MORE TIME rate.
  /// After-impact settings latch the waypoint without replaying past consequences. A
  /// countdown left before zero reaches tickImpact through ordinary Session advancement.
  setImpactTime(seconds: number): void {
    const time = this.content.doc.time;
    this.clockAnchor = {
      clock:
        ((seconds + time.impactDeadlineSeconds) * time.impactVblsPerSecond) /
        time.vblHertz,
      elapsed: this.elapsed
    };
    this.impactPassed = seconds >= 0;
  }

  timeRate(): number {
    return 2 ** (NEW_GAME_CLOCK_LEVEL - this.clockLevel);
  }

  /// A Shell Console adjustment to the recovered rate level, preserving the Impact Clock's
  /// instant and every Body's current turn. MORE TIME and the AUTHORS COMPUTER retain their
  /// recovered counter adjustment. The new rotation origins keep all Bodies on one VBL clock
  /// at the changed rates, including after travel and Save restoration.
  setTimeRate(multiplier: number): void {
    const level = clockLevelAtRate(multiplier);
    if (level === this.clockLevel) {
      return;
    }
    this.rebaseBodyTurns();
    this.clockAnchor = { clock: this.clock(), elapsed: this.elapsed };
    this.clockLevel = level;
  }

  private rebaseBodyTurns(): void {
    const from = Number(turnBodyOf(this.pose.body).slice(5));
    this.bodyTurnOrigins = this.content.catalogue.craft!.bodies.map(
      (_, index) => (index === from ? this.bodyTurn : this.turnOf(index))
    );
  }

  /// `$04D616`: the level sets the second's length `$7878` = `$19 << level` and the Body
  /// rotation rates. The counter `$787A`, what is left of the current second, is shifted one bit
  /// toward the new level however far it moves, so from 6 to 8 the second in progress has half
  /// its old share left of a second four times as long.
  private setClockLevel(level: number): void {
    const old = this.clockLevel;
    if (level === old) {
      return;
    }
    if (this.bodyTurnOrigins !== null) {
      this.rebaseBodyTurns();
    }
    const spent = this.clock() + 1e-9;
    const whole = Math.floor(spent);
    const left = (1 - (spent - whole)) * (level > old ? 2 : 0.5);
    this.clockAnchor = {
      clock: whole + 1 - left / 2 ** (level - old),
      elapsed: this.elapsed
    };
    this.clockLevel = level;
  }

  /// `$04D7F0`, the BOOK's page action, which the dispatch head takes once the body a Read of
  /// the BOOK queued it behind has presented. The word is cleared first, and nothing happens if
  /// the MAGIC CRYSTAL is no longer carried. The page is `$7857`, sign-extended, so only 1 to 8
  /// act; the TITLE, index 0, has none.
  private grantWish(): void {
    this.script = { ...this.script, wish: false };
    if (!this.liveCarriedSlot(MAGIC_CRYSTAL_SLOT)) {
      return;
    }
    const index = this.headCommands.lastRead?.index ?? 0;
    const page = (index << 24) >> 24;
    // Pages 3 and 5 return first, keeping the crystal, once either Body is gone or the drift is
    // armed.
    const ending =
      !this.destroyedBodies.includes(ERIS_BODY) &&
      !this.destroyedBodies.includes(DAMOCLES_BODY) &&
      this.drift === null;
    switch (page) {
      case 1:
        // `$04D838`: the crystal first, so the gift always has room, then the take path.
        this.takeAway(MAGIC_CRYSTAL_SLOT);
        this.gift(CHEESE_SANDWICH_SLOT);
        this.armWishSound('spell');
        this.fireEnding(21);
        return;
      case 2:
        this.wish(22);
        return;
      case 3:
        if (!ending) {
          return;
        }
        // `$04D87E`: the marker itself, so the dispatcher's own `$12` never fires.
        this.destroyBody(DAMOCLES_BODY);
        this.wish(23);
        return;
      case 4:
        this.setClockLevel(MORE_TIME_CLOCK_LEVEL);
        this.wish(21);
        return;
      case 5:
        if (!ending) {
          return;
        }
        this.drift = WISH_DRIFT;
        this.wish(60);
        return;
      case 6:
        this.paletteMask = COLOURFUL_MASK;
        this.wish(21);
        return;
      case 7:
        this.wish(24);
        return;
      case 8:
        // `$04D8D0`: the refusal, then the crystal, and the bump in place of the spell.
        this.fireEnding(25);
        this.takeAway(MAGIC_CRYSTAL_SLOT);
        this.armWishSound('bump');
        return;
      default:
        return;
    }
  }

  /// `$04D8F0`, the tail most pages share: the trigger, the crystal, the spell.
  private wish(trigger: number): void {
    this.fireEnding(trigger);
    this.takeAway(MAGIC_CRYSTAL_SLOT);
    this.armWishSound('spell');
  }

  /// `$054770`, which queues an ending behind a running script. A player the page itself has
  /// killed reads nothing more, as at zero on the clock.
  private fireEnding(trigger: number): void {
    if (this.death !== null) {
      return;
    }
    const transition = fireTrigger(this.script, trigger, this.scriptRules);
    this.script = transition.state;
    this.effects.push(...transition.effects);
  }

  /// `$7A78` = 3 and the effect vector written directly, with no `$054848` guard.
  private armWishSound(cue: 'bump' | 'spell'): void {
    this.effects.push({ cue, type: 'sound-request' });
  }

  /// `$04CAF4`: the carried flag, Association B and the byte before the record are cleared and
  /// the slot leaves the Carried Stack. The object is nowhere afterwards, as a resident the
  /// marker removed is.
  private takeAway(slot: number): void {
    const instance = `object-slot-${slot}`;
    this.stackBytes = removeFromStack(
      this.stackBytes,
      this.carried.length,
      slot
    );
    this.carried = this.carried.filter(item => item !== instance);
    this.residence.delete(instance);
    this.removedResidents.add(instance);
    this.script = settleCarried(this.script, slot);
  }

  /// `$0541E0`: into the take path at `$054240`, past every test of reach, support and the
  /// scroll. A full Carried Stack refuses silently. The port leaves an object already carried
  /// where it is rather than stacking it twice.
  private gift(slot: number): void {
    const instance = `object-slot-${slot}`;
    if (
      this.carried.length === this.capacity() ||
      this.carried.includes(instance) ||
      this.briefcaseStore.includes(instance)
    ) {
      return;
    }
    this.removedResidents.delete(instance);
    this.takeIntoStackBytes(instance);
    this.carried = [instance, ...this.carried];
    this.residence.set(instance, {
      kind: 'carried',
      placementClass: this.instanceFor(instance)?.placementClass ?? 0
    });
    this.script = settleCarried(this.script, slot);
    this.scrollCounter = -16;
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'take', type: 'sound-request' });
    }
  }

  /// `$7A90` = 14: seated on the AUTHOR'S CHAIR, which is what `$04D268` asks before the
  /// computer opens. After that its keys work anywhere until it is dropped.
  private seatedAtComputer(): boolean {
    return this.occupied === AUTHORS_CHAIR;
  }

  /// `$04D4D0`, `+`, `-` and `*` on the open computer. `+` and `-` step the value, save it,
  /// apply it and click, even where the clamp left it where it was. `*` acts in option 4 alone,
  /// destroying Body number value through the dispatcher, with no click.
  private computerKey(key: '*' | '+' | '-'): 'computed' | 'ignored' {
    if (key === '*') {
      if (this.computer.option !== DESTROY_OPTION) {
        return 'ignored';
      }
      this.dispatchDestruction(`body-${optionValue(this.computer)}`);
      return 'computed';
    }
    this.computer = stepOption(this.computer, key === '+' ? 1 : -1);
    this.applyOption();
    this.click();
    return 'computed';
  }

  /// A keypad digit, `$67`–`$70` through `$04D3AE` (#628, #635). On the computer's panel 0 to 4
  /// select its option and click, and a higher digit does nothing. On the TIMED DETONATOR's any
  /// digit sets the charge `$7866` (`$04D6BC`), until an EXPLOSIVE is armed.
  keypadDigit(digit: number): { readonly kind: 'computed' | 'ignored' } {
    if (
      this.death !== null ||
      this.headCommands.box.steps !== 0 ||
      !Number.isInteger(digit) ||
      digit < 0 ||
      digit > 9
    ) {
      return { kind: 'ignored' };
    }
    if (this.headCommands.open?.slot === TIMED_DETONATOR_SLOT) {
      if (this.timedDetonator.armed) {
        return { kind: 'ignored' };
      }
      this.timedDetonator = { ...this.timedDetonator, charge: digit };
      this.click();
      return { kind: 'computed' };
    }
    if (this.headCommands.open?.slot !== AUTHORS_COMPUTER_SLOT) {
      return { kind: 'ignored' };
    }
    const selected = selectOption(this.computer, digit);
    if (selected === null) {
      return { kind: 'ignored' };
    }
    this.computer = selected;
    this.click();
    return { kind: 'computed' };
  }

  /// `$04D69C`: until an EXPLOSIVE is armed, `+` and `-` step the fuse `$786A` and click. Once
  /// one is armed, only `*` acts.
  private timedDetonatorKey(key: '*' | '+' | '-'): 'computed' | 'ignored' {
    const detonator = this.timedDetonator;
    if (key === '*') {
      return this.armExplosive();
    }
    if (detonator.armed) {
      return 'ignored';
    }
    this.timedDetonator = { ...detonator, fuse: stepFuse(detonator.fuse, key) };
    this.click();
    return 'computed';
  }

  /// `$04D6F4`: `*` arms the EXPLOSIVE at the head of the Carried Stack, with the deadline
  /// `$7868` = the clock's second + the fuse, or disarms it if it is the one armed. While the
  /// inventory label scrolls (`$04DDD0`), on any other head, and on another EXPLOSIVE while one
  /// is armed, it presents system string 13 instead.
  private armExplosive(): 'computed' | 'ignored' {
    const detonator = this.timedDetonator;
    const head = this.carried[0];
    const slot = head === undefined ? null : this.slotOf(head);
    if (
      this.scrollCounter !== 0 ||
      !isExplosiveSlot(slot) ||
      (detonator.armed && slot !== detonator.slot)
    ) {
      this.presentSystem('system-string-13');
      return 'ignored';
    }
    this.click();
    // `$4BD10` + `$400` or + `$404`: the EXPLOSIVE's model entry becomes model 256 or 257.
    if (detonator.armed) {
      this.armedModels.delete(slot);
    } else {
      this.armedModels.add(slot);
    }
    this.timedDetonator = detonator.armed
      ? { ...detonator, armed: false }
      : {
          ...detonator,
          armed: true,
          deadline: (this.clockSecond() + detonator.fuse) & 0xff_ff,
          slot
        };
    return 'computed';
  }

  /// `$793E`, the Impact Clock's whole second, which the fuse counts against.
  private clockSecond(): number {
    return Math.floor(this.clock() + 1e-9);
  }

  /// `$05221A` → `$04DACC`, while an EXPLOSIVE is armed: `$786A` holds the seconds left. At 0 the
  /// EXPLOSIVE is disarmed, the blast sound starts (`$04DADE`), and `$7834` = −1 hands the blast
  /// to the next main-loop pass.
  private tickCountdown(): void {
    const detonator = this.timedDetonator;
    if (!detonator.armed) {
      return;
    }
    // `$04DAD0`: a word subtraction, tested signed.
    const left =
      (((detonator.deadline - this.clockSecond()) & 0xff_ff) << 16) >> 16;
    if (left > 0) {
      if (left !== detonator.fuse) {
        this.timedDetonator = { ...detonator, fuse: left };
      }
      return;
    }
    this.timedDetonator = { ...detonator, armed: false, fuse: 0 };
    this.effects.push({ cue: 'blast', type: 'sound-request' });
    this.debrisPasses = BLAST_PENDING;
  }

  /// `$058FB0`: object slot 29 stands in for the player each pass. It takes the Pose, one eye
  /// height of `$3F` lower, the player's Body (none in space), and as its region the byte a
  /// Drop would write: the region on foot inside a structure, and otherwise 0. Its cell byte is
  /// the current cell `$7B5D`, which `$059000` copies (#649).
  private playerProxy(): BlastTarget {
    const index = this.regionIndex;
    const region =
      index === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[index];
    const indoors =
      this.occupied === null &&
      index !== null &&
      region !== undefined &&
      (region.flags & 0x40_00) === 0;
    return {
      body: this.space === null ? this.pose.body : null,
      cell:
        this.space === null
          ? this.cellByte(
              this.pose.body,
              this.pose.position,
              this.selectedIsland()
            )
          : 0,
      position: {
        x: this.pose.position.x,
        y: this.pose.position.y - 0x3f,
        z: this.pose.position.z
      },
      region: indoors ? index + 1 : 0
    };
  }

  /// `$05A928`: whether the blast will test residents inside a structure by cell. `region` is
  /// the Association B region byte the Drop, or the player proxy, carries.
  private regionBlastHere(region: number): boolean {
    return regionBlastFor(
      this.timedDetonator.charge,
      region,
      extentGap(this.pose.position, this.boundPlacement)
    );
  }

  /// The Association B cell byte `$73AB` of a place on a Body: its island's local cell, X plus
  /// 16 × Z, as a Drop copies `$7B5D`. A structure resident takes its structure's cell.
  /// The player's own cell is counted from the Selected Island, passed as `island`.
  private cellByte(
    bodyId: string,
    position: Vector3,
    held?: ErisIsland
  ): number {
    const surface = this.surfaceFor(bodyId);
    const island = held ?? nearestIsland(surface, position);
    if (island === undefined) {
      return -1;
    }
    const cell = islandLocalCell(position, surface.grid, island);
    return (cell.x + 16 * cell.z) & 0xff;
  }

  /// The structure byte `$6FA9` a Drop copies from `$794F`: the group of the island the place
  /// lies on, 0 where it lies on none.
  private structureByte(bodyId: string, position: Vector3): number {
    return (
      nearestIsland(this.surfaceFor(bodyId), position)?.structureGroup ?? 0
    );
  }

  /// What the blast tests of a placed object, or undefined where it is not placed.
  private blastTarget(id: string): BlastTarget | undefined {
    const placed = this.residenceFor(id);
    if (placed?.kind === 'surface') {
      return {
        body: placed.body,
        cell: this.cellByte(placed.body, placed.position),
        position: placed.position,
        region: 0
      };
    }
    if (placed?.kind !== 'structure') {
      return undefined;
    }
    const parent = this.residenceFor(placed.parent);
    if (parent?.kind !== 'surface') {
      return undefined;
    }
    return {
      body: placed.body,
      cell: this.cellByte(parent.body, parent.position),
      position: {
        x: parent.position.x + placed.position.x,
        y: parent.position.y + placed.position.y,
        z: parent.position.z + placed.position.z
      },
      region: placed.insertionGroup
    };
  }

  /// `$04CB60`, from the main-loop pass after the deadline: the armed EXPLOSIVE goes off.
  ///
  /// Carried, it leaves the Carried Stack, `$7A5A` is taken where the player stands, string 34
  /// is asked for, and the blast goes off at the player proxy, which it takes out of the test,
  /// so the player dies. Placed, it goes off where it lies (`$04CBDA`): the blast centre (slot
  /// 74) takes its place, it is cleared, and `$04CA20` clears what the blast reaches. At charge
  /// 9 with seven more EXPLOSIVEs cleared, the dispatcher destroys the Body instead (`$04CAD2`),
  /// with no spray and no death test. Otherwise the spray starts, and a player the blast caught
  /// dies with string 35 (`$04CBAE`).
  private detonate(): void {
    this.debrisPasses = 0;
    const { charge, slot } = this.timedDetonator;
    if (slot === null) {
      return;
    }
    const source = `object-slot-${slot}`;
    const player = this.playerProxy();
    let blast: ExplosiveBlast | null = null;
    // `$04CC16` clears the proxy a carried EXPLOSIVE goes off at, so `$7A7A` reads 0.
    const atPlayer = this.carried.includes(source);
    if (atPlayer) {
      this.takeAway(slot);
      this.timedDetonator = {
        ...this.timedDetonator,
        door: this.doorAround(),
        regionBlast: this.regionBlastHere(player.region)
      };
      this.effects.push({ cue: 'blown-up', type: 'sound-request' });
      this.presentSystem('system-string-34');
      blast =
        player.body === null ? null : { ...player, body: player.body, source };
    } else {
      const target = this.blastTarget(source);
      if (target !== undefined && target.body !== null) {
        this.residence.delete(source);
        this.removedResidents.add(source);
        blast = { ...target, body: target.body, source };
      }
    }
    // An EXPLOSIVE nowhere in play, packed in the briefcase or removed already, reaches nothing.
    let caught = atPlayer;
    if (blast !== null) {
      this.blastCentre = { body: blast.body, ...blast.position };
      // `$04CBEC`: on the player's Body, the flash word by charge, which reads code (#649).
      if (this.space === null && this.pose.body === blast.body) {
        this.flashWord = BLAST_FLASH_WORDS[charge]!;
      }
      const reach = this.clearBlast(blast, charge, atPlayer ? null : player);
      if (charge === 9 && reach.cleared >= PLANET_KILL_EXPLOSIVES) {
        this.explosiveBlast(blast.body, reach.cleared);
        return;
      }
      caught ||= reach.player;
      this.damageStructure(blast, charge);
    }
    this.startDebris();
    if (caught) {
      this.blowUp('system-string-35');
    }
  }

  /// `$04CC34`–`$04CC88`: at charge 3 or more, a centre with group and cell bytes adds an entry
  /// to the damage table. The workspace is then reloaded (`$04EB60`) and the current cell
  /// rebound (`$054B2E`), so the change shows at once.
  private damageStructure(blast: ExplosiveBlast, charge: number): void {
    const entry = structureDamageFor(
      charge,
      this.structureByte(blast.body, blast.position),
      blast.cell,
      this.timedDetonator
    );
    if (entry === null) {
      return;
    }
    this.structureDamage = withStructureDamage(this.structureDamage, entry);
    if (this.space === null) {
      this.surface = this.surfaceFor(this.surface.body.id);
      this.bindAt(this.pose);
    }
  }

  /// `$04CA20`: clears the objects on the blast's Body within its reach, and counts the other
  /// EXPLOSIVEs among them. With `$7A5A` set, a resident inside a structure is in reach when it
  /// shares the blast's cell byte; everything else must lie within the reach on every axis
  /// (`$0541BA`). A NOVAGEN SAFE caught at `SAFE_GATE_CHARGE` or less is left in place and sets
  /// the safe gate `$7A60`. The player proxy, where given, is tested with the
  /// objects.
  private clearBlast(
    blast: ExplosiveBlast,
    charge: number,
    player: BlastTarget | null
  ): { readonly cleared: number; readonly player: boolean } {
    const radius = blastRadius(charge);
    const { regionBlast } = this.timedDetonator;
    const inReach = (target: BlastTarget): boolean =>
      target.body === blast.body &&
      (target.region !== 0 && regionBlast
        ? target.cell === blast.cell
        : withinReach(
            {
              x: target.position.x - blast.position.x,
              y: target.position.y - blast.position.y,
              z: target.position.z - blast.position.z
            },
            radius
          ));
    let cleared = 0;
    for (const { id } of this.content.catalogue.instances) {
      // The test walks object slots `$FF` down to 0: structures and ground are not among them.
      if (
        this.slotOf(id) < 0 ||
        id === BLAST_CENTRE ||
        id === PLAYER_PROXY ||
        id === blast.source
      ) {
        continue;
      }
      const target = this.blastTarget(id);
      if (target === undefined || !inReach(target)) {
        continue;
      }
      if (id === NOVAGEN_SAFE && charge <= SAFE_GATE_CHARGE) {
        this.safeGate = true;
        continue;
      }
      this.residence.delete(id);
      this.removedResidents.add(id);
      if (isExplosiveSlot(this.slotOf(id))) {
        cleared += 1;
      }
    }
    return { cleared, player: player !== null && inReach(player) };
  }

  /// `$04CCD2` consumes 192 noise words to seed 64 particles, then `$7834` holds their remaining
  /// 64 main-loop passes. The current renderer does not yet draw the particles.
  private startDebris(): void {
    this.script = { ...this.script, noise: (this.script.noise + 192) % 2048 };
    this.debrisPasses = 64;
  }

  /// The handler `$04D5D6` names for the option in hand.
  private applyOption(): void {
    const effect = optionEffect(
      this.computer.option,
      optionValue(this.computer)
    );
    switch (effect.kind) {
      case 'palette-mask':
        this.paletteMask = effect.mask;
        return;
      case 'panel-mask':
        this.panelMask = effect.mask;
        return;
      case 'view-exponent':
        this.viewExponent = effect.exponent;
        return;
      case 'clock-level':
        this.setClockLevel(effect.level);
        return;
      case 'none':
        return;
    }
  }

  /// `$054848`, the key click.
  private click(): void {
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'throttle', type: 'sound-request' });
    }
  }

  /// Whether the unravelling runs: `$753C`'s high word is 0 once the marker has removed the
  /// AUTHORS COMPUTER, with DION or in a blast. Taking it is not enough.
  private unravelling(): boolean {
    return this.removedResidents.has(AUTHORS_COMPUTER);
  }

  /// `$04BEEE`, once a main-loop pass: `$01` is fired every pass, which re-queues it behind a
  /// running script until it launches once. Whenever the debris counter is idle the next Body
  /// down from DAMOCLES goes through the marker, skipping the dispatcher's endings, and past
  /// DIALIS `$1A` is fired instead. A Body already destroyed costs its pass.
  private tickUnravelling(): void {
    if (!this.unravelling()) {
      return;
    }
    this.fireEnding(UNRAVELLING_TRIGGER);
    if (this.debrisPasses !== 0) {
      return;
    }
    if (this.unravelCursor < 0) {
      this.fireEnding(0x1a);
      return;
    }
    const body = this.unravelCursor;
    this.unravelCursor -= 1;
    this.destroyBody(`body-${body}`);
  }

  /// One main-loop pass's shared work: `$05948C` steps the noise pointer as the frame joins the
  /// loop, `$04CF52` counts the debris down, or `$04CF4E` runs a pending blast, and `$04BEEE`
  /// runs the unravelling.
  private mainLoopPass(): void {
    this.script = stepNoise(this.script);
    this.stepFormClock();
    this.stepGeigerRate();
    this.gateMusic();
    this.refreshReading();
    this.runCountdown();
    if (this.debrisPasses < 0) {
      this.detonate();
    } else {
      this.debrisPasses = Math.max(0, this.debrisPasses - 1);
    }
    this.tickUnravelling();
  }

  /// The frame join latches `$7886` into `$7888` (`$0594EC`) and steps every frame script
  /// (`$053EBE`), and the frame's end counts it in `$7AE8` (`$0599A0`). `$053440` moves the
  /// television's colour entry `$5343E` a step toward full while switch bit 0 (`$7875` bit 0) is
  /// on and toward dark while it is off; it runs once per television drawn, which the port
  /// takes as once a pass.
  private stepFormClock(): void {
    const clock = this.formClock;
    const on = (this.switches & 1) !== 0;
    this.formClock = {
      angle: this.vbls & 0xff,
      frame: (clock.frame + 1) & 0xff_ff,
      television: on
        ? Math.min(5, clock.television + 1)
        : Math.max(0, clock.television - 1),
      textStep: clock.textStep + 1
    };
  }

  /// `$04D420`: `+` sets the open switch's bit of `$7872` and `-` clears it. A key that finds the
  /// bit already so does nothing, not even the click. Otherwise the detonation test follows,
  /// which only `-` on the GHETTOBLASTER skips, then the lamp is redrawn and the key clicks
  /// (`$054848`). The GHETTOBLASTER's `+` also sets `$7A62` and its `-` clears it, and the click
  /// is left out while `$7A62` is set (`$04D4A0`): the two move together, so the port reads the
  /// switch bit for it.
  private throwSwitch(bit: number, on: boolean): 'ignored' | 'switched' {
    const switches = switchValue(this.switches, bit * 2, on);
    if (switches === this.switches) {
      return 'ignored';
    }
    this.switches = switches;
    if (on || bit !== GHETTOBLASTER_BIT) {
      this.detonationTest();
    }
    if (!this.switchOn(GHETTOBLASTER_BIT)) {
      this.click();
    }
    return 'switched';
  }

  private switchOn(bit: number): boolean {
    return ((this.switches >> bit) & 1) !== 0;
  }

  /// `$0594A4`, once a main-loop pass: the GHETTOBLASTER's player is asked to start while its
  /// switch is on (`$7A62`) and it is carried (`$718E` bit 7), and to stop otherwise. Putting it
  /// down therefore stops the music and leaves the switch on, so taking it again plays at once.
  private gateMusic(): void {
    const playing =
      this.switchOn(GHETTOBLASTER_BIT) &&
      this.liveCarriedSlot(GHETTOBLASTER_SLOT);
    if (playing !== this.musicAsked) {
      this.musicAsked = playing;
      this.effects.push({ playing, type: 'music' });
    }
  }

  /// `$04C814`, once a main-loop pass (`$04D90E`): the Geiger rate `$7A74`. It is 0 unless the
  /// GEIGER COUNTER is carried (`$71FE` bit 7) and switched on (`$7875` bit 7) on the Body the
  /// NOVABOMB rests on (`$7AA8.b` = `$7634.b`). Otherwise it is the exponent `e` of the NOVABOMB's
  /// squared distance from the eye in the program's log float, as 3 + max(0, e − 16), squared
  /// past 20 once that reaches 25. A nearer bomb is a smaller rate, and a smaller rate clicks
  /// more often.
  ///
  /// The port takes `e` as floor(log2) of the exact sum of squares; the ST's float truncates
  /// each square's mantissa, which can put a sum just above a power of two below it. Two cases
  /// the static decode admits are not ported: a carried NOVABOMB in VOID, whose `$78` matches
  /// VOID's own, and the space words, against which no bomb's Body byte was probed.
  private stepGeigerRate(): void {
    this.geigerRate = this.geigerRateNow();
  }

  private geigerRateNow(): number {
    if (
      this.space !== null ||
      !this.switchOn(GEIGER_COUNTER_BIT) ||
      !this.liveCarriedSlot(GEIGER_COUNTER_SLOT)
    ) {
      return 0;
    }
    const bomb = this.bombPosition();
    if (bomb === null) {
      return 0;
    }
    const eye = this.pose.position;
    const squared =
      (bomb.x - eye.x) ** 2 + (bomb.y - eye.y) ** 2 + (bomb.z - eye.z) ** 2;
    const exponent = squared < 1 ? -16 : Math.floor(Math.log2(squared));
    const rate = Math.max(0, exponent - 16) + 3;
    return rate < 25 ? rate : (rate - 20) ** 2;
  }

  /// The NOVABOMB's resident position `$63A8`/`$67A8`/`$6BA8` where it rests on the player's
  /// Body: placed on the surface, or inside a structure there, which the arrays hold as the
  /// structure's position plus its own. Null where it is carried, gone or elsewhere.
  private bombPosition(): Vector3 | null {
    const residence = this.residenceFor(NOVABOMB);
    if (
      (residence?.kind !== 'surface' && residence?.kind !== 'structure') ||
      residence.body !== this.pose.body
    ) {
      return null;
    }
    if (residence.kind === 'surface') {
      return residence.position;
    }
    const parent = placementById(this.surface, residence.parent);
    return parent === undefined
      ? null
      : {
          x: parent.position.x + residence.position.x,
          y: parent.position.y + residence.position.y,
          z: parent.position.z + residence.position.z
        };
  }

  /// The sound requests made since the last look: each writes 3 to `$7A78`, and the programme it
  /// arms writes its own count as it enters on the next VBL (#1213).
  private noteSoundRequests(): void {
    for (
      let index = this.effectsSeen;
      index < this.effects.length;
      index += 1
    ) {
      const effect = this.effects[index]!;
      if (effect.type === 'sound-request' && effect.cue !== 'geiger-click') {
        this.soundHold = 3;
        if (!CHANNEL_C_CUES.has(effect.cue)) {
          this.pendingHold = ENTRY_HOLD[effect.cue] ?? null;
        }
      }
    }
    this.effectsSeen = this.effects.length;
  }

  /// One VBL of the Geiger tick `$051D26`, which the VBL handler runs unless a flash is under
  /// way (`$051DA4`), and the Timer B handler always (`$05231E`). Between the two the VBL's
  /// sound vectors run, where an armed programme writes its hold; while the GHETTOBLASTER plays,
  /// `$051DFE` skips them, so the programme and its hold wait for the music to stop.
  private geigerVbl(): void {
    this.noteSoundRequests();
    if (this.flashWord === 0) {
      this.geigerTick();
    }
    if (this.pendingHold !== null && !this.musicAsked) {
      this.soundHold = this.pendingHold;
      this.pendingHold = null;
    }
    this.geigerTick();
  }

  /// `$051D26`: while `$7A78` holds, count it down and nothing else. Otherwise, with a rate,
  /// draw the next noise word (one a tick, the only draw outside the main loop's step) and
  /// click once the count reaches the word scaled by the rate, `word × rate / 65536`.
  private geigerTick(): void {
    if (this.soundHold !== 0) {
      this.soundHold -= 1;
      return;
    }
    if (this.geigerRate === 0) {
      return;
    }
    const word = this.scriptRules.noise[this.script.noise] ?? 0;
    this.script = stepNoise(this.script);
    const threshold = signedWord(
      Math.floor((word * this.geigerRate) / 0x1_00_00)
    );
    this.geigerCount = (this.geigerCount + 1) & 0xff_ff;
    if (threshold > signedWord(this.geigerCount)) {
      return;
    }
    this.geigerCount = 0;
    this.effects.push({ cue: 'geiger-click', type: 'sound-request' });
  }

  /// The environment bytes of the Body the player is on (`$794A`–`$794D`): none in space, where
  /// `$05587A` clears them, nor in VOID, the table's sentinel.
  private bodyEnvironment() {
    return this.space === null
      ? this.content.environment?.bodies.get(this.pose.body)
      : undefined;
  }

  /// `$058F2C`: the readings, from the Body's bytes, the player's height and the day selector
  /// `$7A4E`. A pressure past 64 runs the emergency escape instead, leaving the temperature as it
  /// was.
  private computeReading(): Reading {
    const environment = this.content.environment;
    if (environment === undefined) {
      return { pressure: 0, temperature: 0 };
    }
    const next = readingAt(
      this.bodyEnvironment(),
      environment.rules,
      this.pose.position.y,
      this.daylight()
    );
    return next.pressure > environment.rules.emergencyEscapePressure
      ? { ...this.reading, pressure: next.pressure }
      : next;
  }

  /// `$058F2C` from the main loop's tail (`$0594D2`), every pass in every mode. A pressure past
  /// 64 asks for `PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED` and falls into the launch
  /// (`$05581C` runs into `$055822`), which aboard and airborne lifts a space-capable craft out
  /// and refuses any other with string 21, which the message gate then drops.
  private refreshReading(): void {
    const environment = this.content.environment;
    if (environment === undefined || this.death !== null) {
      return;
    }
    this.reading = this.computeReading();
    if (this.reading.pressure > environment.rules.emergencyEscapePressure) {
      this.presentSystem(
        `system-string-${environment.rules.warningStrings.emergencyEscape}` as SystemMessageId
      );
      this.launchCraft();
    }
  }

  /// `$0543FA`, the hazard evaluator, from its four callers: leaving a craft, a drop, a load and
  /// a Transporter's arrival. Aboard or in space it clears any warning; on foot it reads the
  /// environment and raises the first warning no carried object counters, which the next pass's
  /// countdown takes up.
  private evaluateHazard(): void {
    const environment = this.content.environment;
    if (environment === undefined || this.death !== null) {
      return;
    }
    if (this.occupied !== null || this.space !== null) {
      this.silenceCountdown();
      this.hazard = CLEAR;
      this.warning = 0;
      return;
    }
    this.reading = this.computeReading();
    const warning = warningFor(this.reading, environment.rules, slot =>
      this.liveCarriedSlot(slot)
    );
    this.silenceCountdown();
    this.warning = warning;
    this.hazard = warning === 0 ? CLEAR : { kind: 'armed' };
  }

  /// `$054458`, `$05447A`: a running countdown's alarm is silenced before `$7A64` is rewritten.
  private silenceCountdown(): void {
    if (this.hazard.kind === 'counting') {
      this.effects.push({ cue: 'channel-c-off', type: 'sound-request' });
    }
  }

  /// Outdoors is bit 14 of the region flags `$7B34`: set with no region current, clear in a
  /// region that is indoors. VOID's rooms are always indoors (the environment table's sentinel),
  /// including while a hop's room is still binding there and no region is current yet.
  private outdoors(): boolean {
    if (this.pose.body === VOID_BODY) {
      return false;
    }
    const region =
      this.regionIndex === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[this.regionIndex];
    return region === undefined || (region.flags & 0x40_00) !== 0;
  }

  /// `$0594E0` calls `$050F0E` each pass while `$7A64` is set: hold indoors, sound the alarm and
  /// count outdoors, and at ten seconds present the death string and enter the Death State.
  private runCountdown(): void {
    const environment = this.content.environment;
    if (
      environment === undefined ||
      this.death !== null ||
      this.hazard.kind === 'clear'
    ) {
      return;
    }
    const step = countdown(
      this.hazard,
      this.warning,
      this.outdoors(),
      environment.rules
    );
    this.hazard = step.state;
    if (step.silence) {
      this.effects.push({ cue: 'channel-c-off', type: 'sound-request' });
    }
    if (step.alarm) {
      this.effects.push({ cue: 'hazard-alarm', type: 'sound-request' });
      this.presentSystem(`system-string-${this.warning}` as SystemMessageId);
    }
    if (step.death !== null) {
      this.presentSystem(`system-string-${step.death}` as SystemMessageId);
      this.warning = 0;
      // `$050F9E`: the fade, VOID, and the readings cleared; the gauges stand where they were.
      this.reading = { pressure: 0, temperature: 0 };
      this.deathCause = 'environment';
      this.death = this.content.doc.time.zapNoiseTicks;
      this.deathMessage = false;
    }
  }

  /// One VBL of `$0527CC`, which steps each gauge a row toward its reading while the game runs,
  /// and of the VBL counter the countdown measures from (`$51D98`). The Death State stops the
  /// stepper (`$7A26`), so the gauges keep the rows they had.
  private stepHazardVbl(): void {
    const environment = this.content.environment;
    if (environment === undefined || this.death !== null) {
      return;
    }
    this.gauges = {
      p: stepGauge(this.gauges.p, this.reading.pressure, environment.rules),
      t: stepGauge(this.gauges.t, this.reading.temperature, environment.rules)
    };
    if (this.hazard.kind === 'counting') {
      this.hazard = { kind: 'counting', vbls: this.hazard.vbls + 1 };
    }
  }

  /// The two rows `$7A70` points at for the A TO Z COMPUTER (#1213). `$054BF8` moves it on every
  /// cell update and `$04E21E` resets it in space; the port reads it from where the player
  /// stands, so on landing it names the place at once where the ST waits for the next cell.
  private aToZLocation(): AToZRows {
    const table = this.content.aToZ;
    if (table === undefined) {
      return A_TO_Z_OUT_OF_RANGE;
    }
    if (this.space !== null) {
      return table.fallback;
    }
    const island = this.selectedIsland();
    return island === undefined
      ? table.fallback
      : aToZRows(
          table,
          island.structureGroup,
          this.cellByte(this.pose.body, this.pose.position, island)
        );
  }

  /// `$04D44E`: with the four detonators on, the NOVABOMB goes off wherever it is, since there
  /// is no distance test. `$7634`'s first byte is the Body it rests on, `$78` while carried, and 0
  /// once it is gone, so a bomb on DIALIS reads as no bomb. The port reads Association B off the
  /// bomb's Residence; one packed in the briefcase has none, and it is not known to go off.
  private detonationTest(): void {
    if ((this.switches & DETONATOR_BITS) !== DETONATOR_BITS) {
      return;
    }
    const residence = this.residenceFor(NOVABOMB);
    if (residence?.kind === 'carried') {
      // `$04D46E`: out of the stack, the player's Body through the dispatcher unless in space
      // (`$7AA6` negative) or VOID, then the death with `$22`. On a Body the marker has already
      // asked for `$23`, so `$22` finds the request taken and is dropped.
      this.takeAway(NOVABOMB_SLOT);
      if (this.space === null && this.pose.body !== VOID_BODY) {
        this.dispatchDestruction(this.pose.body);
      }
      this.blowUp('system-string-34');
      return;
    }
    if (
      (residence?.kind !== 'surface' && residence?.kind !== 'structure') ||
      residence.body === DIALIS_BODY
    ) {
      return;
    }
    // `$04D460`: the association is cleared, so the bomb is nowhere, then `$04D492`.
    this.residence.delete(NOVABOMB);
    this.removedResidents.add(NOVABOMB);
    this.dispatchDestruction(residence.body);
  }

  /// `$04C8D2`, the body-destruction dispatcher, which the NOVABOMB, the AUTHORS COMPUTER's
  /// option 4 and the stacked EXPLOSIVEs reach. A Body already destroyed returns at once.
  /// Otherwise it may fire the Body's ending, and falls into the marker:
  ///
  /// - ICARUS, with DAMOCLES alive and no drift: at least 5,990 s left arms the drift from the
  ///   clock and fires `$10` if ERIS is alive; less fires `$11`.
  /// - DAMOCLES, with ERIS alive, no drift and the clock still negative: `$12`.
  /// - ERIS, with DAMOCLES alive and no drift: `$13`.
  /// - GAEA: `$0E`. DION, unless the AUTHORS COMPUTER rests there (`$753C` = `$10`): `$1B`.
  ///
  /// The drift test is `tst.w` on `$7A7E`'s high word, which every armed drift, being negative,
  /// sets. A player standing on the Body dies in the marker. The original launches the ending
  /// before that, but the death loop holds the Script before its first wait ends (#626), so the
  /// port leaves it unlaunched.
  dispatchDestruction(bodyId: string): void {
    if (this.destroyedBodies.includes(bodyId)) {
      return;
    }
    const destroyed = new Set(this.destroyedBodies);
    const clock = this.impact().seconds;
    let ending: number | null = null;
    switch (bodyId) {
      case ICARUS_BODY:
        if (!destroyed.has(DAMOCLES_BODY) && this.drift === null) {
          if (clock > -ICARUS_SECONDS_LEFT) {
            ending = 0x11;
          } else {
            // `$04C8FC`: the drift is armed whether or not ERIS is there to be saved.
            this.drift = clock;
            ending = !destroyed.has(ERIS_BODY) ? 0x10 : null;
          }
        }
        break;
      case DAMOCLES_BODY:
        if (!destroyed.has(ERIS_BODY) && this.drift === null && clock < 0) {
          ending = 0x12;
        }
        break;
      case ERIS_BODY:
        if (!destroyed.has(DAMOCLES_BODY) && this.drift === null) {
          ending = 0x13;
        }
        break;
      case GAEA_BODY:
        ending = 0x0e;
        break;
      case DION_BODY: {
        const computer = this.residenceFor(AUTHORS_COMPUTER);
        const onDion =
          (computer?.kind === 'surface' || computer?.kind === 'structure') &&
          computer.body === DION_BODY;
        ending = onDion ? null : 0x1b;
        break;
      }
    }
    if (ending !== null && !this.killsPlayer(bodyId)) {
      this.fireEnding(ending);
    }
    this.destroyBody(bodyId);
  }

  /// `$04CAD2`: an armed EXPLOSIVE going off at size digit 9 whose blast cleared `cleared` other
  /// EXPLOSIVEs (slots `$4B`-`$53`). Seven or more destroy the blast's Body through the
  /// dispatcher. The TIMED DETONATOR's blast calls this when its charge is 9.
  explosiveBlast(bodyId: string, cleared: number): void {
    if (cleared >= PLANET_KILL_EXPLOSIVES) {
      this.dispatchDestruction(bodyId);
    }
  }

  /// `$04C9F2`: whether destroying `bodyId` kills the player, whose Body `$7AA8` is none in space.
  private killsPlayer(bodyId: string): boolean {
    return this.space === null && this.pose.body === bodyId;
  }

  /// `$04CBB0`: the system message `id`, unless one is already asked for (`$05481A`), the death
  /// sound, the death state `$7A64`, the `$AAAA` flash, and no debris (`$7834` = 0).
  private blowUp(id: 'system-string-34' | 'system-string-35'): void {
    if (this.death === null) {
      this.death = this.deathEnd();
      this.deathMessage = false;
    }
    this.effects.push({ cue: 'blown-up', type: 'sound-request' });
    this.flashWord = 0xaa_aa;
    this.debrisPasses = 0;
    this.presentSystem(id);
  }

  /// `$04C98E`: one marker for impact, the BOOK, the dispatcher and unravelling. A second
  /// request for the same Body changes nothing. Association B is represented by the current
  /// placed Residence, with Catalogue Residence as its fallback.
  destroyBody(bodyId: string): boolean {
    if (this.destroyedBodies.includes(bodyId)) {
      return false;
    }
    if (
      !this.content.catalogue.craft?.bodies.some(
        (_, index) => `body-${index}` === bodyId
      )
    ) {
      throw new Error(`cannot destroy unknown Body ${bodyId}`);
    }
    for (const instance of this.content.catalogue.instances) {
      const residence = this.residenceFor(instance.id);
      if (residence?.kind === 'surface' || residence?.kind === 'structure') {
        if (residence.body === bodyId) {
          this.removedResidents.add(instance.id);
        }
      }
    }
    this.destroyedBodies.push(bodyId);
    const lethal = this.killsPlayer(bodyId);
    if (this.destroyedBodies.length === LAST_BODY_COUNT && !lethal) {
      this.fireEnding(0x1a);
    }
    const index = Number(bodyId.slice(5));
    const body = this.content.catalogue.craft!.bodies[index]!;
    const comet =
      index === COMET_BODY
        ? this.content.cometAt?.(this.clock(), {
            drift: this.drift,
            passed: true
          })
        : null;
    this.blastCentre = {
      body: bodyId,
      x: comet?.x ?? body.x,
      y: body.y,
      z: comet?.z ?? body.z
    };
    this.flashWord = MARKER_FLASH_WORD;
    if (lethal) {
      // `$04CBAE`: the system message precedes the existing death loop, which later presents
      // `$21`. There is no TOLOSA noise pass before this death.
      this.blowUp('system-string-35');
    } else {
      this.startDebris();
    }
    return true;
  }

  /// `$051F42`: only the live, undeflected pair reaches the marker. `$7A82` then latches the
  /// passed waypoint so a restored game cannot launch the ending again.
  private tickImpact(): void {
    if (this.impactPassed || this.impact().seconds < 0) {
      return;
    }
    // `$051EAC`: a destroyed DAMOCLES is not moved, so its waypoints never run out.
    if (this.destroyedBodies.includes(DAMOCLES_BODY)) {
      return;
    }
    // With ERIS already gone the comet passes as a drifted one does: nothing is destroyed and
    // nothing fires, but `$7A82` still latches.
    if (this.drift === null && !this.destroyedBodies.includes(ERIS_BODY)) {
      this.destroyBody('body-29');
      this.destroyBody('body-11');
      if (this.death === null) {
        const transition = fireTrigger(this.script, 15, this.scriptRules);
        this.script = transition.state;
        this.effects.push(...transition.effects);
      }
    }
    this.impactPassed = true;
  }

  advance(seconds: number): DamoclesSnapshot {
    this.refreshSurface();
    let remaining = Math.max(0, seconds);
    while (remaining > 0) {
      const step = Math.min(MAXIMUM_STEP, remaining);
      // Aboard, the craft Mover moves the Pose once a pass, on the frame clock below. From a zap
      // on, the main loop is blocked in the noise loop and then the death loop, so nothing moves.
      const aboard = this.occupied !== null;
      const frozen = this.death !== null;
      const moved =
        aboard || frozen || this.hopBinding()
          ? this.pose
          : inFrame(
              walk(this.pose, this.intent, step, this.rules),
              this.surface
            );
      this.bindAt(moved);
      const placement = this.boundPlacement;
      // `$059520` clears `$5A646` every frame, and only the clamp raises it.
      let refused = false;
      // Aboard there is no step to clamp: `$0590AE` refuses a craft instead.
      if (!aboard && !frozen) {
        if (
          placement !== null &&
          insideCentralCellHalf(moved.position, this.surface.grid)
        ) {
          const clamped = clampStructureStep(
            placement,
            this.pose,
            moved,
            this.negateModelZ,
            this.latchFor,
            this.regionIndex,
            this.ride !== null
          );
          this.pose = clamped.pose;
          refused = clamped.refused;
          // `$05A35C`: the region is not reselected while a ride is pending.
          if (this.ride === null) {
            this.enterRegion(clamped.regionIndex);
          }
          // `$05A6EC` walks the table after the region walk even where it selected nothing, as
          // against a lift car's wall during a ride.
          if (clamped.reselected) {
            this.walkLocationTable();
          }
        } else {
          this.pose = moved;
          this.regionIndex = null;
        }
        this.look(step);
      }
      if (this.death === null) {
        this.elapsed += step;
        this.tickCountdown();
        this.tickImpact();
      }
      this.frameAccumulator += step * this.content.doc.time.vblHertz;
      const frames = Math.floor(this.frameAccumulator + 1e-9);
      this.frameAccumulator = Math.max(0, this.frameAccumulator - frames);
      this.bodyTurn = advanceTurn(this.bodyTurn, this.rotationRate(), frames);
      for (let frame = 0; frame < frames; frame += 1) {
        this.vbls = (this.vbls + 1) & 0xff;
        this.scrollCounter +=
          this.scrollCounter < 0 ? 1 : this.scrollCounter > 0 ? -1 : 0;
        const transition = runFrame(this.script, this.scriptRules);
        this.script = transition.state;
        this.effects.push(...transition.effects);
        // The death loop never returns to the dispatch head, so a queued wish waits with it.
        if (this.death === null && wishDue(this.script)) {
          this.grantWish();
        }
        // `$05293E` runs in the VBL handler, so the centre box goes on scrolling whatever the
        // main loop is doing.
        this.headCommands = tickCentreBox(this.headCommands);
        this.geigerVbl();
        this.stepHazardVbl();
        this.tickFlash();
        if (this.death !== null) {
          this.tickDeath();
          continue;
        }
        if (this.occupied === null) {
          this.tickFoot();
        } else {
          this.tickCraft();
        }
        // `$059562` steps the ride before `$05AA3C` moves the doors, so a tick sees them as they
        // stood before it. The doors see the step's Pose before `$05A64A` clamps it. Aboard,
        // the port keeps ticking both every VBL; whether `$05970E` moves them is unrecovered
        // (ADR 0051).
        this.stepRide(this.rideDoorShut());
        this.askForDoorTone(
          this.moveAttachments(aboard ? this.pose.position : moved.position)
        );
      }
      this.askForThud(refused);
      if (this.death === null) {
        this.stepTransporter();
      }
      this.noticeTradingRoom();
      remaining -= step;
    }
    return this.snapshot;
  }

  /// Aboard, the occupied instance's departure is `occupied` and the Pose is the seated view.
  captureResume(): DamoclesSaveSnapshot {
    const pose = this.pose;
    return {
      angleBytes: [...this.angleBytes].map(([instance, byte]) => ({
        byte,
        instance
      })),
      blastCentre: this.blastCentre,
      bodyTurn: this.bodyTurn,
      bodyTurnOrigins:
        this.bodyTurnOrigins === null ? null : [...this.bodyTurnOrigins],
      briefcaseStore: [...this.briefcaseStore],
      carried: [...this.carried],
      clockAnchor: this.clockAnchor,
      clockLevel: this.clockLevel,
      computer: this.computer,
      craft: this.craftForSave(),
      debrisPasses: this.debrisPasses,
      destroyedBodies: [...this.destroyedBodies],
      doorsMoving: this.doorsMoving,
      drift: this.drift,
      elapsed: this.elapsed,
      encounter:
        this.pool === null
          ? null
          : { dead: this.death !== null, pool: this.pool },
      footTicks: this.footTicks,
      formClock: { ...this.formClock, vbls: this.vbls },
      frameAccumulator: this.frameAccumulator,
      headCommands: this.headCommands,
      impactPassed: this.impactPassed,
      occupancy: this.occupancy,
      paletteMask: this.paletteMask,
      panelMask: this.panelMask,
      pendingBriefcaseDrop: this.pendingBriefcaseDrop,
      // The island the next question reads: the original searched on Body entry, where this
      // session waits for the first question. Space holds none; landing searches afresh.
      selectedIsland: this.selectedIsland()?.id ?? null,
      stackBytes: [...this.stackBytes],
      // The bank is the craft's roll, which `craft` carries. Free Look is never saved.
      pose: {
        body: pose.body,
        heading: pose.heading,
        pitch: this.freeLookPitch === 0 ? pose.pitch : this.levelPitch,
        position: pose.position
      },
      removedResidents: [...this.removedResidents],
      residence: [...this.residence].map(([instance, residence]) => ({
        instance,
        residence
      })),
      running: this.runMode,
      safeGate: this.safeGate,
      script: scriptForSave(this.script),
      scrollCounter: this.scrollCounter,
      spaceMemory: { ...this.spaceMemory },
      structure: this.structureSnapshot(),
      structureDamage: this.structureDamage,
      switches: this.switches,
      timedDetonator: this.timedDetonator,
      tradingPost: this.tradingPost,
      unravelCursor: this.unravelCursor,
      viewExponent: this.viewExponent
    };
  }

  /// Aboard, the craft words, and in space the space words beside them (#568). The position is
  /// the Pose's on a Body and the space words' in space.
  private craftForSave(): DamoclesSaveCraft | null {
    const craft = this.craft;
    if (craft === null) {
      return null;
    }
    const space = this.space;
    return {
      contact: craft.contact,
      panelSpeed: craft.panelSpeed,
      passTicks: this.craftTicks,
      pitch: craft.pitch,
      roll: craft.roll,
      space:
        space === null
          ? null
          : {
              dilation: space.dilation,
              hold: space.hold,
              x: space.x,
              y: space.y,
              z: space.z
            },
      speed: craft.speed,
      supported: craft.supported,
      supportLevel: craft.supportLevel,
      swing: craft.swing,
      throttle: craft.throttle,
      trig: { pitch: craft.trig.pitch, yaw: craft.trig.yaw },
      turnRate: craft.turnRate,
      yaw: craft.yaw
    };
  }

  drainEffects(): readonly Effect[] {
    this.noteSoundRequests();
    const effects = this.effects;
    this.effects = [];
    this.effectsSeen = 0;
    return effects;
  }

  /// The Catalogue name of an instance, for a caller that needs to name an object it is not
  /// carrying. `inventoryLabel` cannot serve: a take sets the scroll counter to -16, so the label
  /// is empty on the very frame a caller wants to report what it took.
  objectName(instanceId: string): string | undefined {
    const instance = instanceById(this.content.catalogue, instanceId);
    if (instance === undefined) {
      return undefined;
    }
    return (
      modelSummaryById(
        this.content.catalogue,
        this.modelIdOf(instanceId, instance.model)
      )?.name ?? instanceId
    );
  }

  /// Put the occupied instance back where boarding found it: its departure, or its Catalogue
  /// residence where it had none.
  private restoreBoardedFrom(
    residence: Map<string, Residence>,
    instance: string
  ): void {
    if (this.boardedFrom === undefined) {
      residence.delete(instance);
    } else {
      residence.set(instance, this.boardedFrom);
    }
  }

  /// What the player is inside. Cheap, for a Control Profile that asks on every key.
  /// Aboard, how far the clock has run toward the next craft pass, with `ahead` seconds the
  /// display has given but the session not yet taken, for the Enhanced view to draw between
  /// passes (ADR 0078). Null on foot, where the Pose moves every step, and while no pass runs.
  passPhase(ahead = 0): PassPhase | null {
    if (this.craft === null || this.craftHeld !== null || this.death !== null) {
      return null;
    }
    return {
      fraction:
        (this.craftTicks +
          this.frameAccumulator +
          ahead * this.content.doc.time.vblHertz) /
        this.content.doc.time.ticksPerPass,
      pass: this.craftPasses
    };
  }

  get occupancy(): DamoclesOccupancy {
    return this.occupied === null
      ? { kind: 'onFoot' }
      : { instance: this.occupied, kind: 'aboard' };
  }

  /// On a Body, the craft's and the Pose's X and Z in the frame of the island nearest them
  /// (ADR 0095), so both agree on what the next pass and the next bind measure from.
  private keepInFrame(): void {
    if (this.space !== null) {
      return;
    }
    if (this.craft !== null) {
      this.craft = inIslandFrame(this.craft, this.surface);
    }
    this.pose = inFrame(this.pose, this.surface);
  }

  /// The Pose the craft words draw: the attitude words as the Camera's turns (ADR 0051 decision
  /// 4). Roll is `$7ABE` read signed, positive banking right as a right turn raises it.
  private poseFromCraft(craft: CraftState): Pose {
    const orientation = this.content.doc.orientation;
    const roll = ((craft.roll & 0xff_ff) << 16) >> 16;
    return {
      body: this.pose.body,
      heading: bearingFromYaw(craft.yaw & 0x3_ff, orientation),
      pitch: pitchFromWord(craft.pitch, orientation),
      position: { x: craft.x, y: craft.y, z: craft.z },
      ...(roll === 0
        ? {}
        : { roll: (roll / orientation.yawUnitsPerTurn) * 2 * Math.PI })
    };
  }

  /// The craft words boarding leaves (`$054374`–`$0543B0`): the seat at the craft's origin
  /// plus the eye, `yaw` (boarding's is the instance angle byte × 4), and the stop preset. Pitch
  /// and roll are not written, so they are the on-foot view's, and the frame's sines are still
  /// the on-foot attitude's. On foot the player is always in ground contact.
  private seat(instance: string, at: Pose, yaw: number): void {
    const orientation = this.content.doc.orientation;
    const units = orientation.yawUnitsPerTurn;
    const footYaw = this.yawFrom(at);
    const footPitch =
      Math.round(orientation.pitchLevel - (at.pitch / (2 * Math.PI)) * units) &
      (units - 1);
    const zero = this.craftProgram?.constants.zero ?? 0xff_00_10_00;
    const craft: CraftState = {
      contact: 0x3f,
      panelSpeed: 0,
      pitch: footPitch,
      roll: 0,
      speed: zero >>> 0,
      supported: 0,
      supportLevel: 0,
      swing: false,
      throttle: zero >>> 0,
      trig: { pitch: footPitch, yaw: footYaw },
      turnRate: zero >>> 0,
      x: Math.round(at.position.x),
      y: Math.round(at.position.y),
      yaw,
      z: Math.round(at.position.z)
    };
    this.boardCraft(instance, craft, 0);
  }

  /// The craft words a Save carried aboard, at the saved Pose's position, or in space at the
  /// space words' with the Pose at the space entry's. A record whose Pose is not the one those
  /// words draw is one no play produces, so it is refused.
  private resumeCraft(instance: string, saved: DamoclesSaveCraft): void {
    const { passTicks, space, ...words } = saved;
    const { position } = this.pose;
    if (
      !Number.isInteger(position.x) ||
      !Number.isInteger(position.y) ||
      !Number.isInteger(position.z) ||
      this.pose.heading !==
        bearingFromYaw(words.yaw & 0x3_ff, this.content.doc.orientation)
    ) {
      throw new Error('saved Pose is not the view the craft words draw');
    }
    if (passTicks >= this.content.doc.time.ticksPerPass) {
      throw new Error('saved craft pass phase is outside a pass');
    }
    if (
      (space !== null || words.swing) &&
      this.slotHeld(this.slotOf(instance)) !== null
    ) {
      throw new Error('saved craft launched on a slot the Mover never runs');
    }
    const inSpace = space !== null && space !== 'entry';
    if (
      inSpace &&
      (space.hold > (this.craftProgram?.constants.spaceHold ?? 0) ||
        this.catalogueBody() === undefined)
    ) {
      throw new Error('saved space words are not ones a flight leaves');
    }
    // In space the pass writes the space position into the pose words too.
    const at = inSpace ? space : this.pose.position;
    this.boardCraft(
      instance,
      {
        ...words,
        x: at.x,
        y: at.y,
        z: at.z
      },
      passTicks
    );
    if (space === 'entry') {
      // A migrated schema-12 record: its words are the ones the space entry found.
      this.enterSpace(this.craft!);
    } else if (inSpace) {
      this.spaceEntry = { ...this.pose.position };
      this.space = { ...this.spaceMemory, ...space };
    }
  }

  private boardCraft(
    instance: string,
    craft: CraftState,
    passTicks: number
  ): void {
    const slot = this.slotOf(instance);
    this.craft = craft;
    this.craftSlot = slot;
    this.craftTicks = passTicks;
    this.craftHeld = this.slotHeld(slot);
    this.space = null;
    this.spaceEntry = null;
  }

  /// `$055868` after the frame's pass: space, from the centre of the Body the craft left. The
  /// session's Pose keeps the entry's position on that Body, so nothing on the surface rebinds;
  /// the view turns with the craft.
  private enterSpace(craft: CraftState): void {
    const program = this.craftProgram;
    const body = program === null ? undefined : this.catalogueBody();
    if (program === null || body === undefined) {
      throw new Error(
        `${this.pose.body} is not in the craft block's Body table`
      );
    }
    const entered = enterSpace(program, craft, this.spaceMemory, body);
    this.spaceEntry = { ...this.poseFromCraft(craft).position };
    this.space = entered.space;
    this.craft = entered.craft;
    this.pose = this.spacePose(entered.craft);
  }

  /// The craft block's entry for the Body the Pose names.
  private catalogueBody() {
    const index = Number(/^body-(\d+)$/.exec(this.pose.body)?.[1] ?? -1);
    return this.content.catalogue.craft?.bodies[index];
  }

  /// In space, the view the craft words draw from the space entry's place on the Body.
  private spacePose(craft: CraftState): Pose {
    return {
      ...this.poseFromCraft(craft),
      position: this.spaceEntry!
    };
  }

  /// The Body table the range scan reads this frame: the comet where the impact clock has it.
  private scannedBodies() {
    const bodies = this.content.catalogue.craft!.bodies;
    const comet =
      this.content.cometAt?.(this.clock(), {
        drift: this.drift,
        passed: this.impactPassed
      }) ?? null;
    return bodies.map((body, index) =>
      this.destroyedBodies.includes(`body-${index}`)
        ? { ...body, y: -1 }
        : index === COMET_BODY && comet !== null
          ? { ...body, x: comet.x, z: comet.z }
          : body
    );
  }

  private spaceSnapshot(): DamoclesSpaceSnapshot | null {
    const space = this.space;
    if (space === null || this.craftProgram === null) {
      return null;
    }
    return {
      altitude: spaceAltitude(this.craftProgram, space.range),
      dilation: space.dilation,
      nearest: `body-${space.nearest / 4}`,
      position: { x: space.x, y: space.y, z: space.z },
      range: space.range
    };
  }

  private slotOf(instance: string): number {
    return Number(/^object-slot-(\d+)$/.exec(instance)?.[1] ?? -1);
  }

  /// `unrecovered` where the slot's entry is not a surface craft pass the port runs.
  private slotHeld(slot: number): 'unrecovered' | null {
    const entry = this.craftProgram?.slots[slot];
    return entry === undefined ||
      (entry.class !== 'flying' && entry.class !== 'wheeled')
      ? 'unrecovered'
      : null;
  }

  /// A Pose's heading as the yaw word.
  private yawFrom(at: Pose): number {
    const orientation = this.content.doc.orientation;
    const units = orientation.yawUnitsPerTurn;
    return (
      Math.round((at.heading / (2 * Math.PI)) * units + orientation.yawNorth) &
      (units - 1)
    );
  }

  /// The instance angle byte as it stands: the one leaving last wrote, or the Catalogue's.
  private angleByte(instance: string): number {
    const known = this.angleBytes.get(instance);
    if (known !== undefined) {
      return known;
    }
    const catalogued = this.instanceFor(instance);
    return catalogued?.location?.heading ?? catalogued?.placement?.heading ?? 0;
  }

  /// The bound structure's support and wall boxes as the cell bind leaves them at `$CB88`.
  /// A cell with no structure binds Building detail 1, which holds none.
  private boundBoxes(): BoundBoxes {
    const placement = this.boundPlacement;
    const selection = placement?.selection;
    if (placement === null || selection === undefined) {
      return NO_BOXES;
    }
    return bindBoxes(selection.boxes, selection.structure.scale, {
      x: placement.position.x,
      z: placement.position.z
    });
  }

  /// The joystick byte `$79C2` the pass reads, from the Movement Intent: up is nose down.
  private stick(): number {
    const { pitch, turn } = this.intent;
    return (
      (pitch < 0 ? STICK_UP : 0) |
      (pitch > 0 ? STICK_DOWN : 0) |
      (turn < 0 ? STICK_LEFT : 0) |
      (turn > 0 ? STICK_RIGHT : 0)
    );
  }

  /// One tick on foot: every `ticksPerPassOnFoot`-th is a main-loop pass, whose join `$05948C`
  /// steps the noise pointer (ADR 0054). The on-foot rules themselves run per tick (ADR 0049).
  private tickFoot(): void {
    this.footTicks += 1;
    if (this.footTicks < this.content.doc.time.ticksPerPassOnFoot) {
      return;
    }
    this.footTicks = 0;
    this.mainLoopPass();
  }

  /// One tick aboard: every `ticksPerPass`-th runs a frame of the craft Mover (ADR 0051).
  private tickCraft(): void {
    const program = this.craftProgram;
    if (this.craft === null || program === null || this.craftHeld !== null) {
      return;
    }
    this.craftTicks += 1;
    if (this.craftTicks < this.content.doc.time.ticksPerPass) {
      return;
    }
    this.craftTicks = 0;
    this.craftPasses += 1;
    // `$05948C` steps the noise pointer as the pass's frame joins the main loop, before the pass
    // itself: the traced landing drew the word after it (#576).
    this.mainLoopPass();
    // The pass reads the craft as the main loop left it: its tail's emergency escape `$05581C`
    // may have launched it (#1215).
    const craft = this.craft;
    if (craft === null) {
      return;
    }
    if (this.space !== null) {
      this.tickSpace(program, craft, this.space);
      return;
    }
    const slot = program.slots[this.craftSlot]!;
    const frame = craftFrame(
      program,
      slot,
      craft,
      this.stick(),
      this.boundBoxes()
    );
    this.craft = inIslandFrame(frame.state, this.surface);
    this.pose = this.poseFromCraft(this.craft);
    if (frame.outcome === 'space') {
      this.switchedFrom = null;
    } else {
      this.stepSelectedIsland();
    }
    // Aboard there is no region walk: the region boarded from stays current, as it did on the
    // AUTHOR'S CHAIR (#1047), until the craft reaches another structure's cell or leave rebinds.
    this.bindAt(this.pose);
    if (frame.outcome === 'space') {
      // `$05976A`–`$059776`: into space, and back to the join without the pool.
      this.enterSpace(frame.state);
      return;
    }
    if (frame.outcome === 'refused') {
      // `$05975A`–`$059760`: the bump on sound channel B.
      this.effects.push({ cue: 'bump', type: 'sound-request' });
    }
    // `$05987A`: the fire launcher, the stepper and the attack routine, after the pass and the
    // draw. The landing handler leaves the craft inside the pass, so a hard touchdown on land
    // runs the pool on foot, where the launcher refuses.
    const landedOnLand =
      frame.outcome === 'landed' &&
      classifyPosition(this.surface, this.pose.position, this.selectedIsland())
        .kind !== 'sea';
    this.runPool(true, !landedOnLand);
    if (frame.outcome === 'landed') {
      this.touchDown();
    }
  }

  /// A frame in space: the pass over slot 0's block, the range scan, and the arrival hold. An
  /// arrival lands the craft over the Body it was raised for the same frame (#567).
  private tickSpace(
    program: CraftProgram,
    craft: CraftState,
    space: SpaceState
  ): void {
    const frame = spaceFrame(
      program,
      program.slots[0]!,
      craft,
      space,
      this.stick(),
      this.scannedBodies()
    );
    this.craft = frame.craft;
    this.space = frame.space;
    this.spaceMemory = {
      nearest: frame.space.nearest,
      pitchRate: frame.space.pitchRate,
      range: frame.space.range
    };
    this.pose = this.spacePose(frame.craft);
    // `$059906`: the space path runs the launcher and the stepper, but not the attack routine,
    // before `$059928` raises an arrival.
    this.runPool(false, true);
    if (frame.arrival !== null) {
      this.landCraft(program, frame, frame.arrival);
    }
  }

  /// The body selector `$7AA8`'s low byte, 4 × the Body, and `$FF` in space.
  private selector(): number {
    if (this.space !== null) {
      return 0xff;
    }
    return (Number(/^body-(\d+)$/.exec(this.pose.body)?.[1] ?? 0) * 4) & 0xff;
  }

  /// One pass of the moving-object pool (#581, ADR 0055), from the craft words the pass left.
  /// The camera is the craft's position: on a Body masked to the surface's 28 bits as `$7AB2` is,
  /// and in space the space words'.
  private runPool(attack: boolean, aboard: boolean): void {
    const program = this.encounterProgram;
    const craft = this.craft;
    if (program === null || this.pool === null || craft === null) {
      return;
    }
    const space = this.space;
    const camera: readonly [number, number, number] =
      space === null
        ? [surfaceLong(craft.x), craft.y >>> 0, surfaceLong(craft.z)]
        : [space.x >>> 0, space.y >>> 0, space.z >>> 0];
    const selector = this.selector();
    const result = encounterPass(program, this.pool, {
      attack,
      bodyByte: selector,
      camera,
      firing: aboard && this.firing,
      gate: this.script.encounter,
      selector,
      space: space !== null,
      speed: craft.speed,
      trig: { pitch: craft.pitch & 0x3_ff, yaw: craft.yaw & 0x3_ff }
    });
    this.pool = result.pool;
    this.script = { ...this.script, encounter: result.gate };
    const k = program.constants;
    for (const event of result.events) {
      switch (event) {
        case 'fire':
          this.effects.push({ cue: 'shot', type: 'sound-request' });
          break;
        case 'kill':
          // `$050B4A`–`$050B64`: the shot programme, the short flash and `$31` through the
          // shortened helper `$054808`.
          this.effects.push({ cue: 'shot', type: 'sound-request' });
          this.flashWord = k.killFlash & 0xff_ff;
          this.presentSystem(
            `system-string-${k.killString}` as SystemMessageId
          );
          break;
        case 'ship-fire':
          this.effects.push({ cue: 'thud', type: 'sound-request' });
          break;
        case 'steer':
          break;
        case 'zap':
          // `$050DFA`–`$050E0A`: the zapped programme, then the noise loop, which turns one table
          // word. The string, the flash and the death state follow once it returns.
          this.effects.push({ cue: 'zap', type: 'sound-request' });
          this.script = zapNoise(this.script);
          this.death = 0;
          this.deathCause = 'zap';
          this.deathMessage = false;
          break;
      }
    }
  }

  /// `$051D74`–`$051D94`, in the VBL handler: the flash word shifts left once a tick, and a set
  /// bit shifted out paints the view white for that tick.
  private tickFlash(): void {
    this.flashWhite = (this.flashWord & 0x80_00) !== 0;
    this.flashWord = (this.flashWord << 1) & 0xff_ff;
  }

  /// The ticks from a zap to the death loop: the noise loop, then the fade's steps, each after
  /// its VBL waits (`$050FAC`–`$050FF4`).
  private deathEnd(): number {
    const k = this.encounterProgram!.constants;
    return (
      this.content.doc.time.zapNoiseTicks + (k.fadeSteps + 1) * (k.fadeWait + 1)
    );
  }

  /// One tick from a zap on. The noise loop returns into the rest of the zap, which presents
  /// `$30` and sets the flash word, and the next pass enters the death sequence at once. Once
  /// the fade has run, the loop at `$051016` presents `$21` as soon as the row is free
  /// (`$05509C` waits for it) and then waits for a restore.
  private tickDeath(): void {
    const k = this.encounterProgram!.constants;
    const noise = this.content.doc.time.zapNoiseTicks;
    const death = this.death!;
    if (death === noise && this.deathCause === 'zap') {
      this.presentSystem(`system-string-${k.zapString}` as SystemMessageId);
      this.flashWord = k.zapFlash & 0xff_ff;
    }
    if (death >= this.deathEnd()) {
      if (!this.deathMessage && this.script.message === null) {
        this.presentSystem(`system-string-${k.deathString}` as SystemMessageId);
        this.deathMessage = this.script.message !== null;
      }
      return;
    }
    this.death = death + 1;
  }

  private screen(): DamoclesScreen {
    const death = this.death;
    if (death === null || this.encounterProgram === null) {
      return {
        dead: false,
        fade: 0,
        mask: this.paletteMask,
        noise: false,
        sights: this.liveCarriedSlot(SIGHTS_SLOT),
        white: this.flashWhite
      };
    }
    const k = this.encounterProgram.constants;
    const noise = this.content.doc.time.zapNoiseTicks;
    const dead = death >= this.deathEnd();
    return {
      dead,
      fade:
        death < noise
          ? 0
          : Math.min(
              k.fadeSteps + 1,
              Math.floor((death - noise) / (k.fadeWait + 1))
            ),
      mask: this.paletteMask,
      noise: death < noise,
      sights: !dead && this.liveCarriedSlot(SIGHTS_SLOT),
      white: this.flashWhite
    };
  }

  /// `$059268`, the frame an arrival is raised: aboard over the landing point `$04E936` on the
  /// Body at `offset`, 25,165,824 up, with the throttle, speed, pitch and yaw the pass left. The
  /// Body is bound as a switch binds it (ADR 0046), but at the recovered point rather than an
  /// arrival Pose (ADR 0052). The destination's turn comes from the clock every Body shares,
  /// solved from the Body the craft left. The landing queues the Body's trigger, `body + $1F`.
  private landCraft(
    program: CraftProgram,
    frame: SpaceFrame,
    offset: number
  ): void {
    const index = offset / 4;
    const bodyId = `body-${index}`;
    if (this.destroyedBodies.includes(bodyId)) {
      return;
    }
    const body = this.scannedBodies()[index]!;
    const turn = this.turnOf(index);
    const point = landingPoint(program.arithmetic, frame.space, body, turn);
    const surface = this.surfaceFor(bodyId);
    this.space = null;
    this.spaceEntry = null;
    this.enterSurface(surface);
    this.bodyTurn = turn;
    this.subStellar = point.terminator;
    this.boundPlacement = null;
    this.regionIndex = null;
    this.floor = 0;
    this.floorSurface = null;
    this.arrivalFloor = null;
    this.attachments = new Map();
    this.doorway = null;
    this.doorsMoving = false;
    this.boardedFrom = undefined;
    // `$56488` binds the Body at the point before the support search reads its boxes.
    const over = inIslandFrame(
      { ...frame.craft, x: point.x, y: program.constants.landingY, z: point.z },
      surface
    );
    this.pose = { ...this.poseFromCraft(over), body: bodyId };
    this.bindAt(this.pose);
    this.craft = inIslandFrame(
      land(program, frame.craft, point, this.boundBoxes()),
      surface
    );
    this.pose = this.poseFromCraft(this.craft);
    this.regionIndex = this.regionAt(this.pose);
    this.readBody();
    const trigger = landingTrigger(offset);
    if (trigger !== null) {
      // The Body's landing message, which draws its random skip here (#576).
      const transition = fireTrigger(this.script, trigger, this.scriptRules);
      this.script = transition.state;
      this.effects.push(...transition.effects);
    }
  }

  /// Body number `body`'s rotation accumulator now: the current Body's carried along the clock
  /// every Body turns by, or the first world's where the current turn is off it. VOID's is
  /// Eris's (#1017).
  private turnOf(body: number): number {
    const index = Number(turnBodyOf(`body-${body}`).slice(5));
    const bodies = this.content.catalogue.craft!.bodies;
    const from = Number(
      /^body-(\d+)$/.exec(turnBodyOf(this.pose.body))?.[1] ?? -1
    );
    const start = this.bodyTurnOrigins?.[from] ?? bodies[from]?.turn;
    const to = {
      rate: this.rateOf(`body-${index}`),
      start: this.bodyTurnOrigins?.[index] ?? bodies[index]!.turn
    };
    return (
      (start === undefined
        ? null
        : turnOnClock(
            { rate: this.rotationRate(), start, turn: this.bodyTurn },
            to
          )) ?? to.start
    );
  }

  /// Esc aboard on the ST (`$055822`): the launch. It is silent on the ground and in space, and
  /// presents system string 21 for a craft that cannot fly in space. A launch asks for the key
  /// effect `$054848`.
  launchCraft(): void {
    const program = this.craftProgram;
    const craft = this.craft;
    if (
      program === null ||
      craft === null ||
      this.craftHeld !== null ||
      this.death !== null
    ) {
      return;
    }
    const result = launch(
      program,
      program.slots[this.craftSlot]!,
      craft,
      this.space !== null
    );
    switch (result.outcome) {
      case 'launched':
        this.craft = result.state;
        this.effects.push({ cue: 'throttle', type: 'sound-request' });
        break;
      case 'refused':
        this.presentSystem('system-string-21');
        break;
      case 'ignored':
        break;
    }
  }

  /// `$057D16`–`$057D60`, after the landing handler has set the craft down and stopped it: the
  /// island answer masked with the Body's `$794A` decides. Land runs the leave path and the
  /// noise `$04C5A8`; sea keeps the player aboard under `$04C016`. `$794A`'s high byte is `$FF`
  /// on Eris, the only Body it is recovered for, so the port takes the answer unmasked.
  /// Not modelled: the engine flag `$7C0C`, `$78EE`, and the pause `$051036`.
  private touchDown(): void {
    // `$057D16` measures the scene cell afresh before `$057D1A` classifies.
    this.switchedFrom = null;
    const sea =
      classifyPosition(this.surface, this.pose.position, this.selectedIsland())
        .kind === 'sea';
    if (sea) {
      this.effects.push({ cue: 'splash', type: 'sound-request' });
      return;
    }
    this.effects.push({ cue: 'blast', type: 'sound-request' });
    this.leave();
  }

  /// `$0555B8`: a key the input poll read, as its ST make code. Every key is written to the latch
  /// `$7B61`, whatever it then does, and a prompt reads it on its next frame (#612).
  keyMake(code: number): void {
    this.script = latchKey(this.script, code);
  }

  /// A throttle key aboard (`$0556AA`): the table entry at `$0557D6` for the ST scancode. Space's
  /// `$80` writes the zero and leaves the speed to decay. A change asks for the key effect
  /// `$054848`; the same value again writes nothing. A write clears the launch swing `$7B0C`.
  /// The trim `$7A1C` it clears is not modelled.
  throttleKey(scancode: number): void {
    const program = this.craftProgram;
    const craft = this.craft;
    if (program === null || craft === null || this.death !== null) {
      return;
    }
    const entry = program.throttleKeys.find(
      key => key.scancode === scancode
    )?.entry;
    if (entry === undefined) {
      return;
    }
    const throttle = throttleForEntry(craft, entry, program.constants);
    if (throttle === undefined) {
      return;
    }
    this.craft = { ...craft, swing: false, throttle };
    this.effects.push({ cue: 'throttle', type: 'sound-request' });
  }

  /// The pad's shoulder buttons aboard (ADR 0059): the throttle key a notch down or up, pressed.
  throttleNotchStep(direction: -1 | 1): void {
    const program = this.craftProgram;
    const craft = this.craft;
    if (program === null || craft === null) {
      return;
    }
    const scancode = throttleNotchKey(program, craft, direction);
    if (scancode !== undefined) {
      this.throttleKey(scancode);
    }
  }

  /// `-` and `=` aboard (`$05575E`, `$055798`): the throttle scaled down or up a step.
  throttleScale(direction: -1 | 1): void {
    const program = this.craftProgram;
    const craft = this.craft;
    if (program === null || craft === null || this.death !== null) {
      return;
    }
    const next =
      direction < 0 ? throttleDown(program, craft) : throttleUp(program, craft);
    if (next === undefined) {
      return;
    }
    this.craft = next;
    this.effects.push({ cue: 'throttle', type: 'sound-request' });
  }

  /// `B`: the board gate `$054302`–`$05434E`, its eight tests in the Reference Build's order
  /// (docs/design/damocles-boarding-admission.md). The first that fails decides; every refusal
  /// but the key test's is silent and changes nothing.
  board(): { readonly kind: 'boarded' | 'refused' } {
    // From a zap on, the main loop reads no key but the death loop's.
    if (this.death !== null) {
      return { kind: 'refused' };
    }
    // 1. The nearest drawn object is inside the board reach, which is not the Take's.
    const selected = this.nearestCandidate(BOARD_REACH);
    // 2. The Selection names an instance. Slot 0 is no published instance.
    const instance =
      selected === undefined ? undefined : this.instanceFor(selected.id);
    if (selected === undefined || instance === undefined) {
      return { kind: 'refused' };
    }
    // 3. The current structure region's flags have bit 14 set, or no region is current.
    const region =
      this.regionIndex === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[this.regionIndex];
    if (region !== undefined && (region.flags & 0x40_00) === 0) {
      return { kind: 'refused' };
    }
    // 4. Slots 1 to 22: the chooser's admission is published for exactly those.
    const boarding = instance.boarding;
    if (boarding === null || boarding.admission === null) {
      return { kind: 'refused' };
    }
    // 5. On foot. 6. Not on the VOID staging Body.
    if (this.occupied !== null || this.pose.body === VOID_BODY) {
      return { kind: 'refused' };
    }
    // 7. The key test asks the Carried Stack for the paired object; unkeyed and seatable
    // admissions need none. A missing pair can never be carried.
    if (
      boarding.admission === 'paired' &&
      (boarding.pairedInstance === null ||
        !this.liveCarriedInstance(boarding.pairedInstance))
    ) {
      const refusal = BOARD_REFUSALS.find(id => id === boarding.refusal);
      if (refusal === undefined) {
        throw new Error(
          `Damocles cannot present board refusal ${boarding.refusal}`
        );
      }
      this.presentSystem(refusal);
      return { kind: 'refused' };
    }
    // 8. The model guard: the model opens with the single-Y-turn orientation command.
    if (!boarding.boardable) {
      return { kind: 'refused' };
    }

    // `$054350`–`$0543BA`, in one step. The Carried Stack is unchanged: boarding does not
    // consume the Vehicle Key.
    const previous = this.residenceFor(instance.id);
    // Free Look does not come aboard: the seat takes the view's own pitch.
    this.recentreLook();
    this.boardedFrom = this.residence.get(instance.id);
    this.residence.set(instance.id, {
      kind: 'occupied',
      placementClass: previous?.placementClass ?? instance.placementClass ?? 0
    });
    this.occupied = instance.id;
    // `$054368`'s `bclr #7,$7A64` ends a running countdown; a warning held indoors stays held.
    // `$054358` arms the restore `$04C220` on channel C, which replaces the alarm. The port does
    // not ask for the restore on boarding, so it silences channel C instead when an alarm runs.
    this.silenceCountdown();
    if (this.hazard.kind === 'counting') {
      this.hazard = CLEAR;
    }
    // The instance angle byte, 256 a turn, becomes the yaw word, 1024 a turn, with no model
    // bias ($054390). The craft words take the seat; pitch is not written, so the view keeps
    // the on-foot pitch.
    this.seat(
      instance.id,
      {
        ...this.pose,
        position: {
          x: selected.position.x,
          y: selected.position.y + this.rules.eyeHeight,
          z: selected.position.z
        }
      },
      (this.angleByte(instance.id) * 4) & 0xff_ff
    );
    this.pose = this.poseFromCraft(this.craft!);
    // The region the player boarded from stays current while seated: boarding the AUTHOR'S
    // CHAIR from selector 27 left `$7AFC` at 27 (docs/research/damocles-endgame.md, #1047).
    // `bindAt` takes a region afresh only where the seat is in another structure's cell.
    this.bindAt(this.pose);
    return { kind: 'boarded' };
  }

  /// `L`: the leave path `$05449C`–`$05450E`. Its four tests refuse silently.
  leave(): { readonly kind: 'left' | 'refused' } {
    // 1. Aboard.
    const instance = this.occupied;
    if (instance === null || this.death !== null) {
      return { kind: 'refused' };
    }
    // 2. The occupied object is in ground contact `$7ACA` ($0544A8).
    // 3. Not at sea by the island classification `$78A6` publishes. 4. Not on the VOID
    // staging Body.
    if (
      this.craft?.contact === 0 ||
      this.publishedLandSea() === 'sea' ||
      this.pose.body === VOID_BODY
    ) {
      return { kind: 'refused' };
    }
    const occupied = this.residence.get(instance);
    // Leave takes the region at the seat before the residence is written: L on the AUTHOR'S
    // CHAIR rebound `$7AFC` from 27 to 32, the chair's own (#1047), and the chair went back to
    // its residence there.
    this.bindAt(this.pose);
    this.enterRegion(this.regionAt(this.pose));
    const placed = this.directResidence();
    if (
      placed.kind === 'structure' &&
      !validStructureResidence(this.content.catalogue, placed)
    ) {
      // Authored: a structure placement the session cannot hold would lose the object, so it
      // returns where boarding found it, however far it was driven.
      this.restoreBoardedFrom(this.residence, instance);
    } else {
      this.residence.set(instance, placed);
    }
    // The stop preset runs and roll and pitch are levelled ($0544C2-$0544CC). The instance angle
    // byte takes the yaw ÷ 4 ($0544FA).
    if (this.craft !== null) {
      this.angleBytes.set(instance, (this.craft.yaw >> 2) & 0xff);
    }
    this.pose = {
      body: this.pose.body,
      heading: this.pose.heading,
      pitch: 0,
      position: this.pose.position
    };
    this.freeLookPitch = 0;
    this.craft = null;
    this.craftHeld = null;
    this.space = null;
    this.spaceEntry = null;
    this.occupied = null;
    this.boardedFrom = undefined;
    // On foot the session classifies afresh from the Pose, so the switch frame's cell goes too.
    this.switchedFrom = null;
    // `$0544DA`: on foot, the hazard evaluator runs.
    this.evaluateHazard();
    return { kind: 'left' };
  }

  take(): { readonly kind: 'refused' | 'took' } {
    // Authored: no capture shows a Take completing aboard (#407).
    if (this.occupied !== null || this.death !== null) {
      return { kind: 'refused' };
    }
    const selection = this.selection();
    if (selection.kind === 'none' || !selection.inRange) {
      return { kind: 'refused' };
    }
    return this.takeInstance(selection.instance).kind === 'took'
      ? { kind: 'took' }
      : { kind: 'refused' };
  }

  /// Take one object slot without requiring it to be selected or in reach.
  ///
  /// This is the Shell Console's remote equivalent of reaching, as Targ's `takeObject` is: it
  /// skips only the selection and its range, while the handling byte, the Carried Stack limit
  /// and the pickup triggers still apply as a Take's do.
  takeObject(slot: number): DamoclesTakeObjectOutcome {
    const id = `object-slot-${slot}`;
    const instance = this.instanceFor(id);
    if (slot === 0 || instance === undefined) {
      return { kind: 'missing', slot };
    }
    const residence = this.residenceFor(id);
    if (this.carried.includes(id) || residence?.kind === 'carried') {
      return { kind: 'alreadyCarried', slot };
    }
    if (
      residence === undefined ||
      residence.kind === 'occupied' ||
      this.destroyedBodies.includes(residence.body)
    ) {
      return { kind: 'gone', slot };
    }
    if (this.occupied !== null) {
      return { kind: 'busy', reason: 'the player is aboard; leave first' };
    }
    if (this.death !== null) {
      return { kind: 'busy', reason: 'the player is dead' };
    }
    return this.takeInstance(id);
  }

  /// Move one object slot to where a Drop would place it, leaving the Carried Stack alone.
  ///
  /// The Shell Console's `fetch`: a move rather than an acquisition, so of a Take's rules only
  /// fixed in place stands — weight, capacity and the pickup triggers do not — and the Drop's
  /// own placement decides whether there is room. Nothing scrolls, so neither does the label.
  fetchObject(slot: number): DamoclesFetchObjectOutcome {
    const id = `object-slot-${slot}`;
    const instance = this.instanceFor(id);
    if (slot === 0 || instance === undefined) {
      return { kind: 'missing', slot };
    }
    const residence = this.residenceFor(id);
    if (this.carried.includes(id) || residence?.kind === 'carried') {
      return { kind: 'alreadyCarried', slot };
    }
    if (
      residence === undefined ||
      residence.kind === 'occupied' ||
      this.destroyedBodies.includes(residence.body)
    ) {
      return { kind: 'gone', slot };
    }
    if (this.occupied !== null) {
      return { kind: 'busy', reason: 'the player is aboard; leave first' };
    }
    if (this.death !== null) {
      return { kind: 'busy', reason: 'the player is dead' };
    }
    if (this.scrollCounter !== 0) {
      return { kind: 'busy', reason: 'the Carried Stack is still scrolling' };
    }
    const handling = instance.handling;
    if (
      this.pose.body === VOID_BODY ||
      handling === null ||
      handling === undefined ||
      ((handling.byte & 0x10) !== 0 && !this.liveCarriedSlot(0))
    ) {
      return { kind: 'fixedInPlace', slot };
    }
    const placed = this.dropResidence(id, { quiet: true });
    if (placed === undefined) {
      return { kind: 'noRoom', slot };
    }
    this.placeResident(id, placed);
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'drop', type: 'sound-request' });
    }
    return { kind: 'fetched', slot };
  }

  /// The Take once its target is chosen, from the handling byte to the commit.
  private takeInstance(instanceId: string): DamoclesTakeObjectOutcome {
    const instance = this.instanceFor(instanceId);
    const handling = instance?.handling;
    const slot = this.slotOf(instanceId);
    if (slot === 0) {
      return { kind: 'missing', slot };
    }
    if (
      this.pose.body === VOID_BODY ||
      handling === null ||
      handling === undefined
    ) {
      return { kind: 'fixedInPlace', slot };
    }
    if (this.scrollCounter !== 0) {
      return { kind: 'busy', reason: 'the Carried Stack is still scrolling' };
    }
    const refusal = takeRefusal(
      handling.byte,
      held => this.liveCarriedSlot(held),
      this.carried.length,
      this.capacity()
    );
    if (refusal === 'tooHeavy') {
      this.presentSystem('system-string-2');
    }
    if (refusal === 'handsFull') {
      return { kind: 'handsFull' };
    }
    if (refusal !== null) {
      return { kind: refusal, slot };
    }
    // `$05424A`, test 10: the Offered Object is taken only in its trading room, as a Purchase.
    if (slot === this.tradingPost.offered) {
      if (!this.tradingRoomHere()) {
        return { kind: 'notForSale', slot };
      }
      const bought = purchase(this.tradingPost, slot, this.script.balance);
      if (bought.kind === 'unaffordable') {
        this.presentSystem('system-string-12');
        return { kind: 'unaffordable', slot };
      }
      if (bought.kind === 'bought') {
        this.tradingPost = bought.state;
        this.script = { ...this.script, balance: bought.balance };
      }
    }
    const previous = this.residenceFor(instanceId);
    const carriedResidence: Residence = {
      kind: 'carried',
      placementClass: previous?.placementClass ?? instance?.placementClass ?? 0
    };
    this.takeIntoStackBytes(instanceId);
    this.carried = [instanceId, ...this.carried];
    if (instanceId === 'object-slot-108' && this.briefcaseStore.length > 0) {
      this.carried = [
        instanceId,
        ...this.carried.slice(1),
        ...this.briefcaseStore
      ];
      for (const stored of this.briefcaseStore) {
        const storedInstance = this.instanceFor(stored);
        this.residence.set(stored, {
          kind: 'carried',
          placementClass: storedInstance?.placementClass ?? 0
        });
      }
      this.briefcaseStore = [];
    }
    this.residence.set(instanceId, carriedResidence);
    this.script = settleCarried(this.script, this.slotOf(instanceId));
    this.scrollCounter = -16;
    // $0543D2 walks the object-to-trigger table for every committed pickup, not just the key.
    const trigger = TRIGGER_FOR_RESIDENT[instanceId];
    if (trigger !== undefined) {
      const transition = fireTrigger(this.script, trigger, this.scriptRules);
      this.script = transition.state;
      this.effects.push(...transition.effects);
    }
    if (this.tradingRoomHere()) {
      this.quoteInTradingRoom();
    }
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'take', type: 'sound-request' });
    }
    return { kind: 'took', slot };
  }

  rotateForward(): { readonly kind: 'refused' | 'rotated' } {
    return this.rotateStack(1);
  }

  rotateBackward(): { readonly kind: 'refused' | 'rotated' } {
    return this.rotateStack(-1);
  }

  /// `$04DC74` forward and `$04DCF6` backward. A rotation moves the Carried Stack and plays its
  /// sound only when no scroll is in progress (`$04DC7A`, `$04DCFC`) and something is carried
  /// (`$04DC80`, `$04DD02`). Every refusal branches to the same quote as a rotation, `$04DCC6`,
  /// so a press in the trading room always quotes the head byte: with empty hands, the Stale Head.
  private rotateStack(direction: 1 | -1): {
    readonly kind: 'refused' | 'rotated';
  } {
    if (this.death !== null) {
      return { kind: 'refused' };
    }
    const moves = this.scrollCounter === 0 && this.carried.length > 0;
    if (moves) {
      this.carried =
        direction === 1
          ? rotateForward(this.carried)
          : rotateBackward(this.carried);
      this.stackBytes = withLiveSlots(
        this.stackBytes,
        this.carried.map(item => this.slotOf(item))
      );
      this.scrollCounter = 16 * direction;
      if (this.soundPermitted()) {
        this.effects.push({ cue: 'take', type: 'sound-request' });
      }
    }
    if (this.tradingRoomHere()) {
      this.quoteInTradingRoom();
    }
    return { kind: moves ? 'rotated' : 'refused' };
  }

  /// A Head Command (#598). Open acts on the Carried Stack's head, and Read, Next and Previous
  /// on the document it opened. Each that acts plays the key click `$054848`. Nothing pauses:
  /// the keypad reaches `$04D3D2` before the occupancy test, so on foot, aboard and in space
  /// alike. From a zap on the main loop is blocked, so no key is read.
  headCommand(command: HeadCommand): {
    readonly kind:
      | 'closed'
      | 'computed'
      | 'ignored'
      | 'opened'
      | 'paged'
      | 'read'
      | 'switched';
  } {
    if (this.death !== null) {
      return { kind: 'ignored' };
    }
    const head = this.carried[0];
    const headSlot = head === undefined ? undefined : this.slotOf(head);
    // `$04D262`: Open on the computer from the chair fires the warning first, whether or not the
    // computer is already open.
    if (
      command === 'open' &&
      this.headCommands.box.steps === 0 &&
      headSlot === AUTHORS_COMPUTER_SLOT &&
      this.seatedAtComputer()
    ) {
      this.fireEnding(COMPUTER_WARNING_TRIGGER);
    }
    const outcome = headCommand(
      this.headCommands,
      command,
      headSlot,
      this.content.documents,
      readPending(this.script),
      this.seatedAtComputer(),
      this.safeGate
    );
    if (outcome.kind === 'ignored') {
      return outcome;
    }
    if (outcome.kind === 'switch') {
      return { kind: this.throwSwitch(switchBit(outcome.row), outcome.on) };
    }
    if (outcome.kind === 'computer') {
      return { kind: this.computerKey(outcome.key) };
    }
    if (outcome.kind === 'timedDetonator') {
      return { kind: this.timedDetonatorKey(outcome.key) };
    }
    this.headCommands = outcome.state;
    if (outcome.kind === 'read') {
      this.script = queueRead(
        this.script,
        documentMessageId(outcome.slot, outcome.item)
      );
    }
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'throttle', type: 'sound-request' });
    }
    return { kind: outcome.kind };
  }

  private centreBox(): CentreBoxSnapshot {
    const { box, open } = this.headCommands;
    return {
      from: documentPanel(
        this.content,
        box.from,
        box.steps === 0 ? (open?.item ?? null) : box.fromItem,
        this.switches,
        this.computer,
        this.timedDetonator,
        this.aToZLocation()
      ),
      steps: box.steps,
      to: documentPanel(
        this.content,
        box.to,
        null,
        this.switches,
        this.computer,
        this.timedDetonator,
        this.aToZLocation()
      )
    };
  }

  /// Whether Open would act on the Carried Stack's head, which is the pointer's hover cue (#599).
  get headOpens(): boolean {
    const head = this.carried[0];
    return (
      this.death === null &&
      opensHead(
        head === undefined ? undefined : this.slotOf(head),
        this.content.documents,
        this.seatedAtComputer(),
        this.safeGate
      )
    );
  }

  /// Whether the run toggle is on.
  get running(): boolean {
    return this.runMode;
  }

  /// The run key: latch running on, or off again.
  toggleRunning(): void {
    this.runMode = !this.runMode;
  }

  /// Level the view Free Look tilted: the recentre control, and turning Extended Controls off.
  /// The Pose keeps whatever pitch it had of its own.
  recentreLook(): void {
    if (this.freeLookPitch !== 0) {
      this.pose = { ...this.pose, pitch: this.levelPitch };
      this.freeLookPitch = 0;
    }
  }

  /// Tilt the view on foot by the Intent's Free Look for `seconds`.
  private look(seconds: number): void {
    const pitch = freeLook(this.freeLookPitch, this.intent.look, seconds);
    if (pitch === this.freeLookPitch) {
      return;
    }
    if (this.freeLookPitch === 0) {
      this.levelPitch = this.pose.pitch;
    }
    this.freeLookPitch = pitch;
    this.pose = { ...this.pose, pitch: this.levelPitch + pitch };
  }

  /// Whether a document is open on the centre box.
  get documentOpen(): boolean {
    return this.headCommands.open !== null;
  }

  /// Close the open document as a drop of it does, and scroll the logo back. The original has
  /// no key for this: Escape uses it first, before a second Escape opens the System Menu, which
  /// is one of the #595 Accommodations.
  closeDocument(): { readonly kind: 'closed' | 'ignored' } {
    if (this.headCommands.open === null) {
      return { kind: 'ignored' };
    }
    this.headCommands = closeDocument(this.headCommands);
    return { kind: 'closed' };
  }

  private supportResidence(support: {
    readonly id: string;
    readonly position: {
      readonly x: number;
      readonly y: number;
      readonly z: number;
    };
  }): PlacedResidence | undefined {
    const residence = this.residenceFor(support.id);
    if (
      residence === undefined ||
      residence.kind === 'carried' ||
      residence.kind === 'occupied'
    ) {
      return undefined;
    }
    const model = modelSummaryById(
      this.content.catalogue,
      this.instanceFor(support.id)?.model
    );
    const top = model?.supportTop;
    if (top === undefined || top === null) {
      return undefined;
    }
    const position = { ...support.position, y: support.position.y + top };
    if (position.y > this.pose.position.y) {
      return undefined;
    }
    if (residence.kind === 'surface') {
      return { ...residence, position };
    }
    return {
      ...residence,
      position: {
        x: position.x - (this.boundPlacement?.position.x ?? 0),
        y: position.y - (this.boundPlacement?.position.y ?? 0),
        z: position.z - (this.boundPlacement?.position.z ?? 0)
      }
    };
  }

  /// Where a Drop of `head` would place it, or undefined when there is no room.
  ///
  /// A console fetch passes `quiet`, so the refusal is reported in the console rather than on
  /// the Benson Panel; its object is still placed, so it must not be its own support.
  private dropResidence(
    head: string,
    { quiet = false }: { readonly quiet?: boolean } = {}
  ): PlacedResidence | undefined {
    const noRoom = (): undefined => {
      if (!quiet) {
        this.presentSystem('system-string-9');
      }
      return undefined;
    };
    const selected = this.nearestCandidate(128, head);
    const support =
      selected === undefined || selected.id === 'object-slot-74'
        ? undefined
        : this.instanceFor(selected.id);
    const dropped = this.instanceFor(head);
    const droppedHandling = dropped?.handling;
    if (support !== undefined) {
      const supportHandling = support.handling;
      if (
        droppedHandling === null ||
        droppedHandling === undefined ||
        supportHandling === null ||
        supportHandling === undefined ||
        (!this.liveCarriedSlot(39) &&
          (droppedHandling.requiredSupportRank === 0 ||
            supportHandling.suppliedSupportRank === 0 ||
            supportHandling.suppliedSupportRank <
              droppedHandling.requiredSupportRank))
      ) {
        return noRoom();
      }
      // `$0546A4`-`$0546CA` copies the support's placement: its X/Z, body, level, region
      // byte and placement class (`$0546C4`), so the dropped object takes the support's class.
      const placed = this.supportResidence(selected!);
      if (placed === undefined) {
        return noRoom();
      }
      if (
        placed.kind === 'structure' &&
        !validStructureResidence(this.content.catalogue, placed)
      ) {
        return noRoom();
      }
      return placed;
    }

    // `$05462A`: the direct path refuses silently without ground contact. On foot the player
    // is always in contact; aboard, a craft off the ground has cleared it (#357).
    if (this.craft !== null && this.craft.contact === 0) {
      return undefined;
    }
    // Aboard, `$7AAE` is not 1: the handler skips the interior group search ($05453A) and
    // direct placement writes insertion group zero, the surface placement. The zone is still
    // taken against the bound structure.
    const placed =
      this.occupied === null
        ? this.directResidence()
        : this.directResidence(this.pose, this.boundPlacement, null);
    if (placed.kind === 'surface') {
      return placed;
    }
    if (
      !admitsInsertionGroup(
        this.content.catalogue,
        placed.parent,
        placed.level,
        placed.insertionGroup
      ) ||
      !validStructureResidence(this.content.catalogue, placed)
    ) {
      return noRoom();
    }
    return placed;
  }

  /// `$0546CC`, the direct-placement Drop: the point one eye height below the Pose, on the
  /// surface where no structure region is current or the region's flags have bit 14 set, and
  /// otherwise in the bound structure at the current region's insertion group. The Drop's own
  /// checks are the caller's; leaving enters here after them.
  private directResidence(
    pose = this.pose,
    structure = this.boundPlacement,
    regionIndex = this.regionIndex,
    floor = this.floor
  ): PlacedResidence {
    const region =
      regionIndex === null
        ? undefined
        : structure?.selection?.structure.regions[regionIndex];
    const exterior = region !== undefined && (region.flags & 0x40_00) !== 0;
    // `$0546FC` copies $7A39, which the Drop ($054520) and leave ($05449C) paths both
    // recompute from the Pose first: the zone against the bound structure's extent (#356).
    const placementClass = placementZone(pose.position, structure);
    if (structure === null || exterior || regionIndex === null) {
      return {
        body: pose.body,
        kind: 'surface',
        placementClass,
        position: {
          x: pose.position.x,
          y: pose.position.y - this.rules.eyeHeight,
          z: pose.position.z
        }
      };
    }
    return {
      body: pose.body,
      insertionGroup: regionIndex + 1,
      kind: 'structure',
      // The bound placement carries the structure selected by this Floor's table entry.
      level: floor,
      parent: structure.id,
      placementClass,
      position: {
        x: pose.position.x - structure.position.x,
        y: pose.position.y - this.rules.eyeHeight - structure.position.y,
        z: pose.position.z - structure.position.z
      }
    };
  }

  /// The part of a Drop that follows the object rather than the Carried Stack.
  private placeResident(id: string, residence: Residence): void {
    this.residence.set(id, residence);
    // `$054722`: dropping the armed EXPLOSIVE takes `$7A5A` where the player stands.
    const detonator = this.timedDetonator;
    if (detonator.armed && this.slotOf(id) === detonator.slot) {
      this.timedDetonator = {
        ...detonator,
        door: this.doorAround(),
        regionBlast: this.regionBlastHere(
          residence.kind === 'structure' ? residence.insertionGroup : 0
        )
      };
    }
  }

  private finishDrop(head: string, residence: Residence): void {
    // `$05465A` counts a BRIEFCASE dropped from more than ten as ten, so its contents stay.
    this.stackBytes = dropFromStack(
      this.stackBytes,
      head === 'object-slot-108'
        ? Math.min(this.carried.length, 10)
        : this.carried.length
    );
    if (head === 'object-slot-108') {
      const { carried, stored } = briefcaseDrop(this.carried);
      this.carried = carried;
      this.briefcaseStore = stored;
      for (const stored of this.briefcaseStore) {
        this.residence.delete(stored);
      }
    } else {
      this.carried = this.carried.slice(1);
    }
    this.placeResident(head, residence);
    this.script = settleCarried(this.script, this.slotOf(head));
    this.scrollCounter = 16;
    // `$054662` writes -1 over `$7882` and the latch `$7884`, so a Transporter dropped round the
    // player does not fire: it holds until a frame finds them outside every cube (#1007).
    this.transporterLatch = -1;
    // `$054696`: the dropped object no longer protects, so the evaluator runs again.
    this.evaluateHazard();
    const slot = this.slotOf(head);
    this.droppedTransporter =
      slot >= FIRST_TRANSPORTER && slot <= LAST_TRANSPORTER ? slot : 0;
    // `$05468E`: dropping the open object closes it and scrolls the logo back.
    if (this.slotOf(head) === this.headCommands.open?.slot) {
      this.headCommands = closeDocument(this.headCommands);
    }
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'drop', type: 'sound-request' });
    }
  }

  /// `$054562`-`$05457A`: in the trading room a Drop is a Sale, credited and marked before the
  /// support and placement checks, so a placement refused after it keeps both. False when the
  /// Sale is refused because the post already offers an object.
  private sellInTradingRoom(head: string): boolean {
    if (!this.tradingRoomHere()) {
      return true;
    }
    const sale = sell(this.tradingPost, this.slotOf(head), this.script.balance);
    if (sale.kind === 'refused') {
      this.presentSystem('system-string-11');
      return false;
    }
    this.tradingPost = sale.state;
    this.script = { ...this.script, balance: sale.balance };
    return true;
  }

  drop(): { readonly kind: 'dropped' | 'refused' } {
    const head = this.carried[0];
    if (
      head === undefined ||
      this.pose.body === VOID_BODY ||
      this.scrollCounter !== 0 ||
      this.death !== null
    ) {
      return { kind: 'refused' };
    }
    if (this.pendingBriefcaseDrop !== null) {
      if (
        this.script.message !== null ||
        this.script.execution !== null ||
        this.pendingBriefcaseDrop.head !== head
      ) {
        return { kind: 'refused' };
      }
      // The warning may outlive movement or a workspace change. Its saved placement
      // is not authority for a later Drop: run the live trade, support and placement gates
      // again. A Sale the first Drop already credited left the head offered, so it is not run
      // twice.
      if (
        this.tradingPost.offered !== this.slotOf(head) &&
        !this.sellInTradingRoom(head)
      ) {
        return { kind: 'refused' };
      }
      const residence = this.dropResidence(head);
      if (residence === undefined) {
        return { kind: 'refused' };
      }
      this.pendingBriefcaseDrop = null;
      this.finishDrop(head, residence);
      return { kind: 'dropped' };
    }
    if (!this.sellInTradingRoom(head)) {
      return { kind: 'refused' };
    }
    const residence = this.dropResidence(head);
    if (residence === undefined) {
      return { kind: 'refused' };
    }
    if (head === 'object-slot-108' && this.carried.length > 10) {
      this.pendingBriefcaseDrop = { head, residence };
      this.presentSystem('system-string-1');
      return { kind: 'refused' };
    }
    this.finishDrop(head, residence);
    return { kind: 'dropped' };
  }

  /// Switch to another Body, naming a Pose id or a Body with exactly one admitted Pose.
  ///
  /// One commit. Before it nothing happened; after it the current Body, the Pose and the bound
  /// Structure Workspace have all moved together. There is no transit, no duration and no
  /// animation, because none is recovered and none is play.
  ///
  /// Validate, then commit: the resolution and the surface are both computed before any field
  /// is replaced, so a decline leaves the live session exactly as it was. A half-switched
  /// session is not a state this contract admits.
  ///
  /// What it does not touch: the Carried Stack, which is body-independent by the original's own
  /// rule because carried objects hold body byte $78 (VOID); Object Residence, which is
  /// body-scoped and materialises lazily, so a Body never visited has no state to correct; and
  /// the Damocles Script, which is neither cancelled, restarted nor advanced. It stores no
  /// workspace binding -- binding is recomputed from the Pose exactly as walking does.
  switchToPose(
    name: string
  ):
    | { readonly kind: 'declined'; readonly reason: string }
    | { readonly kind: 'switched'; readonly pose: string } {
    // Authored: a switch would carry the player away from an object resident nowhere (#407).
    if (this.occupied !== null) {
      return { kind: 'declined', reason: 'the player is aboard; leave first' };
    }
    const resolution: PoseResolution = resolvePose(
      this.content.poses,
      this.content.catalogue,
      name
    );
    if (resolution.kind === 'unknown') {
      return { kind: 'declined', reason: `no Body or Pose named '${name}'` };
    }
    if (resolution.kind === 'ambiguous') {
      return {
        kind: 'declined',
        reason: `that Body has ${resolution.poses.length} admitted Poses: ${resolution.poses.join(', ')}`
      };
    }
    if (resolution.kind === 'unanchored') {
      return {
        kind: 'declined',
        reason: `${resolution.pose.id} has no recovered workspace origin`
      };
    }
    const arrival = resolution.pose;
    if (this.destroyedBodies.includes(arrival.body)) {
      return {
        kind: 'declined',
        reason: `${arrival.id} is on a destroyed Body`
      };
    }
    if (!arrival.onFoot) {
      return {
        kind: 'declined',
        reason: `${arrival.id} is not an on-foot Pose`
      };
    }
    let surface: ErisSurface;
    try {
      surface = this.surfaceFor(arrival.body);
    } catch (error) {
      return {
        kind: 'declined',
        reason: error instanceof Error ? error.message : String(error)
      };
    }
    const pose = inFrame(poseOfArrival(arrival, this.content.doc), surface);
    // The Pose lands on the Floor its capture stood on, never one read off its height (#505).
    // Where the structure in its cell is in hand its Floor Table must bind that Floor; where it
    // is not, the arrival waits for it.
    const ground = structureInCell(surface, pose.position);
    if (
      arrival.floor !== 0 &&
      ground !== undefined &&
      !this.floorBound(ground, arrival.floor)
    ) {
      return {
        kind: 'declined',
        reason: `${ground.name} binds no Floor ${arrival.floor}`
      };
    }
    // Everything that could refuse has refused. From here the commit cannot fail.
    this.arrive(surface, pose, arrival.floor);
    this.settleTransporter();
    // The port's own Body switch stands for a load (`$058EC0`): the evaluator runs.
    this.evaluateHazard();
    return { kind: 'switched', pose: arrival.id };
  }

  /// The commit a Body switch and a Transporter hop share, which cannot fail: stand at `pose` on
  /// `surface`, unbound, and let binding land on `floor` once that Floor's structure is in hand.
  /// The Body's Models stream in from here as they do after any switch.
  private arrive(surface: ErisSurface, pose: Pose, floor: number): void {
    const turn =
      pose.body === this.pose.body
        ? this.bodyTurn
        : this.turnOf(Number(pose.body.slice(5)));
    this.enterSurface(surface);
    this.pose = pose;
    this.freeLookPitch = 0;
    this.bodyTurn = turn;
    this.subStellar = null;
    this.boundPlacement = null;
    this.regionIndex = null;
    this.attachments = new Map();
    this.arrivalFloor =
      floor === 0 ? null : { cell: cellOf(pose.position, surface.grid), floor };
    this.bindAt(this.pose);
    this.readBody();
  }

  /// Prepare every placed Model on the target Body before validating an exact pin. A missing
  /// Model cannot silently turn a building into empty ground. This changes content caches only.
  static async prepareAtlasTravel(
    content: DamoclesContent,
    target: AtlasDestination
  ): Promise<void> {
    if (workspaceOriginFor(content, target.bodyId) === undefined) {
      throw new Error('This Body has no admitted arrival data.');
    }
    const errors = await content.models.prefetch(
      content.catalogue.instances
        .filter(instance => instance.location?.body === target.bodyId)
        .map(instance => instance.model)
    );
    if (errors.length > 0) {
      throw new Error(
        `Destination content could not be loaded: ${errors[0]!.message}`
      );
    }
  }

  /// Authored Atlas Travel. Validate against ground, region and Leave rules before one commit.
  travelToAtlas(
    target: AtlasDestination
  ):
    | { readonly kind: 'travelled' }
    | { readonly kind: 'declined'; readonly reason: string } {
    if (![target.x, target.z].every(Number.isFinite)) {
      return decline('The pin must have finite Body Coordinates.');
    }
    const origin = workspaceOriginFor(this.content, target.bodyId);
    const arrival = this.content.poses.poses.find(
      item => item.body === target.bodyId && item.workspaceOrigin !== null
    );
    if (
      origin === undefined ||
      arrival === undefined ||
      target.bodyId === VOID_BODY ||
      this.destroyedBodies.includes(target.bodyId)
    ) {
      return decline('This Body has no admitted arrival data.');
    }
    if (
      this.content.catalogue.instances.some(
        instance =>
          instance.location?.body === target.bodyId &&
          this.content.models.peek(instance.model) === undefined
      )
    ) {
      return decline('Destination content has not finished loading.');
    }
    const surface = erisSurfaceFrom(
      this.content.catalogue,
      this.content.models,
      this.content.doc,
      { bodyId: target.bodyId, origin }
    );
    const pose: Pose = {
      body: target.bodyId,
      heading: this.pose.heading,
      pitch: 0,
      position: inIslandFrame(
        {
          x: wrap(target.x) * surface.grid.cellUnits,
          y: this.rules.eyeHeight,
          z: wrap(target.z) * surface.grid.cellUnits
        },
        surface
      )
    };
    if (classifyPosition(surface, pose.position).kind === 'sea') {
      return decline('The pin is at sea. Choose a point on land.');
    }
    const bound = structureInCell(surface, pose.position) ?? null;
    const region =
      bound !== null && insideCentralCellHalf(pose.position, surface.grid)
        ? structureRegionAt(bound, pose, this.negateModelZ)
        : null;
    if (bound !== null && region !== null) {
      const clamped = clampStructureStep(
        bound,
        pose,
        pose,
        this.negateModelZ,
        () => 'closed',
        region
      ).pose;
      if (
        Math.abs(clamped.position.x - pose.position.x) > 0.000_001 ||
        Math.abs(clamped.position.z - pose.position.z) > 0.000_001
      ) {
        return decline('The pin is too close to a structure boundary.');
      }
    }
    if (this.occupied !== null) {
      const residence = this.directResidence(pose, bound, region, 0);
      if (
        residence.kind === 'structure' &&
        !validStructureResidence(this.content.catalogue, residence)
      ) {
        return decline('The occupied object cannot be left at this pin.');
      }
    }
    if (this.pose.body !== pose.body) {
      this.bodyTurn = this.turnOf(Number(pose.body.slice(5)));
      this.subStellar = null;
    }
    this.enterSurface(surface);
    this.surfaceModels = this.content.models.size;
    this.pose = pose;
    this.freeLookPitch = 0;
    if (this.occupied !== null && this.craft !== null) {
      // Authored: aboard, the craft is set down at the pin at rest, facing as it was, so the
      // next pass flies from the pin rather than from where the craft was.
      this.seat(this.occupied, pose, this.craft.yaw);
      this.pose = this.poseFromCraft(this.craft);
    }
    const rebinding = bound?.id !== this.boundPlacement?.id;
    this.boundPlacement = bound;
    if (bound !== null) {
      this.readFloors(bound);
    }
    this.regionIndex = region;
    this.floor = 0;
    this.floorSurface = null;
    this.arrivalFloor = null;
    this.attachments = shutAttachments(bound ?? undefined);
    this.doorway = null;
    this.ride = null;
    this.doorsMoving = false;
    this.boardedFrom = undefined;
    this.intent = IDLE;
    if (rebinding) {
      // Atlas Travel binds the destination here rather than through `bindAt`, so it installs the
      // destination Trading Post too, and the paused Atlas saves the economy it arrives at.
      this.bindTradingPostHere(bound ?? undefined);
      this.inTradingRoom = false;
    }
    this.noticeTradingRoom();
    this.settleTransporter();
    // As for a Body switch, the evaluator runs (`$058EC0`).
    this.evaluateHazard();
    return { kind: 'travelled' };
  }

  /// Land at an Eris cell's centre, keeping heading and the walk eye height.
  teleportToCell(x: number, z: number): void {
    // Authored, as the Body switch is: aboard, the occupied object is resident nowhere (#407).
    if (this.occupied !== null) {
      throw new Error('the player is aboard; leave first');
    }
    const { grid } = this.surface;
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(z) ||
      x < 0 ||
      z < 0 ||
      x >= grid.cellsPerAxis ||
      z >= grid.cellsPerAxis
    ) {
      throw new Error(
        `cell ${x}-${z} is not on Eris (0 through ${grid.cellsPerAxis - 1})`
      );
    }
    this.recentreLook();
    this.pose = {
      body: this.pose.body,
      heading: this.pose.heading,
      pitch: this.pose.pitch,
      position: {
        x: (x + grid.origin.x + 0.5) * grid.cellUnits,
        y: this.rules.eyeHeight,
        z: (z + grid.origin.z + 0.5) * grid.cellUnits
      }
    };
    this.boundPlacement = null;
    this.arrivalFloor = null;
    // On foot nothing steps the Selected Island, so a jump searches afresh where it lands.
    this.selectedIslandId = null;
    this.switchedFrom = null;
    this.bindAt(this.pose);
    this.settleTransporter();
  }

  /// The Transporter the player stands in, `$7882`: the one whose cube holds the eye, among
  /// those the frame would draw (#998). That is a surface Transporter on this Body, or one the
  /// bound structure inserts in the player's region on their Floor, a carried one in VOID's
  /// rooms included (#1017, #1022). The cube is in world axes, so neither the Transporter's
  /// heading nor the player's matters. Zero for none.
  private transporterAt(): number {
    if (this.space !== null) {
      return 0;
    }
    for (let slot = FIRST_TRANSPORTER; slot <= LAST_TRANSPORTER; slot += 1) {
      const id = transporterInstance(slot);
      const residence = this.drawnResidence(id);
      const at =
        residence === undefined ? null : this.worldPosition(id, residence);
      const bounds = this.transporterBounds(id);
      if (
        at !== null &&
        bounds !== undefined &&
        insideTransporterCube(this.pose.position, at, bounds)
      ) {
        return slot;
      }
    }
    return 0;
  }

  /// The region box the Transporter's own Model publishes, `mesh.viewGroups[0].bounds`, or
  /// undefined while the Model is not in hand, when it is not drawn either.
  private transporterBounds(id: string): CubeBounds | undefined {
    const model = this.instanceFor(id)?.model;
    return model === undefined
      ? undefined
      : this.content.models.peek(model)?.variants[0]?.mesh.viewGroups?.[0]
          ?.bounds;
  }

  /// Where `$052D42` parks `id` while it is carried, by its index in the Carried Stack, or for
  /// one left in the BRIEFCASE by the index 10 + `k` it held when the case was dropped: an
  /// ordinary resident of VOID's INVENTORY room (index below 10) or BRIEFCASE room, insertion
  /// group 1, on the Floor of the index's last digit (#1022). Undefined for an object that is
  /// neither, or while the room is not in the Catalogue.
  private parkedResidence(id: string): Residence | undefined {
    const carried = this.carried.indexOf(id);
    const stored = this.briefcaseStore.indexOf(id);
    const index =
      carried !== -1 ? carried : stored !== -1 ? 10 + stored : undefined;
    if (index === undefined) {
      return undefined;
    }
    const parked = parkedPosition(index);
    const units = this.surface.grid.cellUnits;
    const cell = {
      x: Math.floor(parked.x / units),
      z: Math.floor(parked.z / units)
    };
    const room = this.content.catalogue.instances.find(
      instance =>
        instance.location?.body === VOID_BODY &&
        Math.floor(instance.location.position[0]) === cell.x &&
        Math.floor(instance.location.position[2]) === cell.z
    );
    if (room?.location == null) {
      return undefined;
    }
    return {
      body: VOID_BODY,
      insertionGroup: 1,
      kind: 'structure',
      level: index % 10,
      parent: room.id,
      placementClass: this.instanceFor(id)?.placementClass ?? 0,
      position: {
        x: parked.x - room.location.position[0] * units,
        // A resident's Y holds its Floor's height, as `$052D42` writes 300 × the index's digit.
        y: parked.y,
        z: parked.z - room.location.position[2] * units
      }
    };
  }

  /// Where `id` is drawn from: its parked place in VOID while the player stands there and it is
  /// carried or left in the BRIEFCASE, else its Object Residence.
  private drawnResidence(id: string): Residence | undefined {
    return (
      (this.pose.body === VOID_BODY ? this.parkedResidence(id) : undefined) ??
      this.residenceFor(id)
    );
  }

  /// Where a hop to `id` lands: its parked place in VOID while it is carried or left in the
  /// BRIEFCASE, else its Object Residence (#1022).
  private landingResidence(id: string): Residence | undefined {
    return this.parkedResidence(id) ?? this.residenceFor(id);
  }

  /// Whether a hop's destination is still binding in the cell it landed in: its Floor or its
  /// structure's Models are on their way. The walk is held until it binds, as the original's
  /// one-frame hop never leaves the player outside the room's walls (#1022).
  private hopBinding(): boolean {
    const pending = this.transporterArrival;
    return (
      pending !== null &&
      (this.arrivalFloor !== null ||
        (pending.parent !== null && this.boundPlacement?.id !== pending.parent))
    );
  }

  /// `$059126`, once a frame: the first frame the player is in a cube fires it, and the latch
  /// `$7884` holds the entry slot until a frame finds them outside every cube. A hop leaves the
  /// latch holding the slot they entered, so the destination does not fire. While a hop's
  /// destination is not yet drawn, because its Models or Floor are still on their way, the
  /// latch is held rather than cleared, and the player counts as standing in it, as the
  /// original's one-frame hop never sees that gap.
  private stepTransporter(): void {
    const inside = this.transporterAt();
    this.standingIn = inside;
    const pending = this.transporterArrival;
    if (pending !== null) {
      const cell = cellOf(this.pose.position, this.surface.grid);
      if (
        inside === 0 &&
        this.hopBinding() &&
        this.pose.body === pending.body &&
        cell.x === pending.cell.x &&
        cell.z === pending.cell.z
      ) {
        this.standingIn = pending.slot;
        return;
      }
      this.transporterArrival = null;
    }
    // A Transporter dropped round the player is not tested until its Model lands: the frames
    // between would find no cube and clear the latch the Drop set.
    const dropped = this.droppedTransporter;
    if (dropped !== 0) {
      const id = transporterInstance(dropped);
      const residence = this.residenceFor(id);
      if (
        inside === 0 &&
        residence !== undefined &&
        residence.kind !== 'carried' &&
        this.transporterBounds(id) === undefined
      ) {
        return;
      }
      this.droppedTransporter = 0;
    }
    if (inside === 0) {
      this.transporterLatch = 0;
      return;
    }
    if (this.transporterLatch !== 0) {
      return;
    }
    this.transporterLatch = inside;
    const aboard = this.occupied !== null && this.craft !== null;
    // `$05913A`: on foot the stick's forward bit, aboard the speed's sign (`$797C`, the
    // mantissa word), decides whether the yaw is inverted.
    const up = aboard
      ? ringStepsUp(
          this.craft!.yaw & 0x3_ff,
          (this.craft!.speed & 0x80_00) !== 0
        )
      : ringStepsUp(this.yawFrom(this.pose), !(this.intent.walk > 0));
    const hop = ringHop(inside, up, aboard, slot => this.slotResidence(slot));
    if (hop.kind === 'none') {
      this.presentSystem('system-string-17');
      return;
    }
    if (hop.skipped) {
      this.presentSystem('system-string-18');
    }
    this.hopTo(hop.slot);
  }

  /// A Transporter slot's residence as the shared ring and digit read it. One left in the
  /// BRIEFCASE is parked in VOID like a carried one, and the craft the player is aboard has no
  /// residence while they are.
  private slotResidence(slot: number): SlotResidence {
    const id = transporterInstance(slot);
    const residence = this.residenceFor(id);
    if (residence === undefined) {
      return this.parkedResidence(id) === undefined ? 'none' : 'carried';
    }
    return residence.kind === 'occupied' ? 'none' : residence.kind;
  }

  /// Settle the latch where a commit other than a walk leaves the player: a restore, a Body
  /// switch, Atlas Travel or a teleport. A cube they now stand in counts as already entered, so
  /// it fires only once they leave it and walk in again. The latch is not in the Save.
  private settleTransporter(): void {
    this.transporterArrival = null;
    this.droppedTransporter = 0;
    this.standingIn = this.death === null ? this.transporterAt() : 0;
    this.transporterLatch = this.standingIn;
  }

  /// Whether a digit key is the Transporter's: on foot, standing in one (`$0555E4`).
  get inTransporter(): boolean {
    return (
      this.occupied === null && this.death === null && this.standingIn !== 0
    );
  }

  /// `$059184`: digit `n` names slot 64 + `n`. A slot with no residence raises string 20; any
  /// other hops, whatever the ring would skip, the slot stood in included, and a carried one or
  /// one left in the BRIEFCASE to its parked placement in VOID (#1017). The latch is neither
  /// read nor set.
  transporterKey(digit: number): {
    readonly kind: 'hopped' | 'ignored' | 'refused';
  } {
    if (!this.inTransporter) {
      return { kind: 'ignored' };
    }
    const hop = digitHop(digit, slot => this.slotResidence(slot));
    if (hop.kind === 'refused') {
      this.presentSystem('system-string-20');
      return { kind: 'refused' };
    }
    if (hop.kind === 'ignored') {
      return { kind: 'ignored' };
    }
    this.hopTo(hop.slot);
    return { kind: 'hopped' };
  }

  /// `$0591FA`'s first write: where a hop to `slot` stands the player, wherever it lies now. X
  /// and Z are the slot's, Y its resident Y plus `$3F` (on a Floor, the Floor times the storey
  /// pitch plus `$3F`, as `$055B78` recomputes it), and the Floor its residence's. A structure
  /// parent's placement is read from the Catalogue, so this holds while its Models are not in
  /// hand. A carried slot, or one left in the BRIEFCASE, lands at its parked place in VOID's
  /// rooms, on the Floor of its index (#1017, #1022). Undefined for a slot that is neither
  /// placed nor parked.
  private transporterLanding(slot: number):
    | {
        readonly body: string;
        readonly floor: number;
        readonly parent: string | null;
        readonly position: Vector3;
        readonly surface: ErisSurface;
      }
    | undefined {
    const residence = this.landingResidence(transporterInstance(slot));
    if (residence?.kind !== 'surface' && residence?.kind !== 'structure') {
      return undefined;
    }
    let world: Vector3;
    let parent: string | null = null;
    let floor = 0;
    if (residence.kind === 'surface') {
      world = {
        ...residence.position,
        y: residence.position.y + ARRIVAL_EYE_OFFSET
      };
    } else {
      const location = this.instanceFor(residence.parent)?.location;
      if (location == null) {
        return undefined;
      }
      const units = this.surface.grid.cellUnits;
      const storey = structureStoreyHeight(
        this.content.catalogue,
        residence.parent
      );
      parent = residence.parent;
      floor = residence.level;
      world = {
        x: location.position[0] * units + residence.position.x,
        y:
          residence.level > 0 && storey !== undefined
            ? residence.level * storey + ARRIVAL_EYE_OFFSET
            : location.position[1] * units +
              residence.position.y +
              ARRIVAL_EYE_OFFSET,
        z: location.position[2] * units + residence.position.z
      };
    }
    const surface =
      residence.body === this.surface.body.id
        ? this.surface
        : this.surfaceFor(residence.body);
    return {
      body: residence.body,
      floor,
      parent,
      position: inIslandFrame(world, surface),
      surface
    };
  }

  /// `$0591FA`: put the player in `slot`'s cube in one frame, binding as its Models arrive. The
  /// yaw is not written. It never refuses, and reads no destroyed-Body rule: the handlers check
  /// none (#1013).
  private hopTo(slot: number): void {
    const landing = this.transporterLanding(slot);
    if (landing === undefined) {
      return;
    }
    const { body, floor, parent, position, surface } = landing;
    if (this.occupied !== null && this.craft !== null) {
      this.hopAboard(surface, body, position);
    } else {
      this.arrive(
        surface,
        { body, heading: this.pose.heading, pitch: this.pose.pitch, position },
        floor
      );
    }
    this.transporterArrival = {
      body,
      cell: cellOf(position, surface.grid),
      parent,
      slot
    };
    // `$7A78` ← 3 and the VBL vector ← `$04C0B4`.
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'transporter', type: 'sound-request' });
    }
    // `$059264`: the arrival ends in the hazard evaluator.
    this.evaluateHazard();
  }

  /// A restore made while a hop's destination was still binding saved no structure: the slot
  /// whose landing the Pose stands at, so the restore waits for that structure and Floor as the
  /// hop did instead of refusing it. Undefined where the Pose stands at no structure landing.
  private pendingLanding(pose: Pose): number | undefined {
    for (let slot = FIRST_TRANSPORTER; slot <= LAST_TRANSPORTER; slot += 1) {
      const residence = this.landingResidence(transporterInstance(slot));
      if (residence?.kind !== 'structure' || residence.body !== pose.body) {
        continue;
      }
      const landing = this.transporterLanding(slot);
      if (
        landing !== undefined &&
        landing.position.x === pose.position.x &&
        landing.position.y === pose.position.y &&
        landing.position.z === pose.position.z
      ) {
        return slot;
      }
    }
    return undefined;
  }

  /// Aboard, the same hop carries the craft (`$059126`'s aboard branch). Only a surface
  /// Transporter is reachable aboard, since the ring skips interior ones. Read from the image
  /// and not driven live: no capture has a craft within reach of a surface Transporter.
  private hopAboard(
    surface: ErisSurface,
    body: string,
    position: Vector3
  ): void {
    const turn =
      body === this.pose.body
        ? this.bodyTurn
        : this.turnOf(Number(body.slice(5)));
    this.enterSurface(surface);
    this.bodyTurn = turn;
    if (body !== this.pose.body) {
      this.subStellar = null;
    }
    this.boundPlacement = null;
    this.regionIndex = null;
    this.floor = 0;
    this.floorSurface = null;
    this.arrivalFloor = null;
    this.attachments = new Map();
    this.doorway = null;
    this.ride = null;
    this.doorsMoving = false;
    this.boardedFrom = undefined;
    this.craft = {
      ...this.craft!,
      x: position.x,
      y: position.y,
      z: position.z
    };
    this.pose = { ...this.poseFromCraft(this.craft), body };
    this.bindAt(this.pose);
    this.regionIndex = this.regionAt(this.pose);
    this.readBody();
  }

  /// Whether the player is in a Damocles Lift: the dispatcher's gate `$0555DC`–`$0555F0`, on foot
  /// in a structure region whose flags have bit 13 (docs/research/damocles-lift-control.md), and
  /// standing in no Transporter: while `$7882` names one, `$0555E4` gives the digit row to the
  /// Transporter instead (#998).
  get inLift(): boolean {
    const region =
      this.regionIndex === null
        ? undefined
        : this.boundPlacement?.selection?.structure.regions[this.regionIndex];
    return (
      this.occupied === null &&
      this.standingIn === 0 &&
      region !== undefined &&
      (region.flags & LIFT_REGION) !== 0
    );
  }

  /// A lift key asking for `floor`: `$055AE0`. Outside a lift the key is not the lift's. In one,
  /// the Floor the label shows now, or one the Floor Table leaves zero, is refused silently and
  /// changes nothing.
  ///
  /// An admitted key starts the ride, or during one replaces its destination, and pins the
  /// doorway's door shut. `advance` then plays the ride as #472 recovered it
  /// (docs/research/damocles-lift-ride.md): once the door is shut the label steps one Floor
  /// every 25 ticks, and one period after it shows the destination the player arrives.
  rideLift(floor: number): {
    readonly kind: 'admitted' | 'noLift' | 'refused';
  } {
    if (!this.inLift) {
      return { kind: 'noLift' };
    }
    if (this.death !== null) {
      return { kind: 'refused' };
    }
    const ground = this.groundPlacement();
    if (ground === undefined) {
      return { kind: 'refused' };
    }
    const ride = requestLift(this.ride, this.labelFloor, floor, f =>
      this.floorBound(ground, f)
    );
    if (ride === null) {
      return { kind: 'refused' };
    }
    this.ride = ride;
    // `$055B0A` sets the doorway's latch moving, even where its door is already shut, so the
    // countdown waits for the next pass to clear it.
    const door =
      this.doorway === null ? undefined : this.attachments.get(this.doorway);
    if (door !== undefined) {
      this.attachments.set(this.doorway!, { ...door, latch: 'moving' });
    }
    return { kind: 'admitted' };
  }

  /// `$7AC4`: the Floor the Floor Label shows. It is the player's Floor except during a ride,
  /// when it steps through each Floor passed.
  get labelFloor(): number {
    return this.ride?.label ?? this.floor;
  }

  /// Whether the door a ride pins has stopped: its latch reads `$00`, since the ride is closing it
  /// (`$055A76`). A doorway slot the bound structure has no attachment for has no door to wait on.
  private rideDoorShut(): boolean {
    return this.doorway === null || this.latchFor(this.doorway) === 'closed';
  }

  /// One tick of the bound structure's doors: `$05AA3C`, which the frame loop calls once a
  /// substep. Each door opens while the player at `position` is inside its Proximity Box and
  /// holds its key, and closes otherwise. Says whether any door's path ran: `$5A9D8`, which
  /// `$05AAA4` and `$05AC00` raise, including on the pass that only settles a latch.
  private moveAttachments(position: Vector3): boolean {
    const placement = this.boundPlacement;
    if (placement === null) {
      return false;
    }
    const local = structureLocalPosition(
      placement,
      position,
      this.negateModelZ
    );
    // `$055B04`: a ride pins the doorway's door shut whether or not the player is near it.
    const pinned = this.ride === null ? null : this.doorway;
    let moving = false;
    for (const attachment of placement.selection!.structure.attachments) {
      const approached =
        attachment.slot !== pinned &&
        insideLocalBox(local, attachment.proximityBox);
      const opening =
        approached && this.attachmentKeyHeld(placement, attachment);
      if (approached && !opening) {
        this.presentSystem('system-string-0');
      }
      const next = stepAttachment(
        attachment,
        this.attachments.get(attachment.slot) ?? SHUT,
        opening
      );
      if (next !== undefined) {
        this.attachments.set(attachment.slot, next);
        moving = true;
      }
    }
    return moving;
  }

  /// `$05A9EE`–`$05AA3A`, at the end of the door animation `$05AA3C`, which runs after the ride
  /// step: a rising edge of "any door moved" arms the door tone `$04C37A` in the second sound
  /// vector `$04BF58`, and a falling edge the noise burst `$04C2B8`. `$7A0C`, which silences the
  /// take cue, is not tested. The edge is dropped, though still latched, while an
  /// Environmental Hazard's `$7A64` is set outside a structure region (bit 14 of `$7B34`).
  private askForDoorTone(doorsMoving: boolean): void {
    if (doorsMoving === this.doorsMoving) {
      return;
    }
    this.doorsMoving = doorsMoving;
    if (this.hazard.kind !== 'clear' && this.outdoors()) {
      return;
    }
    this.effects.push({
      cue: doorsMoving ? 'door-start' : 'door-stop',
      type: 'sound-request'
    });
  }

  /// `$05958A`–`$0595B2`, after the substep loop: a step refused this frame and not the last
  /// arms the thud `$04C630` in the first sound vector (`$059594`), so pushing into a wall asks
  /// once as contact starts, not once a frame. The edge is not kept in a Save.
  private askForThud(refused: boolean): void {
    if (refused && !this.stepRefused) {
      this.effects.push({ cue: 'thud', type: 'sound-request' });
    }
    this.stepRefused = refused;
  }

  /// One tick of a pending ride: the step routine `$055A6E`, which the frame loop calls once a
  /// substep. A substep is one VBL while a frame takes 4 to 8 of them, which the port's frame
  /// clock stands in for.
  private stepRide(doorShut: boolean): void {
    const ride = this.ride;
    if (ride === null) {
      return;
    }
    const step = stepLift(ride, doorShut);
    if (step.kind === 'ride') {
      this.ride = step.ride;
      return;
    }
    // `$055B12`–`$055B88`: the arrival. The Floor's structure is bound, Y set and the pitch
    // levelled; X, Z and yaw stay. The new structure's doors start shut and open by proximity.
    if (this.changeFloor(ride.destination).kind !== 'moved') {
      // Authored: the Floor's structure is not read yet, so the arrival waits a tick for it,
      // asking again in case a read failed.
      const ground = this.groundPlacement();
      if (ground !== undefined) {
        this.readFloors(ground);
      }
      this.ride = { ...ride, countdown: 1 };
      return;
    }
    this.pose = {
      ...this.pose,
      pitch: pitchFromWord(ARRIVAL_PITCH_WORD, this.content.doc.orientation)
    };
    // `$055B88` ends in the shared sound request `$054848` a take makes.
    if (this.soundPermitted()) {
      this.effects.push({ cue: 'take', type: 'sound-request' });
    }
  }

  /// Stand on another Floor of the bound structure, as the development console's `floor N`.
  ///
  /// The lift's arrival and the console's are both this instant rebind. It acts only where the
  /// bound structure's Floor Table binds `floor`, and there binds that Floor's structure, sets Y
  /// to the Floor times the storey pitch plus the eye height, and leaves X, Z and the view as
  /// they are. The new structure's attachments start closed and its region is taken afresh. Any
  /// ride pending ends.
  changeFloor(
    floor: number
  ):
    | { readonly kind: 'moved' }
    | { readonly kind: 'refused'; readonly reason: string } {
    // Authored, as the Body switch is: aboard, the occupied object is resident nowhere (#407).
    if (this.occupied !== null) {
      return { kind: 'refused', reason: 'the player is aboard; leave first' };
    }
    const ground = this.groundPlacement();
    if (ground === undefined) {
      return { kind: 'refused', reason: 'not inside a structure' };
    }
    const storey = this.content.models.peek(ground.modelId)?.storeyHeight;
    if (storey === undefined || !this.floorBound(ground, floor)) {
      return {
        kind: 'refused',
        reason: `${ground.name} binds no Floor ${floor}`
      };
    }
    const floored = floorPlacement(ground, this.content.models, floor);
    if (floored === undefined) {
      return {
        kind: 'refused',
        reason: `Floor ${floor} of ${ground.name} is not read yet`
      };
    }
    this.recentreLook();
    this.floor = floor;
    this.boundPlacement = floored;
    this.ride = null;
    this.attachments = shutAttachments(floored);
    this.pose = {
      ...this.pose,
      position: {
        ...this.pose.position,
        y: floor * storey + this.rules.eyeHeight
      }
    };
    this.enterRegion(this.regionAt(this.pose));
    return { kind: 'moved' };
  }
}
