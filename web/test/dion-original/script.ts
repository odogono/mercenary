import type { DionContent } from '../../src/dion/content.ts';
import {
  emptyMessage,
  startMessage,
  tickMessage,
  type DionMessageState
} from '../../src/dion/message.ts';
import type { DionInstruction } from '../../src/dion/narrative.ts';

// Title-local interpreter over decoded facts, independently implemented from R2/#642.
export interface DionScriptState {
  readonly available: readonly number[];
  readonly cabin: number;
  readonly flags: readonly boolean[];
  readonly hold: number;
  readonly keyA: boolean;
  readonly message: DionMessageState;
  readonly pc: number | null;
  readonly queued: number | null;
  readonly stack: readonly number[];
  readonly timed: {
    readonly remaining: number;
    readonly script: number;
  } | null;
  readonly wait: number;
}

export const emptyNarrative = (): DionScriptState => ({
  available: [0x19, 0x33, 0x34],
  cabin: 0,
  flags: Array<boolean>(64).fill(false),
  hold: 200,
  keyA: false,
  message: emptyMessage(),
  pc: null,
  queued: null,
  stack: [],
  timed: null,
  wait: 0
});

export class DionNarrative {
  state: DionScriptState;
  private readonly instructions: ReadonlyMap<number, DionInstruction>;
  constructor(
    protected readonly content: DionContent,
    restore = emptyNarrative()
  ) {
    this.state = restore;
    this.instructions = new Map(
      content.scripts.routines.flatMap(r =>
        r.instructions.map(i => [i.address, i] as const)
      )
    );
  }
  start(script: number): boolean {
    if (this.state.flags[6] || !this.state.available.includes(script)) {
      return false;
    }
    const pc = this.content.scripts.entries.get(script);
    if (pc === undefined) {
      return false;
    }
    const flags = [...this.state.flags];
    flags[6] = true;
    this.state = {
      ...this.state,
      available: this.state.available.filter(n => n !== script),
      flags,
      pc,
      stack: this.state.pc === null ? [] : [this.state.pc]
    };
    return true;
  }
  idMessage(id: number): boolean {
    const message = this.content.messages[id];
    return (
      message !== undefined &&
      this.request(message.text, 200, message.scrollsOut)
    );
  }
  /// `$52860`: one row of a document a Read hands to the message bar, held as an ID message is.
  present(text: string, scrollsOut: boolean): boolean {
    return this.request(text, 200, scrollsOut);
  }
  protected request(text: string, hold: number, scrollsOut = false): boolean {
    if (this.state.message.busy) {
      return false;
    }
    this.state = {
      ...this.state,
      message: startMessage(this.state.message, text, hold, scrollsOut)
    };
    return true;
  }
  tick(): void {
    const { message, timed } = this.state;
    this.state = {
      ...this.state,
      message: tickMessage(this.content.panel, message),
      timed:
        timed === null
          ? null
          : { ...timed, remaining: Math.max(0, timed.remaining - 1) },
      wait: (this.state.wait + 1) & 0xff_ff
    };
  }
  frame(): void {
    if (
      this.state.timed?.remaining === 0 &&
      this.start(this.state.timed.script)
    ) {
      this.state = { ...this.state, timed: null };
    }
    if (this.state.message.busy) {
      return;
    }
    if (!this.state.flags[6] && this.state.queued !== null) {
      const script = this.state.queued;
      this.state = { ...this.state, queued: null };
      this.start(script);
    }
    if (this.state.pc === null) {
      return;
    }
    const instruction = this.instructions.get(this.state.pc!);
    if (instruction === undefined) {
      throw new Error(`Unknown MIII instruction ${this.state.pc}`);
    }
    const operands = instruction.operands;
    let next: number | null = instruction.next;
    switch (instruction.op) {
      case 0x00:
        next = null;
        break;
      case 0x02:
        this.state = { ...this.state, wait: 0 };
        break;
      case 0x03:
        next = operands[0]!;
        break;
      case 0x04:
        this.state = {
          ...this.state,
          stack: [...this.state.stack, instruction.next]
        };
        next = operands[0]!;
        break;
      case 0x05:
        next = this.state.stack.at(-1) ?? null;
        this.state = { ...this.state, stack: this.state.stack.slice(0, -1) };
        break;
      case 0x07:
        if (this.state.wait < operands[0]!) {
          next = instruction.address;
        }
        break;
      case 0x10:
      case 0x11: {
        const flags = [...this.state.flags];
        flags[operands[0]!] = instruction.op === 0x10;
        this.state = { ...this.state, flags };
        break;
      }
      case 0x14:
        this.request(
          this.content.messages[operands[0]!]!.text,
          this.state.hold
        );
        break;
      case 0x19: {
        const value = operands[1]! * 256 + operands[2]!;
        if (operands[0] === 0x6_ff_46) {
          this.state = { ...this.state, hold: value };
        } else if (operands[0] === 0x6_ff_4a) {
          this.state = { ...this.state, cabin: value };
        } else {
          throw new Error('Unsupported MIII script store');
        }
        break;
      }
      case 0x20:
        if (operands[0] !== 0x26 || operands[1] !== 0x87) {
          throw new Error('Unsupported MIII object bit');
        }
        this.state = { ...this.state, keyA: true };
        break;
      case 0x25:
        this.request(instruction.text!, this.state.hold);
        break;
      default:
        throw new Error(`Unsupported MIII opcode ${instruction.op}`);
    }
    this.state = { ...this.state, pc: next };
  }
}
