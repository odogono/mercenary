import { describe, expect, test } from 'bun:test';

import {
  TAXI_WAIT,
  installBuses,
  servicePass,
  type DionBusService
} from '../src/dion/buses.ts';
import {
  executeDionConsoleCommand,
  parseDionConsoleCommand
} from '../src/dion/console.ts';
import type { DionResumeRecord } from '../src/dion/session.ts';
import type { TourcraftScriptState } from '../src/dion/tourcraftNarrative.ts';
import { readTourcraftResume } from '../src/dion/tourcraftRestore.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import {
  Resumes,
  dionBodyConsoleHost,
  frames,
  loadTestTourcraftContent,
  press,
  saved,
  until
} from './dion-journey.ts';

/// #1253, #1263: every taxi rides on the fleet engine, with its Fare, as the original's
/// do (docs/research/mercenary-iii-services-census.md, #1259).

const content = await loadTestTourcraftContent();

const VESTA = 56;
const POLITBURO_CITY = 5;
const GAEA = 32;
const CHALDEA = 15;
const TOLOSA_BASE = 23;
const LOGOS = 8;

class RideSession extends TourcraftSession {
  /// Stand in an island cell's centre through the session's own placement, which binds it.
  standIn(body: number, group: number, cell: number): void {
    const island = content.promotion.bodyPlacements
      .find(b => b.offset === body)!
      .islands.find(i => i.group === group)!;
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
  /// Step to a point on foot within the bound island, leaving its services as they are.
  stepTo(x: number, z: number): void {
    const eye = [x, this.state.eye[1], z] as const;
    const cell = this.cellAt(eye);
    this.state = {
      ...this.state,
      cell,
      eye,
      region: this.regionAtEye(cell, eye)
    };
  }
  setCash(cash: string): void {
    this.state = { ...this.state, cash };
  }
  /// Each script the narrative is asked to start from now on, with whether it started and
  /// whether the player was aboard.
  readonly starts: {
    aboard: boolean;
    cell: number;
    script: number;
    started: boolean;
  }[] = [];
  spyStarts(): void {
    const narrative = this.narrative;
    const start = narrative.start.bind(narrative);
    narrative.start = (script: number) => {
      const started = start(script);
      this.starts.push({
        aboard: this.aboard,
        cell: this.state.cell,
        script,
        started
      });
      return started;
    };
  }
  /// The ID messages the session asks for from now on, shown or not.
  readonly requested: number[] = [];
  spyMessages(): void {
    const narrative = this.narrative;
    const idMessage = narrative.idMessage.bind(narrative);
    narrative.idMessage = (id: number) => {
      this.requested.push(id);
      return idMessage(id);
    };
  }
}

const fleet = (s: TourcraftSession): DionBusService =>
  s.snapshot.tourcraft!.buses!;
const taxi = (s: TourcraftSession, slot: number) =>
  fleet(s).buses.find(b => b.slot === slot)!;
const cents = BigInt;

const switchTo = (s: TourcraftSession, body: string) =>
  executeDionConsoleCommand(
    parseDionConsoleCommand(`switch ${body}`)!,
    dionBodyConsoleHost(s)
  );

/// The TAXICARD at the head and its panel shown, as a New Game carries it.
const showCard = (s: TourcraftSession) => {
  until(s, () => s.snapshot.reveal === 0);
  press(s, 'activate');
  s.advance(64 / 50);
};

/// Turn towards `slot` and walk up to it until it is the selected candidate in reach
/// (`$519C4`).
const approach = (s: TourcraftSession, slot: number) => {
  for (let frame = 0; frame < 600; frame += 1) {
    const c = s.snapshot.candidate;
    if (c?.slot === slot && c.exponent <= 9) {
      break;
    }
    const target = taxi(s, slot).position;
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
        Math.hypot(target[0] - x, target[2] - z) > 160
          ? 1
          : 0
    };
    frames(s);
  }
  s.intent = IDLE;
  expect(s.snapshot.candidate?.slot).toBe(slot);
};

const restore = (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return decodeTourcraftRecord(
    encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
    content
  );
};

