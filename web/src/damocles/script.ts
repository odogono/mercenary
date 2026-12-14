/// The original Damocles interpreter. A transition takes the session's
/// current gameplay facts alongside the suspended script and returns both.
import { BLANK_DAMOCLES_DISPLAY } from './display.ts';
import {
  credit,
  grantCarried,
  initialGameplayState,
  noiseWord,
  stepNoise,
  type GameplayState
} from './gameplay.ts';
import {
  ORDINARY_DISPLAY_FRAMES,
  advanceMessage,
  present,
  presentRead,
  shown,
  type MessageRules,
  type MessageState,
  type SystemMessageId
} from './messages.ts';
import type { DamoclesSaveScript } from './save.ts';
import {
  NO_KEY,
  SCRIPTS,
  SCRIPT_FOR_TRIGGER,
  TRIGGER_ARMING,
  WAIT_FROM_DOCUMENT,
  leadingWordDigits,
  type ScriptId,
  type Step
} from './scripts.ts';

/// One suspended script and where it stopped. A queued response is taken up as soon as the busy
/// flag clears, which is **before** the running script returns, so it nests one frame inside a
/// script that is still mid-step: a stack of one script's own steps cannot represent that
/// (docs/research/damocles-pickup-responses.md, the `run-pending` case).
export interface Frame {
  readonly script: ScriptId;
  readonly step: Step;
}

export interface Execution {
  readonly returnStack: readonly Frame[];
  readonly revision: number;
  readonly script: ScriptId;
  readonly step: Step;
}

export interface Trigger {
  readonly armed: boolean;
  readonly index: number;
  /// Bit 5. While busy, a queueable trigger is written to `pending` and is **not** disarmed.
  readonly queueable: boolean;
  readonly script: ScriptId | null;
  /// Bit 6. No pickup trigger sets it; the table's one sticky byte is index `$38`.
  readonly sticky: boolean;
}

export interface ScriptState extends GameplayState, ScriptRuntime {}

export interface ScriptRuntime extends MessageState {
  readonly busy: boolean;
  readonly counter: number;
  /// Bank word `$070102`. State, not a per-message constant: the shared epilogue drops it to 50
  /// and restores it, so one indexed record presents for 50 frames here and 200 elsewhere.
  readonly displayDuration: number;
  readonly execution: Execution | null;
  /// `$7BD8` without the busy bit 6, which `busy` is. The first offer's acceptance writes bit 0
  /// and TOLOSA's script bit 1.
  readonly flags: number;
  /// `$7B61`, the key latch: the make code of the last key the input poll read, or `NO_KEY`. The
  /// prompts clear it before they ask, and reading it never consumes it.
  readonly key: number;
  /// `$7A88`. One word, so a second queueable trigger replaces the first rather than joining a
  /// queue. Consumed by the frame loop once the busy flag clears, not by the trigger itself.
  readonly pending: number | null;
  /// The first BCD word of record `$00F9` at `$7C4A`, the first offer's proposed reward: 0 until
  /// an offer is made, and 0 again after the refusal. Accepting leaves the accepted figure.
  readonly reward: number;
  readonly triggers: readonly Trigger[];
}

