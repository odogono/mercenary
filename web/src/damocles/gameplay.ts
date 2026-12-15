/// World facts shared by Damocles gameplay and scripts. Money is stored
/// in hundredths of a credit and the noise cursor counts 16-bit words.

/// Record `$00F8` starts with 9,000 credits. Carry out of the twelfth
/// packed-decimal digit is lost, including on a Trading Post Sale.
export const NEW_GAME_BALANCE = 900_000;
export const BALANCE_MODULUS = 1_000_000_000_000;
export const credit = (balance: number, digits: number): number =>
  (balance + digits) % BALANCE_MODULUS;

/// The handling records the State Office and the state lottery use.
export const OFFER_KEY_SLOT = 38;
export const LOTTERY_TICKET_SLOT = 0xda;

/// The BOOK, WISHFUL THINKING OF A MERCENARY, whose Read `$0547F2` compares `$7856` with.
export const BOOK_SLOT = 0x83;
/// The MAGIC CRYSTAL, whose carried flag is bit 7 of `$7126`. Every wish takes it (`$04CAF4`).
export const MAGIC_CRYSTAL_SLOT = 0x5f;

/// The 2,048 words `$77000`-`$77FFE` the pointer wraps inside.
export const NOISE_WORDS = 0x8_00;
/// The descent draws 10,085 words and the arrival steps 1,196 passes,
/// handing play word 1,041 (docs/research/damocles-noise-draws.md).
export const NEW_GAME_NOISE = 1041;

export interface GameplayState {
  /// Record `$00F8` at `$7C42`, the balance, as its twelve packed-decimal digits: the last two are
  /// hundredths. The panel shows the low eleven.
  readonly balance: number;
  /// The slots whose carried flag, bit 7 of `$6FAA + 4 * slot`, a script has set without putting
  /// the object on the Carried Stack: the first offer's DOOR KEY A (#612). A take or a drop of the
  /// object then decides the flag again, as the handlers write it.
  readonly carried: readonly number[];
  /// Bank word `$070104`, the encounter gate TOLOSA's script arms (#576). The panel's second
  /// lamp reads it, and the attack ship runs while it is set (#581).
  readonly encounter: number;
  /// The word index of `$7E18` into the noise table: `(pointer - $77000) / 2`. A New Game
  /// starts at `NEW_GAME_NOISE`, each pass steps it (`stepNoise`), and each random skip reads
  /// one.
  readonly noise: number;
  /// The table words zaps have turned, one entry a zap, in the order they fell (#581). `$050ECC`
  /// rotates the word two before the pointer left by one bit each time, so the table is state and
  /// not only content. The original's save covers neither the table nor the pointer.
  readonly zaps: readonly number[];
}

export const initialGameplayState = (): GameplayState => ({
  balance: NEW_GAME_BALANCE,
  carried: [],
  encounter: 0,
  noise: NEW_GAME_NOISE,
  zaps: []
});

export const stepNoise = <T extends GameplayState>(state: T, words = 1): T => ({
  ...state,
  noise: (state.noise + words) % NOISE_WORDS
});

/// `$050ECC` visits 1,024 words 65,535 times in all. One word turns
/// right 63 times instead of 64. The cursor itself does not move.
export const zapNoise = <T extends GameplayState>(state: T): T => ({
  ...state,
  zaps: [...state.zaps, (state.noise - 2 + NOISE_WORDS) % NOISE_WORDS]
});

export const noiseWord = (state: GameplayState, words: Uint16Array): number => {
  const word = words[state.noise];
  if (word === undefined) {
    throw new Error(`the noise table has no word ${state.noise}`);
  }
  const turns = state.zaps.filter(zapped => zapped === state.noise).length % 16;
  return ((word << turns) | (word >>> (16 - turns))) & 0xff_ff;
};

export const grantCarried = (
  carried: readonly number[],
  slot: number
): readonly number[] => (carried.includes(slot) ? carried : [...carried, slot]);

export const settleCarried = <T extends GameplayState>(
  state: T,
  slot: number
): T =>
  state.carried.includes(slot)
    ? { ...state, carried: state.carried.filter(item => item !== slot) }
    : state;

/// CHEESE SANDWICH, page 1's gift (`$0541E0`).
export const CHEESE_SANDWICH_SLOT = 0xdb;

/// Page 5's drift anchor `$7A7E`, `$FFFFEDCC`.
export const WISH_DRIFT = -0x12_34;
/// Page 6's palette XOR mask `$7A50`.
export const COLOURFUL_MASK = 0x02_13;

/// The recovered object-to-trigger table at `$0543EC`, as the walk at `$0543D2` reads it.
export const TRIGGER_FOR_RESIDENT: Readonly<Record<string, number>> = {
  'object-slot-101': 11,
  'object-slot-151': 6,
  'object-slot-181': 5,
  'object-slot-183': 2,
  'object-slot-94': 62,
  'object-slot-95': 20
};

export const UNRAVELLING_TRIGGER = 0x01;
export const COMPUTER_WARNING_TRIGGER = 0x2a;
