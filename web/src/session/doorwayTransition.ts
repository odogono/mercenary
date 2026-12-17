import type { Vector3 } from '../orientation/index.ts';
import type { Doorway } from '../payload/documents.ts';

/// The Doorway Transition (ADR 0091): the Atari ST's palette wipe across the
/// 3D view as the player takes a Doorway, and the freeze of play it runs in.
///
/// Recovered from the ST release (`docs/research/targ-st-doorway-wipe.md`):
/// the view's 136 rows split at a row that moves 4 rows per VBL, 33 steps a
/// sweep. One side of the row shows a Room's flat fill and no lines; the other
/// shows a whole frame. Nothing is redrawn while it runs.
///
/// - Upward: the edge rises from row 132 to row 4, the old Room's flat fill
///   above it and the new Room's frame below it, then a 21-VBL hold.
/// - Downward: the new Room's flat fill covers the view for a 25-VBL hold, then
///   the edge falls from row 2 to row 130 with the old Room's frame below it.

export type DoorwayWipeDirection = 'down' | 'up';

const ROWS_PER_STEP = 4;
const STEPS = 33;
const CAPTURE_HZ = 60;

/// ADR 0102. Convert the recovered counts once, at the crossing definition.
/// The chord changes where the sweep meets the hold, in either order.
const crossing = (first: number, second: number) => ({
  change: first / CAPTURE_HZ,
  end: (first + second) / CAPTURE_HZ
});

export const DOORWAY_TIMELINE = {
  down: crossing(25, STEPS),
  up: crossing(STEPS, 21)
} as const;

/// Which way a crossing wipes, by the rule ten real ST crossings confirmed on
/// every wall: **up** when the player faces the wall the Doorway is in and walks
/// forward through it, **down** when they face away and back through it.
///
/// The ST computes it from raw position and heading words (`$45058..$45078`);
/// those are not the browser's axes or units, so this reads the rule itself.
/// A `zy` Doorway lies in a wall across `x`, an `xy` one in a wall across `z`;
/// the wall is on the Doorway's side of the player. The player faces it when
/// their heading is within 45° of the direction toward it. On foot, forward is
/// (−sin heading, −cos heading) in `x` and `z`.
export const doorwayWipeDirection = (
  doorway: Pick<Doorway, 'plane' | 'position'>,
  position: Vector3,
  heading: number
): DoorwayWipeDirection => {
  const acrossX = doorway.plane === 'zy';
  const toward = Math.sign(
    acrossX ? doorway.position.x - position.x : doorway.position.z - position.z
  );
  const forward = acrossX ? -Math.sin(heading) : -Math.cos(heading);
  return forward * toward > Math.SQRT1_2 ? 'up' : 'down';
};

/// A Doorway Transition under way: which way it wipes and how long it has run.
export interface DoorwayTransitionState {
  readonly direction: DoorwayWipeDirection;
  readonly elapsedSeconds: number;
  /// Session time at entry, unchanged for the lifetime of this crossing.
  readonly startedAt: number;
}

export const doorwayTransitionSeconds = (
  direction: DoorwayWipeDirection
): number => DOORWAY_TIMELINE[direction].end;

/// What the view shows at one VBL of a wipe.
export interface DoorwayWipeFrame {
  /// Whose fill covers them: the departed Room's (upward) or the arrived one's.
  readonly cover: 'arrived' | 'departed';
  /// Rows from the top of the 136-row view covered by a flat fill, 0 to 136.
  readonly coverRows: number;
  /// Whose frame shows below the cover.
  readonly shows: 'arrived' | 'departed';
}

export const DOORWAY_VIEW_ROWS = 136;

const sweptRows = (seconds: number) =>
  ROWS_PER_STEP * Math.floor((seconds + 1e-9) * CAPTURE_HZ);

/// The sweep moves in four-row steps even when sampled between captured frames.
export const doorwayWipeOf = ({
  direction,
  elapsedSeconds
}: DoorwayTransitionState): DoorwayWipeFrame | undefined => {
  const { change, end } = DOORWAY_TIMELINE[direction];
  if (elapsedSeconds < 0 || elapsedSeconds + 1e-9 >= end) {
    return undefined;
  }
  const beforeChange = elapsedSeconds + 1e-9 < change;
  if (direction === 'up') {
    return {
      cover: 'departed',
      coverRows: beforeChange ? 132 - sweptRows(elapsedSeconds) : 0,
      shows: 'arrived'
    };
  }
  return {
    cover: 'arrived',
    coverRows: beforeChange
      ? DOORWAY_VIEW_ROWS
      : 2 + sweptRows(elapsedSeconds - change),
    shows: 'departed'
  };
};

/// How long until the freeze ends.
export const doorwayTransitionSecondsLeft = (
  state: DoorwayTransitionState
): number =>
  Math.max(0, doorwayTransitionSeconds(state.direction) - state.elapsedSeconds);

/// The transition `seconds` further on, or undefined once the freeze is over.
export const advanceDoorwayTransition = (
  state: DoorwayTransitionState,
  seconds: number
): DoorwayTransitionState | undefined => {
  const elapsedSeconds = state.elapsedSeconds + seconds;
  return elapsedSeconds + 1e-9 >= doorwayTransitionSeconds(state.direction)
    ? undefined
    : { ...state, elapsedSeconds };
};
