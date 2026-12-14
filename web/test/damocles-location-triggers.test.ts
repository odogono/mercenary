import { beforeAll, describe, expect, test } from 'bun:test';

import type {
  AssembledCatalogue,
  LocationEntry
} from '../src/catalogue/data.ts';
import { readErisPresentation } from '../src/damocles/documents.ts';
import {
  BALANCE_MODULUS,
  LOTTERY_TICKET_SLOT,
  NEW_GAME_BALANCE
} from '../src/damocles/gameplay.ts';
import { locationTrigger } from '../src/damocles/locationTriggers.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  decodeDamoclesSave,
  encodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import {
  fireTrigger,
  initialScriptState,
  latchKey,
  runFrame,
  type Effect,
  type ScriptRules,
  type ScriptState
} from '../src/damocles/script.ts';
import {
  ANSWER_FRAMES,
  ANSWER_KEYS,
  CASINO_WIN_BELOW,
  COMPUTER_TRIGGERS,
  DESTRUCTION_TRIGGERS,
  ENDING_TRIGGERS,
  GUM_GIFT_CREDITS,
  LOTTERY_DRAW_BELOW,
  LOTTERY_SECOND_PRIZE,
  MILLION_CREDITS,
  OTHER_LOCATION_TRIGGERS
} from '../src/damocles/scripts.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import { parseDamoclesStrings } from '../src/damocles/strings.ts';
import { cellOf, erisSurfaceFrom } from '../src/damocles/world.ts';
import { intent } from '../src/gameCore/index.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// The endings a record older than schema 22 does not carry.
const OLDER_ENDINGS = [
  ...ENDING_TRIGGERS,
  ...DESTRUCTION_TRIGGERS,
  ...COMPUTER_TRIGGERS,
  ...OTHER_LOCATION_TRIGGERS
];

/// The location-trigger table `[$7A68]` and the region walk `$05A6EC` that reads it (#611,
/// docs/research/damocles-location-triggers.md). In the Eris STATE OFFICE, trigger 3 presents
/// the State President's welcome the first time the eye enters an indoor region on Floor 0.

const STATE_OFFICE = 'eris-surface-89';
const STATE_OFFICE_CELL = 0x89;
const VBL = 1 / 50;

/// `$7B34` for the State Office's hall (`$8000`), a door strip (`$83F0`), a lift car
/// (`$2001`) and its outdoor regions (`$C000`).
const HALL = 0x80_00;
const OUTDOORS = 0xc0_00;

const ERIS_TABLE: readonly LocationEntry[] = [
  { cell: 0x89, floor: 0, region: 0, trigger: 0x03 },
  { cell: 0x89, floor: 2, region: 7, trigger: 0x04 },
  { cell: 0xcf, floor: 10, region: 6, trigger: 0x08 },
  { cell: 0xec, floor: 1, region: 3, trigger: 0x1c },
  { cell: 0x11, floor: 1, region: 3, trigger: 0x1d }
];

