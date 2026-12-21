import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { frames } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1099: VESTA's banks. The GAEA BANK's `$97` and LAWSON BANK's `$98` are location triggers
/// (docs/research/mercenary-iii-vesta-body-landing.md). `$97` offers an advance and waits for
/// a key through `if_key`, which reads the last-key latch `$71FB`; its recall reads the cash
/// through `if_account_at_least`.

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const RECEPTIONIST = 93; // GAEA BANK
const WOMAN_RECEPTION = 198; // LAWSON BANK
const Y = 0x15;
const N = 0x31;

class BankSession extends TourcraftSession {
  /// `$5B6BE` where the player stands, as walking into the bank's hall runs it.
  rescan(): void {
    this.regionRescanned();
  }
  /// Set flags and cash, as earlier play would have.
  given(flags: readonly number[], cash: string): void {
    const set = [...this.narrative.state.flags];
    for (const f of flags) {
      set[f] = true;
    }
    this.narrative.state = { ...this.narrative.state, flags: set };
    this.state = { ...this.state, cash, narrative: this.narrative.state };
  }
}

/// A Save through the codec, restored as a Load would.
const restore = async (s: TourcraftSession) =>
  BankSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );
/// Every message the bar shows over `count` frames.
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
/// Run until the bar shows `text`, as a player waits to read the question before answering.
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
const QUESTION = 'WOULD AN ADVANCE OF 8 MILLION HELP? (OK?)';
const lastKey = (s: TourcraftSession) =>
  (s.snapshot.narrative as typeof s.snapshot.narrative & { lastKey: number })
    .lastKey;

/// Standing in a bank's hall, its trigger run, and its script up to `$97`'s question.
const inBank = async (slot: number, before?: (s: BankSession) => void) => {
  const s = await BankSession.create(content);
  frames(s);
  expect(s.placeAtObject(slot).kind).toBe('placed');
  before?.(s);
  s.rescan();
  return s;
};

test('the GAEA BANK offers an advance, and Y takes it: 8 million on the cash', async () => {
  const s = await inBank(RECEPTIONIST);
  const before = BigInt(s.snapshot.cash);
  const asked = until(s, QUESTION);
  expect(asked).toContain('WELCOME TO THE BANK OF GAEA');
  // A Save while the bank waits for the answer: the restored bank takes the same key the same
  // way.
  const loaded = await restore(s);
  expect(loaded.snapshot).toEqual(s.snapshot);
  for (const session of [s, loaded]) {
    session.latchKey(Y);
    expect(lastKey(session)).toBe(Y);
    expect(messages(session, 600)).toContain(
      'A PLEASURE DOING BUSINESS WITH YOU'
    );
    expect(BigInt(session.snapshot.cash)).toBe(before + 800_000_000n);
    expect(session.snapshot.narrative.flags[0x1f]).toBe(true);
  }
  expect(loaded.snapshot).toEqual(s.snapshot);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('N declines the advance, and the cash stands', async () => {
  const s = await inBank(RECEPTIONIST);
  const before = s.snapshot.cash;
  until(s, QUESTION);
  s.latchKey(N);
  expect(messages(s, 600)).toContain(
    "OK - BUT REMEMBER - WE'RE ALWAYS HERE TO HELP"
  );
  expect(s.snapshot.cash).toBe(before);
  expect(s.snapshot.narrative.flags[0x1f]).toBe(false);
});

test('the bank speaks once: its availability byte is cleared when it starts', async () => {
  const s = await inBank(RECEPTIONIST);
  until(s, QUESTION);
  s.latchKey(N);
  messages(s, 600);
  s.rescan();
  expect(messages(s, 600)).not.toContain('WELCOME TO THE BANK OF GAEA');
});

test('Return and TOURCRAFT playback latch nothing', async () => {
  const s = await BankSession.create(content);
  frames(s);
  s.latchKey(Y);
  s.latchKey(0x1c);
  expect(lastKey(s)).toBe(Y);
});

test('LAWSON BANK is not taking new accounts', async () => {
  const s = await inBank(WOMAN_RECEPTION);
  const seen = messages(s, 900);
  expect(seen).toContain('WELCOME TO LAWSON BANK');
  expect(seen).toContain("I'M AFRAID WE ARE NOT TAKING ON NEW ACCOUNTS");
});

test('the recall takes 5 million from a player who has it', async () => {
  const s = await inBank(RECEPTIONIST, b => b.given([0x1f], '000600000000'));
  const seen = messages(s, 1500);
  expect(seen).toContain('WE MUST NOW CALL IN HALF OF YOUR OVERDRAFT');
  expect(seen).toContain('THANK YOU');
  expect(s.snapshot.cash).toBe('000100000000');
  expect(s.snapshot.narrative.flags[0x0e]).toBe(true);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('a candidate who cannot pay the recall loses the cash, then goes broke and is barred', async () => {
  const s = await inBank(RECEPTIONIST, b =>
    b.given([0x1f, 10], '000400000000')
  );
  until(s, 'THANK YOU - THIS WILL DO TO BE GOING ON WITH');
  expect(s.snapshot.cash).toBe('000000000000');
  // A Save with the bankruptcy timer pending: the restored game goes broke the same way.
  const loaded = await restore(s);
  expect(loaded.snapshot).toEqual(s.snapshot);
  for (const session of [s, loaded]) {
    // `$26` names `$756AC` 3,000 timer steps on.
    const later = messages(session, 1500);
    expect(later.some(m => m.endsWith('GOES BROKE!'))).toBe(true);
    expect(later).toContain('BARRED FROM ELECTION UNDER RULE 7');
    expect(session.snapshot.narrative.flags[10]).toBe(false);
  }
  expect(loaded.snapshot).toEqual(s.snapshot);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('once B.I.C.C has gone bust, LAWSON BANK collects its 15-million debt', async () => {
  const s = await inBank(WOMAN_RECEPTION, b => b.given([0x1e], '001600000000'));
  const seen = messages(s, 1500);
  expect(seen).toContain('UNFORTUNATELY B.I.C.C HAS GONE BUST');
  expect(seen).toContain('THANK YOU');
  expect(s.snapshot.cash).toBe('000100000000');
  expect(s.snapshot.narrative.flags[7]).toBe(true);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});
