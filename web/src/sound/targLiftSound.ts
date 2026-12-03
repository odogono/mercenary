import { DOOR_SOUND_IDLE_MIXER } from './targDoorSound.ts';

/// The motor hum Targ's Atari ST Lift Journey plays on the YM2149 (#1115, ADR 0098).
///
/// Recovered from `E1` `$4305E–$430BA` (ascent), `$43180–$431DC` (descent),
/// `$43166–$4317E` (ascent stop), and `$4818C–$481A6` (descent stop).
///
/// Each active lift VBL reads the pitch byte `p` (`$50..$80`) from `$42FAC + idx*4 + 3`
/// and writes:
/// - Channel B 12-bit period = `p << 4` (registers 2 & 3)
/// - Channel C 12-bit period = `(p << 4) + $400` (registers 4 & 5)
/// - Mixer register 7 = `$F8` (tones A/B/C enabled, noise disabled)
/// - Channel B & C volumes (registers 9 & 10) = `$0B` (11)
///
/// Completion zeroes channels B & C (registers 9 & 10 = 0) and restores the browser
/// YM2149's idle mixer (`$FF`).

export const LIFT_SOUND_MIXER = 0xf8;
export const LIFT_SOUND_VOLUME = 0x0b;
export const LIFT_SOUND_CHANNEL_C_OFFSET = 0x4_00;

export const liftMotorWrites = (
  pitchByte: number
): readonly (readonly [register: number, value: number])[] => {
  const periodB = (pitchByte & 0xff) << 4;
  const periodC = (periodB + LIFT_SOUND_CHANNEL_C_OFFSET) & 0x0f_ff;
  return [
    [2, periodB & 0xff],
    [3, (periodB >> 8) & 0x0f],
    [4, periodC & 0xff],
    [5, (periodC >> 8) & 0x0f],
    [7, LIFT_SOUND_MIXER],
    [9, LIFT_SOUND_VOLUME],
    [10, LIFT_SOUND_VOLUME]
  ];
};

export const LIFT_SOUND_STOP_WRITES: readonly (readonly [
  register: number,
  value: number
])[] = [
  [9, 0],
  [10, 0],
  [7, DOOR_SOUND_IDLE_MIXER]
];
