import type { IslandRoutePoint, TourcraftContent } from './tourcraftContent.ts';

/// The buses and passenger rows an island's bind installs on ERIS (#1067), as pure
/// functions over plain data. The rules are the original's, read from the METIS opening
/// RAM and checked against the #1065 captures by `probe/service_model.py`
/// (restricted/mercenary-iii-1067/notes/service-publisher.md):
///
/// - `$51B82` places the bound group's passenger rows (slots 12..15);
/// - `$51BEE` installs the bound group's bus list in slots 16.., each at its first point;
/// - `$518F0` is one service pass: up to 16 bus steps `$51DA8`, ending early once a bus is
///   in the player's cell;
/// - `$51F40` turns a bus at each route point; `$59E90` updates its cell.
///
/// The branch is chosen by slot 16's rate sign alone. The empty-bus branch (`$51DB2`, rate
/// positive, no passenger) serves ERIS's lists, which hold only buses. The taxi branch
/// (`$51EC6`, rate negative) serves VESTA's Politburo City, which lists three taxis
/// (#1086): with no passenger and no call it writes Y = 25 to every slot, clears C and moves
/// all, so its taxis never stop. A taxi moves at the negated rate, as `service.ts` moves
/// TOLOSA's. Boarding (`$6EAE` batching, control bit 3, the next-stop panel `$4DC3E`, a
/// taxi's call and arrival test) is out of scope, so a pass is always the 16-call form.

/// One installed bus (slot 16..27). Positions are unsigned 32-bit longs (high word the
/// cell coordinate); `progress` is the 16-bit word `$6C7E+o` whose carry reaches a point.
export interface DionBus {
  readonly cell: number;
  /// `$6DD0+o`: the next point's control nibble.
  readonly control: number;
  /// `$6CE0+o`: `$000` −z, `$100` −x, `$200` +z, `$300` +x.
  readonly heading: number;
  readonly incX: number;
  readonly incZ: number;
  readonly position: readonly [number, number, number];
  readonly progress: number;
  readonly rate: number;
  /// Index of the current route point; the original's cursor `$6C4C+o` is the next one.
  readonly routeIndex: number;
  readonly slot: number;
  readonly yaw: number;
  /// `$641F+o`. While the bus shares the player's cell the original takes it from
  /// `$59F08`, which is not modelled: it is 0 here, as it is out of the player's cell.
  readonly zone: number;
}
export interface DionBusService {
  readonly buses: readonly DionBus[];
  /// C, `$6EB6`: 35 at a route point, counting down through the stop.
  readonly counter: number;
  readonly group: number;
  /// P − `$51CA2`, the height pointer `$51CDA` as an index into `busHeights`
  /// (descent, `$FF`, rise, `$FF`): 0 at descent start, 21 at rise start.
  readonly height: number;
  /// F, `$71F6`: 0, 1 when a bus in slots 21..27 is in the player's cell, `$FFFF` when
  /// one in slots 16..20 is.
  readonly inCell: number;
}
export interface DionPassengerPose {
  readonly cell: number;
  readonly position: readonly [number, number, number];
  readonly slot: number;
  readonly yaw: number;
  readonly zone: number;
}

const FIRST_BUS_SLOT = 16;
const LAST_BUS_SLOT = 27;
/// `$51BEE` installs each bus at Y = 25.
const CRUISE_Y = 25;
/// The point counter `$51F40` sets, and the count at which the descent writes heights.
const AT_POINT = 35;
const DESCENDING = 30;
const MOVES_PER_PASS = 16;
const TERMINATOR = 0xff;
const LOW = 0xff_ff;
const HIGH = 0xff_ff_00_00;

const groupOf = (content: TourcraftContent, group: number) => {
  const services = content.islandServices.groups.get(group);
  if (services === undefined) {
    throw new Error(`group ${group}: no exported island services`);
  }
  return services;
};

/// The bytes `$51CA2..$51CC5` the height pointer walks: descent, `$FF`, rise, `$FF`.
export const busHeights = (content: TourcraftContent): readonly number[] => [
  ...content.islandServices.heights.descent,
  TERMINATOR,
  ...content.islandServices.heights.rise,
  TERMINATOR
];

const lane = (long: number, low: number): number => ((long & HIGH) | low) >>> 0;

