import { beforeAll, describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import { TRANSITION_VBLS } from '../src/damocles/headCommands.ts';
import { centreBoxView } from '../src/damocles/panel.ts';
import type { Residence } from '../src/damocles/residence.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  decodeDamoclesSave,
  encodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import {
  ICARUS_SECONDS_LEFT,
  NOVABOMB,
  type DamoclesContent
} from '../src/damocles/session.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { launchedIntoSpace } from './damocles-space-harness.ts';
import { ObservedSession as DamoclesSession } from './damocles-story.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// The NOVABOMB and the body-destruction dispatcher `$04C8D2` (#627), against the #626 live
/// runs (docs/research/damocles-endgame.md): the four disguised detonators, a placed and a
/// carried bomb, and every dispatcher branch with its guards.

let content: DamoclesContent;

beforeAll(async () => {
  const catalogue = await loadCatalogue();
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

const SIDEBOARD = 84;
const DETONATORS = [84, 85, 86, 87].map(slot => `object-slot-${slot}`);
const AUTHORS_COMPUTER = 'object-slot-101';
const ICARUS = 'body-1';
const DION = 'body-4';
const GAEA = 'body-8';
const ERIS = 'body-11';
const DAMOCLES = 'body-29';

const carried = (instance: string) => ({
  instance,
  residence: { kind: 'carried' as const, placementClass: 4 }
});

/// The NOVABOMB placed on `body`, as a drop would leave it on the surface.
const bombOn = (body: string): { instance: string; residence: Residence } => ({
  instance: NOVABOMB,
  residence: {
    body,
    kind: 'surface',
    placementClass: 1,
    position: { x: 0, y: 0, z: 0 }
  }
});

interface Setup {
  readonly accepted?: boolean;
  /// Seconds before zero on the impact clock; the handover's by default.
  readonly before?: number;
  readonly carried?: readonly string[];
  readonly destroyed?: readonly string[];
  readonly drift?: number | null;
  /// The SIDEBOARD's panel open and at rest.
  readonly open?: boolean;
  readonly pose?: string;
  readonly residence?: readonly { instance: string; residence: Residence }[];
  readonly switches?: number;
}

/// A player at `pose` (ERIS's spaceport by default) with a Save's worth of endgame state.
const session = async (setup: Setup = {}): Promise<DamoclesSession> => {
  const first = await DamoclesSession.create(content);
  if (setup.pose !== undefined) {
    expect(first.switchToPose(setup.pose).kind).toBe('switched');
  }
  const saved = first.captureResume();
  const held = setup.carried ?? [];
  const accepted = setup.accepted ?? false;
  const snapshot: DamoclesSaveSnapshot = {
    ...saved,
    carried: held,
    destroyedBodies: setup.destroyed ?? [],
    drift: setup.drift ?? null,
    elapsed:
      setup.before === undefined
        ? saved.elapsed
        : content.doc.time.impactDeadlineSeconds - setup.before + 0.5,
    headCommands:
      setup.open === true
        ? {
            ...saved.headCommands,
            box: { from: SIDEBOARD, fromItem: null, steps: 0, to: SIDEBOARD },
            open: { index: 0, item: 0, slot: SIDEBOARD }
          }
        : saved.headCommands,
    residence: [
      ...saved.residence,
      ...held.map(carried),
      ...(setup.residence ?? [])
    ],
    script: {
      ...saved.script,
      gameplay: {
        ...saved.script.gameplay,
        assignmentCredits: accepted ? 10_000_000 : 0,
        carried: accepted ? [38] : []
      }
    },
    switches: setup.switches ?? 0
  };
  return DamoclesSession.create(content, snapshot);
};

/// Three detonators on and the SIDEBOARD open, so one `+` sets the fourth.
const primed = async (setup: Setup = {}): Promise<DamoclesSession> =>
  session({
    open: true,
    switches: 0x70,
    ...setup,
    carried: [`object-slot-${SIDEBOARD}`, ...(setup.carried ?? [])]
  });

const vbls = (s: DamoclesSession, count: number) => {
  for (let vbl = 0; vbl < count; vbl += 1) {
    s.advance(1 / 50);
  }
};

/// Advance in single frames, collecting each message as it begins.
const play = (s: DamoclesSession, seconds: number): string[] => {
  const shown: string[] = [];
  let last: string | null = s.line;
  for (let frame = 0; frame < seconds * 50; frame += 1) {
    s.advance(1 / 50);
    const id = s.line;
    if (id !== null && id !== last) {
      shown.push(id);
    }
    last = id;
  }
  return shown;
};

const cues = (s: DamoclesSession): string[] =>
  s
    .drainEffects()
    .flatMap(effect => (effect.type === 'sound-request' ? [effect.cue] : []));

describe('the NOVA TRIGGER switches', () => {
  test('each detonator opens its panel, and + and - set and clear its bit of $7872', async () => {
    const s = await session({ carried: DETONATORS });
    const opened = (): void => {
      expect(s.headCommand('open').kind).toBe('opened');
      vbls(s, TRANSITION_VBLS);
    };
    opened();
    expect(centreBoxView(s.snapshot.centreBox).panel).toMatchObject({
      field: '#eeaaaa',
      ground: '#cc0000',
      item: 'OFF',
      kind: 'switch',
      title: 'NOVA TRIGGER 1'
    });
    cues(s);
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0x08);
    expect(centreBoxView(s.snapshot.centreBox).panel?.item).toBe('ON');
    expect(cues(s)).toEqual(['throttle']);
    // `bset` finds the bit set: nothing happens, not even the click.
    expect(s.headCommand('next').kind).toBe('ignored');
    expect(cues(s)).toEqual([]);
    // `*` means nothing to a switch.
    expect(s.headCommand('read').kind).toBe('ignored');
    // The panel, not the head, takes the keys.
    s.rotateForward();
    expect(s.headCommand('previous').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0);
    expect(s.headCommand('next').kind).toBe('switched');
    for (const [title, bits] of [
      ['NOVA TRIGGER 2', 0x18],
      ['NOVA TRIGGER 3', 0x38]
    ] as const) {
      opened();
      expect(centreBoxView(s.snapshot.centreBox).panel?.title).toBe(title);
      s.headCommand('next');
      expect(s.snapshot.switches).toBe(bits);
      s.rotateForward();
    }
  });

  test('keys wait for the panel to scroll in', async () => {
    const s = await session({ carried: DETONATORS });
    s.headCommand('open');
    vbls(s, TRANSITION_VBLS - 1);
    expect(s.headCommand('next').kind).toBe('ignored');
    vbls(s, 1);
    expect(s.headCommand('next').kind).toBe('switched');
  });

  test('a bit outlives its switch: dropping it closes the panel and leaves the bit set', async () => {
    const s = await session({ carried: [DETONATORS[1]!], pose: 'dion-2-3' });
    s.headCommand('open');
    vbls(s, TRANSITION_VBLS);
    s.headCommand('next');
    expect(s.drop().kind).toBe('dropped');
    expect(s.snapshot.headCommands.open).toBeNull();
    expect(s.snapshot.switches).toBe(0x10);
  });

  test('the fourth switch with the bomb where it starts destroys GAEA and fires $0E', async () => {
    const s = await session({ carried: DETONATORS });
    for (let index = 0; index < 4; index += 1) {
      s.headCommand('open');
      vbls(s, TRANSITION_VBLS);
      s.headCommand('next');
      s.rotateForward();
    }
    const saved = s.captureResume();
    expect(saved.switches).toBe(0x78);
    expect(saved.destroyedBodies).toEqual([GAEA]);
    expect(saved.removedResidents).toContain(NOVABOMB);
    expect(saved.debrisPasses).toBe(64);
    expect(s.dispatched.has(0x0e)).toBe(true);
    // `$0E`'s 250-frame wait, then the report and the shared epilogue.
    expect(play(s, 25)).toEqual([
      presentedText(content.strings, 'script14-inline-1')!,
      presentedText(content.strings, 'script14-inline-2')!,
      presentedText(content.strings, 'script14-inline-3')!,
      presentedText(content.strings, 'script14-inline-4')!,
      ''
    ]);
    expect(s.snapshot.screen.dead).toBe(false);
  });
});

describe('detonating the NOVABOMB', () => {
  test('a failed Body removal restores the NOVABOMB and leaves the final switch off', async () => {
    const s = await primed({ accepted: true, residence: [bombOn(DAMOCLES)] });
    try {
      const before = s.snapshot;
      s.drainEffects();
      const residents = s['residents'];
      const remove = residents.remove.bind(residents);
      residents.remove = (keys, preserve) => {
        remove(keys, preserve);
        if (preserve) {
          expect(residents.isRemoved(NOVABOMB)).toBe(true);
          throw new Error('interrupted Body removal');
        }
      };
      expect(() => s.headCommand('next')).toThrow('interrupted Body removal');
      expect(s.snapshot).toEqual(before);
      expect(s.dispatched.has(0x12)).toBe(false);
      expect(s.drainEffects()).toEqual([]);
    } finally {
      await s.close();
    }
  });

  test('placed on DAMOCLES, it saves ERIS: $12 and the promised reward', async () => {
    const s = await primed({ accepted: true, residence: [bombOn(DAMOCLES)] });
    s.headCommand('next');
    expect(s.snapshot.destroyedBodies).toEqual([DAMOCLES]);
    expect(s.snapshot.removedResidents).toContain(NOVABOMB);
    expect(s.dispatched.has(0x12)).toBe(true);
    expect(play(s, 30)).toEqual([
      presentedText(content.strings, 'script16-inline-5')!,
      presentedText(content.strings, 'script16-inline-6')!,
      presentedText(content.strings, 'script16-inline-7')!,
      ''
    ]);
    // 9,000 and the promised 10 million.
    expect(s.snapshot.balance).toBe(1_000_900_000);
    // DAMOCLES is gone, so zero on the clock destroys nothing and ERIS stands.
    const after = await DamoclesSession.create(content, {
      ...s.captureResume(),
      elapsed: content.doc.time.impactDeadlineSeconds + 5
    });
    after.advance(1);
    expect(after.snapshot.destroyedBodies).toEqual([DAMOCLES]);
    expect(after.snapshot.impactPassed).toBe(false);
  });

  test('on DIALIS it reads as no bomb and never goes off', async () => {
    const s = await primed({ residence: [bombOn('body-0')] });
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.switches).toBe(0x78);
    expect(s.snapshot.destroyedBodies).toEqual([]);
    expect(s.snapshot.removedResidents).not.toContain(NOVABOMB);
  });

  test('carried on ERIS, it destroys ERIS and kills the player with $23', async () => {
    const s = await primed({ carried: [NOVABOMB] });
    cues(s);
    s.headCommand('next');
    const saved = s.captureResume();
    expect(saved.destroyedBodies).toEqual([ERIS]);
    expect(saved.carried).toEqual([`object-slot-${SIDEBOARD}`]);
    expect(saved.removedResidents).toContain(NOVABOMB);
    expect(saved.encounter?.dead).toBe(true);
    // The marker asks for `$23` first, so `$22` finds the request taken.
    expect(s.line).toBe('system-string-35');
    expect(cues(s)).toContain('blown-up');
    // The death loop holds `$13` before it presents anything.
    expect(s.dispatched.has(0x13)).toBe(false);
    expect(saved.debrisPasses).toBe(0);
  });

  test('the bomb explodes from anywhere: placed on GAEA while the player stands on ERIS', async () => {
    const s = await primed({ residence: [bombOn(GAEA)] });
    s.headCommand('next');
    expect(s.snapshot.destroyedBodies).toEqual([GAEA]);
    expect(s.snapshot.screen.dead).toBe(false);
  });

  test('a second detonation finds no bomb', async () => {
    const s = await primed({ residence: [bombOn(GAEA)] });
    s.headCommand('next');
    s.headCommand('previous');
    s.headCommand('next');
    expect(s.snapshot.destroyedBodies).toEqual([GAEA]);
  });
});

describe('the body-destruction dispatcher $04C8D2', () => {
  test('ICARUS with at least 5,990 s left arms the drift from the clock and fires $10', async () => {
    const s = await session({ accepted: true, before: ICARUS_SECONDS_LEFT });
    expect(s.snapshot.impact.seconds).toBe(-ICARUS_SECONDS_LEFT);
    s.dispatchDestruction(ICARUS);
    expect(s.snapshot.destroyedBodies).toEqual([ICARUS]);
    expect(s.snapshot.drift).toBe(-ICARUS_SECONDS_LEFT);
    expect(s.dispatched.has(0x10)).toBe(true);
    expect(s.dispatched.has(0x11)).toBe(false);
    expect(play(s, 40)).toEqual([
      presentedText(content.strings, 'script16-inline-1')!,
      presentedText(content.strings, 'script16-inline-2')!,
      presentedText(content.strings, 'script16-inline-3')!,
      presentedText(content.strings, 'script16-inline-4')!,
      '',
      presentedText(content.strings, 'script16-inline-5')!,
      presentedText(content.strings, 'script16-inline-6')!,
      presentedText(content.strings, 'script16-inline-7')!,
      ''
    ]);
    // Lloyds' 25 million and the promised 10.
    expect(s.snapshot.balance).toBe(3_500_900_000);
  });

  test('ICARUS a second later is too late: $11, and no drift', async () => {
    const s = await session({
      accepted: true,
      before: ICARUS_SECONDS_LEFT - 1
    });
    s.dispatchDestruction(ICARUS);
    expect(s.snapshot.drift).toBeNull();
    expect(s.dispatched.has(0x10)).toBe(false);
    expect(s.dispatched.has(0x11)).toBe(true);
    expect(play(s, 15)).toEqual([
      presentedText(content.strings, 'script17-inline-1')!,
      presentedText(content.strings, 'script17-inline-2')!,
      ''
    ]);
  });

  test('$11 says nothing to a player who never accepted the offer', async () => {
    const s = await session({ before: 100 });
    s.dispatchDestruction(ICARUS);
    expect(s.dispatched.has(0x11)).toBe(true);
    expect(play(s, 10)).toEqual([]);
  });

  test('ICARUS in time with ERIS gone arms the drift and fires nothing', async () => {
    const s = await session({
      before: 7000,
      destroyed: [ERIS],
      pose: 'gaea-ur-city-4-2'
    });
    s.dispatchDestruction(ICARUS);
    expect(s.snapshot.drift).toBe(-7000);
    expect(s.dispatched.has(0x10)).toBe(false);
  });

  test('ICARUS with DAMOCLES gone or the drift armed is only marked', async () => {
    for (const setup of [
      { destroyed: [DAMOCLES] },
      { drift: -4660 }
    ] satisfies Setup[]) {
      const s = await session({ before: 7000, ...setup });
      s.dispatchDestruction(ICARUS);
      expect(s.snapshot.destroyedBodies).toContain(ICARUS);
      expect(s.snapshot.drift).toBe(setup.drift ?? null);
      expect(s.dispatched.has(0x10)).toBeFalse();
      expect(s.dispatched.has(0x11)).toBeFalse();
    }
  });

  test('DAMOCLES fires $12 only with ERIS alive, no drift and the clock negative', async () => {
    const fired = async (setup: Setup) => {
      const s = await session({ pose: 'gaea-ur-city-4-2', ...setup });
      s.dispatchDestruction(DAMOCLES);
      expect(s.snapshot.destroyedBodies).toContain(DAMOCLES);
      return s.dispatched.has(0x12);
    };
    expect(await fired({ before: 1 })).toBe(true);
    expect(await fired({ before: 1, destroyed: [ERIS] })).toBe(false);
    expect(await fired({ before: 1, drift: -4660 })).toBe(false);
    expect(await fired({ before: 0 })).toBe(false);
  });

  test('ERIS fires $13 with DAMOCLES alive and no drift', async () => {
    const fired = async (setup: Setup) => {
      const s = await session({ pose: 'gaea-ur-city-4-2', ...setup });
      s.dispatchDestruction(ERIS);
      return s.dispatched.has(0x13);
    };
    expect(await fired({})).toBe(true);
    expect(await fired({ destroyed: [DAMOCLES] })).toBe(false);
    expect(await fired({ drift: -4660 })).toBe(false);
    const s = await session({ pose: 'gaea-ur-city-4-2' });
    s.dispatchDestruction(ERIS);
    expect(play(s, 25)).toEqual([
      presentedText(content.strings, 'script19-inline-1')!,
      presentedText(content.strings, 'script19-inline-2')!,
      presentedText(content.strings, 'script19-inline-3')!,
      presentedText(content.strings, 'script19-inline-4')!,
      ''
    ]);
  });

  test('GAEA always fires $0E, and DION $1B unless the AUTHORS COMPUTER rests there', async () => {
    const gaea = await session();
    gaea.dispatchDestruction(GAEA);
    expect(gaea.dispatched.has(0x0e)).toBe(true);
    // The computer starts on DION (`$753C` = `$102000DE`).
    const dion = await session();
    dion.dispatchDestruction(DION);
    expect(dion.snapshot.destroyedBodies).toEqual([DION]);
    expect(dion.dispatched.has(0x1b)).toBe(false);
    expect(dion.snapshot.removedResidents).toContain(AUTHORS_COMPUTER);
    const taken = await session({ carried: [AUTHORS_COMPUTER] });
    taken.dispatchDestruction(DION);
    expect(taken.dispatched.has(0x1b)).toBe(true);
    expect(play(taken, 25)).toEqual([
      presentedText(content.strings, 'script27-inline-1')!,
      presentedText(content.strings, 'script27-inline-2')!,
      presentedText(content.strings, 'script27-inline-3')!,
      presentedText(content.strings, 'script27-inline-4')!,
      ''
    ]);
  });

  test('a Body already destroyed is left alone', async () => {
    const s = await session({ destroyed: [GAEA] });
    s.dispatchDestruction(GAEA);
    expect(s.snapshot.destroyedBodies).toEqual([GAEA]);
    expect(s.dispatched.has(0x0e)).toBe(false);
  });

  test('the 30th destruction kills a player on its Body before $1A can present', async () => {
    const others = Array.from(
      { length: 30 },
      (_, index) => `body-${index}`
    ).filter(id => id !== ERIS);
    // MIDAS last but one, since it fires nothing that would hold the message row.
    const s = await session({
      destroyed: others.filter(id => id !== 'body-2')
    });
    s.dispatchDestruction('body-2');
    expect(s.snapshot.destroyedBodies).toHaveLength(29);
    expect(s.dispatched.has(0x1a)).toBe(false);
    s.dispatchDestruction(ERIS);
    expect(s.snapshot.destroyedBodies).toHaveLength(30);
    expect(s.line).toBe('system-string-35');
    expect(s.dispatched.has(0x1a)).toBe(false);
  });

  test('stacked EXPLOSIVEs destroy the blast Body only when seven others go with the armed one', async () => {
    const s = await session({ pose: 'gaea-ur-city-4-2' });
    s.explosiveBlast(ERIS, 6);
    expect(s.snapshot.destroyedBodies).toEqual([]);
    s.explosiveBlast(ERIS, 7);
    expect(s.snapshot.destroyedBodies).toEqual([ERIS]);
    expect(s.dispatched.has(0x13)).toBe(true);
  });
});

const inSpace = async (
  change: (saved: DamoclesSaveSnapshot) => DamoclesSaveSnapshot
): Promise<DamoclesSession> => launchedIntoSpace(content, change);

const armedInSpace = async (
  held: readonly string[],
  destroyed: readonly string[] = []
): Promise<DamoclesSession> =>
  inSpace(saved => ({
    ...saved,
    carried: [...held, ...saved.carried],
    destroyedBodies: destroyed,
    headCommands: {
      ...saved.headCommands,
      box: { from: SIDEBOARD, fromItem: null, steps: 0, to: SIDEBOARD },
      open: { index: 0, item: 0, slot: SIDEBOARD }
    },
    residence: [...saved.residence, ...held.map(carried)],
    switches: 0x70
  }));

describe('in space', () => {
  test('a carried bomb destroys no Body and kills the player with $22', async () => {
    const s = await armedInSpace([`object-slot-${SIDEBOARD}`, NOVABOMB]);
    expect(s.headCommand('next').kind).toBe('switched');
    expect(s.snapshot.destroyedBodies).toEqual([]);
    expect(s.snapshot.removedResidents).toContain(NOVABOMB);
    expect(s.line).toBe('system-string-34');
    expect(s.captureResume().encounter?.dead).toBe(true);
  });

  test('a placed bomb still goes off, and the 30th Body fires $1A to a player who survives', async () => {
    const others = Array.from(
      { length: 30 },
      (_, index) => `body-${index}`
    ).filter(id => id !== GAEA);
    const s = await armedInSpace([`object-slot-${SIDEBOARD}`], others);
    s.headCommand('next');
    expect(s.snapshot.destroyedBodies).toHaveLength(30);
    expect(s.snapshot.screen.dead).toBe(false);
    expect(s.dispatched.has(0x0e)).toBe(true);
    // Both Runs start, and the first report to reach the display owns it.
    expect(s.dispatched.has(0x1a)).toBeTrue();
    expect(s.line).toBe(presentedText(content.strings, 'script26-inline-1')!);
    expect(play(s, 200)).toEqual([
      presentedText(content.strings, 'script26-inline-2')!,
      presentedText(content.strings, 'script26-inline-3')!,
      presentedText(content.strings, 'script14-inline-1')!,
      presentedText(content.strings, 'script14-inline-2')!,
      presentedText(content.strings, 'script14-inline-3')!,
      presentedText(content.strings, 'script14-inline-4')!,
      '',
      presentedText(content.strings, 'script26-inline-4')!,
      presentedText(content.strings, 'script26-inline-5')!,
      presentedText(content.strings, 'script26-inline-6')!,
      presentedText(content.strings, 'script26-inline-7')!
    ]);
    expect(s.dispatched.has(0x1a)).toBe(true);
  }, 30_000);
});

describe('zero on the clock after the dispatcher', () => {
  test('with ERIS gone, the comet passes: nothing more is destroyed, $0F stays armed, $7A82 latches', async () => {
    const s = await session({
      before: 2,
      destroyed: [ERIS],
      pose: 'gaea-ur-city-4-2'
    });
    s.advance(3);
    expect(s.snapshot.destroyedBodies).toEqual([ERIS]);
    expect(s.snapshot.impactPassed).toBe(true);
    expect(s.dispatched.has(0x0f)).toBe(false);
  });
});

const identity = () => damoclesSaveIdentity(content.catalogue, 'test');

const encoded = (snapshot: DamoclesSaveSnapshot, schemaVersion?: number) => {
  const record = JSON.parse(
    encodeDamoclesSave({
      identity: identity(),
      savedAt: '2026-09-29T19:00:00Z',
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot,
      where: 'ERIS'
    })
  ) as Record<string, unknown>;
  if (schemaVersion !== undefined) {
    record['schemaVersion'] = schemaVersion;
  }
  return JSON.stringify(record);
};
const decoded = (text: string) =>
  decodeDamoclesSave(text, identity(), {
    catalogue: content.catalogue,
    documents: content.documents,
    poses: content.poses,
    strings: content.strings
  }).snapshot;

describe('the NOVABOMB Save', () => {
  test('carries the switch bits, an open switch and the detonated bomb', async () => {
    const s = await primed({ residence: [bombOn(GAEA)] });
    const before = decoded(encoded(s.captureResume()));
    expect(before.switches).toBe(0x70);
    expect(before.headCommands.open).toEqual({
      index: 0,
      item: 0,
      slot: SIDEBOARD
    });
    const restored = await DamoclesSession.create(content, before);
    restored.headCommand('next');
    const after = decoded(encoded(restored.captureResume()));
    expect(after.switches).toBe(0x78);
    expect(after.destroyedBodies).toEqual([GAEA]);
    expect(after.removedResidents).toContain(NOVABOMB);
  });

  test('refuses switch bits no ported switch sets', async () => {
    const saved = (await session()).captureResume();
    expect(() => decoded(encoded({ ...saved, switches: 0x04 }))).toThrow(
      'switch bits name a switch the port does not open'
    );
  });
});
