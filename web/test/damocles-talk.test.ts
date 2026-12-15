import { describe, expect, test } from 'bun:test';

import { displayCells, documentMessageId } from '../src/damocles/display.ts';
import {
  BALANCE_MODULUS,
  BOOK_SLOT,
  LOTTERY_TICKET_SLOT,
  MAGIC_CRYSTAL_SLOT,
  NEW_GAME_BALANCE,
  NEW_GAME_NOISE,
  NOISE_WORDS,
  OFFER_KEY_SLOT,
  initialGameplayState,
  settleCarried,
  stepNoise,
  zapNoise
} from '../src/damocles/gameplay.ts';
import { stMakeCode } from '../src/damocles/keys.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import {
  DamoclesTalk,
  type DamoclesTalkSnapshot,
  type DialogueEffect
} from '../src/damocles/talk/host.ts';
import { DAMOCLES_TALK_SCRIPTS } from '../src/damocles/talk/scripts.ts';
import {
  DamoclesWorldPort,
  type DamoclesTalkSession,
  type TalkGameplayState
} from '../src/damocles/talk/worldPort.ts';
import { parseTalkSave } from '../src/talk/save.ts';
import {
  fireTrigger,
  initialScriptState,
  latchKey,
  runFrame,
  type ScriptRules,
  type ScriptTransition
} from './damocles-original/script.ts';
import {
  CASINO_WIN_BELOW,
  COMPUTER_TRIGGERS,
  DESTRUCTION_TRIGGERS,
  ENDING_TRIGGERS,
  FOURTH_OFFER_BELOW,
  LANDING_RANDOM_BELOW,
  LANDING_TRIGGERS,
  LOTTERY_DRAW_BELOW,
  OFFER_ACCEPTED_FLAG,
  OTHER_LOCATION_TRIGGERS,
  SCRIPT_FOR_TRIGGER,
  TOLOSA_VISITED_FLAG,
  TRIGGER_FOR_RESIDENT,
  leadingWordDigits
} from './damocles-original/scripts.ts';

const strings = parseDamoclesStrings(
  await Bun.file('../payload/damocles/strings.json').json()
);
const entrance = 3;
const briefing = 4;

class TestWorld {
  gameplay: TalkGameplayState = {
    ...initialGameplayState(),
    assignmentCredits: 0
  };
  body: number | null = null;
  document = '';
  crystal = false;
  wishes = 0;
  location: number | null = null;
  secondWord: number | null = null;
  ticket = false;
  word = FOURTH_OFFER_BELOW;
}

/// The candidate gets completed World Events and makes requests against a
/// separate world. The old engine only supplies expected observations.
class Visit extends TestWorld implements DamoclesTalkSession {
  readonly dialogue: DamoclesTalk;
  readonly effects: DialogueEffect[] = [];

  constructor(saved?: { dialogue: DamoclesTalkSnapshot; world: TestWorld }) {
    super();
    if (saved) {
      Object.assign(this, saved.world);
    }
    this.dialogue = new DamoclesTalk(
      this,
      effect => this.effects.push(effect),
      saved?.dialogue
    );
  }

  messageText(id: string): string {
    return id.startsWith('document-')
      ? this.document
      : presentedText(strings, id)!;
  }

  grantWish(): void {
    if (this.crystal) {
      this.crystal = false;
      this.wishes++;
    }
  }

  get balance(): number {
    return this.gameplay.balance;
  }

  get draws(): number {
    return this.gameplay.noise - NEW_GAME_NOISE;
  }

  get noiseWords(): Uint16Array {
    const noise = new Uint16Array(NOISE_WORDS).fill(this.word);
    noise[NEW_GAME_NOISE + 1] = this.secondWord ?? this.word;
    return noise;
  }

  carriesSlot(slot: number): boolean {
    return (
      (this.crystal && slot === MAGIC_CRYSTAL_SLOT) ||
      this.gameplay.carried.includes(slot) ||
      (this.ticket && slot === LOTTERY_TICKET_SLOT)
    );
  }

  landedBody(): number | null {
    return this.body;
  }

  land(body: number): void {
    this.body = body;
    this.dialogue.host.deliver([{ body, kind: 'landed' }]);
  }

  locationTrigger(): number | null {
    return this.location;
  }

