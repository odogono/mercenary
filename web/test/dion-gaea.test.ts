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
  GAEA_CADENCE_SHIFT,
  GAEA_ROUTE,
  replayRoute
} from './dion-eris-route.ts';
import { frames, press } from './dion-journey.ts';

/// #1154: playing on GAEA (`body-08`, offset 32: `UR CITY` / group 7, `VULCAN ISLAND` /
/// group 14, `CHALDEA METROPOLIS` / group 15). #1152's recorded 13-input leg from ERIS lands
/// the EAGLE on GAEA 116 cells west of the original under ADR 0058; all three islands bind
/// with their passenger rows and 10 taxis; `TRANSPORTER a` (slot 70, `TRADE COMMISSION`
/// Floor 1) works in the live Transporter Ring; `PYROTECH SUPPLIES 1` (`15:B3`) and `2`
/// (`15:3B`) open keyless to free Takes of `EXPLOSIVE` 78 and `EXPLOSIVE` 79; non-hostile
/// Location Trigger scripts `132` and `151` run while gated hostile script `137` (`$89`)
/// stays inert; and GAEA's breathable atmosphere, sky and three island palettes match the
/// original in Authentic and Enhanced with zero gaps
/// (docs/research/mercenary-iii-gaea-body-landing.md; the ledger
/// research/mercenary-iii-st/gaea-body-landing-evidence.json).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

const GAEA = 32;
const UR_CITY = 7;
const VULCAN_ISLAND = 14;
const CHALDEA_METROPOLIS = 15;
const DOOR_KEY_A = 31;
const TRANSPORTER_METIS = 67;
const TRANSPORTER_GAEA = 70;
const EXPLOSIVE_5 = 78;
const EXPLOSIVE_6 = 79;
const LAND_PROSPECTUS = 90;
const DOCUMENT_IN_TRAY = 91;
const PYROTECH_1 = [17_006_592, 51_086_662] as const;
const PYROTECH_2 = [17_530_880, 50_559_674] as const;

class GaeaSession extends TourcraftSession {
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
  /// Run `$5B6BE` (`locationTrigger`) against a specific admitted group's trigger table.
  triggerAt(
    group: number,
    at: {
      readonly cell: number;
      readonly floor: number;
      readonly region: number;
      readonly regionFlags?: number;
    }
  ): number | null {
    const rows = this.promoted.locationTriggers.get(group) ?? [];
    const unported = this.narrative.locationTrigger(rows, {
      ...at,
      regionFlags: at.regionFlags ?? 0
    });
    this.state = { ...this.state, narrative: this.narrative.state };
    return unported;
  }
  /// Run `$55FE4` (`surfaceTrigger`) against a specific admitted group's trigger table.
  surfaceTriggerAt(group: number, cell: number): number | null {
    const rows = this.promoted.locationTriggers.get(group) ?? [];
    const unported = this.narrative.surfaceTrigger(rows, cell);
    this.state = { ...this.state, narrative: this.narrative.state };
    return unported;
  }
}

/// A Save through the codec, restored as a Load would.
const restore = (s: TourcraftSession) => {
  s.deliverEvents(() => true);
  return new GaeaSession(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );
};

/// Advance past the opening narration until the script engine is idle (`flag 6` clear).
const idleSession = () => {
  const s = new GaeaSession(content);
  for (let i = 0; i < 950; i += 1) {
    frames(s);
    if (!s.snapshot.narrative.flags[6]) {
      break;
    }
  }
  expect(s.snapshot.narrative.flags[6]).toBe(false);
  return s;
};

const messagesUntil = (
  s: TourcraftSession,
  text: string,
  limit = 600
): string[] => {
  const seen: string[] = [];
  let serial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < limit; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    if (s.snapshot.narrative.message.serial !== serial) {
      serial = s.snapshot.narrative.message.serial;
      seen.push(s.snapshot.narrative.message.text);
      if (seen.includes(text)) {
        return seen;
      }
    }
  }
  throw new Error(`never showed ${text}: ${seen.join(' | ')}`);
};

