import type { DionContent } from './content.ts';
import type { IslandRoutePoint, TourcraftContent } from './tourcraftContent.ts';

/// The buses and passenger rows an island's bind installs on ERIS (#1067), as pure
/// functions over plain data. The rules are the original's, read from the METIS opening
/// RAM and checked against the #1065 captures by `probe/service_model.py`
/// (restricted/mercenary-iii-1067/notes/service-publisher.md):
///
/// - `$51B82` places the bound group's passenger rows (slots 12..15);
/// - `$51BEE` installs the bound group's bus list in slots 16.., each at its first point;
/// - `$518F0` is one Service Pass: up to 16 bus steps `$51DA8`, ending early once a bus is
///   in the player's cell;
/// - `$51F40` turns a bus at each route point; `$59E90` updates its cell.
///
/// The branch is chosen by slot 16's rate sign alone. The bus branch (`$51DB2`, rate
/// positive) serves the bus lists (#1261, docs/research/mercenary-iii-services-census.md):
///
/// - an empty fleet halts at whatever route point a bus reaches in the player's cell (F set),
///   Bus Stop or not;
/// - with a passenger, a bus that has just turned at a point (C = 35) holds only when a Stop
///   Request (`$717C`) is pending and the ridden bus's control (`$6EAE`) marks a Bus Stop
///   (bit 3); otherwise it drives on. A stop under way (C < 35) keeps to F as before;
/// - the descent's terminator, with a passenger, sets the player down (`$51D72`): the
///   passenger is cleared, every slot goes back to Y = 25 and C to 0. The Stop Request stays.
///
/// The taxi branch (`$51EC6`, rate negative) serves every taxi group, METIS's included (#1253,
/// #1263, docs/research/mercenary-iii-services-census.md). A taxi moves at the negated rate. The
/// group shares one counter, one height pointer and one in-cell flag, so its whole fleet
/// halts and rises together:
///
/// - with no passenger and no Taxi Call, `$51EDA` writes Y = 25 to every slot, clears C and
///   moves all, so no taxi stops;
/// - a Taxi Call (`$6EC0`) names no place: the fleet keeps a stop `$51F40` starts only while
///   a taxi in slots 16..20 shares the player's cell (F negative);
/// - with a passenger (`$6EB2`) the fleet waits at its stop (`$51E58`, C = 2) until Start
///   (`$6EBE`), then cruises past every point until a taxi turns at a point while the
///   player's cell is the destination (`$51FAA`), which clears Start and stops it again;
/// - a Service Pass with a passenger is `$6EAE & 7` + 1 steps, `$6EAE` being the ridden service's
///   control as the player last changed cell (`$55F44`), or the 16-step form when that is 0.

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
  /// `$59F08`, which the session samples after each pass; 0 out of the player's cell.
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
  /// The ride. `$51BEE` clears the call, Start and destination at every install.
  readonly ride: DionRide;
}
/// The original's single passenger state for the bound group's fleet, a Taxi's or a Bus's.
export interface DionRide {
  /// `$6EC0`: the Taxi Call.
  readonly call: boolean;
  /// `$6EAE`: the ridden service's next-point control (`$6DD0+o`) as it stood when the
  /// player last changed cell (`$55F30`), 0 when they changed cell with no passenger. It
  /// sets a ridden Service Pass's steps and marks the Bus Stop a turning bus holds at.
  readonly control: number;
  /// `$6EB8`: the index of the selected entry in the ridden taxi's destination list (`$7522`);
  /// admission leaves it on the last entry, so `+` first selects the first.
  readonly cursor: number;
  /// `$6EBC`: the destination cell, 0 for none.
  readonly destination: number;
  /// `$6EC6`: the Fare, BCD hundredths of cash a tick; 0 when free or not aboard.
  readonly fare: number;
  /// `$6EAC`: the cell of the Bus Stop the BUS PASS last named, 0 for none. Admission to a
  /// bus clears it; the set-down leaves it.
  readonly nextStop: number;
  /// `$6EB2` / 4: the slot the player rides, 0 for none.
  readonly passenger: number;
  /// `$6EBE`: Start.
  readonly start: boolean;
  /// `$717C`: the Stop Request. L sets it aboard a bus; it outlasts the set-down until the
  /// next admission clears it.
  readonly stopRequest: boolean;
}
export const NO_RIDE: DionRide = {
  call: false,
  control: 0,
  cursor: 0,
  destination: 0,
  fare: 0,
  nextStop: 0,
  passenger: 0,
  start: false,
  stopRequest: false
};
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
/// `$51E58`: C at which the descent writes its next height.
const DESCENT_COUNT = 34;
/// `$51EAC`: C while the fleet waits at its stop, and the count at which L is admitted.
export const TAXI_WAIT = 2;
/// The highest slot whose presence in the player's cell sets F negative (`$59ECA`).
const CALLED_SLOT_LIMIT = 20;
const TERMINATOR = 0xff;
/// Control bit 3 marks a Bus Stop (8 on groups 27 and 28, `$A`/`$B` elsewhere).
const BUS_STOP = 8;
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
/// for the next. The D1 witness's `service.ts` `nextPoint` is bound to the D1 content's
/// single taxi route and rate and writes only one lane, so it is not reused: here the X/Z
/// low words are first set to `$7F80`/`$8080`, a decreasing direction moves by NOT r
/// (−r−1), and the high words are never snapped. The caller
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
  // The zone of a bus in the player's cell (`$59F08`) needs the bound cell's detail; the
  // session samples it after the pass (`sampleZones`).
  return { bus: { ...bus, cell, zone: 0 }, hit: cell === playerCell };
};

