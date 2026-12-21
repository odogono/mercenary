import type { Catalogue } from '../catalogue/data.ts';
import { BASE_STACK_CAPACITY } from '../interaction/carriedStack.ts';
import {
  HIGHEST_FLOOR,
  LIFT_STEP_TICKS,
  type LiftRide
} from '../structure/lift.ts';
import type { AttachmentLatch } from '../structure/selection.ts';
import { VOID_BODY, reachesVoid } from '../structure/transporter.ts';
import { parseTalkSave } from '../talk/save.ts';
import { OPTION_MAXIMA, type AuthorsComputer } from './authorsComputer.ts';
import { NEW_GAME_CLOCK_LEVEL, type ClockAnchor } from './comet.ts';
import {
  DAMOCLES_ROW_CELLS,
  effectiveMessageRow,
  isDocumentMessage,
  messagePlane,
  type DamoclesDisplay,
  type DamoclesMessageId,
  type DisplaySource,
  type DocumentMessageId,
  type RowPlane
} from './display.ts';
import {
  documentBody,
  documentFor,
  type DamoclesDocuments
} from './documentBank.ts';
import { BALANCE_MODULUS, NOISE_WORDS, OFFER_KEY_SLOT } from './gameplay.ts';
import {
  NOVAGEN_SAFE_SLOT,
  PORTED_SWITCH_BITS,
  TRANSITION_VBLS,
  pagesNoItems,
  type HeadCommandState
} from './headCommands.ts';
import {
  CLEARING_LINE_FRAMES,
  ORDINARY_DISPLAY_FRAMES,
  isSystemMessage,
  readBlockFrames,
  type Presenting,
  type SystemMessageId
} from './messages.ts';
import { cellReadoutDigits } from './panel.ts';
import { admittedPoses, type ArrivalPoses } from './poses.ts';
import {
  admissiblePlacementClass,
  validStructureResidence,
  type PlacedResidence,
  type Residence,
  type ResidenceDeparture
} from './residence.ts';
import { landsOn } from './spacePolicy.ts';
import {
  BRIEFCASE,
  stackBytesAgree,
  stackCapacity,
  type StackBytes
} from './stackBytes.ts';
import { presentedText, type DamoclesStrings } from './strings.ts';
import type { DamoclesTalkSnapshot } from './talk/host.ts';
import type { TalkGameplayState } from './talk/worldPort.ts';
import {
  EXPLOSIVE_FIRST_SLOT,
  EXPLOSIVE_LAST_SLOT,
  FUSE_MAXIMUM,
  STRUCTURE_DAMAGE_ENTRIES,
  type BlastDoor,
  type StructureDamage,
  type TimedDetonator
} from './timedDetonator.ts';
import type { TradingPostState } from './tradingPost.ts';
import { residentSlot, type Pose } from './world.ts';

/// Schema 34 stores NorthTalk Runs and their display together. Earlier
/// interpreter frames have no safe continuation in NorthTalk (ADR 0101).
export const DAMOCLES_SAVE_SCHEMA_VERSION = 34 as const;

export interface TalkRecord extends DamoclesTalkSnapshot {
  readonly gameplay: TalkGameplayState;
  readonly location: number | null;
}
/// The counters the Enhanced planner chooses each model's form by, and the VBL count's low byte
/// the angle is latched from.
export interface SavedFormClock {
  readonly angle: number;
  readonly frame: number;
  readonly television: number;
  readonly textStep: number;
  readonly vbls: number;
}
export const NEW_GAME_FORM_CLOCK: SavedFormClock = {
  angle: 0,
  frame: 0,
  television: 0,
  textStep: 0,
  vbls: 0
};
export const DAMOCLES_DESTINATION = 'damocles' as const;

/// What a restore must match exactly before it may continue this game (ADR 0026).
///
/// `presentationSha256` covers every Damocles presentation document together, as one value.
/// A set of per-Body versions was rejected in the body-aware contract: it would make identity
/// vary by which Bodies the player had visited, so two saves of the same game would refuse
/// each other. It replaces `erisSchemaVersion`, which named one Body and pinned a schema
/// number rather than the bytes served (#344).
export interface DamoclesSaveIdentity {
  readonly catalogueProgramSha256: string;
  readonly destination: typeof DAMOCLES_DESTINATION;
  readonly presentationSha256: string;
  readonly title: typeof DAMOCLES_DESTINATION;
}

export interface BoundStructureSnapshot {
  readonly attachments: readonly {
    /// `$5A41 + slot`. Closed stands shut and open at the endpoint; moving stands anywhere.
    readonly latch: AttachmentLatch;
    readonly openUnits: number;
    readonly slot: number;
  }[];
  /// `$7AE6`: the attachment slot of the last doorway region the region walk accepted in this
  /// structure, or null before one has been crossed. A lift ride pins that slot's door shut.
  readonly doorway: number | null;
  /// The Floor the player stands on, 0 to 10. The attachments and region are the structure's
  /// that this Floor binds, so a restore binds the Floor before it checks them.
  readonly floor: number;
  readonly instanceId: string;
  readonly regionIndex: number | null;
  /// A Damocles Lift ride in progress, or null when none is pending (`$788A` = `$FFFF`).
  readonly ride: LiftRide | null;
}

/// The craft Mover's words aboard (ADR 0051 decision 4), in the program's units. The position
/// is the Pose's, which aboard is the craft's X, Y and Z.
export interface DamoclesSaveCraft {
  /// `$7ACA`: `$3F` in ground contact, else 0.
  readonly contact: number;
  /// `$4DFEC`, the panel's speed copy, a signed long. A surface pass leaves it the integer of the
  /// speed's magnitude, but the launch and the swing leave it stale, and in space it is γ's form
  /// (#551).
  readonly panelSpeed: number;
  /// Ticks since the last pass, below `time.ticksPerPass`.
  readonly passTicks: number;
  /// `$7AC0`, `$7ABE` and `$7AC2`. Yaw is the unmasked word.
  readonly pitch: number;
  readonly roll: number;
  /// Space flight words, or null on a Body.
  readonly space: DamoclesSaveSpace | null;
  /// `$797A`, a float.
  readonly speed: number;
  /// `$7BC8` and `$7B02`: standing on a support, and that support's tag.
  readonly supported: number;
  readonly supportLevel: number;
  /// `$7B0C`: the launch swing is running. The space entry clears it.
  readonly swing: boolean;
  /// `$7BAC`, a float.
  readonly throttle: number;
  /// The pitch and yaw the frame's attitude sines were taken at, which differ from the
  /// attitude's only before the first pass after boarding.
  readonly trig: { readonly pitch: number; readonly yaw: number };
  /// `$7970`, a float.
  readonly turnRate: number;
  readonly yaw: number;
}

