import {
  HIGHEST_FLOOR,
  LIFT_REGION,
  LIFT_STEP_TICKS
} from '../structure/lift.ts';
import {
  boardable,
  newGameFleet,
  serviceRecords,
  taxiDestinations
} from './buses.ts';
import { DION_DEBRIS_PASSES } from './debris.ts';
import { wheelPayout, wheelPayoutText } from './devices.ts';
import { dionDoorTravel } from './frame.ts';
import { documentItems, openRow } from './head.ts';
import { bool, int, list, record } from './read.ts';
import { readDionSnapshot } from './restore.ts';
import type { DionResumeRecord, DionSnapshot } from './session.ts';
import {
  OUTWARD_FLIGHT,
  flightBody,
  residenceYaw,
  type TourcraftContent
} from './tourcraftContent.ts';
import {
  PLAYER_PROJECTILE_LIFESPAN,
  isValidEncounterProgramme,
  isValidEncounterRequest
} from './tourcraftEncounter.ts';
import {
  TourcraftFlight,
  type TourcraftFlightState
} from './tourcraftFlight.ts';
import { tourcraftFrameWorld } from './tourcraftFrame.ts';
import {
  entryIsland,
  heldPromotedIsland,
  promotedIsland,
  surfaceBody
} from './tourcraftIslands.ts';
import {
  tourcraftNarrativeContent,
  tourcraftService,
  type TourcraftScriptState
} from './tourcraftNarrative.ts';
import { updateTourcraftOwners } from './tourcraftOwners.ts';
import {
  DION_EXPLOSIVE_ARMED_MODEL,
  DION_EXPLOSIVE_FIRST_SLOT,
  DION_EXPLOSIVE_LAST_SLOT,
  initialTourcraftOwners,
  initialTourcraftPhases,
  initialTourcraftResidents
} from './tourcraftState.ts';
import { dionFlightEye, dionFlightView } from './tourcraftView.ts';
import { dionCellStructure, readDionOpening } from './world.ts';

// Automated TOURCRAFT playback owns this finite path. Manual EAGLE state is
// validated separately below. Cabin yaw and campaign waiting leave the playback
// path unchanged; cache it per admitted content for Save binding.
const flightPaths = new WeakMap<
  TourcraftContent,
  Map<string, ReadonlyMap<number, TourcraftFlightState>>
>();
/// Each TOURCRAFT Flight's states by frame word, from launch to its recorded Leave.
const flightPath = (content: TourcraftContent, stream = OUTWARD_FLIGHT) => {
  let paths = flightPaths.get(content);
  if (!paths) {
    paths = new Map();
    flightPaths.set(content, paths);
  }
  let path = paths.get(stream);
  if (!path) {
    const flight = new TourcraftFlight(content, stream),
      last = content.flights.get(stream)!.lastConsumedFrame,
      states = new Map<number, TourcraftFlightState>();
    for (let pass = 0; pass < last; pass++) {
      flight.frame(0);
      states.set(flight.state.frameWord, flight.state);
    }
    path = states;
    paths.set(stream, path);
  }
  return path;
};

const keys = (value: unknown, expected: readonly string[], path: string) => {
  const r = record(value, path);
  if (
    Object.keys(r).length !== expected.length ||
    Object.keys(r).some(k => !expected.includes(k))
  ) {
    throw new Error(`${path}: missing or unknown field`);
  }
  return r;
};
const unsigned = (value: unknown, path: string, max = 0xff_ff_ff_ff) => {
  if (Object.is(value, -0)) {
    throw new Error(`${path}: negative zero`);
  }
  return int(value, path, 0, max);
};
const psg = (value: unknown, register: number) =>
  unsigned(
    value,
    `PSG R${register}`,
    [255, 15, 255, 15, 255, 15, 31, 255, 31, 31, 31, 255, 255, 15][register]!
  );
const shape = (value: unknown, template: unknown, path: string): void => {
  if (Array.isArray(template)) {
    const values = list(value, path);
    if (values.length !== template.length) {
      throw new Error(`${path}: wrong length`);
    }
    values.forEach((v, i) => shape(v, template[i], `${path}[${i}]`));
  } else if (template !== null && typeof template === 'object') {
    const r = keys(value, Object.keys(template), path);
    Object.entries(template).forEach(([k, v]) =>
      shape(r[k], v, `${path}.${k}`)
    );
  } else if (template === null) {
    if (value !== null) {
      throw new Error(`${path}: expected null`);
    }
  } else if (typeof template === 'number') {
    unsigned(value, path);
  } else if (typeof template === 'boolean') {
    bool(value, path);
  } else if (typeof template === 'string' && typeof value !== 'string') {
    throw new Error(`${path}: expected text`);
  }
};
const instructions = (content: TourcraftContent) =>
  [
    ...new Set(
      tourcraftNarrativeContent(content).scripts.routines.flatMap(r =>
        r.instructions.map(i => i.address)
      )
    )
  ].sort((a, b) => a - b);
export const scriptReference = (
  content: TourcraftContent,
  address: number | null
): unknown => {
  if (address === null) {
    return null;
  }
  const next = instructions(content).indexOf(address);
  if (next < 0) {
    throw new Error('Excluded script continuation');
  }
  return { content: 'dion-scripts', next };
};
export const scriptAddress = (
  content: TourcraftContent,
  value: unknown
): number | null => {
  if (value === null) {
    return null;
  }
  const ref = keys(value, ['content', 'next'], 'script ref');
  if (ref['content'] !== 'dion-scripts') {
    throw new Error('Wrong script reference kind');
  }
  const boundary =
    instructions(content)[unsigned(ref['next'], 'script ref.next')];
  if (boundary === undefined) {
    throw new Error('Unknown script boundary');
  }
  return boundary;
};

/// No scan, VM launch, tick or presentation work is performed during admission.
/// The Body whose island a group's services belong to.
const servicesBody = (content: TourcraftContent, group: number) =>
  content.promotion.bodyPlacements.find(b =>
    b.islands.some(i => i.group === group)
  )?.offset;

/// The cells the panel may name in a Save (#1257, #1263): none, or one of the bound group's
/// labelled cells, the chosen destination on a Taxi and the named Bus Stop on a Bus. In
/// space no group is bound. `readBuses` ties the cell to the ride.
const cardDestinations = (
  raw: Readonly<Record<string, unknown>>,
  content: TourcraftContent
): ReadonlySet<number> => {
  const e = raw['tourcraft'];
  const b =
    typeof e === 'object' && e !== null
      ? (e as Record<string, unknown>)['buses']
      : null;
  const group =
    typeof b === 'object' && b !== null
      ? (b as Record<string, unknown>)['group']
      : null;
  if (raw['location'] === 65_535 || typeof group !== 'number') {
    return new Set([0]);
  }
  const labels = content.head.locationLabels.get(group);
  return new Set([0, ...(labels?.records.keys() ?? [])]);
};

type RideState = Pick<DionSnapshot, 'cardDestination' | 'eye' | 'location'>;

/// The Selected Island (#1291): null in space, and on a Body one of that Body's islands. The
/// original's Load restores `$6F52` without searching, so any of them may be held.
const readSelectedIsland = (
  value: unknown,
  content: TourcraftContent,
  location: number
): string | null => {
  if (location === 65_535) {
    if (value !== null) {
      throw new Error('selectedIsland: held in space');
    }
    return null;
  }
  if (
    typeof value !== 'string' ||
    promotedIsland(content, location, value) === undefined
  ) {
    throw new Error('selectedIsland: not an island of this Body');
  }
  return value;
};

