import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import {
  DION_DEBRIS_PASSES,
  debrisColour,
  debrisParticleOffsets,
  startDebris,
  stepDebris
} from '../src/dion/debris.ts';
import { emptyMessage } from '../src/dion/message.ts';
import {
  freshSound,
  requestSound,
  soundRegisterChanges,
  tickSound
} from '../src/dion/sound.ts';
import { createDionChip } from '../src/dion/soundChip.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  DION_KILL_FLASH,
  FLEET_TOTAL,
  PLAYER_PROJECTILE_GROUND_BOUNCE_Y,
  PLAYER_PROJECTILE_HIT_BOX,
  PLAYER_PROJECTILE_LIFESPAN,
  activeEncounterCraftCount,
  activePlayerProjectileCount,
  bodyEntryEncounterRequest,
  clearEncounter,
  destroyEncounterCraft,
  encounterTail,
  fleetRemaining,
  launchPlayerProjectile,
  type TourcraftEncounter
} from '../src/dion/tourcraftEncounter.ts';
import {
  pollDecimal,
  type TourcraftScriptState
} from '../src/dion/tourcraftNarrative.ts';
import {
  TOURCRAFT_SAVE_SCHEMA_VERSION,
  decodeTourcraftRecord,
  encodeTourcraftRecord
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  FLAG_CANDIDATE,
  FLAG_FLEET_WIPED
} from '../src/dion/tourcraftState.ts';
import { blendPlacements } from '../src/enhanced/interpolation.ts';
import { press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const FLAG_ELECTED = 0x09;
const FLAG_WON = 0x16;

class FleetTestSession extends TourcraftSession {
  protected override admissionFlags(): number {
    return 0x40_00;
  }
  setNarrative(patch: {
    readonly flags?: readonly [number, boolean][];
    readonly name?: string;
    readonly poll?: readonly [number, number];
  }): void {
    const n = this.narrative.state;
    const flags = [...n.flags];
    for (const [bit, value] of patch.flags ?? []) {
      flags[bit] = value;
    }
    this.narrative.state = {
      ...n,
      flags,
      ...(patch.name === undefined ? {} : { name: patch.name }),
      ...(patch.poll === undefined ? {} : { poll: patch.poll })
    };
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  idleNarrative(): void {
    for (
      let i = 0;
      i < 600 && (this.narrative.state.flags[6] || this.hasTimedContinuation);
      i++
    ) {
      frames(this, 1);
      this.deliverEvents(() => true);
      this.drainSound();
    }
    expect(this.narrative.state.flags[6]).toBe(false);
  }
  setEncounter(mutate: (enc: TourcraftEncounter) => TourcraftEncounter): void {
    const tc = this.state.tourcraft!;
    this.state = {
      ...this.state,
      tourcraft: { ...tc, encounter: mutate(tc.encounter) }
    };
  }
  triggerSurface(group: number, cell: number): void {
    const row = this.promoted.locationTriggers
      .get(group)
      ?.find(r => r.cell === cell && r.region === 255);
    if (!row) {
      throw new Error(`No surface trigger at ${group}:${cell.toString(16)}`);
    }
    this.narrative.start(row.script);
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  triggerIndoor(group: number, cell: number, floor: number): void {
    const row = this.promoted.locationTriggers
      .get(group)
      ?.find(r => r.cell === cell && r.floor === floor && r.region !== 255);
    if (!row) {
      throw new Error(
        `No indoor trigger at ${group}:${cell.toString(16)} F${floor}`
      );
    }
    this.narrative.start(row.script);
    this.state = { ...this.state, narrative: this.narrative.state };
  }
  target(slot: number): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 0, slot }
    };
  }
  startScript(id: number): boolean {
    const started = this.narrative.start(id);
    this.state = { ...this.state, narrative: this.narrative.state };
    return started;
  }
  enterIndoorRegion(): void {
    this.state = { ...this.state, region: 1 };
  }
}

const frames = (s: TourcraftSession, count = 1): void => {
  for (let i = 0; i < count; i += 1) {
    const step = s.snapshot.tourcraft?.flight?.pilot === 'eagle' ? 0.08 : 0.22;
    s.advance(step);
  }
};

const collectMessages = (s: TourcraftSession, count: number): string[] => {
  const seen: string[] = [];
  let lastSerial = s.snapshot.narrative.message.serial;
  for (let i = 0; i < count; i += 1) {
    frames(s, 1);
    const msg = s.snapshot.narrative.message;
    if (msg.serial !== lastSerial && msg.text.length > 0) {
      seen.push(msg.text);
      lastSerial = msg.serial;
    }
  }
  return seen;
};

const boardEagle = async (): Promise<FleetTestSession> => {
  const s = await FleetTestSession.create(content);
  frames(s, 1);
  s.idleNarrative();
  s.target(181);
  press(s, 'take');
  frames(s, 1);
  s.target(3);
  press(s, 'board');
  frames(s, 1);
  expect(s.snapshot.tourcraft!.flight?.pilot).toBe('eagle');
  expect(s.snapshot.tourcraft!.flight?.mode).not.toBe('foot');
  return s;
};

const roundTrip = async (s: TourcraftSession): Promise<TourcraftSession> => {
  const encoded = encodeTourcraftRecord(content, s.captureResume(), 'test');
  const decoded = decodeTourcraftRecord(encoded, content);
  return TourcraftSession.create(content, decoded.snapshot);
};

