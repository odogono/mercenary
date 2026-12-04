import { readFileSync } from 'node:fs';

import type { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';

/// The original's recorded routes, as their tracked ledgers hold them (`route`): the key
/// mailbox `$56726` scancodes and stick copy `$7056` bytes, each written at the loop top of a
/// numbered game frame `$7180`. #1065's runs from the opening to the Body Landing on ERIS
/// (#1076); #1084's continues it to the Body Landing on VESTA (#1086).
///
/// Boarding the EAGLE starts its flight as playback start `$52742` does, with `$7180` at 0, so
/// the frame numbers after the Board count from there again.

interface Ledger {
  readonly landing: {
    readonly atLandingEntry: { readonly system: readonly number[] };
    readonly surfaceTrace: {
      readonly frames: Readonly<
        Record<string, { readonly eye: readonly string[] }>
      >;
    };
  };
  readonly route: {
    readonly inputs: readonly (readonly [number, 'key' | 'stick', number])[];
    readonly landingFrame: number;
  };
}

/// A traced eye, `$`-prefixed hex words, as unsigned numbers.
const eyeOf = (eye: readonly string[]): readonly [number, number, number] => {
  const [x, y, z] = eye.map(word => Number.parseInt(word.slice(1), 16));
  return [x!, y!, z!];
};

export interface RouteInput {
  readonly frame: number;
  readonly kind: 'key' | 'stick';
  readonly value: number;
}

const recordedRoute = (file: string) => {
  const ledger = JSON.parse(
    readFileSync(
      new URL(`../../research/mercenary-iii-st/${file}`, import.meta.url),
      'utf8'
    )
  ) as Ledger;
  return {
    inputs: ledger.route.inputs.map(([frame, kind, value]): RouteInput => ({
      frame,
      kind,
      value
    })),
    /// How many inputs come before and with the Board: the frame word counts from 0 after it.
    boarded:
      ledger.route.inputs.findIndex(
        ([, kind, value]) => kind === 'key' && value === 0x30
      ) + 1,
    landingFrame: ledger.route.landingFrame,
    /// The System position at the original's landing entry `$5A15E`.
    landingSystem: ledger.landing.atLandingEntry.system,
    /// The original's eye at each traced loop top, as unsigned words.
    trace: new Map(
      Object.entries(ledger.landing.surfaceTrace.frames).map(([frame, f]) => [
        Number(frame),
        eyeOf(f.eye)
      ])
    )
  };
};

export type RecordedRoute = ReturnType<typeof recordedRoute>;
export const ERIS_ROUTE = recordedRoute('eris-body-landing-evidence.json');
export const VESTA_ROUTE = recordedRoute('vesta-body-landing-evidence.json');
/// #1110's, on from VESTA's landing to DAMOCLES's (#1113).
export const DAMOCLES_ROUTE = recordedRoute(
  'damocles-body-landing-evidence.json'
);
/// #1134's, on from ERIS's landing to CLOTHO's (#1136).
export const CLOTHO_ROUTE = recordedRoute('clotho-body-landing-evidence.json');
/// #1152's, on from ERIS's landing to GAEA's (#1154).
export const GAEA_ROUTE = recordedRoute('gaea-body-landing-evidence.json');
/// #1161's, on from ERIS's landing to DION's (#1163).
export const DION_ROUTE = recordedRoute('dion-body-landing-evidence.json');

/// DION, which turns 2,302 a tick, has turned 424 cells' worth further: Dion reaches its
/// landing at tick 12,094, 3,018 ticks ahead of the original
/// (docs/research/mercenary-iii-dion-body-landing.md).
export const DION_CADENCE_SHIFT = 0x1_a8_00_00;

/// GAEA, which turns 690 a tick, has turned 116 cells' worth further: Dion reaches its landing
/// at tick 11,350, 2,796 ticks ahead of the original
/// (docs/research/mercenary-iii-gaea-body-landing.md).
export const GAEA_CADENCE_SHIFT = 0x74_00_00;

/// CLOTHO, which turns 5,546 a tick, has turned 1,036 cells' worth further: Dion reaches its
/// landing at tick 12,338, 3,057 ticks ahead of the original
/// (docs/research/mercenary-iii-clotho-body-landing.md).
export const CLOTHO_CADENCE_SHIFT = 0x4_0c_00_00;

/// VESTA, which turns 12,662 a tick, has turned 1,676 cells' worth further: Dion reaches its
/// landing 2,168 ticks after the original (docs/research/mercenary-iii-vesta-body-landing.md).
export const VESTA_CADENCE_SHIFT = 0x6_8c_00_00;

/// DAMOCLES, which turns 186 a tick, has turned 64 cells' worth further: Dion reaches its
/// landing at tick 33,466, about 5,391 ticks after the original
/// (docs/research/mercenary-iii-damocles-body-landing.md).
export const DAMOCLES_CADENCE_SHIFT = 0x40_00_00;

/// Eris has turned 48 cells' worth further when Dion lands. Body rotation counts ticks, and
/// Dion runs ADR 0058's fixed cadence, eleven ticks a frame on foot and four flown: it reaches
/// the landing at tick 8,462, where the original's run, whose frames took their scene's VBLs,
/// was at 6,012 from source tick 29. Every frame-counted value matches.
export const CADENCE_SHIFT = 0x30_00_00;

/// The browser key each scancode the route writes stands for, by Dion's Control Profile: Take
/// `T`, Board `B`, the throttle digits, Space to brake, and `Backspace` for the ST's Escape.
export const KEY_CODES: Readonly<Record<number, string>> = {
  0x01: 'Backspace',
  0x0a: 'Digit9',
  0x0b: 'Digit0',
  0x03: 'Digit2',
  0x04: 'Digit3',
  0x30: 'KeyB',
  0x05: 'Digit4',
  0x39: 'Space',
  0x06: 'Digit5',
  0x07: 'Digit6',
  0x48: 'KeyT',
  0x08: 'Digit7'
};

/// The arrows a stick byte holds: forward, back, left and right.
export const stickCodes = (value: number): readonly string[] =>
  (
    [
      [1, 'ArrowUp'],
      [2, 'ArrowDown'],
      [4, 'ArrowLeft'],
      [8, 'ArrowRight']
    ] as const
  )
    .filter(([bit]) => value & bit)
    .map(([, code]) => code);

/// Press one key in the session as the Control Profile's binding for it does.
const pressCode = (session: TourcraftSession, code: string): void => {
  if (code === 'KeyT') {
    session.press('take');
  } else if (code === 'KeyB') {
    session.press('board');
  } else if (code === 'Backspace') {
    session.launchCraft();
  } else if (code === 'Space') {
    session.throttleKey(57);
  } else {
    const digit = Number(/^Digit(\d)$/.exec(code)![1]);
    session.throttleKey((digit === 0 ? 10 : digit) + 1);
  }
};

/// Hold a stick byte's arrows as the Control Profile reads them: on foot the vertical walks,
/// aboard it pitches, with forward nose-down.
const holdStick = (session: TourcraftSession, value: number): void => {
  const flight = session.snapshot.tourcraft?.flight;
  const onFoot =
    flight === null || flight === undefined || flight.mode === 'foot';
  const held = stickCodes(value);
  const vertical =
    Number(held.includes('ArrowUp')) - Number(held.includes('ArrowDown'));
  session.intent = {
    ...IDLE,
    pitch: onFoot || vertical === 0 ? 0 : -vertical,
    turn:
      Number(held.includes('ArrowRight')) - Number(held.includes('ArrowLeft')),
    walk: vertical
  };
};

/// Run the session tick by tick, giving each route input at the top of its frame, until `done`
/// says to stop at a frame top, before that frame's inputs. `done` reads the frame word and how
/// many inputs have been given, since the word counts again from the Board. Returns that count.
export const replayRoute = (
  session: TourcraftSession,
  done: (word: number, given: number) => boolean,
  from = 0,
  route: RecordedRoute = ERIS_ROUTE
): number => {
  let next = from;
  let top = -1;
  for (let tick = 0; tick < 60_000; tick += 1) {
    const word = session.snapshot.frameCounter;
    if (word !== top) {
      top = word;
      if (done(word, next)) {
        return next;
      }
      for (
        let input = route.inputs[next];
        input !== undefined && input.frame === word;
        input = route.inputs[++next]
      ) {
        if (input.kind === 'stick') {
          holdStick(session, input.value);
        } else {
          pressCode(session, KEY_CODES[input.value]!);
        }
      }
    }
    session.advance(1 / 50);
    session.drainSound();
  }
  throw new Error(
    `the route stopped short, at frame ${session.snapshot.frameCounter}`
  );
};
