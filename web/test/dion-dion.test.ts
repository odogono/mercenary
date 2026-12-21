import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import {
  captureDionParts,
  planDionFrame,
  type DionFrameWorld
} from '../src/dion/frame.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import type { PreferencesStore } from '../src/shell/preferences.ts';
import type { SavePersistence } from '../src/shell/saves.ts';
import {
  DION_CADENCE_SHIFT,
  DION_ROUTE,
  replayRoute
} from './dion-eris-route.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1163: playing on DION (`body-04`, offset 16: `BIRMINGHAM ISLAND` / group 2,
/// `DION NORTH` / group 27, `DION EAST` / group 28). #1161's recorded 13-input leg
/// from ERIS lands the EAGLE on DION 424 cells west of the original under ADR 0058;
/// all three islands bind with their passenger rows and 11 buses (9 + 1 + 1);
/// `TRANSPORTER a` (slot 72, `VERDANT PARTY HQ` `2:E3` Floor 2) works in the live
/// Transporter Ring; the three Chapter 8 Trading Posts (`BIL'S FARM MACHINERY` `2:E9`,
/// `COMPANY STORE` `27:25`, `COMPANY STORE` `27:52`) open keyless (`structure-013d42`)
/// and sell `EXPLOSIVE` 81 (`5,625.00`), `EXPLOSIVE` 75 (`2,700.00`) and `JULES TROPHY`
/// 129 (`37,500.00`) at their exact per-cell Buy/Sell rates; and DION's breathable
/// atmosphere, sky, 5-Body draw list (`$78B7`) and three island palettes match the
/// original in Authentic and Enhanced with zero gaps
/// (docs/research/mercenary-iii-dion-body-landing.md; the ledger
/// research/mercenary-iii-st/dion-body-landing-evidence.json).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const DION = 16;
const BIRMINGHAM_ISLAND = 2;
const DION_NORTH = 27;
const DION_EAST = 28;
const SUPERPERSON_SUIT = 1;
const DOOR_KEY_A = 31;
const TRANSPORTER_METIS = 67;
const TRANSPORTER_DION = 72;
const EXPLOSIVE_2 = 75;
const EXPLOSIVE_NORTH_BAR = 80;
const EXPLOSIVE_1 = 81;
const BRIEFCASE = 108;
const JULES_TROPHY = 129;
const TAXICARD = 104;

/// Raw world coordinates standing at local `(2100, 800)` outside each Chapter 8 Trading
/// Post's south doorway (`structure-013d42`, `scale = [2, 3]`, exterior region 17).
const BILS_FARM_MACHINERY_DOOR = [213_745_574, 87_065_076] as const;
const COMPANY_STORE_25_DOOR = [217_679_324, 90_473_248] as const;
const COMPANY_STORE_52_DOOR = [217_482_716, 90_669_856] as const;

class DionBodySession extends TourcraftSession {
  /// The bound frame world, as the planners read it.
  get world(): DionFrameWorld {
    return this.content.world as DionFrameWorld;
  }
  /// Stand at a raw-unit X/Z with a heading, through the session's own placement.
  standFor(x: number, z: number, heading: number): void {
    this.state = { ...this.state, heading };
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, this.state.eye[1], z]);
  }
  /// Move the craft to a raw-unit X/Z, as a pass between two frames would.
  moveCraft(x: number, z: number): void {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: { ...e, flight: { ...f, craft: { ...f.craft, x, z } } }
    };
  }
  /// Capture Enhanced parts for the current frame state.
  captureParts() {
    const [world, state] = (
      this as unknown as {
        frameInputs(): readonly [
          DionFrameWorld,
          Parameters<typeof captureDionParts>[1]
        ];
      }
    ).frameInputs();
    return captureDionParts(world, state);
  }
}

/// A Save through the codec, restored as a Load would.
const restore = async (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return DionBodySession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );
};

