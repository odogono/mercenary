import { beforeAll, describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import {
  BOOK_SLOT,
  MAGIC_CRYSTAL_SLOT,
  NEW_GAME_BALANCE
} from '../src/damocles/gameplay.ts';
import { cashReadout } from '../src/damocles/panel.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  decodeDamoclesSave,
  encodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import { type DamoclesContent } from '../src/damocles/session.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import {
  COLOURFUL_MASK,
  ENDING_TRIGGERS,
  WISH_DRIFT
} from './damocles-original/scripts.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { ObservedSession as DamoclesSession } from './damocles-story.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// The BOOK's wishes with the MAGIC CRYSTAL carried (#625), against the note's two live runs
/// (docs/research/damocles-endgame.md): `wish --page 5 --then-impact` and `--page 3`, both from
/// `gaea-ur-city-4-2` with the first offer accepted at 10 million.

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

const BOOK = `object-slot-${BOOK_SLOT}`;
const CRYSTAL = `object-slot-${MAGIC_CRYSTAL_SLOT}`;
const SANDWICH = 'object-slot-219';
const IMPACT = 15;

/// A player on GAEA carrying the BOOK open at `page`, and the crystal unless `crystal` is false.
const reading = async (
  page: number,
  options: {
    readonly accepted?: boolean;
    readonly crystal?: boolean;
    readonly with?: (saved: DamoclesSaveSnapshot) => DamoclesSaveSnapshot;
  } = {}
): Promise<DamoclesSession> => {
  const accepted = options.accepted ?? true;
  const crystal = options.crystal ?? true;
  const first = await DamoclesSession.create(content);
  expect(first.switchToPose('gaea-ur-city-4-2').kind).toBe('switched');
  const saved = first.captureResume();
  const carried = crystal ? [BOOK, CRYSTAL] : [BOOK];
  const snapshot: DamoclesSaveSnapshot = {
    ...saved,
    carried,
    headCommands: {
      ...saved.headCommands,
      box: {
        ...saved.headCommands.box,
        from: BOOK_SLOT,
        fromItem: null,
        steps: 0,
        to: BOOK_SLOT
      },
      open: { index: page, item: page, slot: BOOK_SLOT }
    },
    residence: [
      ...saved.residence,
      ...carried.map(instance => ({
        instance,
        residence: { kind: 'carried' as const, placementClass: 4 }
      }))
    ],
    script: {
      ...saved.script,
      gameplay: {
        ...saved.script.gameplay,
        assignmentCredits: accepted ? 10_000_000 : 0,
        carried: accepted ? [38] : []
      }
    }
  };
  return DamoclesSession.create(content, options.with?.(snapshot) ?? snapshot);
};

/// Advance in single frames, collecting each message as it begins, until `done` or `seconds`.
const play = (
  session: DamoclesSession,
  seconds: number,
  done: (session: DamoclesSession) => boolean = () => false
): string[] => {
  const shown: string[] = [];
  let last: string | null = session.line;
  for (let frame = 0; frame < seconds * 50; frame += 1) {
    session.advance(1 / 50);
    const id = session.line;
    if (id !== null && id !== last) {
      shown.push(id);
    }
    last = id;
    if (done(session)) {
      break;
    }
  }
  return shown;
};

/// Read the open page, and play until the page's body has presented and the action has run.
const readPage = (session: DamoclesSession): string[] => {
  expect(session.headCommand('read').kind).toBe('read');
  return play(session, 6, s => s.line?.startsWith('document') === false);
};

/// How far a rotation accumulator has moved, across its wrap.
const turned = (from: number, to: number) => (to - from) >>> 0;

/// The session carried on at `deadline - 2`, as the probe pokes the clock.
const nearZero = async (session: DamoclesSession): Promise<DamoclesSession> =>
  DamoclesSession.create(content, {
    ...session.captureResume(),
    elapsed: content.doc.time.impactDeadlineSeconds - 2
  });

