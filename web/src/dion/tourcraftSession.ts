import { createWorld } from '@odgn/ecs/world';

import { craftDivide } from '../craft/pass.ts';
import {
  SAFE_GATE_CHARGE,
  blastRadius,
  fuseText,
  initialTimedDetonator,
  regionBlastFor,
  stepFuse,
  structureDamageFor,
  withStructureDamage,
  withinReach,
  type BlastDoor,
  type StructureDamage
} from '../damocles/timedDetonator.ts';
import { IDLE, freeLook } from '../gameCore/index.ts';
import { takeRefusal } from '../interaction/carriedStack.ts';
import {
  closePanel,
  initialHeadCommands,
  runHeadCommand,
  switchValue,
  tickCentreBox,
  type HeadCommandState
} from '../interaction/headCommands.ts';
import { reportWorldCleanupFailure } from '../session/cleanup.ts';
import {
  ARRIVAL_PITCH_WORD,
  LIFT_REGION,
  floorLabelCode,
  requestLift,
  stepLift
} from '../structure/lift.ts';
import {
  ARRIVAL_EYE_OFFSET,
  FIRST_TRANSPORTER,
  LAST_TRANSPORTER,
  digitHop,
  insideTransporterCube,
  ringHop,
  ringStepsUp,
  type CubeBounds,
  type SlotResidence
} from '../structure/transporter.ts';
import {
  NO_RIDE,
  TAXI_WAIT,
  admits,
  boardBus,
  boardTaxi,
  changeCell,
  emptyBusSlots,
  endRide,
  installBuses,
  newGameFleet,
  nextBusStop,
  passengerRows,
  requestStop,
  ridingTaxi,
  servicePass,
  stepDestination,
  taxiBranch,
  taxiDestinations,
  taxiKey,
  taxiSlots,
  type DionBusService,
  type DionRide
} from './buses.ts';
import {
  carriedLabel,
  drop,
  inventoryGauge,
  rotate,
  stepCarriedLabel,
  take,
  type CarriedResident,
  type CarryOutcome,
  type CarryPlace,
  type CarryWorld
} from './carry.ts';
import type { DionGameplayContent } from './content.ts';
import { startDebris, stepDebris } from './debris.ts';
import {
  detectorRate,
  electromagnet,
  initialDevices,
  locationCardLines,
  startFruitMachine,
  startWheelOfFortune,
  stepDetector,
  stepFruitMachine,
  stepWheelOfFortune
} from './devices.ts';
import { dionEnhancedScene, type DionEnhancedScene } from './enhancedScene.ts';
import {
  cellBase,
  dionDoorKey,
  planDionFrame,
  zoneOf,
  type DionDoorState,
  type DionFrameState,
  type DionFrameWorld
} from './frame.ts';
import { dionHeadTable, documentItems, openRow, panelArt } from './head.ts';
import type { DionCentreArt, DionCentreView } from './panel.ts';
import { repricePawn } from './pawn.ts';
import { list, record } from './read.ts';
import {
  DionSessionBase,
  dionCardPanelView,
  dionWalkerFrameState,
  type DionResumeRecord,
  type DionSnapshot
} from './session.ts';
import { requestSound, tickSound, type DionSoundState } from './sound.ts';
import {
  SessionNarrative,
  readTourcraftResume,
  type TourcraftResume
} from './talk/engine.ts';
import {
  flightForGroup,
  residenceYaw,
  type TourcraftContent
} from './tourcraftContent.ts';
import {
  DION_KILL_FLASH,
  FLEET_TOTAL,
  activeEncounterCraftCount,
  activePlayerProjectileCount,
  clearEncounter,
  encounterTail,
  fleetRemaining,
  initialEncounter,
  isHostileEncounter,
  isHostileRequest,
  launchPlayerProjectile,
  resetEncounter
} from './tourcraftEncounter.ts';
import {
  appendEvent,
  consumeEvent,
  freshEvents,
  type TourcraftBatch
} from './tourcraftEvents.ts';
import { TourcraftFlight, switchableBodies } from './tourcraftFlight.ts';
import { REGION_EXTERIOR_BIT, tourcraftFrameWorld } from './tourcraftFrame.ts';
import {
  bodyName,
  entryIsland,
  heldPromotedIsland,
  keepsPromotedIsland,
  nearestGroup,
  nearestPromotedIsland,
  promotedIsland,
  surfaceBody
} from './tourcraftIslands.ts';
import {
  tourcraftService,
  type TourcraftScriptState
} from './tourcraftNarrative.ts';
import { updateTourcraftOwners } from './tourcraftOwners.ts';
import {
  DION_EXPLOSIVE_ARMED_MODEL,
  DION_EXPLOSIVE_FIRST_SLOT,
  DION_EXPLOSIVE_LAST_SLOT,
  DION_INSTANT_PRISON_SLOT,
  DION_LUCKY_CHARM_SLOT,
  DION_RED_TAPE_SLOT,
  FLAG_CANDIDATE,
  FLAG_LAND_TITLE,
  FLAG_PLANNING_PERMISSION,
  advanceFaces,
  faceOutputs,
  initialTourcraftCarry,
  initialTourcraftOwners,
  initialTourcraftPhases,
  initialTourcraftResidents,
  tourcraftCarryWorld,
  type TourcraftState
} from './tourcraftState.ts';
import { dionFlightEye, dionFlightView } from './tourcraftView.ts';
import { dionCellStructure, readDionOpening } from './world.ts';

/// Ticks a frame takes while the EAGLE is flown (ADR 0058, #837): the #609 airborne slot-1
/// probe's four VBLs a frame, the same as Damocles's pass (ADR 0051).
const EAGLE_TICKS_PER_FRAME = 4;

/// The Body byte carried objects and unplaced residents hold (`$78`).
const VOID_BODY = 0x78;

/// A remote Take's outcome, as Damocles's `takeObject` reports one.
export type TourcraftTakeObjectOutcome =
  | { readonly kind: 'handsFull' }
  | { readonly kind: 'busy'; readonly reason: string }
  | {
      readonly kind:
        | 'alreadyCarried'
        | 'fixedInPlace'
        | 'gone'
        | 'missing'
        | 'took'
        | 'tooHeavy';
      readonly slot: number;
    };

/// A fetch's outcome, as Damocles's `fetchObject` reports one.
export type TourcraftFetchObjectOutcome =
  | { readonly kind: 'busy'; readonly reason: string }
  | {
      readonly kind:
        | 'alreadyCarried'
        | 'fetched'
        | 'fixedInPlace'
        | 'gone'
        | 'missing'
        | 'noRoom';
      readonly slot: number;
    };

/// Priority-3 channel-B one-shots (`$4CA40` shot, key click) preempt collision and
/// transporter channel-B programmes and record priority 3 in `$6F4E`.
const preemptChannelBPriority3 = (
  collision: TourcraftState['collision'],
  devices: TourcraftState['devices'],
  transporter: TourcraftState['transporter']
) => ({
  collision: { ...collision, routine: 'idle' as const },
  devices: { ...devices, priority: 3 },
  transporter: { ...transporter, sound: null }
});

/// A console placement's outcome: a cell, a region, or a Body switch refused whole.
export type TourcraftPlaceOutcome =
  | { readonly kind: 'moved' }
  | { readonly kind: 'refused'; readonly reason: string };

/// Going to an object's outcome, as Targ's `placeAtObject` reports one.
export type TourcraftGotoObjectOutcome =
  | { readonly body: string; readonly kind: 'placed'; readonly slot: number }
  | { readonly kind: 'busy'; readonly reason: string; readonly slot: number }
  | {
      readonly kind: 'carried' | 'gone' | 'missing';
      readonly slot: number;
    };

/// The BUS model entry `$51BEE` gives every bus it installs: `($4BD10)+$27E`.
const BUS_MODEL = 319;
/// The TAXI model entry it gives every taxi: `($4BD10)+$27C` (#1086).
const TAXI_MODEL = 318;
/// The BUS PASS (`$67`), whose open panel names the next Bus Stop.
const BUS_PASS = 103;
/// Mercenary III's Timed Detonator (slot 145) and endgame actor/object slots (#1173).
const DION_TIMED_DETONATOR_SLOT = 145;
const DION_PLAYER_PROJECTILE_MODEL = 50;
const DION_INCOMING_SHOT_MODEL = 53;
const DION_ATTACK_SHIP_MODEL = 321;
const DION_NOVAGEN_SAFE_SLOT = 102;
const DION_CLOAKING_DEVICE_SLOT = 153;
const DION_SHIELD_SLOT = 193;
const DION_INITIAL_SHIELD_CHARGES = 5;

const isDionExplosiveSlot = (slot: number | undefined): slot is number =>
  slot !== undefined &&
  slot >= DION_EXPLOSIVE_FIRST_SLOT &&
  slot <= DION_EXPLOSIVE_LAST_SLOT;

const extentEdges = (
  pair: readonly [number, number],
  scale: number,
  origin: number
): readonly [number, number] => {
  const a = (pair[0] * scale + (origin & 0xff_ff)) & 0xff_ff;
  const b = (pair[1] * scale + (origin & 0xff_ff)) & 0xff_ff;
  return scale < 0 ? [b, a] : [a, b];
};

const extentAxisGap = (
  value: number,
  [low, high]: readonly [number, number]
): number => (value < low ? low - value : value > high ? value - high : 0);

/// `$5B910`: max X/Z word gap from the player's eye to the bound cell detail's scaled extent.
const dionExtentGap = (
  eye: readonly [number, number, number],
  world: DionFrameWorld,
  cellByte: number
): number => {
  const entry = world.cells.find(c => c.cell === cellByte);
  const extent =
    entry === undefined
      ? null
      : (world.details.get(entry.detail)?.extent ?? null);
  if (entry === undefined || extent === null) {
    return 0;
  }
  const [scaleX, scaleZ] = entry.scale;
  return Math.max(
    extentAxisGap(
      Math.floor(eye[0]) & 0xff_ff,
      extentEdges(extent.x, scaleX, entry.origin[0])
    ),
    extentAxisGap(
      Math.floor(eye[2]) & 0xff_ff,
      extentEdges(extent.z, scaleZ, entry.origin[1])
    )
  );
};

/// Where a Body switch stands the player on a Body with no opening or playback arrival: the
/// first loop top after the original's manual EAGLE landing there, eye X/Z and yaw `$7136`
/// (docs/research/mercenary-iii-eris-body-landing.md, frame 1043, cell `$1CC/$F98`).
const ARRIVALS: ReadonlyMap<
  number,
  { readonly eye: readonly [number, number, number]; readonly heading: number }
> = new Map([
  // Derived from ICARUS (`body-01`, `group 51`), open cell `(0, 0)` centre at island origin `[624, 688]`; no manual landing frame was recorded in #1227.
  [4, { eye: [40_927_232, 0, 45_121_536], heading: 0 }],
  // Derived from MIDAS (`body-02`, `group 56`), cell `(0, 0)` exterior edge at island origin `[1729, 938]`; no manual landing frame was recorded in #1229.
  [8, { eye: [113_315_840, 0, 61_476_864], heading: 0 }],
  // Derived from ACHERON (`body-03`, `group 6`), open cell `(0, 0)` centre at island origin `[3419, 298]`; no manual landing frame was recorded in #1228.
  [12, { eye: [224_100_352, 0, 19_562_496], heading: 0 }],
  // docs/research/mercenary-iii-dion-body-landing.md, frame 1951, cell `$584/$EF8`.
  [16, { eye: [92_536_832, 0, 251_133_952], heading: 1137 }],
  // Derived from ATROPOS (`body-05`, `group 55`), open cell `(0, 0)` centre at island origin `[42, 225]`; no manual landing frame was recorded in #1227.
  [20, { eye: [2_785_280, 0, 14_778_368], heading: 0 }],
  // docs/research/mercenary-iii-clotho-body-landing.md, frame 2012, cell `$CDC/$258`.
  [24, { eye: [215_744_512, 0, 39_321_600], heading: 1167 }],
  // Derived from LACHESIS (`body-07`, `group 52`), open cell `(0, 0)` centre at island origin `[2644, 153]`; no manual landing frame was recorded in #1228.
  [28, { eye: [173_309_952, 0, 10_059_776], heading: 0 }],
  // docs/research/mercenary-iii-gaea-body-landing.md, frame 1765, cell `$768/$B00`.
  [32, { eye: [124_256_256, 0, 184_549_376], heading: 1069 }],
  // Derived from CRONUS (`body-09`, `group 54`), open cell `(0, 0)` centre at island origin `[2564, 873]`; no manual landing frame was recorded in #1227.
  [36, { eye: [168_067_072, 0, 57_245_696], heading: 0 }],
  // Derived from CYCLOPES (`body-10`, `group 53`), open cell `(0, 0)` centre at island origin `[3487, 1445]`; no manual landing frame was recorded in #1228.
  [40, { eye: [228_556_800, 0, 94_732_288], heading: 0 }],
  [44, { eye: [30_146_560, 0, 261_619_712], heading: 683 }],
  // Derived from SOLON (`body-12`, `group 4`), open cell `(0, 0)` centre at island origin `[3974, 1396]`; no manual landing frame was recorded in #1227.
  [48, { eye: [260_472_832, 0, 91_521_024], heading: 0 }],
  // Derived from THEON (`body-13`, `group 9`), open cell `(0, 0)` centre at island origin `[2546, 3334]`; no manual landing frame was recorded in #1227.
  [52, { eye: [166_887_424, 0, 218_529_792], heading: 0 }],
  // docs/research/mercenary-iii-vesta-body-landing.md, frame 1247, cell `$998/$F18`.
  [56, { eye: [160_956_416, 0, 253_231_104], heading: 434 }],
  // Derived from LUCAN (`body-16`, `group 29`), open cell `(0, 0)` centre at island origin `[100, 173]`; no manual landing frame was recorded in #1228.
  [64, { eye: [6_586_368, 0, 11_370_496], heading: 0 }],
  // Derived from LOGOS CITY (`group 8`), cell `8:$06` (`LOGOS SPACEPORT`) centre; no manual landing frame was recorded in #1189.
  [68, { eye: [85_213_184, 0, 173_555_712], heading: 0 }],
  // Derived from AURORA (`body-18`, bare `group 0`), cell `(0, 0)` centre at island origin `[1214, 683]` (#1225).
  [72, { eye: [79_593_472, 0, 44_793_856], heading: 0 }],
  // Derived from PAN HADES LABOURCAMP (`group 12`), open cell `(3, 1)` centre (#1201).
  [80, { eye: [27_820_032, 0, 117_997_568], heading: 0 }],
  // Derived from THALIA BASE CAMP (`group 11`), open cell `(2, 1)` centre (#1201).
  [84, { eye: [131_170_304, 0, 213_483_520], heading: 0 }],
  // Derived from BACCHUS WAYSTATION (`group 24`), cell `24:$81` (`EAST STRIP SPACEPORT`) centre; no manual landing frame was recorded in #1194.
  [92, { eye: [108_953_600, 0, 104_497_152], heading: 0 }],
  // Derived from JASON (`body-24`, bare `group 0`), cell `(0, 0)` centre at island origin `[366, 2187]` (#1225).
  [96, { eye: [24_018_944, 0, 143_360_000], heading: 0 }],
  // Derived from ALKANE BASE (`group 22`), open cell `(1, 1)` centre (#1201).
  [104, { eye: [251_363_328, 0, 53_903_360], heading: 0 }],
  // Derived from MENTOR (`body-27`, `group 26`), open cell `(0, 0)` centre at island origin `[2817, 268]`; no manual landing frame was recorded in #1228.
  [108, { eye: [184_647_680, 0, 17_596_416], heading: 0 }],
  // Derived from SAPPHIRE (`body-28`, bare `group 0`), cell `(0, 0)` centre at island origin `[3444, 2273]` (#1225).
  [112, { eye: [225_738_752, 0, 148_996_096], heading: 0 }],
  // docs/research/mercenary-iii-damocles-body-landing.md, frame 7294, cell `$694/$138`.
  [116, { eye: [110_362_624, 0, 20_447_232], heading: 4 }]
]);

/// A Body switch's outcome, as Damocles's `switchToPose` reports one.
export type TourcraftSwitchOutcome =
  | { readonly body: string; readonly kind: 'switched' }
  | { readonly kind: 'declined'; readonly reason: string };

const worldKey = (bodyOffset: number, group: number): string =>
  `${surfaceBody(bodyOffset)}:${group}`;

const gameplayContent = (
  promoted: TourcraftContent,
  group: number,
  bodyOffset: number,
  structureDamage: readonly StructureDamage[] = promoted.gameplay
    .initialStructureDamage
): DionGameplayContent => {
  const world = tourcraftFrameWorld(
    promoted,
    group,
    structureDamage,
    bodyOffset
  );
  const { messages, panel, presentation, sound } = promoted.legacy;
  return {
    messages,
    panel,
    presentation,
    service: tourcraftService(promoted),
    sound,
    world: {
      ...promoted.legacy.world,
      ...world,
      opening: {
        ...readDionOpening(promoted.gameplay.initial['opening']),
        groupOrigin: world.opening.groupOrigin
      }
    }
  };
};

/// The World opened, but the session could not reconstruct a decoded Save.
export class DionRestoreError extends Error {}

const openDionWorld = () => createWorld([]);
type DionWorld = Awaited<ReturnType<typeof openDionWorld>>;

/// The expanded Gameplay Session: the shared walking session with every island's taxis and
/// buses (`buses.ts`), flight, Body binding, campaign and atomic reentry.
export class TourcraftSession extends DionSessionBase<DionSnapshot> {
  protected override narrative: SessionNarrative;
  private readonly carryWorld: CarryWorld;
  /// Effects the port has not reached yet, for the console (ADR 0064).
  private notes: string[] = [];
  private readonly metisContent: DionGameplayContent;
  /// Each (Body, workspace group) pair's content and frame world, built when first bound.
  /// Keyed by Body as well as group because bare `group 0` is shared across multiple Bodies (#1225).
  private readonly contents = new Map<string, DionGameplayContent>();
  private readonly worlds = new Map<string, DionFrameWorld>();
  /// Free Look is an unsaved on-foot Extension (ADR 0059), measured in radians.
  private lookPitch = 0;
  private levelPitch = 0;
  /// `$52700..$5271E`: whether the death prompt (`$21`) has been queued once after death.
  private deathMessage = false;
  /// On the frame a step switches the Selected Island, the island the cell `$70C2`/`$70CA` is
  /// still measured from (#1295): `$59CE4` measures it before `$571A8` searches and `$4F0D8`
  /// installs the new origin, so the answer `$6F56` holds until the next classify reads the old
  /// island's cell against the new island. Unsaved, as the frame's own cell is.
  private switchedFrom: string | null = null;
  /// `$53020` / `$051D74`: whether the bit shifted out of `screenFlash` this tick paints the view white.
  private flashWhiteState = false;
  get flashWhite(): boolean {
    return this.flashWhiteState;
  }
  static async create<S extends TourcraftSession>(
    this: new (
      world: DionWorld,
      content: TourcraftContent,
      saved?: DionResumeRecord
    ) => S,
    content: TourcraftContent,
    saved?: DionResumeRecord
  ): Promise<S> {
    const world = await openDionWorld();
    try {
      return new this(world, content, saved);
    } catch (error) {
      await world.close().catch(reportWorldCleanupFailure);
      // The World opened successfully. Only a failure while applying saved
      // state can be recovered by trying a fresh session.
      if (saved) {
        throw new DionRestoreError(
          error instanceof Error ? error.message : String(error),
          { cause: error }
        );
      }
      throw error;
    }
  }

