import { describe, expect, test } from 'bun:test';

import { dionEnhancedScene } from '../src/dion/enhancedScene.ts';
import { captureDionParts, planDionFrame } from '../src/dion/frame.ts';
import {
  tourcraftFrameWorld,
  tourcraftOpeningFrameState
} from '../src/dion/tourcraftFrame.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  assertBodiesSwitchRenderAndSave,
  frames,
  loadTestTourcraftContent
} from './dion-journey.ts';

/// #1229 (Map 5 Batch 5): offer MIDAS (`body-02`, offset `8`, group `56`) with Mercenary III's
/// `$70C0` uniform repeating-field rule (`$4F2BE`, `$55E92`, `$56274`, `$56378`), completing
/// full 29-landable-Body (31-Body) Gamma System parity for #1187.

const content = await loadTestTourcraftContent();

describe('Map 5 Batch 5 — MIDAS ($70C0 uniform repeating field) and 31-Body parity (#1229)', () => {
  test('MIDAS is admitted whole and all 29 ROM-landable Gamma System Bodies are now offered', () => {
    const midas = content.promotion.bodyPlacements.find(
      b => b.id === 'body-02'
    );
    expect(midas).toBeDefined();
    expect(midas!.name).toBe('MIDAS');
    expect(midas!.offset).toBe(8);
    expect(midas!.islands).toHaveLength(1);
    expect(midas!.islands[0]!.group).toBe(56);
    expect(midas!.islands[0]!.origin).toEqual([1729, 938]);

    expect(content.system.drawLists.get(8)).toEqual([0, 29, 3]);

    const placements = content.promotion.placements.filter(
      p => p.body === 'body-02'
    );
    expect(placements).toHaveLength(1);
    expect(placements[0]!.cell).toBe(0);
    expect(placements[0]!.slot).toBe(68);

    const serviceGroup = content.islandServices.groups.get(56);
    expect(serviceGroup).toBeDefined();
    expect(serviceGroup!.buses).toHaveLength(0);
    expect(serviceGroup!.taxis).toHaveLength(0);
    expect(serviceGroup!.passengers).toHaveLength(0);

    // Every Body from offset 4..116 (all 29 ROM-landable Bodies) is now admitted;
    // only DIALIS (0) and VOID (120) remain non-landable as in ROM.
    const admittedOffsets = content.promotion.bodyPlacements.map(b => b.offset);
    expect(admittedOffsets).toEqual(
      Array.from({ length: 29 }, (_, i) => (i + 1) * 4)
    );
  });

  test('MIDAS switches cleanly via Dion Console, renders Authentic & Enhanced, and survives Save/Resume', () => {
    assertBodiesSwitchRenderAndSave(content, [{ name: 'MIDAS', offset: 8 }]);
  });

  test('$70C0 uniform field replicates slot 68 across all 256 cells, wraps at distant Body Coordinates, and doubles $7000 template offsets', () => {
    const world = tourcraftFrameWorld(content, 56, [], 8);
    expect(world.uniformField).toBe(true);
    expect(world.cells).toHaveLength(256);
    // `$4F2BE`: every cell 0x00..0xFF receives cell 0's structure slot 68.
    for (const cell of world.cells) {
      expect(cell.slot).toBe(68);
    }

    // Stand at distant Body Coordinate (358, 3493) — far outside [1729..1744, 938..953].
    const cellX = 358;
    const cellZ = 3493;
    const bx = cellX * 0x1_00_00;
    const bz = cellZ * 0x1_00_00;
    const eye = [bx + 4096, 63, bz + 4096] as const;
    const wrappedCell = (((cellZ - 938) & 15) << 4) | ((cellX - 1729) & 15);
    const opening = tourcraftOpeningFrameState(content);
    const state = {
      ...opening,
      cell: wrappedCell,
      eye,
      passenger: null,
      region: 0
    };

    // Authentic frame draws the bound structure and 8 surrounding pyramids without token gaps.
    const frame = planDionFrame(world, state);
    expect(frame.description.primitives.length).toBeGreaterThan(0);

    // `$56378`: all 8 `$7000` pyramid templates stand at `±65534` from the cell centre.
    const parts = captureDionParts(world, state);
    expect(parts.structure).not.toBeNull();
    expect(parts.structure!.origin[0]).toBe(bx + 0x80_00);
    expect(parts.structure!.origin[2]).toBe(bz + 0x80_00);
    const templateResidents = parts.residents.filter(
      r => r.slot >= 248 && r.slot <= 255
    );
    expect(templateResidents).toHaveLength(8);
    for (const pyramid of templateResidents) {
      const dx = Math.abs(pyramid.position[0] - (bx + 0x80_00));
      const dz = Math.abs(pyramid.position[2] - (bz + 0x80_00));
      expect(Math.max(dx, dz)).toBe(65_534);
    }

    // Enhanced scene renders at the distant cell cleanly.
    const enhanced = dionEnhancedScene(world, state);
    expect(enhanced.inSpace).toBe(false);
    expect(enhanced.structure).not.toBeNull();
  });

  test('MIDAS residents at 56:$69 (RED BEACON 177, COFFEE TABLE 118) can be visited and taken', () => {
    const session = new TourcraftSession(content);
    frames(session);

    const placedBeacon = session.placeAtObject(177);
    expect(placedBeacon).toEqual({ body: 'MIDAS', kind: 'placed', slot: 177 });
    expect(session.snapshot.location).toBe(8);
    expect(session.takeObject(177)).toEqual({ kind: 'took', slot: 177 });
    frames(session, 4);

    const placedTable = session.placeAtObject(118);
    expect(placedTable).toEqual({ body: 'MIDAS', kind: 'placed', slot: 118 });
    expect(session.snapshot.location).toBe(8);
    expect(session.takeObject(118)).toEqual({ kind: 'took', slot: 118 });
  });
});
