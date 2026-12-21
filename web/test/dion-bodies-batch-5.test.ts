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
/// `$70C0` uniform repeating-field rule (`$4F2BE`, `$55E92`, `$56274`, `$56378`, `$59E68`),
/// completing full 29-landable-Body (31-Body) Gamma System parity for #1187.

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

  test('MIDAS switches cleanly via Dion Console, renders Authentic & Enhanced, and survives Save/Resume', async () => {
    await assertBodiesSwitchRenderAndSave(content, [
      { name: 'MIDAS', offset: 8 }
    ]);
  });

  test('$70C0 uniform field replicates slot 68, wraps via $55E92, anchors regions/doors, doubles $7000 templates, resolves $83..$86, and assigns $59E68 zones', async () => {
    const world = tourcraftFrameWorld(content, 56, [], 8);
    expect(world.uniformField).toBe(true);
    expect(world.cells).toHaveLength(256);
    // `$4F2BE`: every cell 0x00..0xFF receives cell 0's structure slot 68.
    for (const cell of world.cells) {
      expect(cell.slot).toBe(68);
    }

    // Drive a real TourcraftSession to distant Body Coordinate (358, 3493):
    // negative X offset (-1371) and positive Z offset (+2555) from [1729, 938].
    const cellX = 358;
    const cellZ = 3493;
    const bx = cellX * 0x1_00_00;
    const bz = cellZ * 0x1_00_00;
    const expectedWrappedCell =
      (((cellZ - 938) & 15) << 4) | ((cellX - 1729) & 15);

    const session = await TourcraftSession.create(content);
    frames(session);
    expect(session.placeAtObject(177).kind).toBe('placed');
    const saved = session.captureResume();
    const distantEye = [bx + 0x80_00, 63, bz + 0x80_00 + 450] as const;
    // Place the player inside the door 596 proximity box (x in [-100, 100], z in [150, 600])
    // of the wrapped copy at (358, 3493), then step so `$55E92`, regions, and doors all run.
    // Start with a mismatched cell (0) so stepping proves `TourcraftSession.cellAt` itself
    // wraps the negative X offset (-1371) and positive Z offset (+2555) to `expectedWrappedCell`.
    const distant = await TourcraftSession.create(content, {
      ...saved,
      snapshot: {
        ...saved.snapshot,
        cell: 0,
        eye: distantEye,
        region: 3,
        tourcraft: {
          ...saved.snapshot.tourcraft!,
          owners: {
            ...saved.snapshot.tourcraft!.owners,
            craft: {
              ...saved.snapshot.tourcraft!.owners['craft']!,
              x: distantEye[0],
              z: distantEye[2]
            },
            location: {
              ...saved.snapshot.tourcraft!.owners['location']!,
              cell: 0,
              region: 3,
              regionIndex: 3
            },
            view: {
              ...saved.snapshot.tourcraft!.owners['view']!,
              eyeX: distantEye[0],
              eyeZ: distantEye[2]
            }
          }
        }
      }
    });
    frames(distant, 8);
    // `$55E92` wrapping via `TourcraftSession.cellAt` (negative X offset, positive Z offset).
    expect(distant.snapshot.cell).toBe(expectedWrappedCell);
    expect(Math.floor(distant.snapshot.eye[0] / 0x1_00_00)).toBe(cellX);
    expect(Math.floor(distant.snapshot.eye[2] / 0x1_00_00)).toBe(cellZ);
    // Door 596 opens at the distant cell (not stuck in the 16×16 window around [1729, 938]).
    expect(distant.snapshot.doors.get(596)?.openUnits ?? 0).toBeGreaterThan(0);
    // `gotoRegion(1)` moves into room 1 of the distant cell's copy, not back to [1729, 938].
    expect(distant.gotoRegion(1)).toEqual({ kind: 'moved' });
    expect(distant.snapshot.region).toBe(1);
    expect(Math.floor(distant.snapshot.eye[0] / 0x1_00_00)).toBe(cellX);
    expect(Math.floor(distant.snapshot.eye[2] / 0x1_00_00)).toBe(cellZ);

    // `$56274` / `$05504E`: tokens `$83`..`$86` resolve to `01469861` (358 * 4096 + 3493).
    const frameAtDistant = planDionFrame(world, distant.expandedFrameState());
    expect(frameAtDistant.stats.gaps).toEqual([
      'font 3 glyph $30 is not exported',
      'font 3 glyph $31 is not exported',
      'font 3 glyph $34 is not exported',
      'font 3 glyph $36 is not exported',
      'font 3 glyph $39 is not exported',
      'font 3 glyph $38 is not exported'
    ]);

    // `$56378`: all 8 `$7000` pyramid templates stand at `±65534` from the cell centre.
    const parts = captureDionParts(world, distant.expandedFrameState());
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

    // `$59E68`: fixed template zones [0, 3, 6, 1, 7, 2, 5, 8] sort slots 254 (zone 5) and
    // 249 (zone 3) before the bound structure's interior residents (118, 101) and slots
    // 253 (zone 2), 248 (zone 0), 251 (zone 1) after them when standing in playerZone 1.
    const southState = {
      ...session.expandedFrameState(),
      cameraAngles: { pitch: 0, roll: 0, yaw: 0 },
      eye: [
        Math.floor(session.snapshot.eye[0] / 0x1_00_00) * 0x1_00_00 + 0x80_00,
        63,
        Math.floor(session.snapshot.eye[2] / 0x1_00_00) * 0x1_00_00 + 31_000
      ] as const,
      heading: 0,
      region: 4
    };
    const southFrame = planDionFrame(world, southState);
    const models = southFrame.stats.models;
    const interiorIndex = models.indexOf(118);
    expect(interiorIndex).toBeGreaterThan(-1);
    expect(models.indexOf(254)).toBeLessThan(interiorIndex);
    expect(models.indexOf(249)).toBeLessThan(interiorIndex);
    expect(models.indexOf(253)).toBeGreaterThan(interiorIndex);
    expect(models.indexOf(248)).toBeGreaterThan(interiorIndex);
    expect(models.indexOf(251)).toBeGreaterThan(interiorIndex);

    // Enhanced scene renders at the distant cell cleanly.
    const enhanced = dionEnhancedScene(world, distant.expandedFrameState());
    expect(enhanced.inSpace).toBe(false);
    expect(enhanced.structure).not.toBeNull();
  });

  test('non-MIDAS Bodies do not enable uniformField or double $7000 template offsets', () => {
    const metis = tourcraftFrameWorld(content, 23);
    expect(metis.uniformField).toBeFalsy();
    const cellWithTemplates = metis.cells.find(cell =>
      metis.grounds
        .get(cell.ground.address)
        ?.primitives.some(p => p.kind === 'template')
    );
    expect(cellWithTemplates).toBeDefined();
    const bx =
      (metis.opening.groupOrigin[0] + cellWithTemplates!.x) * 0x1_00_00;
    const bz =
      (metis.opening.groupOrigin[1] + cellWithTemplates!.z) * 0x1_00_00;
    const opening = tourcraftOpeningFrameState(content);
    const parts = captureDionParts(metis, {
      ...opening,
      cell: cellWithTemplates!.cell,
      eye: [bx + 0x80_00, 63, bz + 0x80_00]
    });
    const templates = parts.residents.filter(r => r.slot >= 248);
    expect(templates.length).toBeGreaterThan(0);
    // Every non-MIDAS template stays within its own cell [bx, bx + 65535] × [bz, bz + 65535].
    for (const template of templates) {
      expect(template.position[0]).toBeGreaterThanOrEqual(bx);
      expect(template.position[0]).toBeLessThan(bx + 0x1_00_00);
      expect(template.position[2]).toBeGreaterThanOrEqual(bz);
      expect(template.position[2]).toBeLessThan(bz + 0x1_00_00);
    }
  });

  test('MIDAS residents at 56:$69 (RED BEACON 177, COFFEE TABLE 118) can be visited and taken', async () => {
    const session = await TourcraftSession.create(content);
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
