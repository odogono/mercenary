import { describe, expect, test } from 'bun:test';

import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { planDionFrame } from '../src/dion/frame.ts';
import {
  tourcraftFrameWorld,
  tourcraftOpeningFrameState
} from '../src/dion/tourcraftFrame.ts';
import { nearestPromotedIsland } from '../src/dion/tourcraftIslands.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  assertBodiesSwitchRenderAndSave,
  frames,
  loadTestTourcraftContent
} from './dion-journey.ts';

/// #1228 (Map 5 Batch 4): offer 5 multi-island and large Bodies — ACHERON (`body-03`,
/// group 6, 28 cells, 5- and 7-Floor tombs/sphynxes), LACHESIS (`body-07`, group 52 + 9 bare
/// `group 0` islands), CYCLOPES (`body-10`, group 53 + 4 bare `group 0` islands,
/// `KARAOKE MACHINE` 94), LUCAN (`body-16`, 12 empty-workspace terrain islands in groups
/// 29..40), and MENTOR (`body-27`, group 26, 23 cells).

const content = await loadTestTourcraftContent();

const BATCH_4_BODIES = [
  {
    cells: 28,
    drawList: [0, 29, 2],
    groups: [6],
    id: 'body-03',
    name: 'ACHERON',
    offset: 12,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 5,
    drawList: [0, 29, 6, 5, 4],
    groups: [52, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    id: 'body-07',
    name: 'LACHESIS',
    offset: 28,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 15,
    drawList: [0, 29, 8, 9],
    groups: [53, 0, 0, 0, 0],
    id: 'body-10',
    name: 'CYCLOPES',
    offset: 40,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 0,
    drawList: [0, 29, 11, 12, 13, 14, 15],
    groups: [29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40],
    id: 'body-16',
    name: 'LUCAN',
    offset: 64,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 23,
    drawList: [0, 29, 28],
    groups: [26],
    id: 'body-27',
    name: 'MENTOR',
    offset: 108,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  }
] as const;

describe('Map 5 Batch 4 — ACHERON, LACHESIS, CYCLOPES, LUCAN, MENTOR (#1228)', () => {
  test('all 5 Bodies are admitted whole with exact sky draw lists, island group lists, placements, ACHERON Floor counts, and empty services', () => {
    for (const expected of BATCH_4_BODIES) {
      const body = content.promotion.bodyPlacements.find(
        b => b.id === expected.id
      );
      expect(body).toBeDefined();
      expect(body!.name).toBe(expected.name);
      expect(body!.offset).toBe(expected.offset);
      expect(body!.islands.map(i => i.group)).toEqual([...expected.groups]);

      expect(content.system.drawLists.get(expected.offset)).toEqual([
        ...expected.drawList
      ]);

      const placements = content.promotion.placements.filter(
        p => p.body === expected.id
      );
      expect(placements).toHaveLength(expected.cells);

      for (const group of new Set(expected.groups)) {
        const serviceGroup = content.islandServices.groups.get(group);
        expect(serviceGroup).toBeDefined();
        expect(serviceGroup!.buses).toHaveLength(0);
        expect(serviceGroup!.taxis).toHaveLength(0);
        expect(serviceGroup!.passengers).toHaveLength(0);
      }

      const sysBody = content.system.bodies.find(
        b => b.offset === expected.offset
      );
      expect(sysBody).toBeDefined();
      expect(sysBody!.skyDay).toBe(expected.skyDay);
      expect(sysBody!.skyNight).toBe(expected.skyNight);
    }

    // Pin LUCAN's signed negative-origin islands in the 12-island ring (groups 34..36).
    const lucan = content.promotion.bodyPlacements.find(
      b => b.id === 'body-16'
    )!;
    expect(lucan.islands.find(i => i.group === 34)!.origin).toEqual([0, -200]);
    expect(lucan.islands.find(i => i.group === 35)!.origin).toEqual([
      -100, -173
    ]);

    // Verify ACHERON's multi-Floor sphynxes (5 Floors) and tombs (7 Floors).
    const floorCount = (group: number, cell: number): number => {
      const placement = content.promotion.placements.find(
        p => p.group === group && p.cell === cell
      );
      expect(placement).toBeDefined();
      return content.promotion.floors.get(placement!.slot)!.length;
    };
    expect(floorCount(6, 0x03)).toBe(5);
    expect(floorCount(6, 0x30)).toBe(7);
    expect(floorCount(6, 0x36)).toBe(7);
    expect(floorCount(6, 0x63)).toBe(5);
  });

  test('each Body switches cleanly via Dion Console, renders Authentic & Enhanced, and survives Save/Resume', async () => {
    await assertBodiesSwitchRenderAndSave(content, BATCH_4_BODIES);
  });

  test('negative-origin LUCAN island (group 35, [-100, -173]) resolves via nearestPromotedIsland and renders Authentic & Enhanced', () => {
    // Signed origin [-100, -173] maps to unsigned 12-bit cells [3996, 3923] in Body Coordinates.
    const eye = [
      ((-100 & 0xf_ff) << 16) + 0x80_00,
      63,
      ((-173 & 0xf_ff) << 16) + 0x80_00
    ] as const;
    const island = nearestPromotedIsland(content, 64, { x: eye[0], z: eye[2] });
    expect(island.group).toBe(35);
    expect(island.origin).toEqual([-100, -173]);

    const world = tourcraftFrameWorld(content, 35, [], 64);
    const opening = tourcraftOpeningFrameState(content);
    const state = {
      ...opening,
      cell: 0,
      eye,
      passenger: null,
      region: 0
    };
    const frame = planDionFrame(world, state);
    expect(frame.description.primitives.length).toBeGreaterThan(0);
    const enhanced = dionEnhancedScene(world, state);
    expect(enhanced.inSpace).toBe(false);
    expect(enhanced.surface.islands).toHaveLength(12);
  });

  test('KARAOKE MACHINE (94 inside IDI PALACE OF FUN on CYCLOPES) can be visited and taken', async () => {
    const session = await TourcraftSession.create(content);
    frames(session);
    const placed = session.placeAtObject(94);
    expect(placed).toEqual({ body: 'CYCLOPES', kind: 'placed', slot: 94 });
    expect(session.snapshot.location).toBe(40);
    expect(session.takeObject(94)).toEqual({ kind: 'took', slot: 94 });
  });
});
