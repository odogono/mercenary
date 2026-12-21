import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame, type DionFrameWorld } from '../src/dion/frame.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftFlight } from '../src/dion/tourcraftFlight.ts';
import { tourcraftFrameWorld } from '../src/dion/tourcraftFrame.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

/// #1225 (Map 5 Batch 1): offer barren rocky Bodies AURORA (`body-18`, `$48`),
/// JASON (`body-24`, `$60`), and SAPPHIRE (`body-28`, `$70`), share deduplicated
/// `group 0` bare terrain across them and DAMOCLES, and verify the explicit
/// `DIALIS` (`body-00`, `offset === 0`) landing exclusion matching ROM `$53F54`
/// (docs/research/mercenary-iii-remaining-bodies.md).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

const BATCH_1_BODIES = [
  {
    drawList: [0, 29, 17],
    environment: [0x00, 0x16, 0x06, 0x00],
    id: 'body-18',
    land: 0x04_11,
    name: 'AURORA',
    offset: 72,
    origin: [1214, 683] as const
  },
  {
    drawList: [0, 29, 22, 23, 25, 26],
    environment: [0x00, 0x08, 0x04, 0x00],
    id: 'body-24',
    land: 0x04_44,
    name: 'JASON',
    offset: 96,
    origin: [366, 2187] as const
  },
  {
    drawList: [0, 29, 27],
    environment: [0x00, 0x06, 0x02, 0x00],
    id: 'body-28',
    land: 0x02_46,
    name: 'SAPPHIRE',
    offset: 112,
    origin: [3444, 2273] as const
  }
] as const;

class Batch1Session extends TourcraftSession {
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
  /// Reposition an already-in-space EAGLE 9SE at the given System coordinates
  /// with post-launch hold cleared (`$71A2 = 0`), as the Hatari space-approach probes do.
  moveInSpace(x: number, y: number, z: number): void {
    const e = this.state.tourcraft!;
    const f = e.flight!;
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
            x: x >>> 0,
            y: y >>> 0,
            z: z >>> 0
          }
        }
      }
    };
  }
  get world(): DionFrameWorld {
    return this.content.world as DionFrameWorld;
  }
}

/// Launch EAGLE 9SE from METIS into space using real takeoff/launch inputs.
const eagleInSpace = async (): Promise<Batch1Session> => {
  const s = await Batch1Session.create(content);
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
    i += 1
  ) {
    frames(s);
    s.drainSound();
  }
  expect(s.snapshot.location).toBe(65_535);
  return s;
};

const restore = async (s: TourcraftSession) =>
  Batch1Session.create(
    content,
    decodeTourcraftRecord(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s)),
      content
    ).snapshot
  );