const taxis = (s: TourcraftSession) =>
  s.snapshot.tourcraft!.buses!.buses.map(b => ({
    slot: b.slot,
    x: b.position[0],
    yaw: b.yaw,
    z: b.position[2]
  }));

test('the recorded route lands the EAGLE on GAEA, 116 cells west of the original, with UR CITY bound', () => {
  const s = new TourcraftSession(content);
  const { boarded, landingFrame, landingSystem, trace } = GAEA_ROUTE;
  const aboard = (word: number) => (w: number, given: number) =>
    given >= boarded && w === word;
  let given = replayRoute(s, aboard(landingFrame), 0, GAEA_ROUTE);
  // `$5A15E`: the System position the original lands from, exactly, after leaving ERIS and
  // clearing CRONUS and CYCLOPES.
  const flight = s.snapshot.tourcraft!.flight!;
  expect(
    [flight.space.x, flight.space.y, flight.space.z].map(v => v | 0)
  ).toEqual([...landingSystem]);
  expect(s.snapshot.location).toBe(65_535);
  expect(s.snapshot.tick).toBe(11_350);
  for (let word = landingFrame + 1; word <= landingFrame + 5; word += 1) {
    given = replayRoute(s, aboard(word), given, GAEA_ROUTE);
    // GAEA turns 690 a tick: under ADR 0058 Dion is 2,796 ticks ahead, shifting X 116 cells
    // west (`$6F4` against `$768`) with Y and Z unchanged.
    const [x, y, z] = trace.get(word)!;
    expect(s.snapshot.eye).toEqual([(x - GAEA_CADENCE_SHIFT) >>> 0, y, z]);
  }
  expect(s.snapshot.location).toBe(GAEA);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(UR_CITY);
  // UR CITY (group 7) installs 1 passenger row, 0 buses and 0 taxis.
  const urCity = content.islandServices.groups.get(UR_CITY)!;
  expect(urCity.buses).toEqual([]);
  expect(urCity.taxis).toEqual([]);
  expect(urCity.passengers).toHaveLength(1);
  expect(s.snapshot.tourcraft!.buses!.group).toBe(UR_CITY);
  expect(s.snapshot.tourcraft!.buses!.buses).toEqual([]);
  expect(tourcraftWhere(s)).toMatch(/^GAEA .* · EAGLE$/);
  expect(restore(s).snapshot).toEqual(s.snapshot);
});

