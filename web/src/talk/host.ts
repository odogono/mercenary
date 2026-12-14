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
  type Report,
  type RestoreOptions,
  type TsCore,
  type TsGroup
} from '@northtalk/ts/lean';

import librarySource from './dialogue.talk' with { type: 'text' };
import { ReactionBudget, type ReactionLimits } from './reactionBudget.ts';
import { TalkSaveRefused, type TalkSaveSnapshot } from './save.ts';

export interface TalkScript {
  readonly name: string;
  readonly source: string;
}

/// The Title controls pacing. A line holds the queue while messagePlaying
/// is true. The dialogue library sends a blank line to clear the display.
export interface TalkDisplay {
  readonly messagePlaying: boolean;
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
  readonly name: string;
  readonly objects?: TalkObjects;
  readonly reactionLimits?: ReactionLimits;
  readonly scripts: readonly TalkScript[];
}

/// A Talk Script's claim on Player Input: the Run whose prompt took it.
export interface InputClaim {
  readonly run: string;
  readonly script: string;
}

/// Lines that play back to back: one `show`, one `prompt`, or a whole
/// `report`. Another Talk Script's lines wait until the block ends.
interface Block {
  readonly call: Call<unknown>;
  /// Set for a prompt: the claim its line takes once it shows.
  readonly claim?: InputClaim;
  readonly lines: string[];
}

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
  /// Prompts holding Player Input, oldest first: the last is the Input Owner.
  claims: InputClaim[] = [];
  /// Every Run's end and every failure, for tests and diagnostics.
  readonly reports: Report[] = [];
  /// Each line a Talk Script showed, as it began to play.
  readonly shown: string[] = [];

  private readonly grants: Readonly<Record<string, Grant<unknown>>>;
  private readonly group: TsGroup;
  private readonly library: Library;
  /// A key the Input Owner pressed while its prompt was still playing, held
  /// for the `wait for` after it, ready once the prompt has been answered.
  private latched:
    | { readonly key: string; ready: boolean; readonly script: string }
    | undefined;
  private now = 0;
  private budget: ReactionBudget | undefined;
  private playing: Block | undefined;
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
    // Grant order affects the serialized Group. Keep display first and
    // preserve the library source verbatim (even comments affect identity).
    this.grants = { display: display.grant('all', undefined), ...grants };
    this.library = core.compileLibrary(
      { name: title.dialogueName, source: librarySource, version: '1' },
      [],
      operationDeclarations([display])
    );

    this.group =
      saved === undefined ? this.newGroup(core) : this.restore(core, saved);
    if (saved !== undefined) {
      // Reissued lines queue for the display at once, so a restored session
      // can tell who was speaking.
      this.pump();
    }
  }

  captureSaveSnapshot(): TalkSaveSnapshot {
    return {
      claims: this.claims.map(claim => ({ ...claim })),
      // The build carries every Talk Script's source, so the Save leaves it
      // out and restore asks for it back.
      group: toBase64(this.group.save({ sources: 'external' })),
      now: this.now
    };
  }

  private newGroup(core: TsCore): TsGroup {
    const group = core.newGroup({ name: this.title.name });
    group.addLibrary(this.library);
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

  /// The saved Group, brought up to the current Talk Scripts. One that no
  /// longer loads beside the current Library is refused (#933).
  ///
  /// A changed Library or Capability ends every Run, the Core restoring only
  /// Script Variables. A Talk Script no longer in the build is emptied, as no
  /// Core can unload one, and a new one loads with no `begin`. Display calls
  /// left pending are reissued, so their lines play again from the start.
  private restore(core: TsCore, saved: TalkSaveSnapshot): TsGroup {
    const { scripts } = this.title;
    let restored: ReturnType<typeof core.restore>;
    try {
      restored = core.restore(fromBase64(saved.group), {
        grants: (_script, name) => this.grants[name],
        // A changed Talk Script still hears what happened before the Save.
        keepMailbox: true,
        libraries: [this.library],
        name: this.title.name,
        onMismatch: 'reload changed',
        resolve: (kind, id) => this.title.objects?.resolve(kind, id),
        // This build's source: a Talk Script changed since the Save reloads
        // with its Script Variables, and the rest restore as they were.
        scriptSources: ({ name }) => ({
          source: scripts.find(script => script.name === name)?.source ?? ''
        })
      });
    } catch (error) {
      // Whether it no longer loads beside this build (`LoadError`) or is no
      // Group at all, the story it held can't come back.
      throw new TalkSaveRefused(
        error instanceof Error ? error.message : String(error)
      );
    }
    const { group, result } = restored;
    this.now = saved.now;
    const ended = new Set(result.discardedRuns);
    this.claims = saved.claims.filter(claim => !ended.has(claim.run));
    this.record(result.reports);
    const current = new Set(scripts.map(script => script.name));
    const reloaded = new Set(result.reloaded);
    for (const name of group.scriptNames()) {
      if (!current.has(name)) {
        this.record(group.reload(name, '', 'reset variables'));
        reloaded.add(name);
      }
    }
    for (const call of result.pending) {
      if (!reloaded.has(call.script)) {
        group.settle(call.id, { reissue: true });
      }
    }
    const loaded = new Set(group.scriptNames());
    for (const script of scripts) {
      if (!loaded.has(script.name)) {
        this.load(group, script);
      }
    }
    return group;
  }

  /// The Talk Script whose line plays or waits first for the display.
  get speaker(): string | undefined {
    return (this.playing ?? this.queue[0])?.call.scriptName;
  }

  /// Nothing for the display and no prompt waiting for Player Input.
  get isQuiet(): boolean {
    return (
      this.playing === undefined &&
      this.queue.length === 0 &&
      this.claims.length === 0 &&
      !this.title.display.messagePlaying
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
    const owner = this.claims.at(-1);
    if (owner !== undefined && this.playing?.claim?.run === owner.run) {
      this.latched = { key, ready: false, script: owner.script };
      return;
    }
    this.send(key, owner?.script);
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
      budget.spendFuel(result.fuelUsed);
      this.record(result.reports);
      for (const report of result.reports) {
        if (report.kind === 'run end' && report.outcome !== 'unhandled') {
          budget.ran(report.script);
        }
        if (report.kind === 'run end' && report.outcome === 'limit fault') {
          budget.exhausted(`${report.script}: ${report.limit ?? 'Run limit'}`);
        }
      }
      if (result.state === 'sliced') {
        budget.exhausted('execution fuel');
      }
      if (this.latched?.ready) {
        this.send(this.latched.key, this.latched.script);
        this.latched = undefined;
        continue;
      }
      if (!this.settleDisplay()) {
        return;
      }
    }
  }

  /// Keeps the reports and lets go of every claim whose Run has ended.
  private record(reports: readonly Report[]): void {
    for (const report of reports) {
      if (report.kind === 'run end' || report.kind === 'run discarded') {
        this.claims = this.claims.filter(claim => claim.run !== report.run);
        if (report.kind === 'run end' && report.outcome === 'unhandled') {
          // A World Event whose Guard didn't match: the commonest Run there is.
          continue;
        }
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
  /// answering the block after its last line. True if a call was answered.
  private settleDisplay(): boolean {
    if (this.title.display.messagePlaying) {
      return false;
    }
    let answered = false;
    if (this.playing?.lines.length === 0) {
      this.playing.call.answer(nothing);
      if (this.playing.claim !== undefined && this.latched !== undefined) {
        this.latched.ready = true;
      }
      this.playing = undefined;
      answered = true;
    }
    this.playing ??= this.queue.shift();
    const line = this.playing?.lines.shift();
    if (line !== undefined) {
      const claim = this.playing!.claim;
      if (claim !== undefined) {
        this.claims = [
          ...this.claims.filter(held => held.run !== claim.run),
          claim
        ];
      }
      this.title.display.showText(line);
      this.shown.push(line);
    }
    return answered;
  }

  private enqueue(block: Block): void {
    this.queue.push(block);
    this.settleDisplay();
  }

  private defineDisplay(core: TsCore) {
    return core.defineCapability('display', {
      prompt: {
        args: [shape.text],
        cost: { fuel: 1 },
        description:
          'Shows a line asking for a key; once it shows, Player Input goes to this Run until it ends.',
        mode: 'suspending',
        start: (call, line) => {
          this.enqueue({
            call,
            claim: { run: call.runId, script: call.scriptName },
            lines: [line]
          });
        }
      },
      report: {
        args: [shape.listOf(shape.text)],
        cost: { fuel: 1 },
        description:
          "Shows lines back to back, with no other Talk Script's between them; answers after the last.",
        mode: 'suspending',
        start: (call, lines) => {
          this.enqueue({
            call,
            // NorthTalk lists count from 1.
            lines: Array.from({ length: lines.length }, (_, at) =>
              lines.index(at + 1).asText()!
            )
          });
        }
      },
      show: {
        args: [shape.text],
        cost: { fuel: 1 },
        description:
          'Queues a line for the display; answers once it has played.',
        mode: 'suspending',
        start: (call, line) => {
          this.enqueue({ call, lines: [line] });
        }
      }
    });
  }
}
