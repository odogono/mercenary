/// One NorthTalk Group per Gameplay Session (ADRs 0080 and 0101). The host
/// runs scripts and serializes their continuations. A Title supplies its
/// vocabulary, capabilities and display without owning the execution loop.
import {
  createCore,
  nothing,
  operationDeclarations,
  shape,
  text,
  type Call,
  type Grant,
  type HostObject,
  type Library,
  type LibrarySource,
  type Report,
  type RestoreOptions,
  type TsCore,
  type TsGroup,
  type Value
} from '@northtalk/ts/lean';

import librarySource from './dialogue.talk' with { type: 'text' };
import {
  ReactionBudget,
  ReactionError,
  type ReactionLimits
} from './reactionBudget.ts';
import {
  TalkSaveRefusedError,
  type Question,
  type TalkSaveSnapshot
} from './save.ts';

export interface TalkScript {
  readonly name: string;
  readonly source: string;
}

/// The original entries a Title covers with one Talk Script (ADR 0101).
export interface MappedTalkScript extends TalkScript {
  readonly replaces: readonly number[];
}

/// The Title controls pacing. A line holds the queue while messagePlaying
/// is true. The dialogue library sends a blank line to clear the display.
export interface TalkDisplay {
  readonly messagePlaying: boolean;
  /// A Title can hold system messages until the current question resolves.
  showPendingMessage?(): void;
  showText(line: string): void;
}

/// A Title with script-owned objects must also restore them from a Save.
export interface TalkObjects {
  owner(
    group: Pick<TsGroup, 'object' | 'objectById'>,
    script: string
  ): HostObject | undefined;
  readonly resolve: RestoreOptions['resolve'];
}

/// The Title translates each event into a broadcast or a message to one owner.
export interface TalkTitle<Event> {
  deliver(
    group: Pick<TsGroup, 'broadcast' | 'deliver' | 'objectById'>,
    event: Event
  ): void;
  readonly dialogueName: string;
  readonly display: TalkDisplay;
  grants(core: TsCore): Readonly<Record<string, Grant<unknown>>>;
  /// In dependency order. Each library can import the common dialogue library.
  readonly libraries?: readonly LibrarySource[];
  readonly name: string;
  readonly objects?: TalkObjects;
  readonly reactionLimits?: ReactionLimits;
  readonly scripts: readonly TalkScript[];
}

const DISPLAY_OPERATIONS = [
  'turn',
  'show',
  'report',
  'prompt',
  'announce'
] as const;

/// A single display call. A turn lets a Run recheck the world at the front
/// of the queue, just before it submits its next line.
interface Block {
  readonly call: Call<unknown>;
  readonly lines: readonly string[];
  readonly operation: (typeof DISPLAY_OPERATIONS)[number];
}

/// New and adopted calls use the same conversion from NorthTalk values.
const blockFor = (
  call: Call<unknown>,
  operation: Block['operation'],
  arg?: Value
): Block => {
  switch (operation) {
    case 'turn':
      return { call, lines: [], operation };
    case 'show':
    case 'prompt': {
      const line = arg?.asText();
      if (line === undefined) {
        throw new Error('missing display text');
      }
      return { call, lines: [line], operation };
    }
    case 'announce':
    case 'report': {
      if (arg?.kind !== 'list') {
        throw new Error(`missing ${operation} lines`);
      }
      const lines = Array.from({ length: arg.length }, (_, at) =>
        arg.index(at + 1).asText()!
      );
      return { call, lines, operation };
    }
  }
};

const MICROS = 1_000_000;
/// No Talk Script wait is bounded by a deadline of its own.
const LONGEST_WAIT_MS = 2_147_483_647;

/// `btoa` takes a string of bytes, and a spread argument list has a limit.
const BASE64_CHUNK = 0x80_00;

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let at = 0; at < bytes.length; at += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(at, at + BASE64_CHUNK));
  }
  return btoa(binary);
};

const fromBase64 = (encoded: string): Uint8Array =>
  Uint8Array.from(atob(encoded), char => char.charCodeAt(0));

