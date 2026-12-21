import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  HOSTILE_PERMANENT_TIMER,
  activeHostileCraftCount,
  isHostileEncounter
} from '../src/dion/tourcraftEncounter.ts';
import type { TourcraftScriptState } from '../src/dion/tourcraftNarrative.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { DION_EXPLOSIVE_ARMED_MODEL } from '../src/dion/tourcraftState.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

/// DION NORTH (group 27, origin [3316, 1378]) six mine sites and safe drop coordinates
/// within `gap < 256` (`$10 << 4`) of `detail-024bcc`'s scaled extent rectangle.
const MINE_SITES: readonly {
  readonly cell: number;
  readonly dropEye: readonly [number, number, number];
  readonly safeEye: readonly [number, number, number];
}[] = [
  {
    cell: 0x34, // [3320, 1381], origin [32768, 32018], scale [-3, -3]
    dropEye: [3320 * 65_536 + 32_768, 63, 1381 * 65_536 + 31_900],
    safeEye: [3320 * 65_536 + 32_768, 63, 1381 * 65_536 + 36_000]
  },
  {
    cell: 0x53, // [3319, 1383], origin [32768, 33518], scale [3, 3]
    dropEye: [3319 * 65_536 + 32_768, 63, 1383 * 65_536 + 33_600],
    safeEye: [3319 * 65_536 + 32_768, 63, 1383 * 65_536 + 38_000]
  },
  {
    cell: 0x62, // [3318, 1384], origin [32768, 33518], scale [3, 3]
    dropEye: [3318 * 65_536 + 32_768, 63, 1384 * 65_536 + 33_600],
    safeEye: [3318 * 65_536 + 32_768, 63, 1384 * 65_536 + 38_000]
  },
  {
    cell: 0x45, // [3321, 1382], origin [32768, 33518], scale [3, 3]
    dropEye: [3321 * 65_536 + 32_768, 63, 1382 * 65_536 + 33_600],
    safeEye: [3321 * 65_536 + 32_768, 63, 1382 * 65_536 + 38_000]
  },
  {
    cell: 0x46, // [3322, 1382], origin [32768, 33518], scale [3, 3]
    dropEye: [3322 * 65_536 + 32_768, 63, 1382 * 65_536 + 33_600],
    safeEye: [3322 * 65_536 + 32_768, 63, 1382 * 65_536 + 38_000]
  },
  {
    cell: 0x26, // [3322, 1380], origin [32768, 32018], scale [-3, -3]
    dropEye: [3322 * 65_536 + 32_768, 63, 1380 * 65_536 + 31_900],
    safeEye: [3322 * 65_536 + 32_768, 63, 1380 * 65_536 + 36_000]
  }
];

const stepFrames = (session: TourcraftSession, frames: number): string[] => {
  const messages: string[] = [];
  let last = '';
  for (let i = 0; i < frames; i++) {
    session.advance(11 / 50);
    session.drainSound();
    const text = session.snapshot.narrative.message.text.trim();
    if (text && text !== last) {
      messages.push(text);
      last = text;
    }
  }
  return messages;
};

const settledBase = await (async () => {
  const session = await TourcraftSession.create(content);
  for (let i = 0; i < 800; i++) {
    session.advance(11 / 50);
    session.drainSound();
    if (
      session.snapshot.reveal === 0 &&
      !session.snapshot.narrative.flags[6] &&
      !session.snapshot.narrative.message.busy
    ) {
      return session.captureResume();
    }
  }
  throw new Error('opening script did not finish');
})();

const rotateTo = (session: TourcraftSession, slot: number): void => {
  for (let i = 0; i < 20; i++) {
    if (session.snapshot.tourcraft!.carry.stack[0] === slot) {
      return;
    }
    session.press('forward');
    stepFrames(session, 3);
  }
  throw new Error(`slot ${slot} not in carried stack`);
};

const openDetonator = (session: TourcraftSession): void => {
  rotateTo(session, 145);
  session.press('activate');
  stepFrames(session, 8);
};

