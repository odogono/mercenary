import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  DION_KILL_FLASH,
  PLAYER_PROJECTILE_GROUND_BOUNCE_Y,
  PLAYER_PROJECTILE_HIT_BOX,
  PLAYER_PROJECTILE_LIFESPAN,
  activeEncounterCraftCount,
  activePlayerProjectileCount,
  bodyEntryEncounterRequest,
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
import { FLAG_FLEET_WIPED } from '../src/dion/tourcraftState.ts';
import { press } from './dion-journey.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

const FLAG_ELECTED = 0x09;
const FLAG_CANDIDATE = 0x0a;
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
    const n = this.narrative.state;
    const flags = [...n.flags];
    flags[6] = false;
    this.narrative.state = {
      ...n,
      flags,
      message: { ...n.message, age: 0, busy: false, text: '' },
      pc: null,
      queued: null,
      stack: [],
      timed: null,
      timedTarget: null
    };
    this.state = { ...this.state, narrative: this.narrative.state };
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

const boardEagle = (): FleetTestSession => {
  const s = new FleetTestSession(content);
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

const roundTrip = (s: TourcraftSession): TourcraftSession => {
  const encoded = encodeTourcraftRecord(content, s.captureResume(), 'test');
  const decoded = decodeTourcraftRecord(encoded, content);
  return new TourcraftSession(content, decoded.snapshot);
};

describe('PAN, THALIA, PERSEUS admission and full 90-craft fleet counter (#1201)', () => {
  test('initial pairBytes sums to exactly 90 craft (30 passive + 60 hostile) across all 13 groups', () => {
    const s = new FleetTestSession(content);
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

  test('PAN (80), THALIA (84), and PERSEUS (104) are admitted whole and raise Body-Entry encounter requests', () => {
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
      const s = new FleetTestSession(content);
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
  test('refused on foot and indoors, works in EAGLE 9SE with 3-bolt cap and cooldown 1', () => {
    const onFoot = new FleetTestSession(content);
    onFoot.idleNarrative();
    onFoot.fire(true);
    frames(onFoot, 4);
    expect(
      activePlayerProjectileCount(onFoot.snapshot.tourcraft!.encounter)
    ).toBe(0);

    const s = boardEagle();
    // Hold fire across frames: cooldown 1 fires every 2nd pass up to 3 active bolts (slots 50..52).
    s.fire(true);
    frames(s, 1);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(1);

    // Next pass decrements cooldown to 0 without spawning a 2nd bolt yet.
    frames(s, 1);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(0);

    // 3rd pass spawns bolt 2; 5th pass spawns bolt 3 (all 3 slots active).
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

    // Releasing fire lets all 3 bolts expire within 6 passes.
    s.fire(false);
    frames(s, 7);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      0
    );
  });

  test('Player Projectiles bounce off the ground at Y <= 200 on a Body, but not in space', () => {
    const s = new FleetTestSession(content);
    const enc = s.snapshot.tourcraft!.encounter;
    const downwardBolt: TourcraftEncounter = {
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
      downwardBolt,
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
        ...downwardBolt,
        actors: downwardBolt.actors.map(a =>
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

  test('firing while registered as a candidate (flag $0A) fires one-shot Script $12 (-6% poll)', () => {
    const s = boardEagle();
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
  test('Player Projectile hit destroys craft within $180 box, flashes $AA00, decrements fleet and shows message $31', () => {
    const s = boardEagle();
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

  test('passive-to-hostile promotion (TOLOSA prog 0) and passive-only expiry (ERIS prog 40)', () => {
    const s = new FleetTestSession(content);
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

  test('wiping out the final Battle Craft (1 -> 0) fires Script $81 Hero branch (flag $14 + $16 + model_swap_b)', () => {
    const s = boardEagle();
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

  test('Candidate-default branch (flag $0A = 1): firing runs Script $12 and final kill queues Script $81', () => {
    const s = boardEagle();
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

  test('all 5 un-gated Location Triggers (136, 137, 140, 142, 143) activate their encounter programmes', () => {
    const cases = [
      { cell: 0xa9, group: 18, indoor: false, programme: 40 },
      { cell: 0x39, group: 7, indoor: false, programme: 44 },
      { cell: 0x01, group: 50, indoor: true, programme: 28 },
      { cell: 0xab, group: 2, indoor: false, programme: 24 },
      { cell: 0x44, group: 28, indoor: false, programme: 20 }
    ] as const;

    for (const c of cases) {
      const s = new FleetTestSession(content);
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
});

describe('Save/Resume v17 mid-combat persistence and validation (#1201)', () => {
  test('Save/Resume v17 preserves active Player Projectiles, fireCooldown, and decremented pairBytes', () => {
    expect(TOURCRAFT_SAVE_SCHEMA_VERSION).toBe(17);
    const s = boardEagle();
    s.fire(true);
    frames(s, 1);
    s.fire(false);
    expect(activePlayerProjectileCount(s.snapshot.tourcraft!.encounter)).toBe(
      1
    );
    expect(s.snapshot.tourcraft!.encounter.fireCooldown).toBe(1);

    const resumed = roundTrip(s);
    expect(resumed.snapshot).toEqual(s.snapshot);
    frames(s, 3);
    frames(resumed, 3);
    expect(resumed.snapshot).toEqual(s.snapshot);
  });

  test('Save v17 decoder rejects invalid fireCooldown, projectile state > 6, unsupported programme, and schema v16', () => {
    const s = boardEagle();
    const valid = encodeTourcraftRecord(content, s.captureResume(), 'test');

    const badSchema = JSON.parse(valid) as Record<string, unknown>;
    badSchema['schemaVersion'] = 16;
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
  });
});