/// The name a Talk Script gives a key: `KeyY` is `Y`, `Digit1` is `1`, and
/// any other code stands as it is.
export const keyName = (code: string): string =>
  code.replace(/^(?:Key|Digit)(?=.)/, '');

export class TalkHost<Event> {
  private question: Question | null = null;
  get inputOwner(): Pick<Question, 'script' | 'run'> | undefined {
    return this.question ?? undefined;
  }

  /// Every Run's end and every failure, for tests and diagnostics.
  readonly reports: Report[] = [];
  /// Each line a Talk Script showed, as it began to play.
  readonly shown: string[] = [];

  private readonly grants: Readonly<Record<string, Grant<unknown>>>;
  private readonly group: TsGroup;
  private readonly libraries: Library[] = [];
  private started = 0;
  private turn: string | undefined;
  private now = 0;
  private budget: ReactionBudget | undefined;
  private readonly queue: Block[] = [];

  constructor(
    private readonly title: TalkTitle<Event>,
    saved?: TalkSaveSnapshot
  ) {
    const core = createCore();
    const grants = title.grants(core);
    if ('display' in grants) {
      throw new Error('The Talk host owns the display grant');
    }
    const display = this.defineDisplay(core);
    // Grant order affects the serialized Group. Keep display first.
    this.grants = { display: display.grant('all', undefined), ...grants };
    const declarations = operationDeclarations(
      Object.values(this.grants).map(grant => grant.capability)
    );
    for (const source of [
      { name: title.dialogueName, source: librarySource, version: '1' },
      ...(title.libraries ?? [])
    ]) {
      this.libraries.push(
        core.compileLibrary(source, this.libraries, declarations)
      );
    }

    if (saved === undefined) {
      this.group = this.newGroup(core);
    } else {
      try {
        this.group = this.restore(core, saved);
        this.checkDialogue();
        this.pump();
      } catch (error) {
        throw new TalkSaveRefusedError(
          error instanceof Error ? error.message : String(error)
        );
      }
    }
  }

  private failure?: ReactionError;
  private requireRunning(): void {
    if (this.failure) {
      throw this.failure;
    }
  }

  /// A failed reaction leaves a partial Step. Never resume it or save over
  /// the last good checkpoint.
  react<T>(action: () => T): T {
    this.requireRunning();
    try {
      return action();
    } catch (error) {
      if (error instanceof ReactionError) {
        this.failure = error;
      }
      throw error;
    }
  }

  step<T>(action: () => T): T {
    return this.react(() => this.withBudget(this.newBudget(), action));
  }

  captureSaveSnapshot(): TalkSaveSnapshot {
    this.requireRunning();
    return {
      dialogue: this.queue.map(block => block.call.id),
      question: this.question === null ? null : { ...this.question },
      started: this.started,
      // The build carries every Talk Script's source, so the Save leaves it
      // out and restore asks for it back.
      group: toBase64(this.group.save({ sources: 'external' })),
      now: this.now
    };
  }

  private newGroup(core: TsCore): TsGroup {
    const group = core.newGroup({ name: this.title.name });
    for (const library of this.libraries) {
      group.addLibrary(library);
    }
    for (const script of this.title.scripts) {
      this.load(group, script);
    }
    return group;
  }

  private load(group: TsGroup, script: TalkScript): void {
    const owner = this.title.objects?.owner(group, script.name);
    group.load({
      grants: this.grants,
      limits: { maxWaitMs: LONGEST_WAIT_MS },
      name: script.name,
      ...(owner !== undefined ? { owner } : {}),
      source: script.source
    });
  }