/// Each pass of a bound list as the session runs it, with the player's cell held fixed.
const passes = function* (
  start: DionBusService,
  cell: () => number,
  count: number
) {
  const origin = [0, 0] as const;
  let service = start;
  for (let n = 0; n < count; n += 1) {
    service = servicePass(content, service, cell(), origin).service;
    yield service;
  }
};
const install = (group: number) => installBuses(content, group, [0, 0]);
const called = (service: DionBusService): DionBusService => ({
  ...service,
  ride: { ...service.ride, call: true }
});
const inCell = (service: DionBusService, cell: number) =>
  service.buses.filter(b => b.cell === cell).map(b => b.slot);

describe('a Taxi Call', () => {
  test('without a call the fleet never stops for a player on foot', () => {
    for (const service of passes(install(TOLOSA_BASE), () => 0x01, 3000)) {
      expect(service.counter).not.toBe(TAXI_WAIT);
    }
  });

  test('a call from a route cell stops the taxi there', () => {
    let stopped: DionBusService | null = null;
    for (const service of passes(
      called(install(TOLOSA_BASE)),
      () => 0x13,
      3000
    )) {
      if (service.counter === TAXI_WAIT) {
        stopped = service;
        break;
      }
    }
    expect(stopped).not.toBeNull();
    expect(inCell(stopped!, 0x13)).toEqual([16]);
    expect(stopped!.ride.call).toBe(true);
  });

  test('a call from off the route stops only once the player is in a route cell', () => {
    let cell = 0x00;
    let n = 0;
    let stoppedAt = -1;
    for (const service of passes(
      called(install(TOLOSA_BASE)),
      () => cell,
      4000
    )) {
      n += 1;
      if (n === 2000) {
        cell = 0x01;
      }
      if (service.counter === TAXI_WAIT) {
        stoppedAt = n;
        expect(inCell(service, 0x01)).toEqual([16]);
        break;
      }
    }
    expect(stoppedAt).toBeGreaterThan(2000);
  });

  test('any of slots 16 to 20 answers, and the whole fleet halts at once', () => {
    // CHALDEA's fleet: a call from (3,4), which slots 18..20 and 21..25 pass.
    const answered = new Set<number>();
    let quiet = 0;
    let service = called(install(CHALDEA));
    for (let round = 0; round < 40; round += 1) {
      let stop: DionBusService | null = null;
      for (const next of passes(service, () => 0x43, 4000)) {
        const inside = inCell(next, 0x43);
        if (next.counter === 0 && inside.some(slot => slot > 20)) {
          quiet += inside.every(slot => slot > 20) ? 1 : 0;
        }
        if (next.counter === TAXI_WAIT) {
          stop = next;
          break;
        }
      }
      expect(stop).not.toBeNull();
      const callers = inCell(stop!, 0x43).filter(slot => slot <= 20);
      expect(callers.length).toBeGreaterThan(0);
      callers.forEach(slot => answered.add(slot));
      // Halted together: one more pass moves no taxi.
      const after = servicePass(content, stop!, 0x43, [0, 0]).service;
      expect(after.buses.map(b => b.position)).toEqual(
        stop!.buses.map(b => b.position)
      );
      // Lift the call, let the fleet drive on, and call again.
      service = stop!;
      for (const next of passes(
        { ...stop!, ride: { ...stop!.ride, call: false } },
        () => 0x43,
        400
      )) {
        service = next;
      }
      service = called(service);
    }
    expect([...answered].some(slot => slot >= 18)).toBe(true);
    // A slot 21..25 taxi alone in the player's cell never stopped the fleet.
    expect(quiet).toBeGreaterThan(0);
  });
});

