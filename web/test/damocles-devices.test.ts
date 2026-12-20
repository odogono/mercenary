import { beforeAll, describe, expect, test } from 'bun:test';

import { aToZRows, readAToZ, type AToZTable } from '../src/damocles/aToZ.ts';
import { readErisPresentation } from '../src/damocles/documents.ts';
import {
  A_TO_Z_SLOT,
  GEIGER_COUNTER_SLOT,
  GHETTOBLASTER_SLOT,
  PORTED_SWITCH_BITS,
  SIGHTS_SLOT,
  SWITCH_ROWS,
  TRANSITION_VBLS
} from '../src/damocles/headCommands.ts';
import { readDamoclesPanelDocument } from '../src/damocles/panelDocument.ts';
import {
  damoclesRecoveredPanelView,
  drawDamoclesPanel
} from '../src/damocles/panelWriter.ts';
import type { Residence } from '../src/damocles/residence.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  decodeDamoclesSave,
  encodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import { SIGHTS_BARS, sightsColour } from '../src/damocles/screen.ts';
import {
  DamoclesSession,
  NOVABOMB,
  type DamoclesContent
} from '../src/damocles/session.ts';
import type { Effect } from '../src/damocles/story.ts';
import { parseDamoclesStrings } from '../src/damocles/strings.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { launchedIntoSpace } from './damocles-space-harness.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// The remaining Open-table devices and SIGHTS (#1213), against the #1208 live runs
/// (docs/research/damocles-devices-and-sights.md): the GHETTOBLASTER's and the GEIGER COUNTER's
/// switches, the music gate `$0594A4`, the Geiger rate `$04C814` and tick `$051D26`, the A TO Z
/// COMPUTER's location rows and SIGHTS's crosshair.

let content: DamoclesContent;
let aToZ: AToZTable;