test('all three GAEA islands, their taxis and passengers, console switch, and TRANSPORTER a (70) bind cleanly', () => {
  const s = new GaeaSession(content);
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

  // Console `switch gaea` lands at ARRIVALS (frame 1765, cell `$768/$B00`, group 7 UR CITY).
  expect(run('switch gaea')).toEqual(['switched to GAEA', 'GAEA 0-0']);
  expect(s.snapshot.location).toBe(GAEA);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(UR_CITY);
  expect(s.snapshot.eye).toEqual([124_256_256, 63, 184_549_376]);
  expect(s.snapshot.heading).toBe(1069);
  expect(tourcraftWhere(s)).toBe('GAEA 0-0');

  // UR CITY (group 7): 1 passenger row, 0 buses, 0 taxis.
  const urCityService = content.islandServices.groups.get(UR_CITY)!;
  expect(urCityService.passengers).toHaveLength(1);
  for (const row of urCityService.passengers) {
    expect(
      s.snapshot.tourcraft!.residents.find(r => r.slot === row.slot)
    ).toMatchObject({ bodyOffset: GAEA, cell: row.cell });
  }

  // VULCAN ISLAND (group 14): origin (3072, 256) -> raw (201_326_592, 16_777_216); 0 services.
  s.standFor(3072 << 16, 256 << 16, 0);
  frames(s);
  expect(s.snapshot.location).toBe(GAEA);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
    VULCAN_ISLAND
  );
  const vulcanService = content.islandServices.groups.get(VULCAN_ISLAND)!;
  expect(vulcanService.buses).toEqual([]);
  expect(vulcanService.taxis).toEqual([]);
  expect(vulcanService.passengers).toEqual([]);
  expect(s.snapshot.tourcraft!.buses!.group).toBe(VULCAN_ISLAND);
  expect(s.snapshot.tourcraft!.buses!.buses).toEqual([]);
  expect(restore(s).snapshot).toEqual(s.snapshot);

  // CHALDEA METROPOLIS (group 15): 4 passenger rows, 10 taxis, 0 buses.
  expect(run(`goto object ${EXPLOSIVE_5}`)).toEqual([
    `moved to object ${EXPLOSIVE_5} on GAEA`
  ]);
  expect(s.snapshot.location).toBe(GAEA);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
    CHALDEA_METROPOLIS
  );
  expect(s.snapshot.cell).toBe(0xb3);
  expect(tourcraftWhere(s)).toBe('GAEA 3-11');
  const chaldeaService = content.islandServices.groups.get(CHALDEA_METROPOLIS)!;
  expect(chaldeaService.buses).toEqual([]);
  expect(chaldeaService.taxis).toHaveLength(10);
  expect(chaldeaService.passengers).toHaveLength(4);
  expect(s.snapshot.tourcraft!.buses!.group).toBe(CHALDEA_METROPOLIS);
  expect(s.snapshot.tourcraft!.buses!.buses).toHaveLength(10);
  const residents = new Map(
    s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
  );
  for (const taxi of chaldeaService.taxis) {
    expect(residents.get(taxi.slot)).toMatchObject({
      bodyOffset: GAEA,
      model: 318
    });
    expect(residents.get(taxi.slot)!.position[1]).toBe(25);
  }
  for (const row of chaldeaService.passengers) {
    expect(residents.get(row.slot)).toMatchObject({
      bodyOffset: GAEA,
      cell: row.cell
    });
  }
  // Taxis advance and survive Save/Resume identically.
  const taxisBefore = taxis(s);
  frames(s, 40);
  expect(taxis(s)).not.toEqual(taxisBefore);
  const resumed = restore(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
  frames(s, 40);
  frames(resumed, 40);
  expect(resumed.snapshot).toEqual(s.snapshot);

  // TRANSPORTER a (slot 70, TRADE COMMISSION 15:88 Floor 1) in the live Transporter Ring.
  expect(s.placeAtObject(TRANSPORTER_METIS).kind).toBe('placed');
  expect(s.inTransporter).toBe(true);
  expect(s.transporterKey(6)).toEqual({ kind: 'hop', slot: TRANSPORTER_GAEA });
  expect(s.snapshot.location).toBe(GAEA);
  expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(
    CHALDEA_METROPOLIS
  );
  expect(s.snapshot.cell).toBe(0x88);
  expect(s.snapshot.tourcraft!.lift.floor).toBe(1);
  expect(s.snapshot.eye[1]).toBe(150 + 63);
  expect(s.inTransporter).toBe(true);
  expect(tourcraftWhere(s)).toBe('GAEA 8-8');
  // Hopping back from GAEA's TRANSPORTER a (70) to METIS (digit 3 -> slot 67) works too.
  expect(s.transporterKey(3)).toEqual({ kind: 'hop', slot: TRANSPORTER_METIS });
  expect(s.snapshot.location).toBe(60);
  expect(s.inTransporter).toBe(true);
});