const buses = (s: TourcraftSession) =>
  s.snapshot.tourcraft!.buses!.buses.map(b => ({
    slot: b.slot,
    x: b.position[0],
    yaw: b.yaw,
    z: b.position[2]
  }));

test('the recorded route lands the EAGLE on DION, 424 cells west of the original, with DION EAST bound', async () => {
  const s = await TourcraftSession.create(content);
  const { boarded, landingFrame, landingSystem, trace } = DION_ROUTE;
  const aboard = (word: number) => (w: number, given: number) =>
    given >= boarded && w === word;
  let given = replayRoute(s, aboard(landingFrame), 0, DION_ROUTE);
  // `$5A15E`: the System position the original lands from, and the exact landing point
  // published at `landingFrame` (#1075), after leaving ERIS and clearing ATROPOS, CLOTHO and LACHESIS.
  const flight = s.snapshot.tourcraft!.flight!;
  expect(
    [flight.space.x, flight.space.y, flight.space.z].map(v => v | 0)
  ).toEqual([...landingSystem]);
  expect(s.snapshot.location).toBe(DION);
  expect(flight.mode).toBe('surface');
  expect(s.snapshot.tick).toBe(12_094);
  const [lx, ly, lz] = trace.get(landingFrame)!;
  expect(s.snapshot.eye).toEqual([(lx - DION_CADENCE_SHIFT) >>> 0, ly, lz]);
  expect(flight.priorPose).toEqual(s.snapshot.eye);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  for (let word = landingFrame + 1; word <= landingFrame + 5; word += 1) {
    given = replayRoute(s, aboard(word), given, DION_ROUTE);
    // DION turns 2,302 a tick: under ADR 0058 Dion is 3,018 ticks ahead, shifting X 424 cells
    // west (`$3DC` against `$584`) with Y and Z unchanged.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([(x - DION_CADENCE_SHIFT) >>> 0, y, z]);
  }
  expect(s.snapshot.location).toBe(DION);
  // At the original's `$584` (1,412) BIRMINGHAM ISLAND (origin 3,252) is nearest; shifting
  // 424 cells west to `$3DC` (988) crosses the antipode (1,236) on the 4096-cell torus, so
  // DION EAST (group 28, origin 3,316) is nearest and binds its 1 bus and 1 passenger row.
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(DION_EAST);
  const dionEast = content.islandServices.groups.get(DION_EAST)!;
  expect(dionEast.buses).toHaveLength(1);
  expect(dionEast.taxis).toEqual([]);
  expect(dionEast.passengers).toHaveLength(1);
  expect(s.snapshot.tourcraft!.buses!.group).toBe(DION_EAST);
  expect(s.snapshot.tourcraft!.buses!.buses).toHaveLength(1);
  expect(tourcraftWhere(s)).toMatch(/^DION .* · EAGLE$/);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

/// #1291: Mercenary III keeps its Selected Island (`$6F52`) while the island-local cell stays in
/// that record's extent box (`$571F4..$57202`), searching (`$57544`) only once it leaves. On
/// BIRMINGHAM ISLAND's east coast the nearest origin is DION EAST's, so the island held there,
/// and with it the Land/Sea Answer and the bound workspace, depends on the path the craft took.
/// The paths and the original's answers are the Hatari probe's
/// (research/mercenary-iii-st/dion-island-selection-path-evidence.json, run
/// `island-selection-002`): `answer` on the frame after the move, `settled` two frames later.
/// On a frame whose step switches island, `answer` still reads the cell measured from the old
/// island's origin (#1295).
interface SelectionStep {
  readonly answer: 'core' | 'land' | 'sea';
  readonly role: string;
  readonly settled: {
    readonly answer: 'core' | 'land' | 'sea';
    readonly body: readonly [number, number];
    readonly group6FDE: number;
  };
}
const selectionPaths = (
  JSON.parse(
    readFileSync(
      new URL(
        '../../research/mercenary-iii-st/dion-island-selection-path-evidence.json',
        import.meta.url
      ),
      'utf8'
    )
  ) as {
    observations: readonly {
      readonly id: string;
      readonly path: readonly SelectionStep[];
    }[];
  }
).observations;
const LAND_SEA = { core: 0, land: 1, sea: 0xff_ff } as const;

const landedOnDion = async () => {
  const s = await DionBodySession.create(content);
  const { boarded, landingFrame } = DION_ROUTE;
  replayRoute(
    s,
    (w, given) => given >= boarded && w === landingFrame,
    0,
    DION_ROUTE
  );
  expect(s.snapshot.tourcraft!.flight!.mode).toBe('surface');
  return s;
};

test.each(selectionPaths.map(o => [o.id, o.path] as const))(
  'the craft holds the Selected Island the original held along %s (#1291)',
  async (_, path) => {
    const s = await landedOnDion();
    for (const step of path) {
      const [x, z] = step.settled.body;
      s.moveCraft(Math.round(x * 65_536), Math.round(z * 65_536));
      frames(s);
      expect([
        step.role,
        s.snapshot.tourcraft!.owners['craft']!['landBits']
      ]).toEqual([step.role, LAND_SEA[step.answer]]);
      // The original's craft held still between the two frames; the port's drifts, so it is
      // set back.
      s.moveCraft(Math.round(x * 65_536), Math.round(z * 65_536));
      frames(s);
      const owners = s.snapshot.tourcraft!.owners;
      expect([
        step.role,
        owners['location']!['group'],
        owners['craft']!['landBits']
      ]).toEqual([
        step.role,
        step.settled.group6FDE,
        LAND_SEA[step.settled.answer]
      ]);
      expect(s.world.metisGroup).toBe(step.settled.group6FDE);
      // Both renderers classify the coast by it: the Authentic `drawCoast` reads the frame
      // state's, and the Enhanced ground the scene's.
      const frame = s.expandedFrameState();
      expect(frame.selectedIsland).toBe(s.snapshot.tourcraft!.selectedIsland);
      const coast = s.world.coast!.islands;
      const scene = dionEnhancedScene(s.world, frame);
      expect(scene.selectedIsland).toBeDefined();
      expect(scene.selectedIsland).toBe(
        scene.surface.islands[
          coast.findIndex(i => i.id === frame.selectedIsland)
        ]
      );
    }
    // The Save carries it, as the original's Load restores `$6F52` without searching.
    const resumed = await restore(s);
    expect(resumed.snapshot).toEqual(s.snapshot);
    frames(s);
    frames(resumed);
    expect(resumed.snapshot).toEqual(s.snapshot);
  }
);

test('all three DION islands, their buses and passengers, console switch, and TRANSPORTER a (72) bind cleanly', async () => {
  const s = await DionBodySession.create(content);
  frames(s);
  const host: DionConsoleHost = {
    persistence: {
      disarm: () => undefined,
      load: () => ({ kind: 'done' }),
      save: () => ({ kind: 'done' })
    } as unknown as SavePersistence,
    preferences: {
      update: () => undefined
    } as unknown as PreferencesStore,
    session: () => s,
    typeface: () => undefined
  };
  const run = (line: string) =>
    executeDionConsoleCommand(parseDionConsoleCommand(line)!, host);

  // Console `switch dion` lands at ARRIVALS (frame 1951, cell `$584/$EF8`, group 2 BIRMINGHAM ISLAND).
  expect(run('switch dion')).toEqual(['switched to DION', 'DION 0-0']);
  expect(s.snapshot.location).toBe(DION);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
    BIRMINGHAM_ISLAND
  );
  expect(s.snapshot.eye).toEqual([92_536_832, 63, 251_133_952]);
  expect(s.snapshot.heading).toBe(1137);
  expect(tourcraftWhere(s)).toBe('DION 0-0');

  // Verify each of DION's three islands binds its buses (model 319) and passenger rows,
  // and that moving buses advance and survive Save/Resume identically.
  const verifyIslandServices = async (
    group: number,
    expectedBuses: number,
    expectedPassengers: number
  ) => {
    expect(s.snapshot.location).toBe(DION);
    expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(group);
    const service = content.islandServices.groups.get(group)!;
    expect(service.buses).toHaveLength(expectedBuses);
    expect(service.taxis).toEqual([]);
    expect(service.passengers).toHaveLength(expectedPassengers);
    expect(s.snapshot.tourcraft!.buses!.group).toBe(group);
    expect(s.snapshot.tourcraft!.buses!.buses).toHaveLength(expectedBuses);
    const residents = new Map(
      s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
    );
    for (const bus of service.buses) {
      expect(residents.get(bus.slot)).toMatchObject({
        bodyOffset: DION,
        model: 319
      });
      expect(residents.get(bus.slot)!.position[1]).toBe(25);
    }
    for (const row of service.passengers) {
      expect(residents.get(row.slot)).toMatchObject({
        bodyOffset: DION,
        cell: row.cell
      });
    }
    const before = buses(s);
    frames(s, 40);
    expect(buses(s)).not.toEqual(before);
    const resumed = await restore(s);
    expect(resumed.snapshot).toEqual(s.snapshot);
    frames(s, 40);
    frames(resumed, 40);
    expect(resumed.snapshot).toEqual(s.snapshot);
  };

  // BIRMINGHAM ISLAND (group 2): 9 buses, 2 passenger rows.
  await verifyIslandServices(BIRMINGHAM_ISLAND, 9, 2);

  // DION NORTH (group 27): 1 bus, 1 passenger row.
  expect(run(`goto object ${EXPLOSIVE_2}`)).toEqual([
    `moved to object ${EXPLOSIVE_2} on DION`
  ]);
  expect(s.snapshot.cell).toBe(0x25);
  expect(tourcraftWhere(s)).toBe('DION 5-2');
  await verifyIslandServices(DION_NORTH, 1, 1);

  // DION EAST (group 28): origin (3316, 1298); 1 bus, 1 passenger row.
  s.standFor(3316 << 16, 1298 << 16, 0);
  frames(s);
  await verifyIslandServices(DION_EAST, 1, 1);

  // TRANSPORTER a (slot 72, VERDANT PARTY HQ 2:E3 Floor 2) in the live Transporter Ring.
  expect(s.placeAtObject(TRANSPORTER_METIS).kind).toBe('placed');
  expect(s.inTransporter).toBe(true);
  expect(s.transporterKey(8)).toEqual({ kind: 'hop', slot: TRANSPORTER_DION });
  expect(s.snapshot.location).toBe(DION);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
    BIRMINGHAM_ISLAND
  );
  expect(s.snapshot.cell).toBe(0xe3);
  expect(s.snapshot.tourcraft!.lift.floor).toBe(2);
  expect(s.snapshot.eye[1]).toBe(300 + 63);
  expect(s.inTransporter).toBe(true);
  expect(tourcraftWhere(s)).toBe('DION 3-14');
  // Hopping back from DION's TRANSPORTER a (72) to METIS (digit 3 -> slot 67) works too.
  expect(s.transporterKey(3)).toEqual({ kind: 'hop', slot: TRANSPORTER_METIS });
  expect(s.snapshot.location).toBe(60);
  expect(s.inTransporter).toBe(true);
});