describe('PAN, THALIA, PERSEUS admission and full 90-craft fleet counter (#1201)', () => {
  test('initial pairBytes sums to exactly 90 craft (30 passive + 60 hostile) across all 13 groups', async () => {
    const s = await FleetTestSession.create(content);
    const pairs = s.snapshot.tourcraft!.encounter.pairBytes;
    expect(pairs.length).toBeGreaterThanOrEqual(52);
    expect(fleetRemaining(pairs)).toBe(90);
    let passive = 0;
    let hostile = 0;
    for (let i = 0; i < 52; i += 4) {
      passive += pairs[i]!;
      hostile += pairs[i + 2]!;
    }
    expect(passive).toBe(30);
    expect(hostile).toBe(60);
  });

  test('PAN (80), THALIA (84), and PERSEUS (104) are admitted whole and raise Body-Entry encounter requests', async () => {
    const cases = [
      {
        bodyOffset: 80,
        expectedCount: 5,
        expectedName: 'PAN',
        expectedProgramme: 4,
        expectedReq: 0xff_fb,
        expectedType: 0xfe,
        residents: [149, 172, 195]
      },
      {
        bodyOffset: 84,
        expectedCount: 8,
        expectedName: 'THALIA',
        expectedProgramme: 8,
        expectedReq: 0xff_f7,
        expectedType: 0xfd,
        residents: [173]
      },
      {
        bodyOffset: 104,
        expectedCount: 12,
        expectedName: 'PERSEUS',
        expectedProgramme: 12,
        expectedReq: 0xff_f3,
        expectedType: 0xfe,
        residents: [45, 161, 191]
      }
    ] as const;

    for (const c of cases) {
      expect(bodyEntryEncounterRequest(c.bodyOffset)).toBe(c.expectedReq);
      const s = await FleetTestSession.create(content);
      frames(s, 1);
      s.idleNarrative();
      const outcome = s.switchToBody(c.expectedName);
      expect(outcome).toEqual({ body: c.expectedName, kind: 'switched' });
      expect(s.snapshot.tourcraft!.encounter.request).toBe(c.expectedReq);
      frames(s, 2);
      const enc = s.snapshot.tourcraft!.encounter;
      expect(enc.programme).toBe(c.expectedProgramme);
      expect(enc.request).toBe(c.expectedType);
      expect(enc.pairBytes[c.expectedProgramme + 2]).toBe(c.expectedCount);
      for (const slot of c.residents) {
        const resident = s.snapshot.tourcraft!.residents.find(
          r => r.slot === slot
        );
        expect(resident?.bodyOffset).toBe(c.bodyOffset);
      }
    }
  });
});

