import { describe, expect, test } from 'bun:test';

import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  assertBodiesSwitchRenderAndSave,
  frames,
  loadTestTourcraftContent
} from './dion-journey.ts';

/// #1227 (Map 5 Batch 3): offer 5 small single-island inhabited Bodies — ICARUS (`body-01`,
/// group 51), ATROPOS (`body-05`, group 55), CRONUS (`body-09`, group 54), SOLON (`body-12`,
/// group 4), and THEON (`body-13`, group 9) — and verify MUSEUM GUIDE (112) and ANTIGRAV (158)
/// work automatically with existing runtime code.

const content = await loadTestTourcraftContent();

const BATCH_3_BODIES = [
  {
    cells: 5,
    drawList: [0, 29],
    group: 51,
    id: 'body-01',
    name: 'ICARUS',
    offset: 4,
    origin: [624, 688] as const,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 8,
    drawList: [0, 29, 7, 6, 4],
    group: 55,
    id: 'body-05',
    name: 'ATROPOS',
    offset: 20,
    origin: [42, 225] as const,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 0,
    drawList: [0, 29, 8, 10],
    group: 54,
    id: 'body-09',
    name: 'CRONUS',
    offset: 36,
    origin: [2564, 873] as const,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 1,
    drawList: [0, 29, 11, 13, 14, 15, 16],
    group: 4,
    id: 'body-12',
    name: 'SOLON',
    offset: 48,
    origin: [3974, 1396] as const,
    skyDay: 0x03_53,
    skyNight: 0x00_10
  },
  {
    cells: 5,
    drawList: [0, 29, 11, 12, 14, 15, 16],
    group: 9,
    id: 'body-13',
    name: 'THEON',
    offset: 52,
    origin: [2546, 3334] as const,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  }
] as const;

describe('Map 5 Batch 3 — ICARUS, ATROPOS, CRONUS, SOLON, THEON (#1227)', () => {
  test('all 5 Bodies are admitted whole with exact sky draw lists, groups, placements, Floor counts, and empty services', () => {
    for (const expected of BATCH_3_BODIES) {
      const body = content.promotion.bodyPlacements.find(
        b => b.id === expected.id
      );
      expect(body).toBeDefined();
      expect(body!.name).toBe(expected.name);
      expect(body!.offset).toBe(expected.offset);
      expect(body!.islands).toHaveLength(1);
      expect(body!.islands[0]!.group).toBe(expected.group);
      expect(body!.islands[0]!.origin).toEqual([...expected.origin]);

      expect(content.system.drawLists.get(expected.offset)).toEqual([
        ...expected.drawList
      ]);

      const placements = content.promotion.placements.filter(
        p => p.body === expected.id
      );
      expect(placements).toHaveLength(expected.cells);

      const serviceGroup = content.islandServices.groups.get(expected.group);
      expect(serviceGroup).toBeDefined();
      expect(serviceGroup!.buses).toHaveLength(0);
      expect(serviceGroup!.taxis).toHaveLength(0);
      expect(serviceGroup!.passengers).toHaveLength(0);

      const sysBody = content.system.bodies.find(
        b => b.offset === expected.offset
      );
      expect(sysBody).toBeDefined();
      expect(sysBody!.skyDay).toBe(expected.skyDay);
      expect(sysBody!.skyNight).toBe(expected.skyNight);
    }

    // Verify multi-Floor lifts on ICARUS (51:$03, 51:$23 -> 2 Floors) and
    // ATROPOS (55:$11 -> 2 Floors, 55:$21 -> 3 Floors).
    const floorCount = (group: number, cell: number): number => {
      const placement = content.promotion.placements.find(
        p => p.group === group && p.cell === cell
      );
      expect(placement).toBeDefined();
      return content.promotion.floors.get(placement!.slot)!.length;
    };
    expect(floorCount(51, 0x03)).toBe(2);
    expect(floorCount(51, 0x23)).toBe(2);
    expect(floorCount(55, 0x11)).toBe(2);
    expect(floorCount(55, 0x21)).toBe(3);
  });

  test('each Body switches cleanly via Dion Console, renders Authentic & Enhanced, and survives Save/Resume', async () => {
    await assertBodiesSwitchRenderAndSave(content, BATCH_3_BODIES);
  });

  test('MUSEUM GUIDE (112 on CRONUS) can be taken and opened as document 12', async () => {
    const session = await TourcraftSession.create(content);
    frames(session);
    const placed = session.placeAtObject(112);
    expect(placed).toEqual({ body: 'CRONUS', kind: 'placed', slot: 112 });
    expect(session.snapshot.location).toBe(36);

    const took = session.takeObject(112);
    expect(took).toEqual({ kind: 'took', slot: 112 });

    // Open the top-of-stack item (MUSEUM GUIDE, mode 2 document 12).
    frames(session, 4);
    session.press('activate');
    frames(session, 8);
    expect(session.snapshot.tourcraft!.head.open).toEqual({
      index: 0,
      item: 0,
      slot: 112
    });
    const centre = session.panelView().centre;
    expect(centre.kind === 'panel' && centre.item?.name).toBe('APOLOGY ');
    session.press('star');
    frames(session, 4);
    expect(session.snapshot.narrative.message.text).toContain('WE REGRET');
  });

  test('ANTIGRAV (158 on THEON) can be taken and bypasses TOO HEAVY Take refusal', async () => {
    const session = await TourcraftSession.create(content);
    frames(session);

    // Without ANTIGRAV, heavy TRANSPORTER a (slot 67 on METIS, state $20) is refused.
    expect(session.takeObject(67)).toEqual({ kind: 'tooHeavy', slot: 67 });

    // Place at ANTIGRAV (slot 158 inside BURDOCK MEDIA LINK on THEON) and take it.
    const placed = session.placeAtObject(158);
    expect(placed).toEqual({ body: 'THEON', kind: 'placed', slot: 158 });
    expect(session.snapshot.location).toBe(52);
    expect(session.takeObject(158)).toEqual({ kind: 'took', slot: 158 });
    frames(session, 4);

    // Switch back to METIS and take the heavy TRANSPORTER a — now allowed by ANTIGRAV!
    expect(session.switchToBody('METIS')).toEqual({
      body: 'METIS',
      kind: 'switched'
    });
    expect(session.takeObject(67)).toEqual({ kind: 'took', slot: 67 });
  });
});