test('Chapter 8 Trading Posts open keyless and sell EXPLOSIVE 81, EXPLOSIVE 75 and JULES TROPHY 129 at exact rates', async () => {
  const s = await DionBodySession.create(content);
  frames(s);
  expect(s.switchToBody('dion')).toEqual({
    body: 'DION',
    kind: 'switched'
  });

  // Walk from outside each Chapter 8 Trading Post's keyless south doorway (`structure-013d42`,
  // attachment `$254` = 596, exterior region 17) through the hall (region 2) and inner doorway
  // into the trading room (region 9) by movement input alone, then purchase via natural Take:
  // - EXPLOSIVE 81 (`2:E9`, Buy 25 / Sell 15 -> `5,625.00`),
  // - EXPLOSIVE 75 (`27:25`, Buy 12 / Sell 3 -> `2,700.00`),
  // - JULES TROPHY 129 (`27:52`, Buy 15 / Sell 3 -> `37,500.00`).
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(DOOR_KEY_A);
  const walkTo = (tx: number, tz: number) => {
    for (let i = 0; i < 200; i += 1) {
      const [x, , z] = s.snapshot.eye;
      const dx = tx - x;
      const dz = tz - z;
      if (Math.hypot(dx, dz) < 30) {
        break;
      }
      const desired =
        Math.round((Math.atan2(-dx, -dz) / (2 * Math.PI)) * 1024) & 1023;
      const diff = ((desired - s.snapshot.heading + 512) & 1023) - 512;
      s.intent =
        Math.abs(diff) > 20
          ? { ...IDLE, turn: diff > 0 ? 1 : -1 }
          : { ...IDLE, walk: 1 };
      frames(s, 1);
    }
    s.intent = IDLE;
    frames(s);
  };
  for (const [door, slot, cell, where, buyPrice, sellTaxicard] of [
    [
      BILS_FARM_MACHINERY_DOOR,
      EXPLOSIVE_1,
      0xe9,
      'DION 9-14',
      '000000562500',
      '000000000075'
    ],
    [
      COMPANY_STORE_25_DOOR,
      EXPLOSIVE_2,
      0x25,
      'DION 5-2',
      '000000270000',
      '000000000015'
    ],
    [
      COMPANY_STORE_52_DOOR,
      JULES_TROPHY,
      0x52,
      'DION 2-5',
      '000003750000',
      '000000000015'
    ]
  ] as const) {
    const ox = door[0] - 2100;
    const oz = door[1] - 800;
    s.standFor(door[0], door[1], 512);
    expect(s.snapshot.cell).toBe(cell);
    expect(s.snapshot.region).toBe(17);
    expect(tourcraftWhere(s)).toBe(where);
    walkTo(ox + 2100, oz + 1250);
    expect(s.snapshot.cell).toBe(cell);
    expect(s.snapshot.region).toBe(2);
    expect(tourcraftWhere(s)).toBe(where);
    for (const [lx, lz] of [
      [1700, 1250],
      [1700, 2100],
      [2700, 2100],
      [2700, 1300]
    ] as const) {
      walkTo(ox + lx, oz + lz);
    }
    expect(s.snapshot.cell).toBe(cell);
    expect(s.snapshot.region).toBe(9);
    expect(tourcraftWhere(s)).toBe(where);
    const before = s.snapshot.tourcraft!.residents.find(r => r.slot === slot)!;
    expect(before).toMatchObject({
      association: 9,
      bodyOffset: DION,
      cell,
      state: 0x05
    });
    expect(s.snapshot.tourcraft!.pawn).toEqual({
      previous: slot,
      price: buyPrice,
      slot
    });
    const cashBefore = BigInt(s.snapshot.cash);
    s.drainNotes();
    press(s, 'take');
    frames(s, 40);
    expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(slot);
    expect(
      s.snapshot.tourcraft!.residents.find(r => r.slot === slot)
    ).toMatchObject({
      bodyOffset: 120,
      state: 0x85
    });
    expect(BigInt(s.snapshot.cash)).toBe(cashBefore - BigInt(buyPrice));
    expect(s.drainNotes()).toEqual([]);

    // Rotate the Carried Stack to TAXICARD (base 5.00) on the empty counter to confirm
    // the Trading Post's exact Sell Rate (`15` at `2:E9`, `3` at `27:25` and `27:52`).
    for (
      let step = 0;
      step < 8 && s.snapshot.tourcraft!.carry.stack[0] !== TAXICARD;
      step += 1
    ) {
      press(s, 'forward');
      frames(s, 3);
    }
    expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(TAXICARD);
    expect(s.snapshot.tourcraft!.pawn.price).toBe(sellTaxicard);
    expect((await restore(s)).snapshot).toEqual(s.snapshot);
  }
});