  fire(trigger: number): void {
    // The old ENDING_TRIGGERS groups BOOK page actions with trigger 18.
    const kind = COMPUTER_TRIGGERS.includes(trigger)
      ? 'computer'
      : ENDING_TRIGGERS.includes(trigger) && trigger !== 18
        ? 'wish'
        : 'ending';
    this.dialogue.host.deliver([{ kind, trigger }]);
  }

  enter(trigger: number | null): void {
    this.location = trigger;
    this.dialogue.host.deliver([{ kind: 'entered', trigger }]);
  }

  take(resident: string): void {
    this.dialogue.host.deliver([{ kind: 'took', resident }]);
  }

  advance(frames: number): void {
    for (let i = 0; i < frames; i++) {
      this.dialogue.advanceFrame();
    }
  }

  resume(): Visit {
    const { dialogue, effects: _effects, ...world } = this;
    const snapshot = { dialogue: dialogue.captureSaveSnapshot(), world };
    const encoded = JSON.stringify(snapshot);
    const saved = JSON.parse(encoded) as typeof snapshot;
    const next = new Visit({
      dialogue: {
        ...saved.dialogue,
        talk: parseTalkSave(saved.dialogue.talk, 'talk')
      },
      world: saved.world
    });
    expect(next.effects).toEqual([]);
    expect(next.dialogue.display.cells).toEqual(this.dialogue.display.cells);
    return next;
  }
}

const originalRules = (visit: Visit): ScriptRules => ({
  carries: slot => visit.carriesSlot(slot),
  messageFrames: 200,
  messageText: id => presentedText(strings, id)!,
  noise: visit.noiseWords,
  waitFrames: 200
});

/// Compare actual characters (including padding), scroll position, hold,
/// message tones and key sounds on every VBL, including silent waits.
const compare = (
  visit: Visit,
  trigger: number,
  keys: ReadonlyMap<number, string> = new Map(),
  initial = initialScriptState()
) => {
  const rules = originalRules(visit);
  const check = (transition: ScriptTransition, frame: number) => {
    const { effects, state } = transition;
    const label = `trigger ${trigger}, frame ${frame}`;
    const text =
      state.display.kind === 'scrolling'
        ? rules.messageText(state.display.id)
        : state.display.cells;
    expect(visit.dialogue.display.cells, label).toEqual(
      displayCells(state.display, text)
    );
    expect(visit.dialogue.display.messagePlaying, label).toBe(
      state.message !== null
    );
    expect(visit.balance, label).toBe(state.balance);
    expect(effects, label).toEqual(visit.effects.splice(0));
  };
  let transition = fireTrigger(initial, trigger, rules);
  check(transition, 0);
  for (let frame = 1; frame <= 7000; frame++) {
    const key = keys.get(frame);
    let state = transition.state;
    if (key !== undefined) {
      visit.dialogue.host.input(key);
      state = latchKey(state, stMakeCode(key)!);
    }
    transition = runFrame(state, rules);
    visit.advance(1);
    check(transition, frame);
    if (!transition.state.busy) {
      expect(visit.dialogue.host.isQuiet).toBeTrue();
      return transition.state;
    }
  }
  throw new Error(`trigger ${trigger} did not finish`);
};

