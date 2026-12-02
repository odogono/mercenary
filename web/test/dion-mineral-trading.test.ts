import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import type { TourcraftScriptState } from '../src/dion/tourcraftNarrative.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { frames } from './dion-journey.ts';

/// #1130: ERIS Capital City MINERAL TRADING (`18:FF`, cell 15-15, Location Trigger script
/// `$9D` / 157). Trading Post geometry `0x52` (alias slot 274 -> `structure-013d42` slot 82),
/// offering `EXPLOSIVE` 77 (`association: 9`, price `337,500` BCD units). Entering with
/// `PULVIN ORE` (127 / `$7F`) held offers 250 million (`add_account $F8 '025000000000'`)
/// through the Key Latch (`Y` `$15` / `O` `$18` / `N` `$31`), once (`$A0`).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

const EXPLOSIVE = 77;
const MAN = 117;
const PULVIN_ORE = 127;
const SCRIPT_ID = 0x9d;
const Y = 0x15;
const O = 0x18;
const N = 0x31;
const QUESTION = "IF IT'S A DEAL - JUST SAY YES? - (OK?)";
const RIGHTS_PROCEEDS = 25_000_000_000n;
const EXPLOSIVE_PRICE = 337_500n;

class TradingSession extends TourcraftSession {
  /// `$5B6BE` where the player stands, as walking into MINERAL TRADING runs it.
  rescan(): void {
    this.regionRescanned();
  }
  setCash(cash: string): void {
    this.state = { ...this.state, cash };
  }
  target(slot: number): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 5, slot }
    };
  }
}

const restore = (s: TourcraftSession) =>
  new TradingSession(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );

const messages = (s: TourcraftSession, count: number): string[] => {
  const seen: string[] = [];
  let serial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < count; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    if (s.snapshot.narrative.message.serial !== serial) {
      serial = s.snapshot.narrative.message.serial;
      seen.push(s.snapshot.narrative.message.text);
    }
  }
  return seen;
};

const until = (s: TourcraftSession, text: string, limit = 1200): string[] => {
  const seen: string[] = [];
  while (!seen.includes(text)) {
    if (seen.length > 40 || limit-- <= 0) {
      throw new Error(`never showed ${text}: ${seen.join(' | ')}`);
    }
    seen.push(...messages(s, 1));
  }
  return seen;
};

const settleScript = (s: TourcraftSession, limit = 1200): void => {
  for (let i = 0; i < limit; i += 1) {
    if (
      !s.snapshot.narrative.flags[6] &&
      !s.snapshot.narrative.message.busy &&
      s.snapshot.tourcraft!.carry.scroll === 0
    ) {
      return;
    }
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
  }
  throw new Error('script did not settle');
};

const availability = (s: TourcraftSession, id: number) =>
  new Map((s.snapshot.narrative as TourcraftScriptState).availabilityBytes).get(
    id
  );

/// Stand inside MINERAL TRADING (`18:FF`), optionally carrying PULVIN ORE (127), with 0 cash
/// as a player arriving from DAMOCLES Chapter 4 holds, and trigger `$5B6BE`.
const inMineralTrading = (withPulvin: boolean) => {
  const s = new TradingSession(content);
  frames(s);
  if (withPulvin) {
    expect(s.placeAtObject(PULVIN_ORE).kind).toBe('placed');
    expect(s.takeObject(PULVIN_ORE)).toEqual({
      kind: 'took',
      slot: PULVIN_ORE
    });
    settleScript(s);
  }
  // Clear opening script so `$9D` starts immediately rather than waiting behind the intro.
  settleScript(s);
  s.setCash('000000000000');
  expect(s.placeAtObject(MAN)).toEqual({
    body: 'ERIS',
    kind: 'placed',
    slot: MAN
  });
  expect(s.snapshot.cell).toBe(0xff);
  expect(availability(s, SCRIPT_ID)).toBe(0xa0);
  s.rescan();
  return s;
};

test('entering MINERAL TRADING without PULVIN ORE greets and exits without an offer', () => {
  const s = inMineralTrading(false);
  expect(availability(s, SCRIPT_ID)).toBe(0x20);
  const seen = messages(s, 600);
  expect(seen).toContain('HELLO - MINERAL TRADING AT YOUR SERVICE');
  expect(seen).not.toContain("REPORTS SAY YOU'VE FOUND PULVIN ON DAMOCLES");
  expect(seen).not.toContain(QUESTION);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.narrative.flags[6]).toBe(false);
});

test('Y accepts the PULVIN ORE rights offer, credits 250M, and survives Save/Resume', () => {
  const s = inMineralTrading(true);
  const asked = until(s, QUESTION);
  expect(asked).toContain('HELLO - MINERAL TRADING AT YOUR SERVICE');
  expect(asked).toContain("REPORTS SAY YOU'VE FOUND PULVIN ON DAMOCLES");
  expect(asked).toContain('CONGRATULATIONS');
  expect(asked).toContain("I'LL GIVE YOU 250 MILLION FOR ALL RIGHTS");
  // Save while `$9D` is waiting on the Key Latch: the restored session accepts identically.
  const loaded = restore(s);
  expect(loaded.snapshot).toEqual(s.snapshot);
  for (const session of [s, loaded]) {
    session.latchKey(Y);
    const reply = messages(session, 900);
    expect(reply).toContain('A PLEASURE DOING BUSINESS WITH YOU AND');
    expect(reply).toContain("OK - IF YOU WANT I'LL BUY WHAT YOU HAVE NOW!");
    expect(reply).toContain('PLEASE GO THROUGH TO THE TRADING ROOM');
    expect(BigInt(session.snapshot.cash)).toBe(RIGHTS_PROCEEDS);
    expect(session.snapshot.cash).toBe('025000000000');
  }
  expect(loaded.snapshot).toEqual(s.snapshot);
  expect(restore(s).snapshot).toEqual(s.snapshot);
});