test('placeAtObject reaches upper-Floor residents across all three DION islands from another Body', async () => {
  // Jumping from METIS directly to upper-Floor residents on BIRMINGHAM ISLAND (group 2)
  // and DION NORTH (group 27) must resolve Floor height from that island's workspace.
  for (const [slot, group, cell, floor] of [
    [TRANSPORTER_DION, BIRMINGHAM_ISLAND, 0xe3, 2],
    [BRIEFCASE, BIRMINGHAM_ISLAND, 0xe3, 8],
    [EXPLOSIVE_NORTH_BAR, DION_NORTH, 0x17, 10],
    [SUPERPERSON_SUIT, BIRMINGHAM_ISLAND, 0x09, 1]
  ] as const) {
    const s = await DionBodySession.create(content);
    frames(s);
    expect(s.placeAtObject(slot)).toMatchObject({
      body: 'DION',
      kind: 'placed',
      slot
    });
    expect(s.snapshot.location).toBe(DION);
    expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(group);
    expect(s.snapshot.cell).toBe(cell);
    expect(s.snapshot.tourcraft!.lift.floor).toBe(floor);
    if (slot === TRANSPORTER_DION) {
      expect(s.inTransporter).toBe(true);
    }
  }
  // DION EAST (group 28)'s four original residents sit on Floor 0, while cell `28:17` has
  // Floor 10; place a test resident on `28:17` Floor 10 so `placeAtObject` also exercises
  // the third workspace's upper-Floor height lookup from METIS.
  const east = await DionBodySession.create(content);
  frames(east);
  const eastResidents = east.snapshot.tourcraft!.residents.map(r =>
    r.slot === 188
      ? {
          ...r,
          association: 5,
          body: 10,
          bodyOffset: DION,
          cell: 0x17,
          group: DION_EAST,
          position: [
            ((3316 + 7) << 16) + 32_768,
            0,
            ((1298 + 1) << 16) + 32_768
          ] as readonly [number, number, number]
        }
      : r
  );
  (east as unknown as { state: typeof east.snapshot }).state = {
    ...east.snapshot,
    tourcraft: {
      ...east.snapshot.tourcraft!,
      residents: eastResidents
    }
  };
  expect(east.placeAtObject(188)).toMatchObject({
    body: 'DION',
    kind: 'placed',
    slot: 188
  });
  expect(east.snapshot.location).toBe(DION);
  expect(east.snapshot.tourcraft!.owners['location']!['group']).toBe(DION_EAST);
  expect(east.snapshot.cell).toBe(0x17);
  expect(east.snapshot.tourcraft!.lift.floor).toBe(10);
  expect(east.snapshot.eye[1]).toBeGreaterThan(63);
});