beforeAll(async () => {
  const catalogue = await loadCatalogue();
  const doc = readErisPresentation(await Bun.file('damocles/eris.json').json());
  aToZ = readAToZ(
    (await Bun.file('../payload/damocles/panel.json').json()).aToZ
  );
  content = {
    aToZ,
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

const ERIS = 'body-11';
const GAEA = 'body-8';
const GHETTOBLASTER = `object-slot-${GHETTOBLASTER_SLOT}`;
const GEIGER_COUNTER = `object-slot-${GEIGER_COUNTER_SLOT}`;
const A_TO_Z = `object-slot-${A_TO_Z_SLOT}`;
const SIGHTS = `object-slot-${SIGHTS_SLOT}`;

interface Setup {
  readonly carried?: readonly string[];
  /// The slot whose panel stands open and at rest.
  readonly open?: number;
  readonly pose?: string;
  readonly residence?: readonly { instance: string; residence: Residence }[];
  readonly switches?: number;
}

/// A player at `pose` (ERIS's spaceport by default) carrying `carried`, from a Save.
const session = async (setup: Setup = {}): Promise<DamoclesSession> => {
  const first = await DamoclesSession.create(content);
  if (setup.pose !== undefined) {
    expect(first.switchToPose(setup.pose).kind).toBe('switched');
  }
  const saved = first.captureResume();
  const held = setup.carried ?? [];
  return DamoclesSession.create(content, {
    ...saved,
    carried: held,
    headCommands:
      setup.open === undefined
        ? saved.headCommands
        : {
            ...saved.headCommands,
            box: { from: setup.open, fromItem: null, steps: 0, to: setup.open },
            open: { index: 0, item: 0, slot: setup.open }
          },
    residence: [
      ...saved.residence.filter(
        entry =>
          !held.includes(entry.instance) &&
          !(setup.residence ?? []).some(
            item => item.instance === entry.instance
          )
      ),
      ...held.map(instance => ({
        instance,
        residence: { kind: 'carried' as const, placementClass: 4 }
      })),
      ...(setup.residence ?? [])
    ],
    switches: setup.switches ?? 0
  });
};

const vbls = (s: DamoclesSession, count: number): Effect[] => {
  const effects: Effect[] = [];
  for (let vbl = 0; vbl < count; vbl += 1) {
    s.advance(1 / 50);
    effects.push(...s.drainEffects());
  }
  return effects;
};

/// VBLs enough for an on-foot main-loop pass to have set the rate.
const WARM = 20;

const cues = (effects: readonly Effect[], cue: string): number =>
  effects.filter(
    effect => effect.type === 'sound-request' && effect.cue === cue
  ).length;

const music = (effects: readonly Effect[]): boolean[] =>
  effects.flatMap(effect => (effect.type === 'music' ? [effect.playing] : []));

/// The NOVABOMB on `body`, `distance` units east of the player's eye.
const bombAt = (
  s: DamoclesSession,
  body: string,
  distance: number
): { instance: string; residence: Residence } => {
  const eye = s.snapshot.pose.position;
  return {
    instance: NOVABOMB,
    residence: {
      body,
      kind: 'surface',
      placementClass: 1,
      position: { x: eye.x + distance, y: eye.y, z: eye.z }
    }
  };
};

/// A Geiger-ready player: the counter carried and on, the bomb `distance` away on `body`.
const geiger = async (distance: number, body = ERIS, switches = 0x80) => {
  const probe = await session();
  return session({
    carried: [GEIGER_COUNTER],
    residence: [bombAt(probe, body, distance)],
    switches
  });
};

/// The rate a session's next main-loop passes set.
const rateOf = (s: DamoclesSession): number => {
  vbls(s, WARM);
  return s.snapshot.geigerRate;
};

const identity = () =>
  damoclesSaveIdentity(content.catalogue, content.presentationSha256);

describe('the GHETTOBLASTER and GEIGER COUNTER switch rows (#1213)', () => {
  test('are the Open table rows `$04D37C` and `$04D3A4`', () => {
    expect(SWITCH_ROWS.find(row => row.slot === 121)).toEqual({
      colour15: 0x4_04,
      colour3: 0x7_37,
      index: 0x02,
      slot: 121,
      title: 'GHETTOBLASTER'
    });
    expect(SWITCH_ROWS.find(row => row.slot === 149)).toEqual({
      colour15: 0x6_40,
      colour3: 0x7_60,
      index: 0x0e,
      slot: 149,
      title: 'GEIGER COUNTER'
    });
    expect(PORTED_SWITCH_BITS).toBe(0xfb);
  });

  test("the GHETTOBLASTER's `+` sets bit 1 without the click, and `-` clears it with one", async () => {
    const s = await session({
      carried: [GHETTOBLASTER],
      open: GHETTOBLASTER_SLOT
    });
    s.drainEffects();
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0x02);
    expect(cues(s.drainEffects(), 'throttle')).toBe(0);
    expect(s.headCommand('previous').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0);
    expect(cues(s.drainEffects(), 'throttle')).toBe(1);
  });

  test('while the GHETTOBLASTER is on, no switch clicks', async () => {
    const s = await session({
      carried: [GEIGER_COUNTER],
      open: GEIGER_COUNTER_SLOT,
      switches: 0x02
    });
    s.drainEffects();
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0x82);
    expect(cues(s.drainEffects(), 'throttle')).toBe(0);
  });

  test("the GEIGER COUNTER's `+` sets bit 7 and clicks", async () => {
    const s = await session({
      carried: [GEIGER_COUNTER],
      open: GEIGER_COUNTER_SLOT
    });
    s.drainEffects();
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0x80);
    expect(cues(s.drainEffects(), 'throttle')).toBe(1);
  });
});

describe('the GHETTOBLASTER music gate `$0594A4` (#1213)', () => {
  test('plays while switched on and carried', async () => {
    const s = await session({
      carried: [GHETTOBLASTER],
      open: GHETTOBLASTER_SLOT
    });
    expect(music(vbls(s, 10))).toEqual([]);
    s.headCommand('next');
    expect(music(vbls(s, 10))).toEqual([true]);
    s.headCommand('previous');
    expect(music(vbls(s, 10))).toEqual([false]);
  });

  test('a drop stops it and leaves the switch on; carrying it again plays at once', async () => {
    const s = await session({
      carried: [GHETTOBLASTER],
      pose: 'dion-2-3',
      switches: 0x02
    });
    expect(music(vbls(s, 10))).toEqual([true]);
    expect(s.drop().kind).toBe('dropped');
    // Past the Carried Stack's scroll.
    expect(music(vbls(s, 40))).toEqual([false]);
    expect(s.snapshot.switches).toBe(0x02);
    expect(s.takeObject(GHETTOBLASTER_SLOT).kind).toBe('took');
    expect(music(vbls(s, 10))).toEqual([true]);
  });

  test('switched on but not carried, it stays silent', async () => {
    expect(music(vbls(await session({ switches: 0x02 }), 20))).toEqual([]);
  });
});