describe('TOLOSA ENTERPRISE BASE', () => {
  test('from the TOURCRAFT arrival, the free taxi rides to P C BIL HQ BUILDING by points 1 to 6', () => {
    const s = new RideSession(content);
    frames(s);
    expect(switchTo(s, 'tolosa')[0]).toBe('switched to TOLOSA');
    expect(s.snapshot.cell).toBe(0x01);
    showCard(s);
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 3000);
    expect(taxi(s, 16).cell).toBe(0x01);
    approach(s, 16);
    const cash = s.snapshot.cash;
    s.spyMessages();
    press(s, 'board');
    expect(fleet(s).ride).toMatchObject({ fare: 0, passenger: 16 });
    // "WELCOME - PLEASE SELECT YOUR DESTINATION", METIS's greeting too.
    expect(s.requested).toEqual([0x28]);
    for (const action of ['plus', 'plus', 'minus'] as const) {
      press(s, action);
      expect(fleet(s).ride.destination).toBe(0x12);
    }
    // A Start while another script runs is dropped (`$55A1A`): let the arrival's finish.
    until(s, () => !s.snapshot.narrative.flags[6], 5000);
    s.spyStarts();
    press(s, 'star');
    // The first trip's Driver Script, once only (#1262).
    expect(s.starts).toEqual([
      { aboard: true, cell: 0x01, script: 0x35, started: true }
    ]);
    const points: number[] = [];
    until(
      s,
      () => {
        const index = taxi(s, 16).routeIndex;
        if (points.at(-1) !== index) {
          points.push(index);
        }
        return (
          fleet(s).ride.destination === 0 && fleet(s).counter === TAXI_WAIT
        );
      },
      2000
    );
    expect(points).toEqual([0, 1, 2, 3, 4, 5, 6]);
    press(s, 'leave');
    expect(s.aboard).toBe(false);
    expect(s.snapshot.cell).toBe(0x12);
    expect(tourcraftWhere(s)).toBe('TOLOSA 2-1');
    expect(s.snapshot.cash).toBe(cash);
  });
});

describe('VESTA Politburo City', () => {
  test('a call from (7,4) halts all three taxis; slot 17 admits, eight destinations wrap, and the ride to ELECTION REGISTRAR exits on foot', () => {
    const s = new RideSession(content);
    frames(s);
    expect(switchTo(s, 'vesta')[0]).toBe('switched to VESTA');
    s.standIn(VESTA, POLITBURO_CITY, 0x47);
    frames(s);
    expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
      POLITBURO_CITY
    );
    expect(s.snapshot.cell).toBe(0x47);
    showCard(s);
    // Call as slot 17 comes round to its point 0, (7,4).
    // Slot 18 turns at (7,4) one point earlier, so the call waits until that turn's stop has
    // lapsed.
    until(
      s,
      () => taxi(s, 17).routeIndex === 31 && fleet(s).counter === 0,
      4000
    );
    press(s, 'star');
    expect(fleet(s).ride.call).toBe(true);
    until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    expect(taxi(s, 17).cell).toBe(0x47);
    const halted = fleet(s).buses.map(b => b.position);
    frames(s, 20);
    expect(fleet(s).buses.map(b => b.position)).toEqual(halted);
    // A Save with the call set loads (#1257).
    expect(new TourcraftSession(content, restore(s).snapshot).snapshot).toEqual(
      s.snapshot
    );

    approach(s, 17);
    press(s, 'board');
    const cash = s.snapshot.cash;
    const boardTick = s.snapshot.tick;
    expect(fleet(s).ride).toMatchObject({
      call: false,
      fare: 0x1_11_11,
      passenger: 17,
      start: false
    });
    expect(s.snapshot.narrative.message.text).toBe('WHERE TO GUV ?');
    // Eight labelled cells in slot 17's route order; `+` first selects the first.
    const order = [0x46, 0x45, 0x40, 0x04, 0x13, 0x73, 0x64, 0x37];
    const seen: number[] = [];
    for (let i = 0; i < 9; i += 1) {
      press(s, 'plus');
      seen.push(fleet(s).ride.destination);
    }
    expect(seen).toEqual([...order, order[0]!]);
    press(s, 'minus');
    expect(fleet(s).ride.destination).toBe(0x37);
    press(s, 'plus');
    press(s, 'plus');
    expect(fleet(s).ride.destination).toBe(0x45);
    expect(s.panelView().centre).toMatchObject({
      kind: 'card',
      lines: ['ELECTION  ', 'REGISTRAR ']
    });
    // A Start while another script runs is dropped (`$55A1A`): let the arrival's finish.
    until(s, () => !s.snapshot.narrative.flags[6], 5000);
    s.spyStarts();
    press(s, 'star');
    expect(fleet(s).ride.start).toBe(true);
    // Slot 17's Driver Script for any trip from here (#1262).
    expect(s.starts).toEqual([
      { aboard: true, cell: 0x47, script: 0x6d, started: true }
    ]);
    until(
      s,
      () => s.snapshot.narrative.message.text === "OK - WE'RE ON OUR WAY",
      20
    );
    s.spyMessages();
    until(
      s,
      () => fleet(s).ride.destination === 0 && fleet(s).counter === TAXI_WAIT,
      2000
    );
    expect(s.snapshot.cell).toBe(0x45);
    expect(taxi(s, 17).cell).toBe(0x45);
    // The arrival message is the first taxi to turn with the player at the destination:
    // slot 16's `$27` "OK - THIS IS IT", not the ridden slot 17's `$2F`, as the original
    // showed (read from code, observed once).
    expect(s.requested).toEqual([0x27]);
    // The Fare runs at the destination until L: 111.11 every tick aboard.
    frames(s, 5);
    const aboard = s.snapshot.tick - boardTick;
    expect(cents(cash) - cents(s.snapshot.cash)).toBe(11_111n * BigInt(aboard));
    press(s, 'leave');
    expect(fleet(s).ride).toMatchObject({
      fare: 0,
      passenger: 0,
      start: false
    });
    expect(s.aboard).toBe(false);
    const left = s.snapshot.cash;
    frames(s, 5);
    expect(s.snapshot.cash).toBe(left);
    // On foot: walking moves the player.
    const eye = s.snapshot.eye;
    s.intent = { ...IDLE, walk: 1 };
    frames(s, 3);
    s.intent = IDLE;
    expect(s.snapshot.eye).not.toEqual(eye);
    expect(new TourcraftSession(content, restore(s).snapshot).snapshot).toEqual(
      s.snapshot
    );
  });
});