/// `$51F40` for a bus without a passenger: take the point at `cursor` as current and head
/// for the next. This is TOLOSA's rule in `service.ts` `nextPoint`, but that one is bound
/// to the D1 content's single taxi route and rate and writes only one lane, so it is not
/// reused: here the X/Z low words are first set to `$7F80`/`$8080`, a decreasing
/// direction moves by NOT r (−r−1), and the high words are never snapped. The caller
/// sets C = 35 and P to the descent start.
const nextPoint = (
  bus: DionBus,
  route: readonly IslandRoutePoint[],
  cursor: number
): DionBus => {
  const current = route[cursor]!;
  const next = route[(cursor + 1) % route.length]!;
  const r = bus.rate;
  let x = lane(bus.position[0], 0x7f_80);
  let z = lane(bus.position[2], 0x80_80);
  let heading: number;
  let incX = 0;
  let incZ = 0;
  if (next.x !== current.x) {
    if (next.x < current.x) {
      incX = ~r;
      z = lane(z, 0x7f_80);
      heading = 0x1_00;
    } else {
      incX = r;
      heading = 0x3_00;
    }
    x = lane(x, 0x80_00);
  } else {
    if (next.z < current.z) {
      incZ = ~r;
      x = lane(x, 0x80_80);
      heading = 0;
    } else {
      incZ = r;
      heading = 0x2_00;
    }
    z = lane(z, 0x80_00);
  }
  return {
    ...bus,
    control: next.control,
    heading,
    incX,
    incZ,
    position: [x, bus.position[1], z],
    progress: 0,
    routeIndex: cursor,
    yaw: (heading >> 2) & 0xff
  };
};

/// Sign-extend the low 12 bits, as `$59E90` does with `lsl.w #4` / `asr.w #4`.
const twelve = (v: number): number => ((v & 0xf_ff) << 20) >> 20;

/// `$59E90`: the bus's cell against the bound island's origin (cells); whether it
/// shares the player's cell.
const cellUpdate = (
  bus: DionBus,
  origin: readonly [number, number],
  playerCell: number
): { readonly bus: DionBus; readonly hit: boolean } => {
  const dx = twelve((bus.position[0] >>> 16) - origin[0]);
  const dz = twelve((bus.position[2] >>> 16) - origin[1]);
  if (((dx | dz) & 0xff_f0) !== 0) {
    return { bus: { ...bus, cell: 0, zone: 0 }, hit: false };
  }
  const cell = ((dz << 4) | dx) & 0xff;
  // The zone of a bus in the player's cell (`$59F08`) is not modelled.
  return { bus: { ...bus, cell, zone: 0 }, hit: cell === playerCell };
};

/// A group's service records in slot order, from slot 16: buses and taxis alike, each with
/// the movement word its step adds (a bus's rate, a taxi's negated rate).
export const serviceRecords = (
  content: TourcraftContent,
  group: number
): readonly {
  readonly route: readonly IslandRoutePoint[];
  readonly slot: number;
  readonly speed: number;
  readonly taxi: boolean;
}[] => {
  const services = groupOf(content, group);
  return [
    ...services.buses.map(b => ({
      route: b.route,
      slot: b.slot,
      speed: b.rate,
      taxi: false
    })),
    ...services.taxis.map(t => ({
      route: t.route,
      slot: t.slot,
      speed: -t.rate,
      taxi: true
    }))
  ].sort((a, b) => a.slot - b.slot);
};

/// Whether the bound group's list takes the taxi branch: slot 16 holds a taxi.
export const taxiBranch = (content: TourcraftContent, group: number): boolean =>
  groupOf(content, group).taxis.some(t => t.slot === FIRST_BUS_SLOT);

/// The slots of the bound group's list that hold taxis, which draw the TAXI model.
export const taxiSlots = (
  content: TourcraftContent,
  group: number
): ReadonlySet<number> =>
  new Set(groupOf(content, group).taxis.map(t => t.slot));

const routes = (content: TourcraftContent, service: DionBusService) =>
  serviceRecords(content, service.group);

/// `$51DE4`: move every bus one step; a carry turns it at its next point.
const moveAll = (
  content: TourcraftContent,
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): DionBusService => {
  const records = routes(content, service);
  let { counter, height } = service;
  let inCell = 0;
  const buses = service.buses.map((previous, i) => {
    const route = records[i]!.route;
    const progress = previous.progress + previous.rate;
    let bus: DionBus = {
      ...previous,
      position: [
        (previous.position[0] + previous.incX) >>> 0,
        previous.position[1],
        (previous.position[2] + previous.incZ) >>> 0
      ],
      progress: progress & LOW
    };
    if (progress > LOW) {
      bus = nextPoint(bus, route, (bus.routeIndex + 1) % route.length);
      counter = AT_POINT;
      height = 0;
    }
    const updated = cellUpdate(bus, origin, playerCell);
    if (updated.hit) {
      inCell = bus.slot <= 20 ? 0xff_ff : inCell | 1;
    }
    return updated.bus;
  });
  return { ...service, buses, counter, height, inCell };
};