test('the coverage map names the migrated triggers exactly once', () => {
  const entries = DAMOCLES_TALK_SCRIPTS.flatMap(script => script.replaces);
  const expected = Object.keys(SCRIPT_FOR_TRIGGER).map(Number);
  expect(entries.sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
});

describe('pickup responses', () => {
  for (const [resident, trigger] of Object.entries(TRIGGER_FOR_RESIDENT)) {
    test(`${resident} matches trigger ${trigger} and stays spent across a Save`, () => {
      const visit = new Visit();
      visit.take(resident);
      visit.take(resident);
      compare(visit, trigger);
      const resumed = visit.resume();
      resumed.take(resident);
      resumed.advance(1200);
      expect(resumed.effects).toEqual([]);
    });
  }

  test('a Save in the Limo key delay keeps the remaining wait and full clearing hold', () => {
    const visit = new Visit();
    visit.take('object-slot-183');
    visit.advance(733);
    const resumed = visit.resume();
    resumed.advance(66);
    expect(resumed.effects).toEqual([]);
    resumed.advance(1);
    expect(
      resumed.dialogue.display.captureSaveSnapshot().message?.remainingFrames
    ).toBe(200);
    resumed.advance(200);
    expect(resumed.dialogue.host.isQuiet).toBeTrue();
  });
});

describe('State Office', () => {
  test('the ground-floor welcome keeps its final row', () => {
    const visit = new Visit();
    visit.enter(entrance);
    compare(visit, entrance);
    visit.enter(entrance);
    expect(visit.effects).toEqual([]);
  });

  test('the briefing waits for the welcome, even across a Save', () => {
    const visit = new Visit();
    visit.enter(entrance);
    visit.enter(briefing);
    visit.advance(810);
    const resumed = visit.resume();
    resumed.advance(439);
    expect(resumed.effects).toHaveLength(2);
    resumed.advance(1);
    expect(resumed.effects.at(-1)).toEqual({
      text: presentedText(strings, 'script4-inline-1')!,
      type: 'message'
    });
  });

  const questions = [1700, 1900, 2300, 2500];
  for (const [index, millions] of [10, 15, 20, 25].entries()) {
    for (const key of ['KeyY', 'KeyO']) {
      test(`${key} accepts ${millions} million and grants Door Key A once`, () => {
        const visit = new Visit();
        visit.enter(briefing);
        const answers = new Map(
          questions
            .slice(0, index + 1)
            .map((frame, i) => [frame + 7, i === index ? key : 'KeyN'])
        );
        const original = compare(visit, briefing, answers);
        expect(original.carried).toEqual([OFFER_KEY_SLOT]);
        expect(leadingWordDigits(original.reward) / 100).toBe(
          millions * 1_000_000
        );
        expect(visit.gameplay).toMatchObject({
          assignmentCredits: millions * 1_000_000,
          carried: [OFFER_KEY_SLOT]
        });
        expect(visit.draws).toBe(index === 3 ? 1 : 0);
        visit.enter(briefing);
        expect(visit.effects).toEqual([]);
      });
    }
  }

  test.each([FOURTH_OFFER_BELOW - 1, FOURTH_OFFER_BELOW])(
    'the timeout ladder draws one word (%i) and can end without a contract',
    word => {
      const visit = new Visit();
      visit.word = word;
      visit.enter(briefing);
      const original = compare(visit, briefing);
      expect(original.reward).toBe(0);
      expect(visit.draws).toBe(1);
      expect(visit.gameplay).toMatchObject({
        assignmentCredits: 0,
        carried: []
      });
    }
  );

  test('saving after Y while the first question scrolls restores the answer exactly once', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(1708);
    expect(visit.dialogue.display.cells.scrollPixels).toBe(64);
    visit.dialogue.host.input('KeyY');
    visit.effects.length = 0;
    const restored = visit.resume();
    for (const game of [visit, restored]) {
      game.advance(191);
      expect(game.gameplay).toMatchObject({
        assignmentCredits: 0,
        carried: []
      });
      game.advance(1);
      expect(game.gameplay).toMatchObject({
        assignmentCredits: 10_000_000,
        carried: [OFFER_KEY_SLOT]
      });
      game.advance(1400);
      expect(game.effects.filter(e => e.type === 'sound-request')).toHaveLength(
        1
      );
      expect(game.dialogue.host.isQuiet).toBeTrue();
    }
    expect(restored.effects).toEqual(visit.effects);
    expect(restored.dialogue.display.cells).toEqual(
      visit.dialogue.display.cells
    );
    const again = restored.resume();
    again.enter(briefing);
    again.advance(2000);
    expect(again.effects).toEqual([]);
    expect(again.gameplay).toEqual(visit.gameplay);
  });

  test('a timed answer retains only its remaining time', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(2023);
    const resumed = visit.resume();
    resumed.advance(376);
    expect(resumed.effects).toEqual([]);
    resumed.advance(1);
    expect(resumed.effects).toEqual([
      { text: presentedText(strings, 'script4-inline-10')!, type: 'message' }
    ]);
  });

  test('leaving before the queued briefing starts preserves a later visit', () => {
    const visit = new Visit();
    visit.enter(entrance);
    visit.enter(briefing);
    visit.enter(null);
    visit.advance(2000);
    expect(visit.dialogue.host.isQuiet).toBeTrue();
    visit.enter(briefing);
    visit.advance(1700);
    expect(visit.dialogue.host.inputOwner?.script).toBe('stateOffice');
  });

  test('leaving and returning while an answer is buffered cancels the old contract', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(1701);
    visit.dialogue.host.input('KeyY');
    visit.enter(null);
    visit.enter(briefing);
    visit.advance(199);
    expect(visit.gameplay).toMatchObject({ assignmentCredits: 0, carried: [] });
    visit.advance(1700);
    visit.dialogue.host.input('KeyO');
    visit.advance(200);
    expect(visit.gameplay).toMatchObject({
      assignmentCredits: 10_000_000,
      carried: [OFFER_KEY_SLOT]
    });
  });
});

