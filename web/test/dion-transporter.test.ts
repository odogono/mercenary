import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { dionControlActions } from '../src/dion/controls.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord
} from '../src/dion/tourcraftSave.ts';
import {
  TourcraftSession,
  tourcraftPanelView
} from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames } from './dion-journey.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

class TransporterSession extends TourcraftSession {
  readonly heard: string[] = [];

  protected override cue(name: string): void {
    this.heard.push(name);
    super.cue(name);
  }

  /// Place the player at `offset` from a resident's position on its Body and Floor,
  /// without setting the entry latch, so the next frame walks into the cube naturally.
  standNearSlot(slot: number, dx: number, dz: number, heading = 0): void {
    const placed = this.placeAtObject(slot);
    expect(placed.kind).toBe('placed');
    const [x, y, z] = this.snapshot.eye;
    this.state = {
      ...this.state,
      eye: [x + dx, y, z + dz],
      heading
    };
    // Advance one idle frame outside the cube so the entry latch clears.
    this.intent = IDLE;
    frames(this, 1);
  }

  relocate(slot: number, bodyOffset: number): void {
    const e = this.state.tourcraft!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        residents: e.residents.map(r =>
          r.slot === slot ? { ...r, bodyOffset } : r
        )
      }
    };
  }
}

const booted = (): TransporterSession => {
  const session = new TransporterSession(content);
  // Advance past the opening frame so console shortcuts and Saves are valid.
  frames(session, 1);
  return session;
};