/// On foot in CHALDEA METROPOLIS at (3,4), the TAXICARD shown.
const chaldea = () => {
  const s = new RideSession(content);
  frames(s);
  expect(switchTo(s, 'gaea')[0]).toBe('switched to GAEA');
  s.standIn(GAEA, CHALDEA, 0x43);
  frames(s);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(CHALDEA);
  showCard(s);
  return s;
};

describe('CHALDEA METROPOLIS', () => {
  test('slot 16 rides with a Fare of 211.51 a tick', () => {
    const s = chaldea();
    s.standIn(GAEA, CHALDEA, 0x70);
    frames(s);
    // Call as slot 16 comes round to its point 0, (0,7).
    until(
      s,
      () => taxi(s, 16).routeIndex === 95 && fleet(s).counter === 0,
      6000
    );
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    expect(taxi(s, 16).cell).toBe(0x70);
    approach(s, 16);
    press(s, 'board');
    const cash = s.snapshot.cash;
    const boardTick = s.snapshot.tick;
    expect(fleet(s).ride).toMatchObject({ fare: 0x2_11_51, passenger: 16 });
    expect(s.snapshot.narrative.message.text).toBe(
      'SELECT A DESTINATION NOW PLEASE'
    );
    press(s, 'plus');
    expect(fleet(s).ride.destination).not.toBe(0);
    press(s, 'star');
    frames(s, 40);
    expect(s.aboard).toBe(true);
    const aboard = s.snapshot.tick - boardTick;
    expect(cents(cash) - cents(s.snapshot.cash)).toBe(21_151n * BigInt(aboard));
  });

  test('slot 20 stops for a call and refuses B; slots 18 and 19 board with no destination', () => {
    const s = chaldea();
    // The call holds the fleet at its stop, whoever answered it.
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 4000);
    // Wherever slot 20 halted, stand 200 units from it and face it.
    const t20 = taxi(s, 20);
    s.stepTo(t20.position[0] + 200, t20.position[2]);
    approach(s, 20);
    press(s, 'board');
    frames(s, 12);
    expect(fleet(s).ride.passenger).toBe(0);
    expect(s.aboard).toBe(false);
    // Slot 18 or 19 admits, with an empty destination list: `+` and `*` do nothing.
    const t18 = taxi(s, 18);
    s.stepTo(t18.position[0] + 200, t18.position[2]);
    approach(s, 18);
    press(s, 'board');
    expect(fleet(s).ride).toMatchObject({ fare: 0x2_11_51, passenger: 18 });
    expect(s.snapshot.narrative.message.text).toBe('LOCKED');
    press(s, 'plus');
    press(s, 'star');
    expect(fleet(s).ride).toMatchObject({ destination: 0, start: false });
    const where = s.snapshot.eye;
    frames(s, 20);
    expect(s.snapshot.eye).toEqual(where);
    press(s, 'leave');
    expect(fleet(s).ride.passenger).toBe(0);
    expect(s.snapshot.eye).toEqual(where);
    expect(new TourcraftSession(content, restore(s).snapshot).snapshot).toEqual(
      s.snapshot
    );
  });

  test('slots 21 to 25 never stop for a call', () => {
    // Every stop the call brings has a taxi of slots 16..20 in the player's cell.
    let service = called(install(CHALDEA));
    for (let round = 0; round < 20; round += 1) {
      let stop: DionBusService | null = null;
      for (const next of passes(service, () => 0x13, 4000)) {
        if (next.counter === TAXI_WAIT) {
          stop = next;
          break;
        }
      }
      expect(inCell(stop!, 0x13).some(slot => slot <= 20)).toBe(true);
      service = stop!;
      for (const next of passes(
        { ...stop!, ride: { ...stop!.ride, call: false } },
        () => 0x13,
        300
      )) {
        service = next;
      }
      service = called(service);
    }
  });

  test('when the Fare would take the cash below zero the player is set down where the taxi is', () => {
    const s = chaldea();
    s.standIn(GAEA, CHALDEA, 0x70);
    frames(s);
    until(s, () => taxi(s, 16).routeIndex === 95, 6000);
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    approach(s, 16);
    press(s, 'board');
    press(s, 'plus');
    press(s, 'star');
    until(s, () => fleet(s).counter === 0 && taxi(s, 16).cell !== 0x70, 2000);
    frames(s, 10);
    // Enough for three ticks.
    s.setCash('000000063453');
    frames(s);
    expect(s.snapshot.cash).toBe('000000000000');
    expect(fleet(s).ride).toMatchObject({
      fare: 0,
      passenger: 0,
      start: false
    });
    expect(s.aboard).toBe(false);
    expect(s.snapshot.eye[1]).toBe(63);
    const where = taxi(s, 16).position;
    expect([s.snapshot.eye[0], s.snapshot.eye[2]]).toEqual([
      where[0],
      where[2]
    ]);
    expect(s.snapshot.cell).not.toBe(0x70);
    // On foot with a destination still chosen, as the original leaves `$6EBC`, a Save loads.
    expect(fleet(s).ride.destination).not.toBe(0);
    expect(new TourcraftSession(content, restore(s).snapshot).snapshot).toEqual(
      s.snapshot
    );
    // The fleet drives on without its passenger.
    frames(s, 10);
    expect(taxi(s, 16).position).not.toEqual(where);
  });

  test('set down past step 5 of the driver turning their head, a Save on foot loads', () => {
    // #1262: `$59` and the robot chatter install the driver's sequence `$0440`, eight
    // steps long, which keeps running after the player is set down.
    const s = chaldea();
    s.standIn(GAEA, CHALDEA, 0x70);
    frames(s);
    until(s, () => taxi(s, 16).routeIndex === 95, 6000);
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    approach(s, 16);
    press(s, 'board');
    press(s, 'plus');
    press(s, 'star');
    until(
      s,
      () =>
        s.snapshot.driver.selector === 0x4_40 && s.snapshot.driver.index > 5,
      6000
    );
    s.setCash('000000000000');
    frames(s);
    expect(s.aboard).toBe(false);
    expect(s.snapshot.driver.index).toBeGreaterThan(5);
    expect(new TourcraftSession(content, restore(s).snapshot).snapshot).toEqual(
      s.snapshot
    );
  });
});