describe('landings', () => {
  for (const trigger of LANDING_TRIGGERS) {
    test(`trigger ${trigger} matches on landing`, () => {
      const visit = new Visit();
      visit.word = LANDING_RANDOM_BELOW;
      visit.land(trigger - 31);
      const original = compare(visit, trigger);
      expect(visit.gameplay.encounter).toBe(original.encounter);
      expect(visit.draws).toBe(trigger === 56 ? 0 : 1);
    });
  }
  test('silent landings consume the single chance and leave the last row alone', () => {
    const visit = new Visit();
    visit.take('object-slot-151');
    visit.advance(400);
    const row = visit.dialogue.display.cells;
    visit.effects.length = 0;
    visit.word = LANDING_RANDOM_BELOW - 1;
    visit.land(1);
    const next = visit.resume();
    next.word = LANDING_RANDOM_BELOW;
    next.land(1);
    next.advance(1000);
    expect(next.draws).toBe(1);
    expect(next.effects).toEqual([]);
    expect(next.dialogue.display.cells).toEqual(row);
  });
  test('Tolosa repeats only the warning and encounter after a Save', () => {
    const visit = new Visit();
    visit.land(25);
    visit.advance(900);
    expect(visit.gameplay.encounter).toBe(1);
    visit.gameplay = { ...visit.gameplay, encounter: 0 };
    const next = visit.resume();
    next.land(25);
    compare(next, 56, new Map(), {
      ...initialScriptState(),
      flags: TOLOSA_VISITED_FLAG
    });
    expect(next.gameplay.encounter).toBe(1);
    expect(next.draws).toBe(0);
  });
  test('departing Tolosa during the warning prevents a stale encounter', () => {
    const visit = new Visit();
    visit.land(25);
    visit.advance(800);
    visit.body = null;
    visit.advance(100);
    expect(visit.gameplay.encounter).toBe(0);
  });
});

describe('other locations', () => {
  for (const trigger of OTHER_LOCATION_TRIGGERS) {
    test(`trigger ${trigger} matches including account effects and is spent`, () => {
      const visit = new Visit();
      visit.enter(trigger);
      compare(visit, trigger);
      const next = visit.resume();
      next.enter(trigger);
      next.advance(1300);
      expect(next.balance).toBe(visit.balance);
      expect(next.effects).toEqual([]);
    });
  }
  const win = LOTTERY_DRAW_BELOW;
  test.each([
    [win, win, 1],
    [win - 1, win, 2],
    [win - 1, win - 1, 2]
  ])('lottery draws %i and %i use %i words', (first, second, draws) => {
    const visit = new Visit();
    visit.ticket = true;
    visit.word = first;
    visit.secondWord = second;
    visit.enter(13);
    compare(visit, 13);
    expect(visit.draws).toBe(draws);
  });
  test('dropping the ticket after a winning draw cancels the credit', () => {
    const visit = new Visit();
    visit.ticket = true;
    visit.word = win;
    visit.enter(13);
    visit.advance(210);
    const next = visit.resume();
    next.ticket = false;
    next.advance(300);
    expect(next.balance).toBe(NEW_GAME_BALANCE);
    expect(next.draws).toBe(1);
  });
  for (const [key, word] of [
    ['KeyY', CASINO_WIN_BELOW - 1],
    ['KeyO', CASINO_WIN_BELOW],
    ['KeyN', 0]
  ] as const) {
    test(`Uncles Casino ${key} with draw ${word}`, () => {
      const visit = new Visit();
      visit.word = word;
      visit.enter(63);
      compare(visit, 63, new Map([[208, key]]));
      expect(visit.draws).toBe(key === 'KeyN' ? 0 : 1);
    });
  }
  test('a saved casino answer survives a queued pickup and doubles the balance once', () => {
    const visit = new Visit();
    visit.enter(63);
    visit.advance(215);
    visit.take('object-slot-95');
    visit.dialogue.host.input('KeyY');
    const next = visit.resume();
    next.advance(1200);
    expect(next.balance).toBe(NEW_GAME_BALANCE * 2);
    expect(next.draws).toBe(1);
    expect(
      next.effects.filter(
        e =>
          e.type === 'message' &&
          e.text === presentedText(strings, 'script20-inline-1')
      )
    ).toHaveLength(1);
    expect(
      next.effects.filter(e => e.type === 'sound-request').map(e => e.cue)
    ).toEqual(['answer', 'credit']);
    expect(next.dialogue.host.isQuiet).toBeTrue();
  });
});

