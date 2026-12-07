import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  HOSTILE_PERMANENT_TIMER,
  activeHostileCraftCount,
  clearEncounter,
  destroyEncounterCraft,
  isHostileEncounter
} from '../src/dion/tourcraftEncounter.ts';
import {
  pollDecimal,
  type TourcraftScriptState
} from '../src/dion/tourcraftNarrative.ts';
import { prepareTourcraftFrame } from '../src/dion/tourcraftPresentation.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press, until } from './dion-journey.ts';

/// #1190: `LOGOS` (`body-17`, offset `$44`, group `8`), Instant Prison construction
/// (`$6EDE`, `$515DC..$516AC`), opcode `$29` (`if_6B84`, `$52FE0`), encounter programme `$CF`
/// (`$6E80/$6E82`), Exchequer deputisation (`$9F`), and the *Discredit / Tax Swindle* ending
/// (Script `$78` / `120`), as recovered in `docs/research/mercenary-iii-tax-swindle-ending.md`.

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

const LOGOS_OFFSET = 0x44;
const LOGOS_GROUP = 8;
const LOGOS_PRISON_CELL = 0x32;
// `8:$32` authored origin `[84_965_174, 173_767_504]` (`cell = (2, 3)` on `origin = [1294, 2648]`):
// `X_lo = 30518 ($7736)`, `Z_lo = 31568 ($7B50)`. Valid drop window:
// `0x757E < X_lo <= 0x77FE` and `0x7B28 < Z_lo <= 0x7DA8`.
const LOGOS_SITE_X = (1296 << 16) + 0x77_00;
const LOGOS_SITE_Z = (2651 << 16) + 0x7c_00;
const LOGOS_OUTSIDE_Z = (2651 << 16) + 0x7e_00;

const FLAG_ELECTION_DECLARED = 0x09;
const FLAG_REGISTERED_CANDIDATE = 0x0a;
const FLAG_LAND_TITLE = 0x0b;
const FLAG_PLANNING_PERMISSION = 0x0c;
const FLAG_TAX_SWINDLE = 0x13;
const FLAG_WON = 0x16;
const FLAG_DEPUTISED = 0x18;
const FLAG_LOGOS_NEWSFLASH = 0x25;

const bcd = (v: number) => (Math.floor(v / 10) << 4) | (v % 10);