describe('the Geiger rate `$04C814` and tick `$051D26` (#1213)', () => {
  test('a bomb 64 units away is rate 3, as the #1208 live run read', async () => {
    const s = await geiger(64);
    vbls(s, WARM);
    expect(s.snapshot.geigerRate).toBe(3);
  });

  test('the rate is 3 plus the squared distance exponent past 16, squared past 20 from 25', async () => {
    // 512² = 2^18: e 18, 3 + 2.
    expect(rateOf(await geiger(512))).toBe(5);
    // 2^20 squared is 2^40: 3 + 24 = 27, which is (27 − 20)².
    expect(rateOf(await geiger(2 ** 20))).toBe(49);
    // 2^19 squared is 2^38: 3 + 22 = 25, the first squared.
    expect(rateOf(await geiger(2 ** 19))).toBe(25);
    // Just short of it, 24.
    expect(rateOf(await geiger(2 ** 19 - 4096))).toBe(24);
  });

  test('silent unless carried, switched on and on the bomb’s Body', async () => {
    const rate = rateOf;
    expect(rate(await geiger(64, GAEA))).toBe(0);
    expect(rate(await geiger(64, ERIS, 0))).toBe(0);
    const probe = await session();
    expect(
      rate(
        await session({ residence: [bombAt(probe, ERIS, 64)], switches: 0x80 })
      )
    ).toBe(0);
    expect(
      rate(
        await session({ carried: [GEIGER_COUNTER, NOVABOMB], switches: 0x80 })
      )
    ).toBe(0);
  });

  test('clicks and draws two noise words a VBL while it runs', async () => {
    const quiet = await geiger(64, ERIS, 0);
    const ticking = await geiger(64);
    vbls(quiet, WARM);
    vbls(ticking, WARM);
    const before = [quiet, ticking].map(
      s => s.captureResume().script.gameplay.noise
    );
    const clicks = cues(vbls(ticking, 100), 'geiger-click');
    vbls(quiet, 100);
    const after = [quiet, ticking].map(
      s => s.captureResume().script.gameplay.noise
    );
    const extra =
      (after[1]! - before[1]! - (after[0]! - before[0]!) + 4096) % 2048;
    expect(extra).toBe(200);
    expect(clicks).toBeGreaterThan(0);
  });

  test('a sound request holds the tick off while its programme starts', async () => {
    const s = await geiger(64);
    vbls(s, WARM);
    const start = s.captureResume().script.gameplay.noise;
    // A switch thrown is the key click `$054848`: 3, then the effect programme's `$0F`.
    s.headCommand('open');
    vbls(s, 1);
    const held =
      (s.captureResume().script.gameplay.noise - start + 2048) % 2048;
    const quiet = await geiger(64, ERIS, 0);
    vbls(quiet, WARM);
    const quietStart = quiet.captureResume().script.gameplay.noise;
    vbls(quiet, 1);
    const passes =
      (quiet.captureResume().script.gameplay.noise - quietStart + 2048) % 2048;
    expect(held).toBe(passes);
  });
});