  /// Reload idle scripts with their variables. Losing work in progress
  /// would change the story, so refuse the whole Save in that case.
  private restore(core: TsCore, saved: TalkSaveSnapshot): TsGroup {
    const { scripts } = this.title;
    const { group, result } = core.restore(fromBase64(saved.group), {
      grants: (_script, name) => this.grants[name],
      // A changed Talk Script still hears what happened before the Save.
      keepMailbox: true,
      libraries: this.libraries,
      name: this.title.name,
      onMismatch: 'reload changed',
      resolve: (kind, id) => this.title.objects?.resolve(kind, id),
      // This build's source: a Talk Script changed since the Save reloads
      // with its Script Variables, and the rest restore as they were.
      scriptSources: ({ name }) => ({
        source: scripts.find(script => script.name === name)?.source ?? ''
      })
    });
    if (
      result.discardedRuns.length ||
      result.abandonedCalls.length ||
      result.droppedMessages.length
    ) {
      throw new Error('a pending Talk Script cannot continue');
    }
    this.now = saved.now;
    this.started = saved.started;
    this.question = saved.question;
    this.record(result.reports);
    const current = new Set(scripts.map(script => script.name));
    for (const name of group.scriptNames()) {
      if (!current.has(name)) {
        this.record(group.reload(name, '', 'reset variables'));
      }
    }
    // Adopt calls without reissuing them. NorthTalk saves the arguments
    // and Run, while the host saves their display order and line cursor.
    const pending = new Map(result.pending.map(call => [call.id, call]));
    for (const id of saved.dialogue) {
      const entry = pending.get(id);
      if (entry?.operation.capability !== 'display') {
        throw new Error('unknown pending display call');
      }
      pending.delete(id);
      const call = group.settle(id, { adopt: true });
      if (!call) {
        throw new Error('cannot resume display call');
      }
      const operation = DISPLAY_OPERATIONS.find(
        op => op === entry.operation.operation
      );
      if (!operation) {
        throw new Error('unknown display operation');
      }
      this.queue.push(blockFor(call, operation, entry.args[0]));
    }
    if (pending.size) {
      throw new Error('missing pending display call');
    }
    const loaded = new Set(group.scriptNames());
    for (const script of scripts) {
      if (!loaded.has(script.name)) {
        this.load(group, script);
      }
    }
    return group;
  }

  private checkDialogue(): void {
    const head = this.queue[0];
    if (
      this.started > (head?.lines.length ?? 0) ||
      (this.started > 0 && !this.title.display.messagePlaying)
    ) {
      throw new Error('invalid display position');
    }
    if (this.started > 0 && head?.operation === 'prompt') {
      if (
        this.question?.run !== head.call.runId ||
        this.question.script !== head.call.scriptName
      ) {
        throw new Error('missing prompt owner');
      }
    } else if (
      this.question &&
      (this.started ||
        this.question.keys.length ||
        !this.waitingForAnswer(this.question))
    ) {
      throw new Error('invalid prompt owner');
    }
  }

  /// The visible prefix of an announcement, including the current line.
  /// Derived from the adopted call and cursor so a restore preserves it.
  get announcement(): readonly string[] | undefined {
    const head = this.queue[0];
    return head?.operation === 'announce' && this.started
      ? head.lines.slice(0, this.started)
      : undefined;
  }

  /// A multi-line call owns the display between its lines, even when
  /// the previous line has finished scrolling before the next frame.
  get betweenLines(): boolean {
    return (
      this.started > 0 && this.started < (this.queue[0]?.lines.length ?? 0)
    );
  }

  get speaker(): string | undefined {
    return this.question?.script ?? this.queue[0]?.call.scriptName;
  }

  /// A timed wait-for can yield the foreground while the Run stays alive.
  hasRuns(include: (wait: string | undefined) => boolean): boolean {
    return this.group
      .inspect()
      .scripts.some(script => script.runs.some(run => include(run.wait)));
  }

  get isQuiet(): boolean {
    return (
      !this.queue.length && !this.question && !this.title.display.messagePlaying
    );
  }

  /// A new game has begun.
  begin(): void {
    this.group.broadcast({ name: 'begin' });
    this.pump();
  }

  /// Tells a frame's World Events, in order, then lets the Talk Scripts run.
  deliver(events: readonly Event[]): void {
    const budget = this.budget ?? this.newBudget();
    budget.deliverBatch(events);
    for (const event of events) {
      this.title.deliver(this.group, event);
    }
    this.pump(budget);
  }

