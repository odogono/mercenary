import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame, type DionFrameWorld } from '../src/dion/frame.ts';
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
  CLOTHO_CADENCE_SHIFT,
  CLOTHO_ROUTE,
  replayRoute
} from './dion-eris-route.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1136: playing on CLOTHO (`body-06`, offset 24, `CLOTHO NEW TOWN` / group 50). #1134's
/// recorded 19-input leg from ERIS lands the EAGLE on CLOTHO 1,036 cells west of the original
/// under ADR 0058; bus 16 circulates on route 13616; `PCB POWERGEN` (`50:11`) opens keyless to
/// a free Take of `EXPLOSIVE` 76; other CLOTHO residents follow existing rules; and `BIL
/// INDUSTRIES` (`50:01` Floor 0) leaves unexported Location Trigger script 140 (`$8C`) inert
/// (docs/research/mercenary-iii-clotho-body-landing.md; the ledger
/// research/mercenary-iii-st/clotho-body-landing-evidence.json).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const ledger = JSON.parse(
  readFileSync(
    new URL(
      '../../research/mercenary-iii-st/clotho-body-landing-evidence.json',
      import.meta.url
    ),
    'utf8'
  )
) as {
  readonly explosive: {
    readonly take: {
      readonly busTrace: readonly {
        readonly bus16: {
          readonly cell: string;
          readonly slot: number;
          readonly x: number;
          readonly y: number;
          readonly yaw: number;
          readonly z: number;
        };
        readonly frame: number;
        readonly inCell: string;
      }[];
    };
  };
};

const CLOTHO = 24;
const GROUP = 50;
const DOOR_KEY_A = 31;
const BLUE_BEACON_LOCATOR = 40;
const EXPLOSIVE_4 = 76;
const WALL_PHONE = 106;
const ELECTROMAGNET = 131;

class ClothoSession extends TourcraftSession {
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
}

/// A Save through the codec, restored as a Load would.
const restore = async (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return ClothoSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );
};

