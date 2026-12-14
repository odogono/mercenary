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
  readonly balance: number;
  /// Carried flags granted without putting an object on the Carried Stack.
  /// The next Take or Drop of that object writes its flag again.
  readonly carried: readonly number[];
  /// The TOLOSA encounter gate `$070104`, also read by the panel.
  readonly encounter: number;
  readonly noise: number;
  /// Each zap rotates the word two before the cursor left one bit.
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