  private closing?: Promise<void>;

  close(): Promise<void> {
    return (this.closing ??= this.ecs.close());
  }

  constructor(
    private readonly ecs: DionWorld,
    readonly promoted: TourcraftContent,
    saved?: DionResumeRecord
  ) {
    const content = gameplayContent(promoted, 3, 60);
    const restore = saved && readTourcraftResume(saved, promoted);
    super(content);
    this.carryWorld = tourcraftCarryWorld(promoted, slot => {
      const resident = this.state.tourcraft?.residents.find(
        r => r.slot === slot
      );
      return resident?.model === DION_EXPLOSIVE_ARMED_MODEL
        ? DION_EXPLOSIVE_ARMED_MODEL
        : slot === 97 && resident?.model === 316
          ? 316
          : slot === 218 && resident?.model === 317
            ? 317
            : slot === 218 && resident?.model === null
              ? null
              : slot;
    });
    this.metisContent = content;
    this.contents.set(worldKey(60, 3), content);
    this.narrative = new SessionNarrative(
      content,
      undefined,
      slot =>
        (this.expanded.residents.find(r => r.slot === slot)?.state ?? 0) >= 128,
      list(
        record(promoted.programmes['poll'], 'poll')['bytes'],
        'poll.bytes'
      ) as [number, number],
      promoted.registrationSeed,
      promoted.keyLatchSeed,
      () => this.state.cash,
      promoted.scriptAvailabilitySeed,
      () => ({
        fleetRemaining: this.state.tourcraft
          ? fleetRemaining(this.state.tourcraft.encounter.pairBytes)
          : FLEET_TOTAL,
        mineSites:
          this.state.tourcraft?.mineSitesRemaining ??
          promoted.gameplay.mineSites.remaining,
        shields:
          this.state.tourcraft?.shieldCharges ?? DION_INITIAL_SHIELD_CHARGES
      }),
      () => {
        const bil = this.state.tourcraft?.residents.find(r => r.slot === 218);
        return (
          bil !== undefined &&
          bil.bodyOffset === 0x44 &&
          bil.association === 1 &&
          bil.body === 0 &&
          bil.cell === 0x32
        );
      },
      () => ridingTaxi(this.promoted, this.state.tourcraft?.buses)
    );
    const owners = initialTourcraftOwners(promoted);
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 31, slot: 10 },
      narrative: this.narrative.state,
      reveal: 49,
      sound: {
        ...this.state.sound,
        cLevelLatch: 0,
        mixer: 254,
        registers: list(
          promoted.gameplay.initial['soundRegisters'],
          'soundRegisters'
        ) as number[],
        shot: false,
        slew: 3840,
        streams: {
          cLevel: { count: 0, cursor: null },
          doorLevel: { count: 0, cursor: null },
          doorTone: { count: 0, cursor: null }
        }
      },
      tourcraft: {
        armed: false,
        blastPending: false,
        buses: newGameFleet(promoted, content),
        carry: initialTourcraftCarry(promoted, this.carryWorld),
        collision: { nextPeriod: null, routine: 'idle' },
        dead: false,
        debris: null,
        devices: initialDevices(promoted.head),
        encounter: initialEncounter(promoted, this.state.eye),
        events: freshEvents(
          list(
            promoted.gameplay.initial['soundRegisters'],
            'soundRegisters'
          ) as number[]
        ),
        faceInvocations: 0,
        faces: {
          $A1: { alternate: 0, base: 0 },
          $A5: { alternate: 0, base: 0 }
        },
        faceSelection: 'initial',
        flight: null,
        frameTicks: 0,
        // `$4D848` refuses the keypad during the opening's 49-VBL logo reveal too.
        head: {
          ...initialHeadCommands(),
          box: { from: null, fromItem: null, steps: 49, to: null }
        },
        instantPrisonTimer: 0,
        lift: { doorway: null, floor: 0, ride: null },
        liveIntent: IDLE,
        mineSitesRemaining: promoted.gameplay.mineSites.remaining,
        owners,
        pawn: { ...promoted.head.pawn.initial },
        pendingBallotScript: null,
        phases: initialTourcraftPhases(promoted),
        playerZone: Number(promoted.gameplay.initial['playerZone']),
        reading: null,
        residents: initialTourcraftResidents(promoted),
        safeGate: false,
        screenFlash: 0,
        selectedIsland: entryIsland(
          promoted,
          this.state.location,
          this.state.eye
        ),
        shieldCharges: DION_INITIAL_SHIELD_CHARGES,
        structureDamage: [...promoted.gameplay.initialStructureDamage],
        switches: 0,
        timedDetonator: initialTimedDetonator(),
        transporter: { latch: 0, sound: null }
      }
    };
    if (restore) {
      if (!restore.snapshot.tourcraft) {
        throw new Error('Incompatible prototype Save. Start a New Game.');
      }
      this.state = {
        ...structuredClone(restore.snapshot),
        doors: new Map(restore.snapshot.doors)
      };
      this.remainder = restore.remainder;
      this.narrative.state = this.state.narrative as TourcraftScriptState;

      this.intent = this.state.tourcraft!.liveIntent;
      this.runMode = this.intent.running;
      this.contents.clear();
      this.worlds.clear();
      if (this.state.location !== 65_535) {
        // The original's Load restores `$6F52` and `$6FDE` and rebuilds that workspace.
        this.content = this.contentFor(
          this.groupAt(this.state.location, this.state.eye),
          this.state.location
        );
      }
    } else {
      this.publishBuses();
      this.settleTransporter();
    }
    this.narrative.initialize(promoted, restore?.story);
    this.state = { ...this.state, narrative: this.narrative.state };
    // Validate/rebuild without refreshing the preceding-frame candidate or
    // consuming the mailbox. All first readers use the saved face selection.
    faceOutputs(promoted, this.expanded);
    this.planFrame();
  }
  private get expanded(): TourcraftState {
    return this.state.tourcraft!;
  }
  private contentFor(group: number, bodyOffset: number): DionGameplayContent {
    const key = worldKey(bodyOffset, group);
    let content = this.contents.get(key);
    if (content === undefined) {
      content = gameplayContent(
        this.promoted,
        group,
        bodyOffset,
        this.state.tourcraft?.structureDamage
      );
      this.contents.set(key, content);
    }
    return content;
  }
  private worldFor(group: number, bodyOffset: number): DionFrameWorld {
    const key = worldKey(bodyOffset, group);
    let world = this.worlds.get(key);
    if (world === undefined) {
      world = tourcraftFrameWorld(
        this.promoted,
        group,
        this.state.tourcraft?.structureDamage,
        bodyOffset
      );
      this.worlds.set(key, world);
    }
    return world;
  }
  /// The workspace bound on a Body at the player's eye: the Selected Island's group (#1291), or
  /// the nearest island's where none is held on that Body.
  private groupAt(body: number, eye: readonly number[]): number {
    return heldPromotedIsland(
      this.promoted,
      body,
      { x: eye[0]!, z: eye[2]! },
      this.expanded.selectedIsland
    ).group;
  }
  /// Body entry or an authored teleport onto a Body (`$5A1F0`): select the island nearest the
  /// eye, as the original's search there does, and answer its group.
  private enterIsland(body: number, eye: readonly number[]): number {
    const selectedIsland = entryIsland(this.promoted, body, eye);
    // `$5A1F4` measures the cell afresh after the search.
    this.switchedFrom = null;
    this.state = {
      ...this.state,
      tourcraft: { ...this.expanded, selectedIsland }
    };
    return this.groupAt(body, eye);
  }
  /// `$571A8`'s selection step after a craft pass over a Body: keep the Selected Island while
  /// the craft stays in its extent box, and otherwise search for the nearest (`$57544`). A
  /// pass onto another Body is Body entry, and space holds none. Answers whether it searched,
  /// since the original reinstalls the bus list (`$51BEE`) after every search.
  private stepSelectedIsland(
    body: number | null,
    position: { readonly x: number; readonly z: number }
  ): boolean {
    const held =
      body === this.state.location ? this.expanded.selectedIsland : null;
    const kept =
      body !== null && keepsPromotedIsland(this.promoted, body, position, held);
    const selectedIsland =
      body === null
        ? null
        : kept
          ? held
          : nearestPromotedIsland(this.promoted, body, position).id;
    this.switchedFrom = held !== null && selectedIsland !== held ? held : null;
    if (selectedIsland !== this.expanded.selectedIsland) {
      this.state = {
        ...this.state,
        tourcraft: { ...this.expanded, selectedIsland }
      };
    }
    return body !== null && !kept;
  }
  /// The bound island's group, whose island services run here; null in space.
  private servicesGroup(): number | null {
    if (this.state.location === 65_535) {
      return null;
    }
    const group = this.content.world.metisGroup;
    return this.promoted.islandServices.groups.has(group) ? group : null;
  }
  /// The bound group's fleet when it lists taxis (#1253, #1263), else null.
  private taxiFleet(): DionBusService | null {
    const fleet = this.islandFleet();
    return fleet !== null && taxiBranch(this.promoted, fleet.group)
      ? fleet
      : null;
  }
  /// The bound group's fleet when it lists buses (#1261), else null.
  private busFleet(): DionBusService | null {
    const fleet = this.islandFleet();
    return fleet !== null && !taxiBranch(this.promoted, fleet.group)
      ? fleet
      : null;
  }
  /// The bound group's fleet, taxis or buses, that B boards; null where it lists none.
  private islandFleet(): DionBusService | null {
    const group = this.servicesGroup();
    const fleet = this.expanded.buses;
    return group !== null && fleet?.group === group && fleet.buses.length !== 0
      ? fleet
      : null;
  }
  private fleetRide(): DionRide {
    return this.expanded.buses?.ride ?? NO_RIDE;
  }
  protected override passengerAboard(): boolean {
    return this.fleetRide().passenger !== 0;
  }
  /// `$6EAE`, the ridden service's control as the player last changed cell.
  protected override serviceControl(): number {
    return this.fleetRide().control;
  }
  private setFleet(buses: DionBusService): void {
    this.state = { ...this.state, tourcraft: { ...this.expanded, buses } };
  }
  /// The ridden taxi's destinations (`$7522`): its labelled route cells.
  private fleetDestinations(fleet: DionBusService): readonly number[] {
    const labels = this.promoted.head.locationLabels.get(fleet.group);
    return taxiDestinations(
      this.promoted,
      fleet.group,
      fleet.ride.passenger,
      new Set(labels?.records.keys() ?? [])
    );
  }
  /// The TAXICARD keys for a taxi fleet (`$4DB88..$4DD22`), B's admission request and L at
  /// the stop (`$5573C`). Start requests the taxi's Driver Script (`$4DBF4`, #1262).
  private handleFleetInput(fleet: DionBusService): void {
    const action = this.state.pending;
    this.state = { ...this.state, pending: null };
    const { ride } = fleet;
    if (action === 'board') {
      if (ride.passenger === 0) {
        this.state = { ...this.state, admission: 10 };
      }
      return;
    }
    if (action === 'leave') {
      if (ride.passenger !== 0 && fleet.counter === TAXI_WAIT) {
        this.setFleet(endRide(fleet));
        this.state = { ...this.state, admission: 0, cardDestination: 0 };
        this.cue('key_click');
        this.cue('leave');
      }
      return;
    }
    if (!this.state.card || this.state.reveal !== 0) {
      return;
    }
    if (action === 'star') {
      if (ride.passenger !== 0) {
        if (ride.destination === 0 || ride.start) {
          return;
        }
        this.setFleet({ ...fleet, ride: { ...ride, start: true } });
        this.narrative.startDriverScript(
          this.promoted.driverScripts,
          taxiKey(this.promoted, fleet.group, ride.passenger),
          this.state.cell,
          ride.destination
        );
      } else {
        this.setFleet({ ...fleet, ride: { ...ride, call: true } });
      }
      this.cue('key_click');
      return;
    }
    if (ride.passenger === 0 || ride.start) {
      return;
    }
    const next = stepDestination(
      ride,
      this.fleetDestinations(fleet),
      this.state.cell,
      action === 'plus' ? 1 : -1
    );
    if (next === ride) {
      return;
    }
    this.setFleet({ ...fleet, ride: next });
    this.state = { ...this.state, cardDestination: next.destination };
    this.cue('key_click');
  }
  /// B's admission request and L (`$5577C`) for a bus fleet. L aboard is a Stop Request at
  /// any time, moving or not; the BUS PASS's keys do nothing to the fleet.
  private handleBusInput(fleet: DionBusService): void {
    const action = this.state.pending;
    this.state = { ...this.state, pending: null };
    if (action === 'board' && fleet.ride.passenger === 0) {
      this.state = { ...this.state, admission: 10 };
    } else if (action === 'leave' && fleet.ride.passenger !== 0) {
      this.setFleet(requestStop(fleet));
    }
  }
  /// `$4DC3E`, at admission and at each turn of the ridden bus: while the BUS PASS is open,
  /// its centre box settled and no Stop Request pending, the next Bus Stop is drawn on it once
  /// it differs from the one last named (`$6EAC`), where the group labels it.
  private readNextStop(): void {
    const fleet = this.busFleet();
    if (
      fleet === null ||
      fleet.ride.passenger === 0 ||
      fleet.ride.stopRequest ||
      this.expanded.head.open?.slot !== BUS_PASS ||
      this.state.reveal !== 0
    ) {
      return;
    }
    const cell = nextBusStop(this.promoted, fleet, fleet.ride.passenger);
    if (cell === fleet.ride.nextStop) {
      return;
    }
    this.setFleet({ ...fleet, ride: { ...fleet.ride, nextStop: cell } });
    if (
      !this.promoted.head.locationLabels.get(fleet.group)?.records.has(cell)
    ) {
      return;
    }
    this.state = { ...this.state, cardDestination: cell };
    this.cue('key_click');
  }
  /// `$51D72`: the bus set its passenger down on foot where the ride left the eye, and the
  /// BUS PASS shows its own lines again (`$4DF1A`).
  private setDownFromBus(): void {
    this.state = { ...this.state, admission: 0, cardDestination: 0 };
    this.cue('leave');
  }
  /// `$519A2`: B's admission countdown against a taxi fleet. The fleet must be at or past its
  /// stop's descent (C 2..30), and the candidate a taxi of the list below slot 20 in range,
  /// with the player on foot in an exterior region.
  private admitFleet(): void {
    const fleet = this.islandFleet();
    if (fleet === null || this.state.admission === 0) {
      return;
    }
    this.state = { ...this.state, admission: this.state.admission - 1 };
    const { candidate } = this.state;
    if (
      candidate === null ||
      !admits(this.promoted, fleet, candidate) ||
      !(this.admissionFlags() & REGION_EXTERIOR_BIT) ||
      this.state.location === VOID_BODY
    ) {
      return;
    }
    const vehicle = fleet.buses.find(b => b.slot === candidate.slot)!;
    if (!taxiBranch(this.promoted, fleet.group)) {
      this.boardFleet(boardBus(fleet, vehicle.slot), vehicle);
      // `$51A46`: the named stop is cleared and the next one read at once.
      this.readNextStop();
      return;
    }
    const boarded = boardTaxi(
      this.promoted,
      fleet,
      vehicle.slot,
      this.fleetDestinations({
        ...fleet,
        ride: { ...fleet.ride, passenger: vehicle.slot }
      }).length
    );
    this.boardFleet(boarded.service, vehicle);
    // `$51A32` shows the boarding message even when it is 0, "LOCKED".
    this.narrative.idMessage(boarded.message);
  }
  /// `$51A00..$51A12`: the player is aboard, at the service's pose, facing its way.
  private boardFleet(
    service: DionBusService,
    vehicle: DionBusService['buses'][number]
  ): void {
    this.setFleet(service);
    this.state = {
      ...this.state,
      admission: 0,
      cardDestination: 0,
      eye: [vehicle.position[0], vehicle.position[1] + 63, vehicle.position[2]],
      heading: vehicle.heading,
      tourcraft: {
        ...this.expanded,
        flight:
          this.expanded.flight?.mode === 'foot' ? null : this.expanded.flight
      }
    };
  }
  /// `$5192C`: the passenger rides at the taxi's position, 63 above it, turning with it.
  private rideFleet(previous: DionBusService): void {
    const fleet = this.expanded.buses;
    const slot = fleet?.ride.passenger ?? 0;
    const vehicle = fleet?.buses.find(b => b.slot === slot);
    const before = previous.buses.find(b => b.slot === slot);
    if (vehicle === undefined || before === undefined) {
      return;
    }
    const eye = [
      vehicle.position[0],
      vehicle.position[1] + 63,
      vehicle.position[2]
    ] as const;
    const cell = this.cellAt(eye);
    const changed = cell !== this.state.cell;
    if (changed) {
      this.cue('cut');
      this.state = { ...this.state, doors: new Map() };
    }
    this.state = {
      ...this.state,
      cell,
      eye,
      heading: (this.state.heading + vehicle.heading - before.heading) & 65_535,
      region: this.regionAtEye(cell, eye)
    };
    if (!changed) {
      return;
    }
    // A rider's cell change runs the surface reader as walking would, on a bus (#1261, census
    // "A Location Trigger fired during the ride") or a taxi (#1268; #1265 observed CHALDEA's
    // script `$89` start at (7,7) with the player aboard,
    // docs/research/mercenary-iii-taxi-location-triggers.md).
    this.cellChanged();
  }
  /// `$5157E`, every unpaused tick: the Fare comes off the cash. `$5159E`: when the cash
  /// would go below zero it is set to zero and the player is set down on foot where the taxi
  /// is, eye 63 above the ground. Read from code only (#1259).
  private chargeFare(): void {
    const fleet = this.expanded.buses;
    if (fleet === null || fleet.ride.fare === 0) {
      return;
    }
    const left = BigInt(this.state.cash) - BigInt(fleet.ride.fare.toString(16));
    if (left >= 0n) {
      this.state = { ...this.state, cash: left.toString().padStart(12, '0') };
      return;
    }
    this.setFleet(endRide(fleet));
    this.state = {
      ...this.state,
      cardDestination: 0,
      cash: '0'.repeat(12),
      eye: [this.state.eye[0], 63, this.state.eye[2]]
    };
    // The VBL moves the player between frames; the owners sample the new pose now, so a
    // Save before the next frame holds a coherent one.
    this.state = {
      ...this.state,
      tourcraft: updateTourcraftOwners(this.promoted, this.state, {
        ...this.state,
        frame: this.state.frame - 1
      })
    };
    this.cue('leave');
  }
  /// The island bind `$57544` (#1067): `$51B82` places the group's passenger rows when the
  /// group changed, and `$51BEE` (re)installs its bus list, every time. Slots 16..27 the list
  /// leaves empty lose their Body, association, Floor and cell. An island without services
  /// drops the bus state, and each bus slot draws its own model again.
  private bindIslandServices(groupChanged: boolean): void {
    const group = this.servicesGroup();
    if (group === null) {
      if (this.expanded.buses !== null) {
        const seed = new Map(
          initialTourcraftResidents(this.promoted).map(r => [r.slot, r.model])
        );
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            buses: null,
            residents: this.expanded.residents.map(r =>
              r.model === BUS_MODEL || r.model === TAXI_MODEL
                ? { ...r, model: seed.get(r.slot)! }
                : r
            )
          }
        };
      }
      return;
    }
    const service = installBuses(
      this.promoted,
      group,
      this.content.world.opening.groupOrigin
    );
    const rows = new Map(
      (groupChanged ? passengerRows(this.promoted, group) : []).map(r => [
        r.slot,
        r
      ])
    );
    const empty = new Set(emptyBusSlots(service));
    const body = this.state.location & 255;
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        buses: service,
        residents: this.expanded.residents.map(r => {
          const row = rows.get(r.slot);
          if (row !== undefined) {
            return {
              ...r,
              association: 0,
              body: 0,
              bodyOffset: body,
              cell: row.cell,
              position: row.position,
              yaw: row.yaw,
              zone: row.zone
            };
          }
          return empty.has(r.slot)
            ? { ...r, association: 0, body: 0, bodyOffset: 0, cell: 0 }
            : r;
        })
      }
    };
    this.publishBuses();
  }
  /// Each installed bus or taxi as its resident, with the model word `$51BEE` writes: BUS
  /// (entry 319) or TAXI (318).
  private publishBuses(): void {
    const service = this.expanded.buses;
    if (service === null) {
      return;
    }
    const buses = new Map(service.buses.map(b => [b.slot, b]));
    const taxis = taxiSlots(this.promoted, service.group);
    const body = this.state.location & 255;
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        residents: this.expanded.residents.map(r => {
          const bus = buses.get(r.slot);
          return bus === undefined
            ? r
            : {
                ...r,
                association: 0,
                body: 0,
                bodyOffset: body,
                cell: bus.cell,
                model: taxis.has(r.slot) ? TAXI_MODEL : BUS_MODEL,
                position: bus.position,
                yaw: bus.yaw,
                zone: bus.zone
              };
        })
      }
    };
  }
  /// `$518F0`: one bus pass, on foot or aboard over the Body (never in space). Each service
  /// in the player's cell takes its zone (`$59F08`) there: a rider's against the cell the
  /// ride copied them to (`$51966..$51982` samples after the copy), the others' against
  /// `sampledCell`, the binding the frame began with.
  private runBuses(sampledCell = this.state.cell): void {
    const group = this.servicesGroup();
    if (group === null) {
      return;
    }
    if (this.expanded.buses?.group !== group) {
      this.bindIslandServices(true);
    }
    const previous = this.expanded.buses!;
    const pass = servicePass(
      this.promoted,
      previous,
      this.state.cell,
      this.content.world.opening.groupOrigin
    );
    this.setFleet(pass.service);
    if (pass.liftOff) {
      this.cue('lift_off');
    }
    if (pass.descends) {
      this.cue('taxi_set_down');
    }
    if (pass.message !== 0) {
      this.narrative.idMessage(pass.message);
    }
    if (pass.turned) {
      this.readNextStop();
    }
    if (pass.setDown) {
      this.setDownFromBus();
    }
    if (pass.service.ride.passenger !== 0) {
      this.rideFleet(previous);
    }
    this.sampleZones(
      pass.service.ride.passenger !== 0 ? this.state.cell : sampledCell
    );
    this.publishBuses();
    this.admitFleet();
  }
  /// `$59E90`'s zone for each service sharing the player's cell, which `buses.ts` leaves at 0.
  private sampleZones(playerCell: number): void {
    const fleet = this.expanded.buses!;
    const body = this.state.location;
    this.setFleet({
      ...fleet,
      buses: fleet.buses.map(bus => {
        const zone =
          bus.cell === playerCell && playerCell !== 0
            ? this.zoneAt(bus.position, body, playerCell)
            : 0;
        return zone === bus.zone ? bus : { ...bus, zone };
      })
    });
  }
  /// `$571A8` aboard over a Body: after a craft pass that searched (`$57544`), the original
  /// reinstalls the bound island's bus list (`$51BEE`) at its first points, whether or not the
  /// search changed the island; a pass the keep test held does not.
  private reinstallAfterSearch(searched: boolean): void {
    const f = this.expanded.flight;
    const group = this.servicesGroup();
    if (!searched || f === null || f.mode !== 'surface' || group === null) {
      return;
    }
    this.bindIslandServices(this.expanded.buses?.group !== group);
  }

  override setBodyTime(secondsOfDay: number): void {
    if (this.state.location === 65_535) {
      throw new Error('Body Time is unavailable in space');
    }
    super.setBodyTime(secondsOfDay);
    const phases = [...this.expanded.phases];
    phases[this.state.location / 4] = this.state.phase;
    const next = { ...this.state, tourcraft: { ...this.expanded, phases } };
    const tourcraft = updateTourcraftOwners(this.promoted, next, next, true);
    this.state = {
      ...next,
      day: tourcraft.owners['sky']!['dayBits'] !== 0,
      tourcraft
    };
  }
  /// ADR 0058 (#837): a frame is four ticks while the EAGLE is flown, as the airborne slot-1
  /// probe ran (docs/research/mercenary-iii-integration.md), and eleven otherwise.
  private frameCadence(): number {
    const flight = this.expanded.flight;
    return flight?.pilot === 'eagle' && flight.mode !== 'foot'
      ? EAGLE_TICKS_PER_FRAME
      : this.ticksPerFrame;
  }
  protected override framePhase() {
    return { cadence: this.frameCadence(), ticks: this.expanded.frameTicks };
  }
  protected override countFrameTick(): boolean {
    const ticks = this.expanded.frameTicks + 1;
    const due = ticks >= this.frameCadence();
    this.state = {
      ...this.state,
      tourcraft: { ...this.expanded, frameTicks: due ? 0 : ticks }
    };
    return due;
  }
  protected override clockRate(): number {
    return this.expanded.flight?.mode === 'space'
      ? this.expanded.flight.rate
      : 32;
  }
  protected override emitSound(
    at: number,
    registers: readonly (readonly [number, number])[]
  ): void {
    if (!this.state.tourcraft) {
      super.emitSound(at, registers);
      return;
    }
    if (registers.length === 0) {
      return;
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        events: appendEvent(
          this.expanded.events,
          Math.round(at * 50),
          registers.map(([register, value]) => ({ register, value })),
          null
        )
      }
    };
  }
  deliverEvents(send: (batch: TourcraftBatch) => boolean): void {
    while (this.expanded.events.pending.length) {
      const batch = this.expanded.events.pending[0]!;
      if (!send(batch)) {
        return;
      }
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          events: consumeEvent(this.expanded.events, batch)
        }
      };
    }
  }
  override drainSound() {
    const result: {
      at: number;
      registers: readonly (readonly [number, number])[];
    }[] = [];
    this.deliverEvents(batch => {
      result.push({
        at: batch.tick / 50,
        registers: batch.writes.map(w => [w.register, w.value] as const)
      });
      return true;
    });
    return result;
  }
  protected override cue(name: string): void {
    if (name === 'transporter') {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          collision: { ...this.expanded.collision, routine: 'idle' },
          devices: { ...this.expanded.devices, priority: 3 },
          transporter: {
            ...this.expanded.transporter,
            sound: { counter: 0x0f_00, phase: 'start' }
          }
        }
      };
      return;
    }
    if (name === 'collision') {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          collision: {
            ...this.expanded.collision,
            routine: 'start'
          },
          devices: { ...this.expanded.devices, priority: 3 },
          transporter: { ...this.expanded.transporter, sound: null }
        }
      };
      return;
    }
    if (name === 'key_click' || name === 'shot') {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          ...preemptChannelBPriority3(
            this.expanded.collision,
            this.expanded.devices,
            this.expanded.transporter
          )
        }
      };
    }
    if (name === 'cut' || name === 'reset') {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          transporter: { ...this.expanded.transporter, sound: null }
        }
      };
    }
    if (name !== 'cut') {
      super.cue(name);
      return;
    }
    this.state = {
      ...this.state,
      sound: requestSound(this.state.sound, 'cut')
    };
    this.emitSound(this.state.tick / 50, [
      [9, 0],
      [10, 0],
      [6, 31],
      [7, this.state.sound.mixer]
    ]);
  }
  protected override advanceSound(previous: DionSoundState, control: number) {
    const registers: (readonly [number, number])[] = [];
    let input = previous;
    let collision = this.expanded.collision;
    const write = (register: number, value: number) => {
      registers.push([register, value]);
      const image = [...input.registers];
      image[register] = value;
      input = {
        ...input,
        registers: image,
        ...(register === 7 ? { mixer: value } : {})
      };
    };
    let transporterSound = this.expanded.transporter.sound;
    if (transporterSound !== null) {
      let counter = transporterSound.counter;
      if (transporterSound.phase === 'start') {
        // `$4BFFA` (aligned with Damocles `$04C0B4`): tone and noise on B, under a $2021 decay.
        // Hardware R6 (noise period) keeps the low 5 bits (`$F0 & $1F = 16`).
        write(2, 0xff);
        write(3, 0x0f);
        write(6, 0xf0 & 0x1f);
        write(7, input.mixer & 0xed);
        write(9, 0x1f);
        write(11, 0x21);
        write(12, 0x20);
        write(13, 0x09);
        counter = 0x0f_00;
      }
      counter = (counter + 0x03_13) & 0xff_ff;
      const period = counter & 0x01_18;
      write(2, period & 0xff);
      write(3, period >>> 8);
      transporterSound = { counter, phase: 'running' };
    }
    if (collision.routine === 'start') {
      write(2, 0);
      write(3, 0);
      write(7, (input.mixer & 0xfd) | 0x10);
      for (const pair of list(
        record(this.promoted.programmes['collisionTone'], 'collisionTone')[
          'registers'
        ],
        'collision registers'
      )) {
        const [r, v] = list(pair, 'register pair') as number[];
        write(r!, v!);
      }
      collision = { ...collision, nextPeriod: 0, routine: 'running' };
    }
    if (collision.routine === 'running') {
      const periods = list(
        record(this.promoted.programmes['collisionTone'], 'collisionTone')[
          'periods'
        ],
        'periods'
      ) as number[];
      const period = periods[collision.nextPeriod!]!;
      if (period === 65_535) {
        collision = { ...collision, nextPeriod: 0 };
      } else {
        write(2, period & 255);
        write(3, period >>> 8);
        collision = { ...collision, nextPeriod: collision.nextPeriod! + 1 };
      }
    }
    const detector = stepDetector(
      this.expanded.devices,
      detectorRate(
        this.promoted.arithmetic,
        this.expanded.residents,
        this.expanded.switches,
        this.state.location === 65_535 ? 120 : this.state.location,
        this.state.eye
      )
    );
    this.state = {
      ...this.state,
      tourcraft: { ...this.expanded, devices: detector.state }
    };
    if (detector.beep) {
      collision = { ...collision, routine: 'idle' };
      transporterSound = null;
      write(11, 64);
      write(12, 0);
      write(2, 48);
      write(3, 0);
      write(7, (input.mixer & 0xfd) | 0x10);
      write(9, 31);
      write(13, 9);
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        collision,
        transporter: { ...this.expanded.transporter, sound: transporterSound }
      }
    };
    const sound = tickSound(
      this.content.sound,
      input,
      control,
      this.narrative.state.message,
      {
        messageWasBusy: this.state.narrative.message.busy,
        onWrite: (r, v) => registers.push([r, v]),
        speed: this.expanded.flight?.craft.speed ?? 0xff_00_10_00
      }
    );
    return { registers, sound };
  }
  protected override tick(): void {
    const previous = this.state;
    this.chargeFare();
    super.tick();
    if (this.state.clock.seconds !== previous.clock.seconds) {
      this.tickDetonatorCountdown();
    }
    const flash = this.expanded.screenFlash;
    this.flashWhiteState = (flash & 0x80_00) !== 0;
    if (flash !== 0) {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          screenFlash: (flash << 1) & 0xff_ff
        }
      };
    }
    // `$52700..$5271E`: once the cause message (`$22`, `$23`, or `$30`) clears, present `$21`
    // (`YOU'RE A BIT DEAD - TO QUIT OR LOAD PRESS HELP`) once and wait for HELP/Load.
    if (
      this.expanded.dead &&
      !this.deathMessage &&
      !this.narrative.state.message.busy
    ) {
      this.deathMessage = this.narrative.idMessage(0x21);
      this.state = { ...this.state, narrative: this.narrative.state };
    }
    this.state = {
      ...this.state,
      tourcraft: updateTourcraftOwners(
        this.promoted,
        this.state,
        previous,
        false,
        this.switchedFrom
      )
    };
    this.refreshPawn(previous);
    if (
      this.narrative.state.message.serial !== previous.narrative.message.serial
    ) {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          events: appendEvent(
            this.expanded.events,
            this.state.tick,
            [],
            this.narrative.state.message.serial
          )
        }
      };
    }
    if (this.state.location !== 65_535) {
      this.state = {
        ...this.state,
        day: this.expanded.owners['sky']!['dayBits'] !== 0,
        phase: this.expanded.phases[this.state.location / 4]!
      };
    }
  }
  protected override tickExtra(): void {
    this.presentReading();
    const e = this.expanded;
    const animation = {
      ...e.owners['animation'],
      tickAngle: (e.owners['animation']!['tickAngle']! + 256) & 65_535
    };
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        carry: stepCarriedLabel(e.carry),
        head: tickCentreBox(e.head),
        owners: { ...e.owners, animation },
        phases: e.phases.map(
          (phase, i) =>
            (phase + (this.promoted.system.bodies[i]?.rate ?? 0)) >>> 0
        )
      }
    };
  }
  /// Unported effects since the last call, oldest first.
  drainNotes(): string[] {
    const notes = this.notes;
    this.notes = [];
    return notes;
  }

  /// Take, Drop and rotation (#756), and Open, which reads the head object.
  private handleCarry(): boolean {
    const action = this.state.pending;
    if (
      action !== 'take' &&
      action !== 'drop' &&
      action !== 'forward' &&
      action !== 'backward'
    ) {
      return false;
    }
    this.refreshPawn();
    const e = this.expanded;
    this.state = { ...this.state, pending: null };
    const body = this.state.location === 65_535 ? 0x78 : this.state.location;
    const droppedSlot = action === 'drop' ? e.carry.stack[0] : undefined;
    const dropPlace = action === 'drop' ? this.carryPlace(body) : undefined;
    const outcome: CarryOutcome =
      action === 'take'
        ? take(
            e.carry,
            e.residents,
            this.carryWorld,
            this.state.candidate,
            body,
            { cash: this.state.cash, pawn: e.pawn },
            this.state.region
          )
        : action === 'drop'
          ? drop(
              e.carry,
              e.residents,
              this.carryWorld,
              this.state.candidate,
              dropPlace!,
              { cash: this.state.cash, pawn: e.pawn }
            )
          : rotate(e.carry, e.residents, this.carryWorld, action);
    this.settleCarry(outcome);
    if (action === 'drop' && outcome.kind !== 'refused') {
      // `$558FA`: a drop writes -1 to the entry latch so a dropped Transporter does not fire
      // until a frame finds the player outside every cube.
      this.setTransporterLatch(-1);
      // `$5591E..$55928`: dropping INSTANT PRISON (slot 213) arms `$6EDE = 1`.
      if (droppedSlot === 213) {
        this.state = {
          ...this.state,
          tourcraft: { ...this.expanded, instantPrisonTimer: 1 }
        };
      }
      // `$559C6` -> `$5B910`: dropping the armed EXPLOSIVE captures `regionBlast` and `door`
      // (`$70EC/$70EE`) at the Drop.
      const detonator = this.expanded.timedDetonator;
      if (detonator.armed && detonator.slot === droppedSlot && dropPlace) {
        const door = this.doorAround();
        const regionBlast = regionBlastFor(
          detonator.charge,
          dropPlace.interior?.region ?? 0,
          dionExtentGap(this.state.eye, this.content.world, dropPlace.cell)
        );
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            timedDetonator: { ...detonator, door, regionBlast }
          }
        };
      }
    }
    return true;
  }

  /// What a settled Take, Drop or rotation writes back: its message, its pawn
  /// transaction, the stack and its gauge, its script, and the open panel a
  /// Drop closes. The narrative is mirrored into the snapshot at once, so a
  /// console Take checkpointed before the next frame saves the script it started.
  private settleCarry(outcome: CarryOutcome): void {
    const openSlot = this.expanded.head.open?.slot;
    if (outcome.message !== undefined) {
      this.narrative.idMessage(outcome.message);
    }
    if (outcome.economy) {
      this.state = {
        ...this.state,
        cash: outcome.economy.cash,
        tourcraft: { ...this.expanded, pawn: outcome.economy.pawn }
      };
    }
    if (outcome.kind === 'refused') {
      this.state = { ...this.state, narrative: this.narrative.state };
      return;
    }
    if (outcome.unported !== undefined) {
      this.notes.push(outcome.unported);
    }
    this.state = {
      ...this.state,
      gauges: {
        ...this.state.gauges,
        inventory: inventoryGauge(outcome.carry)
      },
      tourcraft: {
        ...this.expanded,
        carry: outcome.carry,
        residents: outcome.residents
      }
    };
    if (outcome.script !== undefined) {
      this.narrative.start(outcome.script);
    }
    // `$5592A`: dropping the open object closes it and scrolls the logo back.
    if (outcome.closes !== undefined && outcome.closes === openSlot) {
      this.setHead(closePanel(this.expanded.head));
    }
    this.state = { ...this.state, narrative: this.narrative.state };
    this.cue('key_click');
  }

  /// What the Drop handler reads of where the player stands.
  protected carryPlace(body: number): CarryPlace {
    const f = this.expanded.flight;
    const aboard = f !== null && f.mode !== 'foot';
    const { cell, eye, region } = this.state;
    const entry = this.content.world.cells.find(item => item.cell === cell);
    const structure =
      entry && dionCellStructure(this.content.world, entry, this.floor);
    // `$557AE`: on foot in a region that is not exterior, the Drop is into the structure.
    const interior =
      !aboard &&
      !this.passengerAboard() &&
      (this.admissionFlags() & REGION_EXTERIOR_BIT) === 0
        ? {
            associations: structure?.associations.map(a => a.id) ?? [],
            region
          }
        : null;
    return {
      body,
      cell,
      cellKey: entry?.key ?? 0,
      // Authored: no capture shows a passenger's Drop; the taxi refuses it.
      contact: aboard ? f.craft.contact !== 0 : !this.passengerAboard(),
      eye,
      floor: this.expanded.owners['location']!['floor']!,
      group: this.groupAt(this.state.location, eye),
      interior,
      structure: entry?.structure ?? 0,
      zone: this.zoneAt(eye, body, cell)
    };
  }

  /// `$56286` reloads the shop's offered resident; `$4E61E` prices the head
  /// while the counter is empty. Preserve the cached price while an offer is live.
  private refreshPawn(previous?: DionSnapshot, forceReload = false): void {
    const place = this.carryPlace(this.state.location);
    if (place.structure !== 0x52) {
      return;
    }
    const e = this.expanded;
    const reload =
      forceReload ||
      (previous !== undefined &&
        (previous.cell !== this.state.cell ||
          previous.location !== this.state.location ||
          previous.tourcraft!.owners['location']!['floor'] !==
            e.owners['location']!['floor']));
    const pawn = repricePawn(
      e.pawn,
      e.residents,
      e.carry.stack[0] ?? 0,
      this.promoted.head.pawn,
      place,
      reload
    );
    this.state = { ...this.state, tourcraft: { ...e, pawn } };
  }

  /// The open panel's state, with the card fields the taxi code reads kept in step: the card is
  /// open while the TAXICARD's panel is, and `reveal` is the centre box's transition.
  private setHead(head: HeadCommandState): void {
    this.state = {
      ...this.state,
      card: head.open?.slot === 104,
      reveal: head.box.steps,
      tourcraft: { ...this.expanded, head }
    };
  }

  /// Open and the keypad on the open panel (`$4D63C`, `$4D830`), through the Head Commands
  /// shared with Damocles. The TAXICARD's keys stay with the taxi code.
  private handleHead(): boolean {
    const action = this.state.pending;
    const command =
      action === 'activate'
        ? 'open'
        : action === 'plus'
          ? 'next'
          : action === 'minus'
            ? 'previous'
            : action === 'star'
              ? 'read'
              : undefined;
    const e = this.expanded;
    if (
      command === undefined ||
      (command !== 'open' && e.head.open?.slot === 104)
    ) {
      return false;
    }
    this.state = { ...this.state, pending: null };
    const head = e.carry.stack[0];
    const outcome = runHeadCommand(
      e.head,
      command,
      head,
      dionHeadTable(this.promoted.head, this.narrative.state.flags),
      { backwardWrapIndex: last => last, reopen: 'ignore' },
      e.reading !== null
    );
    switch (outcome.kind) {
      case 'ignored':
        if (
          command === 'open' &&
          e.head.box.steps === 0 &&
          (head === 101 || head === 102)
        ) {
          this.notes.push(`Open of slot ${head}: its gate is not ported`);
        }
        return true;
      case 'key':
        // `$4D830` has no mode-5 branch: only TAXICARD is handled ahead of it.
        if (outcome.panel === 'card') {
          return true;
        }
        if (outcome.panel === 'timedDetonator') {
          this.timedDetonatorKey(outcome.key);
          return true;
        }
        this.notes.push(
          `${outcome.panel} key ${outcome.key} on slot ${outcome.slot}`
        );
        return true;
      case 'switch': {
        if (outcome.slot === 131 && outcome.on) {
          const devices = electromagnet(e.devices);
          if (devices !== e.devices) {
            this.state = {
              ...this.state,
              tourcraft: { ...this.expanded, devices }
            };
            this.cue('key_click');
          }
          return true;
        }
        const row = openRow(this.promoted.head, outcome.slot)!;
        const switches = switchValue(e.switches, row.index, outcome.on);
        if (switches !== e.switches) {
          this.state = {
            ...this.state,
            tourcraft: { ...this.expanded, switches }
          };
          this.cue('key_click');
        }
        return true;
      }
      case 'read':
        this.setHead(outcome.state);
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            reading: { item: outcome.item, row: 0, slot: outcome.slot }
          }
        };
        this.cue('key_click');
        return true;
      default:
        this.setHead(outcome.state);
        this.cue('key_click');
        return true;
    }
  }

  /// Keypad digits `0`–`9` (`$4DAB8..$4DAD3`): while TIMED DETONATOR (slot 145, mode 3) is
  /// open and disarmed, sets the charge digit `0..9` (`$6F16`, #1173).
  keypadDigit(digit: number): boolean {
    const e = this.expanded;
    if (
      e.dead ||
      e.head.box.steps !== 0 ||
      !Number.isInteger(digit) ||
      digit < 0 ||
      digit > 9 ||
      e.head.open?.slot !== DION_TIMED_DETONATOR_SLOT ||
      e.timedDetonator.armed
    ) {
      return false;
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        timedDetonator: { ...e.timedDetonator, charge: digit }
      }
    };
    this.cue('key_click');
    return true;
  }

  /// `$4DAA6..$4DB78`: `+`/`-` step the fuse by 5 s (`0..595`) while disarmed; `*` arms or
  /// disarms the EXPLOSIVE (slots `75..81`) at the head of the Carried Stack.
  private timedDetonatorKey(key: '*' | '+' | '-'): void {
    const e = this.expanded;
    if (e.dead) {
      return;
    }
    if (key === '*') {
      this.armExplosive();
      return;
    }
    if (e.timedDetonator.armed) {
      return;
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        timedDetonator: {
          ...e.timedDetonator,
          fuse: stepFuse(e.timedDetonator.fuse, key)
        }
      }
    };
    this.cue('key_click');
  }

  private armExplosive(): void {
    const e = this.expanded;
    const detonator = e.timedDetonator;
    const head = e.carry.stack[0];
    if (
      e.carry.scroll !== 0 ||
      !isDionExplosiveSlot(head) ||
      (detonator.armed && head !== detonator.slot)
    ) {
      this.narrative.idMessage(0x0d);
      this.state = { ...this.state, narrative: this.narrative.state };
      return;
    }
    const arming = !detonator.armed;
    const nextModel = arming ? DION_EXPLOSIVE_ARMED_MODEL : head;
    const residents = e.residents.map(r =>
      r.slot === head ? { ...r, model: nextModel } : r
    );
    const nextDetonator = arming
      ? {
          ...detonator,
          armed: true,
          deadline:
            ((this.state.clock.seconds & 0xff_ff) + detonator.fuse) & 0xff_ff,
          slot: head
        }
      : { ...detonator, armed: false };
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        residents,
        timedDetonator: nextDetonator
      }
    };
    const label = carriedLabel(this.carryWorld, head);
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        carry: { ...this.expanded.carry, incoming: label, label }
      }
    };
    this.cue('key_click');
  }

  /// `$5322E` -> `$4E028`: 1-second countdown while armed. On expiry: disarm (reusable, fuse
  /// stays `1`), arm next-pass detonation (`blastPending = true`), and fire Script `$11` (`17`).
  private tickDetonatorCountdown(): void {
    const e = this.expanded;
    const detonator = e.timedDetonator;
    if (!detonator.armed) {
      return;
    }
    const left =
      (((detonator.deadline - (this.state.clock.seconds & 0xff_ff)) &
        0xff_ff) <<
        16) >>
      16;
    if (left > 0) {
      if (left !== detonator.fuse) {
        this.state = {
          ...this.state,
          tourcraft: {
            ...e,
            timedDetonator: { ...detonator, fuse: left }
          }
        };
      }
      return;
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        blastPending: true,
        timedDetonator: { ...detonator, armed: false, fuse: 1 }
      }
    };
    this.narrative.start(0x11);
    this.state = { ...this.state, narrative: this.narrative.state };
  }

  /// `$5B974..$5B9BA`: the first keyed door from the highest attachment slot down whose
  /// proximity box holds the player's eye, written into `$70EC` (slot) and `$70EE` (key).
  private doorAround(): BlastDoor | null {
    if (this.state.location === 65_535) {
      return null;
    }
    const entry = this.content.world.cells.find(
      item => item.cell === this.state.cell
    );
    const structure =
      entry && dionCellStructure(this.content.world, entry, this.floor);
    if (entry === undefined || !structure?.attachments.length) {
      return null;
    }
    const [bx, bz] = cellBase(this.content.world, entry, this.state.eye);
    const x = this.state.eye[0] - (bx + entry.origin[0]);
    const z = this.state.eye[2] - (bz + entry.origin[1]);
    for (const door of [...structure.attachments].sort(
      (a, b) => b.slot - a.slot
    )) {
      const key = dionDoorKey(door, entry);
      if (
        key !== 0 &&
        x >= door.box.x[0] &&
        x < door.box.x[1] &&
        z >= door.box.z[0] &&
        z < door.box.z[1]
      ) {
        return { key, level: this.floor, slot: door.slot };
      }
    }
    return null;
  }

  /// `$4CEF4..$4D094`: detonate the armed EXPLOSIVE on the pass after countdown expiry.
  private detonate(): void {
    const e = this.expanded;
    const detonator = e.timedDetonator;
    this.state = {
      ...this.state,
      tourcraft: { ...e, blastPending: false }
    };
    const { charge, slot } = detonator;
    if (slot === null) {
      return;
    }
    const atPlayer = this.expanded.carry.stack.includes(slot);
    let blast: {
      readonly bodyOffset: number;
      readonly cell: number;
      readonly group: number;
      readonly position: readonly [number, number, number];
      readonly region: number;
    } | null = null;
    let effectiveDoor = detonator.door;
    let effectiveRegionBlast = detonator.regionBlast;
    let residents = this.expanded.residents;
    let carry = this.expanded.carry;
    let safeGate = this.expanded.safeGate;
    let dead = this.expanded.dead;

    if (atPlayer) {
      const stack = carry.stack.filter(s => s !== slot);
      const label =
        stack[0] === undefined
          ? ' '.repeat(16)
          : carriedLabel(this.carryWorld, stack[0]);
      carry = { ...carry, incoming: label, label, scroll: 0, stack };
      residents = residents.map(r =>
        r.slot === slot
          ? {
              ...r,
              association: 0,
              body: 0,
              bodyOffset: 0,
              cell: 0,
              group: 0,
              model: slot,
              state: r.state & 0x7f
            }
          : r
      );
      if (this.state.location !== 65_535) {
        const place = this.carryPlace(this.state.location);
        effectiveDoor = this.doorAround();
        effectiveRegionBlast = regionBlastFor(
          charge,
          place.interior?.region ?? 0,
          dionExtentGap(this.state.eye, this.content.world, place.cell)
        );
        blast = {
          bodyOffset: this.state.location,
          cell: place.cell,
          group: place.group,
          position: [
            this.state.eye[0],
            this.state.eye[1] - 0x3f,
            this.state.eye[2]
          ],
          region: place.interior?.region ?? 0
        };
      }
      this.narrative.idMessage(0x22);
      dead = true;
    } else {
      const exp = residents.find(r => r.slot === slot);
      if (
        exp !== undefined &&
        exp.bodyOffset !== 0 &&
        exp.bodyOffset !== VOID_BODY
      ) {
        blast = {
          bodyOffset: exp.bodyOffset,
          cell: exp.cell,
          group: exp.group,
          position: exp.position,
          region: exp.association
        };
        residents = residents.map(r =>
          r.slot === slot
            ? {
                ...r,
                association: 0,
                body: 0,
                bodyOffset: 0,
                cell: 0,
                group: 0,
                model: slot
              }
            : r
        );
      }
    }

    let playerCaught = false;
    let structureDamage = this.expanded.structureDamage;
    let mineSitesRemaining = this.expanded.mineSitesRemaining;
    let mineScript: number | null = null;
    let rebuiltWorkspace = false;

    if (blast !== null) {
      const radius = blastRadius(charge);
      const inReach = (target: {
        readonly bodyOffset: number;
        readonly cell: number;
        readonly position: readonly [number, number, number];
        readonly region: number;
      }): boolean =>
        target.bodyOffset === blast.bodyOffset &&
        (target.region !== 0 && effectiveRegionBlast
          ? target.cell === blast.cell
          : withinReach(
              {
                x: target.position[0] - blast.position[0],
                y: target.position[1] - blast.position[1],
                z: target.position[2] - blast.position[2]
              },
              radius
            ));

      residents = residents.map(r => {
        if (
          r.slot === slot ||
          r.bodyOffset === 0 ||
          r.bodyOffset === VOID_BODY ||
          (r.state & 0x80) !== 0
        ) {
          return r;
        }
        if (
          !inReach({
            bodyOffset: r.bodyOffset,
            cell: r.cell,
            position: r.position,
            region: r.association
          })
        ) {
          return r;
        }
        if (r.slot === DION_NOVAGEN_SAFE_SLOT && charge <= SAFE_GATE_CHARGE) {
          safeGate = true;
          return r;
        }
        return {
          ...r,
          association: 0,
          body: 0,
          bodyOffset: 0,
          cell: 0,
          group: 0
        };
      });

      if (!atPlayer && this.state.location !== 65_535) {
        const playerPlace = this.carryPlace(this.state.location);
        playerCaught = inReach({
          bodyOffset: this.state.location,
          cell: playerPlace.cell,
          position: [
            this.state.eye[0],
            this.state.eye[1] - 0x3f,
            this.state.eye[2]
          ],
          region: playerPlace.interior?.region ?? 0
        });
      }

      const damageEntry = structureDamageFor(charge, blast.group, blast.cell, {
        door: effectiveDoor,
        regionBlast: effectiveRegionBlast
      });
      if (damageEntry !== null) {
        const alreadyDamaged = structureDamage.some(
          d => d.group === damageEntry.group && d.cell === damageEntry.cell
        );
        structureDamage = withStructureDamage(structureDamage, damageEntry);
        rebuiltWorkspace = true;
        const mineSites = this.promoted.gameplay.mineSites;
        if (
          damageEntry.word === 0 &&
          !alreadyDamaged &&
          damageEntry.group === mineSites.group &&
          mineSites.cells.includes(damageEntry.cell)
        ) {
          mineSitesRemaining = Math.max(0, mineSitesRemaining - 1);
          mineScript = mineSitesRemaining === 0 ? 0x7a : 0x79;
        }
      }
    }

    if (playerCaught) {
      this.narrative.idMessage(0x23);
      dead = true;
    }

    this.state = {
      ...this.state,
      gauges: { ...this.state.gauges, inventory: inventoryGauge(carry) },
      tourcraft: {
        ...this.expanded,
        carry,
        dead,
        mineSitesRemaining,
        residents,
        safeGate,
        structureDamage,
        timedDetonator: {
          ...detonator,
          door: effectiveDoor,
          regionBlast: effectiveRegionBlast
        }
      }
    };

    if (rebuiltWorkspace) {
      this.rebuildWorkspace();
    }
    if (mineScript !== null) {
      this.narrative.start(mineScript);
    }
    this.state = { ...this.state, narrative: this.narrative.state };
  }

  /// `$52860`, once a VBL: a Read shows its rows one after another as the bar frees, and the
  /// last one scrolls out. Reading a BALLOT PAPER then queues its vote script (`$55AD8..$55AFC`,
  /// #1182) and dispatches it once the bar finishes and no other script (`flags[6]`) is active.
  private presentReading(): void {
    if (this.narrative.state.message.busy) {
      return;
    }
    const reading = this.expanded.reading;
    if (reading !== null) {
      const rows =
        documentItems(this.promoted.head, reading.slot)[reading.item]?.rows ??
        [];
      const last = reading.row >= rows.length - 1;
      if (!this.narrative.present(rows[reading.row] ?? '', last)) {
        return;
      }
      const pendingBallotScript =
        last && (reading.slot === 162 || reading.slot === 190)
          ? reading.item === 0
            ? 2
            : 3
          : this.expanded.pendingBallotScript;
      this.state = {
        ...this.state,
        narrative: this.narrative.state,
        tourcraft: {
          ...this.expanded,
          pendingBallotScript,
          reading: last ? null : { ...reading, row: reading.row + 1 }
        }
      };
      return;
    }
    const pending = this.expanded.pendingBallotScript;
    if (pending === null || this.narrative.state.flags[6]) {
      return;
    }
    const started = this.narrative.start(pending);
    if (started || !this.narrative.state.available.includes(pending)) {
      this.state = {
        ...this.state,
        narrative: this.narrative.state,
        tourcraft: {
          ...this.expanded,
          pendingBallotScript: null
        }
      };
    }
  }

  /// Manual craft inputs use the current words, never the playback cursor.
  private manualFlight(change: (flight: TourcraftFlight) => void): void {
    const saved = this.expanded.flight;
    if (!saved || saved.pilot !== 'eagle' || saved.mode === 'foot') {
      return;
    }
    const flight = new TourcraftFlight(
      this.promoted,
      saved,
      this.expanded.selectedIsland
    );
    change(flight);
    const owners = this.expanded.owners;
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        flight: flight.state,
        owners: {
          ...owners,
          craft: {
            ...owners['craft'],
            panelSpeed: flight.state.craft.panelSpeed,
            speed: flight.state.craft.speed,
            swing: flight.state.craft.swing ? 65_535 : 0,
            throttle: flight.state.craft.throttle
          }
        }
      }
    };
  }
  throttleKey(key: number): void {
    // `$56894..$568BE`: Space on foot, selected FRUIT MACHINE (`146`) or WHEEL OF FORTUNE (`147`) within exponent 9.
    if (
      key === 57 &&
      !this.aboard &&
      this.state.location !== 65_535 &&
      (this.state.candidate?.slot === 146 ||
        this.state.candidate?.slot === 147) &&
      this.state.candidate.exponent < 9
    ) {
      const wheel = this.state.candidate.slot === 147;
      const stake = wheel ? 200_000_000n : 100_000_000n;
      if (BigInt(this.state.cash) < stake) {
        this.narrative.idMessage(12);
        return;
      }
      this.state = {
        ...this.state,
        cash: String(BigInt(this.state.cash) - stake).padStart(12, '0'),
        tourcraft: {
          ...this.expanded,
          devices: wheel
            ? startWheelOfFortune(this.expanded.devices)
            : startFruitMachine(this.expanded.devices)
        }
      };
      this.cue('key_click');
      return;
    }
    this.manualFlight(f => f.throttleKey(key));
  }
  throttleScale(direction: -1 | 1): void {
    this.manualFlight(f => f.throttleScale(direction));
  }
  throttleNotchStep(direction: -1 | 1): void {
    this.manualFlight(f => f.throttleNotch(direction));
  }
  launchCraft(): void {
    this.manualFlight(f => f.launchEagle());
  }
  private firing = false;
  fire(held = true): void {
    const flight = this.expanded.flight;
    const firing =
      held &&
      flight !== null &&
      flight.mode !== 'foot' &&
      !this.passengerAboard();
    if (firing && !this.firing) {
      this.notes.push(
        flight.pilot === 'eagle' ? 'EAGLE firing' : 'TOURCRAFT firing'
      );
    }
    this.firing = firing;
  }
  get hasTimedContinuation(): boolean {
    return this.narrative.hasTimedContinuation;
  }
  /// Whether the REGISTRATION CARD, a category-7 panel, is open: the keys type a name then.
  get registrationOpen(): boolean {
    const open = this.expanded.head.open;
    return (
      open !== null &&
      dionHeadTable(this.promoted.head, this.narrative.state.flags).kind(
        open.slot
      ) === 'log'
    );
  }

  /// `$567AE..$56838`: an ST scancode while the REGISTRATION CARD is open (#1086). Return
  /// registers the name and closes the panel; other keys type or rub out. Says whether the
  /// key went to the card.
  registrationKey(scancode: number): boolean {
    if (!this.registrationOpen) {
      return false;
    }
    if (
      this.narrative.registrationKey(scancode, this.promoted.registrationKeymap)
    ) {
      this.setHead(closePanel(this.expanded.head));
    }
    this.state = { ...this.state, narrative: this.narrative.state };
    return true;
  }

  /// `$56844`: a live key the input routine takes from the mailbox leaves its ST make code in
  /// `$71FB`, for `if_key` (#1099). Return goes to `$56656` first, a key the REGISTRATION
  /// CARD types (`$567AE`, up to `$39`) is its own, and while TOURCRAFT playback runs
  /// (`$70A2`, cleared when the player steps off) the mailbox is not read; none latches.
  latchKey(scancode: number): void {
    const flight = this.expanded.flight;
    if (
      scancode === 0x1c ||
      (this.registrationOpen && scancode <= 0x39) ||
      (flight?.pilot === 'tourcraft' && flight.mode !== 'foot')
    ) {
      return;
    }
    this.narrative.latchKey(scancode);
    this.state = { ...this.state, narrative: this.narrative.state };
  }

  /// Whether a panel is open on the centre box, so the keypad acts on it.
  get documentOpen(): boolean {
    return this.expanded.head.open !== null;
  }

  /// The open document's item name, if it has items.
  get openItemName(): string | undefined {
    const open = this.expanded.head.open;
    return open === null
      ? undefined
      : documentItems(this.promoted.head, open.slot)[open.item]?.name.trim();
  }

  /// An object's sixteen-character label, trimmed, as the Carried Stack shows it.
  objectName(slot: number): string | undefined {
    return this.carryWorld.labels.get(slot)?.trim();
  }

  /// Whether Open would act on the Carried Stack's head, which is the pointer's hover cue.
  get headOpens(): boolean {
    const head = this.expanded.carry.stack[0];
    const table = dionHeadTable(this.promoted.head, this.narrative.state.flags);
    return (
      head !== undefined && table.kind(head) !== undefined && table.opens(head)
    );
  }

  protected override get floor(): number {
    return this.state.tourcraft?.lift.floor ?? 0;
  }
  protected override pinnedDoor(): number | null {
    const { doorway, ride } = this.expanded.lift;
    return ride === null ? null : doorway;
  }
  protected override ridePending(): boolean {
    return this.expanded.lift.ride !== null;
  }

  /// One substep of the on-foot loop: `$5A4E2` steps a pending ride before the walk, the
  /// doors and the region scan, which remembers the slot of the last door region it reaches
  /// (`$5B33A`) until it reaches another, even in another cell. Crossing into another cell
  /// binds it at Floor 0 (`$56E14`).
  protected override walkSubstep(): void {
    if (this.expanded.lift.ride !== null) {
      this.stepRide();
    }
    const cell = this.state.cell;
    super.walkSubstep();
    const lift = this.expanded.lift;
    if (this.state.cell !== cell) {
      this.setLift({ ...lift, floor: 0, ride: null });
      return;
    }
    const named = this.aboard ? 0 : this.regionFlags() & 0x03_fc;
    if (named !== 0 && named !== 0x02_00 && named - 0x1_a8 !== lift.doorway) {
      this.setLift({ ...lift, doorway: named - 0x1_a8 });
    }
  }

  private setLift(lift: TourcraftState['lift']): void {
    this.state = { ...this.state, tourcraft: { ...this.expanded, lift } };
  }

  /// The bound group's location-trigger rows (#1086).
  private triggerRows() {
    return (
      this.promoted.locationTriggers.get(this.content.world.metisGroup) ?? []
    );
  }
  /// `$5B6BE` after a region re-scan or a lift arrival.
  protected override regionRescanned(): void {
    this.noteUnported(
      this.narrative.locationTrigger(this.triggerRows(), {
        cell: this.state.cell,
        floor: this.floor,
        region: this.state.region,
        regionFlags: this.regionFlags()
      })
    );
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  /// `$55FE4` on a surface cell change while the eye's Y high word is zero.
  protected override cellChanged(): void {
    // `$55F30`: `$6EAE` takes the ridden service's control.
    if (this.expanded.buses !== null) {
      this.setFleet(changeCell(this.expanded.buses));
    }
    if (this.state.eye[1] >>> 16 !== 0) {
      return;
    }
    this.noteUnported(
      this.narrative.surfaceTrigger(this.triggerRows(), this.state.cell)
    );
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  /// A location trigger's script that is not admitted names itself (ADR 0064).
  private noteUnported(script: number | null): void {
    if (script !== null) {
      const id = script.toString(16).toUpperCase().padStart(2, '0');
      this.notes.push(`location trigger script $${id}`);
    }
  }

  private regionFlags(): number {
    const entry = this.content.world.cells.find(
      c => c.cell === this.state.cell
    );
    return (
      (entry &&
        dionCellStructure(this.content.world, entry, this.floor)?.regions[
          this.state.region - 1
        ]?.flags) ??
      0
    );
  }

  private currentTransporter(): number {
    return transporterAt(
      this.expanded.residents,
      this.state.location,
      this.state.eye
    );
  }

  private setTransporterLatch(latch: number): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        transporter: { ...this.expanded.transporter, latch }
      }
    };
  }

  /// `$5684C..$56884`: on foot in a region whose flags have bit 13, a Floor key is the lift's
  /// when not standing in a Transporter cube (which takes digits first).
  get inLift(): boolean {
    return (
      !this.aboard &&
      this.currentTransporter() === 0 &&
      (this.regionFlags() & LIFT_REGION) !== 0
    );
  }

  /// `$56854`: on foot inside a Transporter cube, digits `0`..`9` name a Transporter slot.
  get inTransporter(): boolean {
    return !this.aboard && this.currentTransporter() !== 0;
  }

  /// `$5A078`: on foot in a Transporter cube, digit `n` hops to slot `64 + n` (#1055).
  transporterKey(
    digit: number
  ):
    | { readonly kind: 'hop'; readonly slot: number }
    | { readonly kind: 'ignored' }
    | { readonly kind: 'refused' } {
    if (!this.inTransporter) {
      return { kind: 'ignored' };
    }
    const hop = digitHop(digit, slot => slotResidence(this.resident(slot)));
    if (hop.kind === 'ignored') {
      return hop;
    }
    if (hop.kind === 'refused') {
      this.narrative.idMessage(20);
      this.state = { ...this.state, narrative: this.narrative.state };
      return hop;
    }
    if (!this.hopTo(hop.slot)) {
      return { kind: 'refused' };
    }
    this.planFrame();
    return hop;
  }

  private admitsBody(offset: number): boolean {
    return this.promoted.promotion.bodyPlacements.some(
      b => b.offset === offset
    );
  }

  private noteBlockedTransporter(
    slot: number,
    bodyOffset: number | undefined
  ): void {
    const digit = slot - FIRST_TRANSPORTER;
    if (bodyOffset === VOID_BODY) {
      this.notes.push(`transporter ${digit} (VOID is not admitted)`);
      return;
    }
    const name =
      (bodyOffset !== undefined
        ? this.promoted.system.bodies.find(b => b.offset === bodyOffset)?.name
        : undefined) ?? 'unknown';
    this.notes.push(`transporter ${digit} (${name} is not admitted)`);
  }

  /// Latch `$6F34` to the current cube so teleporting or starting inside one never fires.
  private settleTransporter(): void {
    this.setTransporterLatch(this.currentTransporter());
  }

  /// `$5A01A..$5A15E`: once per frame, test the cube and run a ring hop on first entry.
  private stepTransporter(): void {
    const inside = this.currentTransporter();
    if (inside === 0) {
      if (this.expanded.transporter.latch !== 0) {
        this.setTransporterLatch(0);
      }
      return;
    }
    if (this.expanded.transporter.latch !== 0) {
      return;
    }
    this.setTransporterLatch(inside);
    if (this.aboard) {
      this.notes.push('transporter hop aboard craft is not ported');
      return;
    }
    const up = ringStepsUp(
      this.state.heading & 0x3_ff,
      !(this.intent.walk > 0)
    );
    const hop = ringHop(inside, up, false, slot =>
      slotResidence(this.resident(slot))
    );
    if (hop.kind === 'none') {
      this.narrative.idMessage(17);
      this.state = { ...this.state, narrative: this.narrative.state };
      return;
    }
    const dest = this.resident(hop.slot);
    if (dest === undefined || !this.admitsBody(dest.bodyOffset)) {
      this.noteBlockedTransporter(hop.slot, dest?.bodyOffset);
      return;
    }
    if (hop.skipped) {
      this.narrative.idMessage(18);
      this.state = { ...this.state, narrative: this.narrative.state };
    }
    this.hopTo(hop.slot);
  }

  /// `$5A0F0..$5A15A`: move the player to `slot`, run Body Entry, bind its Floor and play `$4BFFA`.
  private hopTo(slot: number): boolean {
    const dest = this.resident(slot);
    if (dest === undefined || !this.admitsBody(dest.bodyOffset)) {
      this.noteBlockedTransporter(slot, dest?.bodyOffset);
      return false;
    }
    const body = dest.bodyOffset;
    const floor = dest.association === 0 ? 0 : dest.body;
    const eye: readonly [number, number, number] = [
      dest.position[0],
      dest.position[1] + ARRIVAL_EYE_OFFSET,
      dest.position[2]
    ];
    this.content = this.contentFor(this.enterIsland(body, eye), body);
    this.state = {
      ...this.state,
      doors: new Map(),
      location: body,
      phase: this.expanded.phases[body / 4]!,
      pitch: 0,
      tourcraft: {
        ...this.expanded,
        armed: false,
        encounter: {
          ...resetEncounter(this.expanded.encounter, body),
          priorEye: eye
        },
        flight: null,
        lift: { ...this.expanded.lift, floor, ride: null }
      }
    };
    this.placeOnFoot(eye, floor);
    this.bindIslandServices(true);
    this.selectCandidate();
    this.cue('cut');
    this.cue('transporter');
    return true;
  }

  /// `$7158`: the Floor the Floor Label shows. It is the player's Floor except during a ride,
  /// when it steps through each Floor passed.
  get labelFloor(): number {
    return this.expanded.lift.ride?.label ?? this.expanded.lift.floor;
  }

  /// A lift key asking for `floor`: `$56D66`. Outside a lift the key is not the lift's. In one,
  /// the Floor the label shows, or one the Floor Table leaves zero, is refused and changes
  /// nothing. An admitted key starts the ride, or replaces its destination, and pins the
  /// doorway's door shut, setting its latch moving even where it is shut already (`$56D8A`).
  rideLift(floor: number): {
    readonly kind: 'admitted' | 'noLift' | 'refused';
  } {
    if (!this.inLift) {
      return { kind: 'noLift' };
    }
    const lift = this.expanded.lift;
    const entry = this.content.world.cells.find(
      c => c.cell === this.state.cell
    );
    const ride = requestLift(
      lift.ride,
      this.labelFloor,
      floor,
      f => f === 0 || entry?.floors?.has(f) === true
    );
    if (ride === null) {
      return { kind: 'refused' };
    }
    this.setLift({ ...lift, ride });
    const pinned = this.pinnedDoor();
    if (pinned !== null && this.boundDoor(pinned)) {
      const door = this.state.doors.get(pinned) ?? {
        latch: 'shut',
        openUnits: 0
      };
      if (door.latch !== 'moving') {
        // `$5B9D6` arms door-moving on the pass the latch starts moving.
        this.cue('door_moving');
      }
      this.state = {
        ...this.state,
        doors: new Map(this.state.doors).set(pinned, {
          ...door,
          latch: 'moving'
        })
      };
    }
    return { kind: 'admitted' };
  }

  private boundDoor(slot: number): boolean {
    const entry = this.content.world.cells.find(
      c => c.cell === this.state.cell
    );
    return (
      entry !== undefined &&
      dionCellStructure(
        this.content.world,
        entry,
        this.floor
      )?.attachments.some(d => d.slot === slot) === true
    );
  }

  /// `$56CF4`: one tick of the pending ride. The countdown waits for the pinned door's latch to
  /// read shut. On arrival (`$56D98..$56E0E`) the Floor is bound, the view levelled, B and C cut
  /// (`$56E86`) and the key click requested (`$55B6A`).
  private stepRide(): void {
    const { doorway, ride } = this.expanded.lift;
    const door = doorway === null ? undefined : this.state.doors.get(doorway);
    const shut =
      doorway === null ||
      !this.boundDoor(doorway) ||
      door === undefined ||
      door.latch === 'shut';
    const step = stepLift(ride!, shut);
    if (step.kind === 'ride') {
      this.setLift({ ...this.expanded.lift, ride: step.ride });
      return;
    }
    this.bindFloor(ride!.destination);
    this.state = { ...this.state, pitch: ARRIVAL_PITCH_WORD };
    this.cue('cut');
    this.cue('key_click');
    // Arriving takes the region afresh, and the trigger reader follows (#1086, VBL 7113 of
    // restricted/mercenary-iii-1084/runs/registrar).
    this.regionRescanned();
  }

  /// Stand on another Floor of the bound structure, as the development console's `floor N`.
  /// It is the arrival's rebind without the ride, and the next frame's candidate follows it.
  changeFloor(
    floor: number
  ):
    | { readonly kind: 'moved' }
    | { readonly kind: 'refused'; readonly reason: string } {
    const outcome = this.bindFloor(floor);
    if (outcome.kind === 'moved') {
      this.selectCandidate();
    }
    return outcome;
  }

  /// Where the Floor Table binds `floor`, bind that Floor's structure with its doors shut,
  /// set Y to the Floor's height plus the eye's 63, take the region afresh and end any ride.
  /// X, Z and the heading stay, and Free Look is recentred.
  private bindFloor(
    floor: number
  ):
    | { readonly kind: 'moved' }
    | { readonly kind: 'refused'; readonly reason: string } {
    if (this.aboard) {
      return { kind: 'refused', reason: 'the player is aboard; leave first' };
    }
    const entry = this.content.world.cells.find(
      c => c.cell === this.state.cell
    );
    if (entry === undefined || entry.structure === 0) {
      return { kind: 'refused', reason: 'not inside a structure' };
    }
    const baseY = floor === 0 ? 0 : entry.floors?.get(floor)?.baseY;
    if (baseY === undefined) {
      return {
        kind: 'refused',
        reason: `structure ${entry.slot} binds no Floor ${floor}`
      };
    }
    if (this.lookPitch !== 0) {
      this.state = this.levelView();
      this.lookPitch = 0;
    }
    this.setLift({ ...this.expanded.lift, floor, ride: null });
    const eye = [
      this.state.eye[0],
      baseY + this.content.world.opening.eye[1],
      this.state.eye[2]
    ] as const;
    this.state = {
      ...this.state,
      doors: new Map(),
      eye,
      region: this.regionAtEye(this.state.cell, eye)
    };
    return { kind: 'moved' };
  }

  get aboard(): boolean {
    return (
      this.passengerAboard() ||
      (!!this.expanded.flight && this.expanded.flight.mode !== 'foot')
    );
  }

  /// Why a console shortcut cannot act now, or null where it can. Aboard a
  /// taxi, the TOURCRAFT or the EAGLE the player is not standing anywhere a
  /// shortcut could move or reach from; in space there is no Body underfoot.
  private consoleBusy(): string | null {
    if (this.aboard || this.expanded.armed) {
      return 'the player is aboard; leave first';
    }
    if (this.state.location === 65_535) {
      return 'the player is in space';
    }
    return null;
  }

  /// A move before the first frame would leave the opening's owners
  /// incoherent in a Save, which the strict restore refuses whole.
  private openingUnrun(): boolean {
    return this.expanded.faceSelection === 'initial';
  }

  private resident(slot: number) {
    return this.expanded.residents.find(r => r.slot === slot);
  }

  private carried(slot: number): boolean {
    const { stack, stored } = this.expanded.carry;
    return stack.includes(slot) || stored.includes(slot);
  }

  /// Stand at `eye` on `floor` of the current Body: bind its cell with the
  /// doors shut, take the region, zone and encounter eye afresh, end any
  /// ride, recentre Free Look, and refresh the candidate the next step reads.
  /// A landed craft's foot state follows the eye, as a frame's does.
  private placeOnFoot(
    eye: readonly [number, number, number],
    floor = 0,
    region?: number
  ): void {
    if (this.lookPitch !== 0) {
      this.state = this.levelView();
      this.lookPitch = 0;
    }
    const priorEye = this.state.eye;
    const previousCell = this.state.cell;
    const previousFloor = this.floor;
    const boundGroup = this.content.world.metisGroup;
    if (this.state.location !== 65_535) {
      // An authored teleport is a fresh selection, as Body entry's: the nearest island at
      // the eye is selected and its workspace bound.
      this.content = this.contentFor(
        this.enterIsland(this.state.location, eye),
        this.state.location
      );
    }
    const rebound = this.content.world.metisGroup !== boundGroup;
    const cell = this.cellAt(eye);
    this.setLift({ ...this.expanded.lift, floor, ride: null });
    this.state = { ...this.state, cell, doors: new Map(), eye, region: 0 };
    this.state = {
      ...this.state,
      region: region ?? this.regionAtEye(cell, eye),
      tourcraft: {
        ...this.expanded,
        encounter: { ...this.expanded.encounter, priorEye: eye },
        playerZone: this.zoneAt(eye, this.state.location, cell)
      }
    };
    const flight = this.expanded.flight;
    if (flight?.mode === 'foot') {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          flight: {
            ...flight,
            craft: {
              ...flight.craft,
              pitch: this.state.pitch,
              trig: { pitch: this.state.pitch, yaw: this.state.heading },
              x: eye[0],
              y: eye[1],
              yaw: this.state.heading,
              z: eye[2]
            },
            priorPose: priorEye
          }
        }
      };
    }
    if (rebound) {
      this.bindIslandServices(true);
    }
    this.refreshPawn(
      undefined,
      rebound || previousCell !== cell || previousFloor !== floor
    );
    this.selectCandidate();
  }

  /// Land at a cell's centre on the current Body, at the walk eye height or
  /// at `height`, keeping heading. The Shell Console's `goto <x> <z>`.
  teleportToCell(x: number, z: number, height?: number): TourcraftPlaceOutcome {
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'refused', reason: busy };
    }
    if (this.openingUnrun()) {
      return {
        kind: 'refused',
        reason: 'the opening has not run its first frame yet'
      };
    }
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(z) ||
      x < 0 ||
      z < 0 ||
      x >= 16 ||
      z >= 16
    ) {
      return {
        kind: 'refused',
        reason: `cell ${x}-${z} is not on this Body (0 through 15)`
      };
    }
    const { opening } = this.content.world;
    const [gx, gz] = opening.groupOrigin;
    this.placeOnFoot([
      (gx + x) * 65_536 + 32_768,
      height ?? opening.eye[1],
      (gz + z) * 65_536 + 32_768
    ]);
    this.settleTransporter();
    return { kind: 'moved' };
  }

  /// Stand in region `region` of the bound structure, Mercenary III's room:
  /// its bounds' centre, on the current Floor. The console's `goto room <n>`.
  gotoRegion(region: number): TourcraftPlaceOutcome {
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'refused', reason: busy };
    }
    if (this.openingUnrun()) {
      return {
        kind: 'refused',
        reason: 'the opening has not run its first frame yet'
      };
    }
    const { world } = this.content;
    const entry = world.cells.find(c => c.cell === this.state.cell);
    const structure = entry && dionCellStructure(world, entry, this.floor);
    const bounds = structure?.regions[region - 1]?.bounds;
    if (entry === undefined || bounds === undefined) {
      return {
        kind: 'refused',
        reason: `there is no region ${region} in cell ${this.state.cell & 15}-${this.state.cell >> 4}`
      };
    }
    const [bx, bz] = cellBase(world, entry, this.state.eye);
    const eye = [
      bx + entry.origin[0] + Math.trunc((bounds.x[0] + bounds.x[1]) / 2),
      this.state.eye[1],
      bz + entry.origin[1] + Math.trunc((bounds.z[0] + bounds.z[1]) / 2)
    ] as const;
    if (this.cellAt(eye) !== this.state.cell) {
      return {
        kind: 'refused',
        reason: `region ${region} has no standing place in this cell`
      };
    }
    this.placeOnFoot(eye, this.floor, region);
    return { kind: 'moved' };
  }

  /// Stand where a resident lies, on its Floor where it is an interior
  /// resident, switching Body first where it lies on the other promoted
  /// Body. The console's `goto object <slot>`.
  placeAtObject(slot: number): TourcraftGotoObjectOutcome {
    let resident = this.resident(slot);
    if (slot === 0 || resident === undefined) {
      return { kind: 'missing', slot };
    }
    if (this.carried(slot)) {
      return { kind: 'carried', slot };
    }
    if (resident.bodyOffset === VOID_BODY) {
      return { kind: 'gone', slot };
    }
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'busy', reason: busy, slot };
    }
    if (this.openingUnrun()) {
      return {
        kind: 'busy',
        reason: 'the opening has not run its first frame yet',
        slot
      };
    }
    if (resident.bodyOffset !== this.state.location) {
      const offset = resident.bodyOffset;
      if (
        !this.promoted.promotion.bodyPlacements.some(b => b.offset === offset)
      ) {
        return {
          kind: 'busy',
          reason: 'it lies on a Body with no promoted content',
          slot
        };
      }
      this.enterBody(resident.bodyOffset);
      resident = this.resident(slot)!;
    }
    const floor = resident.association === 0 ? 0 : resident.body;
    // A resident's own island is a fixed placement's, the nearest search's.
    const targetWorld = this.contentFor(
      nearestGroup(this.promoted, resident.bodyOffset, resident.position),
      resident.bodyOffset
    ).world;
    const entry = targetWorld.cells.find(c => c.cell === resident!.cell);
    const baseY = floor === 0 ? 0 : entry?.floors?.get(floor)?.baseY;
    if (baseY === undefined) {
      return {
        kind: 'busy',
        reason: `its cell binds no Floor ${floor}`,
        slot
      };
    }
    this.placeOnFoot(
      [
        resident.position[0],
        baseY + targetWorld.opening.eye[1],
        resident.position[2]
      ],
      floor
    );
    this.settleTransporter();
    return {
      body: bodyName(this.promoted, this.state.location),
      kind: 'placed',
      slot
    };
  }

  /// Switch to another promoted Body, by name. One commit: the Body, its
  /// workspace, its taxi service and its phase move together, and the
  /// player stands at that Body's arrival — the opening on METIS, the
  /// TOURCRAFT's set-down on TOLOSA. Space has no on-foot arrival.
  switchToBody(name: string): TourcraftSwitchOutcome {
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'declined', reason: busy };
    }
    if (this.openingUnrun()) {
      return {
        kind: 'declined',
        reason: 'the opening has not run its first frame yet'
      };
    }
    const key = name.trim().toLowerCase();
    if (key === 'space') {
      return {
        kind: 'declined',
        reason: 'space has no on-foot arrival; fly there'
      };
    }
    const offset = this.promoted.promotion.bodyPlacements.find(
      b => b.name.toLowerCase() === key
    )?.offset;
    if (offset === undefined) {
      return {
        kind: 'declined',
        reason: `no Body or Pose named '${name}'`
      };
    }
    const allowed = switchableBodies(this.promoted);
    if (!allowed.some(b => b.offset === offset)) {
      const targetBody = this.promoted.system.bodies.find(
        b => b.offset === offset
      );
      return {
        kind: 'declined',
        reason: `${targetBody?.name ?? name} is a high-pressure gas giant with no on-foot arrival; fly there from space`
      };
    }
    this.enterBody(offset);
    return {
      body: bodyName(this.promoted, offset),
      kind: 'switched'
    };
  }

  /// Bind a promoted Body and stand at its arrival, as entering it in play
  /// does: its content and service, a fresh encounter where the Body
  /// changed, and the TOURCRAFT resident the restore holds to this Body.
  private enterBody(offset: number): void {
    const changed = this.state.location !== offset;
    if (offset === 100) {
      // The completed playback is the only on-foot TOLOSA state the strict
      // restore admits, so the arrival is its terminal frame, run whole.
      const flight = new TourcraftFlight(
        this.promoted,
        undefined,
        this.expanded.selectedIsland
      );
      for (let pass = 0; flight.state.mode !== 'foot' && pass < 2000; pass++) {
        flight.frame(0);
      }
      this.content = this.contentFor(23, 100);
      this.state = {
        ...this.state,
        doors: new Map(),
        location: 100,
        phase: this.expanded.phases[100 / 4]!,
        tourcraft: {
          ...this.expanded,
          armed: false,
          flight: flight.state,
          lift: { ...this.expanded.lift, floor: 0, ride: null }
        }
      };
      // Body Entry binds TOLOSA's island during the descent, placing its passenger row (the
      // TOURCRAFT, slot 13); the stream then holds the craft at its terminal frame.
      this.bindIslandServices(true);
      this.publishFlight();
    } else if (offset !== 60) {
      // No opening or playback ends on this Body. Stand where the original's manual
      // landing on it came down (`ARRIVALS`).
      const arrival = ARRIVALS.get(offset);
      if (arrival === undefined) {
        throw new Error(`Body ${offset} has no recorded arrival`);
      }
      this.content = this.contentFor(
        this.enterIsland(offset, arrival.eye),
        offset
      );
      this.state = {
        ...this.state,
        doors: new Map(),
        heading: arrival.heading,
        location: offset,
        phase: this.expanded.phases[offset / 4]!,
        pitch: 0,
        tourcraft: {
          ...this.expanded,
          armed: false,
          flight: null,
          lift: { ...this.expanded.lift, floor: 0, ride: null }
        }
      };
      this.placeOnFoot([
        arrival.eye[0],
        this.content.world.opening.eye[1],
        arrival.eye[2]
      ]);
    } else {
      this.content = this.metisContent;
      const { opening } = this.content.world;
      const home = initialTourcraftResidents(this.promoted).find(
        r => r.slot === 13
      )!;
      this.state = {
        ...this.state,
        doors: new Map(),
        heading: opening.heading,
        location: 60,
        phase: this.expanded.phases[60 / 4]!,
        pitch: opening.pitch,
        tourcraft: {
          ...this.expanded,
          armed: false,
          flight: null,
          residents: this.expanded.residents.map(r =>
            r.slot === 13 ? home : r
          )
        }
      };
      this.placeOnFoot(opening.eye);
    }
    if (changed) {
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          encounter: {
            ...resetEncounter(this.expanded.encounter, offset),
            priorEye: this.state.eye
          }
        }
      };
    }
    if (offset !== 100) {
      this.bindIslandServices(true);
    }
    this.selectCandidate();
    this.settleTransporter();
  }

  /// Take one object slot without requiring it to be selected or in reach.
  /// The Shell Console's remote equivalent of reaching, as Damocles's
  /// `takeObject` is: it skips only the selection and its range, while the
  /// handling byte, the Carried Stack limit and the Take's own pawn and
  /// script effects still apply.
  takeObject(slot: number): TourcraftTakeObjectOutcome {
    const resident = this.resident(slot);
    if (slot === 0 || resident === undefined) {
      return { kind: 'missing', slot };
    }
    if (this.carried(slot)) {
      return { kind: 'alreadyCarried', slot };
    }
    if (resident.bodyOffset === VOID_BODY) {
      return { kind: 'gone', slot };
    }
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'busy', reason: busy };
    }
    const carry = this.expanded.carry;
    if (carry.scroll !== 0) {
      return {
        kind: 'busy',
        reason: 'the Carried Stack is still scrolling'
      };
    }
    const refusal = takeRefusal(
      resident.state,
      s => s !== 0 && (this.resident(s)?.state ?? 0) >= 0x80,
      carry.stack.length,
      carry.capacity
    );
    if (refusal === 'tooHeavy') {
      this.narrative.idMessage(2);
      this.state = { ...this.state, narrative: this.narrative.state };
    }
    if (refusal === 'handsFull') {
      return { kind: 'handsFull' };
    }
    if (refusal !== null) {
      return { kind: refusal, slot };
    }
    this.refreshPawn();
    const outcome = take(
      this.expanded.carry,
      this.expanded.residents,
      this.carryWorld,
      { exponent: 0, slot },
      this.state.location,
      { cash: this.state.cash, pawn: this.expanded.pawn },
      this.state.region
    );
    this.settleCarry(outcome);
    if (outcome.kind === 'refused') {
      return {
        kind: 'busy',
        reason:
          outcome.message === 12
            ? 'the player cannot pay for it'
            : 'it cannot be taken from here'
      };
    }
    this.selectCandidate();
    return { kind: 'took', slot };
  }

  /// Move one object slot to where a direct Drop would place it, leaving
  /// the Carried Stack alone. The Shell Console's `fetch`: a move rather
  /// than an acquisition, so of a Take's rules only fixed in place stands.
  fetchObject(slot: number): TourcraftFetchObjectOutcome {
    const resident = this.resident(slot);
    if (slot === 0 || resident === undefined) {
      return { kind: 'missing', slot };
    }
    if (this.carried(slot)) {
      return { kind: 'alreadyCarried', slot };
    }
    if (resident.bodyOffset === VOID_BODY) {
      return { kind: 'gone', slot };
    }
    const busy = this.consoleBusy();
    if (busy !== null) {
      return { kind: 'busy', reason: busy };
    }
    if (this.expanded.carry.scroll !== 0) {
      return {
        kind: 'busy',
        reason: 'the Carried Stack is still scrolling'
      };
    }
    if ((resident.state & 0x10) !== 0) {
      return { kind: 'fixedInPlace', slot };
    }
    const place = this.carryPlace(this.state.location);
    if (
      !place.contact ||
      (place.interior !== null &&
        !place.interior.associations.includes(place.interior.region))
    ) {
      return { kind: 'noRoom', slot };
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        residents: this.expanded.residents.map(r =>
          r.slot === slot
            ? {
                ...r,
                association: place.interior?.region ?? 0,
                body: place.floor,
                bodyOffset: place.body,
                cell: place.cell,
                group: place.group,
                position: [
                  place.eye[0],
                  place.eye[1] - 63,
                  place.eye[2]
                ] as const,
                zone: place.zone
              }
            : r
        )
      }
    };
    this.cue('key_click');
    this.selectCandidate();
    return { kind: 'fetched', slot };
  }

  private handleEagle(): boolean {
    const action = this.state.pending,
      e = this.expanded,
      saved = e.flight;
    if (
      action === 'leave' &&
      saved?.pilot === 'eagle' &&
      saved.mode !== 'foot'
    ) {
      this.state = { ...this.state, pending: null };
      this.manualFlight(f => {
        f.leaveEagle();
      });
      return true;
    }
    if (action !== 'board' || this.state.candidate?.slot !== 3) {
      return false;
    }
    this.state = { ...this.state, admission: 10, pending: null };
    const candidate = this.state.candidate!;
    const resident = e.residents.find(r => r.slot === 3)!;
    const header = this.content.world.models.get(resident.model ?? -1)?.header;
    if (
      this.aboard ||
      !(e.owners['candidate']!['regionFlags']! & REGION_EXTERIOR_BIT) ||
      candidate.exponent > 9 ||
      resident.bodyOffset !== this.state.location ||
      ![1, 13].includes(header?.op ?? 0) ||
      header?.mode !== 64
    ) {
      return true;
    }
    // `$554B0`: read the paired key's held bit, without consuming it.
    if (!e.residents.some(r => r.slot === 181 && (r.state & 0x80) !== 0)) {
      this.narrative.idMessage(3);
      return true;
    }
    const flight = new TourcraftFlight(
      this.promoted,
      undefined,
      this.expanded.selectedIsland
    );
    flight.boardEagle(this.state.location, resident.position, resident.yaw * 4);
    this.state = {
      ...this.state,
      admission: 0,
      tourcraft: {
        ...e,
        flight: flight.state,
        residents: e.residents.map(r =>
          r.slot === 3
            ? { ...r, association: 0, body: 0, bodyOffset: 120, group: 0 }
            : r
        )
      }
    };
    this.cue('key_click');
    this.notes.push('EAGLE hostile encounters');
    return true;
  }

  /// The TOURCRAFT Flight whose service row the bound group installs (#1254): outward on
  /// METIS, the return on TOLOSA; none elsewhere.
  private boardableFlight() {
    return this.state.location === 65_535
      ? undefined
      : flightForGroup(this.promoted, this.content.world.metisGroup);
  }
  /// `$55474..$5554E`: B at resident 13 admits the player to the bound group's TOURCRAFT
  /// Flight, ahead of a fleet's admission (`$5546C` only falls back to it for other
  /// candidates), and starts that flight's pilot script.
  private handleTourcraftBoard(): boolean {
    const candidate = this.state.candidate;
    const flight = this.boardableFlight();
    if (
      this.state.pending === 'board' &&
      candidate?.slot === 13 &&
      this.fleetRide().passenger === 0 &&
      flight !== undefined
    ) {
      this.state = { ...this.state, pending: null };
      const header = this.content.world.models.get(13)?.header;
      if (
        !(
          this.expanded.owners['candidate']!['regionFlags']! &
          REGION_EXTERIOR_BIT
        ) ||
        this.expanded.flight?.mode === 'surface' ||
        this.expanded.flight?.mode === 'space' ||
        candidate.exponent > 9 ||
        ![1, 13].includes(header?.op ?? 0) ||
        header?.mode !== 64
      ) {
        this.state = { ...this.state, admission: 10 };
        return true;
      }
      if (!/[1-9]/.test(this.state.cash.slice(0, 8))) {
        this.narrative.idMessage(12);
        this.state = { ...this.state, admission: 10 };
        return true;
      }
      this.cue('key_click');
      this.narrative.start(flight.script);
      this.state = {
        ...this.state,
        admission: 0,
        tourcraft: { ...this.expanded, armed: true, flight: null }
      };
      return true;
    }
    return false;
  }

  protected override handleInput(): void {
    if (this.expanded.dead) {
      this.state = { ...this.state, pending: null };
      return;
    }
    if (
      this.handleEagle() ||
      this.handleCarry() ||
      this.handleHead() ||
      this.handleTourcraftBoard()
    ) {
      return;
    }
    // A group whose list holds taxis takes the TAXICARD keys, B and a passenger's L (#1253);
    // one whose list holds buses takes B and a passenger's L (#1261).
    const fleet = this.taxiFleet();
    const pending = this.state.pending;
    const buses = this.busFleet();
    if (
      buses !== null &&
      (pending === 'board' ||
        (pending === 'leave' && buses.ride.passenger !== 0))
    ) {
      this.handleBusInput(buses);
      return;
    }
    if (
      fleet !== null &&
      (pending === 'star' ||
        pending === 'board' ||
        pending === 'plus' ||
        pending === 'minus' ||
        (pending === 'leave' && fleet.ride.passenger !== 0))
    ) {
      this.handleFleetInput(fleet);
      return;
    }
    super.handleInput();
  }
  protected override frame(): void {
    this.narrative.step(() => this.simulateFrame());
  }
  private simulateFrame(): void {
    const previous = this.state;
    const wasAboard = this.aboard;
    // The recovered simulation and physical craft keep their own pitch. Apply the
    // Extension after their pass, before drawing and selecting through that view.
    this.state = this.levelView();
    this.deviceFrame();
    this.worldFrame();
    this.lookPitch =
      this.aboard ||
      wasAboard ||
      previous.location !== this.state.location ||
      previous.cell !== this.state.cell ||
      previous.region !== this.state.region
        ? 0
        : freeLook(
            this.lookPitch,
            this.intent.look,
            this.ticksPerFrame * this.tickSeconds
          );
    this.levelPitch = this.state.pitch;
    if (this.lookPitch !== 0) {
      this.state = {
        ...this.state,
        pitch:
          (this.levelPitch -
            Math.round((this.lookPitch * 1024) / (2 * Math.PI))) &
          65_535
      };
      this.selectCandidate();
    }
  }

  /// Restore the recovered view and its numeric caches without changing the live tilt.
  private levelView(): DionSnapshot {
    if (this.lookPitch === 0) {
      return this.state;
    }
    const e = this.expanded;
    return {
      ...this.state,
      pitch: this.levelPitch,
      tourcraft: {
        ...e,
        owners: {
          ...e.owners,
          craft: e.flight
            ? e.owners['craft']!
            : {
                ...e.owners['craft'],
                cosPitch:
                  this.promoted.arithmetic.sine[
                    (this.levelPitch + 256) & 1023
                  ]!,
                pitch: this.levelPitch,
                sinPitch: this.promoted.arithmetic.sine[this.levelPitch & 1023]!
              },
          view: {
            ...e.owners['view'],
            pitch: this.levelPitch,
            pitchTangent: craftDivide(
              this.promoted.arithmetic,
              this.promoted.arithmetic.sine[this.levelPitch & 1023]!,
              this.promoted.arithmetic.sine[(this.levelPitch + 256) & 1023]!
            )
          }
        }
      }
    };
  }

  recentreLook(): void {
    if (this.lookPitch !== 0) {
      this.state = this.levelView();
      this.lookPitch = 0;
      this.selectCandidate();
    }
  }
  private deviceFrame(): void {
    // `$515CC..$515DC`: if `$6E9A != 0`, step Fruit Machine & shared stage 5;
    // else if `$6E94 != 0`, step Wheel of Fortune (`$513EC`).
    let devices = this.expanded.devices;
    let pays = false;
    let bankrupt = false;
    let tick = false;
    if (devices.machine.stage !== 0) {
      const outcome = stepFruitMachine(devices);
      devices = outcome.state;
      pays = outcome.pays;
      bankrupt = outcome.bankrupt;
    } else if (devices.wheel.speed !== 0) {
      const luckyCharmHeld = this.expanded.residents.some(
        r => r.slot === DION_LUCKY_CHARM_SLOT && (r.state & 0x80) !== 0
      );
      const outcome = stepWheelOfFortune(devices, luckyCharmHeld);
      devices = outcome.state;
      tick = outcome.tick;
    }
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        devices: {
          ...devices,
          // `$5A426`: the main frame advances the shared cursor even without a device draw.
          randomCursor: (devices.randomCursor + 1) & 511
        }
      },
      ...(pays
        ? {
            cash: String(
              (BigInt(this.state.cash) + 100_000_000n) % 1_000_000_000_000n
            ).padStart(12, '0')
          }
        : {})
    };
    if (pays || tick) {
      this.cue('key_click');
    }
    if (bankrupt) {
      this.narrative.start(0x76);
      this.state = {
        ...this.state,
        narrative: this.narrative.state
      };
    }
  }
  private rebuildWorkspace(): void {
    this.contents.clear();
    this.worlds.clear();
    if (this.state.location !== 65_535) {
      this.content = this.contentFor(
        this.groupAt(this.state.location, this.state.eye),
        this.state.location
      );
    }
  }

  private rejectPrison(messageId: number): void {
    this.narrative.idMessage(messageId);
    this.state = {
      ...this.state,
      narrative: this.narrative.state,
      tourcraft: { ...this.expanded, instantPrisonTimer: 0 }
    };
  }

  /// `$515DC..$516AC`: validate a dropped INSTANT PRISON (slot 213) on LOGOS `8:$32` and count
  /// 50 passes (`$6EDE = -50 -> 0`) before removing `8:$32` from `$57DA`, consuming slot 213,
  /// flashing `$AAAA`, and rebuilding the workspace so `8:$32` (`structure-018dda`, key 37) appears.
  private stepInstantPrison(): void {
    const timer = this.expanded.instantPrisonTimer;
    if (timer === 0) {
      return;
    }
    if (timer > 0) {
      const prison = this.expanded.residents.find(
        r => r.slot === DION_INSTANT_PRISON_SLOT
      );
      const group =
        this.state.location === 65_535
          ? -1
          : this.groupAt(this.state.location, this.state.eye);
      const xLo = prison ? Math.trunc(prison.position[0]) & 0xff_ff : -1;
      const zLo = prison ? Math.trunc(prison.position[2]) & 0xff_ff : -1;
      const validSite =
        group === 8 &&
        this.state.cell === 0x32 &&
        prison !== undefined &&
        prison.bodyOffset === 0x44 &&
        Math.trunc(prison.position[1]) === 0 &&
        xLo > 0x75_7e &&
        xLo <= 0x77_fe &&
        zLo > 0x7b_28 &&
        zLo <= 0x7d_a8;
      if (!validSite) {
        this.rejectPrison(0x17);
        return;
      }
      // `$51640`: holding RED TAPE (slot 126, `$6616` bit 7) bypasses both `flag $0B` and `flag $0C`.
      const redTapeHeld =
        (this.expanded.residents.find(r => r.slot === DION_RED_TAPE_SLOT)
          ?.state ?? 0) >= 128;
      if (!redTapeHeld) {
        if (!this.narrative.state.flags[FLAG_LAND_TITLE]) {
          this.rejectPrison(0x17);
          return;
        }
        if (!this.narrative.state.flags[FLAG_PLANNING_PERMISSION]) {
          this.rejectPrison(0x18);
          return;
        }
      }
      this.narrative.idMessage(0x19);
      this.state = {
        ...this.state,
        narrative: this.narrative.state,
        tourcraft: { ...this.expanded, instantPrisonTimer: -50 }
      };
      return;
    }
    const nextTimer = timer + 1;
    if (nextTimer < 0) {
      this.state = {
        ...this.state,
        tourcraft: { ...this.expanded, instantPrisonTimer: nextTimer }
      };
      return;
    }
    const first = this.expanded.structureDamage[0];
    const structureDamage =
      first !== undefined &&
      first.group === 8 &&
      first.cell === 0x32 &&
      first.word === 0
        ? this.expanded.structureDamage.slice(1)
        : this.expanded.structureDamage.filter(
            d => !(d.group === 8 && d.cell === 0x32 && d.word === 0)
          );
    const residents = this.expanded.residents.map(r =>
      r.slot === DION_INSTANT_PRISON_SLOT
        ? {
            ...r,
            association: 0,
            body: 0,
            bodyOffset: 0,
            cell: 0,
            group: 0
          }
        : r
    );
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.expanded,
        instantPrisonTimer: 0,
        residents,
        screenFlash: 0xaa_aa,
        structureDamage
      }
    };
    this.rebuildWorkspace();
  }

  private worldFrame(): void {
    if (this.expanded.blastPending) {
      this.detonate();
    }
    if (this.expanded.dead) {
      this.narrative.frame();
      this.state = { ...this.state, narrative: this.narrative.state };
      return;
    }
    if (this.expanded.instantPrisonTimer !== 0) {
      this.stepInstantPrison();
    }
    const previous = this.state.tourcraft!;
    if (this.state.frame > 0) {
      this.state = {
        ...this.state,
        tourcraft: updateTourcraftOwners(
          this.promoted,
          this.state,
          this.state,
          true,
          this.switchedFrom
        )
      };
      const won = Boolean(this.narrative.state.flags[22]);
      const indoors =
        !this.aboard &&
        this.state.region > 0 &&
        (this.regionFlags() & 0xc0_00) === 0;
      const cloaked = this.expanded.residents.some(
        r => r.slot === DION_CLOAKING_DEVICE_SLOT && (r.state & 0x80) !== 0
      );
      const space = previous.flight?.mode === 'space';
      const currentGroup =
        this.state.location === 65_535
          ? 0
          : this.groupAt(this.state.location, this.state.eye);
      const flightEye: readonly [number, number, number] = previous.flight
        ? [
            previous.flight.craft.x,
            previous.flight.craft.y,
            previous.flight.craft.z
          ]
        : this.state.eye;
      const flightPitch = previous.flight?.craft.trig.pitch ?? this.state.pitch;
      const flightYaw = previous.flight?.craft.trig.yaw ?? this.state.heading;
      let encounterForStep = previous.encounter;
      let sound = this.state.sound;
      let collision = this.expanded.collision;
      let debris = stepDebris(this.expanded.debris);
      let devices = this.expanded.devices;
      let transporter = this.expanded.transporter;
      let screenFlash = this.expanded.screenFlash;

      // `$511D2..$513E8`: Player Projectile launcher runs outdoors (`$7142 == 0`) and in
      // space (`$7142 == 2`), never indoors (`$7142 == 1`). Requires aboard any pilotable craft
      // (`$7144 >= 0`, `$6EB2 == 0`; firing guard `$725A` is not yet modelled in `/dion` and is
      // `0` in all playable states). Firing while registered as an election candidate
      // (`FLAG_CANDIDATE`) fires one-shot Script `$12` (`GUN CRAZY CANDIDATE`, `-6%` poll).
      if (!indoors) {
        const canFire =
          previous.flight !== null &&
          previous.flight.mode !== 'foot' &&
          !this.passengerAboard();
        const launched = launchPlayerProjectile(
          this.promoted,
          encounterForStep,
          {
            body: this.state.location,
            canFire,
            eye: flightEye,
            firing: this.firing,
            group: currentGroup,
            pitch: flightPitch,
            speed: previous.flight?.craft.speed ?? 0,
            yaw: flightYaw
          }
        );
        encounterForStep = launched.encounter;
        if (launched.fired) {
          // `$51226`: authentic `$4CA40` priority-3 shot sound on channel B.
          sound = requestSound(sound, 'shot');
          ({ collision, devices, transporter } = preemptChannelBPriority3(
            collision,
            devices,
            transporter
          ));
          if (this.narrative.state.flags[FLAG_CANDIDATE]) {
            this.narrative.start(0x12);
          }
        }
      }

      const indoorHeld =
        !this.aboard &&
        this.state.region > 0 &&
        (this.regionFlags() & 0x80_00) === 0;
      const runEncounter =
        won ||
        isHostileEncounter(encounterForStep) ||
        activePlayerProjectileCount(encounterForStep) > 0 ||
        (!indoorHeld &&
          (encounterForStep.request !== 0 ||
            activeEncounterCraftCount(encounterForStep) > 0 ||
            !(
              previous.flight?.pilot === 'eagle' &&
              previous.flight.mode !== 'foot'
            )));
      if (runEncounter) {
        const stepped = encounterTail(
          this.promoted,
          encounterForStep,
          flightEye,
          flightPitch,
          flightYaw,
          this.state.location,
          currentGroup,
          space,
          [
            previous.owners['view']!['eyeX']!,
            previous.owners['view']!['relativeY']!,
            previous.owners['view']!['eyeZ']!
          ],
          { cloaked, indoors, won }
        );
        let nextEncounter = stepped.encounter;
        let shieldCharges = this.expanded.shieldCharges;
        let dead: boolean = this.expanded.dead;
        if (stepped.kills > 0) {
          // `$51110..$51196`: authentic `$4CA40` priority-3 kill sound, `$AA00` flash,
          // and `$4CF6E` (`$6EE2 <- $03FF`, 64-pass) explosion debris burst.
          sound = requestSound(sound, 'shot');
          ({ collision, devices, transporter } = preemptChannelBPriority3(
            collision,
            devices,
            transporter
          ));
          screenFlash = DION_KILL_FLASH;
          if (stepped.killPosition !== null) {
            debris = startDebris(this.state.location, stepped.killPosition);
          }
          // Update encounter first so `^2` in message `$31` reads the post-kill fleet total.
          this.state = {
            ...this.state,
            sound,
            tourcraft: {
              ...this.expanded,
              collision,
              debris,
              devices,
              encounter: nextEncounter,
              screenFlash,
              transporter
            }
          };
          // `$51176..$51188`: show `$31` (`ENEMY SHIP DESTROYED - 0 LEFT`) first so Script `$81`
          // queues behind it rather than overwriting the bar synchronously on the final kill.
          this.narrative.idMessage(0x31);
          if (fleetRemaining(nextEncounter.pairBytes) === 0) {
            this.narrative.start(0x81);
          }
        }
        if (stepped.zapped) {
          const holdsShield = this.expanded.residents.some(
            r => r.slot === DION_SHIELD_SLOT && (r.state & 0x80) !== 0
          );
          if (holdsShield && shieldCharges > 0) {
            shieldCharges -= 1;
            this.state = {
              ...this.state,
              tourcraft: { ...this.expanded, shieldCharges }
            };
            this.narrative.idMessage(0x34);
          } else {
            // `$52520..$52534`: shot death shows `$30`, sets `$70F8 <- 1`, and clears
            // `$6FF48 <- 0` only (without calling `$511A8` to despawn surviving craft).
            this.narrative.idMessage(0x30);
            dead = true;
            nextEncounter = { ...nextEncounter, request: 0 };
          }
        }
        this.state = {
          ...this.state,
          narrative: this.narrative.state,
          sound,
          tourcraft: {
            ...this.expanded,
            collision,
            dead,
            debris,
            devices,
            encounter: nextEncounter,
            screenFlash,
            shieldCharges,
            transporter
          }
        };
        if (dead) {
          return;
        }
      } else if (
        encounterForStep !== previous.encounter ||
        debris !== this.expanded.debris ||
        sound !== this.state.sound
      ) {
        this.state = {
          ...this.state,
          narrative: this.narrative.state,
          sound,
          tourcraft: {
            ...this.expanded,
            collision,
            debris,
            devices,
            encounter: encounterForStep,
            transporter
          }
        };
      }
    }
    const e = this.expanded;
    this.narrative.top(this.state.clock.seconds);
    if (
      this.state.pending === 'board' &&
      this.state.candidate?.slot === 13 &&
      !this.passengerAboard()
    ) {
      this.handleInput();
      if (this.expanded.armed) {
        this.state = {
          ...this.state,
          frame: this.state.frame + 1,
          frameCounter: (this.state.frameCounter + 1) & 65_535
        };
        this.animateDriver();
        this.animateFaces();
        this.selectCandidate();
        return;
      }
    }

    if (
      !this.aboard &&
      this.state.pending === 'board' &&
      this.state.candidate?.slot === 3
    ) {
      this.handleInput();
      if (
        this.expanded.flight?.pilot === 'eagle' &&
        this.expanded.flight.mode === 'surface'
      ) {
        this.state = {
          ...this.state,
          frame: this.state.frame + 1,
          frameCounter: 0
        };
        this.publishFlight();
        this.animateFaces();
        this.selectCandidate();
        this.state = { ...this.state, narrative: this.narrative.state };
        return;
      }
    }

    if (e.armed) {
      const flight = new TourcraftFlight(
        this.promoted,
        this.boardableFlight()!.stream,
        e.selectedIsland
      );
      // Header initialization owns this atomic frame, retaining the global tick
      // phase and existing VM; the first pilot fetch is playback frame 2.
      flight.frame(0);
      this.cue('ambient');
      this.state = {
        ...this.state,
        frame: this.state.frame + 1,
        frameCounter: 1,
        pending: null,
        tourcraft: {
          ...e,
          armed: false,
          encounter: { ...e.encounter, priorEye: flight.state.priorPose },
          flight: flight.state
        }
      };
      this.publishFlight();
      this.animateFaces();
      return;
    }
    if (e.flight !== null && e.flight.mode !== 'foot') {
      const flight = new TourcraftFlight(
        this.promoted,
        e.flight,
        e.selectedIsland
      );
      const before = flight.state.mode;
      if (flight.state.pilot === 'eagle') {
        this.handleInput();
        flight.state = this.expanded.flight!;
      }
      if (flight.state.frameWord >= 2) {
        this.narrative.frame();
      }
      const stick =
        (this.intent.pitch < 0 ? 1 : this.intent.pitch > 0 ? 2 : 0) |
        (this.intent.turn < 0 ? 4 : this.intent.turn > 0 ? 8 : 0);
      const enteringBody = flight.state.arrival !== null;
      // Body Entry installs the landing Body's service row, whose stream header places the
      // resident TOURCRAFT there.
      const bodyYaw = enteringBody
        ? residenceYaw(this.promoted, flight.state.arrival!)
        : undefined;
      if (enteringBody) {
        this.bindBodyEntry(flight.state.arrival!, [
          flight.state.craft.x,
          flight.state.craft.y,
          flight.state.craft.z
        ]);
      }
      flight.frame(
        stick,
        () => this.runBuses(),
        () => this.cue('collision'),
        offset => this.expanded.phases[offset / 4]!,
        this.state.region === 0
      );
      if (flight.refusedBody !== null) {
        this.notes.push(`Body ${flight.refusedBody} has no promoted content`);
      }
      if (flight.pressureEscaped) {
        this.narrative.idMessage(8);
      }
      if (flight.consumedKey !== null) {
        this.narrative.latchKey(flight.consumedKey);
      }
      const landedManual = flight.landedBody !== null;
      if (landedManual) {
        this.bindBodyEntry(flight.landedBody!, [
          flight.state.craft.x,
          flight.state.craft.y,
          flight.state.craft.z
        ]);
      }
      if (enteringBody || landedManual) {
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            encounter: resetEncounter(
              this.expanded.encounter,
              flight.state.body
            )
          }
        };
      }
      this.state = {
        ...this.state,
        frame: this.state.frame + 1,
        frameCounter: flight.state.frameWord,
        pending: null,
        tourcraft: {
          ...this.expanded,
          encounter: {
            ...this.expanded.encounter,
            priorEye: flight.state.priorPose
          },
          flight: flight.state
        }
      };
      this.animateDriver();
      this.animateFaces();
      if (before === 'surface' && flight.state.mode === 'space') {
        // `$56B66` -> `$511A8`: launching into space clears active encounter and despawns
        // slots 56..59 while preserving `$6E62` and `flag $19`.
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            encounter: clearEncounter(this.expanded.encounter)
          }
        };
        this.cue('ambient');
        this.narrative.top(this.state.clock.seconds);
        this.narrative.frame();
        this.animateDriver();
        this.animateFaces();
      }
      if (flight.state.mode === 'foot' && before !== 'foot') {
        this.cue('cut');
        this.cue('key_click');
      }
      this.reinstallAfterSearch(this.publishFlight(bodyYaw));
    } else {
      const priorPose = this.state.eye;
      const priorCell = this.state.cell;
      super.frame();
      this.runBuses(priorCell);
      // Passenger `$51966..$51982` binds and samples after the service copy;
      // an empty service samples against the preceding player binding.
      const sampledCell = this.passengerAboard() ? this.state.cell : priorCell;
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          playerZone: this.zoneAt(
            this.state.eye,
            this.state.location,
            sampledCell
          )
        }
      };
      this.state = {
        ...this.state,
        tourcraft: {
          ...this.expanded,
          encounter: { ...this.expanded.encounter, priorEye: priorPose }
        }
      };
      if (this.expanded.flight?.mode === 'foot') {
        const flight = this.expanded.flight;
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            flight: {
              ...flight,
              craft: {
                ...flight.craft,
                pitch: this.state.pitch,
                trig: { pitch: this.state.pitch, yaw: this.state.heading },
                x: this.state.eye[0],
                y: this.state.eye[1],
                yaw: this.state.heading,
                z: this.state.eye[2]
              },
              priorPose
            }
          }
        };
      }
      this.animateFaces();
    }
    this.stepTransporter();
    for (const effect of this.narrative.drainEffects()) {
      if (effect.kind === 'modelSwapA') {
        // `$52F6A`: bind chair 97 to entry 316 (BIL'S CHAIR), PCB 218 to entry 317 (P C BIL),
        // and clear fixed bit 4 on chair 97 (`$65A2`) and table 224 (`$679E`).
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            residents: this.expanded.residents.map(r =>
              r.slot === 97
                ? { ...r, model: 316, state: r.state & ~0x10 }
                : r.slot === 218
                  ? { ...r, model: 317 }
                  : r.slot === 224
                    ? { ...r, state: r.state & ~0x10 }
                    : r
            )
          }
        };
        continue;
      }
      if (effect.kind === 'modelSwapB') {
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            residents: this.expanded.residents.map(r =>
              r.slot === 97
                ? { ...r, model: 316 }
                : r.slot === 218
                  ? { ...r, model: null }
                  : r
            )
          }
        };
        continue;
      }
      if (effect.kind === 'objectBit') {
        // `$52EF2`: the resident's state byte; the election result gives DOOR KEY A 34 its
        // held bit this way, with no Carried Stack entry (#1086).
        const mask = 1 << effect.bit;
        this.state = {
          ...this.state,
          tourcraft: {
            ...this.expanded,
            residents: this.expanded.residents.map(r =>
              r.slot === effect.slot
                ? { ...r, state: effect.set ? r.state | mask : r.state & ~mask }
                : r
            )
          }
        };
        continue;
      }
      if (effect.kind === 'click') {
        this.cue('key_click');
        continue;
      }
      this.state =
        effect.kind === 'cash'
          ? { ...this.state, cash: effect.value }
          : effect.kind === 'cashAdd'
            ? {
                ...this.state,
                cash: String(
                  (BigInt(this.state.cash) + BigInt(effect.value)) %
                    1_000_000_000_000n
                ).padStart(12, '0')
              }
            : {
                ...this.state,
                tourcraft: {
                  ...this.expanded,
                  encounter: {
                    ...this.expanded.encounter,
                    request: effect.request
                  }
                }
              };
    }
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  protected override canInstallDriver(): boolean {
    return this.state.driver.remaining === 0;
  }

  /// The resident's held bit, or DOOR KEY A as the opening script's op `$20` hands it
  /// over (still recorded as `keyA`, not on the resident).
  protected override holdsKey(key: number): boolean {
    return (
      super.holdsKey(key) ||
      this.expanded.residents.some(
        r => r.slot === key && (r.state & 0x80) !== 0
      )
    );
  }

  protected override finishDriver() {
    return { ...this.state.driver, profile: false, remaining: 0 };
  }
  private animateFaces(): void {
    this.state = {
      ...this.state,
      narrative: this.narrative.state,
      tourcraft: advanceFaces(
        this.promoted,
        this.expanded,
        this.narrative.state.message.busy &&
          this.expanded.owners['message']!['mode'] === 0 &&
          Boolean(this.narrative.state.flags[13])
      )
    };
  }
  /// Body Entry (`$5A15E`): bind the destination Body's nearest island workspace,
  /// clear the bound cell/doors/region, and install its taxi or island services.
  private bindBodyEntry(
    offset: number,
    eye: readonly [number, number, number]
  ): void {
    this.content = this.contentFor(this.enterIsland(offset, eye), offset);
    this.state = {
      ...this.state,
      cell: 0,
      doors: new Map(),
      location: offset,
      region: 0
    };
    // Body Entry forces the island bind: `$5A1EA` sets the group word `$6FDE` to `$FFFF`, and `$5A1F0` runs the nearest search `$57544`.
    this.bindIslandServices(true);
  }
  /// Answers whether the Selected Island step searched (`stepSelectedIsland`).
  private publishFlight(bodyYaw?: number): boolean {
    const f = this.expanded.flight!;
    const c = f.craft;
    const copied = dionFlightView(this.content.world.rotationTable, f);
    // The classifier runs in the aboard draw; on foot only the disembark path runs it, after
    // an aboard pass at the same position, so a foot pass on the same Body leaves it alone.
    const onFoot =
      f.mode === 'foot' &&
      f.body === this.state.location &&
      promotedIsland(this.promoted, f.body, this.expanded.selectedIsland) !==
        undefined;
    if (onFoot) {
      // The disembark path measures the cell afresh (`$58DDA`) before classifying.
      this.switchedFrom = null;
    }
    const searched = onFoot
      ? false
      : this.stepSelectedIsland(f.mode === 'space' ? null : f.body, {
          x: dionFlightEye(f)[0]!,
          z: dionFlightEye(f)[2]!
        });
    const e = this.expanded;
    const group =
      f.mode === 'space' ? null : this.groupAt(f.body, [c.x, c.y, c.z]);
    if (
      group !== null &&
      (this.content.world.metisGroup !== group ||
        this.state.location !== f.body)
    ) {
      this.content = this.contentFor(group, f.body);
      this.state = { ...this.state, doors: new Map(), region: 0 };
    }
    const eye = dionFlightEye(f);
    const footEye = f.pilot === 'eagle' ? eye : ([c.x, 63, c.z] as const);
    const location = f.mode === 'space' ? 65_535 : f.body;
    const cell = f.mode === 'space' ? this.state.cell : this.cellAt(eye);
    const crossed =
      f.pilot === 'eagle' && f.mode === 'surface' && cell !== this.state.cell;
    const residents = e.residents.map(r =>
      f.pilot === 'eagle' && r.slot === 3
        ? f.mode === 'foot'
          ? {
              ...r,
              association: 0,
              body: 0,
              bodyOffset: f.body,
              cell,
              group: group!,
              position: [c.x, c.y - 63, c.z] as const,
              yaw: (c.yaw >>> 2) & 255,
              zone: this.zoneAt([c.x, c.y, c.z], f.body, cell)
            }
          : { ...r, association: 0, body: 0, bodyOffset: 120, group: 0 }
        : f.pilot === 'tourcraft' && r.slot === 13
          ? {
              ...r,
              bodyOffset: location & 255,
              cell,
              position: [
                c.x,
                (f.mode === 'foot' ? c.y - 63 : c.y + 56) >>> 0,
                c.z
              ] as const,
              yaw:
                f.mode === 'foot'
                  ? (((c.yaw - f.cabinOffset) & 65_535) >>> 2) & 255
                  : (bodyYaw ?? r.yaw),
              zone:
                f.mode === 'space'
                  ? this.expanded.playerZone
                  : this.zoneAt([c.x, c.y, c.z], f.body, this.state.cell)
            }
          : r
    );
    this.state = {
      ...this.state,
      cell,
      // A craft crossing into another cell unbinds the last one's doors, as walking and the
      // taxi do (docs/research/mercenary-iii-prison-door.md); a door kept past its cell would
      // name a structure the Save no longer binds (#1076).
      doors: cell === this.state.cell ? this.state.doors : new Map(),
      eye: f.mode === 'foot' ? footEye : eye,
      heading: copied.yaw,
      location,
      pitch: copied.pitch,
      region: f.mode === 'foot' ? this.regionAtEye(cell, footEye) : 0,
      tourcraft: {
        ...e,
        playerZone:
          f.pilot === 'eagle'
            ? this.zoneAt([c.x, c.y, c.z], f.body, cell)
            : residents.find(r => r.slot === 13)!.zone,
        residents
      }
    };
    // `$5A762`: the EAGLE crossing into another surface cell runs the cell change, and the
    // surface reader `$55FE4` with it below the height gate (#1086).
    if (crossed) {
      this.cellChanged();
    }
    return searched;
  }
  private zoneAt(
    eye: readonly [number, number, number],
    body: number,
    at: number
  ): number {
    const world = this.worldFor(this.groupAt(body, eye), body);
    const cell = world.cells.find(c => c.cell === at);
    const detail = cell && world.details.get(cell.detail);
    return cell && detail ? zoneOf({ cell, detail }, eye[0], eye[2]) : 0;
  }
  protected override cellAt(eye: readonly [number, number, number]): number {
    const [gx, gz] = this.content.world.opening.groupOrigin;
    const x = Math.floor(eye[0] / 65_536) - gx;
    const z = Math.floor(eye[2] / 65_536) - gz;
    // `$55E90..$55EC0`: when `$70C0` is raised (MIDAS, `uniformField`), mask `(x, z)` to
    // `0..15` so the 16×16 window wraps across the entire Body.
    if (this.content.world.uniformField) {
      return ((z & 15) << 4) | (x & 15);
    }
    return x >= 0 && x < 16 && z >= 0 && z < 16 ? z * 16 + x : 0;
  }
  protected override frameState(): DionFrameState {
    return this.expandedFrameState();
  }
  expandedFrameState(): DionFrameState {
    const e = this.state.tourcraft;
    if (!e) {
      return dionWalkerFrameState(this.state);
    }
    const f = e.flight;
    const space = f?.mode === 'space';
    const surface = surfaceBody(this.state.location);
    const c = f?.craft;
    const v = e.owners['view']!;
    const yaw = v['yaw']!;
    const pitch = v['pitch']!;
    const roll = v['roll']!;
    const body = this.promoted.system.bodies.find(b => b.offset === surface)!;
    const phase = e.phases[this.state.location / 4];
    // `$543DE..$5442A`: a beacon flashes only while its locator's state byte has the held
    // bit — BLUE (lamp 5) tests BLUE BEACON LOCATOR 40 (`$64BE`), RED (lamp 4) tests RED
    // BEACON LOCATOR 41 (`$64C2`).
    const held = (slot: number) =>
      ((e.residents.find(r => r.slot === slot)?.state ?? 0) & 0x80) !== 0;
    return {
      ...dionWalkerFrameState(this.state),
      articulationAngle: e.owners['animation']!['sampledAngle']!,
      beaconGates: new Map([
        [5, held(40)],
        [4, held(41)]
      ]),
      cameraAngles: { pitch, roll, yaw },
      ...(c && f.mode !== 'foot'
        ? { craftAngles: { pitch: c.pitch, roll: c.roll, yaw: c.yaw } }
        : {}),
      debris:
        e.debris !== null && e.debris.body === this.state.location
          ? e.debris
          : null,
      driverProfile: this.narrative.state.flags[15]
        ? this.state.driver.profile
        : this.narrative.state.message.busy &&
          e.owners['message']!['selectedGlyph'] !== 0,
      eye: [v['eyeX']!, v['eyeY']!, v['eyeZ']!] as const,
      floor: e.lift.floor,
      heading: yaw,
      passenger:
        f && f.mode !== 'foot'
          ? f.pilot === 'eagle'
            ? 3
            : 13
          : this.fleetRide().passenger || null,
      pilotHead: f && f.mode !== 'foot' ? 279 : 263,
      pitch,
      residents: new Map(
        this.drawnResidents().map(
          r => [r.slot, { position: r.position, yaw: r.yaw }] as const
        )
      ),
      roll,
      routeLettering: routeLettering(this.promoted, e.buses),
      skyView: {
        body: space ? null : surface,
        clipRow: e.owners['sky']!['clipRows']!,
        day: this.state.day,
        latitude: e.owners['location']!['latitudeSample']!,
        longitude: e.owners['location']!['longitudeSample']!,
        pitch,
        roll,
        routine: space
          ? 'space'
          : f && f.mode === 'surface'
            ? 'flight'
            : 'onFoot',
        systemEye: f
          ? [f.space.x, f.space.y, f.space.z]
          : [body.centre[0], 64, body.centre[2]],
        ...(space || phase === undefined
          ? {}
          : {
              turn: {
                held: this.passengerAboard()
                  ? { latitude: v['latitude']!, longitude: v['longitude']! }
                  : null,
                phase
              }
            }),
        yaw
      },
      // The Selected Island (#1291): the coast `drawCoast` and the Enhanced ground classify by.
      selectedIsland: e.selectedIsland,
      tokens: new Map([
        ...faceOutputs(this.promoted, e),
        [0x99, e.devices.machine.reels],
        [
          0x9a,
          [
            e.devices.wheel.text.charCodeAt(0),
            e.devices.wheel.text.charCodeAt(1)
          ]
        ],
        // Tokens `$80` and `$81` both name `$B2D0`, the Floor Label's buffer, which every
        // step and arrival rewrites.
        [0x80, [floorLabelCode(this.labelFloor)]],
        [0x81, [floorLabelCode(this.labelFloor)]]
      ]),
      wheelAngle: e.devices.wheel.angle
    };
  }
  private drawnResidents() {
    return [
      ...this.expanded.residents.filter(
        r => r.bodyOffset === (this.state.location & 255)
      ),
      ...this.expanded.encounter.actors
        .filter(
          a =>
            a.state !== 0 &&
            a.slot >= 50 &&
            a.slot <= 59 &&
            a.bodyOffset === this.state.location
        )
        .map(a => ({
          association: 0,
          body: a.floor,
          cell: a.cell,
          group: a.group,
          model:
            a.slot <= 52
              ? DION_PLAYER_PROJECTILE_MODEL
              : a.slot <= 55
                ? DION_INCOMING_SHOT_MODEL
                : isHostileRequest(this.expanded.encounter.request)
                  ? DION_ATTACK_SHIP_MODEL
                  : 320,
          position: [a.x, a.y, a.z] as const,
          slot: a.slot,
          state: a.objectState,
          yaw: a.yaw,
          zone: a.zone
        }))
    ];
  }
  panelView() {
    return tourcraftPanelView(this.state, this.promoted, this.runMode);
  }
  /// The world and state one frame is planned from, which the Authentic planner and the
  /// Enhanced scene both take.
  frameInputs(): readonly [DionFrameWorld, DionFrameState] {
    // Space keeps METIS's world, as it always has; on a Body the bound workspace's.
    const world = this.worldFor(
      this.state.location === 65_535 ? 3 : this.content.world.metisGroup,
      surfaceBody(this.state.location)
    );
    const floor = this.expanded.owners['location']!['floor']!;
    // `$53C7C..$53C8C`: an interior resident joins its region's queue only on the current Floor.
    const residents = this.drawnResidents().filter(
      r => r.association === 0 || r.body === floor
    );
    return [
      {
        ...world,
        drawList: {
          ...world.drawList,
          // `$53C2A`, run every frame: slot 0, then every resident of the current Body with
          // association 0, from slot 255 down.
          fixed: [
            0,
            ...residents
              .filter(r => r.association === 0)
              .map(r => r.slot)
              .sort((a, b) => b - a)
          ]
        },
        residents
      },
      this.expandedFrameState()
    ];
  }
  planFrame() {
    return planDionFrame(...this.frameInputs());
  }
  /// The frame as the shared Enhanced planner takes it (ADR 0077), with `doors` opened as the
  /// Enhanced view draws them between frames where given (ADR 0078).
  enhancedScene(doors?: ReadonlyMap<number, DionDoorState>): DionEnhancedScene {
    const [world, state] = this.frameInputs();
    return dionEnhancedScene(
      world,
      doors === undefined ? state : { ...state, doors }
    );
  }
  protected override admissionFlags(): number {
    return this.state.tourcraft
      ? this.expanded.owners['candidate']!['regionFlags']!
      : super.admissionFlags();
  }
  protected override selectCandidate(): void {
    if (!this.state.tourcraft) {
      super.selectCandidate();
      return;
    }
    const oldLocation = this.expanded.owners['location']!;
    const land =
      (((this.state.eye[0] & 65_535) - 16_384) |
        ((this.state.eye[2] & 65_535) - 16_384)) &
      65_535;
    const flags =
      this.expanded.owners['craft']!['support']! & 32_768 || land & 32_768
        ? 49_152
        : oldLocation['cell'] !== this.state.cell ||
            oldLocation['region'] !== this.state.region
          ? this.state.region > 0
            ? super.admissionFlags()
            : 49_152
          : this.admissionFlags();
    this.state = {
      ...this.state,
      tourcraft: updateTourcraftOwners(this.promoted, this.state, {
        ...this.state,
        frame: this.state.frame - 1
      })
    };
    const candidate = this.planFrame().candidate;
    this.state = {
      ...this.state,
      candidate,
      tourcraft: {
        ...this.expanded,
        owners: {
          ...this.expanded.owners,
          candidate: {
            ...this.expanded.owners['candidate'],
            regionFlags: flags
          }
        }
      }
    };
  }
  override captureResume(): TourcraftResume {
    const record = super.captureResume();
    const level = this.levelView();
    const [world, view] = this.frameInputs();
    const candidate =
      this.lookPitch === 0
        ? record.snapshot.candidate
        : planDionFrame(world, {
            ...view,
            cameraAngles: { ...view.cameraAngles!, pitch: level.pitch },
            pitch: level.pitch,
            skyView: { ...view.skyView!, pitch: level.pitch }
          }).candidate;
    return {
      ...record,
      ...this.narrative.continuation(),
      snapshot: {
        ...record.snapshot,
        candidate,
        pitch: level.pitch,
        tourcraft: {
          ...level.tourcraft!,
          liveIntent: { ...this.intent, look: 0, running: this.runMode }
        }
      }
    };
  }
}