/// Take `slot` where it lies, stood there by the console's `goto object`.
const take = (s: ClothoSession, slot: number): void => {
  expect(s.placeAtObject(slot).kind).toBe('placed');
  press(s, 'take');
  frames(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(slot);
};

const bus16 = (s: TourcraftSession) => {
  const b = s.snapshot.tourcraft!.buses!.buses[0]!;
  return {
    cell: `$${b.cell.toString(16).toUpperCase().padStart(2, '0')}`,
    slot: b.slot,
    x: b.position[0],
    y: b.position[1],
    yaw: b.yaw,
    z: b.position[2]
  };
};

test('the recorded route lands the EAGLE on CLOTHO, 1,036 cells west of the original, with group 50 and bus 16 bound', async () => {
  const s = await TourcraftSession.create(content);
  const { boarded, landingFrame, landingSystem, trace } = CLOTHO_ROUTE;
  const aboard = (word: number) => (w: number, given: number) =>
    given >= boarded && w === word;
  let given = replayRoute(s, aboard(landingFrame), 0, CLOTHO_ROUTE);
  // `$5A15E`: the System position the original lands from, and the exact landing point
  // published at `landingFrame` (#1075), after leaving ERIS and clearing DION, ATROPOS and LACHESIS.
  const flight = s.snapshot.tourcraft!.flight!;
  expect(
    [flight.space.x, flight.space.y, flight.space.z].map(v => v | 0)
  ).toEqual([...landingSystem]);
  expect(s.snapshot.location).toBe(CLOTHO);
  expect(flight.mode).toBe('surface');
  expect(s.snapshot.tick).toBe(12_338);
  const [lx, ly, lz] = trace.get(landingFrame)!;
  expect(s.snapshot.eye).toEqual([(lx - CLOTHO_CADENCE_SHIFT) >>> 0, ly, lz]);
  expect(flight.priorPose).toEqual(s.snapshot.eye);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  for (let word = landingFrame + 1; word <= landingFrame + 3; word += 1) {
    given = replayRoute(s, aboard(word), given, CLOTHO_ROUTE);
    // CLOTHO turns 5,546 a tick: under ADR 0058 Dion is 3,057 ticks ahead, shifting X 1,036
    // cells west (`$8D0` against `$CDC`) with Y and Z unchanged.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([(x - CLOTHO_CADENCE_SHIFT) >>> 0, y, z]);
  }
  expect(s.snapshot.location).toBe(CLOTHO);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(GROUP);
  // Group 50 installs one bus (slot 16, route 13616, 28 waypoints), 0 taxis, 0 passengers.
  const service = content.islandServices.groups.get(GROUP)!;
  expect(
    service.buses.map(b => [b.slot, b.routeNumber, b.route.length])
  ).toEqual([[16, 13_616, 28]]);
  expect(service.taxis).toEqual([]);
  expect(service.passengers).toEqual([]);
  expect(s.snapshot.tourcraft!.buses!.group).toBe(GROUP);
  expect(s.snapshot.tourcraft!.buses!.buses.map(b => b.slot)).toEqual([16]);
  expect(
    s.snapshot.tourcraft!.residents.find(r => r.slot === 16)
  ).toMatchObject({
    bodyOffset: CLOTHO,
    model: 319
  });
  expect(tourcraftWhere(s)).toMatch(/^CLOTHO .* · EAGLE$/);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('CLOTHO NEW TOWN binds via console switch and goto, and bus 16 matches the original trace', async () => {
  const s = await ClothoSession.create(content);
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
  expect(run('switch clotho')).toEqual(['switched to CLOTHO', 'CLOTHO 0-0']);
  expect(s.snapshot.location).toBe(CLOTHO);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(GROUP);
  expect(s.snapshot.eye).toEqual([215_744_512, 63, 39_321_600]);
  expect(s.snapshot.heading).toBe(1167);
  expect(tourcraftWhere(s)).toMatch(/^CLOTHO /);
  expect(run(`goto object ${EXPLOSIVE_4}`)).toEqual([
    `moved to object ${EXPLOSIVE_4} on CLOTHO`
  ]);
  expect(s.snapshot.cell).toBe(0x11);
  // Match bus 16's live `busTrace` from `explosive-take` (18 captures).
  const [first, ...rest] = ledger.explosive.take.busTrace;
  let found = false;
  for (let i = 0; i < 60 && !found; i += 1) {
    found = Bun.deepEquals(bus16(s), first!.bus16);
    if (!found) {
      frames(s);
    }
  }
  expect(found).toBe(true);
  let at = first!.frame;
  for (const capture of rest) {
    frames(s, capture.frame - at);
    at = capture.frame;
    expect(bus16(s), `frame ${capture.frame}`).toEqual(capture.bus16);
    const inCell = `$${s.snapshot
      .tourcraft!.buses!.inCell.toString(16)
      .toUpperCase()
      .padStart(4, '0')}`;
    expect(inCell, `inCell at frame ${capture.frame}`).toBe(capture.inCell);
  }
  const resumed = await restore(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
  frames(s, 40);
  frames(resumed, 40);
  expect(resumed.snapshot).toEqual(s.snapshot);
});

test('walking south through PCB POWERGEN’s keyless door 596 enters indoor region 22, and EXPLOSIVE 76 is a free Take', async () => {
  const s = await ClothoSession.create(content);
  frames(s);
  expect(s.switchToBody('clotho')).toEqual({
    body: 'CLOTHO',
    kind: 'switched'
  });
  // Stand outside PCB POWERGEN's north doorway (local (-2295, 750), heading 0 / south),
  // holding no keys, as in `explosive.door` (`pcb-door`).
  const building = [158_764_200, 19_757_364] as const;
  s.standFor(building[0] - 2295, building[1] + 750, 0);
  expect(s.snapshot.cell).toBe(0x11);
  expect(s.snapshot.region).toBe(7);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(DOOR_KEY_A);
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 35);
  s.intent = IDLE;
  frames(s);
  expect(s.snapshot.cell).toBe(0x11);
  expect(s.snapshot.region).toBe(22);
  // Now stand at EXPLOSIVE 76 inside PCB POWERGEN and Take it (free Take, association 1).
  expect(s.placeAtObject(EXPLOSIVE_4).kind).toBe('placed');
  const before = s.snapshot.tourcraft!.residents.find(
    r => r.slot === EXPLOSIVE_4
  )!;
  expect(before).toMatchObject({
    association: 1,
    bodyOffset: CLOTHO,
    cell: 0x11,
    state: 0x05
  });
  const cashBefore = s.snapshot.cash;
  s.drainNotes();
  press(s, 'take');
  frames(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(EXPLOSIVE_4);
  expect(
    s.snapshot.tourcraft!.residents.find(r => r.slot === EXPLOSIVE_4)
  ).toMatchObject({
    bodyOffset: 120,
    state: 0x85
  });
  expect(s.snapshot.cash).toBe(cashBefore);
  expect(s.drainNotes()).toEqual([]);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('CLOTHO’s other residents work by existing rules, and BIL INDUSTRIES Floor 0 runs trigger 140', async () => {
  const s = await ClothoSession.create(content);
  frames(s);
  s.drainNotes();
  // Entering BIL INDUSTRIES (50:01 Floor 0) hits admitted Location Trigger script 140 ($8C):
  // while the opening narrative still holds flag 6, it queues script 140 cleanly instead of
  // logging an unported note.
  expect(s.placeAtObject(DOOR_KEY_A).kind).toBe('placed');
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 40);
  s.intent = IDLE;
  frames(s);
  expect(s.drainNotes()).not.toContain('location trigger script $8C');
  expect(s.snapshot.narrative.queued).toBe(140);
  // DOOR KEY A (31) is an ordinary Take.
  take(s, DOOR_KEY_A);
  // BLUE BEACON LOCR (40) on BIL INDUSTRIES Floor 4 enables BLUE beacon gate 5 (#1124/#1129).
  expect(s.expandedFrameState().beaconGates?.get(5)).toBe(false);
  take(s, BLUE_BEACON_LOCATOR);
  expect(s.expandedFrameState().beaconGates?.get(5)).toBe(true);
  // WALL PHONE (106) at ACTIVE MARKETING opens document 34 via head.json.
  take(s, WALL_PHONE);
  press(s, 'activate');
  frames(s, 5);
  expect(s.snapshot.tourcraft!.head.open).toMatchObject({ slot: WALL_PHONE });
  press(s, 'star');
  frames(s, 5);
  // ELECTROMAGNET (131) at AMPLIN ELECTONICS takes and opens cleanly.
  take(s, ELECTROMAGNET);
  s.drainNotes();
  press(s, 'activate');
  frames(s, 5);
  expect(s.snapshot.tourcraft!.head.open).toMatchObject({
    slot: ELECTROMAGNET
  });
  press(s, 'plus');
  frames(s, 5);
  expect(s.drainNotes()).toEqual([]);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('CLOTHO’s airless black sky, 5-Body sky draw list and presentation match the original in Authentic and Enhanced', async () => {
  const s = await ClothoSession.create(content);
  frames(s);
  expect(s.switchToBody('clotho')).toEqual({
    body: 'CLOTHO',
    kind: 'switched'
  });
  frames(s);
  const clothoBody = content.system.bodies.find(b => b.offset === CLOTHO)!;
  expect(clothoBody.skyDay).toBe(1);
  expect(clothoBody.skyNight).toBe(1);
  expect(clothoBody.colour & 0x7_77).toBe(0x3_22);
  expect(s.world.framePalette.land).toBe(0x3_22);
  const clothoPlacement = content.promotion.bodyPlacements.find(
    b => b.offset === CLOTHO
  )!;
  expect(clothoPlacement.islands[0]!.landColour).toBe(0x5_55);
  // `$000078C3`: DIALIS (0), DAMOCLES (29), LACHESIS (7), ATROPOS (5), DION (4).
  expect(content.system.drawLists.get(CLOTHO)).toEqual([0, 29, 7, 5, 4]);
  for (const day of [true, false]) {
    const state = { ...s.expandedFrameState(), day };
    const authentic = planDionFrame(s.world, state);
    expect(authentic.palette[8]).toBe(1);
    expect(authentic.land).toBe(0x3_22);
  }
  const enhanced = dionEnhancedScene(s.world, s.expandedFrameState());
  expect(enhanced.surface.atmosphere).toBeNull();
  expect(enhanced.surface.baseColour).toBe('#6d4949');
  expect(enhanced.surface.islands).toHaveLength(1);
  expect(enhanced.surface.islands[0]!.landColour).toBe('#b6b6b6');
  expect([
    enhanced.surface.sky!.day.sourceColour,
    enhanced.surface.sky!.night.sourceColour
  ]).toEqual([1, 1]);
  expect(enhanced.sky!.bodies.map(b => b.id)).toEqual([
    'body-00',
    'body-29',
    'body-07',
    'body-05',
    'body-04'
  ]);
  expect(enhanced.gaps).toEqual([]);
  // Standing outdoors in CLOTHO NEW TOWN uses the town land colour `$0555` in Authentic
  // and draws with no gaps in both Authentic and Enhanced.
  const building = [158_764_200, 19_757_364] as const;
  s.standFor(building[0] - 2295, building[1] + 750, 0);
  frames(s);
  const townAuthentic = s.planFrame();
  expect(townAuthentic.land).toBe(0x5_55);
  expect(townAuthentic.stats.polygons).toBeGreaterThan(0);
  expect(s.enhancedScene().gaps).toEqual([]);
});
