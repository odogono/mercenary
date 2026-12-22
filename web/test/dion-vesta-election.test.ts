import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { DION_STORAGE } from '../src/dion/save.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { prepareTourcraftFrame } from '../src/dion/tourcraftPresentation.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { residentSave, resumeStorage } from './fixtures/resident.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1086: the election on VESTA. The ELECTION REGISTRAR's location triggers, the REGISTRATION
/// CARD's name and Return, script `$0F`'s registration and the election result's candidate
/// branch, as docs/research/mercenary-iii-vesta-body-landing.md recovers them.

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const bcd = (v: number) => (Math.floor(v / 10) << 4) | (v % 10);

class ElectionSession extends TourcraftSession {
  /// Select `slot` as the candidate in reach, as standing beside it does.
  target(slot: number): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 0, slot },
      tourcraft: {
        ...this.state.tourcraft!,
        owners: {
          ...this.state.tourcraft!.owners,
          candidate: { regionFlags: 0x40_00 }
        }
      }
    };
  }
  /// Set the poll, as advertising and meeting the voters would.
  setPoll(player: number): void {
    this.narrative.state = {
      ...this.narrative.state,
      poll: [bcd(player), bcd(100 - player)]
    };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
}

const restore = async (s: TourcraftSession) =>
  ElectionSession.create(content, s.captureResume());
const narrative = (s: TourcraftSession) =>
  s.snapshot.narrative as typeof s.snapshot.narrative & {
    readonly name: string;
    readonly nameCursor: number;
    readonly poll: readonly [number, number];
    readonly triggerCandidate: number;
  };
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
const typeName = (s: TourcraftSession, name: string) => {
  const codes: Record<string, number> = { A: 0x1e, C: 0x2e, R: 0x13 };
  for (const c of name) {
    expect(s.registrationKey(codes[c]!)).toBe(true);
  }
};

/// Standing at the CANDIDATE'S LOG on the registrar's Floor 1, it taken and opened.
const atTheLog = async () => {
  const s = await ElectionSession.create(content);
  frames(s);
  expect(s.placeAtObject(89).kind).toBe('placed');
  s.target(89);
  press(s, 'take');
  frames(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(89);
  press(s, 'activate');
  frames(s, 10);
  expect(s.registrationOpen).toBe(true);
  return s;
};

test('the REGISTRATION CARD takes a name, and Return registers it: flag 10 and script $0F', async () => {
  const s = await atTheLog();
  typeName(s, 'ACAR');
  expect(narrative(s)).toMatchObject({ name: 'ACAR      ', nameCursor: 4 });
  // The card shows the name typed so far in its field (`$4DF82`).
  expect(s.panelView().centre).toMatchObject({
    item: { field: content.head.nameField, name: 'ACAR      ' },
    kind: 'panel'
  });
  // A Save while typing keeps the name and where the cursor stands.
  const typing = await restore(s);
  expect(typing.snapshot).toEqual(s.snapshot);
  expect(typing.registrationOpen).toBe(true);
  // Backspace rubs out the last letter, and another types over it.
  expect(s.registrationKey(0x0e)).toBe(true);
  expect(narrative(s)).toMatchObject({ name: 'ACA       ', nameCursor: 3 });
  typeName(s, 'R');
  expect(s.registrationKey(0x1c)).toBe(true);
  expect(s.registrationOpen).toBe(false);
  expect(s.snapshot.narrative.flags[10]).toBe(true);
  // `$0F`, after the opening's own messages: the news names the candidate.
  const seen = messages(s, 3000);
  expect(seen).toContain('THANK YOU FOR ENTERING THE ELECTION');
  expect(seen).toContain('NEW ELECTION CANDIDATE - ACAR');
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  // Dropping the log on VESTA puts it back in the registrar, off the Carried Stack.
  press(s, 'drop');
  messages(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(89);
  expect(
    s.snapshot.tourcraft!.residents.find(r => r.slot === 89)
  ).toMatchObject({ bodyOffset: 56, state: 0x04 });
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('walking on the registrar’s Floor 1 re-scans its regions, and the receptionist speaks once', async () => {
  const s = await ElectionSession.create(content);
  frames(s);
  s.placeAtObject(89);
  // A stand runs no re-scan, as the original's object-destination stand runs no reader.
  expect(narrative(s).triggerCandidate).toBe(0);
  const seen: string[] = [];
  for (const turn of [0, 1, 1, 1]) {
    s.intent = { ...IDLE, turn };
    frames(s, 6);
    s.intent = { ...IDLE, walk: 1 };
    seen.push(...messages(s, 30));
    if (narrative(s).triggerCandidate === 0x17) {
      break;
    }
  }
  s.intent = IDLE;
  expect(narrative(s).triggerCandidate).toBe(0x17);
  seen.push(...messages(s, 1200));
  expect(seen).toContain('DO COME IN');
  expect(
    seen.filter(m => m.startsWith('IF YOU ARE A PROSPECTIVE')).length
  ).toBe(1);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('a registered candidate who loses the poll: the 9-hour result defeats the challenge', async () => {
  const s = await atTheLog();
  typeName(s, 'ACAR');
  s.registrationKey(0x1c);
  messages(s, 400);
  s.setPanelClock(32_399);
  const seen = messages(s, 1500);
  expect(seen).toContain('CHALLENGE TO BIL DEFEATED');
  expect(s.snapshot.narrative.flags[0x17]).toBe(true);
  expect(s.snapshot.narrative.flags[10]).toBe(false);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('a registered candidate who wins the poll is appointed president, with DOOR KEY A by its held bit', async () => {
  const s = await atTheLog();
  typeName(s, 'ACAR');
  s.registrationKey(0x1c);
  messages(s, 400);
  s.setPoll(55);
  s.setPanelClock(32_399);
  const seen = messages(s, 2500);
  expect(seen).toContain('P C BIL DEFEATED');
  expect(seen).toContain('ACAR POLLS 56% - APPOINTED PRESIDENT');
  expect(s.snapshot.narrative.flags[0x12]).toBe(true);
  // `$75C28`: DOOR KEY A 34 held, with no Carried Stack entry.
  const key = s.snapshot.tourcraft!.residents.find(r => r.slot === 34)!;
  expect(key.state & 0x80).toBe(0x80);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(34);
  const encoded = await residentSave('dion-vesta-election');
  const fresh = await TourcraftSession.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), 'VESTA'),
      content
    ).snapshot
  );
  const manual = await TourcraftSession.create(
    content,
    decodeTourcraftRecord(encoded, content).snapshot
  );
  const resumed = await readTourcraftSession(
    resumeStorage(DION_STORAGE.resume, encoded),
    content
  );
  expect(resumed.reason).toBeNull();
  const reverse = await TourcraftSession.create(
    content,
    decodeTourcraftRecord(encoded, content).snapshot,
    'reverse'
  );
  expect(prepareTourcraftFrame(reverse)).toEqual(prepareTourcraftFrame(s));
  const sessions = [
    s,
    await restore(s),
    fresh,
    manual,
    resumed.session,
    reverse
  ];
  for (const current of sessions.slice(1)) {
    expect(current.snapshot).toEqual(s.snapshot);
  }
  for (const current of sessions) {
    press(current, 'forward');
    expect(
      current.snapshot.tourcraft!.residents.find(r => r.slot === 34)!.state &
        0x80
    ).toBe(0x80);
    expect(current.snapshot.tourcraft!.carry.stack).not.toContain(34);
    expect(current.snapshot).toEqual(s.snapshot);
  }
});
