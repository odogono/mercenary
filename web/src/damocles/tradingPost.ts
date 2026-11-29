import type { TradingPostRates } from '../catalogue/data.ts';
import { credit } from './script.ts';
import { BALANCE_MODULUS } from './scripts.ts';

/// The Trading Post economy (#1024, docs/research/damocles-trading-post-prices.md).
///
/// The original keeps one set of words for every Trading Post, and each Trading Post cell bind
/// rewrites them from what stands in that post's trading room. So a post's own Offered Object
/// (CONTEXT.md) emerges from Object Residence and the bind; these five words are only the
/// register the last bind and the player's trades left. All five survive leaving the post.
export interface TradingPostState {
  /// `$7960`, the Buy Rate the last Trading Post bind installed.
  readonly buyRate: number;
  /// `$795E`, the Last Offered Object's slot, or 0.
  readonly lastOffered: number;
  /// `$795C`, the Offered Object's slot, or 0. A refused placement can leave it naming a carried
  /// object until the next bind.
  readonly offered: number;
  /// `$7956`, the Quote in hundredths of a credit: what a Sale credits and a Purchase debits.
  readonly quote: number;
  /// `$7962`, the Sell Rate the last Trading Post bind installed.
  readonly sellRate: number;
}

/// `$7960`-`$7963` hold `$000F0005` once the title-to-world unpacker has run (run
/// `observe-opening-trade-rates-writer-20261128T114158Z-6daf7611`). Nothing is offered and
/// nothing is quoted until the first Trading Post bind.
export const NEW_GAME_TRADING_POST: TradingPostState = {
  buyRate: 15,
  lastOffered: 0,
  offered: 0,
  quote: 0,
  sellRate: 5
};

/// The Insertion Group of a Trading Post's trading room: the region the trades happen in.
export const TRADING_ROOM_GROUP = 9;

/// A slot's Base Price in hundredths, or null for a record with no price header. The quote reads
/// four bytes there regardless; what it would read is not a price (the payload publishes none),
/// so the port quotes such an object at zero. None of those slots can be taken.
export type BasePriceOf = (slot: number) => number | null;

/// `$04E05A` adds the Base Price into the six-byte accumulator once per unit of the rate.
const priceOf = (basePrice: number | null, rate: number): number =>
  ((basePrice ?? 0) * rate) % BALANCE_MODULUS;

/// `$054CDE` installs the cell's rates, and the scan `$054F18`-`$054F76` offers the highest
/// resident slot standing in the trading room (`stock`, 0 for none), making it both the Offered
/// Object and the Last Offered Object and quoting it at the Buy Rate. With none, the quote is 0.
export const bindTradingPost = (
  rates: TradingPostRates,
  stock: number,
  basePriceOf: BasePriceOf
): TradingPostState => ({
  buyRate: rates.buyRate,
  lastOffered: stock,
  offered: stock,
  quote: stock === 0 ? 0 : priceOf(basePriceOf(stock), rates.buyRate),
  sellRate: rates.sellRate
});

/// `$04E05A` in the trading room, on a rotation, a Take or entering the room: with no Offered
/// Object, quote the head byte `$61CE` at the Sell Rate, or at the Buy Rate when it is the Last
/// Offered Object. While a post offers something, the Quote stands. Nothing tests the Carried
/// Stack's count, so with empty hands `head` is the Stale Head (#1035).
export const quoteHead = (
  state: TradingPostState,
  head: number,
  basePriceOf: BasePriceOf
): TradingPostState => {
  if (state.offered !== 0) {
    return state;
  }
  const rate = head === state.lastOffered ? state.buyRate : state.sellRate;
  return { ...state, quote: priceOf(basePriceOf(head), rate) };
};

/// `$054F52`, leaving the trading room: the Offered Object becomes the Last Offered Object and is
/// quoted at the Buy Rate, so a Purchase is no longer refundable and a Sale costs its full Price.
export const leaveTradingRoom = (
  state: TradingPostState,
  basePriceOf: BasePriceOf
): TradingPostState => ({
  ...state,
  lastOffered: state.offered,
  quote:
    state.offered === 0 ? 0 : priceOf(basePriceOf(state.offered), state.buyRate)
});

/// `$054562`-`$05457A`, a Drop in the trading room. With no Offered Object it is a Sale: the
/// Quote is credited and the head becomes the Offered Object before the support and placement
/// checks, so the credit and the marker stand even when the Drop is then refused. With one, the
/// Drop is refused with system string 11 and nothing is credited.
export type SaleOutcome =
  | { readonly kind: 'refused' }
  | {
      readonly balance: number;
      readonly kind: 'sold';
      readonly state: TradingPostState;
    };

export const sell = (
  state: TradingPostState,
  head: number,
  balance: number
): SaleOutcome =>
  state.offered !== 0
    ? { kind: 'refused' }
    : {
        balance: credit(balance, state.quote),
        kind: 'sold',
        state: { ...state, offered: head }
      };

/// `$05424A`-`$054260`, test 10 of the Take: taking the Offered Object in the trading room
/// debits the Quote and clears the Offered Object, leaving the Last Offered Object named so the
/// object sells straight back for what it cost. A balance that cannot cover it refuses the Take
/// with system string 12. Taking any other object is not a Purchase.
export type PurchaseOutcome =
  | { readonly kind: 'free' }
  | { readonly kind: 'unaffordable' }
  | {
      readonly balance: number;
      readonly kind: 'bought';
      readonly state: TradingPostState;
    };

export const purchase = (
  state: TradingPostState,
  slot: number,
  balance: number
): PurchaseOutcome => {
  if (slot === 0 || slot !== state.offered) {
    return { kind: 'free' };
  }
  if (balance < state.quote) {
    return { kind: 'unaffordable' };
  }
  return {
    balance: balance - state.quote,
    kind: 'bought',
    state: { ...state, offered: 0 }
  };
};

/// `$04E0BC`-`$04E130`, the Quote Readout's text at `$CD19` (#1027): the Quote's lower eleven
/// digits, nine integer and two hundredths, with a `-` before the hundredths. Leading zeros are
/// blanked over the first eight integer digits, so the units digit always prints, and both
/// thousands separators are always spaces. A Quote of 100,000,000.00 or more would take a dead
/// branch in the original, but no Base Price and rate reach one (the most is 45,440,000.00).
export const quoteReadoutText = (quote: number): string => {
  const digits = String(quote % 10 ** 11).padStart(11, '0');
  const integer = digits.slice(0, 9);
  const shown = integer.replace(/^0{1,8}/, zeros => ' '.repeat(zeros.length));
  return `${shown.slice(0, 3)} ${shown.slice(3, 6)} ${shown.slice(6, 9)}-${digits.slice(9)}`;
};
