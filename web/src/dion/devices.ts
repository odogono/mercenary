import {
  craftAdd,
  craftLongFloat,
  craftSquare,
  type CraftArithmetic
} from '../craft/pass.ts';
import type { CarriedResident } from './carry.ts';
import type { DionHead } from './head.ts';

/// `$513EC..$5157C`: WHEEL OF FORTUNE (`147`) state (`$6E94`, `$6E96`, `$6E98`, `$B334..$B335`).
export interface DionWheelState {
  /// `$6E96`: unsigned 16-bit wheel angle (`0..65535`).
  readonly angle: number;
  /// `$6E98`: last quantised high-byte sector (`(($6E96 >> 8) + 8) & $F0`).
  readonly sector: number;
  /// `$6E94`: signed 16-bit wheel speed (`0` idle, `> 0` spinning, `< 0` settling).
  readonly speed: number;
  /// `$B334..$B335`: 2-char ASCII payout readout (`" 0"`, `" 1"`, `" 3"`, `" 5"`, `"10"`).
  readonly text: string;
}

/// Dion's device owners: `$710C/$710E/$7110`, the rotating random table, the
/// fruit machine's `$6E9A..$6EA0` and `$B330` reels, and the wheel of fortune's
/// `$6E94..$6E98` and `$B334` readout. No executable pointers are saved.
export interface DionDevices {
  readonly counter: number;
  readonly machine: {
    readonly count: number;
    readonly credit: number;
    readonly delay: number;
    readonly payout: number;
    readonly reels: readonly number[];
    readonly stage: number;
  };
  readonly priority: number;
  readonly randomCursor: number;
  readonly randomWords: readonly number[];
  readonly wheel: DionWheelState;
}

export const initialDevices = (head: DionHead): DionDevices => ({
  counter: 0,
  machine: {
    count: 0,
    credit: head.casinoBankroll,
    delay: 0,
    payout: 0,
    reels: [...head.fruitReels],
    stage: 0
  },
  priority: 0,
  randomCursor: 0,
  randomWords: [...head.random],
  wheel: {
    angle: 0,
    sector: 0,
    speed: 0,
    text: head.wheelText
  }
});

/// `$517F0` / `$53034`: rotate the current table word, then advance with wrap.
const random = (
  state: DionDevices
): { readonly state: DionDevices; readonly value: number } => {
  const words = [...state.randomWords];
  const word = words[state.randomCursor]!;
  const value = (word >>> 1) | ((word & 1) << 15);
  words[state.randomCursor] = value;
  return {
    state: {
      ...state,
      randomCursor: (state.randomCursor + 1) & 511,
      randomWords: words
    },
    value
  };
};

const stopReel = (state: DionDevices): DionDevices => {
  const r = random(state);
  return {
    ...r.state,
    machine: {
      ...state.machine,
      count: (r.value & 15) + 31,
      stage: state.machine.stage + 1
    }
  };
};

/// `$517CE`: `+` advances an active stage 1..3. It never sets switch bit 0.
export const electromagnet = (state: DionDevices): DionDevices =>
  state.machine.stage >= 1 && state.machine.stage <= 3
    ? stopReel(state)
    : state;

export const startFruitMachine = (state: DionDevices): DionDevices => {
  const r = random(state);
  return {
    ...r.state,
    machine: {
      ...state.machine,
      count: (r.value & 15) + 31,
      credit: (state.machine.credit + 1) & 65_535,
      delay: 1,
      stage: 1
    }
  };
};