/// Mercenary III's `model-0316f8` shares Damocles's `object-038820` region box (ADR 0096).
const TRANSPORTER_CUBE_BOUNDS: CubeBounds = [
  [-50, 50],
  [-128, 0],
  [-50, 50]
];

const transporterAt = (
  residents: readonly CarriedResident[],
  location: number,
  eye: readonly [number, number, number]
): number => {
  if (location === 65_535) {
    return 0;
  }
  const point = { x: eye[0], y: eye[1], z: eye[2] };
  for (let slot = FIRST_TRANSPORTER; slot <= LAST_TRANSPORTER; slot++) {
    const r = residents.find(item => item.slot === slot);
    if (r === undefined || r.bodyOffset !== location) {
      continue;
    }
    if (
      insideTransporterCube(
        point,
        { x: r.position[0], y: r.position[1], z: r.position[2] },
        TRANSPORTER_CUBE_BOUNDS
      )
    ) {
      return slot;
    }
  }
  return 0;
};

const slotResidence = (r: CarriedResident | undefined): SlotResidence => {
  if (r === undefined || r.bodyOffset === 0) {
    return 'none';
  }
  if (r.bodyOffset === VOID_BODY) {
    return 'carried';
  }
  return r.association !== 0 ? 'structure' : 'surface';
};

