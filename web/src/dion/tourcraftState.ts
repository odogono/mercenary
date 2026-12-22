import type {
  StructureDamage,
  TimedDetonator
} from '../damocles/timedDetonator.ts';
import type { HeadCommandState } from '../interaction/headCommands.ts';
import type { LiftRide } from '../structure/lift.ts';
import type { DionBusService } from './buses.ts';
import {
  carriedLabel,
  type CarryWorld,
  type DionCarry,
  type DionPawn
} from './carry.ts';
import type { DionDebrisState } from './debris.ts';
import type { DionDevices } from './devices.ts';
import { int, ints, list, record, text } from './read.ts';
import type { TourcraftContent } from './tourcraftContent.ts';
import type { TourcraftEncounter } from './tourcraftEncounter.ts';
import type { TourcraftEvents } from './tourcraftEvents.ts';
import type { TourcraftFlightState } from './tourcraftFlight.ts';
import { tourcraftFrameWorld } from './tourcraftFrame.ts';
import type { DionResident } from './world.ts';

/// Mercenary III's 7 EXPLOSIVE slots (`$4B..$51`) and the armed model entry `257` (#1173).
export const DION_EXPLOSIVE_FIRST_SLOT = 75;
export const DION_EXPLOSIVE_LAST_SLOT = 81;
export const DION_EXPLOSIVE_ARMED_MODEL = 257;

/// Instant Prison (`$6EDE`) item slots and narrative flags (`$6EA4`, #1190).
export const DION_RED_TAPE_SLOT = 126;
export const DION_INSTANT_PRISON_SLOT = 213;
export const FLAG_LAND_TITLE = 0x0b;
export const FLAG_PLANNING_PERMISSION = 0x0c;

/// Bacchus Casino ending (`$76`, #1195): `LUCKY CHARM` slot (`192`) and `flag $10` (`16`).
export const DION_LUCKY_CHARM_SLOT = 192;
export const FLAG_BANKRUPT_BIL = 0x10;

/// Blast Bil's Battle Craft Fleet ending (`$81`, #1201): `flag $0A` (`10`, registered election
/// candidate) and `flag $14` (`20`, fleet wiped).
export const FLAG_CANDIDATE = 0x0a;
export const FLAG_FLEET_WIPED = 0x14;

export interface TourcraftState {
  readonly armed: boolean;
  /// `$6EE4 < 0`: countdown expired on the previous tick; next frame runs `$4CEF4` detonation.
  readonly blastPending: boolean;
  /// The bound Eris island's buses (#1067): installed by its bind, one pass a frame on foot
  /// or aboard over the Body. Null where the bound island has no exported island services.
  readonly buses: DionBusService | null;
  readonly carry: DionCarry;
  readonly collision: {
    readonly nextPeriod: number | null;
    readonly routine: 'idle' | 'start' | 'running';
  };
  /// `$70F8 != 0`: player killed by detonation or hostile shot.
  readonly dead: boolean;
  /// `$4CF6E` / `$6EE4`: active explosion debris burst (`64 -> 1` passes), null when idle.
  readonly debris: DionDebrisState | null;
  readonly devices: DionDevices;
  readonly encounter: TourcraftEncounter;
  readonly events: TourcraftEvents;
  readonly faceInvocations: number;
  readonly faces: Readonly<
    Record<'$A1' | '$A5', { readonly alternate: number; readonly base: number }>
  >;
  readonly faceSelection: 'initial' | 'base' | 'alternate';
  readonly flight: TourcraftFlightState | null;
  /// Ticks run toward the next frame: a frame is four ticks while the EAGLE is flown and
  /// eleven otherwise (ADR 0058, #837).
  readonly frameTicks: number;
  /// The open panel and the centre box (`$6F0E`, `$6F04`, `$53950`), shared with Damocles.
  readonly head: HeadCommandState;
  /// `$6EDE`: INSTANT PRISON (slot 213) build timer (`0` idle, `1` armed on drop, `-50..-1` building).
  readonly instantPrisonTimer: number;
  /// The lift (#835): the Floor whose structure the cell binds, a ride between the request
  /// and the arrival (`$6F3A`, `$6F3E`, `$7158`), and the attachment slot of the last door
  /// region the region scan reached (`$717E`), whose door a ride pins shut.
  readonly lift: {
    readonly doorway: number | null;
    readonly floor: number;
    readonly ride: LiftRide | null;
  };
  readonly liveIntent: import('../gameCore/index.ts').Intent;
  /// `$6E90`: remaining intact DION NORTH mine sites (`6 -> 0`, #1173).
  readonly mineSitesRemaining: number;
  readonly owners: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly pawn: DionPawn;
  /// `$55AD8..$55AFC`: ballot vote script (`2` or `3`) queued when reading a BALLOT PAPER
  /// finishes, waiting for the message bar to clear and no other script (`flags[6]`) to run.
  readonly pendingBallotScript: 2 | 3 | null;
  readonly phases: readonly number[];
  readonly playerZone: number;
  /// A Read still presenting its rows (`$722C`, `$7230`): the next row to show.
  readonly reading: {
    readonly item: number;
    readonly row: number;
    readonly slot: number;
  } | null;
  readonly residents: readonly (DionResident & {
    readonly bodyOffset: number;
  })[];
  /// `$70F6`: NOVAGEN SAFE gate opened by a charge <= 3 blast.
  readonly safeGate: boolean;
  /// `$53020`: 16-bit screen flash shift register (e.g. `$AAAA` on Instant Prison completion).
  readonly screenFlash: number;
  /// `$6F52`: the Selected Island on the Body in hand (#1291), by id, or null in space. Body
  /// entry (`$5A1F0`) selects the nearest; each craft pass over a Body keeps it while the
  /// player stays in its extent box (`$571A8`); nothing on foot moves it. Its group is the
  /// bound workspace. The Save carries it, as the original's Load restores `$6F52`.
  readonly selectedIsland: string | null;
  /// `$6ECA`: SHIELD charges remaining (seeded to 5).
  readonly shieldCharges: number;
  /// `$57DA`: up to 9 structure-damage entries (seeded with `8:$32`).
  readonly structureDamage: readonly StructureDamage[];
  /// `$6F22`: the switches' bits, by row index halved.
  readonly switches: number;
  /// TIMED DETONATOR (slot 145, mode 3) state (#1173).
  readonly timedDetonator: TimedDetonator;
  /// `$6F34` / `$4BFFA`: the Transporter entry latch (`0` clear, `64..73` entered, `-1` after Drop)
  /// and Channel B arrival sound, preserved in the Save so immediate restores match live futures.
  readonly transporter: {
    readonly latch: number;
    readonly sound: {
      readonly counter: number;
      readonly phase: 'running' | 'start';
    } | null;
  };
}