test('PYROTECH SUPPLIES 1 & 2 open keyless and EXPLOSIVEs 78 & 79 are free Takes', () => {
  const s = new GaeaSession(content);
  frames(s);
  expect(s.switchToBody('gaea')).toEqual({
    body: 'GAEA',
    kind: 'switched'
  });

  // PYROTECH SUPPLIES 1 (15:B3, 03-11): stand outside its south doorway (local (0, -840),
  // heading 512 / north) with no keys held, as in `explosives.door` (`pyrotech-door`).
  s.standFor(PYROTECH_1[0], PYROTECH_1[1] - 840, 512);
  expect(s.snapshot.cell).toBe(0xb3);
  expect(s.snapshot.region).toBe(12);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(DOOR_KEY_A);
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 35);
  s.intent = IDLE;
  frames(s);
  expect(s.snapshot.cell).toBe(0xb3);
  expect(s.snapshot.region).toBe(1);

  // PYROTECH SUPPLIES 2 (15:3B, 11-03, scale [-4, -3]): stand outside its north doorway
  // (local (0, +840), heading 0 / south) with no keys held and walk indoors.
  s.standFor(PYROTECH_2[0], PYROTECH_2[1] + 840, 0);
  expect(s.snapshot.cell).toBe(0x3b);
  expect(s.snapshot.region).toBe(12);
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 35);
  s.intent = IDLE;
  frames(s);
  expect(s.snapshot.cell).toBe(0x3b);
  expect(s.snapshot.region).toBe(1);

  // Free Take of EXPLOSIVE 78 (15:B3) and EXPLOSIVE 79 (15:3B) via natural candidate
  // selection: association 1, state $05 -> $85, moved to VOID, cash unchanged, no notes.
  const cashBefore = s.snapshot.cash;
  for (const [slot, cell] of [
    [EXPLOSIVE_5, 0xb3],
    [EXPLOSIVE_6, 0x3b]
  ] as const) {
    expect(s.placeAtObject(slot).kind).toBe('placed');
    const before = s.snapshot.tourcraft!.residents.find(r => r.slot === slot)!;
    expect(before).toMatchObject({
      association: 1,
      bodyOffset: GAEA,
      cell,
      state: 0x05
    });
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
    expect(s.snapshot.cash).toBe(cashBefore);
    expect(s.drainNotes()).toEqual([]);
  }
  expect(restore(s).snapshot).toEqual(s.snapshot);
});

test('GAEA non-hostile Location Triggers (132, 151) run, gated hostile trigger 137 stays inert, and GAEA documents open', () => {
  // Script 132 ($84): C ROOKE AGENCIES (15:86 Floor 0, any indoor) prints reception notice.
  const s132 = idleSession();
  expect(
    s132.triggerAt(CHALDEA_METROPOLIS, { cell: 0x86, floor: 0, region: 1 })
  ).toBeNull();
  expect(
    messagesUntil(s132, 'PLEASE GO TO RECEPTION ON THE NINTH FLOOR')
  ).toContain('PLEASE GO TO RECEPTION ON THE NINTH FLOOR');
  expect(restore(s132).snapshot).toEqual(s132.snapshot);

  // Script 151 ($97): BANK OF GAEA HQ (15:66 Floor 0, region 7) starts the bank dialogue.
  const s151 = idleSession();
  expect(
    s151.triggerAt(CHALDEA_METROPOLIS, { cell: 0x66, floor: 0, region: 7 })
  ).toBeNull();
  const bankMessages: string[] = [];
  let serial = s151.snapshot.narrative.message.serial;
  for (let i = 0; i < 300; i += 1) {
    frames(s151);
    s151.drainSound();
    s151.deliverEvents(() => true);
    if (s151.snapshot.narrative.message.serial !== serial) {
      serial = s151.snapshot.narrative.message.serial;
      bankMessages.push(s151.snapshot.narrative.message.text);
    }
  }
  expect(bankMessages.length).toBeGreaterThan(0);
  expect(restore(s151).snapshot).toEqual(s151.snapshot);

  // Script 137 ($89, hostile $2A $D3) stays gated and inert on all three islands.
  const s137 = idleSession();
  expect(s137.surfaceTriggerAt(UR_CITY, 0x39)).toBe(137);
  expect(s137.surfaceTriggerAt(VULCAN_ISLAND, 0x88)).toBe(137);
  expect(s137.surfaceTriggerAt(CHALDEA_METROPOLIS, 0x95)).toBe(137);
  expect(s137.snapshot.tourcraft!.encounter.request).toBe(0);

  // GAEA Open documents (`LAND PROSPECTUS` 90, `DOCUMENT IN-TRAY` 91) on CHALDEA
  // METROPOLIS upper Floors are reachable via `placeAtObject` from another Body and open
  // via head.json.
  for (const slot of [LAND_PROSPECTUS, DOCUMENT_IN_TRAY]) {
    expect(s137.placeAtObject(slot).kind).toBe('placed');
    press(s137, 'take');
    frames(s137, 40);
    expect(s137.snapshot.tourcraft!.carry.stack[0]).toBe(slot);
    press(s137, 'activate');
    frames(s137, 10);
    expect(s137.snapshot.tourcraft!.head.open).toMatchObject({ slot });
    press(s137, 'star');
    frames(s137, 10);
  }
});