describe('the region walk $05A6EC', () => {
  const where = {
    cell: STATE_OFFICE_CELL,
    floor: 0,
    region: 1,
    regionFlags: HALL
  };

  test('matches the cell byte, and nothing in another cell', () => {
    expect(locationTrigger(ERIS_TABLE, where)).toBe(3);
    expect(locationTrigger(ERIS_TABLE, { ...where, cell: 0x88 })).toBeNull();
    expect(
      locationTrigger(ERIS_TABLE, {
        ...where,
        cell: 0xec,
        floor: 1,
        region: 3
      })
    ).toBe(0x1c);
  });

  test('region 0 is any region whose flags have bit 14 clear: bit 6 of $7B34', () => {
    for (const regionFlags of [HALL, 0x83_f0, 0x20_01, 0x00_01]) {
      expect(locationTrigger(ERIS_TABLE, { ...where, regionFlags })).toBe(3);
    }
    for (const regionFlags of [OUTDOORS, 0xd0_00, 0x40_00]) {
      expect(
        locationTrigger(ERIS_TABLE, { ...where, region: 9, regionFlags })
      ).toBeNull();
    }
  });

  test('a named region matches its 1-based index only, whatever its flags', () => {
    const offer = { ...where, floor: 2, region: 7, regionFlags: 0x00_01 };
    // Trigger 3's entry names Floor 0, so on Floor 2 region 7 the offer's entry is the match.
    expect(locationTrigger(ERIS_TABLE, offer)).toBe(4);
    expect(locationTrigger(ERIS_TABLE, { ...offer, region: 6 })).toBeNull();
    expect(
      locationTrigger([{ cell: 0x89, floor: 2, region: 7, trigger: 4 }], {
        ...offer,
        regionFlags: OUTDOORS
      })
    ).toBe(4);
  });

  test('Floor 0 is Floor 0 only, and a negative Floor is any', () => {
    expect(locationTrigger(ERIS_TABLE, { ...where, floor: 1 })).toBeNull();
    expect(locationTrigger(ERIS_TABLE, { ...where, floor: 10 })).toBeNull();
    const anyFloor: LocationEntry[] = [
      { cell: 0x89, floor: -1, region: 0, trigger: 3 }
    ];
    for (const floor of [0, 1, 2, 10]) {
      expect(locationTrigger(anyFloor, { ...where, floor })).toBe(3);
    }
  });

  test('the first match ends the walk', () => {
    const table: LocationEntry[] = [
      { cell: 0xb2, floor: 0, region: 0, trigger: 0x09 },
      { cell: 0xb2, floor: -1, region: 0, trigger: 0x0c }
    ];
    expect(locationTrigger(table, { ...where, cell: 0xb2 })).toBe(0x09);
    expect(locationTrigger(table, { ...where, cell: 0xb2, floor: 1 })).toBe(
      0x0c
    );
  });

  test('a zero cell byte terminates the table, and an empty table matches nothing', () => {
    const table: LocationEntry[] = [
      { cell: 0, floor: 0, region: 0, trigger: 0x3f },
      { cell: 0x89, floor: 0, region: 0, trigger: 3 }
    ];
    expect(locationTrigger(table, where)).toBeNull();
    expect(locationTrigger(table, { ...where, cell: 0 })).toBeNull();
    expect(locationTrigger([], where)).toBeNull();
  });

  test('compares low bytes, as the walk reads $7B5C, $7AFD and $7AA5', () => {
    expect(
      locationTrigger(ERIS_TABLE, {
        ...where,
        cell: 0x1_00 + STATE_OFFICE_CELL,
        region: 0x1_01
      })
    ).toBe(3);
  });
});

let catalogue: AssembledCatalogue;
let content: DamoclesContent;