describe('Player Projectile firing, stepping, bounce and Script $12 (#1201)', () => {
  test('refused on foot and indoors, works in EAGLE 9SE and tourcraft with 3-projectile cap and cooldown 1', async () => {
    // 1. On foot (outdoors) refuses firing.
    const onFoot = await FleetTestSession.create(content);
    onFoot.idleNarrative();
    onFoot.fire(true);
    frames(onFoot, 4);
    expect(
      activePlayerProjectileCount(onFoot.snapshot.tourcraft!.encounter)
    ).toBe(0);

    // 2. Indoors (`!aboard && region > 0`) refuses firing even when `fire(true)` is held.
    const indoor = await FleetTestSession.create(content);
    indoor.idleNarrative();
    indoor.enterIndoorRegion();
    indoor.fire(true);
    frames(indoor, 4);
    expect(
      activePlayerProjectileCount(indoor.snapshot.tourcraft!.encounter)
    ).toBe(0);

    // 3. Piloting the tourcraft (`pilot === 'tourcraft'`, `mode !== 'foot'`) can fire.
    const tourcraft = await FleetTestSession.create(content);
    frames(tourcraft, 1);
    tourcraft.idleNarrative();
    tourcraft.target(13);
    press(tourcraft, 'board');
    frames(tourcraft, 1);
    expect(tourcraft.snapshot.tourcraft?.flight?.pilot).toBe('tourcraft');
    expect(tourcraft.snapshot.tourcraft?.flight?.mode).not.toBe('foot');
    tourcraft.fire(true);
    frames(tourcraft, 1);
    expect(
      activePlayerProjectileCount(tourcraft.snapshot.tourcraft!.encounter)
    ).toBe(1);
    tourcraft.fire(false);

    // 4. Piloting EAGLE 9SE: cooldown 1 fires every 2nd pass up to 3 active Player Projectiles (slots 50..52).
    const s = await boardEagle();
    s.fire(true);
    frames(s, 1);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(1);

    // Next pass decrements cooldown to 0 without spawning a 2nd Player Projectile yet.
    frames(s, 1);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(0);

    // 3rd pass spawns Player Projectile 2; 5th pass spawns Player Projectile 3 (all 3 slots active).
    frames(s, 1);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      2
    );
    frames(s, 2);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      3
    );

    // Both Authentic and Enhanced renderers plan active Player Projectiles without error.
    expect(() => s.planFrame()).not.toThrow();
    expect(() => s.enhancedScene()).not.toThrow();

    // Releasing fire lets all 3 Player Projectiles expire within 6 passes.
    s.fire(false);
    frames(s, 7);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      0
    );
  });

  test('Player Projectiles bounce off the ground at Y <= 200 on a Body, but not in space', async () => {
    const s = await FleetTestSession.create(content);
    const enc = s.snapshot.tourcraft!.encounter;
    const downwardProjectile: TourcraftEncounter = {
      ...enc,
      actors: enc.actors.map(a =>
        a.slot === 50
          ? {
              ...a,
              bodyOffset: 60,
              incrementX: 0,
              incrementY: -100 >>> 0,
              incrementZ: 0,
              state: PLAYER_PROJECTILE_LIFESPAN,
              x: 1000,
              y: PLAYER_PROJECTILE_GROUND_BOUNCE_Y + 20,
              z: 1000
            }
          : a
      )
    };
    const surfaceStep = encounterTail(
      content,
      downwardProjectile,
      [1000, 500, 1000],
      0,
      0,
      60,
      3,
      false
    );
    const bounced = surfaceStep.encounter.actors.find(a => a.slot === 50)!;
    expect(bounced.y).toBe(PLAYER_PROJECTILE_GROUND_BOUNCE_Y + 1);
    expect(bounced.incrementY | 0).toBe(100);

    const spaceStep = encounterTail(
      content,
      {
        ...downwardProjectile,
        actors: downwardProjectile.actors.map(a =>
          a.slot === 50 ? { ...a, bodyOffset: 65_535 } : a
        )
      },
      [1000, 500, 1000],
      0,
      0,
      65_535,
      0,
      true
    );
    const unbounced = spaceStep.encounter.actors.find(a => a.slot === 50)!;
    expect(unbounced.y).toBe(PLAYER_PROJECTILE_GROUND_BOUNCE_Y - 80);
    expect(unbounced.incrementY | 0).toBe(-100);
  });

  test('firing while registered as a candidate (flag $0A) fires one-shot Script $12 (-6% poll)', async () => {
    const s = await boardEagle();
    s.setNarrative({
      flags: [[FLAG_CANDIDATE, true]],
      name: 'MERCENARY ',
      poll: [0x27, 0x73]
    });
    const beforePoll = pollDecimal(
      (s.snapshot.narrative as TourcraftScriptState).poll[0]
    );
    s.fire(true);
    const msgs = collectMessages(s, 140);
    s.fire(false);
    expect(msgs).toContain('NEWSFLASH - GUN CRAZY CANDIDATE');
    expect(msgs).toContain('RELIABLE SOURCES REPORT MERCENARY IN SHOOT-OUT');
    const afterPoll = pollDecimal(
      (s.snapshot.narrative as TourcraftScriptState).poll[0]
    );
    expect(afterPoll).toBe(beforePoll - 6);
  });
});