/// The words only space keeps (docs/research/damocles-space-flight.md, "What this means for the
/// port"). The pitch is derived from the pitch rate each pass, so the craft's pitch word is the
/// derived one and the rate is in `spaceMemory`.
export interface DamoclesSaveSpace {
  /// `$7876`: 32γ, as the last pass left it.
  readonly dilation: number;
  /// `$7B0A`: passes left before an arrival may be raised.
  readonly hold: number;
  /// `$799A`, `$799E` and `$79A2`: the craft's position in the System, signed longs.
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/// The space words a flight leaves behind for the next, and in space the current ones.
export interface DamoclesSaveSpaceMemory {
  /// `$7924`: the nearest Body's table offset, 4 × the Body.
  readonly nearest: number;
  /// `$7974`: the pitch rate, a float.
  readonly pitchRate: number;
  /// `$791C`: the nearest range, a float, as the last frame's scan left it.
  readonly range: number;
}

export interface DamoclesSaveSnapshot<S = TalkRecord> {
  /// The instance angle byte (`$0544FA`) of each craft a leave has set down, 256 a turn.
  readonly angleBytes: readonly {
    readonly byte: number;
    readonly instance: string;
  }[];
  /// Slot 74, the last blast's centre: a destroyed Body's System-space centre, or where an
  /// EXPLOSIVE went off on its Body.
  readonly blastCentre?: {
    readonly body: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  } | null;
  /// The current Body's rotation accumulator (`$62EA + 4 * body`), one turn every `$04000000`.
  readonly bodyTurn: number;
  /// Rotation origins at the last console rate change, or null for the Catalogue origins.
  readonly bodyTurnOrigins?: readonly number[] | null;
  readonly briefcaseStore: readonly string[];
  readonly carried: readonly string[];
  /// `$7C1C`'s last change: where the impact clock stood, and when. Null at the reset's level.
  readonly clockAnchor?: ClockAnchor | null;
  /// `$7C1C`, the clock rate level.
  readonly clockLevel?: number;
  /// The AUTHORS COMPUTER's option and records.
  readonly computer?: AuthorsComputer;
  /// The craft Mover's words aboard, or null on foot.
  readonly craft: DamoclesSaveCraft | null;
  /// `$7834`: passes left of the marker's debris spray.
  readonly debrisPasses?: number;
  /// Body ids whose `$626A` word has bit 15 set, in destruction order.
  readonly destroyedBodies?: readonly string[];
  /// `$5A9D9`: whether any door moved on the last pass.
  readonly doorsMoving: boolean;
  /// `$7A7E`, the drift anchor, null while no ending has armed it.
  readonly drift?: number | null;
  readonly elapsed: number;
  /// The TOLOSA encounter, or null for the first world's pool with the player alive.
  readonly encounter: DamoclesSaveEncounter | null;
  /// On foot, ticks since the last main-loop pass, below `time.ticksPerPassOnFoot` (ADR 0054).
  readonly footTicks: number;
  /// The form counters (#805).
  readonly formClock?: SavedFormClock;
  readonly frameAccumulator: number;
  /// The open document and the centre box.
  readonly headCommands: HeadCommandState;
  /// `$7A82`, raised after the waypoint table runs out.
  readonly impactPassed?: boolean;
  readonly occupancy: DamoclesSaveOccupancy;
  /// `$7A50`, the palette XOR mask.
  readonly paletteMask?: number;
  /// `$7A52`, the Benson Panel's palette mask.
  readonly panelMask?: number;
  readonly pendingBriefcaseDrop: {
    readonly head: string;
    readonly residence: PlacedResidence;
  } | null;
  readonly pose: Pose;
  /// Resident slots removed by the marker when their Association B named a destroyed Body.
  readonly removedResidents?: readonly string[];
  readonly residence: readonly ResidenceDeparture[];
  /// The run toggle.
  readonly running: boolean;
  /// `$7A60`, the NOVAGEN SAFE's blast gate.
  readonly safeGate?: boolean;
  readonly script: S;
  readonly scrollCounter: number;
  /// `$78A2`, the Selected Island's id (#1293), null with none held or in space.
  readonly selectedIsland?: string | null;
  /// The pitch rate, nearest Body and range, or null for the first world's.
  readonly spaceMemory: DamoclesSaveSpaceMemory | null;
  /// `$61CE`-`$61E2`, the Carried Stack's bytes (#1035).
  readonly stackBytes?: StackBytes;
  readonly structure: BoundStructureSnapshot | null;
  /// `$636A`, the structure damage table.
  readonly structureDamage?: readonly StructureDamage[];
  /// `$7872`, the switch bits: only the TV CONTROL's, bit 0, and the four detonators', bits 3 to
  /// 6, are ported.
  readonly switches?: number;
  /// The TIMED DETONATOR's charge and fuse and the EXPLOSIVE it armed.
  readonly timedDetonator?: TimedDetonator;
  /// The Trading Post words (#1024).
  readonly tradingPost?: TradingPostState;
  /// `$7A8C`, the unravelling's next Body index, -1 once past DIALIS.
  readonly unravelCursor?: number;
  /// `$7964`'s high word, the projection's scale exponent.
  readonly viewExponent?: number;
}

/// What the player is inside, as the session's own Occupancy says it. Aboard, the Pose is the
/// seated view and the occupied instance's Object Residence departure is `occupied`.
export type DamoclesSaveOccupancy =
  | { readonly kind: 'onFoot' }
  | { readonly instance: string; readonly kind: 'aboard' };

/// One moving-object pool record (`$612A`, `$614A`–`$618A`, `$63A8`–`$6BA8` and Association B's
/// byte 0 at slot × 4).
export interface DamoclesSavePoolObject {
  readonly body: number;
  readonly counter: number;
  readonly position: readonly [number, number, number];
  readonly velocity: readonly [number, number, number];
}

/// The TOLOSA encounter (#581): the pool, and whether a zap has killed the player (`$7A64` = 1).
export interface DamoclesSaveEncounter {
  readonly dead: boolean;
  readonly pool: {
    readonly ship: DamoclesSavePoolObject;
    readonly shipShot: DamoclesSavePoolObject;
    readonly shot: DamoclesSavePoolObject;
  };
}

const word = (value: unknown, path: string): number =>
  integer(value, path, 0, 0xff_ff);
const byte = (value: unknown, path: string): number =>
  integer(value, path, 0, 0xff);

/// `$7A56`/`$7A58`: an attachment slot `$000`–`$3FC`, a key's object slot and a Floor.
const blastDoorOf = (
  raw: Record<string, unknown>,
  path: string
): BlastDoor => ({
  key: byte(raw['key'], `${path}.key`),
  level: byte(raw['level'], `${path}.level`),
  slot: integer(raw['slot'], `${path}.slot`, 0, 0x3_fc)
});

/// One six-byte `$636A` entry. A word of 0 or with bit 15 set is all the blast writes.
const structureDamageOf = (value: unknown, path: string): StructureDamage => {
  const raw = object(value, path);
  const entry = {
    cell: byte(raw['cell'], `${path}.cell`),
    door: byte(raw['door'], `${path}.door`),
    group: byte(raw['group'], `${path}.group`),
    level: byte(raw['level'], `${path}.level`),
    word: word(raw['word'], `${path}.word`)
  };
  if (entry.word !== 0 && (entry.word & 0x80_00) === 0) {
    return fail(`${path}.word is neither 0 nor a door's`);
  }
  return entry;
};
const float = (value: unknown, path: string): number =>
  integer(value, path, 0, 0xff_ff_ff_ff);

/// `$7ACA` and `$7BC8`: `$3F` or 0.
const flag = (item: unknown, path: string): number =>
  item === 0 || item === 0x3f ? item : fail(`${path} is neither 0 nor $3F`);

const long = (value: unknown, path: string): number =>
  integer(value, path, -0x80_00_00_00, 0x7f_ff_ff_ff);

const spaceOf = (value: unknown): DamoclesSaveSpace => {
  const space = object(value, 'snapshot.craft.space');
  return {
    dilation: word(space['dilation'], 'snapshot.craft.space.dilation'),
    hold: word(space['hold'], 'snapshot.craft.space.hold'),
    x: long(space['x'], 'snapshot.craft.space.x'),
    y: long(space['y'], 'snapshot.craft.space.y'),
    z: long(space['z'], 'snapshot.craft.space.z')
  };
};

const spaceMemoryOf = (
  value: unknown,
  catalogue: Catalogue | undefined
): DamoclesSaveSpaceMemory => {
  const memory = object(value, 'snapshot.spaceMemory');
  const nearest = integer(
    memory['nearest'],
    'snapshot.spaceMemory.nearest',
    0,
    0xff_ff
  );
  const bodies = catalogue?.craft?.bodies.length;
  if (nearest % 4 !== 0 || (bodies !== undefined && nearest / 4 >= bodies)) {
    return fail('snapshot.spaceMemory.nearest names no Body in the range scan');
  }
  return {
    nearest,
    pitchRate: float(memory['pitchRate'], 'snapshot.spaceMemory.pitchRate'),
    range: float(memory['range'], 'snapshot.spaceMemory.range')
  };
};

const craftOf = (value: unknown): DamoclesSaveCraft => {
  const craft = object(value, 'snapshot.craft');
  const trig = object(craft['trig'], 'snapshot.craft.trig');
  const speed = float(craft['speed'], 'snapshot.craft.speed');
  if (typeof craft['swing'] !== 'boolean') {
    return fail('snapshot.craft.swing is not a boolean');
  }
  const swing = craft['swing'];
  const space = craft['space'] === null ? null : spaceOf(craft['space']);
  if (swing && space !== null) {
    return fail('snapshot.craft swings in space');
  }
  return {
    contact: flag(craft['contact'], 'snapshot.craft.contact'),
    panelSpeed: long(craft['panelSpeed'], 'snapshot.craft.panelSpeed'),
    passTicks: integer(craft['passTicks'], 'snapshot.craft.passTicks', 0, 255),
    pitch: word(craft['pitch'], 'snapshot.craft.pitch'),
    roll: word(craft['roll'], 'snapshot.craft.roll'),
    space,
    speed,
    supported: flag(craft['supported'], 'snapshot.craft.supported'),
    supportLevel: word(craft['supportLevel'], 'snapshot.craft.supportLevel'),
    swing,
    throttle: float(craft['throttle'], 'snapshot.craft.throttle'),
    trig: {
      pitch: word(trig['pitch'], 'snapshot.craft.trig.pitch'),
      yaw: word(trig['yaw'], 'snapshot.craft.trig.yaw')
    },
    turnRate: float(craft['turnRate'], 'snapshot.craft.turnRate'),
    yaw: word(craft['yaw'], 'snapshot.craft.yaw')
  };
};

const angleBytesOf = (
  value: unknown,
  catalogue: Catalogue | undefined
): DamoclesSaveSnapshot['angleBytes'] => {
  const angleBytes = array(value, 'snapshot.angleBytes').map(item => {
    const entry = object(item, 'snapshot.angleBytes[]');
    const instance = entry['instance'];
    if (typeof instance !== 'string' || instance === '') {
      return fail('angle byte names no instance');
    }
    return {
      byte: integer(entry['byte'], 'snapshot.angleBytes[].byte', 0, 0xff),
      instance
    };
  });
  if (
    new Set(angleBytes.map(item => item.instance)).size !== angleBytes.length
  ) {
    return fail('angle bytes are duplicated');
  }
  // Only a leave writes one, so only a boardable instance can have one.
  if (
    catalogue !== undefined &&
    angleBytes.some(
      ({ instance }) =>
        catalogue.instances.find(item => item.id === instance)?.boarding
          ?.boardable !== true
    )
  ) {
    return fail('angle byte names an instance that is not boardable');
  }
  return angleBytes;
};

/// The Trading Post words. A slot is a resident slot or 0; the rates are the bytes the rates
/// table holds; the Quote is a twelve-digit packed-decimal amount in hundredths.
const tradingPostOf = (value: unknown): TradingPostState => {
  const raw = object(value, 'snapshot.tradingPost');
  return {
    buyRate: integer(raw['buyRate'], 'snapshot.tradingPost.buyRate', 0, 0xff),
    lastOffered: integer(
      raw['lastOffered'],
      'snapshot.tradingPost.lastOffered',
      0,
      0xff
    ),
    offered: integer(raw['offered'], 'snapshot.tradingPost.offered', 0, 0xff),
    quote: integer(
      raw['quote'],
      'snapshot.tradingPost.quote',
      0,
      BALANCE_MODULUS - 1
    ),
    sellRate: integer(raw['sellRate'], 'snapshot.tradingPost.sellRate', 0, 0xff)
  };
};

export interface DamoclesSaveRecord {
  readonly identity: DamoclesSaveIdentity;
  readonly savedAt: string;
  readonly schemaVersion: typeof DAMOCLES_SAVE_SCHEMA_VERSION;
  readonly snapshot: DamoclesSaveSnapshot;
  readonly where: string;
}

export const damoclesSaveIdentity = (
  catalogue: Catalogue,
  presentationSha256: string
): DamoclesSaveIdentity => ({
  catalogueProgramSha256: catalogue.source.programSha256,
  destination: DAMOCLES_DESTINATION,
  presentationSha256,
  title: DAMOCLES_DESTINATION
});

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const fail = (reason: string): never => {
  throw new Error(reason);
};

const object = (value: unknown, path: string): Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(`${path} must be a record`);
  }
  return value as Record<string, unknown>;
};