export type Effect =
  | {
      /// `door-start` and `door-stop` are the second sound vector's door tone and noise burst
      /// (`$04C37A`, `$04C2B8`), asked for as any door starts and stops moving. `thud` is the
      /// first vector's noise `$04C630`, asked for as an on-foot step is first refused at a
      /// region edge. Aboard (#556), `bump` is `$04C470` on a refused move, `blast` (`$04C5A8`)
      /// and `splash` (`$04C016`) a hard landing on land and at sea, and `throttle` the key
      /// effect `$054848` a throttle key asks for, as a take or a drop does.
      ///
      /// The TOLOSA encounter (#581) asks for `shot` (`$04C610`) as the player fires or downs the
      /// ship, `thud` as the ship fires (`$04C630`, the same programme), and `zap` (`$04C652`) as
      /// its shot hits.
      ///
      /// A script's `if.key` asks for `answer`, the same key effect `$054848`, as the latch
      /// matches (#612), and a write to the balance asks for it as `credit` (#625).
      ///
      /// A BOOK wish arms `spell` (`$04BF5C`) itself, or `bump` for page 8 (#625).
      ///
      /// An Environmental Hazard (#1214) asks for `hazard-alarm` (`$04C16E`) as its countdown
      /// starts outdoors, and `channel-c-off` (`$04C1EE`) as it is held, ended or run out.
      ///
      /// `geiger-click` is `$04C6B2`, which the Geiger tick `$051D26` calls directly while the
      /// GEIGER COUNTER is on near the NOVABOMB (#1213).
      readonly cue:
        | 'answer'
        | 'blast'
        | 'blown-up'
        | 'bump'
        | 'channel-c-off'
        | 'credit'
        | 'door-start'
        | 'door-stop'
        | 'drop'
        | 'geiger-click'
        | 'hazard-alarm'
        | 'shot'
        | 'spell'
        | 'splash'
        | 'take'
        | 'throttle'
        | 'thud'
        | 'transporter'
        | 'zap';
      readonly type: 'sound-request';
    }
  | {
      /// A message has raised the gate and begins to scroll in, with the text it presents. The
      /// ST's VBL sounds channel A from that text as it arrives (#522).
      readonly text: string;
      readonly type: 'message';
    }
  | {
      /// `$0594A4` asked the GHETTOBLASTER's player to start (`$033F68` ← `$0100`) or to stop
      /// (← 1): its switch is on and it is carried, or no longer both (#1213).
      readonly playing: boolean;
      readonly type: 'music';
    };

export interface ScriptTransition {
  readonly effects: readonly Effect[];
  readonly state: ScriptState;
}

export interface ScriptRules extends MessageRules {
  /// The Catalogue's `craft.noise` words, which a random skip draws from.
  readonly noise: Uint16Array;
  readonly waitFrames: number;
}

/// Arming values are what the loaded image supplies. Nothing re-arms a trigger.
const triggerTable = (): readonly Trigger[] =>
  TRIGGER_ARMING.map(({ byte, index }) => ({
    armed: (byte & 0x80) !== 0,
    index,
    queueable: (byte & 0x20) !== 0,
    script: SCRIPT_FOR_TRIGGER[index] ?? null,
    sticky: (byte & 0x40) !== 0
  }));

export const initialScriptState = (): ScriptState => ({
  ...initialGameplayState(),
  busy: false,
  counter: 0,
  display: BLANK_DAMOCLES_DISPLAY,
  displayDuration: ORDINARY_DISPLAY_FRAMES,
  execution: null,
  flags: 0,
  key: NO_KEY,
  message: null,
  pending: null,
  read: null,
  reward: 0,
  triggers: triggerTable(),
  wish: false
});

const enter = (state: ScriptState, script: ScriptId): ScriptState => ({
  ...state,
  busy: true,
  execution: {
    returnStack:
      state.execution === null
        ? []
        : [
            ...state.execution.returnStack,
            { script: state.execution.script, step: state.execution.step }
          ],
    revision: SCRIPTS[script].revision,
    script,
    step: 0
  }
});

/// `$0555B8`–`$0555D8`: the input poll writes each key it reads to the latch, whatever the key
/// then does. A prompt reads it on its next frame.
export const latchKey = <T extends ScriptRuntime>(state: T, code: number): T =>
  state.key === code ? state : { ...state, key: code & 0xff };

