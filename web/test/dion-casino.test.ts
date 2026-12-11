import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import {
  initialDevices,
  startFruitMachine,
  stepFruitMachine,
  stepWheelOfFortune,
  wheelPayout,
  wheelPayoutText
} from '../src/dion/devices.ts';
import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame } from '../src/dion/frame.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  pollDecimal,
  type TourcraftScriptState
} from '../src/dion/tourcraftNarrative.ts';
import {
  TOURCRAFT_SAVE_SCHEMA_VERSION,
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  DION_LUCKY_CHARM_SLOT,
  FLAG_BANKRUPT_BIL
} from '../src/dion/tourcraftState.ts';
import { frames, until } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1195: `BACCHUS` (`body-23`, offset `$5C`, group `24`), `FRUIT MACHINE` (`146`),
/// `WHEEL OF FORTUNE` (`147`), `ELECTROMAGNET` (`131`), `LUCKY CHARM` (`192`), shared
/// casino bankroll (`$731E = 150`), and the *Bankrupt Bil / Bacchus Casino* ending
/// (Script `$76` / `118`), as recovered in `docs/research/mercenary-iii-casino-ending.md`.

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const BACCHUS_OFFSET = 0x5c;
const BACCHUS_GROUP = 24;
const FLAG_ELECTION_DECLARED = 0x09;
const FLAG_REGISTERED_CANDIDATE = 0x0a;
const FLAG_WON = 0x16;
const FLAG_BIL_PRESIDENT = 0x17;

// `BACCHUS WAYSTATION` (`group 24`, origin `[1661, 1586]`):
// `24:$30` (`BOSHERS BAR`) houses `FRUIT MACHINE` (`146`) at `(108890165, 0, 104167312)`.
// `24:$31` (`UNCLES CASINO`) houses `WHEEL OF FORTUNE` (`147`) at `(108955539, 0, 104169314)`.
const BOSHERS_X = 108_890_165;
const BOSHERS_Z = 104_167_312;
const UNCLES_X = 108_955_539;
const UNCLES_Z = 104_169_314;

const bcd = (v: number) => (Math.floor(v / 10) << 4) | (v % 10);

class CasinoSession extends TourcraftSession {
  target(slot: number, exponent = 7): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent, slot }
    };
  }
  setCash(digits: string): void {
    this.state = { ...this.state, cash: digits.padStart(12, '0') };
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
  setHeld(slot: number, held: boolean): void {
    const e = this.state.tourcraft!;
    const stack = held
      ? e.carry.stack.includes(slot)
        ? e.carry.stack
        : [slot, ...e.carry.stack]
      : e.carry.stack.filter(s => s !== slot);
    this.state = {
      ...this.state,
      gauges: {
        ...this.state.gauges,
        inventory: stack.includes(108) ? stack.length : stack.length * 2
      },
      tourcraft: {
        ...e,
        carry: { ...e.carry, stack },
        residents: e.residents.map(r =>
          r.slot === slot
            ? {
                ...r,
                ...(held ? { bodyOffset: 0x78 } : {}),
                state: held ? r.state | 0x80 : r.state & ~0x80
              }
            : r
        )
      }
    };
  }
  setMachine(
    updates: Partial<
      TourcraftSession['snapshot']['tourcraft'] extends infer T
        ? T extends { devices: { machine: infer M } }
          ? M
          : never
        : never
    >
  ): void {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        devices: {
          ...e.devices,
          machine: { ...e.devices.machine, ...updates }
        }
      }
    };
  }
  setWheel(
    updates: Partial<
      TourcraftSession['snapshot']['tourcraft'] extends infer T
        ? T extends { devices: { wheel: infer W } }
          ? W
          : never
        : never
    >
  ): void {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        devices: {
          ...e.devices,
          wheel: { ...e.devices.wheel, ...updates }
        }
      }
    };
  }
  standIndoors(x: number, z: number, cell: number, region = 1): void {
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, 63, z]);
    this.state = {
      ...this.state,
      cell,
      region
    };
  }
  standSurface(x: number, z: number): void {
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, 63, z]);
  }
  open(slot: number): void {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      card: false,
      reveal: 0,
      tourcraft: {
        ...e,
        head: {
          ...e.head,
          box: { from: slot, fromItem: null, steps: 0, to: slot },
          open: { index: 0, item: 0, slot }
        }
      }
    };
  }
  idleNarrative(): void {
    const flags = [...this.narrative.state.flags];
    flags[6] = false;
    this.narrative.state = {
      ...this.narrative.state,
      flags,
      message: { ...this.narrative.state.message, busy: false, text: '' },
      pc: 0x6_ff_54,
      queued: null,
      stack: [],
      wait: 0
    };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  runTrigger(cell: number, region: number): void {
    const rows = this.promoted.locationTriggers.get(BACCHUS_GROUP) ?? [];
    if (region === 0xff) {
      this.narrative.surfaceTrigger(rows, cell);
    } else {
      this.narrative.locationTrigger(rows, {
        cell,
        floor: 0,
        region,
        regionFlags: 0
      });
    }
    this.state = {
      ...this.state,
      cell,
      narrative: this.narrative.state,
      region: region === 0xff ? 0 : region
    };
  }
}

