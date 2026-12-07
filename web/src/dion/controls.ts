import { stMakeCode } from '../damocles/keys.ts';
import type { HeadCommand } from '../interaction/index.ts';
import type { ControlProfileActions } from '../shell/input.ts';
import type { DionAction } from './session.ts';

/// The TAXICARD's actions on the keypad keys Damocles reads as Head Commands: the same ST
/// scancodes, keypad Enter `$72`, `*` `$66` and `+` `$4E` (ADR 0064).
export const CARD_ACTIONS: Readonly<Record<HeadCommand, DionAction>> = {
  next: 'plus',
  open: 'activate',
  previous: 'minus',
  read: 'star'
};

const inert = (): void => {};

/// Mercenary III's side of Damocles's Control Profile, whole (ADR 0064). Every action its port
/// has not reached yet takes its key and does nothing, so the Controls Page lists the same
/// Bindings as Damocles's.
export const dionControlActions = (options: {
  readonly act: (action: DionAction) => void;
  readonly extendedControls: () => boolean;
  /// A key's ST make code, for the last-key latch `$71FB` the scripts' `if_key` reads (#1099).
  readonly keyMake?: (code: number) => void;
  /// Keypad digits `0`–`9` for mode 3 (TIMED DETONATOR, #1173).
  readonly keypadDigit?: (digit: number) => void;
  readonly launch?: () => void;
  /// A Floor key: whether the lift took it (#835). Outside a lift it keeps its other meaning.
  readonly liftKey?: (floor: number) => boolean;
  readonly passenger: () => boolean;
  readonly recentreLook?: () => void;
  readonly throttleKey?: (key: number) => void;
  readonly throttleNotchStep?: (direction: -1 | 1) => void;
  readonly throttleScale?: (direction: -1 | 1) => void;
  /// A digit key in a Transporter: whether the Transporter took it (#1055).
  readonly transporterKey?: (digit: number) => boolean;
}): ControlProfileActions => ({
  drop: () => options.act('drop'),
  extendedControls: options.extendedControls,
  headCommand: command => options.act(CARD_ACTIONS[command]),
  // Damocles's make-code table: Mercenary III's input poll stores the same codes (`$56844`).
  // On foot, Space (`$39` / 57) is not claimed by `SHUT THROTTLE` (`group: 'aboard'`), so forward
  // it to `throttleKey(57)` for on-foot Space actions (`FRUIT MACHINE` / `WHEEL OF FORTUNE`,
  // `$56894..$568BE`).
  keyMake: code => {
    const make = stMakeCode(code);
    if (make !== undefined) {
      options.keyMake?.(make);
      if (make === 57 && !options.passenger()) {
        options.throttleKey?.(57);
      }
    }
  },
  keypadDigit: options.keypadDigit ?? inert,
  launch: options.launch ?? inert,
  leaveCraft: () => options.act('leave'),
  liftKey: options.liftKey ?? (() => false),
  // The shared profile reads only whether the player is aboard, and a passenger leaves by LEAVE
  // CRAFT; the session keeps its own passenger reference.
  occupancy: () =>
    options.passenger() ? { kind: 'aboard', slot: 0 } : { kind: 'onFoot' },
  reach: action => {
    if (action === 'board' || action === 'take') {
      options.act(action);
    }
  },
  recentreLook: options.recentreLook ?? inert,
  rotateStack: direction => options.act(direction),
  shutThrottle: () => options.throttleKey?.(57),
  throttleNotchStep: options.throttleNotchStep ?? inert,
  throttleNotchValue: notch => options.throttleKey?.(notch + 1),
  throttleReverseNotch: notch => options.throttleKey?.(notch + 58),
  throttleStep: delta => {
    if (delta !== 0) {
      options.throttleScale?.(delta < 0 ? -1 : 1);
    }
  },
  transporterKey: options.transporterKey ?? (() => false)
});

/// The ST scancode of a browser key on the main keyboard, for the REGISTRATION CARD, whose
/// keys type a name (`$567AE`, #1086): digits, letters, the punctuation its keymap `$56AA2`
/// types, Space, Backspace and Return. Undefined for any other key.
export const ST_SCANCODES: Readonly<Record<string, number>> = {
  Backslash: 0x2b,
  Backspace: 0x0e,
  Comma: 0x33,
  Digit0: 0x0b,
  Digit1: 0x02,
  Digit2: 0x03,
  Digit3: 0x04,
  Digit4: 0x05,
  Digit5: 0x06,
  Digit6: 0x07,
  Digit7: 0x08,
  Digit8: 0x09,
  Digit9: 0x0a,
  Enter: 0x1c,
  Equal: 0x0d,
  KeyA: 0x1e,
  KeyB: 0x30,
  KeyC: 0x2e,
  KeyD: 0x20,
  KeyE: 0x12,
  KeyF: 0x21,
  KeyG: 0x22,
  KeyH: 0x23,
  KeyI: 0x17,
  KeyJ: 0x24,
  KeyK: 0x25,
  KeyL: 0x26,
  KeyM: 0x32,
  KeyN: 0x31,
  KeyO: 0x18,
  KeyP: 0x19,
  KeyQ: 0x10,
  KeyR: 0x13,
  KeyS: 0x1f,
  KeyT: 0x14,
  KeyU: 0x16,
  KeyV: 0x2f,
  KeyW: 0x11,
  KeyX: 0x2d,
  KeyY: 0x15,
  KeyZ: 0x2c,
  Minus: 0x0c,
  Period: 0x34,
  Quote: 0x28,
  Semicolon: 0x27,
  Slash: 0x35,
  Space: 0x39
};