class TaxSwindleSession extends TourcraftSession {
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
  standFor(x: number, z: number, heading = 0): void {
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, 63, z]);
    this.state = {
      ...this.state,
      heading,
      tourcraft: {
        ...this.state.tourcraft!,
        owners: {
          ...this.state.tourcraft!.owners,
          candidate: {
            ...this.state.tourcraft!.owners['candidate'],
            regionFlags: 0xc0_00
          }
        }
      }
    };
  }
  setFloor(floor: number): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        lift: { ...this.state.tourcraft!.lift, floor }
      }
    };
  }
  hasDoorKey(key: number): boolean {
    return this.holdsKey(key);
  }
  startScript(id: number): boolean {
    const started = this.narrative.start(id);
    this.state = { ...this.state, narrative: this.narrative.state };
    return started;
  }
  triggerLocation(cell: number, floor: number, region: number): void {
    const rows = this.promoted.locationTriggers.get(LOGOS_GROUP) ?? [];
    this.narrative.locationTrigger(rows, {
      cell,
      floor,
      region,
      regionFlags: 0xd0_00
    });
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  triggerSurface(cell: number): void {
    const rows = this.promoted.locationTriggers.get(LOGOS_GROUP) ?? [];
    this.narrative.surfaceTrigger(rows, cell);
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  shootDownEncounterCraft(slot: number): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        encounter: destroyEncounterCraft(this.state.tourcraft!.encounter, slot)
      }
    };
  }
  clearActiveEncounter(): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        encounter: clearEncounter(this.state.tourcraft!.encounter)
      }
    };
  }
  prependDamageEntry(group: number, cell: number): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        structureDamage: [
          { cell, door: 0, group, level: 0, word: 0 },
          ...this.state.tourcraft!.structureDamage
        ]
      }
    };
  }
  placeBilInPrison(inPrison: boolean): void {
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        residents: this.state.tourcraft!.residents.map(r =>
          r.slot === 218
            ? inPrison
              ? {
                  ...r,
                  association: 1,
                  body: 0,
                  bodyOffset: LOGOS_OFFSET,
                  cell: LOGOS_PRISON_CELL,
                  group: LOGOS_GROUP,
                  position: [84_965_174, 0, 173_767_504],
                  state: r.state & 0x7f
                }
              : {
                  ...r,
                  association: 15,
                  body: 10,
                  bodyOffset: 0x64,
                  cell: 0x12,
                  group: 23,
                  state: r.state & 0x7f
                }
            : r
        )
      }
    };
  }
  addDamageEntry(group: number, cell: number): void {
    const mineSites = this.promoted.gameplay.mineSites;
    const isMine = group === mineSites.group && mineSites.cells.includes(cell);
    this.state = {
      ...this.state,
      tourcraft: {
        ...this.state.tourcraft!,
        mineSitesRemaining: isMine
          ? Math.max(0, this.state.tourcraft!.mineSitesRemaining - 1)
          : this.state.tourcraft!.mineSitesRemaining,
        structureDamage: [
          ...this.state.tourcraft!.structureDamage,
          { cell, door: 0, group, level: 0, word: 0 }
        ]
      }
    };
  }
  giveObject(slot: number): void {
    this.target(slot);
    press(this, 'take');
    frames(this, 20);
    expect(this.snapshot.tourcraft!.carry.stack).toContain(slot);
  }
  bringToHead(slot: number): void {
    expect(this.snapshot.tourcraft!.carry.stack).toContain(slot);
    for (let i = 0; i < 25; i += 1) {
      if (this.snapshot.tourcraft!.carry.stack[0] === slot) {
        return;
      }
      press(this, 'forward');
      frames(this, 20);
    }
    throw new Error(`Could not rotate slot ${slot} to stack head`);
  }
  worldCell(cell: number) {
    return this.content.world.cells.find(c => c.cell === cell);
  }
  latch(scancode: number): void {
    this.narrative.latchKey(scancode);
    this.state = { ...this.state, narrative: this.narrative.state };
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

const drainIdle = (s: TourcraftSession, maxFrames = 400): string[] => {
  const seen: string[] = [];
  let serial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < maxFrames; i += 1) {
    frames(s);
    s.drainSound();
    s.deliverEvents(() => true);
    if (s.snapshot.narrative.message.serial !== serial) {
      serial = s.snapshot.narrative.message.serial;
      seen.push(s.snapshot.narrative.message.text);
    }
    const n = narrativeOf(s);
    if (!n.flags[6] && !n.message.busy && n.pc === null) {
      break;
    }
  }
  return seen;
};

const roundTrip = (s: TaxSwindleSession): TaxSwindleSession => {
  const encoded = encodeTourcraftRecord(
    content,
    s.captureResume(),
    tourcraftWhere(s)
  );
  const decoded = decodeTourcraftRecord(encoded, content);
  return new TaxSwindleSession(content, decoded.snapshot);
};

const idleBaseResume = (() => {
  const s = new TaxSwindleSession(content);
  drainIdle(s, 6000);
  expect(narrativeOf(s).flags[6]).toBe(false);
  return s.captureResume();
})();

const idleSession = (): TaxSwindleSession =>
  new TaxSwindleSession(content, structuredClone(idleBaseResume));