/// `$516AE..$51774`: one frame of the fruit machine, independently of its open panel.
export const stepFruitMachine = (
  state: DionDevices
): {
  readonly bankrupt: boolean;
  readonly pays: boolean;
  readonly state: DionDevices;
} => {
  let next = state;
  let m = state.machine;
  if (m.stage >= 1 && m.stage <= 3) {
    let delay = (m.delay - 1) & 255;
    let count = m.count;
    const reels = [...m.reels];
    if (delay === 0) {
      count = (count - 1) & 255;
      if (count === 0) {
        next = stopReel(next);
        m = next.machine;
        count = m.count;
      }
      delay = count < 7 ? ((count >> 1) ^ 3) + 1 : 1;
      const index = state.machine.stage - 1;
      reels[index] = reels[index] === 39 ? 34 : reels[index]! + 1;
    }
    for (let i = state.machine.stage; i < 3; i++) {
      reels[i] = reels[i] === 39 ? 34 : reels[i]! + 1;
    }
    next = { ...next, machine: { ...m, count, delay, reels } };
  } else if (m.stage === 4) {
    const [a, b, c] = m.reels;
    const payout = a !== b ? 0 : a !== c ? 3 : a === 34 ? 50 : 10;
    next = {
      ...state,
      machine: {
        ...m,
        count: payout === 0 ? m.count : 5,
        payout: payout === 0 ? m.payout : payout,
        stage: payout === 0 ? 0 : 5
      }
    };
  } else if (m.stage === 5) {
    if (m.credit & 32_768) {
      return {
        bankrupt: true,
        pays: false,
        state: { ...state, machine: { ...m, stage: 0 } }
      };
    }
    const count = (m.count - 1) & 65_535;
    if (count === 0) {
      const payout = (m.payout - 1) & 65_535;
      return {
        bankrupt: false,
        pays: true,
        state: {
          ...state,
          machine: {
            ...m,
            count: 1,
            credit: (m.credit - 1) & 65_535,
            payout,
            stage: payout === 0 ? 0 : 5
          }
        }
      };
    }
    next = { ...state, machine: { ...m, count } };
  }
  return { bankrupt: false, pays: false, state: next };
};

const signed16 = (value: number): number => ((value & 0xff_ff) << 16) >> 16;

/// `$514D2..$51538`: payout in millions for a high-byte WHEEL OF FORTUNE sector (`$00..$F0`).
export const wheelPayout = (sector: number): number => {
  switch (sector & 0xf0) {
    case 0x80:
      return 10;
    case 0xc0:
      return 5;
    case 0x30:
    case 0x60:
    case 0xf0:
      return 3;
    case 0x10:
    case 0x50:
    case 0xa0:
    case 0xe0:
      return 1;
    default:
      return 0;
  }
};

export const wheelPayoutText = (payout: number): string =>
  payout >= 10 ? String(payout).slice(0, 2) : ` ${payout}`;

/// `$5153A..$5157A`: start/boost WHEEL OF FORTUNE (`2M` stake already deducted by caller).
/// Rotates one random word (discarded), adds `$1000` to `$6E94`, and increments `$731E` by `2`.
export const startWheelOfFortune = (state: DionDevices): DionDevices => {
  const r = random(state);
  return {
    ...r.state,
    machine: {
      ...state.machine,
      credit: (state.machine.credit + 2) & 65_535
    },
    wheel: {
      ...state.wheel,
      speed: signed16(state.wheel.speed + 0x10_00)
    }
  };
};