describe('BOOK page 5, SAVE BOTH ERIS AND DAMOCLES', () => {
  test('arms the drift at once, then Lloyds and the State President pay', async () => {
    const session = await reading(5);
    readPage(session);
    expect(session.snapshot.drift).toBe(WISH_DRIFT);
    expect(session.snapshot.drift).toBe(-4660);
    expect(session.snapshot.carried).toEqual([BOOK]);
    expect(session.snapshot.removedResidents).toContain(CRYSTAL);
    expect(session.dispatched.has(60)).toBe(true);
    expect(session.line).toBe(
      presentedText(content.strings, 'script21-inline-1')!
    );
    expect(session.drainEffects()).toContainEqual({
      cue: 'spell',
      type: 'sound-request'
    });
    const shown = play(session, 60);
    expect(shown).toEqual([
      '',
      presentedText(content.strings, 'script60-inline-1')!,
      presentedText(content.strings, 'script60-inline-2')!,
      presentedText(content.strings, 'script60-inline-3')!,
      presentedText(content.strings, 'script60-inline-4')!,
      presentedText(content.strings, 'script60-inline-5')!,
      '',
      presentedText(content.strings, 'script16-inline-5')!,
      presentedText(content.strings, 'script16-inline-6')!,
      presentedText(content.strings, 'script16-inline-7')!,
      ''
    ]);
    // 9,000, then Lloyds' 25 million, then the promised 10 million: `$7C42` = `0035 0090 0000`.
    expect(session.snapshot.balance).toBe(3_500_900_000);
    expect(cashReadout(session.snapshot.balance)).toBe('035,009,000.00');
    expect(session.drainEffects()).toContainEqual({
      cue: 'credit',
      type: 'sound-request'
    });
  }, 30_000);

  test('then at zero nothing is destroyed, the latch rises and no trigger fires', async () => {
    const session = await reading(5);
    readPage(session);
    play(session, 60);
    const later = await nearZero(session);
    const shown = play(later, 8);
    const saved = later.captureResume();
    expect(saved.destroyedBodies).toEqual([]);
    expect(saved.impactPassed).toBe(true);
    expect(later.dispatched.has(IMPACT)).toBe(false);
    expect(shown).toEqual([]);
    expect(later.snapshot.screen.dead).toBe(false);
  });
});

describe('BOOK page 3, SAVE ERIS FROM DAMOCLES', () => {
  test('destroys DAMOCLES at once, then the State President pays the reward', async () => {
    const session = await reading(3);
    readPage(session);
    const saved = session.captureResume();
    expect(saved.destroyedBodies).toEqual(['body-29']);
    expect(saved.destroyedBodies).toHaveLength(1);
    expect(saved.drift).toBeNull();
    expect(session.dispatched.has(23)).toBe(true);
    // The marker, not the dispatcher: `$12` stays armed.
    expect(session.dispatched.has(18)).toBe(false);
    expect(session.line).toBe(
      presentedText(content.strings, 'script21-inline-1')!
    );
    const shown = play(session, 40);
    expect(shown).toEqual([
      '',
      presentedText(content.strings, 'script23-inline-1')!,
      presentedText(content.strings, 'script23-inline-2')!,
      presentedText(content.strings, 'script23-inline-3')!,
      presentedText(content.strings, 'script16-inline-7')!,
      ''
    ]);
    expect(cashReadout(session.snapshot.balance)).toBe('010,009,000.00');
  });

  test('without the offer accepted, the President cannot understand', async () => {
    const session = await reading(3, { accepted: false });
    readPage(session);
    const shown = play(session, 40);
    expect(shown.slice(-3)).toEqual([
      presentedText(content.strings, 'script16-inline-10')!,
      presentedText(content.strings, 'script16-inline-11')!,
      ''
    ]);
    expect(session.snapshot.balance).toBe(NEW_GAME_BALANCE);
  });

  test('then at zero ERIS survives, the latch stays clear and nothing fires', async () => {
    const session = await reading(3);
    readPage(session);
    play(session, 40);
    const later = await nearZero(session);
    const shown = play(later, 8);
    const saved = later.captureResume();
    expect(saved.destroyedBodies).toEqual(['body-29']);
    expect(saved.impactPassed).toBe(false);
    expect(later.dispatched.has(IMPACT)).toBe(false);
    expect(shown).toEqual([]);
  });
});

describe('the deferred Read and its guards', () => {
  test('a Read without the crystal only reads the page', async () => {
    const session = await reading(5, { crystal: false });
    readPage(session);
    play(session, 2);
    expect(session.snapshot.drift).toBeNull();
    expect(session.captureResume().script.display.wish).toBe(false);
    expect(session.dispatched.has(60)).toBe(false);
  });

  test('the page action waits for the body, and a second Read is refused meanwhile', async () => {
    const session = await reading(5);
    expect(session.headCommand('read').kind).toBe('read');
    session.advance(1 / 50);
    expect(session.line).toBe(`document-${BOOK_SLOT}-5`);
    expect(session.captureResume().script.display.wish).toBe(true);
    expect(session.snapshot.drift).toBeNull();
    expect(session.headCommand('read').kind).toBe('ignored');
    // Two blocks: 200 frames, then 50 for the one character left.
    play(session, 4.9);
    expect(session.snapshot.drift).toBeNull();
    play(session, 0.2);
    expect(session.snapshot.drift).toBe(WISH_DRIFT);
  });

  test('a crystal dropped before the body ends buys nothing', async () => {
    const session = await reading(5);
    expect(session.headCommand('read').kind).toBe('read');
    session.advance(1 / 50);
    // Rotate the crystal to the head and put it down while the body presents.
    expect(session.rotateForward().kind).toBe('rotated');
    play(session, 0.5);
    expect(session.drop().kind).toBe('dropped');
    play(session, 6);
    expect(session.snapshot.drift).toBeNull();
    expect(session.captureResume().script.display.wish).toBe(false);
    expect(session.dispatched.has(60)).toBe(false);
  });

  test('pages 3 and 5 keep the crystal once a Body is gone or the drift is armed', async () => {
    const drifted = await reading(3, {
      with: saved => ({ ...saved, drift: WISH_DRIFT })
    });
    readPage(drifted);
    expect(drifted.captureResume().destroyedBodies).toEqual([]);
    expect(drifted.snapshot.carried).toContain(CRYSTAL);
    expect(drifted.dispatched.has(23)).toBe(false);
    const gone = await reading(5, {
      with: saved => ({ ...saved, destroyedBodies: ['body-11'] })
    });
    readPage(gone);
    expect(gone.snapshot.drift).toBeNull();
    expect(gone.snapshot.carried).toContain(CRYSTAL);
    expect(gone.dispatched.has(60)).toBe(false);
  });

  test('the TITLE has no action and keeps the crystal', async () => {
    const session = await reading(0);
    readPage(session);
    play(session, 1);
    expect(session.snapshot.carried).toEqual([BOOK, CRYSTAL]);
    expect(session.captureResume().script.display.wish).toBe(false);
    expect(ENDING_TRIGGERS.every(index => session.dispatched.has(index))).toBe(
      false
    );
  });
});