/// The bound island's service state: null, or one bus or taxi per record of that group's list
/// in slot order from 16, each moving by its record's word, with each field within its
/// original width. On a Body the group is
/// the Selected Island's; in space it is the last one bound, frozen until the
/// next Body entry (`$51BEE` has no caller there).
const readBuses = (
  value: unknown,
  content: TourcraftContent,
  state: RideState,
  flight: unknown,
  armed: unknown,
  selectedIsland: string | null
): void => {
  const { eye, location } = state;
  if (value === null) {
    return;
  }
  const b = keys(
    value,
    ['buses', 'counter', 'group', 'height', 'inCell', 'ride'],
    'buses'
  );
  // L and the zero-cash set-down leave the chosen destination (`$6EBC`) as the original
  // does, so it is kept on foot, as are a bus's Stop Request, named stop and the control
  // `$6EAE` last took. A ride (#1257) is checked against the ridden record below.
  const ride = keys(
    b['ride'],
    [
      'call',
      'control',
      'cursor',
      'destination',
      'fare',
      'nextStop',
      'passenger',
      'start',
      'stopRequest'
    ],
    'buses.ride'
  );
  const saved = unsigned(b['group'], 'buses.group', 56);
  unsigned(ride['cursor'], 'buses.ride.cursor', 255);
  unsigned(ride['destination'], 'buses.ride.destination', 255);
  unsigned(ride['control'], 'buses.ride.control', 15);
  unsigned(ride['nextStop'], 'buses.ride.nextStop', 255);
  if (typeof ride['stopRequest'] !== 'boolean') {
    throw new Error('buses.ride.stopRequest: not a boolean');
  }
  const group = content.islandServices.groups.get(saved);
  if (
    group === undefined ||
    (location === 65_535
      ? servicesBody(content, saved) === undefined
      : heldPromotedIsland(
          content,
          location,
          { x: eye[0], z: eye[2] },
          selectedIsland
        ).group !== saved)
  ) {
    throw new Error('buses.group: no island services bound here');
  }
  unsigned(b['counter'], 'buses.counter', 65_535);
  unsigned(b['height'], 'buses.height', 34);
  if (
    ![0, 1, 0xff_ff].includes(unsigned(b['inCell'], 'buses.inCell', 65_535))
  ) {
    throw new Error('buses.inCell: not 0, 1 or $FFFF');
  }
  const records = serviceRecords(content, saved);
  const buses = list(b['buses'], 'buses.buses');
  if (buses.length !== records.length) {
    throw new Error('buses.buses: not the bound list');
  }
  buses.forEach((v, i) => {
    const bus = keys(
      v,
      [
        'cell',
        'control',
        'heading',
        'incX',
        'incZ',
        'position',
        'progress',
        'rate',
        'routeIndex',
        'slot',
        'yaw',
        'zone'
      ],
      `buses.${i}`
    );
    const record = records[i]!;
    if (bus['slot'] !== record.slot || bus['rate'] !== record.speed) {
      throw new Error(`buses.${i}: not slot ${record.slot}'s record`);
    }
    unsigned(
      bus['routeIndex'],
      `buses.${i}.routeIndex`,
      record.route.length - 1
    );
    unsigned(bus['progress'], `buses.${i}.progress`, 65_535);
    unsigned(bus['heading'], `buses.${i}.heading`, 0x3_00);
    unsigned(bus['control'], `buses.${i}.control`, 65_535);
    unsigned(bus['yaw'], `buses.${i}.yaw`, 255);
    unsigned(bus['cell'], `buses.${i}.cell`, 255);
    unsigned(bus['zone'], `buses.${i}.zone`, 255);
    int(bus['incX'], `buses.${i}.incX`, -65_536, 65_535);
    int(bus['incZ'], `buses.${i}.incZ`, -65_536, 65_535);
    const position = list(bus['position'], `buses.${i}.position`);
    if (position.length !== 3) {
      throw new Error(`buses.${i}.position: not X/Y/Z`);
    }
    position.forEach(p => unsigned(p, `buses.${i}.position`));
  });
  readRide(ride, records, content, saved, state, flight, armed);
};

/// The ride's own fields against the bound list (#1257): one passenger in one of its slots,
/// charged that record's Fare, with a Taxi's call, Start and destination as its keys leave
/// them and the panel naming no cell the ride could not.
const readRide = (
  ride: Readonly<Record<string, unknown>>,
  records: ReturnType<typeof serviceRecords>,
  content: TourcraftContent,
  group: number,
  state: RideState,
  flight: unknown,
  armed: unknown
): void => {
  const call = bool(ride['call'], 'buses.ride.call');
  const start = bool(ride['start'], 'buses.ride.start');
  const passenger = unsigned(ride['passenger'], 'buses.ride.passenger', 255);
  const fare = unsigned(ride['fare'], 'buses.ride.fare', 0xff_ff_ff_ff);
  if (passenger === 0) {
    if (start || fare !== 0) {
      throw new Error('Ride without a passenger');
    }
    if (call && !records.some(r => r.taxi)) {
      throw new Error('Taxi Call without a Taxi');
    }
    return;
  }
  const ridden = records.find(r => r.slot === passenger);
  if (ridden === undefined || !boardable(content, group, passenger)) {
    throw new Error('Passenger outside the bound list');
  }
  if (fare !== ridden.fare) {
    throw new Error("Fare is not the ridden record's");
  }
  if (call) {
    throw new Error('Taxi Call held aboard');
  }
  if (
    armed === true ||
    (typeof flight === 'object' &&
      flight !== null &&
      (flight as Record<string, unknown>)['mode'] !== 'foot')
  ) {
    throw new Error('Conflicting passenger custody');
  }
  if (!ridden.taxi) {
    if (start) {
      throw new Error('Start aboard a Bus');
    }
    return;
  }
  // Boarding a Taxi clears the Stop Request, and only L aboard a Bus sets it.
  if (bool(ride['stopRequest'], 'buses.ride.stopRequest')) {
    throw new Error('Stop Request aboard a Taxi');
  }
  const labels = content.head.locationLabels.get(group);
  const destinations = taxiDestinations(
    content,
    group,
    passenger,
    new Set(labels?.records.keys() ?? [])
  );
  const destination = Number(ride['destination']);
  if (
    Number(ride['cursor']) >= Math.max(1, destinations.length) ||
    (destination !== 0 && !destinations.includes(destination))
  ) {
    throw new Error('Destination off the ridden route');
  }
  if (start && destination === 0) {
    throw new Error('Start without a destination');
  }
  // Arrival clears the destination, and the TAXICARD keeps the cell last chosen until L.
  if (
    state.cardDestination !== 0 &&
    state.cardDestination !== destination &&
    !(destination === 0 && destinations.includes(state.cardDestination))
  ) {
    throw new Error('Card names another destination');
  }
};

