import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  pollDecimal,
  type TourcraftScriptState
} from '../src/dion/tourcraftNarrative.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1182: Mercenary III's election win mechanics, BALLOT PAPER Scripts `$02`/`$03`,
/// 6-advert overspend (`$10`), `VESTA PARLIAMENT` (`5:$64`), `BIL'S BILL` (`123`),
/// and the *Veto the Bill* ending (Script `$70` / `112`), as recovered in
/// `docs/research/mercenary-iii-veto-ending.md`.

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const bcd = (v: number) => (Math.floor(v / 10) << 4) | (v % 10);

class VetoSession extends TourcraftSession {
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
  setPoll(player: number): void {
    this.narrative.state = {
      ...this.narrative.state,
      poll: [bcd(player), bcd(100 - player)]
    };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  setFlags(updates: Readonly<Record<number, boolean>>): void {
    const flags = [...this.narrative.state.flags];
    for (const [index, value] of Object.entries(updates)) {
      flags[Number(index)] = value;
    }
    this.narrative.state = { ...this.narrative.state, flags };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  setCash(digits: string): void {
    this.state = { ...this.state, cash: digits.padStart(12, '0') };
  }
  setHeading(heading: number): void {
    this.state = { ...this.state, heading };
  }
  standFor(x: number, z: number, heading: number): void {
    this.state = { ...this.state, heading };
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, this.state.eye[1], z]);
  }
  hasDoorKey(key: number): boolean {
    return this.holdsKey(key);
  }
  startScript(id: number): boolean {
    const started = this.narrative.start(id);
    this.state = { ...this.state, narrative: this.narrative.state };
    return started;
  }
}

const narrativeOf = (s: TourcraftSession): TourcraftScriptState =>
  s.snapshot.narrative as TourcraftScriptState;