const array = (value: unknown, path: string): unknown[] =>
  Array.isArray(value) ? value : fail(`${path} must be an array`);

const integer = (
  value: unknown,
  path: string,
  minimum: number,
  maximum: number
): number =>
  Number.isInteger(value) &&
  (value as number) >= minimum &&
  (value as number) <= maximum
    ? (value as number)
    : fail(`${path} is outside its recovered bounds`);

const printableRow = (value: unknown, path: string): string =>
  typeof value === 'string' &&
  value.length === DAMOCLES_ROW_CELLS &&
  /^[ -~]+$/.test(value)
    ? value
    : fail(`${path} is not a 48-cell printable row`);

interface MessageContent {
  readonly documents: DamoclesDocuments | undefined;
  readonly strings: DamoclesStrings | undefined;
}

/// A document body's id names an object and one of its items. Without the documents only its
/// form can be checked.
const bodyOf = (
  content: MessageContent,
  id: DocumentMessageId
): string | undefined =>
  content.documents === undefined
    ? undefined
    : documentBody(content.documents, id);

const documentId = (
  value: unknown,
  path: string,
  content: MessageContent
): DocumentMessageId => {
  if (typeof value === 'string' && isDocumentMessage(value)) {
    return content.documents === undefined ||
      bodyOf(content, value) !== undefined
      ? value
      : fail(`${path} names an unknown document item`);
  }
  return fail(`${path} names an unknown message`);
};

/// The text a message presents, or undefined where the content that holds it was not supplied.
const recordText = (
  content: MessageContent,
  id: DamoclesMessageId
): string | undefined =>
  isDocumentMessage(id)
    ? bodyOf(content, id)
    : content.strings === undefined
      ? undefined
      : presentedText(content.strings, id);

const planeOf = (value: unknown, path: string): RowPlane =>
  value === 0 || value === 1 ? value : fail(`${path} is not a row plane`);

const poseOf = (value: unknown): Pose => {
  const pose = object(value, 'pose');
  const position = object(pose['position'], 'pose.position');
  if (typeof pose['body'] !== 'string' || pose['body'] === '') {
    return fail('pose names no Body');
  }
  if (
    !finite(pose['heading']) ||
    !finite(position['x']) ||
    !finite(position['y']) ||
    !finite(position['z'])
  ) {
    return fail('pose is not a finite heading and position');
  }
  return {
    body: pose['body'],
    heading: pose['heading'],
    // A Save carries no pitch in the Pose: on foot the view is always level. Aboard, the session
    // draws the Pose from the craft words, whose pitch word `craft` carries (#557).
    pitch: 0,
    position: { x: position['x'], y: position['y'], z: position['z'] }
  };
};

const identityOf = (value: unknown): DamoclesSaveIdentity => {
  const identity = object(value, 'identity');
  if (
    identity['destination'] !== DAMOCLES_DESTINATION ||
    identity['title'] !== DAMOCLES_DESTINATION ||
    typeof identity['catalogueProgramSha256'] !== 'string' ||
    identity['catalogueProgramSha256'] === '' ||
    typeof identity['presentationSha256'] !== 'string' ||
    identity['presentationSha256'] === ''
  ) {
    return fail('identity is not a Damocles Destination');
  }
  return {
    catalogueProgramSha256: identity['catalogueProgramSha256'],
    destination: DAMOCLES_DESTINATION,
    presentationSha256: identity['presentationSha256'],
    title: DAMOCLES_DESTINATION
  };
};