// Keep independently sampled owners. All other captured fields have a sole
// semantic owner or a closed-reader omission (see the I4 implementation ledger).
const NUMERIC_CARRIES: Readonly<Record<string, readonly string[]>> = {
  animation: ['tickAngle', 'sampledAngle'],
  candidate: ['regionFlags'],
  craft: [
    'altitudeMultiplier',
    'contact',
    'cosPitch',
    'cosRoll',
    'cosYaw',
    'eyeHeight',
    'landBits',
    'landingLatch',
    'occupancyWord',
    'panelSpeed',
    'parameterSlot',
    'pitch',
    'pitchRate',
    'priorX',
    'priorY',
    'priorZ',
    'roll',
    'selector',
    'sinPitch',
    'sinRoll',
    'sinYaw',
    'speed',
    'support',
    'swing',
    'throttle',
    'turnRate',
    'x',
    'y',
    'yaw',
    'z'
  ],
  location: [
    'bodyOffset',
    'cell',
    'floor',
    'group',
    'latitudeSample',
    'longitudeSample',
    'region',
    'regionIndex',
    'surfaceBody'
  ],
  message: ['mode', 'selectedGlyph'],
  sky: [
    'atmosphereDay',
    'bodyAtmosphere',
    'clipRows',
    'dayBits',
    'landColour',
    'skyColour',
    'skyDayColour',
    'skyHeight',
    'skyNightColour',
    'substellarLongitude'
  ],
  view: [
    'cabinOffset',
    'drawingHeight',
    'eyeX',
    'eyeY',
    'eyeZ',
    'latitude',
    'longitude',
    'packedHeight',
    'pitch',
    'pitchTangent',
    'relativeX',
    'relativeY',
    'relativeZ',
    'roll',
    'rollCotangent',
    'rollTangent',
    'yaw'
  ]
};
export const numericCarries = (
  owners: TourcraftState['owners']
): TourcraftState['owners'] =>
  Object.fromEntries(
    Object.entries(NUMERIC_CARRIES).map(([group, names]) => [
      group,
      Object.fromEntries(names.map(name => [name, owners[group]![name]!]))
    ])
  );

/// Executable pointers and aliased words are represented by admitted semantic
/// VM/playback/programme cursors. No original RAM addresses enter a Save.
export const initialTourcraftOwners = (
  content: TourcraftContent
): TourcraftState['owners'] => {
  const raw = record(content.gameplay.initial['owners'], 'initial.owners');
  return numericCarries(
    Object.fromEntries(
      Object.entries(raw)
        .filter(
          ([, v]) => v !== null && typeof v === 'object' && !Array.isArray(v)
        )
        .map(([group, v]) => [
          group,
          Object.fromEntries(
            Object.entries(record(v, group))
              .filter(
                ([key, v]) =>
                  typeof v === 'number' &&
                  !/Pointer|Vector|^pc$|timedTargetOffset/.test(key)
              )
              .map(([key, v]) => [key, v as number])
          )
        ])
    )
  );
};