describe('computers, Wishes and endings', () => {
  for (const trigger of [
    ...COMPUTER_TRIGGERS,
    ...DESTRUCTION_TRIGGERS,
    ...ENDING_TRIGGERS,
    15
  ]) {
    test(`trigger ${trigger} matches without an assignment and fires once`, () => {
      const visit = new Visit();
      visit.fire(trigger);
      visit.fire(trigger);
      compare(visit, trigger);
      const next = visit.resume();
      next.fire(trigger);
      next.advance(300);
      expect(next.dialogue.host.isQuiet).toBeTrue();
      expect(next.effects).toEqual([]);
    });
  }
  for (const trigger of [15, 16, 17, 18, 23, 60]) {
    test(`trigger ${trigger} honours the negotiated reward`, () => {
      const visit = new Visit();
      new DamoclesWorldPort(visit).acceptAssignment(15_000_000);
      visit.fire(trigger);
      compare(visit, trigger, new Map(), {
        ...initialScriptState(),
        flags: OFFER_ACCEPTED_FLAG,
        reward: 0x15
      });
    });
  }
  test('from the offer through the Wish, saving between payments cannot repeat either reward', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(1720);
    visit.dialogue.host.input('KeyN');
    visit.advance(200);
    visit.dialogue.host.input('KeyY');
    visit.advance(1800);
    expect(visit.gameplay.assignmentCredits).toBe(15_000_000);
    visit.fire(60);
    visit.advance(1500);
    expect(visit.balance).toBe(NEW_GAME_BALANCE + 25_000_000 * 100);
    const next = visit.resume();
    next.fire(60);
    next.advance(1100);
    expect(next.balance).toBe(NEW_GAME_BALANCE + 40_000_000 * 100);
    expect(next.effects.filter(e => e.type === 'sound-request')).toHaveLength(
      1
    );
    expect(next.dialogue.host.isQuiet).toBeTrue();
  });
  test('overlapping reports of a rescue pay the President’s reward once', () => {
    const visit = new Visit();
    new DamoclesWorldPort(visit).acceptAssignment(20_000_000);
    visit.fire(23);
    visit.fire(18);
    visit.advance(3500);
    expect(visit.balance).toBe(NEW_GAME_BALANCE + 20_000_000 * 100);
    expect(visit.dialogue.host.isQuiet).toBeTrue();
  });
});