describe('Hit detection, passive-to-hostile promotion, passive-only expiry and Script $81 (#1201)', () => {
  test('Player Projectile hit destroys craft within $180 box, flashes $AA00, decrements fleet and shows message $31', async () => {
    const s = await boardEagle();
    const eye = s.snapshot.tourcraft!.flight!.craft;
    // Place an active hostile ATTACK SHIP directly in front of the player at hit distance.
    s.setEncounter(enc => ({
      ...enc,
      actors: enc.actors.map(a =>
        a.slot === 56
          ? {
              ...a,
              bodyOffset: s.snapshot.location,
              incrementX: 0,
              incrementY: 0,
              incrementZ: 0,
              state: 0x80_10,
              x: eye.x,
              y: eye.y,
              z: (eye.z + 900) >>> 0
            }
          : a
      ),
      programme: 16,
      request: 0xfe,
      spawnBudget: 5,
      timer: 0xff_ff
    }));

    // Seed a Player Projectile moving straight into slot 56.
    s.setEncounter(enc => ({
      ...enc,
      actors: enc.actors.map(a =>
        a.slot === 50
          ? {
              ...a,
              bodyOffset: s.snapshot.location,
              incrementX: 0,
              incrementY: 0,
              incrementZ: 900,
              state: PLAYER_PROJECTILE_LIFESPAN,
              x: eye.x,
              y: eye.y,
              z: eye.z
            }
          : a
      )
    }));

    frames(s, 1);
    const enc = s.snapshot.tourcraft!.encounter;
    expect(fleetRemaining(enc.pairBytes)).toBe(89);
    expect(enc.pairBytes[18]).toBe(4);
    // `$AA00` is written on kill and shifted left by `screenFlash` VBL ticks during the frame.
    expect(s.snapshot.tourcraft!.screenFlash).toBe(
      (DION_KILL_FLASH << 1) & 0xff_ff
    );
    expect(s.snapshot.narrative.message.text).toBe(
      'ENEMY SHIP DESTROYED    -    89 LEFT'
    );
    expect(enc.actors.find(a => a.slot === 50)!.state).toBe(0);
  });

  test('passive-to-hostile promotion (TOLOSA prog 0) and passive-only expiry (ERIS prog 40)', async () => {
    const s = await FleetTestSession.create(content);
    const base = s.snapshot.tourcraft!.encounter;
    // TOLOSA prog 0: 1 passive OBSERVER left -> destroying it promotes immediately to hostile $FF (7 craft).
    const tolosaPairs = [...base.pairBytes];
    tolosaPairs[0] = 1;
    const tolosaEnc: TourcraftEncounter = {
      ...base,
      actors: base.actors.map(a =>
        a.slot === 56 ? { ...a, bodyOffset: 100, state: 0x80_10 } : a
      ),
      pairBytes: tolosaPairs,
      programme: 0,
      request: 1,
      spawnBudget: 1,
      timer: 1000
    };
    const promoted = destroyEncounterCraft(tolosaEnc, 56);
    expect(promoted.pairBytes[0]).toBe(0);
    expect(promoted.request).toBe(0xff);
    expect(promoted.spawnBudget & 0xff).toBe(7);

    // ERIS prog 40: 1 passive OBSERVER left, 0 hostile craft -> destroying it sets budget 0,
    // and timer expiry clears request to 0 without spawning any hostile craft.
    const erisPairs = [...base.pairBytes];
    erisPairs[40] = 1;
    expect(erisPairs[42]).toBe(0);
    const erisEnc: TourcraftEncounter = {
      ...base,
      actors: base.actors.map(a =>
        a.slot === 56 ? { ...a, bodyOffset: 44, state: 0x80_10 } : a
      ),
      pairBytes: erisPairs,
      programme: 40,
      request: 1,
      spawnBudget: 1,
      timer: 1
    };
    const afterLastPassive = destroyEncounterCraft(erisEnc, 56);
    expect(afterLastPassive.pairBytes[40]).toBe(0);
    expect(afterLastPassive.spawnBudget & 0xff).toBe(0);
    const expired = encounterTail(
      content,
      afterLastPassive,
      [0, 500, 0],
      0,
      0,
      44,
      18,
      false
    );
    expect(expired.encounter.request).toBe(0);
    expect(activeEncounterCraftCount(expired.encounter)).toBe(0);
  });

  test('wiping out the final Battle Craft (1 -> 0) fires Script $81 Hero branch (flag $14 + $16 + model_swap_b)', async () => {
    const s = await boardEagle();
    const eye = s.snapshot.tourcraft!.flight!.craft;
    s.setEncounter(enc => {
      const pairs = [...enc.pairBytes];
      for (let i = 0; i < 52; i += 2) {
        pairs[i] = 0;
      }
      pairs[18] = 1; // Only 1 hostile craft left in programme 16.
      return {
        ...enc,
        actors: enc.actors.map(a =>
          a.slot === 56
            ? {
                ...a,
                bodyOffset: s.snapshot.location,
                incrementX: 0,
                incrementY: 0,
                incrementZ: 0,
                state: 0x80_10,
                x: eye.x,
                y: eye.y,
                z: (eye.z + PLAYER_PROJECTILE_HIT_BOX) >>> 0
              }
            : a.slot === 50
              ? {
                  ...a,
                  bodyOffset: s.snapshot.location,
                  incrementX: 0,
                  incrementY: 0,
                  incrementZ: 0,
                  state: PLAYER_PROJECTILE_LIFESPAN,
                  x: eye.x,
                  y: eye.y,
                  z: (eye.z + PLAYER_PROJECTILE_HIT_BOX) >>> 0
                }
              : a
        ),
        pairBytes: pairs,
        programme: 16,
        request: 0xfe,
        spawnBudget: 1,
        timer: 0xff_ff
      };
    });

    const msgs = collectMessages(s, 800);
    expect(fleetRemaining(s.snapshot.tourcraft!.encounter.pairBytes)).toBe(0);
    expect(msgs).toContain('ENEMY SHIP DESTROYED    -    0 LEFT');
    expect(msgs).toContain("NEWSFLASH - BIL'S BATTLERS BLASTED");
    expect(msgs.indexOf('ENEMY SHIP DESTROYED    -    0 LEFT')).toBeLessThan(
      msgs.indexOf("NEWSFLASH - BIL'S BATTLERS BLASTED")
    );
    expect(msgs).toContain('BATTLE CRAFT FLEET TOTALLY WIPED OUT');
    expect(msgs).toContain("MERCENARY DESTROYS P C BIL'S POWER BASE");
    expect(msgs).toContain('P C BIL FLEES AS CREDITORS MOVE IN');
    expect(msgs).toContain('MERCENARY DECLARED STATE HERO');
    expect(msgs).toContain('MERCENARY WINS FREEDOM OF GAMMA SYSTEM');
    expect(s.snapshot.narrative.flags[FLAG_FLEET_WIPED]).toBe(true);
    expect(s.snapshot.narrative.flags[FLAG_WON]).toBe(true);
    expect(s.snapshot.tourcraft!.dead).toBe(false);
    // `$28 model_swap_b`: slot 97 -> BIL'S CHAIR (316), slot 218 -> NULL (0).
    expect(
      s.snapshot.tourcraft!.residents.find(r => r.slot === 97)?.model
    ).toBe(316);
    expect(
      s.snapshot.tourcraft!.residents.find(r => r.slot === 218)?.model
    ).toBeNull();
  });

  test('Candidate-default branch (flag $0A = 1): firing runs Script $12 and final kill queues Script $81', async () => {
    const s = await boardEagle();
    s.setNarrative({
      flags: [[FLAG_CANDIDATE, true]],
      name: 'MERCENARY ',
      poll: [0x27, 0x73]
    });
    const eye = s.snapshot.tourcraft!.flight!.craft;
    // Place the last hostile craft right at player eye so firing hits on the very same pass.
    s.setEncounter(enc => {
      const pairs = [...enc.pairBytes];
      for (let i = 0; i < 52; i += 2) {
        pairs[i] = 0;
      }
      pairs[18] = 1;
      return {
        ...enc,
        actors: enc.actors.map(a =>
          a.slot === 56
            ? {
                ...a,
                bodyOffset: s.snapshot.location,
                incrementX: 0,
                incrementY: 0,
                incrementZ: 0,
                state: 0x80_10,
                x: eye.x,
                y: eye.y,
                z: eye.z
              }
            : a
        ),
        pairBytes: pairs,
        programme: 16,
        request: 0xfe,
        spawnBudget: 1,
        timer: 0xff_ff
      };
    });

    // Launch via real launcher and step until both Script $12 and queued Script $81 finish.
    const launched = launchPlayerProjectile(
      content,
      s.snapshot.tourcraft!.encounter,
      {
        body: s.snapshot.location,
        canFire: true,
        eye: [eye.x, eye.y, eye.z],
        firing: true,
        group: 3,
        pitch: eye.trig.pitch,
        speed: eye.speed,
        yaw: eye.trig.yaw
      }
    );
    expect(launched.fired).toBe(true);
    // Align target craft with the launched bolt's first-step position.
    const bolt = launched.encounter.actors.find(a => a.slot === 50)!;
    s.setEncounter(enc => ({
      ...enc,
      actors: enc.actors.map(a =>
        a.slot === 56
          ? {
              ...a,
              x: (bolt.x + bolt.incrementX) >>> 0,
              y: (bolt.y + bolt.incrementY) >>> 0,
              z: (bolt.z + bolt.incrementZ) >>> 0
            }
          : a
      )
    }));

    s.fire(true);
    frames(s, 1);
    s.fire(false);
    const msgs = [
      s.snapshot.narrative.message.text,
      ...collectMessages(s, 1400)
    ];
    expect(msgs).toContain('NEWSFLASH - GUN CRAZY CANDIDATE');
    expect(msgs).toContain("NEWSFLASH - BIL'S BATTLERS BLASTED");
    expect(msgs).toContain("MERCENARY WINS ELECTION ON BIL'S DEFAULT");
    expect(msgs).toContain('MESSAGE RECEIVED FROM EX PRESIDENT MARGARET:');
    expect(s.snapshot.narrative.flags[FLAG_CANDIDATE]).toBe(false);
    expect(s.snapshot.narrative.flags[FLAG_ELECTED]).toBe(true);
    expect(s.snapshot.narrative.flags[FLAG_FLEET_WIPED]).toBe(true);
    expect(s.snapshot.narrative.flags[FLAG_WON]).toBe(true);
    expect(s.snapshot.tourcraft!.dead).toBe(false);
  });

  test('all 5 un-gated Location Triggers (136, 137, 140, 142, 143) activate their encounter programmes', async () => {
    const cases = [
      { cell: 0xa9, group: 18, indoor: false, programme: 40 },
      { cell: 0x39, group: 7, indoor: false, programme: 44 },
      { cell: 0x01, group: 50, indoor: true, programme: 28 },
      { cell: 0xab, group: 2, indoor: false, programme: 24 },
      { cell: 0x44, group: 28, indoor: false, programme: 20 }
    ] as const;

    for (const c of cases) {
      const s = await FleetTestSession.create(content);
      s.idleNarrative();
      if (c.indoor) {
        s.triggerIndoor(c.group, c.cell, 0);
      } else {
        s.triggerSurface(c.group, c.cell);
      }
      frames(s, 20);
      expect(s.snapshot.tourcraft!.encounter.programme).toBe(c.programme);
    }
  });

  test('mine-site Script $79 arms programme 16 without setting flag $16, and space launch preserves pairBytes on re-trigger', async () => {
    const s = await FleetTestSession.create(content);
    s.idleNarrative();
    expect(fleetRemaining(s.snapshot.tourcraft!.encounter.pairBytes)).toBe(
      FLEET_TOTAL
    );

    const runUntilProg16 = (maxFrames = 600): void => {
      for (let i = 0; i < maxFrames; i += 1) {
        frames(s, 1);
        if (
          s.snapshot.tourcraft!.encounter.programme === 16 &&
          s.snapshot.tourcraft!.encounter.request === 0xfe
        ) {
          return;
        }
      }
    };

    // Mine site 1 sets flag $19 (no pursuit yet); mine sites 2..5 fire Script $79's pursuit
    // branch, arming prog 16 (5 hostile craft) while leaving universal win flag $16 clear.
    expect(s.startScript(0x79)).toBeTrue();
    frames(s, 300);
    expect(s.snapshot.narrative.flags[0x19]).toBeTrue();
    expect(s.snapshot.tourcraft!.encounter.request).toBe(0);
    expect(s.snapshot.narrative.flags[FLAG_WON]).toBeFalse();

    s.idleNarrative();
    expect(s.startScript(0x79)).toBeTrue();
    runUntilProg16();
    expect(s.snapshot.narrative.flags[FLAG_WON]).toBeFalse();
    expect(s.snapshot.tourcraft!.encounter.programme).toBe(16);
    expect(s.snapshot.tourcraft!.encounter.request).toBe(0xfe);
    expect(s.snapshot.tourcraft!.encounter.pairBytes[18]).toBe(5);

    // Destroy one craft from prog 16, then simulate space launch clearing `$6FF48` (`request = 0`).
    s.setEncounter(enc => {
      const withCraft: TourcraftEncounter = {
        ...enc,
        actors: enc.actors.map(a =>
          a.slot === 56 ? { ...a, bodyOffset: 0x10, state: 20 } : a
        )
      };
      return clearEncounter(destroyEncounterCraft(withCraft, 56));
    });
    expect(s.snapshot.tourcraft!.encounter.request).toBe(0);
    expect(s.snapshot.tourcraft!.encounter.pairBytes[18]).toBe(4);
    expect(fleetRemaining(s.snapshot.tourcraft!.encounter.pairBytes)).toBe(
      FLEET_TOTAL - 1
    );

    // Re-triggering prog 16 (mine site 3) re-arms `$6FF48` with the preserved count (4, not 5).
    s.idleNarrative();
    expect(s.startScript(0x79)).toBeTrue();
    runUntilProg16();
    expect(s.snapshot.tourcraft!.encounter.programme).toBe(16);
    expect(s.snapshot.tourcraft!.encounter.request).toBe(0xfe);
    expect(s.snapshot.tourcraft!.encounter.pairBytes[18]).toBe(4);
  });

  test('Player Projectile hit clears an active encounter craft slot even when request === 0', async () => {
    const s = await FleetTestSession.create(content);
    const enc = s.snapshot.tourcraft!.encounter;
    const staleCraft: TourcraftEncounter = {
      ...enc,
      actors: enc.actors.map(a => {
        if (a.slot === 50) {
          return {
            ...a,
            bodyOffset: 60,
            incrementX: 0,
            incrementY: 0,
            incrementZ: 0,
            state: PLAYER_PROJECTILE_LIFESPAN,
            x: 2000,
            y: 500,
            z: 2000
          };
        }
        if (a.slot === 56) {
          return {
            ...a,
            bodyOffset: 60,
            state: 20,
            x: 2000,
            y: 500,
            z: 2000
          };
        }
        return a;
      }),
      request: 0
    };
    const stepped = encounterTail(
      content,
      staleCraft,
      [1000, 500, 1000],
      0,
      0,
      60,
      3,
      false
    );
    expect(stepped.kills).toBe(1);
    expect(stepped.encounter.actors.find(a => a.slot === 56)!.state).toBe(0);
    expect(stepped.encounter.actors.find(a => a.slot === 50)!.state).toBe(0);
  });
});