beforeAll(async () => {
  catalogue = await loadCatalogue();
  const doc = readErisPresentation(await Bun.file('damocles/eris.json').json());
  content = {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    models: modelsOf(catalogue),
    poses: await arrivalPoses(),
    presentationSha256: 'test',
    strings: parseDamoclesStrings(
      await Bun.file('../payload/damocles/strings.json').json()
    ),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
});

describe('the Catalogue’s tables', () => {
  test('CAPITAL CITY carries the State Office’s two entries and three more', () => {
    const island = content.surface.islands.find(
      item => item.areaName === 'CAPITAL CITY'
    )!;
    expect(island.locationTable).toEqual(ERIS_TABLE);
    // The other Eris islands' groups carry none.
    expect(
      content.surface.islands
        .filter(item => item !== island)
        .every(item => item.locationTable.length === 0)
    ).toBeTrue();
  });
});

const placement = () =>
  content.surface.placements.find(item => item.id === STATE_OFFICE)!;

/// A session outside the State Office's front door, in outdoor region 10 at local (0, 350),
/// facing the door (local −Z) and walking, as the `front-door` case placed the eye.
const beforeTheFrontDoor = (saved?: DamoclesSaveSnapshot): DamoclesSession => {
  const origin = placement().position;
  let snapshot = saved;
  if (snapshot === undefined) {
    const ground = new DamoclesSession(content);
    const cell = cellOf(origin, content.surface.grid);
    ground.teleportToCell(cell.x, cell.z);
    snapshot = ground.captureResume();
  }
  const session = new DamoclesSession(content, {
    ...snapshot,
    pose: {
      ...snapshot.pose,
      heading: Math.PI,
      position: { x: origin.x, y: snapshot.pose.position.y, z: origin.z + 350 }
    },
    structure: { ...snapshot.structure!, regionIndex: null }
  });
  session.intent = intent({ walk: 1 });
  return session;
};

/// Each message that begins presenting over `vbls` VBLs, with the VBL it begins on.
const presented = (
  session: DamoclesSession,
  vbls: number
): [number, string][] => {
  const seen: [number, string][] = [];
  let last: string | null = null;
  for (let vbl = 1; vbl <= vbls; vbl += 1) {
    session.advance(VBL);
    const id = session.snapshot.message?.id ?? null;
    if (id !== null && id !== last) {
      seen.push([vbl, id]);
    }
    last = id;
  }
  return seen;
};

/// Walk until the eye is inside the hall, region 1, and stop.
const walkIn = (session: DamoclesSession): number => {
  for (let vbl = 1; vbl <= 400; vbl += 1) {
    session.advance(VBL);
    if (session.snapshot.structure?.regionIndex === 0) {
      session.intent = intent({});
      return vbl;
    }
  }
  throw new Error('the eye never reached the hall');
};

const armed = (session: DamoclesSession, index: number): boolean =>
  session.captureResume().script.triggers.find(item => item.index === index)!
    .armed;

const identity = () => damoclesSaveIdentity(catalogue, 'test');

const decode = (encoded: string): DamoclesSaveSnapshot =>
  decodeDamoclesSave(encoded, identity(), {
    catalogue,
    poses: content.poses,
    strings: content.strings
  }).snapshot;

const roundTrip = (session: DamoclesSession): DamoclesSaveSnapshot =>
  decode(
    encodeDamoclesSave({
      identity: identity(),
      savedAt: '2026-09-29T00:00:00.000Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot: session.captureResume(),
      where: 'ERIS 09-08'
    })
  );

describe('entering the State Office (#611)', () => {
  test('outdoors nothing fires, and trigger 3 fires on the pass the door strip is selected', () => {
    const session = beforeTheFrontDoor();
    expect(armed(session, 3)).toBeTrue();
    let vbl = 0;
    while (session.snapshot.structure?.regionIndex !== 7) {
      vbl += 1;
      session.advance(VBL);
      // Outdoor regions 9 and 10 are `$C000`, which region 0 does not match.
      if (session.snapshot.structure?.regionIndex !== 7) {
        expect(session.snapshot.message).toBeNull();
      }
      expect(vbl).toBeLessThan(400);
    }
    // Door region 8, `$83F0`: an indoor region of cell `$89` on Floor 0.
    expect(session.snapshot.message?.id).toBe('script3-inline-1');
    expect(session.captureResume().script.execution?.script).toBe(
      'damocles.script.slot-3'
    );
    expect(armed(session, 3)).toBeFalse();
  });

  test('presents the six lines with the clearing line after the fourth, then clears busy and holds the last row', () => {
    const session = beforeTheFrontDoor();
    const heard = presented(session, 1600);
    const start = heard[0]![0];
    // The walk launches the script in the pass's step, before that VBL's frame counts the first
    // line down, so every line holds 200 frames and the clearing line 50, counted from there.
    expect(heard.map(([vbl, id]) => [vbl - start + 1, id])).toEqual([
      [1, 'script3-inline-1'],
      [200, 'script3-inline-2'],
      [400, 'script3-inline-3'],
      [600, 'script3-inline-4'],
      [800, 'system-string-50'],
      [850, 'script3-inline-5'],
      [1050, 'script3-inline-6']
    ]);
    const script = session.captureResume().script;
    expect(script.execution).toBeNull();
    // Its own ending clears busy with no clearing line, so the last line stays on the row.
    expect(script.display.kind).toBe('held');
    expect(
      script.display.kind === 'held' ? script.display.cells.trim() : ''
    ).not.toBe('');
  });

  test('entering again presents nothing', () => {
    const session = beforeTheFrontDoor();
    walkIn(session);
    presented(session, 1300);
    // Out through the front door and back in.
    const out = beforeTheFrontDoor(session.captureResume());
    expect(presented(out, 600)).toEqual([]);
    expect(out.snapshot.structure?.regionIndex).toBe(0);
  });

  test('a Save taken after the messages does not replay them; one taken before entering does', () => {
    const after = beforeTheFrontDoor();
    walkIn(after);
    presented(after, 1300);
    const spent = roundTrip(after);
    expect(spent.script.triggers.find(item => item.index === 3)?.armed).toBe(
      false
    );
    expect(presented(beforeTheFrontDoor(spent), 600)).toEqual([]);

    const before = roundTrip(beforeTheFrontDoor());
    expect(before.script.triggers.find(item => item.index === 3)?.armed).toBe(
      true
    );
    expect(presented(beforeTheFrontDoor(before), 600)[0]?.[1]).toBe(
      'script3-inline-1'
    );
  });

  test('a schema-18 record migrates with trigger 3 armed, and a current one must carry it', () => {
    const snapshot = beforeTheFrontDoor().captureResume();
    const record = (schemaVersion: number, triggers: unknown) =>
      JSON.stringify({
        ...JSON.parse(
          encodeDamoclesSave({
            identity: identity(),
            savedAt: '2026-09-29T00:00:00.000Z',
            schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
            snapshot,
            where: 'ERIS 09-08'
          })
        ),
        schemaVersion,
        snapshot: { ...snapshot, script: { ...snapshot.script, triggers } }
      });
    const withoutLocations = snapshot.script.triggers.filter(
      item =>
        item.index !== 3 &&
        item.index !== 4 &&
        item.index !== 15 &&
        !OLDER_ENDINGS.includes(item.index)
    );
    expect(decode(record(18, withoutLocations)).script.triggers).toEqual(
      snapshot.script.triggers
    );
    expect(() =>
      decode(record(DAMOCLES_SAVE_SCHEMA_VERSION, withoutLocations))
    ).toThrow('script trigger table is incomplete or duplicated');
    expect(() => decode(record(18, snapshot.script.triggers))).toThrow(
      'script trigger table is incomplete or duplicated'
    );
  });

  test('a Save mid-welcome resumes the script where it stood', () => {
    const session = beforeTheFrontDoor();
    // About 90 VBLs of walking to the door, then two lines and part of the third.
    const heard = presented(session, 550);
    expect(heard.map(([, id]) => id)).toEqual([
      'script3-inline-1',
      'script3-inline-2',
      'script3-inline-3'
    ]);
    const resumed = new DamoclesSession(content, roundTrip(session));
    const rest = presented(resumed, 900);
    // The third line is still presenting as the resumed session opens, and holds its own frames.
    expect(rest[0]).toEqual([1, 'script3-inline-3']);
    expect(rest[1]![0]).toBe(heard[2]![0] + 200 - 550);
    expect(rest.map(([, id]) => id)).toEqual([
      'script3-inline-3',
      'script3-inline-4',
      'system-string-50',
      'script3-inline-5',
      'script3-inline-6'
    ]);
  });
});

const scriptRules = (
  options: {
    readonly carries?: (slot: number) => boolean;
    readonly noiseWord?: number;
    readonly noiseWords?: readonly number[];
  } = {}
): ScriptRules => {
  const noise = new Uint16Array(0x8_00).fill(options.noiseWord ?? 0);
  if (options.noiseWords !== undefined) {
    for (let i = 0; i < options.noiseWords.length; i += 1) {
      noise[i] = options.noiseWords[i]!;
    }
  }
  return {
    ...(options.carries === undefined ? {} : { carries: options.carries }),
    messageFrames: 200,
    messageText: id =>
      content.strings.systemStrings.entries.find(item => item.id === id)
        ?.text ??
      content.strings.inlineMessages.find(item => item.id === id)?.text ??
      '',
    noise,
    waitFrames: 200
  };
};

/// Run a trigger to completion, returning every message presented (with the frame it appeared on),
/// sound cues requested and the final script state.
const runToEnd = (
  initial: ScriptState,
  trigger: number,
  rules: ScriptRules,
  onFrame?: (frame: number, state: ScriptState) => ScriptState | undefined
): {
  readonly cues: readonly string[];
  readonly frames: readonly (readonly [number, string])[];
  readonly messages: readonly string[];
  readonly state: ScriptState;
} => {
  const cues: string[] = [];
  const frames: [number, string][] = [];
  const messages: string[] = [];
  const collect = (effects: readonly Effect[]) => {
    for (const effect of effects) {
      if (effect.type === 'sound-request') {
        cues.push(effect.cue);
      }
    }
  };
  const launch = fireTrigger(initial, trigger, rules);
  collect(launch.effects);
  let state = launch.state;
  let last = state.message?.id ?? null;
  if (last !== null) {
    frames.push([0, last]);
    messages.push(last);
  }
  for (let frame = 1; frame <= 2000; frame += 1) {
    const injected = onFrame?.(frame, state);
    if (injected !== undefined) {
      state = injected;
    }
    const step = runFrame(state, rules);
    collect(step.effects);
    state = step.state;
    const current = state.message?.id ?? null;
    if (current !== null && current !== last) {
      frames.push([frame, current]);
      messages.push(current);
    }
    last = current;
    if (state.execution === null && state.message === null) {
      return { cues, frames, messages, state };
    }
  }
  throw new Error(`trigger ${trigger} did not finish`);
};

describe('the remaining twelve Location Triggers (#1207)', () => {
  test('the six message-only triggers present their recovered lines and shared epilogue', () => {
    const cases: readonly [number, readonly string[]][] = [
      [0x08, ['script8-inline-1', 'script8-inline-2', 'system-string-50']],
      [0x09, ['script9-inline-1', 'system-string-50']],
      [0x0a, ['script10-inline-1', 'script10-inline-2', 'system-string-50']],
      [0x0c, ['script12-inline-1', 'system-string-50']],
      [
        0x1c,
        [
          'script28-inline-1',
          'script28-inline-2',
          'script28-inline-3',
          'system-string-50'
        ]
      ],
      [
        0x3d,
        [
          'script61-inline-1',
          'script61-inline-2',
          'script61-inline-3',
          'script61-inline-4',
          'system-string-50'
        ]
      ]
    ];
    for (const [trigger, expected] of cases) {
      const result = runToEnd(initialScriptState(), trigger, scriptRules());
      expect(result.messages).toEqual(expected);
      expect(result.cues).toEqual([]);
      expect(result.state.balance).toBe(NEW_GAME_BALANCE);
      expect(
        result.state.triggers.find(item => item.index === trigger)?.armed
      ).toBe(false);
    }
  });

  test('$07 (GUM gift) credits 10,000.00 and requests the credit sound cue', () => {
    const result = runToEnd(initialScriptState(), 0x07, scriptRules());
    expect(result.messages).toEqual([
      'script7-inline-1',
      'script7-inline-2',
      'script7-inline-3',
      'system-string-50'
    ]);
    expect(result.cues).toEqual(['credit']);
    expect(result.state.balance).toBe(NEW_GAME_BALANCE + GUM_GIFT_CREDITS);
  });

  test('$1D, $1E and $1F zero the balance with no sound cue', () => {
    for (const trigger of [0x1d, 0x1e, 0x1f]) {
      const result = runToEnd(initialScriptState(), trigger, scriptRules());
      expect(result.messages).toEqual([
        `script${trigger}-inline-1`,
        `script${trigger}-inline-2`,
        `script${trigger}-inline-3`,
        `script${trigger}-inline-4`,
        'system-string-50'
      ]);
      expect(result.cues).toEqual([]);
      expect(result.state.balance).toBe(0);
    }
  });

  test('$0D (state lottery) checks LOTTERY TICKET and branches across both $C000 draws', () => {
    // Without LOTTERY TICKET (slot 218): no draw, balance unchanged.
    const noTicket = runToEnd(
      initialScriptState(),
      0x0d,
      scriptRules({ carries: () => false })
    );
    expect(noTicket.messages).toEqual([
      'script13-inline-1',
      'script13-inline-2',
      'system-string-50'
    ]);
    expect(noTicket.state.balance).toBe(NEW_GAME_BALANCE);
    expect(noTicket.cues).toEqual([]);

    const withTicket = (words: readonly number[]) =>
      runToEnd(
        { ...initialScriptState(), noise: 0 },
        0x0d,
        scriptRules({
          carries: slot => slot === LOTTERY_TICKET_SLOT,
          noiseWords: words
        })
      );

    // First draw >= $C000 wins first prize: 1,000,000.00.
    const first = withTicket([LOTTERY_DRAW_BELOW]);
    expect(first.messages).toEqual([
      'script13-inline-1',
      'script13-inline-3',
      'system-string-50'
    ]);
    expect(first.state.balance).toBe(NEW_GAME_BALANCE + MILLION_CREDITS);
    expect(first.cues).toEqual(['credit']);

    // First draw < $C000, second draw >= $C000 wins second prize: 1,000.00.
    const second = withTicket([LOTTERY_DRAW_BELOW - 1, LOTTERY_DRAW_BELOW]);
    expect(second.messages).toEqual([
      'script13-inline-1',
      'script13-inline-4',
      'system-string-50'
    ]);
    expect(second.state.balance).toBe(NEW_GAME_BALANCE + LOTTERY_SECOND_PRIZE);
    expect(second.cues).toEqual(['credit']);

    // Both draws < $C000: winning number, no payout.
    const none = withTicket([LOTTERY_DRAW_BELOW - 1, LOTTERY_DRAW_BELOW - 1]);
    expect(none.messages).toEqual([
      'script13-inline-1',
      'script13-inline-5',
      'system-string-50'
    ]);
    expect(none.state.balance).toBe(NEW_GAME_BALANCE);
    expect(none.cues).toEqual([]);
  });

  test('$3F (Uncles Casino) handles N decline, Y/O accept, 500-tick timeout, win double and loss zero', () => {
    const start = { ...initialScriptState(), balance: 250_000_000, noise: 0 };

    // Pressing N declines and leaves balance intact.
    const declined = runToEnd(
      start,
      0x3f,
      scriptRules({ noiseWord: 0 }),
      (frame, state) =>
        frame === 405 ? latchKey(state, ANSWER_KEYS.n) : undefined
    );
    expect(declined.messages).toEqual([
      'script63-inline-1',
      'script63-inline-2',
      'script63-inline-5',
      'system-string-50'
    ]);
    expect(declined.state.balance).toBe(250_000_000);
    expect(declined.cues).toEqual(['answer']);

    // Pressing Y with draw < $8000 wins and doubles the balance with credit sound cue.
    const wonY = runToEnd(
      start,
      0x3f,
      scriptRules({ noiseWord: CASINO_WIN_BELOW - 1 }),
      (frame, state) =>
        frame === 405 ? latchKey(state, ANSWER_KEYS.y) : undefined
    );
    expect(wonY.messages).toEqual([
      'script63-inline-1',
      'script63-inline-2',
      'script63-inline-4',
      'system-string-50'
    ]);
    expect(wonY.state.balance).toBe(500_000_000);
    expect(wonY.cues).toEqual(['answer', 'credit']);

    // Pressing O with draw >= $8000 loses and zeroes the balance with no credit sound cue.
    const lostO = runToEnd(
      start,
      0x3f,
      scriptRules({ noiseWord: CASINO_WIN_BELOW }),
      (frame, state) =>
        frame === 405 ? latchKey(state, ANSWER_KEYS.o) : undefined
    );
    expect(lostO.messages).toEqual([
      'script63-inline-1',
      'script63-inline-2',
      'script63-inline-3',
      'system-string-50'
    ]);
    expect(lostO.state.balance).toBe(0);
    expect(lostO.cues).toEqual(['answer']);

    // Timing out (500 ticks, no key pressed) falls through into the bet after the full 500-frame
    // poll window (200 + 200 frames for the two lines, then ANSWER_FRAMES waiting) and wraps
    // modulo 12 digits.
    const huge = {
      ...initialScriptState(),
      balance: BALANCE_MODULUS - 100,
      noise: 0
    };
    const timedOut = runToEnd(
      huge,
      0x3f,
      scriptRules({ noiseWord: CASINO_WIN_BELOW - 1 })
    );
    expect(timedOut.frames).toEqual([
      [0, 'script63-inline-1'],
      [200, 'script63-inline-2'],
      [400 + ANSWER_FRAMES, 'script63-inline-4'],
      [400 + ANSWER_FRAMES + 200, 'system-string-50']
    ]);
    expect(timedOut.state.balance).toBe(
      ((BALANCE_MODULUS - 100) * 2) % BALANCE_MODULUS
    );
    expect(timedOut.cues).toEqual(['credit']);
  });

  test('a schema-29 record migrates with all twelve new location triggers armed, and a schema-30 record must carry them', () => {
    const snapshot = new DamoclesSession(content).captureResume();
    const withoutNew = snapshot.script.triggers.filter(
      item => !OTHER_LOCATION_TRIGGERS.includes(item.index)
    );
    const makeRecord = (schemaVersion: number, triggers: unknown) =>
      JSON.stringify({
        ...JSON.parse(
          encodeDamoclesSave({
            identity: identity(),
            savedAt: '2026-12-07T00:00:00.000Z',
            schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
            snapshot,
            where: 'ERIS'
          })
        ),
        schemaVersion,
        snapshot: { ...snapshot, script: { ...snapshot.script, triggers } }
      });
    const migrated = decode(makeRecord(29, withoutNew));
    expect(migrated.script.triggers).toEqual(snapshot.script.triggers);
    expect(
      OTHER_LOCATION_TRIGGERS.every(
        index =>
          migrated.script.triggers.find(item => item.index === index)?.armed
      )
    ).toBe(true);
    expect(() =>
      decode(makeRecord(DAMOCLES_SAVE_SCHEMA_VERSION, withoutNew))
    ).toThrow('script trigger table is incomplete or duplicated');
  });

  test('a Save mid-prompt in Uncles Casino ($3F) round-trips and resumes polling', () => {
    const base = new DamoclesSession(content).captureResume();
    const rules = scriptRules({ noiseWord: CASINO_WIN_BELOW - 1 });
    let state = fireTrigger(initialScriptState(), 0x3f, rules).state;
    // Advance past both intro lines (200 + 200 frames) and 10 frames into the 500-tick poll.
    for (let i = 0; i < 410; i += 1) {
      state = runFrame(state, rules).state;
    }
    expect(state.execution?.script).toBe('damocles.script.slot-63');
    const saved = decode(
      encodeDamoclesSave({
        identity: identity(),
        savedAt: '2026-12-07T00:00:00.000Z',
        schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
        snapshot: {
          ...base,
          script: {
            ...state,
            triggers: state.triggers.map(({ armed, index }) => ({
              armed,
              index
            }))
          }
        },
        where: 'BACCHUS'
      })
    );
    expect(saved.script.execution?.script).toBe('damocles.script.slot-63');
    const resumed = new DamoclesSession(content, saved);
    resumed.keyMake(ANSWER_KEYS.n);
    for (let i = 0; i < 10; i += 1) {
      resumed.advance(VBL);
    }
    expect(resumed.snapshot.message?.id).toBe('script63-inline-5');
  });
});