/// A saved Residence is carried, occupied or placed. An occupied one is only admissible where
/// Occupancy names its instance, which the snapshot decides rather than this.
const residenceOf = (value: unknown): Residence => {
  const residence = object(value, 'snapshot.residence[].residence');
  const kind = residence['kind'];
  const placementClass = integer(
    residence['placementClass'],
    'residence.placementClass',
    0,
    255
  );
  if (kind === 'carried' || kind === 'occupied') {
    return { kind, placementClass };
  }
  const body = residence['body'];
  const position = poseOf({
    body: typeof body === 'string' ? body : '',
    heading: 0,
    pitch: 0,
    position: residence['position']
  }).position;
  if (kind === 'surface') {
    return { body: body as string, kind, placementClass, position };
  }
  if (
    kind !== 'structure' ||
    typeof residence['parent'] !== 'string' ||
    residence['parent'] === ''
  ) {
    return fail('residence kind or parent is invalid');
  }
  return {
    body: body as string,
    insertionGroup: integer(
      residence['insertionGroup'],
      'residence.insertionGroup',
      1,
      255
    ),
    kind,
    level: integer(residence['level'], 'residence.level', 0, 255),
    parent: residence['parent'],
    placementClass,
    position
  };
};

/// A block offset: 0, or for a document body a whole number of rows inside the body.
const blockOffset = (
  value: unknown,
  path: string,
  id: DamoclesMessageId,
  content: MessageContent
): number => {
  const offset = integer(value, path, 0, 0xff_ff);
  const text = recordText(content, id);
  return offset === 0 ||
    (isDocumentMessage(id) &&
      offset % DAMOCLES_ROW_CELLS === 0 &&
      (text === undefined || offset < text.length))
    ? offset
    : fail(`${path} is not a block of its record`);
};

const displayOf = <Id extends DamoclesMessageId | 'dialogue'>(
  value: unknown,
  content: MessageContent,
  source: (value: unknown) => Id
): DamoclesDisplay<Id> => {
  const display = object(value, 'snapshot.script.display');
  if (display['kind'] === 'held') {
    return {
      cells: printableRow(display['cells'], 'snapshot.script.display.cells'),
      kind: 'held',
      plane: planeOf(display['plane'], 'snapshot.script.display.plane')
    };
  }
  if (display['kind'] !== 'scrolling') {
    return fail('script display kind is invalid');
  }
  const reveal = object(display['reveal'], 'snapshot.script.display.reveal');
  const pixels = integer(reveal['pixels'], 'display.reveal.pixels', 0, 280);
  if (pixels % 8 !== 0) {
    return fail('display Reveal is not at a commit boundary');
  }
  const id = source(display['id']);
  return {
    id,
    kind: 'scrolling',
    reveal: {
      beneath: printableRow(reveal['beneath'], 'display.reveal.beneath'),
      beneathPlane: planeOf(
        reveal['beneathPlane'],
        'display.reveal.beneathPlane'
      ),
      offset:
        id === 'dialogue'
          ? integer(reveal['offset'], 'offset', 0, 0)
          : blockOffset(reveal['offset'], 'display.reveal.offset', id, content),
      pixels
    }
  };
};

/// How long a block of a message holds. A script's or a system message's is the bank word the
/// save records, so the shared epilogue's clearing line starts at 50, not 200. A document body's
/// is 200, or 50 for the block that reads its terminator, whatever the bank word says.
const blockDuration = (
  message: Pick<Presenting, 'id' | 'offset'>,
  displayDuration: number,
  content: MessageContent
): number => {
  if (!isDocumentMessage(message.id)) {
    return displayDuration;
  }
  const text = recordText(content, message.id);
  return text === undefined
    ? ORDINARY_DISPLAY_FRAMES
    : readBlockFrames(text, message.offset, ORDINARY_DISPLAY_FRAMES);
};

/// The 48-cell row a message leaves on the Damocles Display once its reveal completes.
///
/// Null where the strings payload was not supplied, or does not hold that record: the row then
/// cannot be checked at all, and only the generic printable-row rule applies.
const messageRow = (
  content: MessageContent,
  id: DamoclesMessageId,
  offset = 0
): string | null => {
  const text = recordText(content, id);
  return text === undefined ? null : effectiveMessageRow(text, offset);
};

/// The open document and the centre box. The open object is the one Open found at the head, and
/// only a drop closes it, so it is carried still, or packed in the briefcase with the drop that
/// stored it (`$054686` compares only the object dropped).
const headCommandsOf = (
  value: unknown,
  held: readonly string[],
  documents: DamoclesDocuments | undefined,
  safeGate: boolean
): HeadCommandState => {
  const saved = object(value, 'snapshot.headCommands');
  const documentSlot = (item: unknown, path: string): number => {
    const slot = integer(item, path, 0, 0xff);
    if (
      (slot === NOVAGEN_SAFE_SLOT && !safeGate) ||
      (documents !== undefined && documentFor(documents, slot) === undefined)
    ) {
      return fail(`${path} names no document the Open table opens`);
    }
    return slot;
  };
  // A switch's panel opens as a document's does, and its index and item stay 0.
  const panelSlot = (item: unknown, path: string): number => {
    const slot = integer(item, path, 0, 0xff);
    return pagesNoItems(slot) ? slot : documentSlot(slot, path);
  };
  const lastItem = (slot: number): number =>
    pagesNoItems(slot)
      ? 0
      : documents === undefined
        ? 0xff_ff
        : documentFor(documents, slot)!.items.length - 1;
  const panel = (item: unknown, path: string): number | null =>
    item === null ? null : panelSlot(item, path);
  let open: HeadCommandState['open'] = null;
  if (saved['open'] !== null) {
    const raw = object(saved['open'], 'snapshot.headCommands.open');
    const slot = panelSlot(raw['slot'], 'snapshot.headCommands.open.slot');
    const items = lastItem(slot);
    if (!held.includes(`object-slot-${slot}`)) {
      return fail('the open document is not carried');
    }
    const index = word(raw['index'], 'snapshot.headCommands.open.index');
    if (pagesNoItems(slot) && index !== 0) {
      return fail('an open switch, computer or TIMED DETONATOR pages no index');
    }
    open = {
      index,
      item: integer(raw['item'], 'snapshot.headCommands.open.item', 0, items),
      slot
    };
  }
  const box = object(saved['box'], 'snapshot.headCommands.box');
  const steps = integer(
    box['steps'],
    'snapshot.headCommands.box.steps',
    0,
    TRANSITION_VBLS
  );
  const from = panel(box['from'], 'snapshot.headCommands.box.from');
  const to = panel(box['to'], 'snapshot.headCommands.box.to');
  // The box always heads for what is open, and once it has arrived it shows only that.
  if (to !== (open?.slot ?? null) || (steps === 0 && from !== to)) {
    return fail('the centre box and the open document disagree');
  }
  // A name is drawn only on a document panel that had arrived, and at rest it is the open one's.
  const fromItem =
    box['fromItem'] === null
      ? null
      : integer(
          box['fromItem'],
          'snapshot.headCommands.box.fromItem',
          0,
          from === null ? -1 : lastItem(from)
        );
  if (steps === 0 && fromItem !== null) {
    return fail('the centre box at rest carries an outgoing name');
  }
  const lastRead =
    saved['lastRead'] === null
      ? null
      : (() => {
          const raw = object(
            saved['lastRead'],
            'snapshot.headCommands.lastRead'
          );
          return {
            index: integer(
              raw['index'],
              'snapshot.headCommands.lastRead.index',
              0,
              0xff
            ),
            slot: documentSlot(
              raw['slot'],
              'snapshot.headCommands.lastRead.slot'
            )
          };
        })();
  return { box: { from, fromItem, steps, to }, lastRead, open };
};