test('O also accepts the PULVIN ORE rights offer', () => {
  const s = inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(O);
  const reply = messages(s, 900);
  expect(reply).toContain('A PLEASURE DOING BUSINESS WITH YOU AND');
  expect(reply).toContain('PLEASE GO THROUGH TO THE TRADING ROOM');
  expect(s.snapshot.cash).toBe('025000000000');
});

test('N declines the offer, leaves cash unchanged, and still invites into the trading room', () => {
  const s = inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  const reply = messages(s, 900);
  expect(reply).not.toContain('A PLEASURE DOING BUSINESS WITH YOU AND');
  expect(reply).toContain("OK - IF YOU WANT I'LL BUY WHAT YOU HAVE NOW!");
  expect(reply).toContain('PLEASE GO THROUGH TO THE TRADING ROOM');
  expect(s.snapshot.cash).toBe('000000000000');
});

test('MINERAL TRADING speaks once: availability $A0 clears bit 7 on first entry', () => {
  const s = inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  messages(s, 900);
  expect(availability(s, SCRIPT_ID)).toBe(0x20);
  s.rescan();
  expect(messages(s, 600)).not.toContain(
    'HELLO - MINERAL TRADING AT YOUR SERVICE'
  );
  // Leaving and re-entering the cell still respects the cleared availability byte.
  expect(s.teleportToCell(14, 15)).toEqual({ kind: 'moved' });
  s.rescan();
  expect(s.placeAtObject(MAN).kind).toBe('placed');
  s.rescan();
  expect(messages(s, 600)).not.toContain(
    'HELLO - MINERAL TRADING AT YOUR SERVICE'
  );
});

test('EXPLOSIVE 77 at MINERAL TRADING costs 337,500 credits, refuses short cash, and buys from proceeds', () => {
  const s = inMineralTrading(true);
  // Entering MINERAL TRADING (`18:FF`, alias slot 274 -> Trading Post `0x52`) loads
  // EXPLOSIVE 77 (`association: 9`) as its Offered Object at Base Price 22,500 * Buy Rate 15.
  expect(s.snapshot.tourcraft!.pawn).toEqual({
    previous: EXPLOSIVE,
    price: '000000337500',
    slot: EXPLOSIVE
  });
  // Before accepting the rights offer (0 cash), buying EXPLOSIVE 77 in region 9 is refused.
  until(s, QUESTION);
  expect(s.gotoRegion(9)).toEqual({ kind: 'moved' });
  expect(s.snapshot.region).toBe(9);
  s.target(EXPLOSIVE);
  s.press('take');
  frames(s);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.tourcraft!.pawn.slot).toBe(EXPLOSIVE);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(EXPLOSIVE);

  // Accept the 250M offer via Key Latch, then purchase EXPLOSIVE 77 from the proceeds.
  s.latchKey(Y);
  messages(s, 900);
  expect(s.snapshot.cash).toBe('025000000000');
  expect(s.snapshot.tourcraft!.pawn).toEqual({
    previous: EXPLOSIVE,
    price: '000000337500',
    slot: EXPLOSIVE
  });

  // Save before the purchase; both live and restored sessions buy EXPLOSIVE 77 identically.
  const loaded = restore(s);
  expect(loaded.snapshot).toEqual(s.snapshot);
  for (const session of [s, loaded]) {
    session.target(EXPLOSIVE);
    session.press('take');
    frames(session, 3);
    session.drainSound();
    expect(BigInt(session.snapshot.cash)).toBe(
      RIGHTS_PROCEEDS - EXPLOSIVE_PRICE
    );
    expect(session.snapshot.cash).toBe('024999662500');
    expect(session.snapshot.tourcraft!.carry.stack[0]).toBe(EXPLOSIVE);
    expect(session.snapshot.tourcraft!.pawn).toEqual({
      previous: EXPLOSIVE,
      price: '000000337500',
      slot: 0
    });
  }
  expect(loaded.snapshot).toEqual(s.snapshot);
  expect(restore(s).snapshot).toEqual(s.snapshot);
});

test('declining the offer leaves 0 cash and trying to buy EXPLOSIVE 77 reports insufficient funds', () => {
  const s = inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  messages(s, 900);
  settleScript(s);
  expect(s.gotoRegion(9)).toEqual({ kind: 'moved' });
  s.target(EXPLOSIVE);
  s.press('take');
  frames(s);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.tourcraft!.pawn.slot).toBe(EXPLOSIVE);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(EXPLOSIVE);
  expect(s.snapshot.narrative.message.text).toBe(
    'SORRY BUT YOU HAVE INSUFFICIENT FUNDS'
  );
});