/// `$513EC..$51538`: one pass of WHEEL OF FORTUNE (`$6E94 != 0` when `$6E9A == 0`).
/// Decelerates `$6E94` by `$30` per pass while advancing `$6E96`, then settles to the nearest
/// `$1000` sector boundary — nudging forward by `$0200` past losing sectors when `LUCKY CHARM`
/// (`192`) is carried (`$671E` bit 7) — before handing off to shared payout stage `5`.
export const stepWheelOfFortune = (
  state: DionDevices,
  luckyCharmHeld: boolean
): {
  readonly state: DionDevices;
  readonly tick: boolean;
} => {
  const w = state.wheel;
  if (w.speed === 0) {
    return { state, tick: false };
  }
  if (w.speed > 0) {
    const step = w.speed;
    const speed = signed16(step - 0x30);
    const angle = (w.angle + step) & 65_535;
    const sector = ((angle >> 8) + 8) & 0xf0;
    const tick = sector !== w.sector;
    const text = wheelPayoutText(wheelPayout(sector));
    return {
      state: {
        ...state,
        wheel: { angle, sector, speed, text }
      },
      tick
    };
  }
  // Settling (`speed < 0`, `$51488..$514D0`).
  const rem = (w.angle >> 8) & 0x0f;
  if (rem !== 0) {
    let angle: number;
    if ((rem & 8) !== 0) {
      angle = (w.angle + 0x01_00) & 65_535;
    } else if (luckyCharmHeld && wheelPayout((w.angle >> 8) & 0xf0) === 0) {
      angle = (w.angle + 0x02_00) & 65_535;
    } else {
      angle = (w.angle - 0x01_00) & 65_535;
    }
    const sector = ((angle >> 8) + 8) & 0xf0;
    const tick = sector !== w.sector;
    const text = wheelPayoutText(wheelPayout(sector));
    return {
      state: {
        ...state,
        wheel: { ...w, angle, sector, text }
      },
      tick
    };
  }
  // Settled on sector boundary (`rem === 0`, `$514C2..$514D0`): hand off to stage `5`.
  const sector = (w.angle >> 8) & 0xf0;
  const payout = wheelPayout(sector);
  const text = wheelPayoutText(payout);
  return {
    state: {
      ...state,
      machine:
        payout === 0
          ? { ...state.machine, stage: 0 }
          : {
              ...state.machine,
              count: state.machine.count === 0 ? 5 : state.machine.count,
              payout,
              stage: 5
            },
      wheel: {
        angle: w.angle,
        sector,
        speed: 0,
        text
      }
    },
    tick: false
  };
};

/// `$4CC46`: held149 and switch bit1 gate ore127 first, then ore114, on this Body.
/// The squared-distance exponent, rather than Euclidean distance, sets the beep rate.
export const detectorRate = (
  arithmetic: CraftArithmetic,
  residents: readonly CarriedResident[],
  switches: number,
  body: number,
  eye: readonly [number, number, number]
): number => {
  if (
    !residents.some(r => r.slot === 149 && r.state & 128) ||
    !(switches & 2)
  ) {
    return 0;
  }
  const target = [127, 114]
    .map(slot => residents.find(r => r.slot === slot))
    .find(r => r?.bodyOffset === body);
  if (!target) {
    return 0;
  }
  const squares = target.position.map((v, i) =>
    craftSquare(arithmetic, craftLongFloat((v - eye[i]!) | 0))
  );
  const sum = craftAdd(craftAdd(squares[0]!, squares[1]!), squares[2]!);
  let rate = Math.max(0, (sum >> 16) - 16) + 3;
  if (rate >= 25) {
    rate = (rate - 20) ** 2;
  }
  return rate & 65_535;
};

/// `$53028`: higher-priority B sounds pause the counter and random consumption.
export const stepDetector = (
  state: DionDevices,
  rate: number
): { readonly beep: boolean; readonly state: DionDevices } => {
  if (state.priority !== 0) {
    return { beep: false, state: { ...state, priority: state.priority - 1 } };
  }
  if (rate === 0) {
    return { beep: false, state };
  }
  const r = random(state);
  const count = (state.counter + 1) & 65_535;
  const beep = Math.floor((r.value * rate) / 65_536) <= count;
  return { beep, state: { ...r.state, counter: beep ? 0 : count } };
};

/// `$4DF34/$55F52`: A TO Z shows this group's cell label, falling back to its
/// header. Only an empty table (including space) reads OUT OF RANGE.
export const locationCardLines = (
  head: DionHead,
  group: number,
  cell: number
): readonly [string, string] => {
  const labels = head.locationLabels.get(group);
  const label = labels?.records.get(cell) ?? labels?.header;
  return !label
    ? ['  OUT OF  ', '  RANGE   ']
    : [label.slice(0, 10), label.slice(10)];
};