describe('the other pages', () => {
  test('page 1 gives the CHEESE SANDWICH at the head and takes the crystal first', async () => {
    const session = await reading(1);
    readPage(session);
    expect(session.snapshot.carried).toEqual([SANDWICH, BOOK]);
    expect(session.snapshot.removedResidents).toContain(CRYSTAL);
    expect(session.dispatched.has(21)).toBe(true);
    expect(session.line).toBe(
      presentedText(content.strings, 'script21-inline-1')!
    );
    const cues = session
      .drainEffects()
      .filter(effect => effect.type === 'sound-request')
      .map(effect => effect.cue);
    expect(cues.slice(-2)).toEqual(['take', 'spell']);
  });

  test('page 2 pays a million credits after the grant line', async () => {
    const session = await reading(2);
    readPage(session);
    expect(session.dispatched.has(22)).toBe(true);
    play(session, 6);
    expect(cashReadout(session.snapshot.balance)).toBe('001,009,000.00');
  });

  test('page 4 runs the clock four times slower, and a Save keeps the rate', async () => {
    const session = await reading(4);
    readPage(session);
    expect(session.captureResume().clockLevel).toBe(8);
    const before = session.snapshot.impact.seconds;
    // The second in progress keeps half its share of a second four times as long, so in eight
    // Session seconds exactly two clock seconds pass whatever the phase.
    session.advance(8);
    expect(session.snapshot.impact.seconds - before).toBe(2);
    const identity = damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    );
    const decoded = decodeDamoclesSave(
      encodeDamoclesSave({
        identity,
        savedAt: '2026-09-29T00:00:00.000Z',
        schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
        snapshot: session.captureResume(),
        where: 'GAEA'
      }),
      identity,
      { catalogue: content.catalogue, strings: content.strings }
    );
    expect(decoded.snapshot.clockLevel).toBe(8);
    const restored = await DamoclesSession.create(content, decoded.snapshot);
    const resumed = restored.snapshot.impact.seconds;
    restored.advance(4);
    expect(restored.snapshot.impact.seconds - resumed).toBe(1);
  });

  test('page 4 moves the Body a quarter as fast', async () => {
    const quick = await reading(0);
    const slow = await reading(4);
    readPage(quick);
    readPage(slow);
    const quickStart = quick.snapshot.bodyTurn;
    const slowStart = slow.snapshot.bodyTurn;
    quick.advance(4);
    slow.advance(4);
    expect(turned(slowStart, slow.snapshot.bodyTurn)).toBeGreaterThan(0);
    expect(
      Math.abs(
        turned(quickStart, quick.snapshot.bodyTurn) / 4 -
          turned(slowStart, slow.snapshot.bodyTurn)
      )
    ).toBeLessThanOrEqual(200);
  });

  test('page 6 makes the universe more colourful', async () => {
    const session = await reading(6);
    readPage(session);
    expect(session.snapshot.screen.mask).toBe(COLOURFUL_MASK);
    expect(session.dispatched.has(21)).toBe(true);
  });

  test("page 7 tells how to use the author's computer", async () => {
    const session = await reading(7);
    readPage(session);
    const shown = play(session, 10);
    expect(shown.slice(0, 2)).toEqual([
      '',
      presentedText(content.strings, 'script24-inline-1')!
    ]);
  });

  test('page 8 refuses a miracle with the bump and still takes the crystal', async () => {
    const session = await reading(8);
    readPage(session);
    expect(session.line).toBe(
      presentedText(content.strings, 'script25-inline-1')!
    );
    expect(session.snapshot.carried).toEqual([BOOK]);
    const cues = session
      .drainEffects()
      .filter(effect => effect.type === 'sound-request')
      .map(effect => effect.cue);
    expect(cues).toContain('bump');
    expect(cues).not.toContain('spell');
  });
});

describe('the wish Save', () => {});