test('DION’s breathable atmosphere, sky, 5-Body draw list and three island palettes match in Authentic and Enhanced', async () => {
  const s = await DionBodySession.create(content);
  frames(s);
  expect(s.switchToBody('dion')).toEqual({
    body: 'DION',
    kind: 'switched'
  });
  frames(s);
  const dionBody = content.system.bodies.find(b => b.offset === DION)!;
  expect(dionBody.skyDay).toBe(1360);
  expect(dionBody.skyNight).toBe(272);
  expect(dionBody.colour & 0x7_77).toBe(0x0_55);
  expect(dionBody.flags).toEqual([255, 26, 25, 24]);
  expect(s.world.framePalette.land).toBe(0x0_55);

  const dionPlacement = content.promotion.bodyPlacements.find(
    b => b.offset === DION
  )!;
  expect(dionPlacement.islands.map(i => [i.group, i.landColour])).toEqual([
    [BIRMINGHAM_ISLAND, 0x0_30],
    [DION_NORTH, 0x0_40],
    [DION_EAST, 0x0_40]
  ]);
  // `$000078B7`: DIALIS (0), DAMOCLES (29), LACHESIS (7), CLOTHO (6), ATROPOS (5).
  expect(content.system.drawLists.get(DION)).toEqual([0, 29, 7, 6, 5]);

  // Over open sea, Authentic uses sea colour `$0055` and day/night sky `1360`/`272`.
  for (const [day, sky] of [
    [true, 1360],
    [false, 272]
  ] as const) {
    const state = { ...s.expandedFrameState(), day };
    const authentic = planDionFrame(s.world, state);
    expect(authentic.palette[8]).toBe(sky);
    expect(authentic.land).toBe(0x0_55);
  }

  const enhanced = dionEnhancedScene(s.world, s.expandedFrameState());
  expect(enhanced.surface.atmosphere).not.toBeNull();
  expect(enhanced.surface.baseColour).toBe('#00b6b6');
  expect(enhanced.surface.islands).toHaveLength(3);
  expect(enhanced.surface.islands.map(i => i.landColour)).toEqual([
    '#006d00',
    '#009200',
    '#009200'
  ]);
  expect([
    enhanced.surface.sky!.day.sourceColour,
    enhanced.surface.sky!.night.sourceColour
  ]).toEqual([1360, 272]);
  expect(enhanced.sky!.bodies.map(b => b.id)).toEqual([
    'body-00',
    'body-29',
    'body-07',
    'body-06',
    'body-05'
  ]);
  expect(enhanced.gaps).toEqual([]);

  // Standing outdoors on each of the three islands uses that island's land colour in
  // Authentic and draws with zero gaps in Enhanced (ADR 0082), including detail 69
  // (`ARTHUR'S COTTAGE` `28:15` on `DION EAST`) whose dead ROM records are skipped.
  for (const [x, z, heading, expectedGroup, expectedLand, hasBuildings] of [
    [
      BILS_FARM_MACHINERY_DOOR[0],
      BILS_FARM_MACHINERY_DOOR[1],
      512,
      BIRMINGHAM_ISLAND,
      0x0_30,
      true
    ],
    [
      COMPANY_STORE_25_DOOR[0],
      COMPANY_STORE_25_DOOR[1],
      512,
      DION_NORTH,
      0x0_40,
      true
    ],
    [
      ((3316 + 5) << 16) + 32_768,
      ((1298 + 1) << 16) + 32_768 - 2000,
      512,
      DION_EAST,
      0x0_40,
      false
    ]
  ] as const) {
    s.standFor(x, z, heading);
    frames(s);
    expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
      expectedGroup
    );
    const townAuthentic = s.planFrame();
    expect(townAuthentic.land).toBe(expectedLand);
    expect(townAuthentic.stats.gaps).toEqual([]);
    if (hasBuildings) {
      expect(townAuthentic.stats.polygons).toBeGreaterThan(0);
    }
    expect(s.enhancedScene().gaps).toEqual([]);
  }
});

test('captureDionParts skips malformed unreferenced detail records while preserving valid fallback detail (METIS 3:04 detail 56 record 17)', async () => {
  const s = await DionBodySession.create(content);
  frames(s);
  s.standFor(165_879_616, 69_893_394, 0);
  frames(s);
  expect(s.snapshot.cell).toBe(0x04);
  const parts = s.captureParts();
  expect(parts.structure?.detail.index).toBe(56);
  expect(parts.structure?.details.get(17)?.length).toBeGreaterThan(0);
  expect(s.enhancedScene().gaps).toEqual([]);
});