const poolObjectOf = (
  value: unknown,
  path: string,
  counters: (counter: number) => boolean
): DamoclesSavePoolObject => {
  const record = object(value, path);
  const longs = (key: string, minimum: number, maximum: number) => {
    const items = array(record[key], `${path}.${key}`).map(item =>
      integer(item, `${path}.${key}[]`, minimum, maximum)
    );
    return items.length === 3
      ? ([items[0]!, items[1]!, items[2]!] as const)
      : fail(`${path}.${key} must hold three longs`);
  };
  const counter = integer(record['counter'], `${path}.counter`, 0, 0xff_ff);
  if (!counters(counter)) {
    return fail(`${path}.counter is not one the pool reaches`);
  }
  return {
    body: integer(record['body'], `${path}.body`, 0, 0xff),
    counter,
    position: longs('position', 0, 0xff_ff_ff_ff),
    velocity: longs('velocity', -0x80_00_00_00, 0x7f_ff_ff_ff)
  };
};

/// A shot flies 32 steps; the ship coasts from `$805A` down to `$8000`, holds at `$7FFF`, or has
/// never been placed or was downed (0).
const shotCounter = (counter: number): boolean => counter <= 0x20;
const shipCounter = (counter: number): boolean =>
  counter === 0 ||
  counter === 0x7f_ff ||
  (counter >= 0x80_00 && counter <= 0x80_5a);

const encounterOf = (value: unknown, gate: number): DamoclesSaveEncounter => {
  const encounter = object(value, 'snapshot.encounter');
  if (typeof encounter['dead'] !== 'boolean') {
    return fail('snapshot.encounter.dead must be a boolean');
  }
  const pool = object(encounter['pool'], 'snapshot.encounter.pool');
  const dead = encounter['dead'];
  // Only a zap kills, and it clears the gate as it does.
  if (dead && gate !== 0) {
    return fail('a dead player with the encounter gate armed');
  }
  return {
    dead,
    pool: {
      ship: poolObjectOf(
        pool['ship'],
        'snapshot.encounter.pool.ship',
        shipCounter
      ),
      shipShot: poolObjectOf(
        pool['shipShot'],
        'snapshot.encounter.pool.shipShot',
        shotCounter
      ),
      shot: poolObjectOf(
        pool['shot'],
        'snapshot.encounter.pool.shot',
        shotCounter
      )
    }
  };
};

const validateResidence = (
  catalogue: Catalogue,
  departures: readonly ResidenceDeparture[]
): void => {
  for (const departure of departures) {
    const instance = catalogue.instances.find(
      item => item.id === departure.instance
    );
    const handling = instance?.handling;
    if (handling === undefined || handling === null) {
      return fail('Object Residence names no handled Catalogue instance');
    }
    const residence = departure.residence;
    // The recovered placement class is Association A byte 3, not the handling byte's low
    // nibble. A Drop or leave rewrites it with a zone, so a saved Residence carries a zone
    // or the class the Catalogue authored (docs/research/damocles-placement-class.md).
    if (!admissiblePlacementClass(residence.placementClass, instance)) {
      fail('residence placement class contradicts the Catalogue');
    }
    if (
      residence.kind === 'surface' &&
      !catalogue.bodies.some(body => body.id === residence.body)
    ) {
      fail('surface residence contradicts the Catalogue');
    }
    if (residence.kind === 'structure') {
      if (!validStructureResidence(catalogue, residence)) {
        fail('structure residence contradicts the Catalogue');
      }
    }
  }
};

const occupancyOf = (value: unknown): DamoclesSaveOccupancy => {
  const occupancy = object(value, 'snapshot.occupancy');
  if (occupancy['kind'] === 'onFoot') {
    return { kind: 'onFoot' };
  }
  if (
    occupancy['kind'] !== 'aboard' ||
    typeof occupancy['instance'] !== 'string' ||
    occupancy['instance'] === ''
  ) {
    return fail('snapshot.occupancy is neither on foot nor aboard');
  }
  return { instance: occupancy['instance'], kind: 'aboard' };
};

/// Occupancy and Object Residence must say the same thing: aboard names the one instance whose
/// departure is `occupied`, and on foot there is none. A craft that is occupied and resident
/// too, at a departure or at its Catalogue placement, is a state boarding never leaves. With a
/// Catalogue, the occupied instance must also be one the board gate could have admitted: in the
/// Catalogue and published as boardable (#408).
export const validateOccupancy = (
  occupancy: DamoclesSaveOccupancy,
  residence: readonly ResidenceDeparture[],
  catalogue?: Catalogue
): void => {
  const aboard = occupancy.kind === 'aboard' ? occupancy.instance : null;
  const occupied = residence.filter(item => item.residence.kind === 'occupied');
  if (
    (occupancy.kind !== 'aboard' && occupancy.kind !== 'onFoot') ||
    occupied.length !== (aboard === null ? 0 : 1) ||
    (aboard !== null && occupied[0]?.instance !== aboard)
  ) {
    fail('Occupancy and Object Residence disagree');
  }
  if (aboard === null || catalogue === undefined) {
    return;
  }
  const instance = catalogue.instances.find(item => item.id === aboard);
  if (instance === undefined) {
    return fail('Occupancy names no Catalogue instance');
  }
  if (instance.boarding?.boardable !== true) {
    return fail('Occupancy names an instance that is not boardable');
  }
};

export const encodeDamoclesSave = (record: DamoclesSaveRecord): string =>
  JSON.stringify(record);

/// The Data Payload the deeper rules read. Each part is optional and carries its own rules with
/// it: a caller holding only the record still gets every rule the record alone decides, which is
/// what the schema and envelope tests exercise. Shipping callers supply all three.
export interface DamoclesSaveContent {
  readonly catalogue?: Catalogue;
  readonly documents?: DamoclesDocuments;
  readonly poses?: ArrivalPoses;
  readonly strings?: DamoclesStrings;
}