describe('Mercenary III LOGOS admission & Discredit / Tax Swindle ending (#1190)', () => {
  test('1. LOGOS Body landing, TRANSPORTER a (69), LAND DEED (138), island services, and Script $8A encounter $CF', () => {
    const s = idleSession();
    // Switch to LOGOS (body-17, offset $44, group 8).
    const switched = s.switchToBody('LOGOS');
    expect(switched).toEqual({ body: 'LOGOS', kind: 'switched' });
    expect(s.snapshot.location).toBe(LOGOS_OFFSET);

    // Check key LOGOS residents: TRANSPORTER a (69) in D.H.S.S. HOUSE (8:$24 Floor 4)
    // and LAND DEED (138) in C ROOKE ESTATES (8:$38 Floor 0).
    const transporter = s.snapshot.tourcraft!.residents.find(
      r => r.slot === 69
    )!;
    expect(transporter.bodyOffset).toBe(LOGOS_OFFSET);
    expect(transporter.group).toBe(LOGOS_GROUP);
    expect(transporter.cell).toBe(0x24);
    expect(transporter.body).toBe(4);

    const deed = s.snapshot.tourcraft!.residents.find(r => r.slot === 138)!;
    expect(deed.bodyOffset).toBe(LOGOS_OFFSET);
    expect(deed.group).toBe(LOGOS_GROUP);
    expect(deed.cell).toBe(0x38);
    expect(deed.body).toBe(0);

    // Check LOGOS island services (group 8: 0 buses, 1 taxi slot 16, 1 passenger slot 13).
    const logosServices = content.islandServices.groups.get(LOGOS_GROUP)!;
    expect(logosServices.buses).toHaveLength(0);
    expect(logosServices.taxis.map(t => t.slot)).toEqual([16]);
    expect(logosServices.passengers.map(p => p.slot)).toEqual([13]);

    // 8:$32 is initially absent because $57DA entry 0 suppresses it.
    expect(s.worldCell(LOGOS_PRISON_CELL)!.slot).toBe(0);

    // Script $8A (`8:$32` surface trigger): requests encounter $CF (`$FFCF`, programme 48)
    // and prints `NEWSFLASH - BIL'S FORCES SEEN OVER LOGOS`, setting flag $25.
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    s.triggerSurface(LOGOS_PRISON_CELL);
    const msgs = collectMessages(s, 90);
    expect(msgs.some(m => m.includes("BIL'S FORCES SEEN OVER LOGOS"))).toBe(
      true
    );
    expect(narrativeOf(s).flags[FLAG_LOGOS_NEWSFLASH]).toBe(true);
    // Passive half of programme 48 ($6E80): count 2, type $01, timer <= 1000.
    expect(s.snapshot.tourcraft!.encounter.programme).toBe(48);
    expect(s.snapshot.tourcraft!.encounter.request).toBe(1);

    // Save/Resume preserves programme 48 cleanly.
    const resumed = roundTrip(s);
    expect(resumed.snapshot.tourcraft!.encounter.programme).toBe(48);

    // Destroy both passive craft (`$51130..$51158`): decrements `pairBytes[48]` (`2 -> 1 -> 0`)
    // and immediately advances to hostile pair `$6E82` (`count = 3`, `type = $FE`).
    drainIdle(resumed, 200);
    expect(resumed.snapshot.tourcraft!.encounter.pairBytes[48]).toBe(2);
    resumed.shootDownEncounterCraft(56);
    expect(resumed.snapshot.tourcraft!.encounter.pairBytes[48]).toBe(1);
    expect(resumed.snapshot.tourcraft!.encounter.request).toBe(1);
    resumed.shootDownEncounterCraft(57);
    expect(resumed.snapshot.tourcraft!.encounter.pairBytes[48]).toBe(0);
    expect(resumed.snapshot.tourcraft!.encounter.programme).toBe(48);
    expect(resumed.snapshot.tourcraft!.encounter.request).toBe(0xfe);
    expect(resumed.snapshot.tourcraft!.encounter.spawnBudget & 0xff).toBe(3);

    // Clearing and re-triggering Script $8A when `pairBytes[48] === 0` enters hostile `$6E82`
    // immediately with permanent timer `$FFFF` and spawns 2 simultaneous ATTACK SHIPs.
    resumed.clearActiveEncounter();
    resumed.triggerSurface(LOGOS_PRISON_CELL);
    collectMessages(resumed, 6);
    expect(resumed.snapshot.tourcraft!.encounter.programme).toBe(48);
    expect(resumed.snapshot.tourcraft!.encounter.request).toBe(0xfe);
    expect(resumed.snapshot.tourcraft!.encounter.timer).toBe(
      HOSTILE_PERMANENT_TIMER
    );
    expect(isHostileEncounter(resumed.snapshot.tourcraft!.encounter)).toBe(
      true
    );
    expect(activeHostileCraftCount(resumed.snapshot.tourcraft!.encounter)).toBe(
      2
    );
    const resumedHostile = roundTrip(resumed);
    expect(resumedHostile.snapshot.tourcraft!.encounter.programme).toBe(48);
    expect(resumedHostile.snapshot.tourcraft!.encounter.request).toBe(0xfe);
  });

  test('2a. Instant Prison ($6EDE): coordinate-window refusal, missing title ($17), missing permission ($18), and legal build with Save/Resume + DOOR KEY A (37)', () => {
    const s = idleSession();
    // Carry LAND DEED (138), INSTANT PRISON (213), and DOOR KEY A (37).
    s.giveObject(138);
    s.giveObject(213);
    s.giveObject(37);
    expect(s.hasDoorKey(37)).toBe(true); // key 16 -> DOOR KEY A slot 37

    // Register LAND DEED at DION LAND REGISTRY (2:$EF Floor 9, Script $72 -> flag $0B).
    s.switchToBody('DION');
    s.setFlags({ [FLAG_LAND_TITLE]: false, [FLAG_PLANNING_PERMISSION]: false });

    // First test dropping INSTANT PRISON on LOGOS 8:$32 outside coordinate window -> $17 refusal.
    s.switchToBody('LOGOS');
    s.standFor(LOGOS_SITE_X, LOGOS_OUTSIDE_Z);
    drainIdle(s, 150);
    s.bringToHead(213);
    s.press('drop');
    const outsideMsgs = collectMessages(s, 30);
    expect(
      outsideMsgs.some(m =>
        m.includes("YOU DON'T HAVE REGISTERED TITLE TO THIS SITE")
      )
    ).toBe(true);
    expect(s.snapshot.tourcraft!.instantPrisonTimer).toBe(0);
    expect(s.worldCell(LOGOS_PRISON_CELL)!.slot).toBe(0);

    // Pick INSTANT PRISON back up, stand inside valid window without flag $0B -> $17 refusal.
    s.giveObject(213);
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    drainIdle(s, 100);
    s.bringToHead(213);
    s.press('drop');
    const noTitleMsgs = collectMessages(s, 30);
    expect(
      noTitleMsgs.some(m =>
        m.includes("YOU DON'T HAVE REGISTERED TITLE TO THIS SITE")
      )
    ).toBe(true);
    expect(s.snapshot.tourcraft!.instantPrisonTimer).toBe(0);

    // Run Script $72 (DION LAND REGISTRY Floor 9) carrying LAND DEED -> sets flag $0B.
    s.giveObject(213);
    drainIdle(s, 100);
    s.startScript(0x72);
    const deedMsgs = drainIdle(s, 250);
    expect(deedMsgs.some(m => m.includes('REGISTERED YOUR TITLE'))).toBe(true);
    expect(narrativeOf(s).flags[FLAG_LAND_TITLE]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_PLANNING_PERMISSION]).toBe(false);

    // Drop INSTANT PRISON inside valid window with flag $0B but without flag $0C -> $18 refusal.
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    drainIdle(s, 100);
    s.bringToHead(213);
    s.press('drop');
    const noPermMsgs = collectMessages(s, 30);
    expect(
      noPermMsgs.some(m => m.includes("YOU DON'T HAVE PLANNING PERMISSION"))
    ).toBe(true);
    expect(s.snapshot.tourcraft!.instantPrisonTimer).toBe(0);

    // Run Script $71 (ERIS INSTANT ARCHITECTS Floor 9, before taking INSTANT PRISON) with 10M.00 IGC (`001000000000`) and press Y -> sets flag $0C.
    s.setCash('001000000000');
    drainIdle(s, 100);
    s.startScript(0x71);
    for (let i = 0; i < 400; i += 1) {
      frames(s);
      if (s.snapshot.narrative.message.text.includes('(OK?)')) {
        s.latch(0x15); // 'Y'
        break;
      }
    }
    const permMsgs = drainIdle(s, 250);
    expect(permMsgs.some(m => m.includes('PLEASE TAKE THE PRISON'))).toBe(true);
    expect(narrativeOf(s).flags[FLAG_PLANNING_PERMISSION]).toBe(true);
    s.giveObject(213);

    // Add a second damage entry to verify $57DA entry 0 removal shifts remaining entries left.
    s.addDamageEntry(27, 0x34);
    expect(s.snapshot.tourcraft!.structureDamage).toHaveLength(2);

    // Drop INSTANT PRISON inside valid window with both flags -> starts -50 countdown ($19).
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    drainIdle(s, 100);
    s.bringToHead(213);
    s.press('drop');
    const buildMsgs = collectMessages(s, 10);
    expect(buildMsgs.some(m => m.includes('BUILDERS AT WORK'))).toBe(true);
    expect(s.snapshot.tourcraft!.instantPrisonTimer).toBeLessThan(0);

    // Save/Resume mid-countdown and continue to completion!
    const midTimer = s.snapshot.tourcraft!.instantPrisonTimer;
    const resumed = roundTrip(s);
    expect(resumed.snapshot.tourcraft!.instantPrisonTimer).toBe(midTimer);

    // Advance remaining passes until countdown finishes, checking one tick at a time once
    // `screenFlash` is loaded so we observe `flashWhite` and white-painted view pixels.
    let sawFlash = false;
    let sawWhiteRender = false;
    for (let i = 0; i < 60; i += 1) {
      frames(resumed, 1);
      if (resumed.snapshot.tourcraft!.screenFlash !== 0) {
        sawFlash = true;
        // Advance ticks while `screenFlash` shifts out so we observe `flashWhite` and white-painted view pixels.
        while (
          resumed.snapshot.tourcraft!.screenFlash !== 0 &&
          !sawWhiteRender
        ) {
          resumed.advance(1 / 50);
          if (resumed.flashWhite) {
            const { rgba } = prepareTourcraftFrame(resumed);
            // View pixels (row 0..135) paint white `[255, 255, 255]` for colours 1..15.
            for (let px = 0; px < 320 * 136 * 4; px += 4) {
              if (
                rgba[px] === 255 &&
                rgba[px + 1] === 255 &&
                rgba[px + 2] === 255
              ) {
                sawWhiteRender = true;
                break;
              }
            }
          }
        }
      }
      if (
        resumed.snapshot.tourcraft!.instantPrisonTimer === 0 &&
        resumed.worldCell(LOGOS_PRISON_CELL)!.slot !== 0
      ) {
        break;
      }
    }

    expect(resumed.snapshot.tourcraft!.instantPrisonTimer).toBe(0);
    expect(sawFlash).toBe(true);
    expect(sawWhiteRender).toBe(true);
    // Entry 0 (`8:$32`) removed, later damage entry (`27:$34`) preserved!
    expect(resumed.snapshot.tourcraft!.structureDamage).toEqual([
      { cell: 0x34, door: 0, group: 27, level: 0, word: 0 }
    ]);
    // Slot 213 consumed.
    const prisonItem = resumed.snapshot.tourcraft!.residents.find(
      r => r.slot === 213
    )!;
    expect(prisonItem.bodyOffset).toBe(0);
    expect(prisonItem.cell).toBe(0);
    // Workspace rebuilt immediately: 8:$32 (`structure-018dda`, key 16 -> DOOR KEY A 37) present!
    const builtCell = resumed.worldCell(LOGOS_PRISON_CELL)!;
    expect(builtCell.slot).toBe(136);
    expect(builtCell.key).toBe(16);
    expect(resumed.hasDoorKey((builtCell.key >> 1) + 0x1d)).toBe(true);
  });

  test('2b. Instant Prison ($6EDE): RED TAPE (126) bypasses both flag $0B and flag $0C and removes 8:$32 even if reordered', () => {
    const s = idleSession();
    s.giveObject(126); // RED TAPE
    s.giveObject(213); // INSTANT PRISON
    // Reorder structureDamage so `8:$32` is no longer entry 0; completion must still remove `8:$32`.
    s.prependDamageEntry(27, 0x34);
    s.switchToBody('LOGOS');
    s.setFlags({ [FLAG_LAND_TITLE]: false, [FLAG_PLANNING_PERMISSION]: false });
    // Regression: empty/suppressed `8:$32` must report exterior `regionFlags` (`0xc000`), not indoor `0x8000`,
    // so a real on-foot Drop without synthetic `regionFlags` overrides is never refused with NO ROOM.
    expect(s.teleportToCell(2, 3)).toEqual({ kind: 'moved' });
    frames(s, 2);
    expect(
      (s.snapshot.tourcraft!.owners['candidate']!['regionFlags']! & 0x40_00) !==
        0
    ).toBe(true);
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    drainIdle(s, 150);
    s.bringToHead(213);
    s.press('drop');
    const msgs = collectMessages(s, 60);
    expect(msgs.some(m => m.includes('BUILDERS AT WORK'))).toBe(true);
    expect(s.snapshot.tourcraft!.instantPrisonTimer).toBe(0);
    expect(s.worldCell(LOGOS_PRISON_CELL)!.slot).toBe(136);
    expect(s.snapshot.tourcraft!.structureDamage).toEqual([
      { cell: 0x34, door: 0, group: 27, level: 0, word: 0 }
    ]);
  });

  test('3. Exchequer deputisation (Script $9F with P C BIL REPORT 188 -> flag $18) & P C BIL HQ keys 31+32 -> Take PCB SEATED (218, Script $73)', () => {
    const s = idleSession();
    s.giveObject(188); // P C BIL REPORT ("Mr Hoover's portfolio")
    s.setCash('000010000000'); // 10M IGC for 6M back-tax fall-through
    expect(narrativeOf(s).flags[FLAG_DEPUTISED]).toBe(false);

    // Script $9F at ERIS EXCHEQUER DISTRICT A (18:$11 Floor 4).
    s.startScript(0x9f);
    const exchMsgs = drainIdle(s, 400);
    expect(exchMsgs.some(m => m.includes('MR HOOVERS PORTFOLIO'))).toBe(true);
    expect(exchMsgs.some(m => m.includes('HEREBY DEPUTISE YOU'))).toBe(true);
    expect(narrativeOf(s).flags[FLAG_DEPUTISED]).toBe(true);

    // Verify P C BIL HQ keys 31 + 32 and Take PCB SEATED (218 -> Script $73).
    s.giveObject(31);
    s.giveObject(32);
    expect(s.hasDoorKey(31)).toBe(true); // key 4 -> slot 31 (outer Floor 10 door)
    expect(s.hasDoorKey(32)).toBe(true); // key 6 -> slot 32 (inner Floor 10 door)

    s.target(218);
    s.press('take');
    const bilMsgs = drainIdle(s, 300);
    expect(bilMsgs.some(m => m.includes('PUT ME DOWN'))).toBe(true);
    expect(s.snapshot.tourcraft!.carry.stack).toContain(218);
  });

  test('4a. Script $78 silent return when Bil (218) is NOT in LOGOS 8:$32 Floor 0 Region 1', () => {
    const s = idleSession();
    s.switchToBody('LOGOS');
    s.placeBilInPrison(false);
    s.setFlags({
      [FLAG_DEPUTISED]: true,
      [FLAG_TAX_SWINDLE]: false,
      [FLAG_WON]: false
    });

    s.triggerLocation(LOGOS_PRISON_CELL, 0, 3);
    const msgs = drainIdle(s, 80);
    expect(msgs).toEqual([]);
    expect(narrativeOf(s).flags[FLAG_WON]).toBe(false);
    expect(narrativeOf(s).flags[FLAG_TAX_SWINDLE]).toBe(false);
  });

  test('4b. Script $78 failure branch (flag $18 == false): authentic flag $16 quirk, 3,000-tick LAWYERS FREE BIL, -12% poll, model_swap_b, Save/Resume', () => {
    const s = idleSession();
    s.switchToBody('LOGOS');
    s.placeBilInPrison(true);
    s.setPoll(50);
    s.setFlags({
      [FLAG_DEPUTISED]: false,
      [FLAG_REGISTERED_CANDIDATE]: true,
      [FLAG_TAX_SWINDLE]: false,
      [FLAG_WON]: false
    });

    s.triggerLocation(LOGOS_PRISON_CELL, 0, 3);
    const immediateMsgs = drainIdle(s, 40)
      .map(m => m.trim())
      .filter(Boolean);
    // Immediate silent return, setting flag $16 = true (authentic ST ROM quirk) and leaving flag $13 = false.
    expect(immediateMsgs).toEqual([]);
    expect(narrativeOf(s).flags[FLAG_WON]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_TAX_SWINDLE]).toBe(false);
    expect(narrativeOf(s).timedTarget).toBe(0x7_5f_e6);

    // Save/Resume mid-wait during the 3,000-tick continuation.
    const resumed = roundTrip(s);
    expect(narrativeOf(resumed).timedTarget).toBe(0x7_5f_e6);

    // Advance 3,000 ticks (~275 foot frames) + continuation playback.
    const laterMsgs = collectMessages(resumed, 480);
    expect(laterMsgs.some(m => m.includes('LAWYERS FREE BIL'))).toBe(true);
    expect(
      laterMsgs.some(m => m.includes('CONDEMNED FOR HAVING NO AUTHORITY'))
    ).toBe(true);
    expect(laterMsgs.some(m => m.includes('POLL UPDATE'))).toBe(true);
    // Poll penalised -12% (50 -> 38).
    expect(pollDecimal(narrativeOf(resumed).poll[0])).toBe(38);
    // $28 model_swap_b: slot 97 -> 316 (BIL'S CHAIR), slot 218 -> null (NULL).
    const chair = resumed.snapshot.tourcraft!.residents.find(
      r => r.slot === 97
    )!;
    const bil = resumed.snapshot.tourcraft!.residents.find(
      r => r.slot === 218
    )!;
    expect(chair.model).toBe(316);
    expect(bil.model).toBeNull();
    expect(narrativeOf(resumed).flags[FLAG_WON]).toBe(true);
    expect(narrativeOf(resumed).flags[FLAG_TAX_SWINDLE]).toBe(false);
  });

  test('4c. Script $78 win branch (flag $18 == true): Hero branch + slot 218 fixed bit 4 set', () => {
    const s = idleSession();
    s.switchToBody('LOGOS');
    s.placeBilInPrison(true);
    s.setFlags({
      [FLAG_DEPUTISED]: true,
      [FLAG_REGISTERED_CANDIDATE]: false,
      [FLAG_TAX_SWINDLE]: false,
      [FLAG_WON]: false
    });

    s.triggerLocation(LOGOS_PRISON_CELL, 0, 3);
    const msgs = drainIdle(s, 400);
    expect(msgs.some(m => m.includes('P C BIL DISCREDITED'))).toBe(true);
    expect(msgs.some(m => m.includes('MASSIVE TAX SWINDLE'))).toBe(true);
    expect(msgs.some(m => m.includes('MERCENARY DECLARED STATE HERO'))).toBe(
      true
    );
    expect(
      msgs.some(m => m.includes('MERCENARY WINS FREEDOM OF GAMMA SYSTEM'))
    ).toBe(true);
    expect(narrativeOf(s).flags[FLAG_WON]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_TAX_SWINDLE]).toBe(true);
    expect(s.snapshot.tourcraft!.dead).toBe(false);
    // $20 object_bit $DA $84 sets fixed bit 4 (0x10) on slot 218 so Bil cannot be taken back out.
    const bil = s.snapshot.tourcraft!.residents.find(r => r.slot === 218)!;
    expect(bil.state & 0x10).toBe(0x10);
  });

  test('4d. Script $78 win branch (flag $18 == true): Candidate-default branch (flag $0A == true)', () => {
    const s = idleSession();
    s.switchToBody('LOGOS');
    s.placeBilInPrison(true);
    s.setFlags({
      [FLAG_DEPUTISED]: true,
      [FLAG_ELECTION_DECLARED]: false,
      [FLAG_REGISTERED_CANDIDATE]: true,
      [FLAG_TAX_SWINDLE]: false,
      [FLAG_WON]: false
    });

    s.triggerLocation(LOGOS_PRISON_CELL, 0, 3);
    const msgs = drainIdle(s, 500);
    expect(msgs.some(m => m.includes('P C BIL DISCREDITED'))).toBe(true);
    expect(msgs.some(m => m.includes("WINS ELECTION ON BIL'S DEFAULT"))).toBe(
      true
    );
    expect(narrativeOf(s).flags[FLAG_WON]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_TAX_SWINDLE]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_REGISTERED_CANDIDATE]).toBe(false);
    expect(narrativeOf(s).flags[FLAG_ELECTION_DECLARED]).toBe(true);
  });

  test('5. End-to-end: open 8:$32 keyed door with DOOR KEY A (37), drop PCB SEATED (218) in Region 1, walk out to Region 3 -> Location Trigger fires Script $78', () => {
    const s = idleSession();
    s.giveObject(126); // RED TAPE (fast build)
    s.giveObject(213); // INSTANT PRISON
    s.giveObject(37); // DOOR KEY A (key 16 -> 8:$32 prison door)
    s.giveObject(218); // PCB SEATED (P C BIL)
    s.switchToBody('LOGOS');
    s.setFlags({
      [FLAG_DEPUTISED]: true,
      [FLAG_REGISTERED_CANDIDATE]: false,
      [FLAG_TAX_SWINDLE]: false,
      [FLAG_WON]: false
    });

    // Build the Instant Prison on 8:$32 so `structure-018dda` (key 16 -> slot 37) is live.
    s.standFor(LOGOS_SITE_X, LOGOS_SITE_Z);
    drainIdle(s, 150);
    s.bringToHead(213);
    s.press('drop');
    collectMessages(s, 65);
    expect(s.worldCell(LOGOS_PRISON_CELL)!.slot).toBe(136);

    // Stand outside the prison door in Region 3 (`z = z0 + 1150`), facing south (`-Z`, heading `0`).
    const originX = 84_965_174;
    const originZ = 173_767_504;
    s.standFor(originX, originZ + 1150, 0);
    frames(s, 4);
    expect(s.snapshot.cell).toBe(LOGOS_PRISON_CELL);
    expect(s.snapshot.region).toBe(3);

    // Walk forward through the keyed door (Region 2) into Region 1 using DOOR KEY A (37).
    s.intent = { ...IDLE, walk: 1 };
    until(s, () => s.snapshot.region === 1, 200);
    s.intent = IDLE;
    expect(s.snapshot.doors.size).toBeGreaterThan(0);

    // Drop PCB SEATED (218) inside Region 1 via the real Drop action.
    s.bringToHead(218);
    s.press('drop');
    frames(s, 6);
    const bil = s.snapshot.tourcraft!.residents.find(r => r.slot === 218)!;
    expect(bil.state & 0x80).toBe(0);
    expect(bil.group).toBe(LOGOS_GROUP);
    expect(bil.cell).toBe(LOGOS_PRISON_CELL);
    expect(bil.body).toBe(0);
    expect(bil.association).toBe(1);

    // Turn north (`+Z`, heading `512`) and walk back out through the doorway into Region 3;
    // the real Location Trigger must automatically fire Script $78!
    s.standFor(s.snapshot.eye[0], s.snapshot.eye[2], 512);
    s.intent = { ...IDLE, walk: 1 };
    until(s, () => s.snapshot.region === 3, 200);
    s.intent = IDLE;

    const msgs = drainIdle(s, 450);
    expect(msgs.some(m => m.includes('P C BIL DISCREDITED'))).toBe(true);
    expect(msgs.some(m => m.includes('MASSIVE TAX SWINDLE'))).toBe(true);
    expect(narrativeOf(s).flags[FLAG_WON]).toBe(true);
    expect(narrativeOf(s).flags[FLAG_TAX_SWINDLE]).toBe(true);
  });
});