/// Run the execution until it blocks. The sound requests its steps make are pushed to `cues`.
const runToBlock = (
  initial: ScriptState,
  rules: ScriptRules,
  cues: Effect[]
): ScriptState => {
  let state = initial;
  for (let guard = 0; guard < 1024; guard += 1) {
    const execution = state.execution;
    if (execution === null || state.message !== null) {
      return state;
    }
    const op = SCRIPTS[execution.script].ops[execution.step];
    if (op === undefined) {
      return { ...state, execution: null };
    }
    const advanced: Execution = { ...execution, step: execution.step + 1 };
    switch (op.kind) {
      case 'message':
        state = present(
          { ...state, execution: advanced },
          op.id,
          state.displayDuration
        );
        break;
      case 'set-duration':
        state = { ...state, displayDuration: op.frames, execution: advanced };
        break;
      case 'reset-wait':
        state = { ...state, counter: 0, execution: advanced };
        break;
      case 'random-skip': {
        // `$051A5E` reads the word and steps the pointer before it compares.
        const word = noiseWord(state, rules.noise);
        state = {
          ...stepNoise(state),
          execution: word < op.below ? { ...execution, step: op.to } : advanced
        };
        break;
      }
      case 'if-carried':
        // `$051A8C`: tests bit 7 of `$6FAA + 4 * slot`, the slot's carried flag.
        state = {
          ...state,
          execution:
            (rules.carries?.(op.slot) ?? false)
              ? { ...execution, step: op.to }
              : advanced
        };
        break;
      case 'if-flag':
        state = {
          ...state,
          execution:
            (state.flags & op.mask) === 0
              ? advanced
              : { ...execution, step: op.to }
        };
        break;
      case 'set-flag':
        state = {
          ...state,
          execution: advanced,
          flags: state.flags | op.mask
        };
        break;
      case 'set-encounter':
        state = { ...state, encounter: op.value, execution: advanced };
        break;
      case 'set-reward':
        state = { ...state, execution: advanced, reward: op.reward };
        break;
      case 'add-balance':
        cues.push({ cue: 'credit', type: 'sound-request' });
        state = {
          ...state,
          balance: credit(state.balance, op.amount),
          execution: advanced
        };
        break;
      case 'double-balance':
        // `$051BAA` (`record.bcd.three $00F8 $00F8 $00F8`): asks for `$054848` and adds the
        // balance to itself modulo twelve packed-decimal digits.
        cues.push({ cue: 'credit', type: 'sound-request' });
        state = {
          ...state,
          balance: credit(state.balance, state.balance),
          execution: advanced
        };
        break;
      case 'zero-balance':
        // `$051AA6` (`record.write $00F8 0 0 0`): writes six zero bytes with no sound request.
        state = { ...state, balance: 0, execution: advanced };
        break;
      case 'pay-reward':
        cues.push({ cue: 'credit', type: 'sound-request' });
        state = {
          ...state,
          balance: credit(state.balance, leadingWordDigits(state.reward)),
          execution: advanced
        };
        break;
      case 'clear-key':
        state = { ...state, execution: advanced, key: NO_KEY };
        break;
      case 'if-key':
        // `$051A7E`: a match asks for `$054848` and branches, and leaves the latch as it was.
        if (state.key === op.code) {
          cues.push({ cue: 'answer', type: 'sound-request' });
          state = { ...state, execution: { ...execution, step: op.to } };
        } else {
          state = { ...state, execution: advanced };
        }
        break;
      case 'if-wait':
        // `$051A42`: the unsigned counter below the operand branches. The branch is always back
        // to the prompt's first key test, so it waits for the next frame to read the keys again.
        if (state.counter < op.below) {
          return { ...state, execution: { ...execution, step: op.to } };
        }
        state = { ...state, execution: advanced };
        break;
      case 'set-carried':
        state = {
          ...state,
          carried: grantCarried(state.carried, op.slot),
          execution: advanced
        };
        break;
      case 'poll-wait': {
        const threshold =
          op.frames === WAIT_FROM_DOCUMENT ? rules.waitFrames : op.frames;
        if (state.counter < threshold) {
          return state;
        }
        state = { ...state, execution: advanced };
        break;
      }
      case 'clear-busy':
        // Script 6 cleared $0040 at $07064A and, with its return at $07064E not yet executed,
        // the dispatch loop launched the pending script and pushed $07064E. So the flag clears
        // one step before the return and the dispatch runs in that gap: blocking here is what
        // makes the queued response nest inside a script that has not returned.
        state = { ...state, busy: false, execution: advanced };
        if (state.pending !== null) {
          return state;
        }
        break;
      case 'return': {
        const [outer, ...rest] = [...execution.returnStack].reverse();
        state =
          outer === undefined
            ? { ...state, execution: null }
            : {
                ...state,
                execution: {
                  returnStack: rest.reverse(),
                  revision: SCRIPTS[outer.script].revision,
                  script: outer.script,
                  step: outer.step
                }
              };
        break;
      }
    }
  }
  throw new Error('Damocles Script did not block');
};