export const initialTourcraftPhases = (
  content: TourcraftContent
): readonly number[] =>
  ints(
    content.gameplay.initial['bodyPhases'],
    'initial.bodyPhases',
    32,
    0,
    0xff_ff_ff_ff
  );

export const faceOutputs = (
  content: TourcraftContent,
  state: TourcraftState
): ReadonlyMap<number, readonly number[]> => {
  const sequences = record(
    content.programmes['faceSequences'],
    'faceSequences'
  );
  return new Map(
    (['$A1', '$A5'] as const).map(token => [
      Number.parseInt(token.slice(1), 16),
      state.faceSelection === 'initial'
        ? [32]
        : [
            Number(
              (
                record(sequences[token], token)[state.faceSelection] as number[]
              )[state.faces[token][state.faceSelection]]
            )
          ]
    ])
  );
};
export const advanceFaces = (
  content: TourcraftContent,
  state: TourcraftState,
  alternate: boolean
): TourcraftState => {
  const selected = alternate ? 'alternate' : 'base';
  const sequences = record(
    content.programmes['faceSequences'],
    'faceSequences'
  );
  const next = (token: '$A1' | '$A5') => ({
    ...state.faces[token],
    [selected]:
      (state.faces[token][selected] + 1) %
      ((record(sequences[token], token)[selected] as number[]).length - 1)
  });
  return {
    ...state,
    faceInvocations: state.faceInvocations + 1,
    faces: { $A1: next('$A1'), $A5: next('$A5') },
    faceSelection: selected
  };
};

export const initialTourcraftResidents = (
  content: TourcraftContent
): TourcraftState['residents'] =>
  tourcraftFrameWorld(content, 3)
    .residents.filter(r => r.slot < 50 || r.slot > 63)
    .map(r => ({
      ...r,
      bodyOffset: Number(
        record(
          list(content.gameplay.initial['residents'], 'residents').find(
            v => record(v, 'resident')['slot'] === r.slot
          ),
          'resident'
        )['bodyOffset']
      )
    }));

/// The labels, and the support heights `$55848` reads, of every object the payload binds.
export const tourcraftCarryWorld = (
  content: TourcraftContent,
  model: (slot: number) => number | null = slot => slot
): CarryWorld => {
  const labels = new Map(
    Object.entries(
      record(content.gameplay.initial['labels'], 'initial.labels')
    ).map(([k, v]) => [Number(k), text(v, `initial.labels.${k}`)] as const)
  );
  const tops = new Map<number, number | undefined>();
  for (const [slot, id] of content.gameplay.modelBindings) {
    const g = content.geometry.get(id)!;
    const op = (g as unknown as { header?: { op?: number } | null }).header?.op;
    // A plain model, or headers `$8006`, `$8009` and `$800A`; any other header refuses.
    if (op !== undefined && ![6, 9, 10].includes(op)) {
      tops.set(slot, undefined);
      continue;
    }
    const form = Object.keys(g.variants).find(
      key => key === 'base' || key.endsWith('form=default')
    );
    const vertices =
      form === undefined
        ? []
        : list(g.variants[form]!['vertices'], `${id}.vertices`);
    tops.set(
      slot,
      vertices.length === 0
        ? undefined
        : Math.max(...vertices.map(v => ints(v, `${id}.vertex`, 3)[1]!))
    );
  }
  return {
    // A command asks for one name. Consult only that slot's live binding.
    labels: {
      get(slot) {
        const label = labels.get(slot);
        if (label === undefined) {
          return undefined;
        }
        const entry = model(slot);
        if (entry === slot) {
          return label;
        }
        const name =
          entry === null
            ? 'NULL'
            : content.geometry.get(content.gameplay.modelBindings.get(entry)!)
                ?.name;
        return name === undefined
          ? label
          : name.padStart(Math.floor((16 + name.length) / 2)).padEnd(16);
      }
    },
    supportTop: slot => tops.get(model(slot) ?? 0)
  };
};

export const initialTourcraftCarry = (
  content: TourcraftContent,
  world: CarryWorld
): DionCarry => {
  const carry = record(content.gameplay.initial['carry'], 'initial.carry');
  const stack = ints(content.gameplay.initial['carriedStack'], 'carriedStack');
  const label =
    stack[0] === undefined ? ' '.repeat(16) : carriedLabel(world, stack[0]);
  return {
    capacity: int(carry['capacity'], 'carry.capacity', 10, 20),
    incoming: label,
    label,
    scroll: 0,
    stack,
    stored: []
  };
};
