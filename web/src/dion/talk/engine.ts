/// Development-only session adapter. Keeps the simulation's existing flag
/// and effect interfaces while NorthTalk owns waits, questions and dialogue.
import { TALK_SAVE_CODE_UNIT_LIMIT, parseTalkSave } from '../../talk/save.ts';
import type { DionEngine } from '../engine.ts';
import { bool, int, list, record, text } from '../read.ts';
import type { DionResumeRecord } from '../session.ts';
import type {
  DriverScriptRecord,
  TourcraftContent
} from '../tourcraftContent.ts';
import {
  TourcraftNarrative,
  pollDecimal,
  tourcraftService
} from '../tourcraftNarrative.ts';
import { readTourcraftResume as readSimulation } from '../tourcraftRestore.ts';
import { DionTalk, type DionTalkSnapshot } from './host.ts';
import { entries } from './scripts.ts';
import type { DionWorld } from './worldPort.ts';

// The comparison keeps the simulation and service data without decoding
// programmes or using an original entry address to launch a Run.
export const sessionContent = (
  content: TourcraftContent
): import('../content.ts').DionContent => ({
  ...content.legacy,
  scripts: { entries: new Map(), routines: [], texts: new Map() },
  service: tourcraftService(content)
});

export const schemaVersion = 24;
export const recordLimit = 262_144 + TALK_SAVE_CODE_UNIT_LIMIT;
type Continuation = Omit<DionTalkSnapshot, 'message'> & {
  readonly aboard: boolean;
  readonly answer: string | null;
  readonly opening: boolean;
  readonly pending: readonly string[];
};

export const readTourcraftResume = (
  value: unknown,
  content: TourcraftContent
): DionResumeRecord & { story: Continuation } => {
  const { story: raw, ...simulation } = record(value, 'resume');
  const story = record(raw, 'story');
  const base = readSimulation(simulation, content, 'talk');
  const talk = parseTalkSave(story['talk'], 'story.talk');
  const answer =
    story['answer'] === null ? null : text(story['answer'], 'answer');
  const pending = list(story['pending'], 'pending').map(v =>
    text(v, 'story event')
  );
  const opening = bool(story['opening'], 'story.opening');
  const topics = new Set(entries.values());
  if (
    Object.keys(story).length !== 7 ||
    (answer !== null &&
      (!talk.question || !['Y', 'O', 'N'].includes(answer))) ||
    pending.length > entries.size ||
    pending.some(topic => !topics.has(topic)) ||
    opening !== (base.snapshot.tourcraft?.faceSelection === 'initial')
  ) {
    throw new Error('Invalid Dion story continuation. Start a New Game.');
  }
  return {
    ...base,
    story: {
      aboard: bool(story['aboard'], 'story.aboard'),
      answer,
      messagePlaying: bool(story['messagePlaying'], 'story.messagePlaying'),
      opening,
      pending,
      talk,
      ticks: int(story['ticks'], 'story.ticks', 0, base.snapshot.tick)
    }
  };
};

const facts = new Map<string, number>([
  ['Wilmot', 0],
  ['Premiere', 1],
  ['Eris Television', 2],
  ['Future Publishing', 3],
  ['News Intergalactic', 4],
  ['Europress', 5],
  ['loan repaid', 7],
  ['voted', 8],
  ['election declared', 9],
  ['candidate', 10],
  ['land title', 11],
  ['planning permission', 12],
  ['overdraft repaid', 14],
  ['bankrupt Bil', 16],
  ['mines destroyed', 17],
  ['president', 18],
  ['tax swindle', 19],
  ['fleet destroyed', 20],
  ['ore found', 21],
  ['Bil defeated', 22],
  ['Bil president', 23],
  ['deputised', 24],
  ['first explosion', 25],
  ['loan', 30],
  ['overdraft', 31],
  ['tax paid', 32],
  ['ballot closed', 33],
  ['observer', 34],
  ['air traffic', 35],
  ['exceptional activity', 36],
  ['search', 37],
  ['register stolen', 38],
  ['bill decided', 39]
]);
const items = new Map([
  ['office key', 32],
  ['candidate log', 89],
  ['ballot', 110],
  ['bill', 123],
  ['Red Tape', 126],
  ['Pulvin ore', 127],
  ['land papers', 138],
  ['Hoover portfolio', 188],
  ['Instant Prison', 213],
  ['child', 216],
  ['Bil', 218]
]);
const patrols = new Map([
  ['observer', 219],
  ['air traffic', 215],
  ['exceptional activity', 211],
  ['search', 207],
  ['patrol east', 227],
  ['patrol west', 223],
  ['patrol north', 231],
  ['patrol south', 235],
  ['retaliation', 239]
]);
const lookup = (table: ReadonlyMap<string, number>, name: string) => {
  const id = table.get(name);
  if (id === undefined) {
    throw new Error(`Unknown Dion name: ${name}`);
  }
  return id;
};
const bcd = (value: number) => Math.floor(value / 10) * 16 + (value % 10);

