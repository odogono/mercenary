import { emptyMessage, type DionMessageState } from './message.ts';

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