/// A group's service records in slot order, from slot 16: buses and taxis alike, each with
/// the movement word its step adds (a bus's rate, a taxi's negated rate) and a taxi's
/// metadata long (0 for a bus).
export const serviceRecords = (
  content: TourcraftContent,
  group: number
): readonly {
  /// `$6EC6` while this service is ridden: a taxi's Fare, 0 for a bus.
  readonly fare: number;
  readonly metadata: number;
  readonly route: readonly IslandRoutePoint[];
  readonly slot: number;
  readonly speed: number;
  readonly taxi: boolean;
}[] => {
  const services = groupOf(content, group);
  return [
    ...services.buses.map(b => ({
      fare: 0,
      metadata: 0,
      route: b.route,
      slot: b.slot,
      speed: b.rate,
      taxi: false
    })),
    ...services.taxis.map(t => ({
      fare: t.fare,
      metadata: t.metadata,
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

/// Whether the player rides a taxi: a passenger aboard a fleet on the taxi branch.
export const ridingTaxi = (
  content: TourcraftContent,
  fleet: DionBusService | null | undefined
): boolean =>
  fleet != null &&
  fleet.ride.passenger !== 0 &&
  taxiBranch(content, fleet.group);

/// The Driver Script key `$6ECF` of the taxi in `slot`: its metadata long's low byte (#1262).
export const taxiKey = (
  content: TourcraftContent,
  group: number,
  slot: number
): number =>
  groupOf(content, group).taxis.find(t => t.slot === slot)!.metadata & 0xff;

/// The slots of the bound group's list that hold taxis, which draw the TAXI model.
export const taxiSlots = (
  content: TourcraftContent,
  group: number
): ReadonlySet<number> =>
  new Set(groupOf(content, group).taxis.map(t => t.slot));

const routes = (content: TourcraftContent, service: DionBusService) =>
  serviceRecords(content, service.group);

/// One step's result: the service; the arrival message `$51FCA` requested, if any; whether
/// the ridden bus turned at a point (`$51E14` then reads the next stop); whether the player
/// was set down (`$51D72`); and whether a taxi fleet's stop armed the set-down sound on its
/// first descent step (`$51E84`) or the lift-off sound on its first rise step (`$51E3E`).
interface Stepped {
  readonly descends: boolean;
  readonly liftOff: boolean;
  readonly message: number;
  readonly service: DionBusService;
  readonly setDown: boolean;
  readonly turned: boolean;
}
const still = (service: DionBusService): Stepped => ({
  descends: false,
  liftOff: false,
  message: 0,
  service,
  setDown: false,
  turned: false
});

/// `$51DE4` / `$51F02`: move every bus or taxi one step; a carry turns it at its next point.
/// A taxi's turn (`$51FAA`) ends the ride's Start once the player's cell is the destination,
/// and asks for that taxi's arrival message when the player is aboard, whichever taxi it is.
const moveAll = (
  content: TourcraftContent,
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): Stepped => {
  const records = routes(content, service);
  let { counter, height, ride } = service;
  let inCell = 0;
  let message = 0;
  let turned = false;
  const buses = service.buses.map((previous, i) => {
    const record = records[i]!;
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
      bus = nextPoint(
        bus,
        record.route,
        (bus.routeIndex + 1) % record.route.length
      );
      counter = AT_POINT;
      height = 0;
      turned ||= !record.taxi && bus.slot === ride.passenger;
      if (record.taxi && playerCell === ride.destination) {
        if (ride.passenger !== 0 && message === 0) {
          message = record.metadata >>> 24;
        }
        ride = { ...ride, destination: 0, start: false };
      }
    }
    const updated = cellUpdate(bus, origin, playerCell);
    if (updated.hit) {
      inCell = bus.slot <= CALLED_SLOT_LIMIT ? 0xff_ff : inCell | 1;
    }
    return updated.bus;
  });
  return {
    ...still({ ...service, buses, counter, height, inCell, ride }),
    message,
    turned
  };
};

const withY = (service: DionBusService, y: number): DionBusService => ({
  ...service,
  // The original writes Y to all 12 slots `$5C5C..$5C8B`; the empty ones are off any Body.
  buses: service.buses.map(bus => ({
    ...bus,
    position: [bus.position[0], y, bus.position[2]]
  }))
});

/// The index of the rise's first height in `busHeights`: past the descent and its `$FF`.
const riseStart = (heights: readonly number[]): number =>
  heights.indexOf(TERMINATOR) + 1;

/// `$51E58`: the taxi fleet's stop. C counts down from 35; at 34 the descent writes its next
/// height and returns C to 35 until its terminator; then C settles at 2 to wait, or at 1
/// once Start is set, which also clears the call. From 1 the rise writes its heights at
/// C = 1 until its terminator leaves C at 0, and the fleet moves on.
const taxiStop = (
  content: TourcraftContent,
  heights: readonly number[],
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): Stepped => {
  const counter = service.counter - 1;
  // P stays within `$51CA2..$51CC4`; the bytes past it are `$FF` as well.
  const b = heights[service.height] ?? TERMINATOR;
  if (counter === 0) {
    // `$51E24` rise: a terminator leaves P in place. The first height arms the lift-off.
    return b & 0x80
      ? still({ ...service, counter })
      : {
          ...still({
            ...withY(service, b),
            counter: 1,
            height: service.height + 1
          }),
          liftOff: service.height === riseStart(heights)
        };
  }
  if (counter > DESCENT_COUNT) {
    return moveAll(content, { ...service, counter }, playerCell, origin);
  }
  if (counter === DESCENT_COUNT) {
    // `$51E6A` descend: P advances past a terminator too. The first height arms the set-down.
    return b & 0x80
      ? still({ ...service, counter, height: service.height + 1 })
      : {
          ...still({
            ...withY(service, b),
            counter: counter + 1,
            height: service.height + 1
          }),
          descends: service.height === 0
        };
  }
  return still(
    service.ride.start
      ? {
          ...service,
          counter: 1,
          ride: { ...service.ride, call: false }
        }
      : { ...service, counter: TAXI_WAIT }
  );
};

/// `$51DA8`: one step of the bound list, on the bus or the taxi branch.
const step = (
  content: TourcraftContent,
  heights: readonly number[],
  previous: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): Stepped => {
  if (taxiBranch(content, previous.group)) {
    // `$51EC6`: an empty fleet stops only for a call while F is negative; a ridden one
    // cruises past every point once Start is set, its stop's descent cut short.
    const { ride } = previous;
    const cruise =
      ride.passenger === 0
        ? !(ride.call && previous.inCell & 0x80_00)
        : ride.start && previous.counter > TAXI_WAIT;
    const service = cruise
      ? withY({ ...previous, counter: 0 }, CRUISE_Y)
      : previous;
    return service.counter === 0
      ? moveAll(content, service, playerCell, origin)
      : taxiStop(content, heights, service, playerCell, origin);
  }
  // `$51DB2`: a ridden bus that has just turned holds only for a Stop Request at a Bus
  // Stop; otherwise, and for an empty fleet, F decides.
  const { ride } = previous;
  const holds =
    ride.passenger !== 0 && previous.counter === AT_POINT
      ? ride.stopRequest && (ride.control & BUS_STOP) !== 0
      : previous.inCell !== 0;
  const service = holds ? previous : { ...previous, counter: 0 };
  if (service.counter === 0) {
    return moveAll(content, service, playerCell, origin);
  }
  const counter = service.counter - 1;
  // P stays within `$51CA2..$51CC4`; the bytes past it are `$FF` as well.
  const b = heights[service.height] ?? TERMINATOR;
  if (counter === 0) {
    // `$51CDE` rise: a terminator leaves P in place.
    return still(
      b & 0x80
        ? { ...service, counter }
        : { ...withY(service, b), counter: 1, height: service.height + 1 }
    );
  }
  if (counter > DESCENDING) {
    return moveAll(content, { ...service, counter }, playerCell, origin);
  }
  if (counter !== DESCENDING) {
    return still({ ...service, counter });
  }
  // `$51D30` descend: P advances past a terminator too.
  if (!(b & 0x80)) {
    return still({
      ...withY(service, b),
      counter: counter + 1,
      height: service.height + 1
    });
  }
  if (ride.passenger === 0) {
    return still({ ...service, counter, height: service.height + 1 });
  }
  // `$51D72`: the terminator with a passenger sets them down; the fleet rises at once.
  return {
    ...still({
      ...withY(service, CRUISE_Y),
      counter: 0,
      height: service.height + 1,
      ride: { ...ride, passenger: 0 }
    }),
    setDown: true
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
    inCell: 0,
    ride: NO_RIDE
  };
};

/// The bound group's fleet as a New Game finds it, where the opening capture holds slot 16
/// part-way along its route (`$6C8C` progress, `$6C4C` cursor) rather than where `$51BEE`
/// would install it. Each other service is installed; the fleet is empty, with no call.
export const openingFleet = (
  content: TourcraftContent,
  group: number,
  origin: readonly [number, number],
  opening: {
    readonly cell: number;
    readonly position: readonly [number, number, number];
    readonly progress: number;
    readonly routeIndex: number;
    readonly yaw: number;
  }
): DionBusService => {
  const installed = installBuses(content, group, origin);
  const records = serviceRecords(content, group);
  return {
    ...installed,
    buses: installed.buses.map((bus, i) =>
      bus.slot === FIRST_BUS_SLOT
        ? {
            ...nextPoint(bus, records[i]!.route, opening.routeIndex),
            cell: opening.cell,
            position: [
              opening.position[0] >>> 0,
              opening.position[1],
              opening.position[2] >>> 0
            ],
            progress: opening.progress,
            yaw: opening.yaw
          }
        : bus
    ),
    counter: 0
  };
};

/// A New Game's fleet: the opening's bound group, with slot 16 where the opening capture
/// holds it (`opening` is that group's content).
export const newGameFleet = (
  content: TourcraftContent,
  opening: DionContent
): DionBusService => {
  const resident = opening.world.residents.find(
    r => r.slot === FIRST_BUS_SLOT
  )!;
  return openingFleet(
    content,
    opening.world.metisGroup,
    opening.world.opening.groupOrigin,
    {
      cell: resident.cell,
      position: resident.position,
      progress: opening.service.opening.taxiProgress,
      routeIndex: opening.service.opening.taxiRouteIndex,
      yaw: resident.yaw
    }
  );
};

/// $518F0: one Service Pass (one per frame on foot or in a craft over a Body, never in space).
/// `playerCell` is `$71F5`, the player's cell in the bound island, as the previous frame
/// left it. `message` is the arrival message the Service Pass asked for, or 0; `turned`, whether the
/// ridden bus turned at a point; `setDown`, whether a bus set its passenger down.
export const servicePass = (
  content: TourcraftContent,
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): Stepped => {
  const heights = busHeights(content);
  const batch = service.ride.control & 7;
  let next = service;
  let descends = false;
  let liftOff = false;
  let message = 0;
  let setDown = false;
  let turned = false;
  for (
    let move = 0;
    move < (batch === 0 ? MOVES_PER_PASS : batch + 1);
    move += 1
  ) {
    const stepped = step(content, heights, next, playerCell, origin);
    next = stepped.service;
    descends ||= stepped.descends;
    liftOff ||= stepped.liftOff;
    message ||= stepped.message;
    setDown ||= stepped.setDown;
    turned ||= stepped.turned;
    if (batch === 0 && next.inCell !== 0) {
      break;
    }
  }
  return { descends, liftOff, message, service: next, setDown, turned };
};

/// `servicePass` without its message.
export const busPass = (
  content: TourcraftContent,
  service: DionBusService,
  playerCell: number,
  origin: readonly [number, number]
): DionBusService => servicePass(content, service, playerCell, origin).service;

/// The cells of `slot`'s route that carry a location label, in route order, each once: the
/// list `$4DC9C` builds at admission. A taxi with none (CHALDEA's slots 18..25) offers no
/// destination.
export const taxiDestinations = (
  content: TourcraftContent,
  group: number,
  slot: number,
  labelled: ReadonlySet<number>
): readonly number[] => {
  const record = serviceRecords(content, group).find(r => r.slot === slot);
  const cells: number[] = [];
  for (const point of record?.route ?? []) {
    const cell = (point.z << 4) | point.x;
    if (labelled.has(cell) && !cells.includes(cell)) {
      cells.push(cell);
    }
  }
  return cells;
};

/// `$4DCD6` (`+`) / `$4DD08` (`-`): the next or previous destination, skipping the player's
/// cell and wrapping. Unchanged when the list offers nothing but the player's cell, where
/// the original would search for ever.
export const stepDestination = (
  ride: DionRide,
  destinations: readonly number[],
  playerCell: number,
  direction: 1 | -1
): DionRide => {
  const n = destinations.length;
  for (let k = 1; k <= n; k += 1) {
    const cursor = (((ride.cursor + direction * k) % n) + n) % n;
    if (destinations[cursor] !== playerCell) {
      return { ...ride, cursor, destination: destinations[cursor]! };
    }
  }
  return ride;
};

/// `$51A00..$51A36`: admit the player to `slot`: the call is cleared, the record's Fare is
/// taken up and no destination is chosen. Returns the boarding message (`$6D61+o`); 0 is
/// "LOCKED".
export const boardTaxi = (
  content: TourcraftContent,
  service: DionBusService,
  slot: number,
  destinations: number
): { readonly message: number; readonly service: DionBusService } => {
  const record = groupOf(content, service.group).taxis.find(
    t => t.slot === slot
  )!;
  return {
    message: (record.metadata >>> 16) & 0xff,
    service: {
      ...service,
      ride: {
        ...service.ride,
        call: false,
        cursor: Math.max(0, destinations - 1),
        destination: 0,
        fare: record.fare,
        passenger: slot,
        start: false,
        stopRequest: false
      }
    }
  };
};

/// L at the stop (`$55754`), ordinary Leave (`$556C4`) and the cash running out (`$5159E`):
/// the passenger, Start and Fare are cleared. The call was cleared at admission.
export const endRide = (service: DionBusService): DionBusService => ({
  ...service,
  ride: { ...service.ride, fare: 0, passenger: 0, start: false }
});

/// `$519AE..$519EE`: whether B's countdown admits `candidate` to the bound list. The fleet's
/// counter C must be 2..30 (at or past its stop's descent), and the candidate one of the
/// list's services in reach (proximity exponent 9 or less), in slots 16..27, below 20 on a
/// taxi list, with nobody aboard. The region and Body tests are the session's.
export const admits = (
  content: TourcraftContent,
  service: DionBusService,
  candidate: { readonly exponent: number; readonly slot: number } | null
): boolean =>
  candidate !== null &&
  service.ride.passenger === 0 &&
  service.counter >= TAXI_WAIT &&
  service.counter <= 30 &&
  candidate.exponent <= 9 &&
  boardable(content, service.group, candidate.slot) &&
  service.buses.some(b => b.slot === candidate.slot);

/// The slots B's countdown (`$519AE..$519EE`) can admit to on `group`'s list: 16..27, below 20 on a taxi
/// list.
export const boardable = (
  content: TourcraftContent,
  group: number,
  slot: number
): boolean =>
  slot >= FIRST_BUS_SLOT && slot < (taxiBranch(content, group) ? 20 : 28);

/// `$51A00..$51A1A`, `$51A46`: admit the player to bus `slot`. The Stop Request, the call
/// and the named stop are cleared; a bus takes no Fare and shows no message.
export const boardBus = (
  service: DionBusService,
  slot: number
): DionBusService => ({
  ...service,
  ride: {
    ...service.ride,
    call: false,
    nextStop: 0,
    passenger: slot,
    stopRequest: false
  }
});

/// `$55F30..$55F44`, on every change of the player's cell: `$6EAE` takes the ridden
/// service's next-point control, or 0 with no passenger.
export const changeCell = (service: DionBusService): DionBusService => {
  const ridden = service.buses.find(b => b.slot === service.ride.passenger);
  const control = ridden?.control ?? 0;
  return control === service.ride.control
    ? service
    : { ...service, ride: { ...service.ride, control } };
};

/// `$5577C`: L on a bus list sets the Stop Request, moving or not.
export const requestStop = (service: DionBusService): DionBusService => ({
  ...service,
  ride: { ...service.ride, stopRequest: true }
});

/// The Bus Stops of `slot`'s route in route order: each point whose control marks a stop.
export const busStops = (
  content: TourcraftContent,
  group: number,
  slot: number
): readonly { readonly cell: number; readonly index: number }[] =>
  (
    groupOf(content, group).buses.find(b => b.slot === slot)?.route ?? []
  ).flatMap((point, index) =>
    point.control & BUS_STOP ? [{ cell: (point.z << 4) | point.x, index }] : []
  );

/// `$4DC5A..$4DC72`: the cell of the first Bus Stop from the bus's cursor (the point after
/// the one it last turned at), wrapping; 0 when its route has none.
export const nextBusStop = (
  content: TourcraftContent,
  service: DionBusService,
  slot: number
): number => {
  const bus = service.buses.find(b => b.slot === slot);
  const stops = busStops(content, service.group, slot);
  if (bus === undefined || stops.length === 0) {
    return 0;
  }
  return (stops.find(s => s.index > bus.routeIndex) ?? stops[0]!).cell;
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