/// Take up a queued response. The dispatch loop at `$05194C` picks `$7A88` up and `$054764` arms
/// and enters the script, clearing the word first -- so a pending index that no longer names an
/// armed trigger is consumed and refused, exactly as the `run-N` re-arm cases observed.
const takePending = (
  state: ScriptState,
  rules: ScriptRules,
  cues: Effect[]
): ScriptState => {
  if (state.pending === null || state.busy) {
    return state;
  }
  const cleared: ScriptState = { ...state, pending: null };
  const trigger = cleared.triggers.find(item => item.index === state.pending);
  if (
    trigger === undefined ||
    !trigger.armed ||
    trigger.script === null ||
    !(trigger.script in SCRIPTS)
  ) {
    return cleared;
  }
  return runToBlock(
    {
      ...enter(cleared, trigger.script),
      triggers: cleared.triggers.map(item =>
        item.index === trigger.index && !item.sticky
          ? { ...item, armed: false }
          : item
      )
    },
    rules,
    cues
  );
};

export const runFrame = (
  input: ScriptState,
  rules: ScriptRules
): ScriptTransition => {
  const state = advanceMessage(
    {
      ...input,
      counter: (input.counter + 1) % 65_536
    },
    rules
  );
  // `$05193E`: nothing is dispatched while the gate is up, and a queued Read goes first. A
  // queued wish takes the dispatch head too, but its action is the session's (`wishDue`).
  const cues: Effect[] = [];
  const next =
    state.message === null && state.read !== null
      ? presentRead(state, state.read, rules)
      : state.message === null && state.wish
        ? state
        : takePending(runToBlock(state, rules, cues), rules, cues);
  return { effects: [...cues, ...shown(input, next, rules)], state: next };
};

/// `$054770`, entered past the busy test and the `$7A88` clear the dispatch loop performs.
///
/// The order is the recovered one. An already-fired trigger is refused **before** the busy test,
/// because its arming byte is `$00` and the `bpl` at `$054776` returns before anything else is
/// read. While busy, bit 5 queues and anything else is discarded and stays armed. The queue path
/// writes `pending` unconditionally, so a second queueable trigger replaces the first.
export const fireTrigger = (
  input: ScriptState,
  index: number,
  rules: ScriptRules
): ScriptTransition => {
  const trigger = input.triggers.find(item => item.index === index);
  if (trigger === undefined || !trigger.armed || trigger.script === null) {
    return { effects: [], state: input };
  }
  if (input.busy) {
    return {
      effects: [],
      state: trigger.queueable ? { ...input, pending: index } : input
    };
  }
  // The launch path clears bit 7 only, so trigger 5's $A0 becomes $20 and stays queueable.
  const entered: ScriptState = {
    ...enter(input, trigger.script),
    triggers: input.triggers.map(item =>
      item.index === index && !item.sticky ? { ...item, armed: false } : item
    )
  };
  const cues: Effect[] = [];
  const state = runToBlock(entered, rules, cues);
  return { effects: [...cues, ...shown(input, state, rules)], state };
};

export const presentSystemMessage = (
  input: ScriptState,
  id: SystemMessageId,
  rules: ScriptRules
): ScriptTransition => {
  const state = present(input, id, rules.messageFrames);
  return { effects: shown(input, state, rules), state };
};

/// `busy`, and each trigger's script, queue bit and sticky bit, are recomputed rather than
/// stored: they are content, and the recovered program has no writer that could move them.
export const scriptFromSave = (saved: DamoclesSaveScript): ScriptState => ({
  ...saved,
  busy: saved.execution !== null,
  triggers: saved.triggers.map(trigger => {
    const arming = TRIGGER_ARMING.find(item => item.index === trigger.index);
    return {
      ...trigger,
      queueable: ((arming?.byte ?? 0) & 0x20) !== 0,
      script: SCRIPT_FOR_TRIGGER[trigger.index] ?? null,
      sticky: ((arming?.byte ?? 0) & 0x40) !== 0
    };
  })
});

/// Keep the flat Save layout. Only the busy bit and trigger metadata
/// are derived from the suspended script and the original trigger table.
export const scriptForSave = ({
  busy: _busy,
  triggers,
  ...state
}: ScriptState): DamoclesSaveScript => ({
  ...state,
  triggers: triggers.map(({ armed, index }) => ({ armed, index }))
});