describe('the A TO Z COMPUTER (#1213)', () => {
  test('reads the place a cell names, the group header elsewhere and OUT OF RANGE off a table', () => {
    expect(aToZ.fallback).toEqual(['  OUT OF  ', '  RANGE   ']);
    expect(aToZRows(aToZ, 2, 0x40)).toEqual(['ELMDON    ', 'SPACEPORT ']);
    expect(aToZRows(aToZ, 2, 0x41)).toEqual(['BIRMINGHAM', 'ISLAND    ']);
    expect(aToZRows(aToZ, 0, 0x40)).toEqual(aToZ.fallback);
    expect(aToZRows(aToZ, 2, null)).toEqual(aToZ.fallback);
    expect(aToZ.groups.get(14)?.places.size).toBe(0);
    expect(aToZ.groups.size).toBe(23);
  });

  test('opens on the head, ignores every key, and draws CAPITAL SPACEPORT at the spaceport', async () => {
    const s = await session({ carried: [A_TO_Z] });
    expect(s.headCommand('open').kind).toBe('opened');
    expect(s.snapshot.centreBox.to?.item).toBeNull();
    vbls(s, TRANSITION_VBLS);
    expect(s.snapshot.centreBox.from).toMatchObject({
      colour15: 0x0_36,
      colour3: 0x2_57,
      item: 'CAPITAL   \nSPACEPORT ',
      kind: 'aToZ',
      title: 'A TO Z COMPUTER'
    });
    for (const key of ['next', 'previous', 'read'] as const) {
      expect(s.headCommand(key).kind).toBe('ignored');
    }
  });

  test('the recovered panel inks both rows in the panel font, clearing plane 2 (`$04DA06`)', async () => {
    const doc = readDamoclesPanelDocument(
      await Bun.file('../payload/damocles/panel.json').json()
    );
    const s = await session({ carried: [A_TO_Z] });
    s.headCommand('open');
    vbls(s, TRANSITION_VBLS);
    const { pixels } = drawDamoclesPanel(
      doc,
      damoclesRecoveredPanelView(s.snapshot, content.doc)
    );
    const field = doc.fields.get('centre5Text')!;
    const font = doc.fonts.get(field.font)!;
    const plane2 = (x: number, y: number): boolean =>
      ((pixels[(y - 136) * 320 + x]! >> 2) & 1) === 1;
    const rows = ['CAPITAL   ', 'SPACEPORT '];
    let mismatches = 0;
    doc.centre.fiveRows.forEach((y, row) => {
      [...rows[row]!].forEach((character, index) => {
        const glyph = font.glyphs.get(character)!;
        glyph.forEach((bits, dy) =>
          [...bits].forEach((bit, dx) => {
            if (plane2(field.cells[index]! + dx, y + dy) !== (bit === '0')) {
              mismatches += 1;
            }
          })
        );
      });
    });
    expect(doc.centre.fiveRows).toEqual([170, 177]);
    expect(field.cells).toEqual([
      130, 136, 142, 148, 154, 160, 166, 172, 178, 184
    ]);
    expect(mismatches).toBe(0);
  });

  test('reads OUT OF RANGE in space', async () => {
    const s = await launchedIntoSpace(content, saved => ({
      ...saved,
      carried: [...saved.carried, A_TO_Z],
      headCommands: {
        ...saved.headCommands,
        box: { from: A_TO_Z_SLOT, fromItem: null, steps: 0, to: A_TO_Z_SLOT },
        open: { index: 0, item: 0, slot: A_TO_Z_SLOT }
      },
      residence: [
        ...saved.residence.filter(entry => entry.instance !== A_TO_Z),
        {
          instance: A_TO_Z,
          residence: { kind: 'carried', placementClass: 4 }
        }
      ]
    }));
    expect(s.snapshot.centreBox.from?.item).toBe('  OUT OF  \n  RANGE   ');
  });
});

describe('SIGHTS (#1213)', () => {
  test('is drawn while carried', async () => {
    expect((await session()).snapshot.screen.sights).toBe(false);
    expect((await session({ carried: [SIGHTS] })).snapshot.screen.sights).toBe(
      true
    );
  });

  test('two 8-by-2 bars about the view’s centre in colour 12, `$777`', () => {
    expect(SIGHTS_BARS).toEqual([
      { height: 2, width: 8, x: 144, y: 67 },
      { height: 2, width: 8, x: 168, y: 67 }
    ]);
    const screen = {
      dead: false,
      fade: 0,
      mask: 0,
      noise: false,
      sights: true,
      white: false
    };
    expect(sightsColour(screen)).toBe('#ffffff');
    expect(sightsColour({ ...screen, mask: 0x2_13 })).toBe('#b6db92');
    expect(sightsColour({ ...screen, fade: 7 })).toBe('#000000');
    expect(sightsColour({ ...screen, fade: 7, white: true })).toBe('#ffffff');
  });
});

const encoded = (snapshot: DamoclesSaveSnapshot, schema?: number): string => {
  const record = JSON.parse(
    encodeDamoclesSave({
      identity: identity(),
      savedAt: '2026-12-08T12:00:00Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot,
      where: 'ERIS'
    })
  ) as Record<string, unknown>;
  return JSON.stringify(
    schema === undefined ? record : { ...record, schemaVersion: schema }
  );
};
const decoded = (text: string): DamoclesSaveSnapshot =>
  decodeDamoclesSave(text, identity(), {
    catalogue: content.catalogue,
    documents: content.documents,
    poses: content.poses,
    strings: content.strings
  }).snapshot;

describe('the Damocles Save carries the new switches (#1213)', () => {
  test('both switches round-trip', async () => {
    expect(DAMOCLES_SAVE_SCHEMA_VERSION).toBeGreaterThanOrEqual(31);
    const saved = (await session({ switches: 0x82 })).captureResume();
    expect(decoded(encoded(saved)).switches).toBe(0x82);
  });
});