const createDionSession = async (
  slots: readonly number[]
): Promise<TourcraftSession> => {
  const session = await TourcraftSession.create(
    content,
    structuredClone(settledBase)
  );
  for (const slot of slots) {
    const got = session.takeObject(slot);
    expect(got.kind).toBe('took');
    stepFrames(session, 2);
  }
  expect(session.switchToBody('dion').kind).toBe('switched');
  return session;
};

const placeOnDion = (
  session: TourcraftSession,
  eye: readonly [number, number, number]
): void => {
  (
    session as unknown as {
      placeOnFoot: (
        eye: readonly [number, number, number],
        floor?: number,
        region?: number
      ) => void;
    }
  ).placeOnFoot(eye);
};

const armDropAndDetonate = (
  session: TourcraftSession,
  explosiveSlot: number,
  site: (typeof MINE_SITES)[number],
  charge = 4,
  stayClose = false
): string[] => {
  placeOnDion(session, site.dropEye);
  if (session.snapshot.tourcraft!.head.open?.slot !== 145) {
    openDetonator(session);
  }
  expect(session.keypadDigit(charge)).toBe(true);
  // Set fuse to 5 s (step down to 0 first if needed, then +5)
  while (session.snapshot.tourcraft!.timedDetonator.fuse > 0) {
    session.press('minus');
    stepFrames(session, 1);
  }
  session.press('plus');
  stepFrames(session, 1);
  expect(session.snapshot.tourcraft!.timedDetonator.fuse).toBe(5);
  rotateTo(session, explosiveSlot);
  session.press('star');
  stepFrames(session, 1);
  expect(session.snapshot.tourcraft!.timedDetonator.armed).toBe(true);
  expect(session.snapshot.tourcraft!.carry.label).toBe('EXPLOSIVE-ARMED!');
  session.press('drop');
  stepFrames(session, 2);
  expect(session.snapshot.tourcraft!.timedDetonator.regionBlast).toBe(true);
  if (!stayClose) {
    placeOnDion(session, site.safeEye);
  }
  // Advance past 5-second fuse + detonation pass + newsflash scripts
  return stepFrames(session, 60);
};

