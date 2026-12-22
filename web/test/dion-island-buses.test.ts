import { describe, expect, test } from 'bun:test';

import {
  admits,
  boardBus,
  busStops,
  changeCell,
  installBuses,
  nextBusStop,
  requestStop,
  servicePass,
  type DionBusService
} from '../src/dion/buses.ts';
import type { DionResumeRecord } from '../src/dion/session.ts';
import { readTourcraftResume } from '../src/dion/talk/engine.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import {
  TourcraftSession,
  tourcraftPanelView
} from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import {
  Resumes,
  frames,
  loadTestTourcraftContent,
  press,
  saved,
  until
} from './dion-journey.ts';

/// #1261: every bus rides on the fleet engine's bus branch, as the original's do
/// (docs/research/mercenary-iii-services-census.md, "Question 2: the ERIS bus", #1259;
/// `$51DA8..$51DD8`, `$51D30..$51D96`, `$4DC3E`).

const content = await loadTestTourcraftContent();

const CAPITAL_CITY = 18;
const BUS_STATION = 0x89;
const WILMOT_AD_AGENCY = 0xe9;
const ROUTE_15 = 16;

const install = (group: number) => installBuses(content, group, [0, 0]);
const bus = (service: DionBusService, slot: number) =>
  service.buses.find(b => b.slot === slot)!;
const servicePassIn = (service: DionBusService, cell: number) =>
  servicePass(content, service, cell, [0, 0]);

/// Run the empty fleet with the player standing in `cell` until `slot` halts there inside
/// the admission window (C 2..30).
const haltFor = (slot: number, cell: number): DionBusService => {
  let service = install(CAPITAL_CITY);
  for (let n = 0; n < 20_000; n += 1) {
    service = servicePassIn(service, cell).service;
    if (
      bus(service, slot).cell === cell &&
      service.counter >= 2 &&
      service.counter <= 30
    ) {
      return service;
    }
  }
  throw new Error(`slot ${slot} never halted in ${cell.toString(16)}`);
};

/// Ride `slot` with the player's cell following it, pressing L after `requestAfter` Service Passes
/// (never when null). Returns the cells the bus turned through and where it set the player
/// down.
const ride = (
  boarded: DionBusService,
  slot: number,
  requestAfter: number | null,
  limit = 4000
) => {
  let service = boarded;
  let cell = bus(service, slot).cell;
  const turns: number[] = [];
  for (let n = 0; n < limit; n += 1) {
    if (n === requestAfter) {
      service = requestStop(service);
    }
    const before = bus(service, slot).routeIndex;
    const stepped = servicePassIn(service, cell);
    service = stepped.service;
    if (bus(service, slot).routeIndex !== before) {
      turns.push(bus(service, slot).cell);
    }
    if (stepped.setDown) {
      return { cell: bus(service, slot).cell, service, turns };
    }
    if (service.ride.passenger !== 0 && bus(service, slot).cell !== cell) {
      cell = bus(service, slot).cell;
      service = changeCell(service);
    }
  }
  return { cell: null, service, turns };
};

describe('an empty bus', () => {
  test('halts at a route point in the player cell with no call, Bus Stop or not', () => {
    const service = haltFor(ROUTE_15, BUS_STATION);
    expect(bus(service, ROUTE_15).cell).toBe(BUS_STATION);
    // (9,9) is on route 15 but is no Bus Stop.
    const route = content.islandServices.groups
      .get(CAPITAL_CITY)!
      .buses.find(b => b.slot === ROUTE_15)!.route;
    expect(route.some(p => p.x === 9 && p.z === 9 && !(p.control & 8))).toBe(
      true
    );
    expect(bus(haltFor(ROUTE_15, 0x99), ROUTE_15).cell).toBe(0x99);
  });
});

