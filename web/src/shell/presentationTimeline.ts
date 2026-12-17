/// ADR 0102. Times and signed offsets are seconds from the sequence's own start.
export type CueTime<M extends string> =
  number | { readonly moment: M; readonly offset?: number };

export interface PresentationCue<T> {
  readonly at: number;
  readonly value: T;
}

/// Preserve authored order. Sorting after a retiming could hide a cue overtaking
/// the previous one. Equal times are allowed unless a cue reserves reading time.
export const resolveTimeline = <M extends string, T>(
  moments: Readonly<Record<M, number>>,
  cues: readonly {
    readonly at: CueTime<M>;
    readonly minimum?: number;
    readonly name: string;
    readonly value: T;
  }[]
): readonly PresentationCue<T>[] => {
  let previous: { at: number; minimum: number; name: string } | undefined;
  return cues.map(({ at, minimum = 0, name, value }) => {
    const seconds =
      typeof at === 'number' ? at : moments[at.moment] + (at.offset ?? 0);
    if (!Number.isFinite(seconds) || seconds < 0) {
      const source =
        typeof at === 'number'
          ? ''
          : ` (${at.moment} at ${moments[at.moment]}s, offset ${at.offset ?? 0}s)`;
      throw new Error(
        `${name} starts at ${seconds}s from sequence start${source}`
      );
    }
    if (previous !== undefined) {
      const available = seconds - previous.at;
      if (available + 1e-9 < previous.minimum) {
        throw new Error(
          `${previous.name} before ${name}: ${available.toFixed(3)}s available, ${previous.minimum}s required`
        );
      }
    }
    previous = { at: seconds, minimum, name };
    return { at: seconds, value };
  });
};

/// Each playback owns a cursor. Sampling a view never consumes a cue.
export class CueCursor<T> {
  private next = 0;
  constructor(private readonly cues: readonly PresentationCue<T>[]) {}

  through(seconds: number, emit: (cue: PresentationCue<T>) => void): void {
    while (
      this.next < this.cues.length &&
      this.cues[this.next]!.at <= seconds + 1e-9
    ) {
      emit(this.cues[this.next++]!);
    }
  }
}

/// Bracket a display sample without advancing playback. Hold the endpoints.
export const sampleWaypoints = <T extends { readonly at: number }>(
  table: readonly T[],
  at: number
): readonly [T, T, number] => {
  if (at <= table[0]!.at) {
    return [table[0]!, table[0]!, 0];
  }
  const last = table.at(-1)!;
  if (at >= last.at) {
    return [last, last, 0];
  }
  for (let index = 0; index + 1 < table.length; index += 1) {
    const a = table[index]!;
    const b = table[index + 1]!;
    if (at <= b.at) {
      return [a, b, (at - a.at) / (b.at - a.at)];
    }
  }
  return [last, last, 0];
};