/// Each installed bus's route number as two character codes, by slot (`$6DA0+o`).
const routeLettering = (
  content: TourcraftContent,
  service: DionBusService | null
): ReadonlyMap<number, readonly number[]> =>
  new Map(
    service === null
      ? []
      : (content.islandServices.groups.get(service.group)?.buses ?? []).map(
          b => [b.slot, [b.routeNumber >>> 8, b.routeNumber & 0xff]] as const
        )
  );

/// `$4DF46`: the bound group's twenty-character label for the cell a card names, as the
/// centre box's two lines of ten; undefined for none.
const labelLines = (
  state: import('./session.ts').DionSnapshot,
  content: TourcraftContent
): readonly [string, string] | undefined => {
  const fleet = state.tourcraft!.buses;
  const label =
    fleet !== null && state.cardDestination !== 0
      ? content.head.locationLabels
          .get(fleet.group)
          ?.records.get(state.cardDestination)
      : undefined;
  return label === undefined
    ? undefined
    : [label.slice(0, 10), label.slice(10, 20)];
};

/// The BUS PASS's centre box: the Bus Stop `$4DC3E` last drew, or the BUS PASS's own lines.
const busPassLines = (
  state: import('./session.ts').DionSnapshot,
  content: TourcraftContent
): readonly [string, string] =>
  labelLines(state, content) ??
  content.legacy.panel.strings.card.get('busPass')!;