describe('Mercenary III Transporters (#1055)', () => {
  test('digit hop between METIS (67, Floor 9) and TOLOSA (64, Floor 10) works both ways', () => {
    const session = booted();
    expect(session.placeAtObject(67)).toEqual({
      body: 'METIS',
      kind: 'placed',
      slot: 67
    });
    expect(session.inTransporter).toBe(true);
    expect(session.inLift).toBe(false);
    expect(tourcraftPanelView(session.snapshot, content).location).toBe('VOID');

    session.heard.length = 0;
    expect(session.transporterKey(0)).toEqual({ kind: 'hop', slot: 64 });

    const tolosa = session.snapshot;
    expect(tolosa.location).toBe(100);
    expect(tolosa.tourcraft!.lift.floor).toBe(10);
    expect(tolosa.tourcraft!.flight).toBeNull();
    expect(tolosa.eye[1]).toBe(1500 + 63);
    expect(session.inTransporter).toBe(true);
    expect(tourcraftPanelView(tolosa, content).location).toBe('VOID');
    expect(session.heard).toEqual(['cut', 'transporter']);

    // TOLOSA Body Entry publishes the OBSERVER request ($FFFF), held pending indoors ($5A57E).
    expect(tolosa.tourcraft!.encounter.request).toBe(0xff_ff);
    frames(session, 5);
    expect(session.snapshot.tourcraft!.encounter.request).toBe(0xff_ff);

    // Pressing `3` in slot 64 hops back to METIS Floor 9 and clears the encounter request.
    session.heard.length = 0;
    expect(session.transporterKey(3)).toEqual({ kind: 'hop', slot: 67 });
    const metis = session.snapshot;
    expect(metis.location).toBe(60);
    expect(metis.tourcraft!.lift.floor).toBe(9);
    expect(metis.eye[1]).toBe(1350 + 63);
    expect(metis.tourcraft!.encounter.request).toBe(0);
    expect(session.inTransporter).toBe(true);
    expect(session.heard).toEqual(['cut', 'transporter']);
  });

  test("digit 6 in slot 67 hops to GAEA's TRANSPORTER a (70, Floor 1)", () => {
    const session = booted();
    expect(session.placeAtObject(67)).toEqual({
      body: 'METIS',
      kind: 'placed',
      slot: 67
    });
    session.heard.length = 0;
    expect(session.transporterKey(6)).toEqual({ kind: 'hop', slot: 70 });
    const gaea = session.snapshot;
    expect(gaea.location).toBe(32);
    expect(gaea.tourcraft!.lift.floor).toBe(1);
    expect(gaea.eye[1]).toBe(150 + 63);
    expect(gaea.tourcraft!.encounter.request).toBe(0);
    expect(session.inTransporter).toBe(true);
    expect(session.heard).toEqual(['cut', 'transporter']);
  });

  test("digit 8 in slot 67 hops to DION's TRANSPORTER a (72, Floor 2)", () => {
    const session = booted();
    expect(session.placeAtObject(67)).toEqual({
      body: 'METIS',
      kind: 'placed',
      slot: 67
    });
    session.heard.length = 0;
    expect(session.transporterKey(8)).toEqual({ kind: 'hop', slot: 72 });
    const dion = session.snapshot;
    expect(dion.location).toBe(16);
    expect(dion.tourcraft!.lift.floor).toBe(2);
    expect(dion.eye[1]).toBe(300 + 63);
    expect(dion.tourcraft!.encounter.request).toBe(0);
    expect(session.inTransporter).toBe(true);
    expect(session.heard).toEqual(['cut', 'transporter']);
  });

  test('walking into slot 67 (METIS) ring-hops up to VESTA (68) or down to ERIS (66)', () => {
    const upSession = booted();
    // Heading 0 ($000) walking forwards steps up the ring: 67 → 68 (VESTA, Floor 10).
    upSession.standNearSlot(67, 0, 80, 0);
    expect(upSession.inTransporter).toBe(false);
    upSession.intent = { ...IDLE, walk: 1 };
    for (let i = 0; i < 40 && upSession.snapshot.location === 60; i++) {
      frames(upSession, 1);
    }
    upSession.intent = IDLE;
    const vesta = upSession.snapshot;
    expect(vesta.location).toBe(56);
    expect(vesta.tourcraft!.lift.floor).toBe(10);
    expect(vesta.eye[1]).toBe(3170 + 63);
    expect(vesta.tourcraft!.encounter.request).toBe(0);
    expect(upSession.inTransporter).toBe(true);

    // Staying in the cube does not re-fire while the entry latch is held.
    frames(upSession, 3);
    expect(upSession.snapshot.location).toBe(56);

    const downSession = booted();
    // Heading 512 ($200) walking forwards steps down the ring: 67 → 66 (ERIS, Floor 1).
    downSession.standNearSlot(67, 0, -80, 512);
    downSession.intent = { ...IDLE, walk: 1 };
    for (let i = 0; i < 40 && downSession.snapshot.location === 60; i++) {
      frames(downSession, 1);
    }
    downSession.intent = IDLE;
    const eris = downSession.snapshot;
    expect(eris.location).toBe(44);
    expect(eris.tourcraft!.lift.floor).toBe(1);
    expect(eris.eye[1]).toBe(150 + 63);
    expect(eris.tourcraft!.encounter.request).toBe(0);
  });

  test('digit 1 and ring hop from TOLOSA reach admitted BACCHUS (slot 65), and unadmitted Bodies refuse at the port boundary', () => {
    const session = booted();
    expect(session.placeAtObject(67).kind).toBe('placed');
    session.drainNotes();

    // All ten Transporters (64..73) are now on admitted Bodies; digit `1` hops to BACCHUS (slot 65).
    expect(session.transporterKey(1)).toEqual({ kind: 'hop', slot: 65 });
    expect(session.snapshot.location).toBe(92);

    // Relocate slot 65 to an unadmitted non-DIALIS, non-VOID Body to verify port-boundary
    // refusal: digit `1` stays in slot 67, logs a console note, and does not raise in-game
    // string 20.
    const DIALIS_OFFSET = 0;
    const VOID_OFFSET = 120;
    const admitted = new Set(
      content.promotion.bodyPlacements.map(b => b.offset)
    );
    const unadmitted = content.system.bodies.find(
      b =>
        b.offset !== DIALIS_OFFSET &&
        b.offset !== VOID_OFFSET &&
        !admitted.has(b.offset)
    );
    expect(unadmitted).toBeDefined();
    expect(session.placeAtObject(67).kind).toBe('placed');
    session.relocate(65, unadmitted!.offset);
    session.drainNotes();
    expect(session.transporterKey(1)).toEqual({ kind: 'refused' });
    expect(session.snapshot.location).toBe(60);
    expect(session.snapshot.narrative.message.text).not.toContain(
      'TRANSPORTER NOT AVAILABLE'
    );
    expect(session.drainNotes()).toContain(
      `transporter 1 (${unadmitted!.name} is not admitted)`
    );

    // Ring hop from slot 64 (TOLOSA) stepping up targets slot 65 (relocated to unadmitted Body):
    // stays in slot 64 with latch held, logs the note, and still accepts a digit hop back to 67.
    session.standNearSlot(64, 0, 80, 0);
    session.drainNotes();
    session.intent = { ...IDLE, walk: 1 };
    let notes: readonly string[] = [];
    for (let i = 0; i < 40 && notes.length === 0; i++) {
      frames(session, 1);
      notes = session.drainNotes();
    }
    session.intent = IDLE;
    expect(session.snapshot.location).toBe(100);
    expect(session.inTransporter).toBe(true);
    expect(notes).toContain(
      `transporter 1 (${unadmitted!.name} is not admitted)`
    );
    // Latch stays held across idle frames (no loop), and digit `3` still hops to METIS.
    frames(session, 3);
    expect(session.drainNotes()).toEqual([]);
    expect(session.transporterKey(3)).toEqual({ kind: 'hop', slot: 67 });
    expect(session.snapshot.location).toBe(60);
  });

  test('carrying a Transporter defers VOID at the port boundary and Drop latches -1', () => {
    const session = booted();
    // Powerglove is slot 157 (on ERIS); take it, let the carry label scroll finish, then take 66.
    expect(session.takeObject(157).kind).toBe('took');
    frames(session, 30);
    expect(session.takeObject(66).kind).toBe('took');
    frames(session, 30);

    // Standing in slot 67 (METIS), pressing `2` (slot 66, carried in VOID) refuses at the boundary.
    expect(session.placeAtObject(67).kind).toBe('placed');
    session.drainNotes();
    expect(session.transporterKey(2)).toEqual({ kind: 'refused' });
    expect(session.snapshot.location).toBe(60);
    expect(session.drainNotes()).toContain(
      'transporter 2 (VOID is not admitted)'
    );

    // Walk outside slot 67, drop slot 66 right around the player: Drop sets latch = -1 so
    // the newly dropped Transporter does not fire a ring hop on subsequent frames.
    session.standNearSlot(67, 0, 120, 0);
    session.press('drop');
    frames(session, 5);
    expect(session.snapshot.location).toBe(60);
    expect(session.inTransporter).toBe(true);
  });

  test('Save and Session Resume round-trip both sides of the METIS ↔ TOLOSA hop', () => {
    const session = booted();
    expect(session.placeAtObject(67).kind).toBe('placed');
    expect(session.transporterKey(0)).toEqual({ kind: 'hop', slot: 64 });

    // Save immediately after the hop (before the first audio tick) and restore:
    // both live and restored sessions must emit the exact same Channel B setup writes.
    const encodedImmediate = encodeTourcraftRecord(
      content,
      session.captureResume(),
      'tolosa-immediate'
    );
    const restoredImmediate = new TransporterSession(
      content,
      decodeTourcraftRecord(encodedImmediate, content).snapshot
    );
    session.drainSound();
    restoredImmediate.drainSound();
    session.advance(0.02);
    restoredImmediate.advance(0.02);
    const liveWrites = session.drainSound();
    const restoredWrites = restoredImmediate.drainSound();
    expect(liveWrites.length).toBeGreaterThan(0);
    expect(restoredWrites).toEqual(liveWrites);
    // Hardware R6 (noise period) stays in 0..31 so Save/Resume succeeds after sound delivery.
    expect(session.snapshot.sound.registers[6]).toBe(0x10);
    const encodedAfterAudio = encodeTourcraftRecord(
      content,
      session.captureResume(),
      'tolosa-after-audio'
    );
    const restoredTolosa = new TransporterSession(
      content,
      decodeTourcraftRecord(encodedAfterAudio, content).snapshot
    );
    expect(restoredTolosa.snapshot.location).toBe(100);
    expect(restoredTolosa.snapshot.tourcraft!.lift.floor).toBe(10);
    expect(restoredTolosa.inTransporter).toBe(true);

    // Restoring inside the cube preserves the entry latch so idle frames do not fire a ring hop.
    frames(restoredTolosa, 3);
    expect(restoredTolosa.snapshot.location).toBe(100);

    // Hop back to METIS Floor 9, advance audio, Save and restore there too.
    expect(restoredTolosa.transporterKey(3)).toEqual({ kind: 'hop', slot: 67 });
    restoredTolosa.advance(0.02);
    const encodedMetis = encodeTourcraftRecord(
      content,
      restoredTolosa.captureResume(),
      'metis-f9'
    );
    const restoredMetis = new TransporterSession(
      content,
      decodeTourcraftRecord(encodedMetis, content).snapshot
    );
    expect(restoredMetis.snapshot.location).toBe(60);
    expect(restoredMetis.snapshot.tourcraft!.lift.floor).toBe(9);
    expect(restoredMetis.inTransporter).toBe(true);
    frames(restoredMetis, 3);
    expect(restoredMetis.snapshot.location).toBe(60);
  });

  test('preserves a pending cube entry from fetch across immediate Save/Restore', () => {
    const live = booted();
    expect(live.fetchObject(67).kind).toBe('fetched');
    const encoded = encodeTourcraftRecord(
      content,
      live.captureResume(),
      'fetched-67'
    );
    const restored = new TransporterSession(
      content,
      decodeTourcraftRecord(encoded, content).snapshot
    );
    frames(live, 1);
    frames(restored, 1);
    expect(live.snapshot.location).toBe(44);
    expect(restored.snapshot.location).toBe(live.snapshot.location);
  });

  test('digit dispatch reads live cube occupancy after floor change or Take', () => {
    const session = booted();
    expect(session.placeAtObject(67).kind).toBe('placed');
    expect(session.inTransporter).toBe(true);

    // Changing Floor immediately clears inTransporter before the next world frame.
    expect(session.changeFloor(8).kind).toBe('moved');
    expect(session.inTransporter).toBe(false);
    expect(session.transporterKey(0)).toEqual({ kind: 'ignored' });
    expect(session.snapshot.location).toBe(60);

    // Taking the Transporter out from around the player also clears inTransporter at once.
    expect(session.takeObject(157).kind).toBe('took');
    frames(session, 30);
    expect(session.placeAtObject(67).kind).toBe('placed');
    expect(session.inTransporter).toBe(true);
    expect(session.takeObject(67).kind).toBe('took');
    expect(session.inTransporter).toBe(false);
    expect(session.transporterKey(0)).toEqual({ kind: 'ignored' });
  });

  test('TOLOSA encounter gate uses bit 15 of region flags ($A000 runs, $0001 holds)', () => {
    const session = booted();
    expect(session.placeAtObject(67).kind).toBe('placed');
    expect(session.transporterKey(0)).toEqual({ kind: 'hop', slot: 64 });
    expect(session.snapshot.tourcraft!.encounter.request).toBe(0xff_ff);

    // Arrival cube on TOLOSA Floor 10 has region flags $0001 (bit 15 clear): stays pending.
    frames(session, 3);
    expect(session.snapshot.tourcraft!.encounter.request).toBe(0xff_ff);

    // Move to TOLOSA HQ Floor 1 lift car (region flags $A000, bit 15 set): consumes $FFFF.
    expect(session.changeFloor(1).kind).toBe('moved');
    // Find the lift car region (flags & 0x2000) on Floor 1 of TOLOSA HQ.
    let liftRegion = 0;
    for (let r = 1; r <= 12; r++) {
      if (session.gotoRegion(r).kind === 'moved' && session.inLift) {
        liftRegion = r;
        break;
      }
    }
    expect(liftRegion).toBeGreaterThan(0);
    frames(session, 2);
    expect(session.snapshot.tourcraft!.encounter.request).toBe(1);
  });

  test('dionControlActions forwards transporterKey when wired', () => {
    const seen: number[] = [];
    const actions = dionControlActions({
      act: () => {},
      extendedControls: () => false,
      passenger: () => false,
      transporterKey: digit => {
        seen.push(digit);
        return true;
      }
    });
    expect(actions.transporterKey!(0)).toBe(true);
    expect(actions.transporterKey!(3)).toBe(true);
    expect(seen).toEqual([0, 3]);
  });
});