const withY = (service: DionBusService, y: number): DionBusService => ({
  ...service,
  // The original writes Y to all 12 slots `$5C5C..$5C8B`; the empty ones are off any Body.
  buses: service.buses.map(bus => ({
    ...bus,
    position: [bus.position[0], y, bus.position[2]]
  }))
});

/// `$51DA8` on the empty-bus branch: move all, or the stop's descend/idle/rise.
const step = (
  content: TourcraftContent,
  heights: readonly number[],
  previous: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): DionBusService => {
  if (taxiBranch(content, previous.group)) {
    // `$51EC6`: no passenger, no call.
    return moveAll(
      content,
      withY({ ...previous, counter: 0 }, CRUISE_Y),
      playerCell,
      origin
    );
  }
  const service =
    previous.inCell === 0 ? { ...previous, counter: 0 } : previous;
  if (service.counter === 0) {
    return moveAll(content, service, playerCell, origin);
  }
  const counter = service.counter - 1;
  // P stays within `$51CA2..$51CC4`; the bytes past it are `$FF` as well.
  const b = heights[service.height] ?? TERMINATOR;
  if (counter === 0) {
    // `$51CDE` rise: a terminator leaves P in place.
    return b & 0x80
      ? { ...service, counter }
      : { ...withY(service, b), counter: 1, height: service.height + 1 };
  }
  if (counter > DESCENDING) {
    return moveAll(content, { ...service, counter }, playerCell, origin);
  }
  if (counter !== DESCENDING) {
    return { ...service, counter };
  }
  // `$51D30` descend: P advances past a terminator too.
  return b & 0x80
    ? { ...service, counter, height: service.height + 1 }
    : {
        ...withY(service, b),
        counter: counter + 1,
        height: service.height + 1
      };
};

/// $51BEE: install a group's list against the bound island origin (cells), with C=35 and P at descent start.
/// The original leaves C and F as they were when the list is empty (Snow Island); no bus
/// observes them, so both are 0 here. F is 0 after an install, as every capture shows.
export const installBuses = (
  content: TourcraftContent,
  group: number,
  origin: readonly [number, number]
): DionBusService => {
  const records = serviceRecords(content, group);
  const buses = records.map(record => {
    const first = record.route[0]!;
    const start: DionBus = {
      cell: 0,
      control: 0,
      heading: 0x3_00,
      incX: 0,
      incZ: 0,
      position: [
        ((first.x + origin[0]) * 0x1_00_00 + 0x80_00) >>> 0,
        CRUISE_Y,
        ((first.z + origin[1]) * 0x1_00_00 + 0x80_00) >>> 0
      ],
      progress: 0,
      rate: record.speed,
      routeIndex: 0,
      slot: record.slot,
      yaw: 0,
      zone: 0
    };
    return nextPoint(start, record.route, 0);
  });
  return {
    buses,
    counter: buses.length === 0 ? 0 : AT_POINT,
    group,
    height: 0,
    inCell: 0
  };
};

/// $518F0: one service pass (one per frame on foot or in a craft over a Body, never in space).
/// `playerCell` is `$71F5`, the player's cell in the bound island.
export const busPass = (
  content: TourcraftContent,
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): DionBusService => {
  const heights = busHeights(content);
  let next = service;
  for (let move = 0; move < MOVES_PER_PASS; move += 1) {
    next = step(content, heights, next, playerCell, origin);
    if (next.inCell !== 0) {
      break;
    }
  }
  return next;
};

/// $51B82: the group's passenger rows (slots 12..15) as resident poses.
export const passengerRows = (
  content: TourcraftContent,
  group: number
): readonly DionPassengerPose[] =>
  groupOf(content, group).passengers.map(row => ({
    cell: row.cell,
    position: [row.x, 0, row.z],
    slot: row.slot,
    yaw: row.yaw,
    zone: row.zone
  }));

/// Slots 16..27 the installed list leaves empty (cleared Body/association/floor/cell).
/// They keep their stale pose, yaw and zone, which are not modelled.
export const emptyBusSlots = (service: DionBusService): readonly number[] =>
  Array.from(
    { length: LAST_BUS_SLOT - FIRST_BUS_SLOT + 1 - service.buses.length },
    (_, i) => FIRST_BUS_SLOT + service.buses.length + i
  );