export const tourcraftPanelView = (
  state: import('./session.ts').DionSnapshot,
  content: TourcraftContent,
  running = false
) => {
  // A taxi's passenger sees the TAXICARD with the bound group's label for the destination
  // (`$4DF46`): its twenty characters as two lines of ten.
  const riding = ridingTaxi(content, state.tourcraft!.buses);
  const card = dionCardPanelView(state, content.legacy, riding);
  const lines = riding ? labelLines(state, content) : undefined;
  const view =
    lines !== undefined && card.centre.kind === 'card'
      ? { ...card, centre: { ...card.centre, lines } }
      : card;
  const flight = state.tourcraft!.flight;
  const inCube =
    flight?.mode !== 'space' &&
    transporterAt(state.tourcraft!.residents, state.location, state.eye) !== 0;
  const body = inCube
    ? VOID_BODY
    : flight?.mode === 'space'
      ? flight.space.nearest
      : state.location;
  const home = heldPromotedIsland(
    content,
    state.location,
    { x: state.eye[0], z: state.eye[2] },
    state.tourcraft!.selectedIsland
  );
  return {
    ...view,
    centre: tourcraftCentre(state, content) ?? view.centre,
    grid: [
      Math.floor(state.eye[0] / 65_536) - home.origin[0],
      Math.floor(state.eye[2] / 65_536) - home.origin[1]
    ] as const,
    // `$4E446`: the head object's name, as far as its scroll has come.
    inventory: state.tourcraft!.carry.label,
    location:
      content.system.bodies.find(b => b.offset === body)?.name ?? view.location,
    running,
    ...(flight && flight.mode !== 'foot'
      ? {
          speed: {
            reverse: (flight.craft.throttle & 0x80_00) !== 0,
            value: flight.craft.panelSpeed
          }
        }
      : {})
  };
};

