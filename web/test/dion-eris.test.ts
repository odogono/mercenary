import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import { landingPoint } from '../src/craft/space.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

class ErisSession extends TourcraftSession {
  protected override admissionFlags(): number {
    return 0x40_00;
  }
  target(slot: number) {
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
  /// Stand at a raw-unit X/Z with a heading, through the session's own placement.
  standFor(x: number, z: number, heading: number) {
    this.state = { ...this.state, heading };
    (
      this as unknown as {
        placeOnFoot(eye: readonly [number, number, number]): void;
      }
    ).placeOnFoot([x, this.state.eye[1], z]);
  }
  /// Move the airborne craft to a raw-unit X/Z.
  moveCraft(x: number, z: number) {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: { ...e, flight: { ...f, craft: { ...f.craft, x, z } } }
    };
  }
  /// The System state at the original's Body Landing entry `$5A15E` over Eris (#1065),
  /// stopped with hold cleared so the next space frame runs Body Landing through the scan.
  overEris() {
    const e = this.state.tourcraft!,
      f = e.flight!;
    this.state = {
      ...this.state,
      tourcraft: {
        ...e,
        flight: {
          ...f,
          arrival: null,
          craft: {
            ...f.craft,
            speed: 0xff_00_10_00,
            throttle: 0xff_00_10_00
          },
          space: {
            ...f.space,
            hold: 0,
            x: 238_813,
            y: 93,
            z: 719_032
          }
        },
        // Subtract four ticks of Eris's rotation rate (321) so `phases[11]` equals `$1D727C`
        // when the next EAGLE frame runs.
        phases: e.phases.map((p, i) =>
          i === 44 / 4 ? 0x1d_72_7c - 4 * 321 : p
        )
      }
    };
  }
}

const restore = async (s: TourcraftSession) =>
  ErisSession.create(content, s.captureResume());
const owners = (s: TourcraftSession) => s.snapshot.tourcraft!.owners;

/// A New Game past its opening frame, the EAGLE boarded and flown into space.
const inSpace = async () => {
  const s = await ErisSession.create(content);
  s.target(181);
  press(s, 'take');
  s.target(3);
  press(s, 'board');
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  frames(s, 10);
  s.intent = IDLE;
  s.launchCraft();
  for (
    let i = 0;
    i < 1000 && s.snapshot.tourcraft!.flight!.mode !== 'space';
    i++
  ) {
    frames(s);
    s.drainSound();
  }
  return s;
};

test('the shared landing point over Eris is the original’s', () => {
  const eris = content.system.bodies.find(b => b.offset === 44)!;
  const point = landingPoint(
    content.arithmetic,
    { x: 238_813, y: 93, z: 719_032 },
    {
      extent: eris.encodedSize,
      turn: 0,
      x: eris.centre[0],
      y: eris.centre[1],
      z: eris.centre[2]
    },
    0x1d_72_7c
  );
  // docs/research/mercenary-iii-eris-body-landing.md: X/Z `$01CC0000`/`$0F980000`.
  expect([point.x, point.z]).toEqual([0x01_cc_00_00, 0x0f_98_00_00]);
});