const collectMessages = (s: TourcraftSession, count: number): string[] => {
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

const roundTripSave = async (s: TourcraftSession): Promise<VetoSession> => {
  const encoded = encodeTourcraftRecord(
    content,
    s.captureResume(),
    tourcraftWhere(s),
    '2026-12-06T20:00:00.000Z'
  );
  const decoded = decodeTourcraftRecord(encoded, content);
  const resumed = await VetoSession.create(content, decoded.snapshot);
  expect(resumed.snapshot).toEqual(s.snapshot);
  return resumed;
};

const typeName = (s: TourcraftSession, name: string): void => {
  const codes: Record<string, number> = {
    A: 0x1e,
    C: 0x2e,
    E: 0x12,
    M: 0x32,
    N: 0x31,
    R: 0x13,
    Y: 0x15
  };
  for (const ch of name) {
    expect(s.registrationKey(codes[ch]!)).toBe(true);
  }
};

/// Settled registered candidate standing on VESTA after the opening and registration scripts finish.
const registeredCandidate = await (async () => {
  const s = await VetoSession.create(content);
  frames(s);
  expect(s.placeAtObject(89).kind).toBe('placed');
  s.target(89);
  press(s, 'take');
  frames(s, 40);
  press(s, 'activate');
  frames(s, 10);
  expect(s.registrationOpen).toBe(true);
  typeName(s, 'MERCENARY');
  expect(s.registrationKey(0x1c)).toBe(true);
  expect(s.registrationOpen).toBe(false);
  expect(narrativeOf(s).flags[0x0a]).toBe(true);
  // Drain opening + registration newsflash + timed continuation until completely idle.
  for (let i = 0; i < 6000; i += 1) {
    frames(s);
    s.drainSound();
    if (
      !narrativeOf(s).flags[6] &&
      !narrativeOf(s).message.busy &&
      !s.hasTimedContinuation &&
      narrativeOf(s).queued === null
    ) {
      break;
    }
  }
  expect(narrativeOf(s).flags[6]).toBe(false);
  expect(s.hasTimedContinuation).toBe(false);
  expect(narrativeOf(s).queued).toBeNull();
  return s.captureResume();
})();

const freshCandidate = async () =>
  VetoSession.create(content, structuredClone(registeredCandidate));

const walkIntoNosLobby = (s: VetoSession): string[] => {
  // Region 9 is the doorway (`z: [330, 360]`) directly south of region 8 (`NO'S LOBBY`, `z: [360, 1140]`).
  expect(s.changeFloor(2).kind).toBe('moved');
  expect(s.gotoRegion(9).kind).toBe('moved');
  s.setHeading(0);
  const seen: string[] = [];
  s.intent = { ...IDLE, walk: -1 };
  for (let i = 0; i < 40; i += 1) {
    seen.push(...collectMessages(s, 1));
    if (s.snapshot.region === 8) {
      break;
    }
  }
  s.intent = IDLE;
  expect(s.snapshot.region).toBe(8);
  return seen;
};

describe('Mercenary III election win & Veto the Bill ending (#1182)', () => {
  test('election deadline at 50% loses to Bil; 51% wins presidency, grants DOOR KEY A bit 7, keeps flag $16 clear, and runs Margaret foil-Bil branch', async () => {
    // 50% boundary: strict `$50 < $6EAA` fails, so Bil wins.
    const loser = await freshCandidate();
    loser.setPoll(50);
    loser.setPanelClock(32_399);
    const lossMessages = collectMessages(loser, 2000);
    expect(lossMessages).toContain('NEWSFLASH - ELECTION RESULT DECLARED');
    expect(lossMessages).toContain('CHALLENGE TO BIL DEFEATED');
    expect(lossMessages).toContain('VICTORY FOR BIL WITH 51% POLL');
    expect(lossMessages).toContain('P C BIL APPOINTED PRESIDENT');
    expect(narrativeOf(loser).flags[0x09]).toBe(true);
    expect(narrativeOf(loser).flags[0x0a]).toBe(false);
    expect(narrativeOf(loser).flags[0x12]).toBe(false);
    expect(narrativeOf(loser).flags[0x17]).toBe(true);
    expect(narrativeOf(loser).flags[0x16]).toBe(false);
    expect(pollDecimal(narrativeOf(loser).poll[0])).toBe(49);
    expect(pollDecimal(narrativeOf(loser).poll[1])).toBe(51);
    expect(loser.hasDoorKey(34)).toBe(false);
    await roundTripSave(loser);

    // 51% boundary: strictly above `$50`, so player wins Presidency.
    const winner = await freshCandidate();
    winner.setPoll(51);
    winner.setPanelClock(32_399);
    const winMessages = collectMessages(winner, 3500);
    expect(winMessages).toContain('NEWSFLASH - ELECTION RESULT DECLARED');
    expect(winMessages).toContain('P C BIL DEFEATED');
    expect(winMessages).toContain('MERCENARY POLLS 52% - APPOINTED PRESIDENT');
    expect(winMessages).toContain(
      'MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:'
    );
    expect(winMessages).toContain('NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:');
    expect(winMessages).toContain('THAT AWFUL OUTSIDER - SUCH A BOUNDER!');
    expect(narrativeOf(winner).flags[0x09]).toBe(true);
    expect(narrativeOf(winner).flags[0x0a]).toBe(false);
    expect(narrativeOf(winner).flags[0x12]).toBe(true);
    expect(narrativeOf(winner).flags[0x17]).toBe(false);
    expect(narrativeOf(winner).flags[0x16]).toBe(false);
    expect(pollDecimal(narrativeOf(winner).poll[0])).toBe(52);
    expect(pollDecimal(narrativeOf(winner).poll[1])).toBe(48);
    // `$75C28`: `object_bit $22 $87` sets bit 7 on DOOR KEY A (slot 34) with no Carried Stack entry.
    const key = winner.snapshot.tourcraft!.residents.find(r => r.slot === 34)!;
    expect(key.state & 0x80).toBe(0x80);
    expect(winner.snapshot.tourcraft!.carry.stack).not.toContain(34);
    expect(winner.hasDoorKey(34)).toBe(true);
    await roundTripSave(winner);
  }, 15_000);

  test('buying all 6 advertising agencies (flags $00..$05) triggers Script $10 (-20% overspend penalty)', async () => {
    const s = await freshCandidate();
    s.setPoll(50);
    s.setCash('005000000000');
    // Flags $00..$04 already bought; EUROPRESS PUBLISHING (Script $9B) sets flag $05.
    s.setFlags({ 0: true, 1: true, 2: true, 3: true, 4: true });
    expect(s.startScript(0x9b)).toBe(true);
    // Advance until the `OK?` prompt finishes displaying, then press `Y` (`$15`).
    let sawPrompt = false;
    for (let i = 0; i < 1200; i += 1) {
      frames(s);
      s.drainSound();
      if (narrativeOf(s).message.text.includes('OK?')) {
        sawPrompt = true;
      }
      if (sawPrompt && !narrativeOf(s).message.busy) {
        s.latchKey(0x15);
        break;
      }
    }
    expect(sawPrompt).toBe(true);
    const afterMessages = collectMessages(s, 3000);
    expect(narrativeOf(s).flags.slice(0, 6).every(Boolean)).toBe(true);
    expect(afterMessages).toContain('NEWSFLASH - BIL STANDING ADVAVCES 20%');
    expect(afterMessages).toContain(
      'PUBLIC BORED WITH EXCESSIVE MERCENARY ADVERTS'
    );
    // 50% + 3% (EUROPRESS) - 20% (Script $10) = 33%
    expect(pollDecimal(narrativeOf(s).poll[0])).toBe(33);
    expect(pollDecimal(narrativeOf(s).poll[1])).toBe(67);
    await roundTripSave(s);
  });

  test('BALLOT PAPER dispatches Script $02 (vote for Bil, -15%) and Script $03 (normal vote, then BALLOT FRAUD disqualification)', async () => {
    // Branch 1: voting for CHOICE 1 (P C BIL) on BALLOT PAPER 162 dispatches Script $02 (-15%).
    const bilVoter = await freshCandidate();
    bilVoter.setPoll(50);
    expect(bilVoter.takeObject(162).kind).toBe('took');
    frames(bilVoter, 10);
    expect(bilVoter.snapshot.tourcraft!.carry.stack[0]).toBe(162);
    // Open BALLOT PAPER -> item 0 is CHOICE 1: P C BIL -> Read (`star`).
    press(bilVoter, 'activate');
    frames(bilVoter, 6);
    bilVoter.press('star');
    const bilMessages = collectMessages(bilVoter, 1500);
    expect(bilMessages).toContain('MERCENARY VOTES FOR P C BIL');
    expect(bilMessages).toContain('POLL RATING SLASHED 15 POINTS TO 35%');
    expect(pollDecimal(narrativeOf(bilVoter).poll[0])).toBe(35);
    expect(narrativeOf(bilVoter).flags[0x08]).toBe(true);
    expect(narrativeOf(bilVoter).flags[0x21]).toBe(true);
    await roundTripSave(bilVoter);

    // Branch 2: voting for CHOICE 2 (item 1) on BALLOT PAPER 190 dispatches Script $03:
    // 1st vote sets flag $08 with no poll change; 2nd vote disqualifies for BALLOT FRAUD.
    const fraudVoter = await freshCandidate();
    fraudVoter.setPoll(50);
    expect(fraudVoter.takeObject(190).kind).toBe('took');
    frames(fraudVoter, 10);
    expect(fraudVoter.snapshot.tourcraft!.carry.stack[0]).toBe(190);
    // Open BALLOT PAPER -> step to item 1 (CHOICE 2, `plus`) -> Read (`star`).
    press(fraudVoter, 'activate');
    frames(fraudVoter, 6);
    fraudVoter.press('plus');
    frames(fraudVoter, 2);
    fraudVoter.press('star');
    collectMessages(fraudVoter, 800);
    expect(narrativeOf(fraudVoter).flags[0x08]).toBe(true);
    expect(narrativeOf(fraudVoter).flags[0x0a]).toBe(true);
    expect(narrativeOf(fraudVoter).flags[0x21]).toBe(false);
    expect(pollDecimal(narrativeOf(fraudVoter).poll[0])).toBe(50);
    await roundTripSave(fraudVoter);

    // Second vote triggers BALLOT FRAUD and clears candidate flag $0A.
    fraudVoter.press('star');
    const fraudMessages = collectMessages(fraudVoter, 1500);
    expect(fraudMessages).toContain(
      'NEWSFLASH - ELECTION SCANDAL - BALLOT FRAUD'
    );
    expect(fraudMessages).toContain('MERCENARY DISQUALIFIED FOR MULTIPLE VOTE');
    expect(narrativeOf(fraudVoter).flags[0x21]).toBe(true);
    expect(narrativeOf(fraudVoter).flags[0x0a]).toBe(false);
    await roundTripSave(fraudVoter);

    // Branch 3: normal vote ($03, setting flag $08) followed by voting for Bil ($02)
    // hits Script $02's own BALLOT FRAUD branch and clears candidate flag $0A.
    const bilFraudVoter = await freshCandidate();
    bilFraudVoter.setPoll(50);
    expect(bilFraudVoter.takeObject(162).kind).toBe('took');
    frames(bilFraudVoter, 10);
    press(bilFraudVoter, 'activate');
    frames(bilFraudVoter, 6);
    bilFraudVoter.press('plus');
    frames(bilFraudVoter, 2);
    bilFraudVoter.press('star');
    collectMessages(bilFraudVoter, 800);
    expect(narrativeOf(bilFraudVoter).flags[0x08]).toBe(true);
    expect(narrativeOf(bilFraudVoter).flags[0x0a]).toBe(true);
    expect(pollDecimal(narrativeOf(bilFraudVoter).poll[0])).toBe(50);

    // Step back to CHOICE 1 (P C BIL) and vote again -> Script $02 BALLOT FRAUD.
    bilFraudVoter.press('minus');
    frames(bilFraudVoter, 2);
    bilFraudVoter.press('star');
    const bilFraudMessages = collectMessages(bilFraudVoter, 1500);
    expect(bilFraudMessages).toContain(
      'NEWSFLASH - ELECTION SCANDAL - BALLOT FRAUD'
    );
    expect(bilFraudMessages).toContain(
      'MERCENARY DISQUALIFIED FOR MULTIPLE VOTE'
    );
    expect(narrativeOf(bilFraudVoter).flags[0x21]).toBe(true);
    expect(narrativeOf(bilFraudVoter).flags[0x0a]).toBe(false);
    expect(pollDecimal(narrativeOf(bilFraudVoter).poll[0])).toBe(50);
    await roundTripSave(bilFraudVoter);
  }, 15_000);

  test('BALLOT PAPER vote cast while another script is running queues until the script and bar finish, and survives Save/Resume', async () => {
    const s = await freshCandidate();
    s.setPoll(50);
    expect(s.takeObject(162).kind).toBe('took');
    frames(s, 10);
    press(s, 'activate');
    frames(s, 6);

    // Start another running script (Script $10 newsflash, which sets flags[6] = true)
    // and vote on BALLOT PAPER while it is active.
    expect(s.startScript(0x10)).toBe(true);
    frames(s);
    expect(narrativeOf(s).flags[6]).toBe(true);
    s.press('star');
    frames(s);
    expect(s.snapshot.tourcraft!.reading).toEqual({
      item: 0,
      row: 0,
      slot: 162
    });

    // Advance until the ballot row is handed to the bar and queues pendingBallotScript === 2.
    const seen: string[] = [];
    for (
      let i = 0;
      i < 2000 && s.snapshot.tourcraft!.pendingBallotScript !== 2;
      i += 1
    ) {
      seen.push(...collectMessages(s, 1));
    }
    expect(s.snapshot.tourcraft!.reading).toBeNull();
    expect(s.snapshot.tourcraft!.pendingBallotScript).toBe(2);
    expect(narrativeOf(s).flags[6]).toBe(true);

    // Save/Resume while the ballot vote is still queued, then drain to completion.
    const active = await roundTripSave(s);
    seen.push(...collectMessages(active, 2000));

    expect(active.snapshot.tourcraft!.pendingBallotScript).toBeNull();
    expect(seen).toContain('NEWSFLASH - BIL STANDING ADVAVCES 20%');
    expect(seen).toContain('MERCENARY VOTES FOR P C BIL');
    expect(seen).toContain('POLL RATING SLASHED 15 POINTS TO 15%');
    // 50% - 20% (Script $10) - 15% (Script $02) = 15%
    expect(pollDecimal(narrativeOf(active).poll[0])).toBe(15);
    expect(narrativeOf(active).flags[0x08]).toBe(true);
    expect(narrativeOf(active).flags[0x21]).toBe(true);
    await roundTripSave(active);
  });

  test("non-President carrying BIL'S BILL into VESTA PARLIAMENT Floor 2 NO'S LOBBY is rejected without setting flag $27 or $16", async () => {
    const s = await freshCandidate();
    // Stand at BIL'S BILL (slot 123) on Floor 3 of VESTA PARLIAMENT (`5:$64`) and Take it for free.
    const cashBefore = s.snapshot.cash;
    expect(s.placeAtObject(123).kind).toBe('placed');
    expect(s.snapshot.cell).toBe(0x64);
    expect(s.snapshot.tourcraft!.lift.floor).toBe(3);
    s.target(123);
    press(s, 'take');
    frames(s, 40);
    expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(123);
    expect(s.snapshot.cash).toBe(cashBefore);

    // Walk through Floor 2 doorway (region 9) into NO'S LOBBY (region 8) -> Script $70.
    const seen = [...walkIntoNosLobby(s), ...collectMessages(s, 1000)];
    expect(seen).toContain('YOU HAVE NO AUTHORITY TO DEAL WITH BILLS');
    expect(narrativeOf(s).flags[0x12]).toBe(false);
    expect(narrativeOf(s).flags[0x27]).toBe(false);
    expect(narrativeOf(s).flags[0x16]).toBe(false);
    await roundTripSave(s);
  });

  test("President carrying BIL'S BILL into NO'S LOBBY triggers Script $70, sets flags $27/$16, runs both 750-tick continuations and $28 model_swap_b, and survives Save/Resume throughout", async () => {
    const s = await freshCandidate();
    // Win the election legitimately at 51% so flag $12 = 1, flag $16 = 0, DOOR KEY A bit 7 set.
    s.setPoll(51);
    s.setPanelClock(32_399);
    collectMessages(s, 3500);
    expect(narrativeOf(s).flags[0x12]).toBe(true);
    expect(narrativeOf(s).flags[0x16]).toBe(false);
    expect(s.hasDoorKey(34)).toBe(true);

    // Verify outer door at VESTA PARLIAMENT (`5:$64`) is locked without DOOR KEY A (`34`).
    const VESTA_PARLIAMENT_ORIGIN = [71_270_400, 20_547_620] as const;
    const locked = await freshCandidate();
    expect(locked.hasDoorKey(34)).toBe(false);
    locked.standFor(
      VESTA_PARLIAMENT_ORIGIN[0],
      VESTA_PARLIAMENT_ORIGIN[1] - 200,
      0
    );
    expect(locked.snapshot.cell).toBe(0x64);
    expect(locked.snapshot.region).toBe(9);
    locked.intent = { ...IDLE, walk: -1 };
    frames(locked, 30);
    locked.intent = IDLE;
    expect(locked.snapshot.region).toBe(9);
    expect(locked.snapshot.doors.size).toBe(0);

    // Walk through VESTA PARLIAMENT (`5:$64`) outer door with granted DOOR KEY A (`34`),
    // verifying it opens and enters indoors before ascending to Floor 3 for BIL'S BILL (`123`).
    s.standFor(VESTA_PARLIAMENT_ORIGIN[0], VESTA_PARLIAMENT_ORIGIN[1] - 200, 0);
    expect(s.snapshot.cell).toBe(0x64);
    expect(s.snapshot.region).toBe(9);
    s.intent = { ...IDLE, walk: -1 };
    frames(s, 30);
    s.intent = IDLE;
    expect(s.snapshot.cell).toBe(0x64);
    expect(s.snapshot.region).toBe(6);
    expect(s.snapshot.doors.get(580)?.latch).toBe('open');

    // Ascend to Floor 3 and Take BIL'S BILL (123).
    expect(s.placeAtObject(123).kind).toBe('placed');
    s.target(123);
    press(s, 'take');
    frames(s, 40);
    expect(s.snapshot.tourcraft!.carry.stack[0]).toBe(123);

    // Trigger Script $70: sets flag $27 and flag $16 immediately, then queues 750-tick continuation `$75E45`.
    const phase1 = [...walkIntoNosLobby(s)];
    for (let i = 0; i < 400 && !s.hasTimedContinuation; i += 1) {
      phase1.push(...collectMessages(s, 1));
    }
    expect(narrativeOf(s).flags[0x27]).toBe(true);
    expect(narrativeOf(s).flags[0x16]).toBe(true);
    expect(phase1).toContain('WE RECOGNISE YOUR AUTHORITY PRESIDENT MERCENARY');
    expect(phase1).toContain('AND THAT YOU REJECT THE BILL YOU HOLD');
    expect(s.hasTimedContinuation).toBe(true);

    // Save/Resume mid-veto while the first 750-tick continuation (`$75E45`) is pending.
    const mid1 = await roundTripSave(s);
    const phase2: string[] = [];
    for (
      let i = 0;
      i < 600 && (!phase2.length || !mid1.hasTimedContinuation);
      i += 1
    ) {
      phase2.push(...collectMessages(mid1, 1));
    }
    expect(phase2).toContain('NEWSFLASH - DION NORTH SAVED!');
    expect(phase2).toContain("PRESIDENT MERCENARY VETO'S BIL'S MINING BILL");
    expect(mid1.hasTimedContinuation).toBe(true);

    // Save/Resume again while the second 750-tick continuation (`$75F0A`) is pending.
    const mid2 = await roundTripSave(mid1);
    const phase3 = collectMessages(mid2, 2000);
    expect(phase3).toContain('P C BIL FLEES AS CREDITORS MOVE IN');
    expect(phase3).toContain('NEWSFLASH CONTINUES:');
    expect(phase3).toContain('MERCENARY DECLARED STATE HERO');
    expect(phase3).toContain('MERCENARY WINS FREEDOM OF GAMMA SYSTEM');
    expect(mid2.snapshot.tourcraft!.dead).toBe(false);

    // `$28 model_swap_b`: BIL'S CHAIR (slot 97) -> model 316, PCB (slot 218) -> null.
    const chair = mid2.snapshot.tourcraft!.residents.find(r => r.slot === 97)!;
    const pcb = mid2.snapshot.tourcraft!.residents.find(r => r.slot === 218)!;
    expect(chair.model).toBe(316);
    expect(pcb.model).toBeNull();

    // Save/Resume post-veto preserves the full won & model-swapped state.
    await roundTripSave(mid2);
  }, 15_000);
});