/// Decode a Damocles Save or Session Resume, or throw the exact refusal.
export const decodeDamoclesSave = (
  encoded: string,
  expected: DamoclesSaveIdentity,
  content: DamoclesSaveContent = {}
): DamoclesSaveRecord => {
  const version = DAMOCLES_SAVE_SCHEMA_VERSION;
  const { catalogue, documents, poses, strings } = content;
  let parsed: unknown;
  try {
    parsed = JSON.parse(encoded);
  } catch {
    return fail('not JSON');
  }
  const record = object(parsed, 'save');
  if (record['schemaVersion'] !== version) {
    return fail(
      `schema ${String(record['schemaVersion'])} is not Damocles Save ${version}. Start a New Game`
    );
  }
  if (typeof record['savedAt'] !== 'string' || record['savedAt'] === '') {
    return fail('savedAt is missing');
  }
  if (typeof record['where'] !== 'string' || record['where'] === '') {
    return fail('where is missing');
  }
  const identity = identityOf(record['identity']);
  if (
    identity.catalogueProgramSha256 !== expected.catalogueProgramSha256 ||
    identity.presentationSha256 !== expected.presentationSha256
  ) {
    return fail('payload identity does not match');
  }
  const snapshot = object(record['snapshot'], 'snapshot');
  if (!finite(snapshot['elapsed'])) {
    return fail('elapsed is not a finite number');
  }

  const destroyedBodies = array(
    snapshot['destroyedBodies'],
    'snapshot.destroyedBodies'
  ).map(value =>
    typeof value === 'string' && /^body-(?:\d|[12]\d)$/.test(value)
      ? value
      : fail('destroyed Body id is invalid')
  );
  if (new Set(destroyedBodies).size !== destroyedBodies.length) {
    return fail('destroyed Bodies are duplicated');
  }
  const debrisPasses = integer(
    snapshot['debrisPasses'],
    'snapshot.debrisPasses',
    // −1 marks a pending blast before the first debris pass.
    -1,
    64
  );
  let blastCentre: {
    readonly body: string;
    readonly x: number;
    readonly y: number;
    readonly z: number;
  } | null = null;
  if (snapshot['blastCentre'] !== null) {
    const centre = object(snapshot['blastCentre'], 'snapshot.blastCentre');
    if (
      typeof centre['body'] !== 'string' ||
      !/^body-\d+$/.test(centre['body']) ||
      !finite(centre['x']) ||
      !finite(centre['y']) ||
      !finite(centre['z'])
    ) {
      return fail('blast centre is invalid');
    }
    blastCentre = {
      body: centre['body'],
      x: centre['x'],
      y: centre['y'],
      z: centre['z']
    };
  }
  if (debrisPasses > 0 && blastCentre === null) {
    return fail('debris has no blast centre');
  }
  const drift = snapshot['drift'];
  if (
    drift !== null &&
    (!Number.isInteger(drift) ||
      (drift as number) < -0x80_00_00_00 ||
      (drift as number) > 0x7f_ff_ff_ff)
  ) {
    return fail('comet drift is outside its recovered bounds');
  }
  const impactPassed = snapshot['impactPassed'];
  if (typeof impactPassed !== 'boolean') {
    return fail('impact latch is invalid');
  }
  const removedResidents = array(
    snapshot['removedResidents'],
    'snapshot.removedResidents'
  ).map(value =>
    typeof value === 'string' && value.length > 0
      ? value
      : fail('removed resident id is invalid')
  );
  if (
    new Set(removedResidents).size !== removedResidents.length ||
    (catalogue !== undefined &&
      removedResidents.some(
        id => !catalogue.instances.some(item => item.id === id)
      ))
  ) {
    return fail('removed resident list is invalid');
  }

  const clockLevel = snapshot['clockLevel'];
  // Page 4 moves the level to 8, and the computer's option 3 anywhere from 0 to 10.
  if (
    !Number.isInteger(clockLevel) ||
    (clockLevel as number) < 0 ||
    (clockLevel as number) > OPTION_MAXIMA[3]!
  ) {
    return fail('clock rate level is no level a ported writer sets');
  }
  let clockAnchor: ClockAnchor | null = null;
  if (snapshot['clockAnchor'] !== null) {
    const anchor = object(snapshot['clockAnchor'], 'snapshot.clockAnchor');
    if (
      !finite(anchor['clock']) ||
      !finite(anchor['elapsed']) ||
      anchor['elapsed'] > snapshot['elapsed']
    ) {
      return fail('clock anchor is invalid');
    }
    clockAnchor = { clock: anchor['clock'], elapsed: anchor['elapsed'] };
  }
  // The anchor is written on the level's first change, and the computer can move it back.
  if (clockAnchor === null && clockLevel !== NEW_GAME_CLOCK_LEVEL) {
    return fail('clock anchor and rate level disagree');
  }
  // A mask is `$213` or the computer's spread of a 9-bit value: ST `0RGB` either way.
  const stMask = (value: unknown, path: string): number => {
    const mask = integer(value, path, 0, 0x7_77);
    return (mask & ~0x7_77) === 0
      ? mask
      : fail(`${path} is no mask a ported writer sets`);
  };
  const paletteMask = stMask(snapshot['paletteMask'], 'snapshot.paletteMask');

  const switches = integer(snapshot['switches'], 'snapshot.switches', 0, 0xff);

  const computerRecord = object(snapshot['computer'], 'snapshot.computer');
  const values = array(
    computerRecord['values'],
    'snapshot.computer.values'
  ).map((value, index) =>
    integer(
      value,
      `snapshot.computer.values[${index}]`,
      0,
      OPTION_MAXIMA[index] ?? -1
    )
  );
  if (values.length !== OPTION_MAXIMA.length) {
    return fail('snapshot.computer.values must hold five records');
  }
  const computer = {
    option: integer(computerRecord['option'], 'snapshot.computer.option', 0, 4),
    values
  };

  const panelMask = stMask(snapshot['panelMask'], 'snapshot.panelMask');
  const viewExponent = integer(
    snapshot['viewExponent'],
    'snapshot.viewExponent',
    0,
    OPTION_MAXIMA[2]!
  );
  const unravelCursor = integer(
    snapshot['unravelCursor'],
    'snapshot.unravelCursor',
    -1,
    29
  );
  if ((switches & ~PORTED_SWITCH_BITS) !== 0) {
    return fail('switch bits name a switch the port does not open');
  }
  const carried = array(snapshot['carried'], 'snapshot.carried').map(value =>
    typeof value === 'string' && value !== ''
      ? value
      : fail('Carried Stack member is invalid')
  );
  const capacity = stackCapacity(carried);
  if (carried.length > capacity || new Set(carried).size !== carried.length) {
    return fail('Carried Stack is over capacity or duplicated');
  }
  const bodyTurn = snapshot['bodyTurn'];
  if (
    !Number.isInteger(bodyTurn) ||
    (bodyTurn as number) < 0 ||
    (bodyTurn as number) > 0xff_ff_ff_ff
  ) {
    return fail('bodyTurn is not an unsigned longword');
  }

  const bodyTurnOrigins = snapshot['bodyTurnOrigins'] ?? null;
  const formClock =
    snapshot['formClock'] !== undefined
      ? (() => {
          const raw = object(snapshot['formClock'], 'snapshot.formClock');
          return {
            angle: integer(raw['angle'], 'snapshot.formClock.angle', 0, 0xff),
            frame: integer(
              raw['frame'],
              'snapshot.formClock.frame',
              0,
              0xff_ff
            ),
            television: integer(
              raw['television'],
              'snapshot.formClock.television',
              0,
              5
            ),
            textStep: integer(
              raw['textStep'],
              'snapshot.formClock.textStep',
              0,
              Number.MAX_SAFE_INTEGER
            ),
            vbls: integer(raw['vbls'], 'snapshot.formClock.vbls', 0, 0xff)
          };
        })()
      : undefined;
  const tradingPost = tradingPostOf(snapshot['tradingPost']);
  const selectedIsland =
    snapshot['selectedIsland'] !== undefined
      ? snapshot['selectedIsland'] === null ||
        typeof snapshot['selectedIsland'] === 'string'
        ? snapshot['selectedIsland']
        : fail('snapshot.selectedIsland must be an island id or null')
      : undefined;
  if (
    bodyTurnOrigins !== null &&
    (!Array.isArray(bodyTurnOrigins) ||
      bodyTurnOrigins.length !== (catalogue?.craft?.bodies.length ?? 30) ||
      bodyTurnOrigins.some(
        turn => !Number.isInteger(turn) || turn < 0 || turn > 0xff_ff_ff_ff
      ))
  ) {
    return fail('bodyTurnOrigins is not a Body table of unsigned longwords');
  }
  const doorsMoving = snapshot['doorsMoving'];
  if (typeof doorsMoving !== 'boolean') {
    return fail('doorsMoving is not a boolean');
  }
  const frameAccumulator = snapshot['frameAccumulator'];
  if (
    !finite(frameAccumulator) ||
    frameAccumulator < 0 ||
    frameAccumulator >= 1
  ) {
    return fail('frameAccumulator is outside [0, 1)');
  }
  const residence: ResidenceDeparture[] = array(
    snapshot['residence'],
    'snapshot.residence'
  ).map(value => {
    const departure = object(value, 'snapshot.residence[]');
    if (
      typeof departure['instance'] !== 'string' ||
      departure['instance'] === ''
    ) {
      return fail('residence departure names no instance');
    }
    return {
      instance: departure['instance'],
      residence: residenceOf(departure['residence'])
    };
  });
  if (
    new Set(residence.map(item => item.instance)).size !== residence.length ||
    carried.some(
      instance =>
        residence.find(item => item.instance === instance)?.residence.kind !==
        'carried'
    ) ||
    residence.some(
      item =>
        item.residence.kind === 'carried' && !carried.includes(item.instance)
    )
  ) {
    return fail('Carried Stack and Object Residence disagree');
  }
  const briefcaseStore = array(
    snapshot['briefcaseStore'],
    'snapshot.briefcaseStore'
  ).map(value =>
    typeof value === 'string' && value !== ''
      ? value
      : fail('briefcaseStore member is invalid')
  );
  if (
    briefcaseStore.length > BASE_STACK_CAPACITY ||
    new Set(briefcaseStore).size !== briefcaseStore.length ||
    briefcaseStore.some(
      instance =>
        instance === BRIEFCASE ||
        carried.includes(instance) ||
        residence.some(item => item.instance === instance)
    ) ||
    (briefcaseStore.length > 0 &&
      (carried.includes(BRIEFCASE) ||
        !residence.some(
          item =>
            item.instance === BRIEFCASE && item.residence.kind !== 'carried'
        )))
  ) {
    return fail(
      'briefcaseStore contradicts Object Residence or the Carried Stack'
    );
  }
  let pendingBriefcaseDrop: DamoclesSaveSnapshot['pendingBriefcaseDrop'] = null;
  if (snapshot['pendingBriefcaseDrop'] !== null) {
    const pending = object(
      snapshot['pendingBriefcaseDrop'],
      'snapshot.pendingBriefcaseDrop'
    );
    const placement = residenceOf(pending['residence']);
    if (
      pending['head'] !== BRIEFCASE ||
      !carried.includes(pending['head']) ||
      carried.length <= BASE_STACK_CAPACITY ||
      placement.kind === 'carried' ||
      placement.kind === 'occupied' ||
      briefcaseStore.length !== 0
    ) {
      return fail('pendingBriefcaseDrop contradicts the Carried Stack');
    }
    pendingBriefcaseDrop = { head: pending['head'], residence: placement };
  }
  const stackBytes = array(snapshot['stackBytes'], 'snapshot.stackBytes').map(
    value => integer(value, 'snapshot.stackBytes[]', 0, 0xff)
  );
  // Only a resident has a slot byte, so a stack naming anything else has no bytes to agree.
  const carriedSlots = carried.flatMap(item => residentSlot(item) ?? []);
  const storedSlots = briefcaseStore.flatMap(item => residentSlot(item) ?? []);
  if (
    carriedSlots.length !== carried.length ||
    storedSlots.length !== briefcaseStore.length
  ) {
    return fail('the Carried Stack holds an instance with no slot');
  }
  if (!stackBytesAgree(stackBytes, carriedSlots, storedSlots)) {
    return fail('stackBytes contradicts the Carried Stack');
  }

  const occupancy = occupancyOf(snapshot['occupancy']);
  validateOccupancy(occupancy, residence, catalogue);

  if ((snapshot['craft'] === null) !== (occupancy.kind === 'onFoot')) {
    return fail('craft words and Occupancy disagree');
  }
  const craft = snapshot['craft'] === null ? null : craftOf(snapshot['craft']);

  const spaceMemory =
    snapshot['spaceMemory'] === null
      ? null
      : spaceMemoryOf(snapshot['spaceMemory'], catalogue);
  const angleBytes = angleBytesOf(snapshot['angleBytes'], catalogue);
  const pose = poseOf(snapshot['pose']);
  if (catalogue !== undefined) {
    if (!catalogue.bodies.some(body => body.id === pose.body)) {
      return fail('pose names an unknown Body');
    }
    // A Body is standable where an admitted Pose anchors it, or where a landing from space
    // reaches it, whose surface is anchored at the Body's own origin (ADR 0052).
    // VOID is reached only by a carried Transporter's digit, which stays carried there (#1017).
    if (
      poses !== undefined &&
      !admittedPoses(poses).some(item => item.body === pose.body) &&
      !landsOn(catalogue, pose.body) &&
      !(pose.body === VOID_BODY && reachesVoid([...carried, ...briefcaseStore]))
    ) {
      return fail('pose names a Body no admitted Pose or landing reaches');
    }
    validateResidence(catalogue, residence);
    if (
      briefcaseStore.some(
        id =>
          catalogue.instances.find(instance => instance.id === id)?.handling ==
          null
      )
    ) {
      return fail('briefcaseStore names no handled Catalogue instance');
    }
    if (pendingBriefcaseDrop !== null) {
      validateResidence(catalogue, [
        {
          instance: pendingBriefcaseDrop.head,
          residence: pendingBriefcaseDrop.residence
        }
      ]);
    }
  }
  const scrollCounter = integer(
    snapshot['scrollCounter'],
    'snapshot.scrollCounter',
    -16,
    16
  );
  const script = talkRecord(snapshot['script'], { documents, strings });
  const running = snapshot['running'];
  if (typeof running !== 'boolean') {
    return fail('running is not a boolean');
  }

  const safeGate = snapshot['safeGate'];
  if (typeof safeGate !== 'boolean') {
    return fail('snapshot.safeGate is not a boolean');
  }

  const raw = object(snapshot['timedDetonator'], 'snapshot.timedDetonator');
  const truth = (value: unknown, path: string): boolean =>
    typeof value === 'boolean' ? value : fail(`${path} is not a boolean`);
  const slot =
    raw['slot'] === null
      ? null
      : integer(
          raw['slot'],
          'snapshot.timedDetonator.slot',
          EXPLOSIVE_FIRST_SLOT,
          EXPLOSIVE_LAST_SLOT
        );
  const door = raw['door'];
  const timedDetonator = {
    armed: truth(raw['armed'], 'snapshot.timedDetonator.armed'),
    charge: integer(raw['charge'], 'snapshot.timedDetonator.charge', 0, 9),
    deadline: word(raw['deadline'], 'snapshot.timedDetonator.deadline'),
    door:
      door === null
        ? null
        : blastDoorOf(
            object(door, 'snapshot.timedDetonator.door'),
            'snapshot.timedDetonator.door'
          ),
    fuse: integer(raw['fuse'], 'snapshot.timedDetonator.fuse', 0, FUSE_MAXIMUM),
    regionBlast: truth(
      raw['regionBlast'],
      'snapshot.timedDetonator.regionBlast'
    ),
    slot
  };
  if ((timedDetonator.armed || debrisPasses < 0) && slot === null) {
    return fail('snapshot.timedDetonator arms no EXPLOSIVE');
  }

  const structureDamage = array(
    snapshot['structureDamage'],
    'snapshot.structureDamage'
  ).map((value, index) =>
    structureDamageOf(value, `snapshot.structureDamage[${index}]`)
  );
  if (structureDamage.length > STRUCTURE_DAMAGE_ENTRIES) {
    return fail('snapshot.structureDamage holds more than nine entries');
  }
  const headCommands = headCommandsOf(
    snapshot['headCommands'],
    [...carried, ...briefcaseStore],
    documents,
    safeGate
  );
  const encounter =
    snapshot['encounter'] !== null
      ? encounterOf(snapshot['encounter'], script.gameplay.encounter)
      : null;
  const footTicks = integer(
    snapshot['footTicks'],
    'snapshot.footTicks',
    0,
    255
  );
  let structure: BoundStructureSnapshot | null = null;
  if (snapshot['structure'] !== null) {
    const bound = object(snapshot['structure'], 'snapshot.structure');
    const instanceId = bound['instanceId'];
    const regionIndex = bound['regionIndex'];
    const floor = bound['floor'];
    const doorway = bound['doorway'];
    const floorOf = (value: unknown): value is number =>
      Number.isInteger(value) &&
      (value as number) >= 0 &&
      (value as number) <= HIGHEST_FLOOR;
    const attachmentSlot = (value: unknown): value is number =>
      Number.isInteger(value) &&
      (value as number) > 0 &&
      (value as number) <= 0x03_fc &&
      (value as number) % 4 === 0;
    if (
      typeof instanceId !== 'string' ||
      !floorOf(floor) ||
      (doorway !== null && !attachmentSlot(doorway)) ||
      instanceId === '' ||
      (regionIndex !== null &&
        (!Number.isInteger(regionIndex) ||
          (regionIndex as number) < 0 ||
          (regionIndex as number) >= 256)) ||
      !Array.isArray(bound['attachments'])
    ) {
      return fail('bound structure state is outside its recovered bounds');
    }
    const attachments = bound['attachments'].map(value => {
      const attachment = object(value, 'snapshot.structure.attachments[]');
      const slot = attachment['slot'];
      const openUnits = attachment['openUnits'];
      const latch = attachment['latch'];
      if (
        !attachmentSlot(slot) ||
        !Number.isInteger(openUnits) ||
        (openUnits as number) < 0 ||
        (openUnits as number) > 32_767 ||
        (latch !== 'closed' && latch !== 'moving' && latch !== 'open')
      ) {
        return fail('attachment state is outside its recovered bounds');
      }
      return {
        latch: latch as AttachmentLatch,
        openUnits: openUnits as number,
        slot
      };
    });
    let ride: LiftRide | null = null;
    if (bound['ride'] !== null) {
      const saved = object(bound['ride'], 'snapshot.structure.ride');
      const { countdown, destination, label } = saved;
      if (
        !Number.isInteger(countdown) ||
        (countdown as number) < 1 ||
        (countdown as number) > LIFT_STEP_TICKS ||
        !floorOf(destination) ||
        !floorOf(label)
      ) {
        return fail('lift ride is outside its recovered bounds');
      }
      ride = { countdown: countdown as number, destination, label };
    }
    if (
      new Set(attachments.map(item => item.slot)).size !== attachments.length
    ) {
      return fail('attachment slots are duplicated');
    }
    structure = {
      attachments,
      doorway,
      floor,
      instanceId,
      regionIndex: regionIndex as number | null,
      ride
    };
  }
  return {
    identity,
    savedAt: record['savedAt'],
    schemaVersion: version,
    snapshot: {
      angleBytes,
      blastCentre,
      bodyTurn: bodyTurn as number,
      bodyTurnOrigins: bodyTurnOrigins as readonly number[] | null,
      briefcaseStore,
      carried,
      clockAnchor,
      clockLevel: clockLevel as number,
      computer,
      craft,
      debrisPasses,
      destroyedBodies,
      doorsMoving,
      drift: drift as number | null,
      elapsed: snapshot['elapsed'],
      encounter,
      footTicks,
      ...(formClock === undefined ? {} : { formClock }),
      stackBytes,
      tradingPost,
      ...(selectedIsland === undefined ? {} : { selectedIsland }),
      frameAccumulator,
      headCommands,
      impactPassed,
      occupancy,
      paletteMask,
      panelMask,
      pendingBriefcaseDrop,
      pose,
      removedResidents,
      residence,
      running,
      safeGate,
      script,
      scrollCounter,
      spaceMemory,
      structure,
      structureDamage,
      switches,
      timedDetonator,
      unravelCursor,
      viewExponent
    },
    where: record['where']
  };
};