/// The centre box while a transition runs or a panel other than the TAXICARD's is open. The
/// TAXICARD at rest keeps its own card view, which writes the destination text.
const tourcraftCentre = (
  state: import('./session.ts').DionSnapshot,
  content: TourcraftContent
): DionCentreView | undefined => {
  const { box, open } = state.tourcraft!.head;
  if (box.steps === 0 && (open === null || open.slot === 104)) {
    return undefined;
  }
  const { logo, taxicard } = content.legacy.panel.centre;
  const art = (slot: number | null, field: boolean): DionCentreArt => {
    const row = slot === null ? undefined : openRow(content.head, slot);
    return slot === 104 || row === undefined
      ? slot === 104
        ? taxicard
        : logo
      : {
          colour1From152: row.colour1From152,
          colour4: row.colour4,
          pixels: panelArt(content.head, row, state.tourcraft!.switches, field)
        };
  };
  const name =
    open === null
      ? undefined
      : documentItems(content.head, open.slot)[open.item]?.name;
  return {
    from: art(
      box.steps === 0 ? box.to : box.from,
      box.steps === 0 || box.fromItem !== null
    ),
    ...(name === undefined
      ? {}
      : { item: { field: content.head.itemField, name } }),
    // The REGISTRATION CARD shows the name typed so far (`$4DF82`, #1086).
    ...(open !== null &&
    dionHeadTable(content.head, state.narrative.flags).kind(open.slot) === 'log'
      ? {
          item: {
            field: content.head.nameField,
            name: (state.narrative as TourcraftScriptState).name
          }
        }
      : {}),
    // The TIMED DETONATOR shows charge + `M.SS` fuse (`$4E022`/`$4E0CA`, #1173).
    ...(open !== null &&
    dionHeadTable(content.head, state.narrative.flags).kind(open.slot) ===
      'timedDetonator'
      ? {
          item: {
            field: content.head.itemField,
            name: ` ${state.tourcraft!.timedDetonator.charge} ${fuseText(state.tourcraft!.timedDetonator.fuse)} `
          }
        }
      : {}),
    kind: 'panel',
    ...(open?.slot === BUS_PASS
      ? { lines: busPassLines(state, content) }
      : open?.slot === 46
        ? {
            lines: locationCardLines(
              content.head,
              state.location === 65_535
                ? 49
                : heldPromotedIsland(
                    content,
                    state.location,
                    { x: state.eye[0], z: state.eye[2] },
                    state.tourcraft!.selectedIsland
                  ).group,
              state.cell
            )
          }
        : {}),
    reveal: box.steps,
    to: art(box.to, box.steps === 0)
  };
};