test('GAEA’s breathable atmosphere, sky, 4-Body draw list and three island palettes match in Authentic and Enhanced', () => {
  const s = new GaeaSession(content);
  frames(s);
  expect(s.switchToBody('gaea')).toEqual({
    body: 'GAEA',
    kind: 'switched'
  });
  frames(s);
  const gaeaBody = content.system.bodies.find(b => b.offset === GAEA)!;
  expect(gaeaBody.skyDay).toBe(848);
  expect(gaeaBody.skyNight).toBe(272);
  expect(gaeaBody.colour & 0x7_77).toBe(0x0_30);
  expect(gaeaBody.flags).toEqual([255, 26, 26, 16]);
  expect(s.world.framePalette.land).toBe(0x0_30);

  const gaeaPlacement = content.promotion.bodyPlacements.find(
    b => b.offset === GAEA
  )!;
  expect(gaeaPlacement.islands.map(i => [i.group, i.landColour])).toEqual([
    [UR_CITY, 0x0_40],
    [VULCAN_ISLAND, 0x3_22],
    [CHALDEA_METROPOLIS, 0x4_20]
  ]);
  // `$000078CF`: DIALIS (0), DAMOCLES (29), CRONUS (9), CYCLOPES (10).
  expect(content.system.drawLists.get(GAEA)).toEqual([0, 29, 9, 10]);

  // Over open sea, Authentic uses sea colour `$0030` and day/night sky `848`/`272`.
  for (const [day, sky] of [
    [true, 848],
    [false, 272]
  ] as const) {
    const state = { ...s.expandedFrameState(), day };
    const authentic = planDionFrame(s.world, state);
    expect(authentic.palette[8]).toBe(sky);
    expect(authentic.land).toBe(0x0_30);
  }

  const enhanced = dionEnhancedScene(s.world, s.expandedFrameState());
  expect(enhanced.surface.atmosphere).not.toBeNull();
  expect(enhanced.surface.baseColour).toBe('#006d00');
  expect(enhanced.surface.islands).toHaveLength(3);
  expect(enhanced.surface.islands.map(i => i.landColour)).toEqual([
    '#009200',
    '#6d4949',
    '#924900'
  ]);
  expect([
    enhanced.surface.sky!.day.sourceColour,
    enhanced.surface.sky!.night.sourceColour
  ]).toEqual([848, 272]);
  expect(enhanced.sky!.bodies.map(b => b.id)).toEqual([
    'body-00',
    'body-29',
    'body-09',
    'body-10'
  ]);
  expect(enhanced.gaps).toEqual([]);

  // Standing outdoors on each of the three islands uses that island's land colour in
  // Authentic and draws with zero gaps in Enhanced (ADR 0082).
  for (const [x, z, heading, expectedGroup, expectedLand, hasBuildings] of [
    [
      ((512 + 1) << 16) + 32_768,
      ((1792 + 3) << 16) + 32_768 - 2000,
      512,
      UR_CITY,
      0x0_40,
      true
    ],
    [
      ((3072 + 8) << 16) + 32_768,
      ((256 + 8) << 16) + 32_768 - 3000,
      512,
      VULCAN_ISLAND,
      0x3_22,
      false
    ],
    [PYROTECH_1[0], PYROTECH_1[1] - 840, 512, CHALDEA_METROPOLIS, 0x4_20, true]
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
    } else {
      expect(townAuthentic.stats.models).toContain(156);
    }
    expect(s.enhancedScene().gaps).toEqual([]);
  }
});