describe('Mercenary III endgame (#1173)', () => {
  test('Timed Detonator: charge, fuse, clean single-slot arm/disarm, panel readout, and reusability', async () => {
    const session = await createDionSession([145, 75, 76]);
    openDetonator(session);
    expect(session.snapshot.tourcraft!.head.open?.slot).toBe(145);

    // Charge 0..9 and fuse +/- 5 s clamped to 0..595
    expect(session.keypadDigit(4)).toBe(true);
    session.press('minus');
    stepFrames(session, 1);
    expect(session.snapshot.tourcraft!.timedDetonator.fuse).toBe(0);
    session.press('plus');
    stepFrames(session, 1);
    session.press('plus');
    stepFrames(session, 1);
    expect(session.snapshot.tourcraft!.timedDetonator).toMatchObject({
      armed: false,
      charge: 4,
      fuse: 10
    });

    // Panel renders ` 4 0.10 ` on centre box
    const panel = session.panelView();
    expect(panel.centre.kind).toBe('panel');
    if (panel.centre.kind === 'panel') {
      expect(panel.centre.item?.name).toBe(' 4 0.10 ');
    }

    // `*` on non-EXPLOSIVE head (slot 145) shows system string $0D
    rotateTo(session, 145);
    session.press('star');
    stepFrames(session, 2);
    expect(session.snapshot.narrative.message.text.trim()).toBe(
      'SELECT EXPLOSIVE IN INVENTORY WINDOW TO ARM'
    );
    expect(session.snapshot.tourcraft!.timedDetonator.armed).toBe(false);

    // `*` on slot 75 arms cleanly without corrupting slot 76 (`move.l` bug avoided)
    rotateTo(session, 75);
    session.press('star');
    stepFrames(session, 1);
    expect(session.snapshot.tourcraft!.timedDetonator.armed).toBe(true);
    expect(session.snapshot.tourcraft!.timedDetonator.slot).toBe(75);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 75)?.model
    ).toBe(257);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 76)?.model
    ).toBe(76);
    expect(session.snapshot.tourcraft!.carry.label).toBe('EXPLOSIVE-ARMED!');

    // Keypad digits and +/- ignored while armed
    expect(session.keypadDigit(9)).toBe(false);
    session.press('plus');
    stepFrames(session, 1);
    expect(session.snapshot.tourcraft!.timedDetonator.charge).toBe(4);

    // `*` on slot 75 disarms cleanly back to model 75
    session.press('star');
    stepFrames(session, 1);
    expect(session.snapshot.tourcraft!.timedDetonator.armed).toBe(false);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 75)?.model
    ).toBe(75);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 76)?.model
    ).toBe(76);
  });

  test('Carried detonation kills player with $22 then $21', async () => {
    const session = await createDionSession([145, 75]);
    placeOnDion(session, MINE_SITES[0]!.safeEye);
    openDetonator(session);
    expect(session.keypadDigit(4)).toBe(true);
    session.press('plus');
    stepFrames(session, 1);
    rotateTo(session, 75);
    session.press('star');
    stepFrames(session, 1);
    // Keep holding slot 75 through countdown
    const msgs = stepFrames(session, 80);
    expect(session.snapshot.tourcraft!.dead).toBe(true);
    expect(session.snapshot.tourcraft!.timedDetonator.armed).toBe(false);
    expect(session.snapshot.tourcraft!.timedDetonator.fuse).toBe(1);
    expect(session.snapshot.tourcraft!.carry.stack).not.toContain(75);
    expect(msgs.some(m => m.includes("OOPS! - YOU'VE BLOWN YOURSELF UP"))).toBe(
      true
    );
    expect(
      msgs.some(m =>
        m.includes("YOU'RE A BIT DEAD - TO QUIT OR LOAD PRESS HELP")
      )
    ).toBe(true);
  });

  test('Too-close dropped detonation kills player with $23 while still destroying mine site', async () => {
    const session = await createDionSession([145, 75]);
    const msgs = armDropAndDetonate(session, 75, MINE_SITES[0]!, 4, true);
    expect(session.snapshot.tourcraft!.dead).toBe(true);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(5);
    expect(
      msgs.some(m => m.includes("YOU WERE TOO CLOSE - YOU'VE BEEN BLOWN UP"))
    ).toBe(true);
  });

  test('Mine site 1 destruction: immediate scene removal, deduplication, and Script $79 without pursuit', async () => {
    const session = await createDionSession([145, 75, 76]);
    // Verify initial $57DA entry 0 is 8:$32 and mine site 1 structure is present
    expect(session.snapshot.tourcraft!.structureDamage).toEqual([
      { cell: 0x32, door: 0, group: 8, level: 0, word: 0 }
    ]);
    placeOnDion(session, MINE_SITES[0]!.dropEye);
    const [worldBefore] = session.frameInputs();
    expect(
      worldBefore.cells.find(c => c.cell === 0x34)?.structure
    ).toBeGreaterThan(0);

    const msgs = armDropAndDetonate(session, 75, MINE_SITES[0]!, 4, false);
    expect(session.snapshot.tourcraft!.dead).toBe(false);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(5);
    expect(session.snapshot.narrative.flags[0x19]).toBe(true);
    expect(activeHostileCraftCount(session.snapshot.tourcraft!.encounter)).toBe(
      0
    );
    expect(
      msgs.some(m => m.includes('NEWSFLASH - EXPLOSION REPORTED DION NORTH'))
    ).toBe(true);

    // Structure removed immediately from scene, ground remains
    const [worldAfter] = session.frameInputs();
    const cellAfter = worldAfter.cells.find(c => c.cell === 0x34)!;
    expect(cellAfter.structure).toBe(0);
    expect(cellAfter.ground.address).toBeGreaterThan(0);

    // Deduplication: blasting the same cell 27:$34 again does not decrement mineSitesRemaining
    armDropAndDetonate(session, 76, MINE_SITES[0]!, 4, false);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(5);
  });

  test("2nd mine site triggers Bil's hostile pursuit, incoming shots/SHIELD, space-launch clear, and re-trigger on 3rd site", async () => {
    const session = await createDionSession([145, 75, 76, 77, 193]);
    // Destroy site 1 (sets flag $19, no pursuit)
    armDropAndDetonate(session, 75, MINE_SITES[0]!, 4, false);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(5);
    expect(activeHostileCraftCount(session.snapshot.tourcraft!.encounter)).toBe(
      0
    );

    // Destroy site 2 -> Bil's hostile pursuit!
    const msgs2 = armDropAndDetonate(session, 76, MINE_SITES[1]!, 4, false);
    stepFrames(session, 3);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(4);
    expect(msgs2.some(m => m.includes("BIL'S EQUIPMENT UNDER SIEGE!"))).toBe(
      true
    );
    const enc = session.snapshot.tourcraft!.encounter;
    expect(enc.programme).toBe(16);
    expect(enc.request).toBe(0x00_fe);
    expect(enc.timer).toBe(HOSTILE_PERMANENT_TIMER);
    expect(activeHostileCraftCount(enc)).toBe(2);
    expect(enc.spawnBudget).toBe(3);

    // Save/Resume round-trip mid-pursuit preserves detonator, damage, mineSitesRemaining & hostile encounter
    const encoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    const restored = await TourcraftSession.create(
      content,
      decodeTourcraftRecord(encoded, content).snapshot
    );
    expect(restored.snapshot.tourcraft!.mineSitesRemaining).toBe(4);
    expect(
      activeHostileCraftCount(restored.snapshot.tourcraft!.encounter)
    ).toBe(2);
    const [restoredWorld] = restored.frameInputs();
    expect(restoredWorld.cells.find(c => c.cell === 0x34)?.structure).toBe(0);
    expect(restoredWorld.cells.find(c => c.cell === 0x53)?.structure).toBe(0);

    // Incoming hostile shot hit with SHIELD (slot 193) decrements shieldCharges 5 -> 4
    while (restored.snapshot.narrative.message.busy) {
      stepFrames(restored, 2);
    }
    const hitResume = structuredClone(restored.captureResume());
    const shot53 = hitResume.snapshot.tourcraft!.encounter.actors.find(
      a => a.slot === 53
    )!;
    const [px, py, pz] = hitResume.snapshot.eye;
    Object.assign(shot53, {
      bodyOffset: 16,
      group: 27,
      incrementX: 0,
      incrementY: 0,
      incrementZ: 0,
      state: 10,
      x: px,
      y: py,
      z: pz
    });
    const shieldSession = await TourcraftSession.create(content, hitResume);
    // Incoming shot in slot 53 is included in both drawn residents and frame-state poses for interpolation
    const [shotWorld, shotFrameState] = shieldSession.frameInputs();
    const drawnShot = shotWorld.residents.find(r => r.slot === 53);
    expect(drawnShot?.model).toBe(53);
    expect(shotFrameState.residents?.has(53)).toBe(true);
    const shieldMsgs = stepFrames(shieldSession, 3);
    expect(shieldSession.snapshot.tourcraft!.shieldCharges).toBe(4);
    expect(shieldSession.snapshot.tourcraft!.dead).toBe(false);
    expect(
      shieldMsgs.some(m =>
        m.includes("YOU'VE BEEN ZAPPED   -   4 SHIELDS LEFT")
      )
    ).toBe(true);

    // Incoming hostile shot without SHIELD kills player with $30 and clears $6FF48 <- 0 only
    // (surviving craft in slots 56..57 are not despawned by $511A8)
    const noShieldResume = {
      ...hitResume,
      snapshot: {
        ...hitResume.snapshot,
        tourcraft: {
          ...hitResume.snapshot.tourcraft!,
          shieldCharges: 0
        }
      }
    };
    const lethalSession = await TourcraftSession.create(
      content,
      noShieldResume
    );
    const lethalMsgs = stepFrames(lethalSession, 3);
    expect(lethalSession.snapshot.tourcraft!.dead).toBe(true);
    expect(lethalSession.snapshot.tourcraft!.encounter.request).toBe(0);
    expect(
      lethalSession.snapshot
        .tourcraft!.encounter.actors.filter(a => a.slot === 56 || a.slot === 57)
        .every(a => a.state !== 0)
    ).toBe(true);
    expect(lethalMsgs.some(m => m.includes("YOU'VE BEEN ZAPPED"))).toBe(true);

    // Real space-launch hook ($56B66 -> $511A8 via EAGLE airborne launch) clears active pursuit
    // and clears isHostileEncounter while preserving $6E62 and flag $19; site 3 re-triggers
    expect(restored.takeObject(181).kind).toBe('took');
    stepFrames(restored, 2);
    const eagleResume = structuredClone(restored.captureResume());
    const eagleSlot = eagleResume.snapshot.tourcraft!.residents.find(
      r => r.slot === 3
    )!;
    const [ex, , ez] = eagleResume.snapshot.eye;
    Object.assign(eagleSlot, {
      association: 0,
      body: 0,
      bodyOffset: 16,
      cell: eagleResume.snapshot.cell,
      group: 27,
      position: [ex, 0, ez]
    });
    const eagleSession = await TourcraftSession.create(content, {
      ...eagleResume,
      snapshot: {
        ...eagleResume.snapshot,
        candidate: { distance: 0, exponent: 0, slot: 3 },
        tourcraft: {
          ...eagleResume.snapshot.tourcraft!,
          owners: {
            ...eagleResume.snapshot.tourcraft!.owners,
            candidate: {
              ...eagleResume.snapshot.tourcraft!.owners['candidate'],
              regionFlags: 0x40_00
            }
          }
        }
      }
    });
    eagleSession.press('board');
    stepFrames(eagleSession, 2);
    expect(eagleSession.snapshot.tourcraft!.flight?.pilot).toBe('eagle');
    expect(eagleSession.snapshot.tourcraft!.flight?.mode).toBe('surface');
    expect(
      activeHostileCraftCount(eagleSession.snapshot.tourcraft!.encounter)
    ).toBe(2);
    eagleSession.throttleKey(11);
    eagleSession.intent = { ...IDLE, pitch: 1 };
    for (let i = 0; i < 10; i++) {
      eagleSession.advance(4 / 50);
      eagleSession.drainSound();
    }
    eagleSession.intent = IDLE;
    eagleSession.launchCraft();
    for (
      let i = 0;
      i < 1000 && eagleSession.snapshot.tourcraft!.flight?.mode !== 'space';
      i++
    ) {
      eagleSession.advance(4 / 50);
      eagleSession.drainSound();
    }
    expect(eagleSession.snapshot.tourcraft!.flight?.mode).toBe('space');
    expect(eagleSession.snapshot.location).toBe(65_535);
    const spaceEnc = eagleSession.snapshot.tourcraft!.encounter;
    expect(spaceEnc.request).toBe(0);
    expect(activeHostileCraftCount(spaceEnc)).toBe(0);
    expect(isHostileEncounter(spaceEnc)).toBe(false);
    // $6E62 pair bytes (count = 5, request = $FE) and flag $19 survive space launch
    expect(spaceEnc.pairBytes[18]).toBe(5);
    expect(spaceEnc.pairBytes[19]).toBe(0xfe);
    expect(eagleSession.snapshot.narrative.flags[0x19]).toBe(true);

    // Returning to DION and destroying site 3 re-triggers Bil's pursuit
    expect(restored.switchToBody('dion').kind).toBe('switched');
    armDropAndDetonate(restored, 77, MINE_SITES[2]!, 4, false);
    stepFrames(restored, 3);
    expect(restored.snapshot.tourcraft!.mineSitesRemaining).toBe(3);
    expect(
      activeHostileCraftCount(restored.snapshot.tourcraft!.encounter)
    ).toBe(2);
  });

  test('6th mine site triggers Blow it up ending (Hero branch), model_swap_b, and flag $16 encounter suppression', async () => {
    // Carry BRIEFCASE (108) for capacity 20 and CLOAKING DEVICE (153) so Bil's craft don't zap us mid-test
    const session = await createDionSession([
      108, 145, 75, 76, 77, 78, 79, 80, 153
    ]);
    for (let i = 0; i < 5; i++) {
      armDropAndDetonate(session, 75 + i, MINE_SITES[i]!, 4, false);
    }
    stepFrames(session, 3);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(1);
    expect(activeHostileCraftCount(session.snapshot.tourcraft!.encounter)).toBe(
      2
    );

    const winMsgs = armDropAndDetonate(session, 80, MINE_SITES[5]!, 4, false);
    const moreMsgs = stepFrames(session, 120);
    const allMsgs = [...winMsgs, ...moreMsgs];

    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(0);
    expect(session.snapshot.tourcraft!.dead).toBe(false);
    expect(session.snapshot.narrative.flags[0x11]).toBe(true); // Blow it up win
    expect(session.snapshot.narrative.flags[0x16]).toBe(true); // Universal win
    // model_swap_b: slot 97 -> 316 (BIL'S CHAIR), slot 218 -> null
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 97)?.model
    ).toBe(316);
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 218)?.model
    ).toBeNull();
    // flag $16 permanently suppresses encounters
    expect(activeHostileCraftCount(session.snapshot.tourcraft!.encounter)).toBe(
      0
    );
    expect(session.snapshot.tourcraft!.encounter.request).toBe(0);
    expect(
      allMsgs.some(m => m.includes("NEWSFLASH - BOMBS BLAST BIL'S PLANS"))
    ).toBe(true);
    expect(
      allMsgs.some(m =>
        m.includes('DION NORTH MINING EQUIPMENT TOTALLY DESTROYED')
      )
    ).toBe(true);
    expect(allMsgs.some(m => m.includes('MERCENARY DECLARED STATE HERO'))).toBe(
      true
    );
    expect(
      allMsgs.some(m => m.includes('MERCENARY WINS FREEDOM OF GAMMA SYSTEM'))
    ).toBe(true);

    // Save/Resume round-trip after win (with model_swap_b + 6 destroyed mine sites)
    const encoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    const restored = await TourcraftSession.create(
      content,
      decodeTourcraftRecord(encoded, content).snapshot
    );
    expect(restored.snapshot.tourcraft!.mineSitesRemaining).toBe(0);
    expect(restored.snapshot.narrative.flags[0x11]).toBe(true);
    expect(restored.snapshot.narrative.flags[0x16]).toBe(true);
    expect(
      restored.snapshot.tourcraft!.residents.find(r => r.slot === 97)?.model
    ).toBe(316);
    expect(
      restored.snapshot.tourcraft!.residents.find(r => r.slot === 218)?.model
    ).toBeNull();
  });

  test('6th mine site Election Default branch (flag $0A) + Script $11 candidate newsflash', async () => {
    const session = await createDionSession([
      108, 145, 75, 76, 77, 78, 79, 80, 153
    ]);
    // Register as election candidate (flag $0A = 10, name "ALEX      ")
    const captured = session.captureResume();
    const n = captured.snapshot.narrative as TourcraftScriptState;
    const flags = [...n.flags];
    flags[0x0a] = true;
    const candidateResume = {
      ...captured,
      snapshot: {
        ...captured.snapshot,
        narrative: {
          ...n,
          flags,
          name: 'ALEX      ',
          nameCursor: 4
        } as TourcraftScriptState
      }
    };
    const candidateSession = await TourcraftSession.create(
      content,
      candidateResume
    );

    // First detonation fires Script $11 (VANDAL CANDIDATE SHOCK HORROR)
    const msgs1 = armDropAndDetonate(
      candidateSession,
      75,
      MINE_SITES[0]!,
      4,
      false
    );
    expect(
      msgs1.some(m => m.includes('NEWSFLASH - VANDAL CANDIDATE SHOCK HORROR'))
    ).toBe(true);
    expect(
      msgs1.some(m => m.includes('BIL REPORTS ALEX IS BOMB BLAST FREAK'))
    ).toBe(true);

    for (let i = 1; i < 5; i++) {
      armDropAndDetonate(candidateSession, 75 + i, MINE_SITES[i]!, 4, false);
    }
    const winMsgs = armDropAndDetonate(
      candidateSession,
      80,
      MINE_SITES[5]!,
      4,
      false
    );
    const moreMsgs = stepFrames(candidateSession, 180);
    const allMsgs = [...winMsgs, ...moreMsgs];

    expect(candidateSession.snapshot.narrative.flags[0x11]).toBe(true);
    expect(candidateSession.snapshot.narrative.flags[0x16]).toBe(true);
    expect(candidateSession.snapshot.narrative.flags[0x0a]).toBe(false);
    expect(candidateSession.snapshot.narrative.flags[0x09]).toBe(true);
    expect(
      allMsgs.some(m => m.includes("ALEX WINS ELECTION ON BIL'S DEFAULT"))
    ).toBe(true);
    expect(
      allMsgs.some(m =>
        m.includes('MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:')
      )
    ).toBe(true);
    expect(
      allMsgs.some(m => m.includes('MY DEAR MERCENARY - CONGRATULATIONS'))
    ).toBe(true);
  });

  test('Keyed-door blast captures blastDoor at Drop and unkeys the door via $5AF26', async () => {
    // Clear keyA (DOOR KEY A / $26) so cell 0x62's door 0x254 is locked before the blast
    const noKeyBase = structuredClone(settledBase);
    const session = await TourcraftSession.create(content, {
      ...noKeyBase,
      snapshot: {
        ...noKeyBase.snapshot,
        narrative: {
          ...noKeyBase.snapshot.narrative,
          keyA: false
        }
      }
    });
    expect(session.takeObject(145).kind).toBe('took');
    stepFrames(session, 2);
    expect(session.takeObject(75).kind).toBe('took');
    stepFrames(session, 2);

    // Stand inside keyed door 0x254's proximity box in METIS cell 0x62 (local 0, 0)
    const [world] = session.frameInputs();
    const cell62 = world.cells.find(c => c.cell === 0x62)!;
    const [gx, gz] = world.opening.groupOrigin;
    const doorEye: readonly [number, number, number] = [
      (gx + cell62.x) * 65_536 + cell62.origin[0],
      63,
      (gz + cell62.z) * 65_536 + cell62.origin[1]
    ];
    placeOnDion(session, doorEye);
    // Without the key, door 0x254 stays shut
    stepFrames(session, 4);
    expect(session.snapshot.doors.get(0x2_54)).toBeUndefined();

    // Arm EXPLOSIVE 75 at charge 3, fuse 5, and drop it in door 0x254's proximity box
    openDetonator(session);
    expect(session.keypadDigit(3)).toBe(true);
    session.press('plus');
    stepFrames(session, 1);
    rotateTo(session, 75);
    session.press('star');
    stepFrames(session, 1);
    session.press('drop');
    stepFrames(session, 2);

    const capturedDoor = session.snapshot.tourcraft!.timedDetonator.door;
    expect(capturedDoor).not.toBeNull();
    expect(capturedDoor!.slot).toBe(0x2_54);
    expect(capturedDoor!.level).toBe(0);
    expect(capturedDoor!.key).toBeGreaterThan(0);
    expect(session.snapshot.tourcraft!.timedDetonator.regionBlast).toBe(false);

    // Move clear of charge-3 blast radius (512 units) and wait for detonation
    placeOnDion(session, [doorEye[0], 63, doorEye[2] + 2000]);
    stepFrames(session, 30);
    expect(session.snapshot.tourcraft!.dead).toBe(false);
    const unkeyEntry = session.snapshot.tourcraft!.structureDamage.find(
      d => (d.word & 0x80_00) !== 0
    );
    expect(unkeyEntry).toEqual({
      cell: 0x62,
      door: 0x2_54 & 0xff,
      group: 3,
      level: 0,
      word: 0x80_00 | (capturedDoor!.key & 0xff)
    });

    // Return to door 0x254's box: the unkeyed door now opens without holding the key
    placeOnDion(session, doorEye);
    stepFrames(session, 4);
    expect(session.snapshot.doors.get(0x2_54)?.openUnits).toBeGreaterThan(0);
  });

  test('Save/Resume preserves mid-countdown detonator, blastPending, dead, shieldCharges, safeGate, and rejects inconsistent saves', async () => {
    // 1. Mid-countdown armed timedDetonator (deadline, regionBlast, door) preserves exact future
    const session = await createDionSession([145, 75, 193]);
    placeOnDion(session, MINE_SITES[0]!.dropEye);
    openDetonator(session);
    expect(session.keypadDigit(4)).toBe(true);
    session.press('plus');
    stepFrames(session, 1);
    rotateTo(session, 75);
    session.press('star');
    stepFrames(session, 1);
    session.press('drop');
    stepFrames(session, 2);
    placeOnDion(session, MINE_SITES[0]!.safeEye);

    const midEncoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    const midRestored = await TourcraftSession.create(
      content,
      decodeTourcraftRecord(midEncoded, content).snapshot
    );
    expect(midRestored.snapshot.tourcraft!.timedDetonator.armed).toBe(true);
    expect(midRestored.snapshot.tourcraft!.timedDetonator.slot).toBe(75);
    expect(midRestored.snapshot.tourcraft!.timedDetonator.regionBlast).toBe(
      true
    );
    expect(midRestored.snapshot.tourcraft!.timedDetonator.deadline).toBe(
      session.snapshot.tourcraft!.timedDetonator.deadline
    );

    // Step both until countdown reaches 0 (blastPending) and verify Save/Resume of blastPending
    while (!session.snapshot.tourcraft!.blastPending) {
      session.advance(1 / 50);
      session.drainSound();
      midRestored.advance(1 / 50);
      midRestored.drainSound();
    }
    expect(midRestored.snapshot.tourcraft!.blastPending).toBe(true);
    const pendingEncoded = encodeTourcraftRecord(
      content,
      midRestored.captureResume(),
      tourcraftWhere(midRestored)
    );
    const pendingRestored = await TourcraftSession.create(
      content,
      decodeTourcraftRecord(pendingEncoded, content).snapshot
    );
    expect(pendingRestored.snapshot.tourcraft!.blastPending).toBe(true);

    // Next frame detonates in both live and restored sessions identically
    stepFrames(session, 3);
    stepFrames(pendingRestored, 3);
    expect(session.snapshot.tourcraft!.mineSitesRemaining).toBe(5);
    expect(pendingRestored.snapshot.tourcraft!.mineSitesRemaining).toBe(5);

    // 2. dead, shieldCharges, safeGate round-trip cleanly
    const stateResume = structuredClone(session.captureResume());
    Object.assign(stateResume.snapshot.tourcraft!, {
      dead: true,
      safeGate: true,
      shieldCharges: 3
    });
    const stateEncoded = encodeTourcraftRecord(
      content,
      stateResume,
      tourcraftWhere(session)
    );
    const stateRestored = await TourcraftSession.create(
      content,
      decodeTourcraftRecord(stateEncoded, content).snapshot
    );
    expect(stateRestored.snapshot.tourcraft!.dead).toBe(true);
    expect(stateRestored.snapshot.tourcraft!.safeGate).toBe(true);
    expect(stateRestored.snapshot.tourcraft!.shieldCharges).toBe(3);

    // 3. Invalid saves are rejected:
    // (a) EXPLOSIVE-ARMED! (model 257) on a slot when detonator is disarmed
    const badModelDisarmed = structuredClone(session.captureResume());
    const exp76 = badModelDisarmed.snapshot.tourcraft!.residents.find(
      r => r.slot === 76
    )!;
    Object.assign(exp76, { model: DION_EXPLOSIVE_ARMED_MODEL });
    await expect(
      TourcraftSession.create(content, badModelDisarmed)
    ).rejects.toThrow('Wrong resident binding');

    // (b) EXPLOSIVE-ARMED! (model 257) on wrong slot while another slot is armed
    const badModelWrongSlot = structuredClone(
      decodeTourcraftRecord(midEncoded, content).snapshot
    );
    const exp76Armed = badModelWrongSlot.snapshot.tourcraft!.residents.find(
      r => r.slot === 76
    )!;
    Object.assign(exp76Armed, { model: DION_EXPLOSIVE_ARMED_MODEL });
    await expect(
      TourcraftSession.create(content, badModelWrongSlot)
    ).rejects.toThrow('Wrong resident binding');

    // (c) mineSitesRemaining disagrees with structureDamage mine-site entries
    const badMineCount = structuredClone(session.captureResume());
    Object.assign(badMineCount.snapshot.tourcraft!, {
      mineSitesRemaining: 6
    });
    await expect(
      TourcraftSession.create(content, badMineCount)
    ).rejects.toThrow(
      'mineSitesRemaining disagrees with structureDamage mine-site entries'
    );
  });
});