  /// A key no Binding took, as Player Input: to the Input Owner alone, or to
  /// every Talk Script when no prompt holds it.
  input(code: string): void {
    const key = keyName(code);
    if (this.question && this.started) {
      // Only the Run knows which keys its guard accepts. Keep distinct
      // presses in order so an ignored key cannot mask a later answer.
      if (!this.question.keys.includes(key)) {
        this.question = {
          ...this.question,
          keys: [...this.question.keys, key]
        };
      }
      return;
    }
    this.send(key, this.question?.script);
    this.pump();
  }

  /// Moves the host clock on by one frame, after the session has advanced.
  advance(seconds: number): void {
    this.now += seconds;
    this.pump();
  }

  private send(key: string, script: string | undefined): void {
    const pressed = { args: [text(key)], name: 'pressed' };
    if (script === undefined) {
      this.group.broadcast(pressed);
    } else {
      this.group.script(script)!.deliver(pressed);
    }
  }

  /// The Gameplay Session shares one budget across every pump in a step.
  withBudget<T>(budget: ReactionBudget, action: () => T): T {
    const previous = this.budget;
    this.budget = budget;
    try {
      return action();
    } finally {
      this.budget = previous;
    }
  }

  /// A fresh budget for one step, at this host's limits.
  newBudget(): ReactionBudget {
    return new ReactionBudget(this.title.reactionLimits);
  }

  /// Pumps until the display settles: answering a line that has played can
  /// let a Talk Script show the next in the same frame. A latched key goes in
  /// once its prompt's Run has reached what follows the prompt.
  private pump(budget = this.budget ?? this.newBudget()): void {
    for (;;) {
      const result = this.group.pump(BigInt(Math.round(this.now * MICROS)), {
        fuelCap: budget.fuelLeft
      });
      this.turn = undefined;
      budget.spendFuel(result.fuelUsed);
      this.record(result.reports);
      for (const report of result.reports) {
        if (report.kind === 'run end' && report.outcome !== 'unhandled') {
          budget.ran(report.script);
        }
        if (report.kind === 'run end' && report.outcome === 'limit fault') {
          budget.exhausted(
            `${report.script} on ${report.handler}: ${report.limit ?? 'Run limit'}`
          );
        }
        if (
          report.kind === 'run end' &&
          report.outcome !== 'completed' &&
          report.outcome !== 'unhandled'
        ) {
          const failed = result.reports.find(
            r => r.kind === 'call failed' && r.script === report.script
          );
          const detail =
            failed?.kind === 'call failed'
              ? failed.detail
              : (report.error?.message ?? report.outcome);
          throw new ReactionError(
            `${report.script} on ${report.handler ?? report.at?.handler}: ${detail}`
          );
        }
        if (report.kind === 'host error') {
          // NorthTalk reports host errors at Group level, without a Run ID.
          // Give the surrounding handlers and events without blaming one Run.
          const handlers = new Set<string>();
          for (const entry of result.reports) {
            if (entry.kind === 'run started') {
              budget.ran(entry.script);
              handlers.add(
                `${entry.script} on ${entry.selector ?? 'function'}`
              );
            } else if (entry.kind === 'run end' && entry.handler) {
              budget.ran(entry.script);
              handlers.add(`${entry.script} on ${entry.handler}`);
            }
          }
          const context = [...handlers].join(', ') || this.title.name;
          throw new ReactionError(
            budget.diagnostic(`${report.detail ?? report.code} (${context})`)
          );
        }
        if (report.kind === 'stop') {
          throw new ReactionError(`${report.script}: ${report.reason}`);
        }
        if (report.kind === 'effect failure') {
          throw new ReactionError(
            `${report.script}: ${report.detail ?? report.phase}`
          );
        }
      }
      if (result.state === 'sliced') {
        const active = this.group
          .inspect()
          .scripts.flatMap(script =>
            script.runs
              .filter(run => run.status !== 'suspended')
              .map(run => `${script.name} on ${run.handler}`)
          );
        budget.exhausted(`execution fuel (${active.join(', ')})`);
      }
      // Let the Run enter its wait before sending a buffered key. Cancelling,
      // timing out or moving on to a different action frees the display.
      if (this.question && !this.started) {
        if (!this.waitingForAnswer(this.question)) {
          this.question = null;
        } else if (this.question.keys.length) {
          // Pump after each key. When this Run moves on, discard any keys
          // left over so they cannot answer the next question.
          const [key, ...keys] = this.question.keys;
          this.send(key!, this.question.script);
          this.question = { ...this.question, keys };
          continue;
        } else {
          return;
        }
      }
      if (!this.settleDisplay()) {
        return;
      }
    }
  }