describe('sharing the display', () => {
  // These triggers have no queue bit. The old launcher leaves them armed,
  // but a player might never repeat the event that would fire them again.
  for (const [trigger, deliver] of [
    [2, (visit: Visit) => visit.take('object-slot-183')],
    [3, (visit: Visit) => visit.enter(entrance)],
    [6, (visit: Visit) => visit.take('object-slot-151')],
    [11, (visit: Visit) => visit.take('object-slot-101')],
    [20, (visit: Visit) => visit.take('object-slot-95')],
    [42, (visit: Visit) => visit.fire(42)],
    [62, (visit: Visit) => visit.take('object-slot-94')]
  ] as const) {
    test(`trigger ${trigger} waits behind the Eagle instructions instead of being discarded`, () => {
      const visit = new Visit();
      const rules = originalRules(visit);
      const busy = fireTrigger(initialScriptState(), 5, rules).state;
      expect(busy.busy).toBeTrue();
      expect(busy.triggers.find(t => t.index === trigger)?.armed).toBeTrue();
      expect(fireTrigger(busy, trigger, rules)).toEqual({
        effects: [],
        state: busy
      });

      visit.take('object-slot-181');
      deliver(visit);
      visit.advance(599);
      expect(visit.effects).toHaveLength(3);
      const next = visit.resume();
      next.advance(1);
      expect(next.effects).toEqual([
        {
          text: rules.messageText(`script${trigger}-inline-1`),
          type: 'message'
        }
      ]);
    });
  }

  test('a second queued event no longer overwrites the first', () => {
    const visit = new Visit();
    const rules = originalRules(visit);
    const busy = fireTrigger(initialScriptState(), 6, rules).state;
    const queued = fireTrigger(busy, briefing, rules).state;
    expect(queued.pending).toBe(briefing);
    expect(fireTrigger(queued, 5, rules).state.pending).toBe(5);

    visit.take('object-slot-151');
    visit.enter(briefing);
    visit.take('object-slot-181');
    visit.advance(400);
    expect(visit.effects.at(-1)).toEqual({
      text: rules.messageText('script4-inline-1'),
      type: 'message'
    });
    visit.advance(1700);
    expect(visit.effects.at(-1)).toEqual({
      text: rules.messageText('script5-inline-1'),
      type: 'message'
    });
  });

  test('leaving during the answer wait releases input and keeps the new question separate', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(2025);
    const next = visit.resume();
    expect(next.dialogue.host.inputOwner?.script).toBe('stateOffice');
    next.enter(63);
    next.advance(210);
    expect(next.dialogue.host.inputOwner?.script).toBe('locations');
    next.dialogue.host.input('KeyY');
    next.advance(600);
    expect(next.balance).toBe(2 * NEW_GAME_BALANCE);
    expect(next.gameplay).toMatchObject({ assignmentCredits: 0, carried: [] });
    expect(next.draws).toBe(1);
    expect(next.dialogue.host.isQuiet).toBeTrue();
  });

  test('leaving a queued gift does not spend it or pay it twice on return', () => {
    const visit = new Visit();
    visit.take('object-slot-151');
    visit.enter(7);
    visit.enter(null);
    visit.advance(100);
    const next = visit.resume();
    next.advance(900);
    expect(next.balance).toBe(NEW_GAME_BALANCE);
    expect(next.dialogue.host.isQuiet).toBeTrue();
    next.enter(7);
    next.advance(650);
    expect(next.balance).toBe(NEW_GAME_BALANCE + 1_000_000);
    next.enter(7);
    next.advance(650);
    expect(next.balance).toBe(NEW_GAME_BALANCE + 1_000_000);
  });

  test('Eris and Damocles landings cannot fire the computer or Wish in the same slot', () => {
    const visit = new Visit();
    visit.land(11);
    visit.land(29);
    visit.advance(300);
    expect(visit.effects).toEqual([]);
    expect(visit.draws).toBe(0);
  });
});

describe('settling a transaction after departure', () => {
  test('a winning ticket remains valid outside the lottery office', () => {
    const visit = new Visit();
    visit.ticket = true;
    visit.word = LOTTERY_DRAW_BELOW;
    visit.enter(13);
    visit.advance(210);
    visit.enter(null);
    const next = visit.resume();
    next.advance(190);
    expect(next.balance).toBe(NEW_GAME_BALANCE + 1_000_000 * 100);
    expect(next.draws).toBe(1);
  });

  test('leaving before a buffered casino answer is accepted cancels the wager', () => {
    const visit = new Visit();
    visit.enter(63);
    visit.advance(220);
    visit.dialogue.host.input('KeyY');
    visit.enter(null);
    const next = visit.resume();
    next.advance(900);
    expect(next.balance).toBe(NEW_GAME_BALANCE);
    expect(next.draws).toBe(0);
    next.enter(63);
    next.advance(220);
    expect(next.dialogue.host.inputOwner?.script).toBe('locations');
  });

  test.each([
    [7, NEW_GAME_BALANCE + 1_000_000],
    [29, 0],
    [30, 0],
    [31, 0]
  ])(
    'leaving during notice %i still settles the announced amount',
    (trigger, balance) => {
      const visit = new Visit();
      visit.enter(trigger);
      visit.advance(450);
      visit.enter(null);
      const next = visit.resume();
      next.advance(500);
      expect(next.balance).toBe(balance);
    }
  );

  test.each([
    [CASINO_WIN_BELOW, 0],
    [CASINO_WIN_BELOW - 1, NEW_GAME_BALANCE * 2]
  ])(
    'leaving after the casino draw %i still settles the bet once',
    (word, balance) => {
      const visit = new Visit();
      visit.word = word;
      visit.enter(63);
      visit.advance(220);
      visit.dialogue.host.input('KeyY');
      visit.advance(200);
      expect(visit.draws).toBe(1);
      visit.enter(null);
      const next = visit.resume();
      next.advance(180);
      expect(next.balance).toBe(balance);
      next.enter(63);
      next.advance(1200);
      expect(next.draws).toBe(1);
      expect(next.balance).toBe(balance);
    }
  );
});

