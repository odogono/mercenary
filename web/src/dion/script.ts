import { emptyMessage, type DionMessageState } from './message.ts';

export interface DionScriptState {
  readonly available: readonly number[];
  readonly cabin: number;
  readonly flags: readonly boolean[];
  readonly keyA: boolean;
  readonly message: DionMessageState;
  readonly queued: number | null;
}

export const emptyNarrative = (): DionScriptState => ({
  available: [],
  cabin: 0,
  flags: Array<boolean>(64).fill(false),
  keyA: false,
  message: emptyMessage(),
  queued: null
});