export const readTourcraftResume = (
  value: unknown,
  content: TourcraftContent,
  engine: 'original' | 'talk' = 'original'
): DionResumeRecord => {
  const bodies = content.promotion.bodyPlacements.map(b => b.offset);
  const envelope = keys(value, ['remainder', 'snapshot'], 'snapshot');
  const raw = record(envelope['snapshot'], 'state');
  const n = keys(
    raw['narrative'],
    [
      'available',
      'cabin',
      'flags',
      'hold',
      'keyA',
      'message',
      'pc',
      'queued',
      'stack',
      'timed',
      'wait',
      'availabilityBytes',
      'poll',
      'timerBits',
      'timedTarget',
      'name',
      'nameCursor',
      'triggerCandidate',
      'lastKey'
    ],
    'narrative'
  );
  const sound = keys(
    raw['sound'],
    [
      'c',
      'clickAge',
      'elapsed',
      'keyClick',
      'mixer',
      'registers',
      'shot',
      'slew',
      'cLevelLatch',
      'streams'
    ],
    'sound'
  );
  const service = tourcraftService(content);
  // The selector-specific check below bounds the index; the base decoder takes the longest
  // admitted pilot sequence (CHALDEA's `$0440` has eight).
  const base = readDionSnapshot(value, undefined, {
    cardDestinations: cardDestinations(raw, content),
    driverIndexMax: Math.max(
      ...[...service.headTurns.values()].map(d => d.length)
    )
  });
  // The inherited decoder supplies exact base shapes/ranges. Reject fields it
  // would otherwise ignore, before assigning the expanded owners.
  keys(raw, [...Object.keys(base.snapshot), 'tourcraft'], 'state');
  for (const name of ['clock', 'driver', 'gauges', 'sign'] as const) {
    keys(raw[name], Object.keys(base.snapshot[name]), name);
  }
  keys(n['message'], Object.keys(base.snapshot.narrative.message), 'message');
  if (base.remainder >= 0.02 || Object.is(base.remainder, -0)) {
    throw new Error('remainder must be below one tick');
  }
  for (const [i, v] of base.snapshot.eye.entries()) {
    unsigned(v, `eye[${i}]`);
  }
  if (base.snapshot.narrative.stack.length > 8) {
    throw new Error('Return stack exceeds eight');
  }
  const boundaries = new Set(
    engine === 'original' ? instructions(content) : []
  );
  for (const pc of [
    base.snapshot.narrative.pc,
    ...base.snapshot.narrative.stack
  ]) {
    if (pc !== null && !boundaries.has(pc)) {
      throw new Error('Unknown script boundary');
    }
  }
  const availability = list(n['availabilityBytes'], 'availability');
  // Exported availability table by rule (#1131): opening, trips, timed/pickup, registration,
  // and every admitted Location Trigger script across admitted Bodies.
  const ids = content.scriptAvailabilitySeed.map(([id]) => id);
  if (availability.length !== ids.length) {
    throw new Error('Incomplete availability table');
  }
  const seen = new Set<number>();
  const bytes = availability.map((v, i) => {
    const pair = list(v, `availability[${i}]`);
    if (pair.length !== 2) {
      throw new Error('Invalid availability pair');
    }
    const id = unsigned(pair[0], 'availability.id', 255);
    const bits = unsigned(pair[1], 'availability.bits', 255);
    if (!ids.includes(id) || seen.has(id)) {
      throw new Error('Unknown/duplicate availability owner');
    }
    seen.add(id);
    return [id, bits] as const;
  });
  if (
    JSON.stringify(
      [...base.snapshot.narrative.available].sort((a, b) => a - b)
    ) !==
    JSON.stringify(
      bytes
        .filter(([, v]) => v & 128)
        .map(([id]) => id)
        .sort((a, b) => a - b)
    )
  ) {
    throw new Error('Availability views disagree');
  }
  // Flag 10, a registered candidate, is reachable since registration is admitted (#1086).
  for (const id of [base.snapshot.narrative.queued]) {
    if (id !== null && !ids.includes(id)) {
      throw new Error('Unknown queued script');
    }
  }
  for (const selector of [
    base.snapshot.narrative.cabin,
    base.snapshot.driver.selector
  ]) {
    if (selector !== 0 && !service.headTurns.has(selector)) {
      throw new Error('Unknown pilot sequence');
    }
  }
  const driver = base.snapshot.driver;
  const durations = service.headTurns.get(driver.selector);
  if (
    driver.selector === 0
      ? driver.index !== 0 || driver.remaining !== 0 || driver.profile
      : !durations ||
        driver.index < 1 ||
        driver.index > durations.length ||
        driver.remaining > durations[driver.index - 1]!
  ) {
    throw new Error('Invalid installed pilot duration');
  }
  const timedTarget =
    n['timedTarget'] === null
      ? null
      : unsigned(n['timedTarget'], 'timedTarget');
  // Every continuation an admitted script's timed op `$26` names, from bank `$6FD44`.
  const continuations = new Set(
    engine === 'talk' || timedTarget === null
      ? []
      : tourcraftNarrativeContent(content).scripts.routines.flatMap(r =>
          r.instructions
            .filter(i => i.op === 0x26)
            .map(i => 0x6_fd_44 + i.operands[1]!)
        )
  );
  if (timedTarget !== null && !continuations.has(timedTarget)) {
    throw new Error('Unknown timed continuation');
  }
  // The REGISTRATION CARD's name: ten characters the keymap can type, the cursor within it.
  const typeable = new Set(
    content.registrationKeymap
      .filter(c => c !== 0 && c !== 8)
      .map(c => String.fromCharCode(c))
  );
  if (typeof n['name'] !== 'string') {
    throw new Error('Invalid registration name');
  }
  const name = n['name'];
  const nameCursor = unsigned(n['nameCursor'], 'nameCursor', 10);
  if (
    name.length !== 10 ||
    [...name].some(c => c !== ' ' && !typeable.has(c)) ||
    name.slice(nameCursor).trim() !== ''
  ) {
    throw new Error('Invalid registration name');
  }
  const triggerCandidate = unsigned(
    n['triggerCandidate'],
    'triggerCandidate',
    255
  );
  if (n['timed'] !== null) {
    throw new Error('Prototype timer is excluded');
  }
  const poll = list(n['poll'], 'poll').map(v => unsigned(v, 'poll byte', 255));
  if (
    poll.length !== 2 ||
    poll.some(v => (v & 15) > 9 || v >> 4 > 9) ||
    poll.reduce((sum, v) => sum + (v >> 4) * 10 + (v & 15), 0) !== 100
  ) {
    throw new Error('Invalid poll BCD owners');
  }
  const narrative: TourcraftScriptState = {
    ...base.snapshot.narrative,
    availabilityBytes: bytes,
    lastKey: unsigned(n['lastKey'], 'lastKey', 255),
    name,
    nameCursor,
    poll: poll as [number, number],
    timedTarget,
    timerBits: unsigned(n['timerBits'], 'timerBits', 65_535),
    triggerCandidate
  };
  // A copy: the restored phase is written into it below.
  const e = {
    ...keys(
      raw['tourcraft'],
      [
        ...('frameTicks' in record(raw['tourcraft'], 'tourcraft')
          ? ['frameTicks']
          : []),
        ...('pendingBallotScript' in record(raw['tourcraft'], 'tourcraft')
          ? ['pendingBallotScript']
          : []),
        'armed',
        'blastPending',
        'buses',
        'carry',
        'dead',
        'debris',
        'devices',
        'head',
        'instantPrisonTimer',
        'mineSitesRemaining',
        'reading',
        'safeGate',
        'screenFlash',
        'selectedIsland',
        'shieldCharges',
        'structureDamage',
        'switches',
        'timedDetonator',
        'collision',
        'encounter',
        'events',
        'faceInvocations',
        'faceSelection',
        'faces',
        'flight',
        'lift',
        'liveIntent',
        'owners',
        'pawn',
        'phases',
        'playerZone',
        'residents',
        'transporter'
      ],
      'tourcraft'
    )
  };
  const manual =
    e['flight'] !== null && record(e['flight'], 'flight')['pilot'] === 'eagle';
  // ADR 0058 (#837): a frame is four ticks while the EAGLE is flown and eleven otherwise, so
  // the ticks run are four for some frames and eleven for the rest. A record from before the
  // EAGLE's cadence ran every frame at eleven.
  const fixedPhase = e['frameTicks'] === undefined;
  const cadence =
    manual && record(e['flight'], 'flight')['mode'] !== 'foot' ? 4 : 11;
  const frameTicks = fixedPhase
    ? base.snapshot.tick % 11
    : unsigned(e['frameTicks'], 'frameTicks', cadence - 1);
  const framed = base.snapshot.tick - frameTicks - 4 * base.snapshot.frame;
  if (
    fixedPhase
      ? base.snapshot.frame !== Math.floor(base.snapshot.tick / 11)
      : framed < 0 || framed > 7 * base.snapshot.frame || framed % 7 !== 0
  ) {
    throw new Error('Simulation phase disagrees with frame');
  }
  e['frameTicks'] = frameTicks;
  if (e['pendingBallotScript'] === undefined) {
    e['pendingBallotScript'] = null;
  } else if (
    e['pendingBallotScript'] !== null &&
    e['pendingBallotScript'] !== 2 &&
    e['pendingBallotScript'] !== 3
  ) {
    throw new Error('pendingBallotScript: expected null, 2, or 3');
  }
  const pawn = keys(e['pawn'], ['previous', 'price', 'slot'], 'pawn');
  unsigned(pawn['previous'], 'pawn.previous', 246);
  unsigned(pawn['slot'], 'pawn.slot', 246);
  for (const name of ['previous', 'slot']) {
    if (
      pawn[name] !== 0 &&
      !initialTourcraftResidents(content).some(r => r.slot === pawn[name])
    ) {
      throw new Error(`pawn.${name}: unknown resident`);
    }
  }
  if (typeof pawn['price'] !== 'string' || !/^\d{12}$/.test(pawn['price'])) {
    throw new Error('pawn.price: not twelve BCD digits');
  }
  bool(e['armed'], 'armed');
  bool(e['blastPending'], 'blastPending');
  bool(e['dead'], 'dead');
  if (e['debris'] !== null) {
    const debris = keys(
      e['debris'],
      ['body', 'passes', 'x', 'y', 'z'],
      'debris'
    );
    const debrisBody = unsigned(debris['body'], 'debris.body', 65_535);
    if (debrisBody !== 65_535 && !bodies.includes(debrisBody)) {
      throw new Error('debris.body: unknown Body');
    }
    int(debris['passes'], 'debris.passes', 1, DION_DEBRIS_PASSES);
    unsigned(debris['x'], 'debris.x');
    unsigned(debris['y'], 'debris.y');
    unsigned(debris['z'], 'debris.z');
  }
  bool(e['safeGate'], 'safeGate');
  if (
    typeof e['instantPrisonTimer'] !== 'number' ||
    !Number.isInteger(e['instantPrisonTimer']) ||
    e['instantPrisonTimer'] < -50 ||
    e['instantPrisonTimer'] > 1
  ) {
    throw new Error('instantPrisonTimer: out of range');
  }
  unsigned(e['screenFlash'], 'screenFlash', 65_535);
  const mineSites = content.gameplay.mineSites;
  const mineSitesRemaining = unsigned(
    e['mineSitesRemaining'],
    'mineSitesRemaining',
    mineSites.remaining
  );
  unsigned(e['shieldCharges'], 'shieldCharges', 255);
  const damageList = list(e['structureDamage'], 'structureDamage');
  if (damageList.length > 9) {
    throw new Error('structureDamage: exceeds nine entries');
  }
  const destroyedMineSites = new Set<number>();
  damageList.forEach((v, i) => {
    const entry = keys(
      v,
      ['cell', 'door', 'group', 'level', 'word'],
      `structureDamage[${i}]`
    );
    const cell = unsigned(entry['cell'], `structureDamage[${i}].cell`, 255);
    unsigned(entry['door'], `structureDamage[${i}].door`, 255);
    const group = unsigned(entry['group'], `structureDamage[${i}].group`, 56);
    unsigned(entry['level'], `structureDamage[${i}].level`, 255);
    const word = unsigned(entry['word'], `structureDamage[${i}].word`, 65_535);
    if (
      word === 0 &&
      group === mineSites.group &&
      mineSites.cells.includes(cell)
    ) {
      destroyedMineSites.add(cell);
    }
  });
  const expectedMineSitesRemaining = Math.max(
    0,
    mineSites.remaining - destroyedMineSites.size
  );
  if (mineSitesRemaining !== expectedMineSitesRemaining) {
    throw new Error(
      'mineSitesRemaining disagrees with structureDamage mine-site entries'
    );
  }
  const detonator = keys(
    e['timedDetonator'],
    ['armed', 'charge', 'deadline', 'door', 'fuse', 'regionBlast', 'slot'],
    'timedDetonator'
  );
  bool(detonator['armed'], 'timedDetonator.armed');
  unsigned(detonator['charge'], 'timedDetonator.charge', 9);
  unsigned(detonator['deadline'], 'timedDetonator.deadline', 65_535);
  unsigned(detonator['fuse'], 'timedDetonator.fuse', 595);
  bool(detonator['regionBlast'], 'timedDetonator.regionBlast');
  if (detonator['door'] !== null) {
    const door = keys(
      detonator['door'],
      ['key', 'level', 'slot'],
      'timedDetonator.door'
    );
    unsigned(door['key'], 'timedDetonator.door.key', 255);
    unsigned(door['level'], 'timedDetonator.door.level', 255);
    unsigned(door['slot'], 'timedDetonator.door.slot', 255);
  }
  if (detonator['slot'] !== null) {
    const slot = unsigned(
      detonator['slot'],
      'timedDetonator.slot',
      DION_EXPLOSIVE_LAST_SLOT
    );
    if (slot < DION_EXPLOSIVE_FIRST_SLOT) {
      throw new Error('timedDetonator.slot: not an EXPLOSIVE slot');
    }
  }
  if (
    (detonator['armed'] === true || e['blastPending'] === true) &&
    detonator['slot'] === null
  ) {
    throw new Error(
      'timedDetonator: armed or pending blast without EXPLOSIVE slot'
    );
  }
  const selectedIsland = readSelectedIsland(
    e['selectedIsland'],
    content,
    base.snapshot.location
  );
  readBuses(
    e['buses'],
    content,
    base.snapshot,
    e['flight'],
    e['armed'],
    selectedIsland
  );
  unsigned(e['playerZone'], 'playerZone', 8);
  const collision = keys(
    e['collision'],
    ['routine', 'nextPeriod'],
    'collision'
  );
  if (
    typeof collision['routine'] !== 'string' ||
    !['idle', 'start', 'running'].includes(collision['routine'])
  ) {
    throw new Error('Unknown B routine');
  }
  if (collision['nextPeriod'] !== null) {
    unsigned(collision['nextPeriod'], 'collision.nextPeriod', 8);
  }
  if (collision['routine'] === 'running' && collision['nextPeriod'] === null) {
    throw new Error('Missing collision cursor');
  }
  const transporter = keys(e['transporter'], ['latch', 'sound'], 'transporter');
  const transporterLatch = transporter['latch'];
  if (
    typeof transporterLatch !== 'number' ||
    !Number.isInteger(transporterLatch) ||
    (transporterLatch !== -1 &&
      transporterLatch !== 0 &&
      (transporterLatch < 64 || transporterLatch > 73))
  ) {
    throw new Error('transporter.latch: invalid entry latch');
  }
  if (transporter['sound'] !== null) {
    const transporterSound = keys(
      transporter['sound'],
      ['counter', 'phase'],
      'transporter.sound'
    );
    unsigned(transporterSound['counter'], 'transporter.sound.counter', 65_535);
    if (
      transporterSound['phase'] !== 'start' &&
      transporterSound['phase'] !== 'running'
    ) {
      throw new Error('transporter.sound.phase: unknown phase');
    }
  }

  const owners = initialTourcraftOwners(content);
  shape(e['owners'], owners, 'owners');
  const widths = record(content.gameplay.initial['ownerWidths'], 'ownerWidths');
  for (const [group, values] of Object.entries(record(e['owners'], 'owners'))) {
    for (const [name, v] of Object.entries(record(values, group))) {
      const width = Number(record(widths[group], 'widths')[name]);
      unsigned(
        v,
        `${group}.${name}`,
        width === 1 ? 255 : width === 2 ? 65_535 : 0xff_ff_ff_ff
      );
    }
  }
  const phases = list(e['phases'], 'phases');
  if (phases.length !== 32) {
    throw new Error('Need all 32 phases');
  }
  phases.forEach((v, i) => unsigned(v, `phases[${i}]`));
  const faces = keys(e['faces'], ['$A1', '$A5'], 'faces');
  const sequences = record(content.programmes['faceSequences'], 'sequences');
  for (const token of ['$A1', '$A5']) {
    const pair = keys(faces[token], ['base', 'alternate'], token);
    for (const kind of ['base', 'alternate']) {
      unsigned(
        pair[kind],
        `${token}.${kind}`,
        list(record(sequences[token], token)[kind], kind).length - 2
      );
    }
  }
  const invocations = unsigned(
    e['faceInvocations'],
    'faceInvocations',
    Number.MAX_SAFE_INTEGER
  );
  if (
    typeof e['faceSelection'] !== 'string' ||
    !['initial', 'base', 'alternate'].includes(e['faceSelection'])
  ) {
    throw new Error('Unknown face selection');
  }
  // One face writer call a frame, plus one more at each surface-to-space entry (the extra
  // interpreter top there). An EAGLE can leave a Body for space more than once (#1067),
  // and the Save keeps no count of those entries, so only the lower bound is checked.
  if (invocations < base.snapshot.frame) {
    throw new Error('Face writer phase disagrees');
  }
  if (e['faceSelection'] === 'initial') {
    if (
      invocations !== 0 ||
      base.snapshot.frame !== 0 ||
      base.snapshot.tick > 10 ||
      e['armed'] ||
      e['flight'] !== null ||
      pawn['previous'] !== content.head.pawn.initial.previous ||
      pawn['slot'] !== content.head.pawn.initial.slot ||
      pawn['price'] !== content.head.pawn.initial.price
    ) {
      throw new Error('Invalid opening face phase');
    }
    for (const pair of Object.values(faces)) {
      if (Object.values(record(pair, 'face')).some(v => v !== 0)) {
        throw new Error('Invalid opening cursors');
      }
    }
    if (
      (engine === 'original' &&
        (narrative.pc !== 0x6_ff_57 ||
          JSON.stringify(narrative.stack) !== '[485077]')) ||
      narrative.wait !== 29 + base.snapshot.tick ||
      narrative.timerBits !== ((65_507 - base.snapshot.tick) & 65_535)
    ) {
      throw new Error('Invalid opening VM');
    }
    const opening = readDionOpening(content.gameplay.initial['opening']);
    const state = base.snapshot;
    const initialFlags = list(
      content.gameplay.initial['flags'],
      'initial.flags'
    ) as number[];
    if (
      state.location !== opening.location ||
      e['playerZone'] !== content.gameplay.initial['playerZone'] ||
      e['selectedIsland'] !==
        entryIsland(content, opening.location, opening.eye) ||
      state.cell !== opening.cell ||
      state.region !== opening.region ||
      state.heading !== opening.heading ||
      state.pitch !== opening.pitch ||
      JSON.stringify(state.eye) !== JSON.stringify(opening.eye) ||
      state.cash !== opening.cash ||
      state.card ||
      state.cardDestination !== 0 ||
      state.admission !== 0 ||
      state.doors.length !== 0 ||
      JSON.stringify(state.driver) !==
        JSON.stringify({
          index: 0,
          profile: false,
          remaining: 0,
          selector: 0
        }) ||
      JSON.stringify(e['buses']) !==
        JSON.stringify(newGameFleet(content, { ...content.legacy, service })) ||
      state.sign.code !== 32 ||
      state.sign.index !== 0 ||
      state.reveal !== 49 - state.tick ||
      state.frameCounter !== opening.frameCounter ||
      state.clock.day !== opening.clock.day ||
      state.clock.accumulator !== opening.clock.accumulator - 32 * state.tick ||
      narrative.timedTarget !== null ||
      narrative.queued !== null ||
      narrative.cabin !== 0 ||
      narrative.message.busy ||
      narrative.message.serial !== 0 ||
      narrative.flags.some(
        (v, i) => v !== Boolean(initialFlags[i >>> 5]! & (1 << (i & 31)))
      )
    ) {
      throw new Error('Initial face phase requires coherent opening owners');
    }
    const o = record(e['owners'], 'owners');
    for (const name of [
      'eyeX',
      'eyeY',
      'eyeZ',
      'pitch',
      'roll',
      'yaw',
      'longitude',
      'latitude',
      'cabinOffset'
    ]) {
      if (record(o['view'], 'view')[name] !== owners['view']![name]) {
        throw new Error('Invalid initial copied view');
      }
    }
    const seeds = initialTourcraftPhases(content);
    const current = state.location / 4;
    phases.forEach((v, i) => {
      // The console may edit the current Body's time during the reveal, retaining both aliases.
      if (i === current && v === state.phase) {
        return;
      }
      const seeded =
        (seeds[i]! +
          base.snapshot.tick * (content.system.bodies[i]?.rate ?? 0)) >>>
        0;
      if (v !== seeded) {
        throw new Error('Invalid opening Body phase');
      }
    });
  } else if (invocations === 0) {
    throw new Error('Unwritten face selection');
  }
  const intent = keys(
    e['liveIntent'],
    ['walk', 'strafe', 'turn', 'pitch', 'running', 'look'],
    'intent'
  );
  for (const name of ['walk', 'strafe', 'turn', 'pitch', 'look']) {
    int(intent[name], name, -1, 1);
  }
  for (const name of ['running']) {
    bool(intent[name], name);
  }
  const encounter = keys(
    e['encounter'],
    [
      'request',
      'programme',
      'fireCooldown',
      'pairBytes',
      'spawnBudget',
      'timer',
      'actors',
      'trajectories',
      'priorEye'
    ],
    'encounter'
  );
  if (
    !isValidEncounterRequest(
      unsigned(encounter['request'], 'encounter.request', 65_535)
    )
  ) {
    throw new Error('Excluded encounter request');
  }
  if (
    !isValidEncounterProgramme(
      unsigned(encounter['programme'], 'encounter.programme', 48)
    )
  ) {
    throw new Error('Unknown encounter pair');
  }
  unsigned(encounter['fireCooldown'], 'encounter.fireCooldown', 1);
  unsigned(encounter['spawnBudget'], 'spawnBudget', 65_535);
  const encounterTimer = unsigned(encounter['timer'], 'timer', 65_535);
  if (encounterTimer > 1000 && encounterTimer !== 65_535) {
    throw new Error('Invalid encounter timer');
  }
  const initial = record(content.gameplay.initial['owners'], 'initial');
  shape(encounter['actors'], initial['actors'], 'actors');
  shape(
    encounter['pairBytes'],
    record(initial['encounter'], 'initial encounter')['pairBytes'],
    'pairs'
  );
  const actors = list(encounter['actors'], 'actors');
  list(encounter['pairBytes'], 'pairBytes').forEach(v =>
    unsigned(v, 'pair byte', 255)
  );
  actors.forEach((value, i) => {
    const a = record(value, 'actor');
    if (a['slot'] !== 50 + i) {
      throw new Error('Wrong actor slot');
    }
    const state = unsigned(a['state'], 'actor.state', 65_535);
    for (const [name, v] of Object.entries(a)) {
      unsigned(
        v,
        `actor.${name}`,
        [
          'flags',
          'floor',
          'group',
          'cell',
          'zone',
          'association',
          'objectState',
          'slot'
        ].includes(name)
          ? 255
          : ['state', 'yaw', 'bodyOffset'].includes(name)
            ? 65_535
            : 0xff_ff_ff_ff
      );
    }
    if (i > 9 && state !== 0) {
      throw new Error('Excluded active actor');
    }
    if (i <= 2 && state > PLAYER_PROJECTILE_LIFESPAN) {
      throw new Error('Invalid player projectile state');
    }
    if (i >= 3 && i <= 5 && state > 32) {
      throw new Error('Invalid hostile shot state');
    }
    if (
      i >= 6 &&
      i <= 9 &&
      state > 200 &&
      state !== 32_767 &&
      (state < 32_768 || state > 33_023)
    ) {
      throw new Error('Invalid actor state');
    }
  });
  const trajectories = list(encounter['trajectories'], 'trajectories');
  if (trajectories.length !== 3) {
    throw new Error('Incomplete trajectories');
  }
  trajectories.forEach(v => unsigned(v, 'nextRecord', 4));
  const prior = list(encounter['priorEye'], 'priorEye');
  if (prior.length !== 3) {
    throw new Error('Wrong priorEye');
  }
  prior.forEach(v => unsigned(v, 'priorEye'));
  const residents = list(e['residents'], 'residents');
  const seedResidents = initialTourcraftResidents(content);
  if (residents.length !== seedResidents.length) {
    throw new Error('Incomplete residents');
  }
  unsigned(e['switches'], 'switches');
  const devices = keys(
    e['devices'],
    ['counter', 'priority', 'randomCursor', 'randomWords', 'machine', 'wheel'],
    'devices'
  );
  unsigned(devices['counter'], 'devices.counter', 65_535);
  unsigned(devices['priority'], 'devices.priority', 65_535);
  unsigned(devices['randomCursor'], 'devices.randomCursor', 511);
  const randomWords = list(devices['randomWords'], 'devices.randomWords');
  if (randomWords.length !== 512) {
    throw new Error('Wrong random table extent');
  }
  randomWords.forEach(v => unsigned(v, 'random word', 65_535));
  const machine = keys(
    devices['machine'],
    ['stage', 'delay', 'count', 'payout', 'payoutDelay', 'credit', 'reels'],
    'devices.machine'
  );
  unsigned(machine['stage'], 'machine.stage', 5);
  unsigned(machine['delay'], 'machine.delay', 255);
  for (const key of ['count', 'payout', 'payoutDelay', 'credit']) {
    unsigned(machine[key], `machine.${key}`, 65_535);
  }
  const reels = list(machine['reels'], 'machine.reels');
  if (reels.length !== 3) {
    throw new Error('Need three fruit-machine reels');
  }
  reels.forEach(v => int(v, 'machine.reel', 34, 39));
  const wheel = keys(
    devices['wheel'],
    ['angle', 'sector', 'speed', 'text'],
    'devices.wheel'
  );
  unsigned(wheel['angle'], 'wheel.angle', 65_535);
  const wheelSector = unsigned(wheel['sector'], 'wheel.sector', 0xf0);
  if ((wheelSector & 0x0f) !== 0) {
    throw new Error('wheel.sector: not a $10 sector boundary');
  }
  int(wheel['speed'], 'wheel.speed', -32_768, 32_767);
  if (
    typeof wheel['text'] !== 'string' ||
    wheel['text'] !== wheelPayoutText(wheelPayout(wheelSector))
  ) {
    throw new Error('wheel.text: does not match wheel.sector payout');
  }
  const headState = keys(e['head'], ['box', 'lastRead', 'open'], 'head');
  const box = keys(
    headState['box'],
    ['from', 'fromItem', 'steps', 'to'],
    'head.box'
  );
  const panelSlot = (value: unknown, path: string) => {
    if (value === null) {
      return null;
    }
    const slot = int(value, path, 1, 246);
    if (openRow(content.head, slot) === undefined) {
      throw new Error(`${path}: no Open table row`);
    }
    return slot;
  };
  panelSlot(box['from'], 'head.box.from');
  const to = panelSlot(box['to'], 'head.box.to');
  if (box['fromItem'] !== null) {
    unsigned(box['fromItem'], 'head.box.fromItem', 255);
  }
  int(box['steps'], 'head.box.steps', 0, 64);
  let openSlot: number | null = null;
  if (headState['open'] !== null) {
    const open = keys(
      headState['open'],
      ['index', 'item', 'slot'],
      'head.open'
    );
    openSlot = panelSlot(open['slot'], 'head.open.slot');
    unsigned(open['index'], 'head.open.index', 65_535);
    const item = unsigned(open['item'], 'head.open.item', 255);
    const items = documentItems(content.head, openSlot!).length;
    if (item >= Math.max(1, items)) {
      throw new Error('head.open.item: past the document');
    }
  }
  if (headState['lastRead'] !== null) {
    const last = keys(
      headState['lastRead'],
      ['index', 'slot'],
      'head.lastRead'
    );
    panelSlot(last['slot'], 'head.lastRead.slot');
    unsigned(last['index'], 'head.lastRead.index', 255);
  }
  // The box arrives at, or is scrolling to, the open panel; the taxi code's card follows it.
  if (to !== openSlot || base.snapshot.card !== (openSlot === 104)) {
    throw new Error('Centre box disagrees with the open panel');
  }
  if (e['reading'] !== null) {
    const reading = keys(e['reading'], ['item', 'row', 'slot'], 'reading');
    const rows =
      documentItems(content.head, panelSlot(reading['slot'], 'reading.slot')!)[
        unsigned(reading['item'], 'reading.item', 255)
      ]?.rows ?? [];
    if (unsigned(reading['row'], 'reading.row', 255) >= rows.length) {
      throw new Error('reading: past the item');
    }
  }
  const carry = keys(
    e['carry'],
    ['capacity', 'incoming', 'label', 'scroll', 'stack', 'stored'],
    'carry'
  );
  for (const name of ['incoming', 'label']) {
    if (typeof carry[name] !== 'string' || !/^[ -~]{16}$/.test(carry[name])) {
      throw new Error(`carry.${name}: not sixteen characters`);
    }
  }
  int(carry['scroll'], 'carry.scroll', -16, 16);
  const stack = list(carry['stack'], 'carry.stack').map(v =>
    int(v, 'carry.stack', 1, 246)
  );
  const stored = list(carry['stored'], 'carry.stored').map(v =>
    int(v, 'carry.stored', 1, 246)
  );
  const carried = new Set([...stack, ...stored]);
  if (carried.size !== stack.length + stored.length) {
    throw new Error('An object carried twice');
  }
  // `$7098` is 20 exactly while the BRIEFCASE is carried, and its store is empty then.
  if (
    carry['capacity'] !== (stack.includes(108) ? 20 : 10) ||
    (stack.includes(108) && stored.length > 0)
  ) {
    throw new Error('Wrong Carried Stack capacity');
  }
  if (
    base.snapshot.gauges.inventory !==
    (stack.includes(108) ? stack.length : stack.length * 2)
  ) {
    throw new Error('Wrong inventory gauge');
  }
  const canSwapA = ((new Map(bytes).get(117) ?? 0) & 0x80) === 0;
  const canSwapB = narrative.flags[22] === true;
  const residentBySlot = new Map(
    residents.map(r => {
      const rec = record(r, 'resident');
      return [Number(rec['slot']), rec] as const;
    })
  );
  const seedBySlot = new Map(seedResidents.map(r => [r.slot, r] as const));
  const r97 = residentBySlot.get(97);
  const r218 = residentBySlot.get(218);
  const r224 = residentBySlot.get(224);
  const s97 = seedBySlot.get(97);
  const s218 = seedBySlot.get(218);
  const s224 = seedBySlot.get(224);
  if (!r97 || !r218 || !r224 || !s97 || !s218 || !s224) {
    throw new Error('Missing HQ model-swap residents');
  }
  const unfixed97 =
    (Number(r97['state']) & 0x7f) === (s97.state & 0x7f & ~0x10);
  const fixed97 = (Number(r97['state']) & 0x7f) === (s97.state & 0x7f);
  const unfixed224 =
    (Number(r224['state']) & 0x7f) === (s224.state & 0x7f & ~0x10);
  const fixed224 = (Number(r224['state']) & 0x7f) === (s224.state & 0x7f);
  // `$27` (`$52F6A`) mutates chair 97, PCB 218, and table 224 atomically; `$28` (`$52FC8`)
  // binds 97 -> 316 and 218 -> null without changing fixed bits. Script 117's no-key path
  // consumes availability bit 7 without executing `$27`, leaving all three at seed state.
  const hqPreSwap =
    r97['model'] === s97.model &&
    fixed97 &&
    r218['model'] === s218.model &&
    fixed224;
  const hqModelA =
    canSwapA &&
    r97['model'] === 316 &&
    unfixed97 &&
    r218['model'] === 317 &&
    unfixed224;
  const hqModelB =
    canSwapB &&
    r97['model'] === 316 &&
    fixed97 &&
    r218['model'] === null &&
    fixed224;
  const hqModelAB =
    canSwapA &&
    canSwapB &&
    r97['model'] === 316 &&
    unfixed97 &&
    r218['model'] === null &&
    unfixed224;
  if (!hqPreSwap && !hqModelA && !hqModelB && !hqModelAB) {
    throw new Error('Wrong HQ model-swap resident state');
  }
  const swapAApplied = hqModelA || hqModelAB;
  const swapBApplied = hqModelB || hqModelAB;
  residents.forEach((r, i) => {
    const a = record(r, 'resident');
    shape(
      { ...a, model: seedResidents[i]!.model },
      seedResidents[i],
      'resident'
    );
    for (const name of [
      'association',
      'body',
      'bodyOffset',
      'cell',
      'group',
      'slot',
      'state',
      'yaw',
      'zone'
    ]) {
      unsigned(a[name], `resident.${name}`, 255);
    }
    if (
      a['slot'] !== seedResidents[i]!.slot ||
      (a['model'] !== seedResidents[i]!.model &&
        !(
          (a['slot'] === 97 &&
            a['model'] === 316 &&
            (swapAApplied || swapBApplied)) ||
          (a['slot'] === 218 && a['model'] === 317 && hqModelA) ||
          (a['slot'] === 218 && a['model'] === null && swapBApplied)
        ) &&
        // Timed Detonator arming swaps the armed EXPLOSIVE (slots 75..81) to model 257 (#1173);
        // while `blastPending` is true, `$70EA` has cleared but the blast has not yet run.
        !(
          Number(a['slot']) >= DION_EXPLOSIVE_FIRST_SLOT &&
          Number(a['slot']) <= DION_EXPLOSIVE_LAST_SLOT &&
          a['model'] === DION_EXPLOSIVE_ARMED_MODEL &&
          (detonator['armed'] === true || e['blastPending'] === true) &&
          detonator['slot'] === a['slot']
        ) &&
        // An island's bind gives each bus slot 16.. the BUS model word (#1067), and each taxi
        // slot the TAXI model word (#1086).
        !(
          Number(a['slot']) >= 16 &&
          Number(a['slot']) <= 27 &&
          (a['model'] === 319 || a['model'] === 318) &&
          e['buses'] !== null
        ))
    ) {
      throw new Error('Wrong resident binding');
    }
    const seedResident = seedResidents[i]!;
    // Take and Drop move any other object (#756). Only its held bit changes its state, except
    // `$27` (`model_swap_a`) clearing fixed bit 4 on chair 97 and table 224 (#1131).
    const state = Number(a['state']);
    const seedLow = seedResident.state & 0x7f;
    const swapACleared =
      swapAApplied &&
      (seedResident.slot === 97 || seedResident.slot === 224) &&
      (state & 0x7f) === (seedLow & ~0x10);
    if ((state & 0x7f) !== seedLow && !swapACleared) {
      throw new Error('Wrong resident.state binding');
    }
    // The election result's op `$20` gives DOOR KEY A 34 its held bit with no Carried Stack
    // entry, right after setting presidential flag `$12` (#1086).
    const scriptHeld =
      seedResident.slot === 34 && narrative.flags[0x12] === true;
    if (
      state >= 0x80 !== carried.has(seedResident.slot) &&
      !(scriptHeld && state >= 0x80)
    ) {
      throw new Error('Held bit disagrees with the Carried Stack');
    }
    if (stack.includes(seedResident.slot) && a['bodyOffset'] !== 0x78) {
      throw new Error('Carried object outside VOID');
    }
    list(a['position'], 'resident.position').forEach(v =>
      unsigned(v, 'resident.position')
    );
    // An installed bus or taxi is its resident: the same pose, cell and zone, on the bound
    // Body, with the BUS or TAXI model word.
    const services =
      e['buses'] === null ? undefined : record(e['buses'], 'buses');
    const bus = services
      ? list(services['buses'], 'buses.buses')
          .map(v => record(v, 'bus'))
          .find(b => b['slot'] === a['slot'])
      : undefined;
    const taxi =
      services !== undefined &&
      Number(services['group']) >= 0 &&
      serviceRecords(content, Number(services['group'])).some(
        r => r.slot === a['slot'] && r.taxi
      );
    if (
      bus !== undefined &&
      (a['bodyOffset'] !== servicesBody(content, Number(services!['group'])) ||
        a['model'] !== (taxi ? 318 : 319) ||
        JSON.stringify(a['position']) !== JSON.stringify(bus['position']) ||
        a['yaw'] !== bus['yaw'] ||
        a['cell'] !== bus['cell'] ||
        a['zone'] !== bus['zone'])
    ) {
      throw new Error('Wrong bus residence');
    }
    if (a['slot'] === 13 || a['slot'] === 16) {
      for (const name of ['association', 'body', 'group'] as const) {
        if (a[name] !== seedResident[name]) {
          throw new Error(`Wrong resident.${name} binding`);
        }
      }
    }
    // The TOURCRAFT resident follows the player between METIS and TOLOSA only;
    // on foot without an active playback, a Transporter hop may leave it on either Body (#1055).
    if (
      a['slot'] === 13 &&
      !manual &&
      [60, 100, 65_535].includes(base.snapshot.location)
    ) {
      const allowed =
        e['flight'] === null && base.snapshot.location !== 65_535
          ? [60, 100]
          : [base.snapshot.location & 255];
      if (!allowed.includes(a['bodyOffset'] as number)) {
        throw new Error('Wrong TOURCRAFT Body');
      }
    }
  });
  if (e['flight'] !== null) {
    const f = record(e['flight'], 'flight');
    const seed = new TourcraftFlight(content).state;
    keys(f, Object.keys(seed), 'flight');
    const played = content.flights.get(String(f['stream']));
    if (
      played === undefined ||
      (f['pilot'] === 'eagle' && played.stream !== OUTWARD_FLIGHT)
    ) {
      throw new Error('Unknown TOURCRAFT Flight');
    }
    shape(f['priorPose'], seed.priorPose, 'flight.priorPose');
    keys(f['craft'], Object.keys(seed.craft), 'craft');
    keys(f['space'], Object.keys(seed.space), 'space');
    list(f['priorPose'], 'priorPose').forEach(v => unsigned(v, 'priorPose'));
    for (const name of [
      'frameWord',
      'cabinOffset',
      'heldControl',
      'nextAction',
      'rate'
    ]) {
      unsigned(
        f[name],
        `flight.${name}`,
        name === 'nextAction'
          ? played.actions.length
          : name === 'heldControl'
            ? 127
            : 65_535
      );
    }
    if (f['pilot'] !== 'eagle' && f['pilot'] !== 'tourcraft') {
      throw new Error('Unknown pilot');
    }
    if (f['arrival'] !== null) {
      if (manual) {
        throw new Error(
          'Incompatible prototype Save: manual EAGLE flight cannot hold a pending Body Landing. Start a New Game.'
        );
      }
      if (int(f['arrival'], 'flight.arrival', 0, 124) !== played.lands) {
        throw new Error('Unknown Body arrival');
      }
    }
    const craft = record(f['craft'], 'craft');
    for (const [name, v] of Object.entries(seed.craft)) {
      if (typeof v === 'number') {
        unsigned(
          craft[name],
          `craft.${name}`,
          ['pitch', 'yaw', 'roll'].includes(name) ? 65_535 : 0xff_ff_ff_ff
        );
      }
    }
    bool(craft['swing'], 'craft.swing');
    shape(craft['trig'], seed.craft.trig, 'trig');
    for (const v of Object.values(record(craft['trig'], 'trig'))) {
      unsigned(v, 'trig angle', 65_535);
    }
    for (const name of Object.keys(seed.space)) {
      unsigned(record(f['space'], 'space')[name], `space.${name}`);
    }
    if (
      typeof f['mode'] !== 'string' ||
      !['surface', 'space', 'foot'].includes(f['mode']) ||
      ![...bodies, -1].includes(int(f['body'], 'flight.body', -1, 124))
    ) {
      throw new Error('Unknown flight Location');
    }
    if (
      (f['mode'] === 'space') !== (base.snapshot.location === 65_535) ||
      (f['mode'] !== 'space' && f['body'] !== base.snapshot.location)
    ) {
      throw new Error('Flight Location disagrees');
    }
    if (
      !manual &&
      f['mode'] === 'foot' &&
      f['nextAction'] !== played.actions.length
    ) {
      throw new Error('Premature playback exit');
    }
    if (manual) {
      if (
        f['nextAction'] !== 0 ||
        f['cabinOffset'] !== 0 ||
        (f['mode'] !== 'foot' && base.snapshot.frameCounter !== f['frameWord'])
      ) {
        throw new Error('Invalid manual flight counters');
      }
      const occupied = record(
        residents.find(r => record(r, 'resident')['slot'] === 3),
        'EAGLE'
      );
      if (
        f['mode'] !== 'foot' &&
        (occupied['bodyOffset'] !== 120 ||
          occupied['association'] !== 0 ||
          occupied['group'] !== 0)
      ) {
        throw new Error('Occupied EAGLE outside VOID');
      }
    } else if (f['mode'] !== 'foot') {
      const expected = flightPath(content, played.stream).get(
        Number(f['frameWord'])
      );
      if (!expected || base.snapshot.frameCounter !== f['frameWord']) {
        throw new Error('Flight counter disagrees');
      }
      for (const name of Object.keys(expected).filter(
        k => k !== 'cabinOffset'
      )) {
        if (
          JSON.stringify(f[name]) !==
          JSON.stringify(expected[name as keyof TourcraftFlightState])
        ) {
          throw new Error(`Unsupported physical playback ${name}`);
        }
      }
    } else if (
      f['frameWord'] !== played.lastConsumedFrame ||
      f['body'] !== played.lands ||
      f['arrival'] !== null
    ) {
      throw new Error('Invalid completed playback counter');
    }
    if (Number(f['cabinOffset']) % 16 !== 0) {
      throw new Error('Invalid cabin step');
    }
  } else if (!bodies.includes(base.snapshot.location)) {
    throw new Error('Missing flight for Location');
  }
  if (e['armed'] && e['flight'] !== null) {
    throw new Error('Invalid armed playback');
  }
  const world = tourcraftFrameWorld(
    content,
    base.snapshot.location === 65_535
      ? 3
      : heldPromotedIsland(
          content,
          base.snapshot.location,
          { x: base.snapshot.eye[0], z: base.snapshot.eye[2] },
          selectedIsland
        ).group,
    undefined,
    surfaceBody(base.snapshot.location)
  );
  const cell = world.cells.find(c => c.cell === base.snapshot.cell);
  const lift = keys(e['lift'], ['doorway', 'floor', 'ride'], 'lift');
  const floor = unsigned(lift['floor'], 'lift.floor', HIGHEST_FLOOR);
  const structure = cell && dionCellStructure(world, cell, floor);
  if (floor !== 0 && structure === undefined) {
    throw new Error('lift.floor: the cell binds no such Floor');
  }
  if (
    base.snapshot.region > 0 &&
    (!structure || base.snapshot.region > structure.regions.length)
  ) {
    throw new Error('Unknown region');
  }
  // `$717E` outlives the cell it was set in, as it does in the original; a slot the bound
  // structure has no door for pins nothing.
  if (
    lift['doorway'] !== null &&
    (unsigned(lift['doorway'], 'lift.doorway', 0x03_fc - 0x01_a8) === 0 ||
      (lift['doorway'] as number) % 4 !== 0)
  ) {
    throw new Error('lift.doorway: not an attachment slot');
  }
  if (lift['ride'] !== null) {
    // `$56D66` admits only a bound Floor, and the region stays the lift car until arrival.
    const ride = keys(
      lift['ride'],
      ['countdown', 'destination', 'label'],
      'lift.ride'
    );
    const destination = unsigned(
      ride['destination'],
      'ride.destination',
      HIGHEST_FLOOR
    );
    unsigned(ride['label'], 'ride.label', HIGHEST_FLOOR);
    if (
      unsigned(ride['countdown'], 'ride.countdown', LIFT_STEP_TICKS) === 0 ||
      (destination !== 0 && !cell?.floors?.has(destination)) ||
      ((structure?.regions[base.snapshot.region - 1]?.flags ?? 0) &
        LIFT_REGION) ===
        0
    ) {
      throw new Error('lift.ride: not a ride the bound lift can make');
    }
  }
  for (const [slot, door] of base.snapshot.doors) {
    keys(
      list(
        list(raw['doors'], 'doors').find(v => list(v, 'door')[0] === slot),
        'door'
      )[1],
      ['latch', 'openUnits'],
      'door'
    );
    const bound = structure?.attachments.find(d => d.slot === slot);
    if (
      bound === undefined ||
      door.openUnits > dionDoorTravel(bound) ||
      (door.latch === 'shut' && door.openUnits !== 0) ||
      (door.latch === 'open' && door.openUnits !== dionDoorTravel(bound))
    ) {
      throw new Error('Invalid bound door');
    }
  }
  if (base.snapshot.candidate) {
    keys(raw['candidate'], ['distance', 'exponent', 'slot'], 'candidate');
  }
  if (
    base.snapshot.sign.index >= content.legacy.world.lettering.signScript.length
  ) {
    throw new Error('Unknown sign cursor');
  }
  const events = keys(
    e['events'],
    [
      'nextOrdinal',
      'consumedThrough',
      'deliveredRegisters',
      'deliveredEnvelope',
      'pending'
    ],
    'events'
  );
  const nextOrdinal = unsigned(
    events['nextOrdinal'],
    'nextOrdinal',
    Number.MAX_SAFE_INTEGER
  );
  const consumed =
    events['consumedThrough'] === null
      ? null
      : unsigned(
          events['consumedThrough'],
          'consumedThrough',
          Number.MAX_SAFE_INTEGER
        );
  const registers = list(events['deliveredRegisters'], 'deliveredRegisters');
  if (registers.length !== 14) {
    throw new Error('Wrong delivered register image');
  }
  registers.forEach((v, r) => psg(v, r));
  base.snapshot.sound.registers.forEach((v, r) => psg(v, r));
  const pending = list(events['pending'], 'pending');
  if (pending.length > 512) {
    throw new Error('Too many pending event batches');
  }
  let ordinal = consumed === null ? 0 : consumed + 1;
  let tick = 0;
  const replay = [...registers];
  for (const value of pending) {
    const b = keys(
      value,
      ['ordinal', 'tick', 'writes', 'messageOccurrence'],
      'batch'
    );
    if (b['ordinal'] !== ordinal++) {
      throw new Error('Nonconsecutive sound suffix');
    }
    const at = unsigned(b['tick'], 'batch.tick', base.snapshot.tick);
    if (at < tick) {
      throw new Error('Unordered sound ticks');
    }
    tick = at;
    if (b['messageOccurrence'] !== null) {
      unsigned(
        b['messageOccurrence'],
        'messageOccurrence',
        narrative.message.serial
      );
    }
    const writes = list(b['writes'], 'writes');
    if (writes.length > 64) {
      throw new Error('Too many register writes');
    }
    for (const value of writes) {
      const w = keys(value, ['register', 'value'], 'write');
      const r = unsigned(w['register'], 'register', 13);
      replay[r] = psg(w['value'], r);
    }
  }
  if (
    ordinal !== nextOrdinal ||
    JSON.stringify(replay) !== JSON.stringify(base.snapshot.sound.registers)
  ) {
    throw new Error('Sound delivery image disagrees');
  }
  if (events['deliveredEnvelope'] !== null) {
    const d = keys(
      events['deliveredEnvelope'],
      ['ordinal', 'writeIndex'],
      'envelope'
    );
    unsigned(d['ordinal'], 'envelope.ordinal', consumed ?? -1);
    unsigned(d['writeIndex'], 'envelope.writeIndex', 63);
  }
  const streams = keys(
    sound['streams'],
    ['doorTone', 'doorLevel', 'cLevel'],
    'streams'
  );
  for (const [name, value] of Object.entries(streams)) {
    const stream = keys(value, ['count', 'cursor'], name);
    unsigned(
      stream['count'],
      `${name}.count`,
      name === 'doorTone' ? 65_535 : 255
    );
    if (stream['cursor'] !== null) {
      const ref = keys(
        stream['cursor'],
        ['programme', 'stream', 'nextPair'],
        'sound ref'
      );
      const programme = content.legacy.sound.find(
        p => p.name === ref['programme']
      );
      const index = unsigned(ref['stream'], 'stream', 1);
      const table = programme?.streams[index];
      if (
        !table ||
        (name === 'doorTone') !== (table.registers.length === 2) ||
        (name === 'doorLevel' && !programme!.name.startsWith('door')) ||
        (name === 'cLevel' && programme!.name.startsWith('door'))
      ) {
        throw new Error('Wrong sound stream kind');
      }
      unsigned(ref['nextPair'], 'nextPair', table.pairs.length);
    } else if (stream['count'] !== 0) {
      throw new Error('Unbound live sound stream');
    }
  }
  if (base.snapshot.sound.elapsed >= 0 && base.snapshot.sound.c !== null) {
    const active = content.legacy.sound.find(
      p => p.name === base.snapshot.sound.c
    )!;
    for (const [index] of active.streams.entries()) {
      const key = active.name.startsWith('door')
        ? index === 0
          ? 'doorTone'
          : 'doorLevel'
        : 'cLevel';
      const cursor = record(streams[key], key)['cursor'];
      if (cursor === null) {
        throw new Error('Missing active sound stream');
      }
      const ref = record(cursor, 'active sound ref');
      if (ref['programme'] !== active.name || ref['stream'] !== index) {
        throw new Error('Active sound stream disagrees');
      }
    }
  }
  const latch = unsigned(sound['cLevelLatch'], 'cLevelLatch', 65_535);
  if (latch !== 0 && latch !== 65_535) {
    throw new Error('Invalid ambient latch');
  }
  const shot = bool(sound['shot'], 'sound.shot');
  if (narrative.message.text.length > 48) {
    throw new Error('Message exceeds 48 cells');
  }
  const candidateState: DionSnapshot = {
    ...base.snapshot,
    doors: new Map(base.snapshot.doors),
    narrative,
    sound: {
      ...base.snapshot.sound,
      cLevelLatch: latch,
      shot,
      streams: structuredClone(streams) as unknown as NonNullable<
        import('./sound.ts').DionSoundState['streams']
      >
    },
    tourcraft: structuredClone(e) as unknown as NonNullable<
      DionSnapshot['tourcraft']
    >
  };
  const carries = candidateState.tourcraft!.owners;
  const physical = candidateState.tourcraft!.flight?.craft;
  const matches = (group: string, name: string, expected: number) => {
    if (carries[group]![name] !== expected) {
      throw new Error(`Contradictory ${group}.${name}`);
    }
  };
  if (candidateState.frame > 0) {
    for (const [name, value] of Object.entries({
      pitch: physical?.pitch ?? candidateState.pitch,
      roll: physical?.roll ?? 0,
      x: physical?.x ?? candidateState.eye[0],
      y: physical?.y ?? candidateState.eye[1],
      yaw: physical?.yaw ?? candidateState.heading,
      z: physical?.z ?? candidateState.eye[2]
    })) {
      matches('craft', name, value);
    }
    for (const [name, value] of Object.entries({
      eyeX: candidateState.eye[0],
      eyeY: candidateState.eye[1],
      eyeZ: candidateState.eye[2],
      pitch: candidateState.pitch,
      yaw: candidateState.heading
    })) {
      matches('view', name, value);
    }
    const { lift } = candidateState.tourcraft!;
    matches('location', 'floor', lift.ride?.label ?? lift.floor);
    const flight = candidateState.tourcraft!.flight;
    const resident = candidateState.tourcraft!.residents.find(
      r => r.slot === 13
    )!;
    if (flight && flight.pilot === 'tourcraft') {
      const played = content.flights.get(flight.stream)!;
      const terminal = flightPath(content, flight.stream).get(
        played.lastConsumedFrame
      )!;
      const craft = flight.mode === 'foot' ? terminal.craft : flight.craft;
      const position = [
        craft.x,
        (craft.y + (flight.mode === 'foot' ? -63 : 56)) >>> 0,
        craft.z
      ];
      // Before its Body Landing the resident keeps the yaw it was boarded at: the opening's, or
      // the one an earlier flight's exit on this Body left it.
      const exitYaw = (stream: string) =>
        (flightPath(content, stream).get(
          content.flights.get(stream)!.lastConsumedFrame
        )!.craft.yaw >>>
          2) &
        255;
      const yaws =
        flight.mode === 'foot'
          ? [exitYaw(flight.stream)]
          : flight.body === played.lands
            ? [residenceYaw(content, played.lands)]
            : [
                seedResidents.find(r => r.slot === 13)!.yaw,
                ...[...content.flights.values()]
                  .filter(f => f.lands === flightBody(content, played))
                  .map(f => exitYaw(f.stream))
              ];
      if (
        resident.position.some((v, i) => v !== position[i]) ||
        !yaws.includes(resident.yaw) ||
        (flight.mode !== 'foot' &&
          (resident.cell !== candidateState.cell ||
            resident.zone !== candidateState.tourcraft!.playerZone))
      ) {
        throw new Error('Contradictory TOURCRAFT residence');
      }
    }
    const copied =
      flight && flight.mode !== 'foot'
        ? dionFlightView(
            tourcraftFrameWorld(
              content,
              candidateState.location === 65_535
                ? 3
                : heldPromotedIsland(
                    content,
                    candidateState.location,
                    {
                      x: candidateState.eye[0],
                      z: candidateState.eye[2]
                    },
                    candidateState.tourcraft!.selectedIsland
                  ).group,
              undefined,
              surfaceBody(candidateState.location)
            ).rotationTable,
            flight
          )
        : { pitch: candidateState.pitch, roll: 0, yaw: candidateState.heading };
    matches('view', 'roll', copied.roll);
    if (flight && flight.mode !== 'foot') {
      const expectedEye = dionFlightEye(flight);
      if (
        candidateState.eye.some((v, i) => v !== expectedEye[i]) ||
        candidateState.pitch !== copied.pitch ||
        candidateState.heading !== copied.yaw
      ) {
        throw new Error('Copied flight pose disagrees with physical playback');
      }
      matches('view', 'cabinOffset', flight.cabinOffset);
    }
    if (physical) {
      for (const name of [
        'contact',
        'panelSpeed',
        'pitch',
        'roll',
        'speed',
        'supportLevel',
        'throttle',
        'turnRate',
        'x',
        'y',
        'yaw',
        'z'
      ] as const) {
        matches(
          'craft',
          name === 'supportLevel' ? 'support' : name,
          physical[name]
        );
      }
    }
    if (candidateState.day !== (carries['sky']!['dayBits'] !== 0)) {
      throw new Error('Contradictory sky day');
    }
    if (
      candidateState.location !== 65_535 &&
      candidateState.phase !==
        candidateState.tourcraft!.phases[candidateState.location / 4]
    ) {
      throw new Error('Contradictory Body phase');
    }
  }
  const aliases = updateTourcraftOwners(
    content,
    candidateState,
    candidateState
  ).owners;
  if (
    JSON.stringify(aliases) !== JSON.stringify(candidateState.tourcraft!.owners)
  ) {
    throw new Error(
      'Numeric owners disagree: ' +
        Object.entries(aliases)
          .flatMap(([g, fields]) =>
            Object.entries(fields)
              .filter(([k, v]) => v !== candidateState.tourcraft!.owners[g]![k])
              .map(
                ([k, v]) =>
                  `${g}.${k}:${candidateState.tourcraft!.owners[g]![k]}!=${v}`
              )
          )
          .join(', ')
    );
  }
  return {
    remainder: base.remainder,
    snapshot: {
      ...base.snapshot,
      narrative,
      sound: {
        ...base.snapshot.sound,
        cLevelLatch: latch,
        shot,
        streams: structuredClone(streams) as unknown as NonNullable<
          import('./sound.ts').DionSoundState['streams']
        >
      },
      tourcraft: structuredClone(e) as unknown as NonNullable<
        DionResumeRecord['snapshot']['tourcraft']
      >
    }
  };
};