const collectMessages = (
  session: TourcraftSession,
  maxFrames: number
): string[] => {
  const seen: string[] = [];
  for (let i = 0; i < maxFrames; i++) {
    frames(session);
    const text = session.snapshot.narrative.message.text.trim();
    if (text && seen.at(-1) !== text) {
      seen.push(text);
    }
    if (
      i > 10 &&
      session.snapshot.narrative.pc === 0x6_ff_54 &&
      !session.snapshot.narrative.message.busy &&
      session.snapshot.narrative.queued === null
    ) {
      break;
    }
  }
  return seen;
};

describe('BACCHUS admission, structures, services and Location Triggers (#1195)', () => {
  test('switches to BACCHUS, binds group 24 services and exposes all five residents', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    const outcome = session.switchToBody('BACCHUS');
    expect(outcome).toEqual({ body: 'BACCHUS', kind: 'switched' });
    expect(session.snapshot.location).toBe(BACCHUS_OFFSET);
    expect(session.snapshot.cell).toBe(0x81);
    expect(tourcraftWhere(session)).toBe('BACCHUS 1-8');
    expect(session.snapshot.tourcraft!.buses?.group).toBe(BACCHUS_GROUP);
    expect(session.snapshot.tourcraft!.buses?.buses.map(b => b.slot)).toEqual([
      16
    ]);
    const bacchusResidents = session.snapshot.tourcraft!.residents.filter(
      r => r.bodyOffset === BACCHUS_OFFSET
    );
    // Slot 16 is the bound BACCHUS WAYSTATION taxi; 49, 65, 146, 147, 166 are the 5 static residents.
    expect(bacchusResidents.map(r => r.slot).sort((a, b) => a - b)).toEqual([
      16, 49, 65, 146, 147, 166
    ]);
    const fruit = bacchusResidents.find(r => r.slot === 146)!;
    const wheel = bacchusResidents.find(r => r.slot === 147)!;
    expect(fruit.cell).toBe(0x30);
    expect(wheel.cell).toBe(0x31);
  });

  test('BOSHERS BAR ($3E) and UNCLES CASINO ($3F) triggers apply -10% vice scandal when registered', () => {
    for (const [cell, expectedIntro] of [
      [0x30, 'BOSHERS BAR'],
      [0x31, 'WHEEL OF FORTUNE']
    ] as const) {
      const session = new CasinoSession(content);
      frames(session, 6);
      session.switchToBody('BACCHUS');
      session.idleNarrative();
      session.setFlags({ [FLAG_REGISTERED_CANDIDATE]: true });
      session.setPoll(50);
      session.runTrigger(cell, 1);
      const msgs = collectMessages(session, 600);
      expect(msgs.some(m => m.includes(expectedIntro))).toBe(true);
      expect(msgs.some(m => m.includes('VICE SCANDAL'))).toBe(true);
      const narrative = session.snapshot.narrative as TourcraftScriptState;
      expect(pollDecimal(narrative.poll[0])).toBe(40);
    }
  });

  test('UNCLES CASINO surface trigger ($8D) activates encounter programme 32 ($DF) and survives Save/Resume', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.idleNarrative();
    session.runTrigger(0x31, 0xff);
    until(
      session,
      () => session.snapshot.tourcraft!.encounter.request !== 0,
      200
    );
    frames(session, 2);
    expect(session.snapshot.tourcraft!.encounter.programme).toBe(32);
    expect(session.snapshot.tourcraft!.encounter.request).toBe(1);

    const encoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    const decoded = decodeTourcraftRecord(encoded, content);
    expect(decoded.schemaVersion).toBe(TOURCRAFT_SAVE_SCHEMA_VERSION);
    const restored = new TourcraftSession(content, decoded.snapshot);
    expect(restored.snapshot.tourcraft!.encounter.programme).toBe(32);
  });
});