describe('session facts shared with NorthTalk', () => {
  test('a later inventory change settles the key flag without losing the agreed reward', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(1720);
    visit.dialogue.host.input('KeyN');
    visit.advance(200);
    visit.dialogue.host.input('KeyY');
    const accepted = visit.resume();
    accepted.advance(180);
    expect(accepted.carriesSlot(OFFER_KEY_SLOT)).toBeTrue();
    expect(accepted.balance).toBe(NEW_GAME_BALANCE);
    accepted.gameplay = settleCarried(accepted.gameplay, OFFER_KEY_SLOT);
    const restored = accepted.resume();
    expect(restored.gameplay.carried).toEqual([]);
    expect(restored.gameplay.assignmentCredits).toBe(15_000_000);
    new DamoclesWorldPort(restored).acceptAssignment(25_000_000);
    expect(restored.carriesSlot(OFFER_KEY_SLOT)).toBeFalse();
    expect(restored.gameplay.assignmentCredits).toBe(15_000_000);
    restored.advance(1800);
    restored.fire(18);
    restored.advance(800);
    expect(restored.balance).toBe(NEW_GAME_BALANCE + 15_000_000 * 100);
  });

  test('the casino doubles the current balance including fractions, wrapping after twelve digits', () => {
    const visit = new Visit();
    visit.enter(63);
    visit.advance(210);
    visit.dialogue.host.input('KeyY');
    visit.advance(200);
    visit.gameplay = { ...visit.gameplay, balance: BALANCE_MODULUS - 13 };
    visit.advance(190);
    expect(visit.balance).toBe(BALANCE_MODULUS - 26);
    new DamoclesWorldPort(visit).credit(1);
    expect(visit.balance).toBe(74);
  });

  test('simulation steps and zap rotations affect the next script draw across a Save', () => {
    const visit = new Visit();
    visit.word = 0x50_00;
    visit.gameplay = zapNoise({ ...visit.gameplay, noise: 1 });
    visit.gameplay = stepNoise(visit.gameplay, NOISE_WORDS - 2);
    expect(visit.gameplay.noise).toBe(NOISE_WORDS - 1);
    const next = visit.resume();
    next.land(1);
    expect(next.gameplay.noise).toBe(0);
    next.advance(100);
    expect(next.effects).toEqual([
      { text: presentedText(strings, 'script32-inline-1')!, type: 'message' }
    ]);
    expect(new DamoclesWorldPort(next).drawNoiseWord()).toBe(0x50_00);
    expect(visit.gameplay.noise).toBe(NOISE_WORDS - 1);
  });
});