describe('Map 5 Batch 1 — AURORA, JASON, SAPPHIRE, shared group 0, and DIALIS guard (#1225)', () => {
  test('shared group 0 workspace has exactly 256 unique (0, cell) entries with zero duplicates', () => {
    const group0 = content.promotion.surfaceCells.filter(c => c.group === 0);
    expect(group0).toHaveLength(256);
    const uniqueCells = new Set(group0.map(c => `${c.group}:${c.cell}`));
    expect(uniqueCells.size).toBe(256);
    expect(group0.map(c => c.cell).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 256 }, (_, i) => i)
    );
  });

  test('AURORA, JASON, and SAPPHIRE are offered with their sky draw lists, environment bytes, and distinct group-0 frame worlds', () => {
    for (const spec of BATCH_1_BODIES) {
      const placement = content.promotion.bodyPlacements.find(
        b => b.offset === spec.offset
      );
      expect(placement).toBeDefined();
      expect(placement!.id).toBe(spec.id);
      expect(placement!.name).toBe(spec.name);
      expect(placement!.islands).toHaveLength(1);
      expect(placement!.islands[0]!.group).toBe(0);
      expect([...placement!.islands[0]!.origin]).toEqual([...spec.origin]);

      const body = content.system.bodies.find(b => b.offset === spec.offset)!;
      expect(body.flags).toEqual([...spec.environment]);
      expect(body.skyNight).toBe(0x00_01);
      expect(body.skyDay).toBe(0x00_01);
      expect(content.system.drawLists.get(spec.offset)).toEqual([
        ...spec.drawList
      ]);

      const world = tourcraftFrameWorld(content, 0, [], spec.offset);
      expect(world.metisGroup).toBe(0);
      expect(world.opening.groupOrigin).toEqual(spec.origin);
      expect(world.framePalette.land).toBe(spec.land);
      expect(world.framePalette.skyDay).toBe(0x00_01);
      expect(world.framePalette.skyNight).toBe(0x00_01);
    }

    // DAMOCLES (`116`) still binds its own distinct group-0 origin and land colour.
    const damoclesWorld = tourcraftFrameWorld(content, 0, [], 116);
    expect(damoclesWorld.opening.groupOrigin).toEqual([3991, 2101]);
  });

  for (const spec of BATCH_1_BODIES) {
    test(`${spec.name} (${spec.id}, offset ${spec.offset}) is landable from space, binds group 0 bare terrain, renders, and survives Save/Resume`, async () => {
      const body = content.system.bodies.find(b => b.offset === spec.offset)!;
      const s = await eagleInSpace();
      // Place EAGLE 9SE inside the Body's arrival radius (32 units off centre:
      // distance exponent 5, well below `extent_exp - 7` for every Gamma System Body).
      s.moveInSpace(body.centre[0], body.centre[1], body.centre[2] + 32);
      // Space pass completes manual Body Landing onto the surface on the same frame (#1075).
      frames(s, 4);

      expect(s.snapshot.location).toBe(spec.offset);
      expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(0);
      expect(s.snapshot.tourcraft!.buses!.buses).toEqual([]);
      expect(s.world.opening.groupOrigin).toEqual(spec.origin);
      expect(s.world.framePalette.land).toBe(spec.land);
      expect(tourcraftWhere(s)).toMatch(
        new RegExp(`^${spec.name} .* · EAGLE$`)
      );

      // Authentic and Enhanced planners render the bound group-0 frame world cleanly.
      const [frameWorld, frameState] = s.frameInputs();
      expect(frameWorld.opening.groupOrigin).toEqual(spec.origin);
      expect(planDionFrame(frameWorld, frameState).palette[8]).toBe(0x00_01);
      const enhancedSky = dionEnhancedScene(frameWorld, frameState).surface.sky;
      expect([
        enhancedSky!.day.sourceColour,
        enhancedSky!.night.sourceColour
      ]).toEqual([0x00_01, 0x00_01]);

      // Survives Save/Resume round-trip identically.
      const resumed = await restore(s);
      expect(resumed.snapshot).toEqual(s.snapshot);
      expect(resumed.world.opening.groupOrigin).toEqual(spec.origin);
    });

    test(`console switch moves to ${spec.name} on foot, allows walking on bare ground, and survives Save/Resume`, async () => {
      const s = await Batch1Session.create(content);
      frames(s);
      expect(s.switchToBody(spec.name)).toEqual({
        body: spec.name,
        kind: 'switched'
      });
      expect(s.snapshot.location).toBe(spec.offset);
      expect(s.snapshot.tourcraft!.owners['location']!['group']).toBe(0);
      expect(s.world.opening.groupOrigin).toEqual(spec.origin);

      const start = s.snapshot.eye;
      s.intent = { ...IDLE, walk: 1 };
      frames(s, 20);
      s.intent = IDLE;
      frames(s);
      expect(s.snapshot.eye).not.toEqual(start);
      expect(s.snapshot.eye[1]).toBe(start[1]);
      expect((await restore(s)).snapshot).toEqual(s.snapshot);
    });
  }

  test('approaching DIALIS (body-00, offset 0) deep inside its arrival radius never latches landing and keeps craft in space', async () => {
    // Matches live Hatari probe `dialis-approach-e4a5z3x3` (ROM `$53F54`):
    // space position `(0, 0, 1000)` is deep inside DIALIS's arrival radius
    // (`extent = $00161388`), yet `nearest === 0` must never latch Body Landing
    // and must never trigger heat death.
    const flight = new TourcraftFlight(content);
    flight.state = {
      ...flight.state,
      arrival: null,
      body: -1,
      mode: 'space',
      pilot: 'eagle',
      space: {
        ...flight.state.space,
        hold: 0,
        nearest: 116,
        x: 0,
        y: 0,
        z: 1000
      }
    };
    for (let pass = 0; pass < 10; pass += 1) {
      flight.frame(0);
      expect(flight.state.space.nearest).toBe(0);
      expect(flight.state.arrival).toBeNull();
      expect(flight.state.mode).toBe('space');
      expect(flight.state.body).toBe(-1);
    }

    // Same check through a full TourcraftSession: stays in space, alive, no landing.
    const s = await eagleInSpace();
    s.moveInSpace(0, 0, 1000);
    frames(s, 20);
    expect(s.snapshot.location).toBe(65_535);
    expect(s.snapshot.tourcraft!.flight!.mode).toBe('space');
    expect(s.snapshot.tourcraft!.flight!.arrival).toBeNull();
    expect(s.snapshot.tourcraft!.flight!.space.nearest).toBe(0);
    expect(s.snapshot.tourcraft!.dead).toBe(false);
    expect(s.switchToBody('DIALIS').kind).toBe('declined');
  });
});