describe('FRUIT MACHINE (146), ELECTROMAGNET (131) and Script $76 bankruptcy', () => {
  test('initial casino bankroll is 150 from head.json and Space enforces 1M stake', () => {
    const session = new CasinoSession(content);
    expect(session.snapshot.tourcraft!.devices.machine.credit).toBe(150);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('000050000000'); // 0.5M < 1M
    session.target(146, 7);
    session.throttleKey(57);
    expect(session.snapshot.tourcraft!.devices.machine.stage).toBe(0);
    expect(session.snapshot.tourcraft!.devices.machine.credit).toBe(150);

    session.setCash('001000000000'); // 10M
    session.throttleKey(57);
    expect(session.snapshot.cash).toBe('000900000000');
    expect(session.snapshot.tourcraft!.devices.machine.stage).toBe(1);
    expect(session.snapshot.tourcraft!.devices.machine.credit).toBe(151);

    // ELECTROMAGNET (+) stops reel 0 -> stage 2 without touching switch bit 0.
    session.open(131);
    session.press('plus');
    frames(session);
    expect(session.snapshot.tourcraft!.devices.machine.stage).toBe(2);
    expect(session.snapshot.tourcraft!.switches).toBe(0);
  });

  test('last-tick -1 edge case does NOT fire Script $76 when payout reaches 0 on the same tick', () => {
    let d = initialDevices(content.head);
    d = {
      ...d,
      machine: {
        ...d.machine,
        credit: 0,
        payout: 1,
        payoutDelay: 1,
        stage: 5
      }
    };
    const tick1 = stepFruitMachine(d);
    expect(tick1.pays).toBe(true);
    expect(tick1.bankrupt).toBe(false);
    expect(tick1.state.machine.credit).toBe(65_535); // -1
    expect(tick1.state.machine.payout).toBe(0);
    expect(tick1.state.machine.stage).toBe(0);
    // Next pass has stage 0 so Script $76 does not fire.
    const tick2 = stepFruitMachine(tick1.state);
    expect(tick2.bankrupt).toBe(false);
    // A subsequent 1M pull brings credit from -1 back to 0.
    const pulled = startFruitMachine(tick2.state);
    expect(pulled.machine.credit).toBe(0);
  });

  test('FRUIT MACHINE bankruptcy fires Script $76 Hero branch: flag $10=1, flag $16=0, model_swap_b', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('001000000000');
    session.setFlags({
      [FLAG_BIL_PRESIDENT]: false,
      [FLAG_REGISTERED_CANDIDATE]: false
    });
    session.setMachine({
      count: 1,
      credit: 1,
      payout: 0,
      reels: [34, 34, 34],
      stage: 4
    });

    const msgs = collectMessages(session, 800);
    expect(msgs.some(m => m.includes('NEWSFLASH - BIL BANKRUPT'))).toBe(true);
    expect(msgs.some(m => m.includes("BACCHUS CASINO'S CLEANED OUT"))).toBe(
      true
    );
    expect(
      msgs.some(m => m.includes('MERCENARY SCOOPS MAGIC JACKPOT PAYOUT'))
    ).toBe(true);
    expect(
      msgs.some(m => m.includes('PRESIDENT BIL FLEES AS CREDITORS MOVE IN'))
    ).toBe(true);
    expect(msgs.some(m => m.includes('MERCENARY DECLARED STATE HERO'))).toBe(
      true
    );
    expect(
      msgs.some(m => m.includes('MERCENARY WINS FREEDOM OF GAMMA SYSTEM'))
    ).toBe(true);

    const narrative = session.snapshot.narrative as TourcraftScriptState;
    expect(narrative.flags[FLAG_BANKRUPT_BIL]).toBe(true);
    // Authentic ROM: Script $76 jumps to $75F32 and never sets universal win flag $16.
    expect(narrative.flags[FLAG_WON]).toBe(false);
    expect(narrative.available).not.toContain(5);
    expect(narrative.available).not.toContain(6);
    expect(session.snapshot.tourcraft!.dead).toBe(false);
    // `$28 model_swap_b`: slot 97 -> 316 (BIL'S CHAIR), slot 218 -> null.
    const residents = session.snapshot.tourcraft!.residents;
    expect(residents.find(r => r.slot === 97)?.model).toBe(316);
    expect(residents.find(r => r.slot === 218)?.model).toBeNull();
  });

  test('Script $76 Candidate-default branch (flag $0A=1) wins election on default and leaves flag $16=0', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('001000000000');
    session.setFlags({
      [FLAG_BIL_PRESIDENT]: false,
      [FLAG_REGISTERED_CANDIDATE]: true
    });
    session.setMachine({
      count: 1,
      credit: 1,
      payout: 0,
      reels: [34, 34, 34],
      stage: 4
    });

    const msgs = collectMessages(session, 1200);
    expect(msgs.some(m => m.includes("WINS ELECTION ON BIL'S DEFAULT"))).toBe(
      true
    );
    // Because flag $16 remains 0, Margaret's message still prints the P C Bil line.
    expect(
      msgs.some(m => m.includes('NOW YOU HAVE TO FOIL THE PLANS OF P C BIL'))
    ).toBe(true);

    const narrative = session.snapshot.narrative as TourcraftScriptState;
    expect(narrative.flags[FLAG_BANKRUPT_BIL]).toBe(true);
    expect(narrative.flags[FLAG_WON]).toBe(false);
    expect(narrative.flags[FLAG_ELECTION_DECLARED]).toBe(true);
    expect(narrative.flags[FLAG_REGISTERED_CANDIDATE]).toBe(false);
  });

  test('Script $76 flag $17=1 guard prints BROKEN THE BANK without setting flag $10 or swapping Bil', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.idleNarrative();
    session.setCash('001000000000');
    session.setFlags({ [FLAG_BIL_PRESIDENT]: true });
    const bilBefore = session.snapshot.tourcraft!.residents.find(
      r => r.slot === 218
    )?.model;
    session.setMachine({
      count: 1,
      credit: 1,
      payout: 0,
      reels: [34, 34, 34],
      stage: 4
    });

    const msgs = collectMessages(session, 400);
    expect(msgs.some(m => m.includes("YOU'VE BROKEN THE BANK"))).toBe(true);
    const narrative = session.snapshot.narrative as TourcraftScriptState;
    expect(narrative.flags[FLAG_BANKRUPT_BIL]).toBe(false);
    expect(narrative.flags[FLAG_WON]).toBe(false);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 218)?.model
    ).toBe(bilBefore);
  });
});