describe('a Location Trigger aboard a taxi', () => {
  // #1268: the surface reader runs at each cell a taxi carries the player into, as on a bus
  // (docs/research/mercenary-iii-taxi-location-triggers.md). CHALDEA's `$89` at (7,7) is
  // the observed case but stays gated (#1131); LOGOS's (2,3) row starts `$8A`, admitted.
  test('LOGOS slot 16 to (2,5) starts script $8A at (2,3) with the player aboard', () => {
    const s = new RideSession(content);
    frames(s);
    expect(switchTo(s, 'logos')[0]).toBe('switched to LOGOS');
    expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(LOGOS);
    const row = content.locationTriggers
      .get(LOGOS)!
      .find(r => r.cell === 0x32 && r.region === 0xff);
    expect(row?.script).toBe(0x8a);
    showCard(s);
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 3000);
    approach(s, 16);
    press(s, 'board');
    expect(fleet(s).ride.passenger).toBe(16);
    for (let n = 0; n < 5; n += 1) {
      press(s, 'plus');
    }
    expect(fleet(s).ride.destination).toBe(0x52);
    s.spyStarts();
    press(s, 'star');
    until(
      s,
      () => fleet(s).ride.destination === 0 && fleet(s).counter === TAXI_WAIT,
      2000
    );
    expect(s.aboard).toBe(true);
    expect(s.snapshot.cell).toBe(0x52);
    // Start from (6,0) first plays the LOGOS driver's once-only `$38` (#1262).
    expect(s.starts).toEqual([
      { aboard: true, cell: 0x06, script: 0x38, started: true },
      { aboard: true, cell: 0x32, script: 0x8a, started: true }
    ]);
  });
});