describe('Save/Resume v18 mid-combat persistence and validation (#1201, #1224)', () => {
  test('Save/Resume v18 preserves active Player Projectiles, fireCooldown, debris burst, shot flag, and pairBytes', async () => {
    expect(TOURCRAFT_SAVE_SCHEMA_VERSION).toBe(24);
    const s = await boardEagle();
    s.fire(true);
    frames(s, 1);
    s.fire(false);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(1);

    const resumed = await roundTrip(s);
    expect(resumed.snapshot).toEqual(s.snapshot);
    frames(s, 3);
    frames(resumed, 3);
    expect(resumed.snapshot).toEqual(s.snapshot);
  });

  test('Save v18 decoder rejects invalid fireCooldown, projectile state > 6, unsupported programme, invalid debris/shot, and schema v17', async () => {
    const s = await boardEagle();
    const valid = encodeTourcraftRecord(content, s.captureResume(), 'test');

    const badSchema = JSON.parse(valid) as Record<string, unknown>;
    badSchema['schemaVersion'] = 17;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badSchema), content)
    ).toThrow(/Incompatible prototype Save/);

    const badCooldown = JSON.parse(valid) as {
      snapshot: {
        snapshot: { tourcraft: { encounter: Record<string, unknown> } };
      };
    };
    badCooldown.snapshot.snapshot.tourcraft.encounter['fireCooldown'] = 2;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badCooldown), content)
    ).toThrow(/fireCooldown/);

    const badBolt = JSON.parse(valid) as {
      snapshot: {
        snapshot: {
          tourcraft: {
            encounter: { actors: Record<string, unknown>[] };
          };
        };
      };
    };
    badBolt.snapshot.snapshot.tourcraft.encounter.actors[0]!['state'] = 7;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badBolt), content)
    ).toThrow(/Invalid player projectile state/);

    const badProg = JSON.parse(valid) as {
      snapshot: {
        snapshot: { tourcraft: { encounter: Record<string, unknown> } };
      };
    };
    badProg.snapshot.snapshot.tourcraft.encounter['programme'] = 52;
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badProg), content)
    ).toThrow(/programme/);

    const badDebrisZero = JSON.parse(valid) as {
      snapshot: { snapshot: { tourcraft: Record<string, unknown> } };
    };
    badDebrisZero.snapshot.snapshot.tourcraft['debris'] = {
      body: 60,
      passes: 0,
      x: 1000,
      y: 500,
      z: 1000
    };
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badDebrisZero), content)
    ).toThrow(/debris\.passes/);

    const badDebrisOver = JSON.parse(valid) as {
      snapshot: { snapshot: { tourcraft: Record<string, unknown> } };
    };
    badDebrisOver.snapshot.snapshot.tourcraft['debris'] = {
      body: 60,
      passes: DION_DEBRIS_PASSES + 1,
      x: 1000,
      y: 500,
      z: 1000
    };
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badDebrisOver), content)
    ).toThrow(/debris\.passes/);

    const badDebrisBody = JSON.parse(valid) as {
      snapshot: { snapshot: { tourcraft: Record<string, unknown> } };
    };
    badDebrisBody.snapshot.snapshot.tourcraft['debris'] = {
      body: 999,
      passes: 10,
      x: 1000,
      y: 500,
      z: 1000
    };
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badDebrisBody), content)
    ).toThrow(/debris\.body/);

    const badShotFlag = JSON.parse(valid) as {
      snapshot: { snapshot: { sound: Record<string, unknown> } };
    };
    badShotFlag.snapshot.snapshot.sound['shot'] = 'yes';
    expect(() =>
      decodeTourcraftRecord(JSON.stringify(badShotFlag), content)
    ).toThrow(/sound\.shot/);
  });
});

