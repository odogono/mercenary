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
import { IDLE } from '../src/gameCore/index.ts';
import { frames } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1130: ERIS Capital City MINERAL TRADING (`18:FF`, cell 15-15, Location Trigger script
/// `$9D` / 157). Trading Post geometry `0x52` (alias slot 274 -> `structure-013d42` slot 82,
/// `keyByte = $3E` -> Buy Rate 16 / Sell Rate 10 from `$20C84..$20CB8`),
/// offering `EXPLOSIVE` 77 (`association: 9`, displayed price `3,600.00` credits — debit
/// `'000000360000'`, as the last two BCD digits are hundredths). Entering with `PULVIN ORE`
/// (127 / `$7F`) held offers 250 million (`add_account $F8 '025000000000'`, 250,000,000.00
/// credits) through the Key Latch (`Y` `$15` / `O` `$18` / `N` `$31`), once (`$A0`).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const DOOR = 596;
const EXPLOSIVE = 77;
const MAN = 117;
const PULVIN_ORE = 127;
const SCRIPT_ID = 0x9d;
const Y = 0x15;
const O = 0x18;
const N = 0x31;
const QUESTION = "IF IT'S A DEAL - JUST SAY YES? - (OK?)";
// 12-digit BCD amounts are stored in hundredths of a credit (`025000000000` = 250,000,000.00,
// `000000360000` = 3,600.00).
const RIGHTS_PROCEEDS = 25_000_000_000n;
const EXPLOSIVE_PRICE = 360_000n;

class TradingSession extends TourcraftSession {
  setCash(cash: string): void {
    this.state = { ...this.state, cash };
  }
}

const restore = async (s: TourcraftSession) =>
  TradingSession.create(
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
      s.snapshot.narrative.queued === null &&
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

const turnTo = (s: TourcraftSession, target: number): void => {
  s.intent = { ...IDLE, turn: 1 };
  for (let i = 0; i < 80; i += 1) {
    const diff = ((s.snapshot.heading - target + 512) & 1023) - 512;
    if (Math.abs(diff) <= 8) {
      break;
    }
    frames(s);
  }
  s.intent = IDLE;
};

/// Walk north from exterior region 17 through door 596 into MINERAL TRADING's hall (region 2)
/// so the real foot step opens door 596 and dispatches Location Trigger `$9D`.
const walkIntoMineralTrading = (s: TourcraftSession): void => {
  expect(s.gotoRegion(17)).toEqual({ kind: 'moved' });
  expect(s.snapshot.region).toBe(17);
  turnTo(s, 0);
  s.intent = { ...IDLE, walk: 1 };
  let doorOpened = false;
  for (let i = 0; i < 40; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    const door = s.expandedFrameState().doors.get(DOOR);
    if (door !== undefined && door.openUnits > 0) {
      doorOpened = true;
    }
    if (s.snapshot.region === 2) {
      break;
    }
  }
  s.intent = IDLE;
  expect(doorOpened).toBe(true);
  expect(s.snapshot.region).toBe(2);
};

/// Walk south from the center of trading room region 9 so EXPLOSIVE 77 becomes the natural
/// Take candidate without injecting it.
const approachExplosive = (s: TourcraftSession): void => {
  expect(s.gotoRegion(9)).toEqual({ kind: 'moved' });
  expect(s.snapshot.region).toBe(9);
  turnTo(s, 512);
  s.intent = { ...IDLE, walk: 1 };
  for (let i = 0; i < 20; i += 1) {
    frames(s);
    if (
      s.snapshot.candidate?.slot === EXPLOSIVE &&
      s.snapshot.candidate.exponent <= 7
    ) {
      break;
    }
  }
  s.intent = IDLE;
  expect(s.snapshot.region).toBe(9);
  expect(s.snapshot.candidate?.slot).toBe(EXPLOSIVE);
};

const availability = (s: TourcraftSession, id: number) =>
  new Map((s.snapshot.narrative as TourcraftScriptState).availabilityBytes).get(
    id
  );

/// Arrive at MINERAL TRADING (`18:FF`), optionally carrying PULVIN ORE (127), with 0 cash
/// as a player arriving from DAMOCLES Chapter 4 holds, before triggering `$5B6BE`.
const atMineralTrading = async (withPulvin: boolean) => {
  const s = await TradingSession.create(content);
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
  return s;
};

/// Walk north from exterior region 17 through door 596 into MINERAL TRADING to trigger `$5B6BE`.
const inMineralTrading = async (withPulvin: boolean) => {
  const s = await atMineralTrading(withPulvin);
  walkIntoMineralTrading(s);
  return s;
};

test('entering MINERAL TRADING without PULVIN ORE greets and exits without an offer', async () => {
  const s = await inMineralTrading(false);
  expect(availability(s, SCRIPT_ID)).toBe(0x20);
  const seen = messages(s, 600);
  expect(seen).toContain('HELLO - MINERAL TRADING AT YOUR SERVICE');
  expect(seen).not.toContain("REPORTS SAY YOU'VE FOUND PULVIN ON DAMOCLES");
  expect(seen).not.toContain(QUESTION);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.narrative.flags[6]).toBe(false);
});

test('Y accepts the PULVIN ORE rights offer, credits 250M, and survives Save/Resume', async () => {
  const s = await inMineralTrading(true);
  const asked = until(s, QUESTION);
  expect(asked).toContain('HELLO - MINERAL TRADING AT YOUR SERVICE');
  expect(asked).toContain("REPORTS SAY YOU'VE FOUND PULVIN ON DAMOCLES");
  expect(asked).toContain('CONGRATULATIONS');
  expect(asked).toContain("I'LL GIVE YOU 250 MILLION FOR ALL RIGHTS");
  // Save while `$9D` is waiting on the Key Latch: the restored session accepts identically.
  const loaded = await restore(s);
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
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('O also accepts the PULVIN ORE rights offer', async () => {
  const s = await inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(O);
  const reply = messages(s, 900);
  expect(reply).toContain('A PLEASURE DOING BUSINESS WITH YOU AND');
  expect(reply).toContain('PLEASE GO THROUGH TO THE TRADING ROOM');
  expect(s.snapshot.cash).toBe('025000000000');
});

test('N declines the offer, leaves cash unchanged, and still invites into the trading room', async () => {
  const s = await inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  const reply = messages(s, 900);
  expect(reply).not.toContain('A PLEASURE DOING BUSINESS WITH YOU AND');
  expect(reply).toContain("OK - IF YOU WANT I'LL BUY WHAT YOU HAVE NOW!");
  expect(reply).toContain('PLEASE GO THROUGH TO THE TRADING ROOM');
  expect(s.snapshot.cash).toBe('000000000000');
});

test('MINERAL TRADING speaks once: availability $A0 clears bit 7 on first entry', async () => {
  const s = await inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  messages(s, 900);
  expect(availability(s, SCRIPT_ID)).toBe(0x20);
  walkIntoMineralTrading(s);
  expect(messages(s, 600)).not.toContain(
    'HELLO - MINERAL TRADING AT YOUR SERVICE'
  );
  // Leaving and re-entering the cell still respects the cleared availability byte.
  expect(s.teleportToCell(14, 15)).toEqual({ kind: 'moved' });
  expect(s.placeAtObject(MAN).kind).toBe('placed');
  walkIntoMineralTrading(s);
  expect(messages(s, 600)).not.toContain(
    'HELLO - MINERAL TRADING AT YOUR SERVICE'
  );
});

test('EXPLOSIVE 77 at MINERAL TRADING costs 3,600.00 credits, refuses short cash, and buys from proceeds', async () => {
  const s = await atMineralTrading(true);
  // Entering MINERAL TRADING (`18:FF`, alias slot 274 -> Trading Post `0x52`, `keyByte = $3E`)
  // loads EXPLOSIVE 77 (`association: 9`) as its Offered Object at Base Price 22,500 * Buy Rate 16
  // = 360,000 hundredths (`'000000360000'`, displayed as 3,600.00 credits).
  expect(s.snapshot.tourcraft!.pawn).toEqual({
    previous: EXPLOSIVE,
    price: '000000360000',
    slot: EXPLOSIVE
  });
  // Before accepting the rights offer (0 cash), walking south in region 9 selects EXPLOSIVE 77
  // and Take is refused for insufficient funds.
  approachExplosive(s);
  s.press('take');
  frames(s);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.tourcraft!.pawn.slot).toBe(EXPLOSIVE);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(EXPLOSIVE);
  settleScript(s);

  // Walk north from exterior region 17 through door 596 to start `$9D`, then accept with Y.
  walkIntoMineralTrading(s);
  until(s, QUESTION);
  s.latchKey(Y);
  messages(s, 900);
  expect(s.snapshot.cash).toBe('025000000000');
  expect(s.snapshot.tourcraft!.pawn).toEqual({
    previous: EXPLOSIVE,
    price: '000000360000',
    slot: EXPLOSIVE
  });

  // Walk south from the center of region 9 to select EXPLOSIVE 77 naturally, then Save/Resume
  // and buy it from the proceeds.
  approachExplosive(s);
  const loaded = await restore(s);
  expect(loaded.snapshot).toEqual(s.snapshot);
  for (const session of [s, loaded]) {
    session.press('take');
    frames(session, 3);
    session.drainSound();
    expect(BigInt(session.snapshot.cash)).toBe(
      RIGHTS_PROCEEDS - EXPLOSIVE_PRICE
    );
    expect(session.snapshot.cash).toBe('024999640000');
    expect(session.snapshot.tourcraft!.carry.stack[0]).toBe(EXPLOSIVE);
    expect(session.snapshot.tourcraft!.pawn).toEqual({
      previous: EXPLOSIVE,
      price: '000000360000',
      slot: 0
    });
  }
  expect(loaded.snapshot).toEqual(s.snapshot);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('declining the offer leaves 0 cash and trying to buy EXPLOSIVE 77 reports insufficient funds', async () => {
  const s = await inMineralTrading(true);
  until(s, QUESTION);
  s.latchKey(N);
  messages(s, 900);
  settleScript(s);
  approachExplosive(s);
  s.press('take');
  frames(s);
  expect(s.snapshot.cash).toBe('000000000000');
  expect(s.snapshot.tourcraft!.pawn.slot).toBe(EXPLOSIVE);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(EXPLOSIVE);
  expect(s.snapshot.narrative.message.text).toBe(
    'SORRY BUT YOU HAVE INSUFFICIENT FUNDS'
  );
});