/// The one place a Damocles location is put into words, for the console, the Session Resume and
/// the Save record's slot line. It takes the Body name rather than assuming Eris: a switch makes
/// every one of those three reachable on four Bodies.
///
/// The cell is the Island-Local Cell the panel's Cell Readout prints, not the cell measured from
/// the Body's anchored workspace: on a Body with more than one island the two disagree away from
/// the anchored one (#1014). Each axis is the readout's own digits; the panel shows a negative
/// axis in red, so the text puts a minus sign before it instead.
export const damoclesWhere = (where: {
  readonly bodyName: string;
  readonly islandCell: { readonly x: number; readonly z: number };
}): string =>
  `${where.bodyName} ${whereAxis(where.islandCell.x)}-${whereAxis(where.islandCell.z)}`;

const whereAxis = (value: number): string =>
  `${value < 0 ? '-' : ''}${cellReadoutDigits(value)}`;

const checkDisplay = (
  display: DamoclesDisplay<DisplaySource>,
  message: Presenting<DisplaySource>,
  duration: number,
  row: string | null
): void => {
  const elapsedFrames = duration - message.remainingFrames;
  if (
    (elapsedFrames < 36 &&
      (display.kind !== 'scrolling' ||
        display.id !== message.id ||
        display.reveal.offset !== message.offset ||
        display.reveal.pixels !== 8 * elapsedFrames)) ||
    (elapsedFrames >= 36 && display.kind !== 'held')
  ) {
    return fail('message gate and display reveal disagree');
  }
  // A reveal that has run its 36 frames has replaced the row with the presenting message's
  // own, so which message is presenting decides the held cells rather than merely allowing
  // them to be held.

  if (
    display.kind === 'held' &&
    ((row !== null && display.cells !== row) ||
      display.plane !== messagePlane(message.id))
  ) {
    return fail('held display is not the presenting message row');
  }
};

