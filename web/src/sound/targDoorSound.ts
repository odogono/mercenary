import {
  DOORWAY_TIMELINE,
  type DoorwayWipeDirection
} from '../session/doorwayTransition.ts';
import { resolveTimeline } from '../shell/presentationTimeline.ts';

/// The door sound Targ's Atari ST wipes play during a Doorway Transition (#978, ADR 0091).
///
/// Recovered from the ST release (docs/research/targ-st-doorway-wipe.md#the-door-sound) and
/// confirmed by Hatari's `psg_write` trace on real crossings. Each wipe writes the YM2149 inline
/// at three points: as it starts, between its sweep and its hold, and as it ends. Tones B and C
/// play at fixed volume 12 with every noise gate shut; no envelope. Channel A stays at volume 0.
///
/// The ST restores its own mixer shadow (`$624EA`) at the end. Targ's browser YM2149 carries
/// nothing else, so the end returns the mixer to all-off instead.

export interface DoorChord {
  readonly join: DoorWrites;
  readonly writes: DoorWrites;
}
export type DoorWrites = readonly (readonly [
  register: number,
  value: number
])[];

/// The browser YM2149's idle mixer: every tone and noise gate off.
export const DOOR_SOUND_IDLE_MIXER = 0xff;

export const doorCommands = (writes: DoorWrites) =>
  writes.map(([register, value]) => ({ kind: 'ym' as const, register, value }));

/// Preserve the channel shutdown order of each ST routine.
export const DOOR_OFF: Readonly<Record<DoorwayWipeDirection, DoorWrites>> = {
  down: [
    [10, 0],
    [9, 0],
    [7, DOOR_SOUND_IDLE_MIXER]
  ],
  up: [
    [9, 0],
    [10, 0],
    [7, DOOR_SOUND_IDLE_MIXER]
  ]
};

const doorSound = (
  direction: DoorwayWipeDirection,
  onset: DoorWrites,
  change: DoorWrites
) => {
  const off = DOOR_OFF[direction];
  return resolveTimeline<'change' | 'end', DoorChord>(
    DOORWAY_TIMELINE[direction],
    [
      { at: 0, name: 'opening chord', value: { join: onset, writes: onset } },
      {
        at: { moment: 'change' },
        name: 'second chord',
        value: {
          // A late join needs the levels and mixer, without the superseded periods.
          join: [...change, ...onset.filter(([register]) => register >= 7)],
          writes: change
        }
      },
      {
        at: { moment: 'end' },
        name: 'idle mixer',
        value: { join: off, writes: off }
      }
    ]
  );
};

export const TARG_DOOR_SOUND = {
  // `$41AEE`: C = $890, B = $980; the 33-VBL sweep; `$41BC2`: B = $780, C = $680;
  // the 21-VBL hold; `$41C1C`: off.
  up: doorSound(
    'up',
    [
      [4, 0x90],
      [5, 0x08],
      [2, 0x80],
      [3, 0x09],
      [10, 12],
      [9, 12],
      [7, 0xf8]
    ],
    [
      [2, 0x80],
      [3, 0x07],
      [4, 0x80],
      [5, 0x06]
    ]
  ),
  // `$41C64`: the same chord; the 25-VBL hold; `$41D0E`: C = $780, B = $680;
  // the 33-VBL sweep; `$41DCE`: off.
  down: doorSound(
    'down',
    [
      [4, 0x90],
      [5, 0x08],
      [2, 0x80],
      [3, 0x09],
      [9, 12],
      [10, 0],
      [10, 12],
      [7, 0xf8]
    ],
    [
      [4, 0x80],
      [5, 0x07],
      [2, 0x80],
      [3, 0x06]
    ]
  )
};