describe('a ridden bus', () => {
  test('boarding names the next Bus Stop and clears a Stop Request left from an earlier ride', () => {
    const halted = haltFor(ROUTE_15, BUS_STATION);
    const boarded = boardBus(requestStop(halted), ROUTE_15);
    expect(boarded.ride).toMatchObject({
      call: false,
      fare: 0,
      passenger: ROUTE_15,
      stopRequest: false
    });
    expect(nextBusStop(content, boarded, ROUTE_15)).toBe(WILMOT_AD_AGENCY);
  });

  test('ERIS route 15: L while moving sets the player down at WILMOT AD AGENCY, and the Stop Request stays', () => {
    const boarded = boardBus(haltFor(ROUTE_15, BUS_STATION), ROUTE_15);
    const done = ride(boarded, ROUTE_15, 200);
    expect(done.cell).toBe(WILMOT_AD_AGENCY);
    // Eight route segments, as observed: (9,9) .. (9,13), (8,13), (8,14), (9,14).
    expect(done.turns).toEqual([
      0x99, 0xa9, 0xb9, 0xc9, 0xd9, 0xd8, 0xe8, 0xe9
    ]);
    expect(done.service.ride.passenger).toBe(0);
    expect(done.service.ride.stopRequest).toBe(true);
    expect(done.service.counter).toBe(0);
  });

  test('without a Stop Request the bus drives through every Bus Stop', () => {
    const boarded = boardBus(haltFor(ROUTE_15, BUS_STATION), ROUTE_15);
    const done = ride(boarded, ROUTE_15, null, 3000);
    expect(done.cell).toBeNull();
    expect(done.turns).toContain(WILMOT_AD_AGENCY);
    expect(done.turns).toContain(BUS_STATION);
    expect(done.service.ride.passenger).toBe(ROUTE_15);
  });

  test('a Stop Request made past the last turn before a Bus Stop still exits there', () => {
    const boarded = boardBus(haltFor(ROUTE_15, BUS_STATION), ROUTE_15);
    const late = ride(boarded, ROUTE_15, null, 3000);
    // Find when the bus turns at (9,14)'s predecessor, (8,14), then ask on the next Service Pass.
    let service = boarded;
    let cell = BUS_STATION;
    for (let n = 0; n < 3000; n += 1) {
      service = servicePassIn(service, cell).service;
      if (bus(service, ROUTE_15).cell !== cell) {
        cell = bus(service, ROUTE_15).cell;
        service = changeCell(service);
      }
      if (cell === 0xe8) {
        break;
      }
    }
    expect(late.turns).toContain(0xe8);
    expect(ride(requestStop(service), ROUTE_15, null).cell).toBe(
      WILMOT_AD_AGENCY
    );
  });
});

describe('admission', () => {
  test('B admits only while C is 2..30 and the bus is in reach (proximity 9 or less)', () => {
    const halted = haltFor(ROUTE_15, BUS_STATION);
    const at = (counter: number) => ({ ...halted, counter });
    const reach = (exponent: number) => ({ exponent, slot: ROUTE_15 });
    expect(admits(content, at(30), reach(9))).toBe(true);
    expect(admits(content, at(2), reach(9))).toBe(true);
    expect(admits(content, at(31), reach(9))).toBe(false);
    expect(admits(content, at(1), reach(9))).toBe(false);
    expect(admits(content, at(30), reach(10))).toBe(false);
    expect(admits(content, at(30), null)).toBe(false);
    // Any bus slot of the list, 16..27; nobody aboard.
    expect(admits(content, at(30), { exponent: 9, slot: 27 })).toBe(true);
    expect(admits(content, at(30), { exponent: 9, slot: 11 })).toBe(false);
    expect(admits(content, boardBus(at(30), 17), reach(9))).toBe(false);
  });
});