test('a manual Body Landing on ERIS publishes the landing point, binds Capital City, and Resumes', async () => {
  const s = await inSpace();
  s.overEris();
  frames(s);
  const f = s.snapshot.tourcraft!.flight!;
  expect(f).toMatchObject({ arrival: null, body: 44, mode: 'surface' });
  // #1075: manual Body Landing publishes the landing point on its own frame, matching
  // the original's loop top at f1043, with priorPose set to the same point.
  expect(s.snapshot.eye).toEqual([30_146_560, 25_165_824, 261_619_712]);
  expect(f.priorPose).toEqual([30_146_560, 25_165_824, 261_619_712]);
  expect(s.snapshot.location).toBe(44);
  expect(owners(s)['location']!['group']).toBe(18);
  expect(owners(s)['craft']!['landBits']).toBe(0xff_ff);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('switching to ERIS stands at the recorded landing; Capital City can be walked and Resumed', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  expect(s.switchToBody('eris')).toEqual({ body: 'ERIS', kind: 'switched' });
  expect(s.snapshot.location).toBe(44);
  expect(owners(s)['location']!['group']).toBe(18);
  // Capital City cell 08-03, E.T.A. HOUSE's street.
  expect(s.teleportToCell(8, 3)).toEqual({ kind: 'moved' });
  const before = s.snapshot.eye;
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 8);
  s.intent = IDLE;
  expect(s.snapshot.eye).not.toEqual(before);
  expect(s.snapshot.location).toBe(44);
  const resumed = await restore(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
  frames(resumed);
  frames(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
});

test('an Eris resident on another island can be taken and dropped, and survives a Save', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  // COMEDY MASK stands outdoors in Velos City: standing there binds group 17.
  expect(s.placeAtObject(137).kind).toBe('placed');
  expect(s.snapshot.location).toBe(44);
  expect(owners(s)['location']!['group']).toBe(17);
  s.target(137);
  press(s, 'take');
  frames(s, 40);
  expect(s.snapshot.tourcraft!.carry.stack).toContain(137);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
  press(s, 'drop');
  frames(s, 3);
  expect(s.snapshot.tourcraft!.carry.stack).not.toContain(137);
  const dropped = s.snapshot.tourcraft!.residents.find(r => r.slot === 137)!;
  expect(dropped).toMatchObject({ association: 0, bodyOffset: 44, group: 17 });
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('a Body switch names every admitted Body and refuses others', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  expect(s.switchToBody('tolosa')).toEqual({
    body: 'TOLOSA',
    kind: 'switched'
  });
  expect(s.switchToBody('Eris')).toEqual({ body: 'ERIS', kind: 'switched' });
  expect(s.switchToBody('metis')).toEqual({ body: 'METIS', kind: 'switched' });
  expect(s.switchToBody('juno').kind).toBe('declined');
});

test('Eris draws in both views on every island, naming no gap', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  s.switchToBody('eris');
  // A resident on each settled island: Capital City, Velos City, Bare Island, Key West
  // and Snow Island (POWERGLOVE 157, indoors there).
  for (const [slot, group] of [
    [5, 18],
    [137, 17],
    [126, 20],
    [134, 21],
    [157, 16]
  ] as const) {
    expect(s.placeAtObject(slot).kind).toBe('placed');
    frames(s);
    expect(owners(s)['location']!['group']).toBe(group);
    const planned = s.planFrame();
    expect(planned.stats.polygons).toBeGreaterThan(0);
    expect(s.enhancedScene().gaps).toEqual([]);
  }
});

test('Body Entry on ERIS installs Capital City’s services where the original placed them', async () => {
  const s = await inSpace();
  s.overEris();
  frames(s);
  const residents = new Map(
    s.snapshot.tourcraft!.residents.map(r => [r.slot, r])
  );
  // restricted/mercenary-iii-1067/notes/service-publisher.md, the f1043 table: the airborne
  // EAGLE is outside Capital City's outer rectangle, so each frame's 16 moves are undone by
  // the reinstall `$571A8` runs.
  for (const [slot, x, y, z, yaw] of [
    [12, 0x00_42_8c_2d, 0, 0x00_81_79_a3, 0],
    [13, 0x00_47_70_f1, 0, 0x00_88_75_57, 126],
    [16, 0x00_49_7f_80, 25, 0x00_88_80_00, 128],
    [17, 0x00_4e_80_00, 25, 0x00_8c_7f_80, 64],
    [21, 0x00_41_80_80, 25, 0x00_82_80_00, 0],
    [27, 0x00_49_80_00, 25, 0x00_89_7f_80, 64]
  ] as const) {
    expect(residents.get(slot)).toMatchObject({
      bodyOffset: 44,
      position: [x, y, z],
      yaw
    });
  }
  expect(residents.get(16)!.model).toBe(319);
  expect(s.snapshot.tourcraft!.buses).toMatchObject({ counter: 35, group: 18 });
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('Eris’s buses drive while the player walks Capital City, and Resume where they were', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  s.switchToBody('eris');
  s.teleportToCell(8, 3);
  const before = s.snapshot.tourcraft!.residents.find(r => r.slot === 16)!;
  frames(s, 20);
  const after = s.snapshot.tourcraft!.residents.find(r => r.slot === 16)!;
  expect(after.position).not.toEqual(before.position);
  expect(after.bodyOffset).toBe(44);
  const resumed = await restore(s);
  expect(resumed.snapshot).toEqual(s.snapshot);
  frames(resumed, 5);
  frames(s, 5);
  expect(resumed.snapshot).toEqual(s.snapshot);
  // Back on METIS, slot 16 is METIS's taxi again, installed by the island bind (#1263).
  s.switchToBody('metis');
  expect(s.snapshot.tourcraft!.buses).toMatchObject({ counter: 35, group: 3 });
  frames(s);
  expect(s.snapshot.tourcraft!.residents.find(r => r.slot === 16)!.model).toBe(
    318
  );
});

test('the EAGLE leaves ERIS for space with Eris’s services frozen, and that Save Resumes', async () => {
  const s = await inSpace();
  s.overEris();
  frames(s);
  const services = s.snapshot.tourcraft!.buses;
  expect(services?.group).toBe(18);
  s.throttleKey(11);
  s.intent = { ...IDLE, pitch: 1 };
  for (let i = 0; i < 2000 && s.snapshot.location !== 65_535; i++) {
    frames(s);
    s.drainSound();
  }
  s.intent = IDLE;
  expect(s.snapshot.location).toBe(65_535);
  // No pass runs in space and nothing rebinds until the next Body entry.
  const frozen = s.snapshot.tourcraft!.buses;
  frames(s, 3);
  expect(s.snapshot.tourcraft!.buses).toEqual(frozen);
  expect(frozen?.group).toBe(18);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('walking never moves the Selected Island, so the workspace and services stay bound (#1291)', async () => {
  const s = await ErisSession.create(content);
  frames(s);
  s.switchToBody('eris');
  s.teleportToCell(8, 3);
  // Just on Capital City's side of the point nearest-island first measures as Snow Island's
  // (origins (64, 128) and (32, 1056) are equidistant at z = 592; the distance is measured
  // from the exact position, not the whole cell, #395).
  const boundary = 592 * 65_536 - 64;
  s.standFor(48 * 65_536, boundary, 512);
  expect(owners(s)['location']!['group']).toBe(18);
  const held = s.snapshot.tourcraft!.selectedIsland;
  // Walking past it on foot: the original runs its classifier `$571A8` only in the aboard
  // draw and on disembark, so nothing on foot searches again.
  s.intent = { ...IDLE, walk: 1 };
  frames(s, 40);
  s.intent = IDLE;
  expect(s.snapshot.eye[2]).toBeGreaterThan(boundary);
  expect(s.snapshot.tourcraft!.selectedIsland).toBe(held);
  expect(owners(s)['location']!['group']).toBe(18);
  expect(s.frameInputs()[0].metisGroup).toBe(18);
  expect(s.snapshot.tourcraft!.buses?.group).toBe(18);
  expect((await restore(s)).snapshot).toEqual(s.snapshot);
});

test('landBits classifies the craft’s pose: sea at the Body Landing, core over Capital City', async () => {
  const s = await inSpace();
  s.overEris();
  frames(s);
  expect(owners(s)['craft']!['landBits']).toBe(0xff_ff);
  s.moveCraft((64 + 8) * 65_536, (128 + 3) * 65_536);
  frames(s);
  expect(owners(s)['craft']!['landBits']).toBe(0);
});