describe('Authentic combat sound ($4CA40) and explosion debris burst ($4CF6E) (#1224)', () => {
  test('$4CA40 shot sound writes authentic channel-B noise decay registers and re-triggers R13', () => {
    const message = emptyMessage();
    const writes: (readonly [number, number])[] = [];
    const requested = requestSound(freshSound(), 'shot');
    expect(requested.shot).toBe(true);
    expect(requested.keyClick).toBe(false);

    const played = tickSound(content.legacy.sound, requested, 0, message, {
      onWrite: (r, v) => writes.push([r, v]),
      speed: 0xff_00_10_00
    });
    expect(played.shot).toBe(false);
    expect(played.clickAge).toBe(0);
    // `$4CA40`: envelope period $0F00, noise period $1F, noise B on / tone B off, level $1F, shape 9.
    expect(played.registers[11]).toBe(0x00);
    expect(played.registers[12]).toBe(0x0f);
    expect(played.registers[6]).toBe(0x1f);
    expect(played.registers[7]! & 0x12).toBe(0x02);
    expect(played.registers[9]).toBe(0x1f);
    expect(played.registers[13]).toBe(0x09);
    expect(writes).toEqual([
      [11, 0x00],
      [12, 0x0f],
      [6, 0x1f],
      [7, played.mixer],
      [9, 0x1f],
      [13, 0x09]
    ]);

    // A second shot re-emits R13=9 even when the register value is unchanged.
    const secondReq = requestSound(played, 'shot');
    const secondPlayed = tickSound(content.legacy.sound, secondReq, 0, message);
    expect(soundRegisterChanges(secondReq, secondPlayed)).toContainEqual([
      13, 9
    ]);

    // Audio chip respects the $0F00 envelope duration (~0.49s): active at clickAge 0, silent at 255.
    const chip = createDionChip(48_000);
    chip.reset({ kind: 'reset', state: played });
    expect(Math.max(...chip.chip.render(960).map(Math.abs))).toBeGreaterThan(0);
    chip.reset({ kind: 'reset', state: { ...played, clickAge: 255 } });
    expect(Math.max(...chip.chip.render(960).map(Math.abs))).toBe(0);
  });

  test('firing in EAGLE requests $4CA40 shot sound (priority 3) instead of key_click', async () => {
    const s = await boardEagle();
    s.fire(true);
    frames(s, 1);
    s.fire(false);
    // Firing arms `$4CA40` (`sound.shot === true`) with priority 3, replacing any key_click.
    expect(s.snapshot.sound.shot).toBe(true);
    expect(s.snapshot.sound.keyClick).toBe(false);
    expect(s.snapshot.tourcraft!.devices.priority).toBe(3);

    // Next VBL tick executes `$4CA40` on the PSG.
    s.advance(0.02);
    expect(s.snapshot.sound.shot).toBe(false);
    expect(s.snapshot.sound.registers[11]).toBe(0x00);
    expect(s.snapshot.sound.registers[12]).toBe(0x0f);
    expect(s.snapshot.sound.registers[6]).toBe(0x1f);
    expect(s.snapshot.sound.registers[7]! & 0x12).toBe(0x02);
    expect(s.snapshot.sound.registers[9]).toBe(0x1f);
    expect(s.snapshot.sound.registers[13]).toBe(0x09);
  });

  test('destroying an encounter craft triggers $4CF6E debris burst, decays over 64 passes, renders in Authentic & Enhanced views, and round-trips through Save v18', async () => {
    const s = await boardEagle();
    const flight = s.snapshot.tourcraft!.flight!;
    const eye: readonly [number, number, number] = [
      flight.craft.x,
      flight.craft.y,
      flight.craft.z
    ];
    // Place an encounter craft directly in front of the player's camera along its forward
    // vector (above ground bounce altitude), with a Player Projectile on top of it so the
    // next pass destroys it in full view.
    const viewYaw = s.snapshot.tourcraft!.owners['view']!['yaw']!;
    const yawRad = (((viewYaw & 1023) + 0.5) * 2 * Math.PI) / 1024;
    const targetPos: readonly [number, number, number] = [
      (eye[0] - Math.round(Math.sin(yawRad) * 2048)) >>> 0,
      Math.max(250, eye[1] + 180),
      (eye[2] - Math.round(Math.cos(yawRad) * 2048)) >>> 0
    ];
    s.setEncounter(enc => ({
      ...enc,
      actors: enc.actors.map(a => {
        if (a.slot === 50) {
          return {
            ...a,
            bodyOffset: s.snapshot.location,
            incrementX: 0,
            incrementY: 0,
            incrementZ: 0,
            state: PLAYER_PROJECTILE_LIFESPAN,
            x: targetPos[0],
            y: targetPos[1],
            z: targetPos[2]
          };
        }
        if (a.slot === 56) {
          return {
            ...a,
            bodyOffset: s.snapshot.location,
            incrementX: 0,
            incrementY: 0,
            incrementZ: 0,
            state: 20,
            x: targetPos[0],
            y: targetPos[1],
            z: targetPos[2]
          };
        }
        return a;
      }),
      request: 0
    }));

    expect(s.snapshot.tourcraft!.debris).toBeNull();
    frames(s, 1);

    // Debris burst started at the destroyed craft's position with 64 passes and $4CA40 kill sound.
    const debris = s.snapshot.tourcraft!.debris;
    expect(debris).toEqual({
      body: s.snapshot.location,
      passes: DION_DEBRIS_PASSES,
      x: targetPos[0],
      y: targetPos[1],
      z: targetPos[2]
    });
    expect(s.snapshot.sound.shot).toBe(true);
    expect(s.snapshot.tourcraft!.devices.priority).toBe(3);

    // Authentic frame emits 'debris' point primitives in the starting white colour ($777).
    const debrisSpec = content.gameplay.debris;
    const authFrame = s.planFrame();
    const debrisPoints = authFrame.description.primitives.filter(
      p => p.source === 'debris'
    );
    expect(debrisPoints.length).toBeGreaterThan(0);
    expect(authFrame.palette).toContain(debrisSpec.colours[0]!);

    // Enhanced scene emits 64 individual 'dion-debris-<i>' shard placements in $777 so
    // `ViewInterpolator`'s `blendPlacements` smoothly interpolates their expansion (ADR 0078).
    const enhanced = s.enhancedScene();
    const debrisShards = enhanced.residents.filter(r =>
      r.id.startsWith('dion-debris-')
    );
    expect(debrisShards).toHaveLength(debrisSpec.particles);
    expect(debrisShards[0]!.faceCount).toBe(1);
    expect(debrisShards[0]!.mesh!.faces[0]!.sourceColour).toBe(
      debrisSpec.colours[0]!
    );

    // Save/Resume v18 preserves active debris burst and identical future decay.
    const resumed = await roundTrip(s);
    expect(resumed.snapshot.tourcraft!.debris).toEqual(debris);

    frames(s, 1);
    frames(resumed, 1);
    expect(s.snapshot.tourcraft!.debris!.passes).toBe(DION_DEBRIS_PASSES - 1);
    expect(resumed.snapshot.tourcraft!.debris).toEqual(
      s.snapshot.tourcraft!.debris
    );

    // Between passes, `blendPlacements` linearly interpolates each shard's world position.
    const enhancedNext = s.enhancedScene();
    const blended = blendPlacements(
      enhanced.residents,
      enhancedNext.residents,
      0.5
    );
    const shard0Before = debrisShards[0]!.position;
    const shard0After = enhancedNext.residents.find(
      r => r.id === 'dion-debris-0'
    )!.position;
    const shard0Mid = blended.find(r => r.id === 'dion-debris-0')!.position;
    expect(shard0Mid.x).toBeCloseTo((shard0Before.x + shard0After.x) / 2, 6);
    expect(shard0Mid.y).toBeCloseTo((shard0Before.y + shard0After.y) / 2, 6);
    expect(shard0Mid.z).toBeCloseTo((shard0Before.z + shard0After.z) / 2, 6);

    // Step remaining 63 passes: debris fades through $4D2D8 and clears to null.
    frames(s, DION_DEBRIS_PASSES - 1);
    expect(s.snapshot.tourcraft!.debris).toBeNull();
    expect(
      s.planFrame().description.primitives.filter(p => p.source === 'debris')
    ).toHaveLength(0);
    expect(
      s.enhancedScene().residents.filter(r => r.id.startsWith('dion-debris-'))
    ).toHaveLength(0);
  });

  test('debris helper colours and deterministic offsets match $4D2D8 ramp', () => {
    const { colours, particles } = content.gameplay.debris;
    expect(colours).toHaveLength(DION_DEBRIS_PASSES);
    expect(particles).toBe(64);
    expect(debrisColour(64, colours)).toBe(0x7_77);
    expect(debrisColour(33, colours)).toBe(0x7_70);
    expect(debrisColour(1, colours)).toBe(0x0_00);

    const start = startDebris(60, [1000, 500, 2000]);
    expect(start.passes).toBe(64);
    const next = stepDebris(start);
    expect(next!.passes).toBe(63);
    expect(stepDebris({ ...start, passes: 1 })).toBeNull();
    expect(stepDebris(null)).toBeNull();

    const offsets1 = debrisParticleOffsets(start, particles);
    const offsets2 = debrisParticleOffsets(next!, particles);
    expect(offsets1).toHaveLength(particles);
    // Step 2 expands linearly to 2x step 1's displacement (zero-G `$6EE6 = 0`).
    expect(offsets2[0]![0]).toBeCloseTo(offsets1[0]![0] * 2, 6);
    expect(offsets2[0]![1]).toBeCloseTo(offsets1[0]![1] * 2, 6);
    expect(offsets2[0]![2]).toBeCloseTo(offsets1[0]![2] * 2, 6);
  });
});