const talkRecord = (value: unknown, content: MessageContent): TalkRecord => {
  const saved = object(value, 'snapshot.script');
  const game = object(saved['gameplay'], 'gameplay');
  const assignmentCredits = integer(
    game['assignmentCredits'],
    'assignmentCredits',
    0,
    25_000_000
  );
  if (
    ![0, 10_000_000, 15_000_000, 20_000_000, 25_000_000].includes(
      assignmentCredits
    )
  ) {
    return fail('invalid assignmentCredits');
  }
  const carried = array(game['carried'], 'carried').map(slot =>
    integer(slot, 'carried slot', OFFER_KEY_SLOT, OFFER_KEY_SLOT)
  );
  if (carried.length > 1 || (carried.length && !assignmentCredits)) {
    return fail('invalid assignment key');
  }
  const noise = (word: unknown) =>
    integer(word, 'noise index', 0, NOISE_WORDS - 1);
  const row = object(saved['display'], 'display');
  const text = row['text'];
  if (typeof text !== 'string' || !/^[ -~]{0,48}$/.test(text)) {
    return fail('invalid dialogue row');
  }
  const source = (
    raw: unknown
  ): SystemMessageId | DocumentMessageId | 'dialogue' => {
    if (raw === 'dialogue') {
      return raw;
    }
    if (isSystemMessage(raw)) {
      return raw;
    }
    return documentId(raw, 'message', content);
  };
  const display = displayOf(row['display'], content, source);
  const read =
    row['read'] === null ? null : documentId(row['read'], 'read', content);
  const wish = row['wish'];
  const wishFrame = row['wishFrame'];
  if (
    typeof wish !== 'boolean' ||
    typeof wishFrame !== 'boolean' ||
    (wish && (read !== null || wishFrame))
  ) {
    return fail('invalid pending Read or Wish');
  }
  let message = null;
  if (row['message'] !== null) {
    const raw = object(row['message'], 'message');
    const id = source(raw['id']);
    const offset =
      id === 'dialogue'
        ? integer(raw['offset'], 'offset', 0, 0)
        : blockOffset(raw['offset'], 'offset', id, content);
    const remainingFrames = integer(
      raw['remainingFrames'],
      'remainingFrames',
      1,
      ORDINARY_DISPLAY_FRAMES
    );
    message = { id, offset, remainingFrames };
    if (id === 'dialogue') {
      checkDisplay(
        display,
        message,
        text === '' ? CLEARING_LINE_FRAMES : ORDINARY_DISPLAY_FRAMES,
        effectiveMessageRow(text)
      );
    } else {
      checkDisplay(
        display,
        message,
        blockDuration({ id, offset }, ORDINARY_DISPLAY_FRAMES, content),
        messageRow(content, id, offset)
      );
    }
  } else if (display.kind === 'scrolling') {
    return fail('scrolling with no message');
  }
  const talk = parseTalkSave(saved['talk'], 'snapshot.script.talk');
  if (message?.id === 'dialogue' && talk.started === 0) {
    return fail('dialogue has no active line');
  }
  return {
    display: { display, message, read, text, wish, wishFrame },
    gameplay: {
      assignmentCredits,
      balance: integer(game['balance'], 'balance', 0, BALANCE_MODULUS - 1),
      carried,
      encounter: integer(game['encounter'], 'encounter', 0, 1),
      noise: noise(game['noise']),
      zaps: array(game['zaps'], 'zaps').map(noise)
    },
    location:
      saved['location'] === null
        ? null
        : integer(saved['location'], 'location', 1, 63),
    talk
  };
};