describe('every route', () => {
  const groups = [2, 17, 18, 20, 21, 27, 28, 50];

  test('the 32 bus records each have a Bus Stop', () => {
    const records = groups.flatMap(
      g => content.islandServices.groups.get(g)!.buses
    );
    expect(records.length).toBe(32);
    for (const record of records) {
      expect(record.route.some(p => p.control & 8)).toBe(true);
    }
  });

  test("each Bus Stop's next stop is the route's following marked point", () => {
    for (const group of groups) {
      const service = install(group);
      for (const record of content.islandServices.groups.get(group)!.buses) {
        const stops = busStops(content, group, record.slot);
        expect(stops.length).toBeGreaterThan(0);
        record.route.forEach((point, index) => {
          if (!(point.control & 8)) {
            return;
          }
          const at = {
            ...service,
            buses: service.buses.map(b =>
              b.slot === record.slot ? { ...b, routeIndex: index } : b
            )
          };
          const after = stops.find(s => s.index > index) ?? stops[0]!;
          expect(nextBusStop(content, at, record.slot)).toBe(after.cell);
        });
      }
    }
  });

  test('route 15 from BUS STATION and route 42 from OLD JOAN’S COTTAGE match the rides', () => {
    const stops = busStops(content, CAPITAL_CITY, ROUTE_15);
    const station = stops.findIndex(s => s.cell === BUS_STATION);
    expect(stops[(station + 1) % stops.length]!.cell).toBe(WILMOT_AD_AGENCY);
    // DION NORTH's route 42 (group 27, slot 16): OLD JOAN'S COTTAGE, then COMPANY STORE 05-02.
    const north = busStops(content, 27, 16).map(s => s.cell);
    expect(north).toContain(0x25);
  });
});

class BusSession extends TourcraftSession {
  /// Stand in an ERIS island cell's centre through the session's own placement.
  standIn(group: number, cell: number): void {
    const placement = content.promotion.bodyPlacements.find(b =>
      b.islands.some(i => i.group === group)
    )!;
    const island = placement.islands.find(i => i.group === group)!;
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([
      (island.origin[0] + (cell & 15)) * 65_536 + 0x80_00,
      this.state.eye[1],
      (island.origin[1] + (cell >> 4)) * 65_536 + 0x80_00
    ]);
  }
  /// Each cell the surface reader ran for, with whether it started a script.
  readonly surface: { cell: number; script: number | null }[] = [];
  spySurface(): void {
    const narrative = this.narrative;
    const read = narrative.surfaceTrigger.bind(narrative);
    narrative.surfaceTrigger = (rows, cell) => {
      const script = rows.find(r => r.cell === cell && r.region === 0xff);
      this.surface.push({ cell, script: script?.script ?? null });
      return read(rows, cell);
    };
  }
}

const fleet = (s: TourcraftSession) => s.snapshot.tourcraft!.buses!;
const centre = (s: TourcraftSession) =>
  (
    tourcraftPanelView(s.snapshot, content) as unknown as {
      readonly centre: { readonly lines?: readonly string[] };
    }
  ).centre.lines;

/// The New Game's BUS PASS to the head of the Carried Stack, and its panel open.
const openBusPass = (s: TourcraftSession) => {
  until(s, () => s.snapshot.reveal === 0);
  for (let n = 0; s.snapshot.tourcraft!.carry.stack[0] !== 103; n += 1) {
    expect(n).toBeLessThan(10);
    press(s, 'forward');
  }
  press(s, 'activate');
  s.advance(64 / 50);
};

/// One frame's intent towards `slot`: turn to face it, and walk while it is further off than
/// 400.
const steer = (s: TourcraftSession, slot: number) => {
  const target = bus(fleet(s), slot).position;
  const [x, , z] = s.snapshot.eye;
  const desired =
    (Math.atan2(target[0] - x, target[2] - z) * 1024) / (2 * Math.PI) - 512;
  const difference =
    ((((desired - s.snapshot.heading + 1536) % 1024) + 1024) % 1024) - 512;
  s.intent = {
    ...IDLE,
    turn: Math.abs(difference) > 8 ? Math.sign(difference) : 0,
    walk:
      Math.abs(difference) <= 16 &&
      Math.hypot(target[0] - x, target[2] - z) > 400
        ? 1
        : 0
  };
};

/// Turn towards `slot` and walk up to it until it is the selected candidate in reach.
const approach = (s: TourcraftSession, slot: number) => {
  for (let frame = 0; frame < 200; frame += 1) {
    const c = s.snapshot.candidate;
    if (c?.slot === slot && c.exponent <= 9) {
      break;
    }
    steer(s, slot);
    frames(s);
  }
  s.intent = IDLE;
};