describe('native messages on the NorthTalk display', () => {
  const file = documentMessageId(151, 1);
  const book = documentMessageId(BOOK_SLOT, 2);

  test('a Read between report lines resumes halfway through the second scroll in the document plane', () => {
    const visit = new Visit();
    visit.document = 'A'.repeat(48) + 'B'.repeat(48) + 'LAST';
    visit.take('object-slot-151');
    visit.dialogue.display.queueRead(file);
    visit.dialogue.display.queueRead(book);
    visit.advance(200);
    const display = visit.dialogue.display;
    expect(display.captureSaveSnapshot().message).toEqual({
      id: file,
      offset: 0,
      remainingFrames: 200
    });
    visit.advance(218);
    expect(display.cells.cells).toBe('A'.repeat(24) + 'B'.repeat(24));
    expect(display.cells.planes).toEqual(Array(48).fill(1));
    const next = visit.resume();
    visit.effects.length = 0;
    for (const game of [visit, next]) {
      game.advance(182);
      expect(game.dialogue.display.captureSaveSnapshot().message).toEqual({
        id: file,
        offset: 96,
        remainingFrames: 50
      });
      game.advance(50);
      expect(game.effects).toEqual([
        { text: 'LAST', type: 'message' },
        { text: presentedText(strings, 'script6-inline-2')!, type: 'message' }
      ]);
      game.advance(36);
      expect(game.dialogue.display.cells.planes).toEqual(Array(48).fill(0));
    }
    expect(next.dialogue.display.cells).toEqual(display.cells);
  });

  test('a report interrupted by the BOOK resumes one frame after the Wish, even across a Save', () => {
    const visit = new Visit();
    visit.crystal = true;
    visit.document = 'PAGE TWO';
    visit.take('object-slot-151');
    visit.dialogue.display.queueRead(book);
    visit.advance(249);
    visit.effects.length = 0;
    visit.advance(1);
    expect(visit.wishes).toBe(1);
    expect(visit.effects).toEqual([]);
    const restored = visit.resume();
    for (const game of [visit, restored]) {
      game.advance(1);
      expect(game.effects).toEqual([
        { text: presentedText(strings, 'script6-inline-2')!, type: 'message' }
      ]);
      expect(game.wishes).toBe(1);
    }
  });

  test('the BOOK queues its action once on finishing an exact row with the crystal', () => {
    const visit = new Visit();
    visit.crystal = true;
    visit.document = 'W'.repeat(48);
    visit.dialogue.display.queueRead(book);
    visit.advance(200);
    expect(visit.wishes).toBe(0);
    expect(visit.dialogue.display.readPending).toBeTrue();
    const next = visit.resume();
    next.dialogue.display.queueRead(file);
    next.advance(1);
    expect(next.wishes).toBe(1);
    expect(next.dialogue.display.readPending).toBeFalse();
    next.advance(200);
    expect(next.effects).toEqual([]);
    expect(next.wishes).toBe(1);
  });

  test('the BOOK checks for the crystal when the Read starts and again at completion', () => {
    for (const carried of [true, false]) {
      const visit = new Visit();
      visit.crystal = carried;
      visit.document = 'PAGE TWO';
      visit.dialogue.display.queueRead(book);
      visit.advance(1);
      visit.crystal = !carried;
      visit.advance(50);
      expect(visit.wishes).toBe(0);
      expect(visit.dialogue.display.readPending).toBeFalse();
    }
  });

  test('a system message holds the row across a Save before the queued dialogue', () => {
    const visit = new Visit();
    visit.dialogue.presentSystem('system-string-1');
    visit.dialogue.presentSystem('system-string-2');
    visit.take('object-slot-151');
    expect(visit.effects).toEqual([
      { text: presentedText(strings, 'system-string-1')!, type: 'message' }
    ]);
    visit.advance(20);
    const next = visit.resume();
    next.advance(179);
    expect(next.effects).toEqual([]);
    next.advance(1);
    expect(next.effects).toEqual([
      { text: presentedText(strings, 'script6-inline-1')!, type: 'message' }
    ]);
  });

  test('a system message and a Read cannot cover a scrolling or unanswered question', () => {
    const visit = new Visit();
    visit.enter(briefing);
    visit.advance(1705);
    visit.dialogue.presentSystem('system-string-1');
    visit.document = 'THE FILE';
    visit.dialogue.display.queueRead(file);
    const next = visit.resume();
    next.advance(300);
    next.dialogue.presentSystem('system-string-2');
    expect(next.effects).toEqual([]);
    expect(next.dialogue.host.inputOwner?.script).toBe('stateOffice');
    expect(next.dialogue.display.readPending).toBeTrue();
    next.dialogue.host.input('KeyY');
    next.advance(200);
    expect(next.gameplay.assignmentCredits).toBe(10_000_000);
    expect(next.effects.at(-1)).toEqual({ text: 'THE FILE', type: 'message' });
  });
});