const ride = (v: DionResumeRecord) => saved(v, 'tourcraft', 'buses', 'ride');
const timed = (s: TourcraftSession) =>
  (s.snapshot.narrative as TourcraftScriptState).timedTarget;

/// #1257: a Save at each point of a taxi ride resumes to the uninterrupted run's on-foot
/// endpoint, Session State for Session State.
describe('Save and Resume aboard a taxi', () => {
  test('VESTA slot 17: at the call’s dwell, after boarding and mid-ride with the Fare charged', () => {
    const r = new Resumes(content, new RideSession(content));
    r.play(s => {
      frames(s);
      switchTo(s, 'vesta');
      s.standIn(VESTA, POLITBURO_CITY, 0x47);
      frames(s);
      showCard(s);
      until(
        s,
        () => taxi(s, 17).routeIndex === 31 && fleet(s).counter === 0,
        4000
      );
      press(s, 'star');
      until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    });
    expect(fleet(r.run).ride.call).toBe(true);
    r.save();
    r.play(s => {
      approach(s, 17);
      press(s, 'board');
    });
    expect(fleet(r.run).ride).toMatchObject({ fare: 0x1_11_11, passenger: 17 });
    r.save();
    r.play(s => {
      press(s, 'plus');
      press(s, 'plus');
      until(s, () => !s.snapshot.narrative.flags[6], 5000);
      press(s, 'star');
      frames(s, 40);
    });
    const cash = r.run.snapshot.cash;
    frames(r.run);
    expect(r.run.snapshot.cash).not.toBe(cash);
    expect(r.run.aboard).toBe(true);
    expect(fleet(r.run).ride.start).toBe(true);
    r.save();
    r.play(s => {
      until(
        s,
        () => fleet(s).ride.destination === 0 && fleet(s).counter === TAXI_WAIT,
        3000
      );
      frames(s, 5);
    });
    // Arrived: the destination is cleared, and the TAXICARD keeps the cell until L.
    expect(fleet(r.run).ride.destination).toBe(0);
    expect(r.run.snapshot.cardDestination).toBe(0x45);
    r.save();
    r.play(s => {
      press(s, 'leave');
      frames(s, 5);
    });
    expect(r.run.aboard).toBe(false);
    expect(r.run.snapshot.cell).toBe(0x45);
    r.expectSame();
  });

  test('CHALDEA slot 16: mid-ride with the robot chatter\u2019s timed continuation pending', () => {
    const arrived = (s: TourcraftSession) =>
      fleet(s).ride.destination === 0 && fleet(s).counter === TAXI_WAIT;
    const r = new Resumes(content, chaldea());
    // Ride (0,7) to (8,8), then on from there to VESTA LINK SPACEPORT (0,7), whose Start
    // plays the robot chatter on its ring (#1262).
    r.play(s => {
      s.standIn(GAEA, CHALDEA, 0x70);
      frames(s);
      until(s, () => taxi(s, 16).routeIndex === 95, 6000);
      press(s, 'star');
      until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
      approach(s, 16);
      press(s, 'board');
      press(s, 'plus');
      press(s, 'star');
      until(s, () => arrived(s), 2000);
      until(s, () => !s.snapshot.narrative.flags[6], 5000);
      for (let k = 0; k < 20 && fleet(s).ride.destination !== 0x70; k += 1) {
        press(s, 'plus');
      }
      press(s, 'star');
      // Past the first ring line, with the next one armed.
      until(
        s,
        () => s.snapshot.narrative.message.text === "I'M ASSURED IT'S THIS WAY",
        400
      );
      until(s, () => timed(s) !== null, 200);
    });
    expect(r.run.aboard).toBe(true);
    expect(fleet(r.run).ride.fare).toBe(0x2_11_51);
    expect(timed(r.run)).not.toBeNull();
    r.save();
    // CHALDEA's list holds taxis past slot 19, and B admits only those below 20.
    r.run.deliverEvents(() => true);
    const unboardable = structuredClone(r.run.captureResume());
    ride(unboardable)['passenger'] = 20;
    expect(() => readTourcraftResume(unboardable, content)).toThrow(
      'Passenger outside the bound list'
    );
    r.play(s => {
      until(s, () => arrived(s), 6000);
      press(s, 'leave');
      frames(s, 5);
    });
    expect(r.run.aboard).toBe(false);
    expect(r.run.snapshot.cell).toBe(0x70);
    r.expectSame();
  }, 30_000);

  test('a ride whose fields disagree is refused by name', () => {
    const s = new RideSession(content);
    frames(s);
    switchTo(s, 'vesta');
    s.standIn(VESTA, POLITBURO_CITY, 0x47);
    frames(s);
    showCard(s);
    until(
      s,
      () => taxi(s, 17).routeIndex === 31 && fleet(s).counter === 0,
      4000
    );
    const capture = () => {
      s.deliverEvents(() => true);
      return structuredClone(s.captureResume());
    };
    press(s, 'star');
    until(s, () => fleet(s).counter === TAXI_WAIT, 2000);
    const called = capture();
    approach(s, 17);
    press(s, 'board');
    const boarded = capture();
    press(s, 'plus');
    press(s, 'plus');
    expect(fleet(s).ride.destination).toBe(0x45);
    expect(s.snapshot.cardDestination).toBe(0x45);
    const chosen = capture();
    const refused = (
      from: DionResumeRecord,
      edit: (record: DionResumeRecord) => void,
      name: string
    ) => {
      const candidate = structuredClone(from);
      edit(candidate);
      expect(() => readTourcraftResume(candidate, content)).toThrow(name);
    };
    for (const from of [called, boarded, chosen]) {
      expect(() => readTourcraftResume(from, content)).not.toThrow();
    }
    refused(
      called,
      v => (ride(v)['fare'] = 0x1_11_11),
      'Ride without a passenger'
    );
    refused(called, v => (ride(v)['start'] = true), 'Ride without a passenger');
    refused(
      chosen,
      v => (ride(v)['passenger'] = 30),
      'Passenger outside the bound list'
    );
    refused(
      chosen,
      v => (ride(v)['fare'] = 0x2_11_51),
      "Fare is not the ridden record's"
    );
    refused(chosen, v => (ride(v)['call'] = true), 'Taxi Call held aboard');
    refused(
      chosen,
      v => (ride(v)['stopRequest'] = true),
      'Stop Request aboard a Taxi'
    );
    // A TOURCRAFT record holds every taxi in its fleet; a D1 single taxi is no field of it
    // (#1263).
    refused(
      chosen,
      v => {
        (v.snapshot as unknown as Record<string, unknown>)['taxi'] = {};
      },
      'state: missing or unknown field'
    );
    refused(
      chosen,
      v => (saved(v, 'tourcraft')['armed'] = true),
      'Conflicting passenger custody'
    );
    refused(
      chosen,
      v => (ride(v)['destination'] = 0x47 + 0x80),
      'Destination off the ridden route'
    );
    refused(
      chosen,
      v => (ride(v)['cursor'] = 8),
      'Destination off the ridden route'
    );
    refused(
      boarded,
      v => (ride(v)['start'] = true),
      'Start without a destination'
    );
    refused(
      chosen,
      v => (saved(v)['cardDestination'] = 0x46),
      'Card names another destination'
    );
    // A cell no label names stays refused by the inherited decoder.
    refused(
      chosen,
      v => (saved(v)['cardDestination'] = 0xff),
      'unknown card destination'
    );
  });
});