/// Wait at BUS STATION for route 15's slot 16 to halt there, walk up to it and board.
const boardAtStation = (s: TourcraftSession) => {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    until(
      s,
      () =>
        bus(fleet(s), ROUTE_15).cell === BUS_STATION && fleet(s).counter === 35,
      6000
    );
    // The descent holds C at 31 a while; B's ten Service Passes must meet C at 30 or less, with the
    // bus the selected candidate in reach.
    until(s, () => fleet(s).counter <= 30, 200);
    approach(s, ROUTE_15);
    const c = s.snapshot.candidate;
    if (c?.slot !== ROUTE_15 || c.exponent > 9 || fleet(s).counter < 2) {
      continue;
    }
    press(s, 'board');
    until(s, () => s.snapshot.admission === 0, 20);
    if (fleet(s).ride.passenger === ROUTE_15) {
      return;
    }
  }
  throw new Error('route 15 never admitted the player');
};

const restore = (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return decodeTourcraftRecord(
    encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
    content
  );
};

const atStation = async () => {
  const s = await BusSession.create(content);
  frames(s);
  s.switchToBody('eris');
  s.standIn(CAPITAL_CITY, BUS_STATION);
  frames(s);
  expect(s.snapshot.cell).toBe(BUS_STATION);
  return s;
};

// Waiting for route 15 can take 6,000 simulated frames before boarding.
const testRide = (name: string, run: () => Promise<void>) =>
  test(name, run, 15_000);

describe('ERIS Capital City in the session', () => {
  testRide(
    'route 15 from BUS STATION: NEXT STOP, L while moving, set down at WILMOT AD AGENCY with cash unchanged, and script $88 fires on the way',
    async () => {
      const s = await atStation();
      openBusPass(s);
      expect(centre(s)).toEqual(['   BUS    ', '   PASS   ']);
      const cash = s.snapshot.cash;
      s.spySurface();
      boardAtStation(s);
      expect(s.aboard).toBe(true);
      expect(fleet(s).ride).toMatchObject({ fare: 0, stopRequest: false });
      expect(s.snapshot.cardDestination).toBe(WILMOT_AD_AGENCY);
      expect(centre(s)?.join('').trim()).toMatch(/^WILMOT\s+AD AGENCY$/);
      // A Save aboard loads (#1257).
      expect(
        (await TourcraftSession.create(content, restore(s).snapshot)).snapshot
      ).toEqual(s.snapshot);
      until(s, () => bus(fleet(s), ROUTE_15).cell === 0x99, 2000);
      until(s, () => fleet(s).counter === 0, 200);
      press(s, 'leave');
      expect(fleet(s).ride.stopRequest).toBe(true);
      expect(s.aboard).toBe(true);
      until(s, () => !s.aboard, 4000);
      expect(s.snapshot.cell).toBe(WILMOT_AD_AGENCY);
      expect(tourcraftWhere(s)).toBe('ERIS 9-14');
      expect(s.snapshot.cash).toBe(cash);
      expect(fleet(s).ride.stopRequest).toBe(true);
      expect(centre(s)).toEqual(['   BUS    ', '   PASS   ']);
      expect(s.surface).toContainEqual({ cell: 0xa9, script: 0x88 });
      // On foot again, with the Stop Request still set, a Save loads.
      expect(() => restore(s)).not.toThrow();
    }
  );

  testRide(
    'B with the BUS PASS closed admits, and no panel names a stop',
    async () => {
      const s = await atStation();
      boardAtStation(s);
      expect(s.aboard).toBe(true);
      expect(s.snapshot.cardDestination).toBe(0);
      expect(fleet(s).ride.nextStop).toBe(0);
    }
  );

  testRide(
    'the BUS PASS opened mid-ride names the next Bus Stop at the bus\u2019s next turn',
    async () => {
      const s = await atStation();
      boardAtStation(s);
      openBusPass(s);
      expect(s.snapshot.cardDestination).toBe(0);
      const index = bus(fleet(s), ROUTE_15).routeIndex;
      until(s, () => bus(fleet(s), ROUTE_15).routeIndex !== index, 2000);
      expect(s.snapshot.cardDestination).toBe(WILMOT_AD_AGENCY);
      expect(centre(s)?.join('').trim()).toMatch(/^WILMOT\s+AD AGENCY$/);
    }
  );

  test('a Save with B armed on a bus list loads', async () => {
    const s = await atStation();
    s.press('board');
    frames(s);
    expect(s.snapshot.admission).toBeGreaterThan(0);
    expect(
      (await TourcraftSession.create(content, restore(s).snapshot)).snapshot
    ).toEqual(s.snapshot);
  });
});