describe('WHEEL OF FORTUNE (147), LUCKY CHARM (192), live visuals and Save/Resume v16', () => {
  test('Space starts WHEEL OF FORTUNE (2M stake, credit +2, speed +$1000) and matches Hatari spin trace', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('000100000000'); // 1M < 2M
    session.target(147, 7);
    session.throttleKey(57);
    expect(session.snapshot.tourcraft!.devices.wheel.speed).toBe(0);

    session.setCash('001000000000'); // 10M
    session.throttleKey(57);
    expect(session.snapshot.cash).toBe('000800000000');
    expect(session.snapshot.tourcraft!.devices.machine.credit).toBe(152);
    expect(session.snapshot.tourcraft!.devices.wheel.speed).toBe(0x10_00);

    // 3 passes reproduce the live Hatari capture (`wheel-of-fortune-play-r5m7fofh` v6680):
    // speed = 3952, angle = $2F70, sector = $30, text = " 3".
    frames(session, 3);
    expect(session.snapshot.tourcraft!.devices.wheel).toEqual({
      angle: 0x2f_70,
      sector: 0x30,
      speed: 3952,
      text: ' 3'
    });
    expect(session.expandedFrameState().tokens?.get(0x9a)).toEqual([
      ' '.charCodeAt(0),
      '3'.charCodeAt(0)
    ]);
    expect(session.expandedFrameState().wheelAngle).toBe(0x2f_70);
  });

  test('LUCKY CHARM (192) nudges losing sectors forward during settling so wheel always pays', () => {
    // Test settling from every losing sector with `1 <= rem <= 7`.
    const losingSectors = [0x00, 0x20, 0x40, 0x70, 0x90, 0xb0, 0xd0];
    for (const sector of losingSectors) {
      const startAngle = (sector << 8) | 0x03_00; // rem = 3 (1..7)
      const base = {
        ...initialDevices(content.head),
        wheel: {
          angle: startAngle,
          sector,
          speed: -32,
          text: wheelPayoutText(wheelPayout(sector))
        }
      };

      // Without LUCKY CHARM: settles back to the losing sector (payout 0, stage 0).
      let plain = base;
      for (let i = 0; plain.wheel.speed !== 0 && i < 30; i++) {
        plain = stepWheelOfFortune(plain, false).state;
      }
      expect(plain.wheel.speed).toBe(0);
      expect(plain.wheel.sector).toBe(sector);
      expect(plain.machine.stage).toBe(0);

      // With LUCKY CHARM: nudges forward into the next winning sector (stage 5, payout > 0).
      let lucky = base;
      for (let i = 0; lucky.wheel.speed !== 0 && i < 30; i++) {
        lucky = stepWheelOfFortune(lucky, true).state;
      }
      expect(lucky.wheel.speed).toBe(0);
      expect(wheelPayout(lucky.wheel.sector)).toBeGreaterThan(0);
      expect(lucky.machine.stage).toBe(5);
      expect(lucky.machine.payout).toBe(wheelPayout(lucky.wheel.sector));
    }
  });

  test('losing Fruit Machine spin leaves payoutDelay ($6E9E) independent of reel count ($6E9D) for Wheel payouts', () => {
    // Run a losing Fruit Machine spin to completion so `machine.count` retains `31..46`
    // while `machine.payoutDelay` remains at its initial `5` (`$6E9E` in `start.ram`).
    let d = initialDevices(content.head);
    for (let cursor = 0; cursor < 64; cursor++) {
      let trial = startFruitMachine({ ...d, randomCursor: cursor });
      let paid = false;
      for (let i = 0; trial.machine.stage !== 0 && i < 250; i++) {
        const step = stepFruitMachine(trial);
        paid ||= step.pays;
        trial = step.state;
      }
      if (!paid && trial.machine.stage === 0) {
        d = trial;
        break;
      }
    }
    expect(d.machine.stage).toBe(0);
    expect(d.machine.count).toBeGreaterThanOrEqual(31);
    expect(d.machine.count).toBeLessThanOrEqual(46);
    expect(d.machine.payoutDelay).toBe(5);

    // Hand off a settled winning Wheel spin (`$80` = 10M) to stage 5.
    d = stepWheelOfFortune(
      {
        ...d,
        wheel: { angle: 0x80_00, sector: 0x80, speed: -48, text: '10' }
      },
      false
    ).state;
    expect(d.machine.stage).toBe(5);
    expect(d.machine.payout).toBe(10);
    expect(d.machine.payoutDelay).toBe(5);

    // First 1M tick arrives on pass 5 (initial `$6E9E = 5`), not 31..46 passes later.
    for (let pass = 1; pass <= 4; pass++) {
      const step = stepFruitMachine(d);
      expect(step.pays).toBe(false);
      d = step.state;
    }
    const firstTick = stepFruitMachine(d);
    expect(firstTick.pays).toBe(true);
    expect(firstTick.state.machine.payout).toBe(9);
    expect(firstTick.state.machine.payoutDelay).toBe(1);

    // Drain remaining payout ticks, then verify a second Wheel win pays on pass 1 (`$6E9E = 1`).
    d = firstTick.state;
    for (let i = 0; d.machine.stage !== 0 && i < 20; i++) {
      d = stepFruitMachine(d).state;
    }
    expect(d.machine.stage).toBe(0);
    expect(d.machine.payoutDelay).toBe(1);

    d = stepWheelOfFortune(
      {
        ...d,
        wheel: { angle: 0x10_00, sector: 0x10, speed: -48, text: ' 1' }
      },
      false
    ).state;
    const secondWinTick = stepFruitMachine(d);
    expect(secondWinTick.pays).toBe(true);
    expect(secondWinTick.state.machine.stage).toBe(0);
  });

  test('WHEEL OF FORTUNE hands off to shared stage 5 payout and triggers Script $76 bankruptcy', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('001000000000');
    session.setHeld(DION_LUCKY_CHARM_SLOT, true);
    session.setMachine({ count: 1, credit: 1, payout: 0, stage: 0 });
    session.setWheel({
      angle: 0x80_00, // $80 White = 10M
      sector: 0x80,
      speed: -48,
      text: '10'
    });

    const msgs = collectMessages(session, 800);
    expect(msgs.some(m => m.includes('NEWSFLASH - BIL BANKRUPT'))).toBe(true);
    const narrative = session.snapshot.narrative as TourcraftScriptState;
    expect(narrative.flags[FLAG_BANKRUPT_BIL]).toBe(true);
    expect(narrative.flags[FLAG_WON]).toBe(false);
    // Paid 2M (credit 1 -> 0 -> -1) before bankruptcy triggered on pass 3.
    expect(session.snapshot.cash).toBe('001200000000');
  });

  test('live casino visuals render rotated WHEEL OF FORTUNE (mode 254) and live reels/readout in Authentic & Enhanced', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.standIndoors(UNCLES_X, UNCLES_Z - 400, 0x31, 1);

    const [world0, state0] = session.frameInputs();
    const auth0 = planDionFrame(world0, state0);
    const enh0 = dionEnhancedScene(world0, state0);
    expect(auth0.stats.gaps).toEqual([]);
    expect(enh0.gaps).toEqual([]);

    session.setWheel({ angle: 0x40_00, sector: 0x40, speed: 2000, text: '10' });
    const [world1, state1] = session.frameInputs();
    const auth1 = planDionFrame(world1, state1);
    const enh1 = dionEnhancedScene(world1, state1);
    expect(auth1.stats.gaps).toEqual([]);
    expect(enh1.gaps).toEqual([]);
    expect(state1.wheelAngle).toBe(0x40_00);
    expect(state1.tokens?.get(0x9a)).toEqual([
      '1'.charCodeAt(0),
      '0'.charCodeAt(0)
    ]);

    // Also verify FRUIT MACHINE reels render cleanly inside BOSHERS BAR.
    session.standIndoors(BOSHERS_X, BOSHERS_Z - 400, 0x30, 1);
    session.setMachine({ reels: [34, 34, 34] });
    const [world2, state2] = session.frameInputs();
    expect(state2.tokens?.get(0x99)).toEqual([34, 34, 34]);
    expect(planDionFrame(world2, state2).stats.gaps).toEqual([]);
  });

  test('Save/Resume schema v16 preserves mid-spin and mid-payout futures and rejects malformed wheel state', () => {
    const session = new CasinoSession(content);
    frames(session, 6);
    session.switchToBody('BACCHUS');
    session.setCash('001000000000');
    session.setHeld(DION_LUCKY_CHARM_SLOT, true);
    session.target(147, 7);
    session.throttleKey(57);
    frames(session, 20);
    expect(session.snapshot.tourcraft!.devices.wheel.speed).toBeGreaterThan(0);

    // Mid-spin Save/Resume
    const midSpinEncoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    const midSpinRestored = new TourcraftSession(
      content,
      decodeTourcraftRecord(midSpinEncoded, content).snapshot
    );
    for (let i = 0; i < 120; i++) {
      frames(session);
      frames(midSpinRestored);
    }
    expect(midSpinRestored.captureResume()).toEqual(session.captureResume());
    expect(session.snapshot.tourcraft!.devices.wheel.speed).toBe(0);

    // Mid-payout Save/Resume
    const payoutSession = new CasinoSession(content);
    frames(payoutSession, 6);
    payoutSession.switchToBody('BACCHUS');
    payoutSession.setCash('001000000000');
    payoutSession.setMachine({
      credit: 150,
      payout: 10,
      payoutDelay: 1,
      stage: 5
    });
    frames(payoutSession, 3);
    expect(payoutSession.snapshot.tourcraft!.devices.machine.stage).toBe(5);
    expect(payoutSession.snapshot.tourcraft!.devices.machine.payout).toBe(7);

    const midPayoutEncoded = encodeTourcraftRecord(
      content,
      payoutSession.captureResume(),
      tourcraftWhere(payoutSession)
    );
    const midPayoutRestored = new TourcraftSession(
      content,
      decodeTourcraftRecord(midPayoutEncoded, content).snapshot
    );
    for (let i = 0; i < 15; i++) {
      frames(payoutSession);
      frames(midPayoutRestored);
    }
    expect(midPayoutRestored.captureResume()).toEqual(
      payoutSession.captureResume()
    );
    expect(payoutSession.snapshot.tourcraft!.devices.machine.stage).toBe(0);
    expect(payoutSession.snapshot.cash).toBe('002000000000');

    // Malformed wheel fields must be rejected by schema v16 decoder.
    const badText = JSON.parse(midSpinEncoded);
    badText.snapshot.snapshot.tourcraft.devices.wheel.text = '99';
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badText), content)
    ).toThrow(/wheel\.text/);

    const mismatchedText = JSON.parse(midSpinEncoded);
    const savedSector =
      mismatchedText.snapshot.snapshot.tourcraft.devices.wheel.sector;
    mismatchedText.snapshot.snapshot.tourcraft.devices.wheel.text =
      wheelPayout(savedSector) === 10 ? ' 0' : '10';
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(mismatchedText), content)
    ).toThrow(/wheel\.text/);

    const badSector = JSON.parse(midSpinEncoded);
    badSector.snapshot.snapshot.tourcraft.devices.wheel.sector = 0x15;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badSector), content)
    ).toThrow(/wheel\.sector/);

    const badSpeed = JSON.parse(midSpinEncoded);
    badSpeed.snapshot.snapshot.tourcraft.devices.wheel.speed = 40_000;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badSpeed), content)
    ).toThrow(/wheel\.speed/);
  });
});