/// Use the shared registration, trigger lookup and session effects. Neither
/// the decoded frame loop nor its pending-script and timer machinery runs.
export class SessionNarrative extends TourcraftNarrative {
  private talk!: DionTalk;
  private opening = true;
  private aboard = false;
  private pending: string[] = [];
  private answer: string | null = null;

  override get hasTimedContinuation(): boolean {
    return this.talk.deferred;
  }
  override step(action: () => void): void {
    this.talk.step(action);
  }

  override connect(
    content: TourcraftContent,
    restore?: DionResumeRecord
  ): void {
    const saved = (
      restore as (DionResumeRecord & { story: Continuation }) | undefined
    )?.story;
    this.initialize(content, saved);
  }
  initialize(content: TourcraftContent, saved?: Continuation): void {
    this.state = { ...this.state, pc: null, stack: [] };
    this.pending = [...(saved?.pending ?? [])];
    this.answer = saved?.answer ?? null;
    this.opening = saved?.opening ?? true;
    this.aboard = saved?.aboard ?? false;
    this.talk = new DionTalk(
      content,
      cabin => {
        this.state = { ...this.state, cabin };
      },
      saved && { ...saved, message: this.state.message },
      this.worldPort()
    );
  }
  override continuation() {
    const { messagePlaying, talk, ticks } = this.talk.captureSaveSnapshot();
    return {
      story: {
        aboard: this.aboard,
        answer: this.answer,
        messagePlaying,
        opening: this.opening,
        pending: [...this.pending],
        talk,
        ticks
      }
    };
  }
  private setFlag(id: number, value: boolean): void {
    const flags = [...this.state.flags];
    flags[id] = value;
    this.state = { ...this.state, flags };
  }
  private disable(...ids: number[]): void {
    const availabilityBytes = this.state.availabilityBytes.map(
      ([id, value]) => [id, ids.includes(id) ? value & 127 : value] as const
    );
    this.state = {
      ...this.state,
      availabilityBytes,
      available: this.state.available.filter(id => !ids.includes(id))
    };
  }
  private account(amount: number): void {
    this.effects.push(
      { kind: 'click' },
      {
        kind: 'cashAdd',
        value: String(
          (1_000_000_000_000 + amount * 100) % 1_000_000_000_000
        ).padStart(12, '0')
      }
    );
  }
  worldPort(): DionWorld {
    return {
      changePoll: delta => {
        const value = Math.max(
          1,
          Math.min(99, pollDecimal(this.state.poll[0]) + delta)
        );
        this.state = { ...this.state, poll: [bcd(value), bcd(100 - value)] };
      },
      click: () => this.effects.push({ kind: 'click' }),
      closeBilOffice: () => this.disable(5, 6),
      credit: amount => this.account(amount),
      detainBil: () =>
        this.effects.push({ bit: 4, kind: 'objectBit', set: true, slot: 218 }),
      dropCandidacy: () => this.setFlag(10, false),
      emptyAccount: () =>
        this.effects.push({ kind: 'cash', value: '000000000000' }),
      encounter: name =>
        this.effects.push({
          kind: 'encounter',
          request: 0xff_00 | lookup(patrols, name)
        }),
      has: name =>
        name === 'Bil imprisoned'
          ? this.bilInLogosPrison()
          : Boolean(this.state.flags[lookup(facts, name)]),
      held: name => this.held(lookup(items, name)),
      issueKey: () =>
        this.effects.push({ bit: 7, kind: 'objectBit', set: true, slot: 34 }),
      mark: name => {
        const id = lookup(facts, name);
        this.setFlag(id, true);
        if (id < 6 && this.state.flags.slice(0, 6).every(Boolean)) {
          this.state = { ...this.state, queued: 0x10 };
        }
      },
      pay: amount => {
        if (BigInt(this.pendingCash()) < BigInt(amount) * 100n) {
          return false;
        }
        this.account(-amount);
        return true;
      },
      playerName: () => this.state.name.trimEnd(),
      rating: () => pollDecimal(this.state.poll[0]),
      replaceBil: () => this.effects.push({ kind: 'modelSwapB' }),
      revealBil: () => this.effects.push({ kind: 'modelSwapA' }),
      unlockCell: () => {
        this.state = { ...this.state, keyA: true };
      }
    };
  }
  private publish(): void {
    const flags = [...this.state.flags];
    flags[6] = this.opening || this.pending.length > 0 || this.talk.active;
    flags[13] = this.talk.speaking;
    this.state = { ...this.state, flags, message: this.talk.message };
  }
  protected override admits(script: number): boolean {
    return entries.has(script);
  }
  override start(id: number): boolean {
    const topic = entries.get(id);
    const bits = new Map(this.state.availabilityBytes).get(id) ?? 0;
    if (!topic || !(bits & 128)) {
      return false;
    }
    if (!(bits & 64)) {
      this.disable(id);
    }
    this.pending.push(topic);
    this.publish();
    return true;
  }
  override startDriverScript(
    _records: readonly DriverScriptRecord[],
    key: number,
    origin: number,
    destination: number
  ): void {
    this.aboard = true;
    this.talk.deliver({ destination, key, kind: 'taxiStarted', origin });
    this.publish();
  }
  override top(seconds: number): void {
    if (this.aboard && !this.taxiPassenger()) {
      this.aboard = false;
      this.talk.deliver({ kind: 'left' });
    }
    if (!this.state.flags[9] && seconds >= 32_400) {
      this.start(0x77);
    } else if (this.state.flags[9] && seconds >= 61_200) {
      this.start(0x13);
    }
  }
  override tick(): void {
    this.talk.tick();
    this.state = {
      ...this.state,
      message: this.talk.message,
      timerBits: (this.state.timerBits - 1) & 65_535,
      wait: (this.state.wait + 1) & 65_535
    };
  }
  override frame(): void {
    if (this.opening) {
      this.opening = false;
      this.start(0x19);
    }
    const asking = this.talk.asking;
    if (this.state.queued !== null) {
      const id = this.state.queued;
      this.state = { ...this.state, queued: null };
      this.start(id);
    }
    if (this.answer !== null) {
      this.talk.input(this.answer);
      this.answer = null;
    }
    this.talk.frame();
    for (const topic of this.pending.splice(0)) {
      this.talk.deliver({ kind: 'story', topic });
    }
    if (!asking && this.talk.asking) {
      this.state = { ...this.state, lastKey: 0xff };
    }
    this.publish();
  }
  protected override request(
    line: string,
    hold: number,
    scrollsOut = false
  ): boolean {
    const shown = this.talk.present(this.messageText(line), hold, scrollsOut);
    if (shown) {
      this.publish();
    }
    return shown;
  }
  override latchKey(code: number): void {
    super.latchKey(code);
    const key =
      code === 21 ? 'Y' : code === 24 ? 'O' : code === 49 ? 'N' : undefined;
    if (key && this.talk.asking) {
      this.answer ??= key;
    }
  }
}

export const engine = {
  readTourcraftResume,
  recordLimit,
  schemaVersion,
  sessionContent,
  SessionNarrative
} satisfies DionEngine;