/// #1257: a Save at each point of a bus ride resumes to the uninterrupted run's set-down,
/// Session State for Session State.
testRide(
  'Save and Resume on route 15: during B\u2019s countdown, aboard with the next Bus Stop named, and with a Stop Request pending',
  async () => {
    const r = new Resumes(content, await atStation());
    const s = r.run;
    openBusPass(s);
    // B while route 15 is still out of reach (exponent 10) at its stop: the countdown runs
    // on while the player closes in, and admits at the first pass in reach.
    until(
      s,
      () =>
        bus(fleet(s), ROUTE_15).cell === BUS_STATION && fleet(s).counter === 35,
      6000
    );
    until(
      s,
      () => {
        steer(s, ROUTE_15);
        return (
          fleet(s).counter <= 30 &&
          s.snapshot.candidate?.slot === ROUTE_15 &&
          s.snapshot.candidate.exponent === 10
        );
      },
      100
    );
    s.press('board');
    steer(s, ROUTE_15);
    frames(s);
    expect(s.snapshot.admission).toBeGreaterThan(0);
    expect(s.aboard).toBe(false);
    // A Save holds no keys: release them, as resuming does.
    s.intent = IDLE;
    await r.save();
    r.play(x => {
      for (let n = 0; n < 20 && x.snapshot.admission !== 0; n += 1) {
        steer(x, ROUTE_15);
        frames(x);
      }
      x.intent = IDLE;
    });
    expect(fleet(s).ride.passenger).toBe(ROUTE_15);
    expect(s.snapshot.cardDestination).toBe(WILMOT_AD_AGENCY);
    await r.save();
    r.play(x => {
      until(x, () => bus(fleet(x), ROUTE_15).cell === 0x99, 2000);
      until(x, () => fleet(x).counter === 0, 200);
      press(x, 'leave');
    });
    expect(fleet(s).ride.stopRequest).toBe(true);
    expect(s.aboard).toBe(true);
    await r.save();
    r.play(x => {
      until(x, () => !x.aboard, 4000);
      frames(x, 5);
    });
    expect(s.snapshot.cell).toBe(WILMOT_AD_AGENCY);
    r.expectSame();
  }
);

testRide('a bus ride holding a taxi’s keys is refused by name', async () => {
  const s = await atStation();
  s.deliverEvents(() => true);
  const onFoot = structuredClone(s.captureResume());
  boardAtStation(s);
  s.deliverEvents(() => true);
  const aboard = structuredClone(s.captureResume());
  const refused = (from: DionResumeRecord, key: string, name: string) => {
    const candidate = structuredClone(from);
    saved(candidate, 'tourcraft', 'buses', 'ride')[key] = true;
    expect(() => readTourcraftResume(candidate, content)).toThrow(name);
  };
  expect(() => readTourcraftResume(aboard, content)).not.toThrow();
  refused(aboard, 'start', 'Start aboard a Bus');
  const charged = structuredClone(aboard);
  saved(charged, 'tourcraft', 'buses', 'ride')['fare'] = 0x1_11_11;
  expect(() => readTourcraftResume(charged, content)).toThrow(
    "Fare is not the ridden record's"
  );
  refused(onFoot, 'call', 'Taxi Call without a Taxi');
});