  private waitingForAnswer(question: Question): boolean {
    const script = this.group
      .inspect()
      .scripts.find(s => s.name === question.script);
    const run = script?.runs.find(r => r.id === question.run);
    return run?.wait === 'wait-for' || run?.wait === 'wait-for-any';
  }

  private record(reports: readonly Report[]): void {
    for (const report of reports) {
      if (report.kind === 'run end' && report.outcome === 'unhandled') {
        continue;
      }
      if (
        report.kind === 'run end' ||
        report.kind === 'run discarded' ||
        report.kind === 'call failed' ||
        report.kind === 'host error'
      ) {
        this.reports.push(report);
      }
    }
  }

  /// Plays the next line of the block on the display once it is free,
  /// answering the block after its last line. Pump again for an answer or
  /// a display that finished synchronously.
  private settleDisplay(): boolean {
    if (!this.question && !this.title.display.messagePlaying) {
      this.title.display.showPendingMessage?.();
    }
    if (this.title.display.messagePlaying) {
      return false;
    }
    const block = this.queue[0];
    if (!block) {
      return false;
    }
    if (this.started === block.lines.length) {
      this.queue.shift();
      this.started = 0;
      if (block.operation === 'turn') {
        this.turn = block.call.runId;
      }
      block.call.answer(nothing);
      return true;
    }
    if (block.operation === 'prompt') {
      this.question = {
        keys: [],
        run: block.call.runId,
        script: block.call.scriptName
      };
    }
    const line = block.lines[this.started++]!;
    this.title.display.showText(line);
    this.shown.push(line);
    return !this.title.display.messagePlaying;
  }

  private enqueue(block: Block): void {
    if (block.call.runId === this.turn) {
      this.queue.unshift(block);
    } else {
      this.queue.push(block);
    }
  }

  private defineDisplay(core: TsCore) {
    return core.defineCapability('display', {
      announce: {
        args: [shape.listOf(shape.text)],
        cost: { fuel: 1 },
        description: 'Queues a report whose opening lines are announcements.',
        mode: 'suspending',
        start: (call, lines) => {
          this.enqueue(blockFor(call, 'announce', lines));
        }
      },
      prompt: {
        args: [shape.text],
        cost: { fuel: 1 },
        description:
          'Shows a line asking for a key; once it shows, Player Input goes to this Run through the following answer wait.',
        mode: 'suspending',
        start: (call, line) => {
          this.enqueue(blockFor(call, 'prompt', text(line)));
        }
      },
      report: {
        args: [shape.listOf(shape.text)],
        cost: { fuel: 1 },
        description:
          "Shows lines back to back, with no other Talk Script's between them; answers after the last.",
        mode: 'suspending',
        start: (call, lines) => {
          this.enqueue(blockFor(call, 'report', lines));
        }
      },
      show: {
        args: [shape.text],
        cost: { fuel: 1 },
        description:
          'Queues a line for the display; answers once it has played.',
        mode: 'suspending',
        start: (call, line) => {
          this.enqueue(blockFor(call, 'show', text(line)));
        }
      },
      turn: {
        args: [],
        cost: { fuel: 1 },
        description:
          'Waits for the display so a Run can check eligibility before speaking.',
        mode: 'suspending',
        start: call => {
          this.enqueue(blockFor(call, 'turn'));
        }
      }
    });
  }
}
