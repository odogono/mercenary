import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import {
  dionEnhancedScene,
  dionPose,
  planDionEnhancedFrame
} from '../src/dion/enhancedScene.ts';
import { captureDionParts } from '../src/dion/frame.ts';
import { generalCamera, levelCamera, toCamera } from '../src/dion/raster.ts';
import { dionWalkerFrameState } from '../src/dion/session.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { formMesh } from '../src/enhanced/forms.ts';
import { FLOATS_PER_VERTEX } from '../src/enhanced/frame.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { Camera } from '../src/projection/index.ts';
import { boardOpeningTaxi } from './dion-journey.ts';
import { dionRenderCheckpoints } from './dion-render-checkpoints.ts';
import { payloadBytes } from './payload-bytes.ts';
import { continueTourcraft } from './tourcraft-journey.ts';

/// Mercenary III through the shared Enhanced planner (#806).

const tourcraft = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

/// Where the shared planner's camera puts a point relative to the eye, as a unit direction in
/// its view space: x right, y up, z forward.
const planned = (
  pose: ReturnType<typeof dionPose>,
  rel: readonly [number, number, number]
) => {
  const view = new Camera({
    farPlane: 1e9,
    heading: -pose.heading,
    nearPlane: 1,
    pitch: pose.pitch,
    position: { x: 0, y: 0, z: 0 },
    roll: pose.roll ?? 0
  }).viewDirection({ x: rel[0], y: rel[1], z: -rel[2] });
  const length = Math.hypot(view.x, view.y, view.z);
  return [view.x / length, view.y / length, view.z / length];
};

/// The same point through Dion's own camera: u is left and v down.
const dion = (
  camera: ReturnType<typeof levelCamera>,
  rel: readonly [number, number, number]
) => {
  const { d, u, v } = toCamera(camera, ...rel);
  const length = Math.hypot(d, u, v);
  return [-u / length, -v / length, d / length];
};

const points: readonly (readonly [number, number, number])[] = [
  [100, 20, 300],
  [-250, -40, 90],
  [30, 400, -200],
  [-10, -5, -600]
];

describe("the shared planner's Pose of a Dion camera", () => {
  test('turns a level camera onto the same view', async () => {
    for (const heading of [0, 1, 255, 256, 511, 700, 1023]) {
      const { cameraAngles, ...level } = dionWalkerFrameState(
        (await TourcraftSession.create(tourcraft)).snapshot
      );
      void cameraAngles;
      const state = { ...level, heading };
      const pose = dionPose(state);
      const camera = levelCamera(state.eye, heading);
      for (const rel of points) {
        const [a, b] = [planned(pose, rel), dion(camera, rel)];
        a.forEach((value, axis) => expect(value).toBeCloseTo(b[axis]!, 9));
      }
    }
  });

  test('turns a pitched and banked camera onto the same view', async () => {
    const base = dionWalkerFrameState(
      (await TourcraftSession.create(tourcraft)).snapshot
    );
    for (const [roll, pitch, yaw] of [
      [0, 40, 300],
      [60, 0, 10],
      [1000, 980, 512],
      [200, 120, 900]
    ] as const) {
      const state = { ...base, cameraAngles: { pitch, roll, yaw } };
      const pose = dionPose(state);
      const camera = generalCamera(state.eye, roll, pitch, yaw);
      for (const rel of points) {
        const [a, b] = [planned(pose, rel), dion(camera, rel)];
        a.forEach((value, axis) => expect(value).toBeCloseTo(b[axis]!, 9));
      }
    }
  });
});

const finite = (plan: ReturnType<typeof planDionEnhancedFrame>) =>
  [
    plan.vertices,
    plan.skyVertices,
    plan.horizonVertices,
    plan.horizonIslandVertices,
    plan.roadVertices
  ].every(values => values.every(Number.isFinite));

describe('the Dion Enhanced scene', () => {
  test('places the structure and every resident Authentic draws, at all eighteen checkpoints', async () => {
    let count = 0;
    for await (const {
      planned: authentic,
      state,
      world
    } of dionRenderCheckpoints()) {
      count += 1;
      const scene = dionEnhancedScene(world, state);
      const plan = planDionEnhancedFrame(scene, 720);
      expect(finite(plan)).toBe(true);
      expect(plan.triangleCount).toBeGreaterThan(0);
      const ids = new Set(
        [...scene.residents, ...scene.viewFixed].map(r => r.id)
      );
      for (const slot of authentic.stats.models) {
        expect(ids.has(`object-slot-${slot}`)).toBe(true);
      }
      // A structure is placed wherever the occupied cell is in the exported slice.
      expect(scene.surface.placements.some(p => p.kind === 'structure')).toBe(
        !authentic.stats.gaps.some(gap =>
          gap.endsWith('outside the exported slice')
        )
      );
    }
    expect(count).toBe(18);
  });

  test('draws the opening TOURCRAFT frame with its structure, residents and sky', async () => {
    const session = await TourcraftSession.create(tourcraft);
    const scene = session.enhancedScene();
    expect(scene.structure).not.toBeNull();
    expect(scene.surface.placements.some(p => p.kind === 'structure')).toBe(
      true
    );
    const plan = planDionEnhancedFrame(scene, 720);
    expect(finite(plan)).toBe(true);
    expect(plan.triangleCount).toBeGreaterThan(0);
    expect(plan.vertices.length).toBe(
      plan.triangleCount * 3 * FLOATS_PER_VERTEX
    );
    const authentic = session.planFrame();
    const drawnSlots = new Set(
      [...scene.residents, ...scene.viewFixed].map(r => r.id)
    );
    for (const slot of authentic.stats.models) {
      expect(drawnSlots.has(`object-slot-${slot}`)).toBe(true);
    }
  });
});

describe('Haze (ADR 0088)', () => {
  test('the opening Body keeps its recovered Atmosphere, with its authored thickness', async () => {
    const scene = (await TourcraftSession.create(tourcraft)).enhancedScene();
    const body = tourcraft.system.bodies.find(
      item => scene.pose.body === `dion-${item.offset}`
    );
    expect(body).toBeDefined();
    expect(scene.surface.atmosphere).toEqual(
      body!.flags[3] === 0 ? null : { hazeHalfDistance: 0x4_00_00 }
    );
    expect(planDionEnhancedFrame(scene, 720).haze?.halfDistance).toBe(
      body!.flags[3] === 0 ? undefined : 0x4_00_00
    );
  });
});

describe('view-fixed models', () => {
  test('a passenger sees the cab and the driver’s head about the eye', async () => {
    let riding = 0;
    for await (const { name, state, world } of dionRenderCheckpoints()) {
      if (state.passenger === null) {
        continue;
      }
      riding += 1;
      const scene = dionEnhancedScene(world, state);
      const cab = scene.viewFixed.find(
        r => r.id === `object-slot-${state.passenger}`
      )!;
      expect(scene.residents.some(r => r.id === cab.id)).toBe(false);
      // `$543AA` bit 6: the cab turns with its taxi, not with the passenger's look.
      expect(cab.bearing).toBeDefined();
      const plan = planDionEnhancedFrame(scene, 720);
      expect(plan.viewFixedVertices?.length ?? 0).toBeGreaterThan(0);
      // `$54444`: the passenger form, ×16, at (0, −63, 0) from the eye, with the driver's head.
      const near = cab.mesh!.vertices.filter(([x, y, z]) => {
        const dx = cab.position.x + x - state.eye[0];
        const dy = cab.position.y + y - state.eye[1];
        const dz = cab.position.z + z - state.eye[2];
        return Math.hypot(dx, dy, dz) < 0x1_00_00;
      });
      expect(near.length, name).toBe(cab.mesh!.vertices.length);
      const head = world.models.get(263)!;
      expect(cab.mesh!.faces.length).toBeGreaterThan(
        head.faces.filter(face => face.kind === 'polygon').length
      );
    }
    expect(riding).toBeGreaterThan(0);
  });

  test('the TOURCRAFT cab holds to the craft while the passenger looks round it', async () => {
    // Synthetic admission (ADR 0075): stand at the TOURCRAFT and board it.
    class Seed extends TourcraftSession {
      boardTourcraft() {
        this.state = {
          ...this.state,
          candidate: { distance: 0, exponent: 0, slot: 13 },
          tourcraft: {
            ...this.state.tourcraft!,
            owners: {
              ...this.state.tourcraft!.owners,
              candidate: { regionFlags: 0x40_00 }
            }
          }
        };
        this.press('board');
      }
    }
    const session = await Seed.create(tourcraft);
    session.boardTourcraft();
    session.advance(1);
    const cab = () => {
      const scene = session.enhancedScene();
      return {
        heading: scene.pose.heading,
        placement: scene.viewFixed.find(r => r.id === 'object-slot-13')!
      };
    };
    const before = cab();
    expect(session.snapshot.tourcraft!.flight!.cabinOffset).toBe(0);
    session.intent = { ...IDLE, turn: 1 };
    session.advance(1);
    const after = cab();
    // `$5183E` turns the cabin view `$717A`; `$54444` still turns the cab by the craft's raw
    // `$7156`, so the cab stays put in the world while the view turns.
    expect(session.snapshot.tourcraft!.flight!.cabinOffset).not.toBe(0);
    expect(after.heading).not.toBeCloseTo(before.heading);
    expect(after.placement.mesh!.vertices).toEqual(
      before.placement.mesh!.vertices
    );
    expect(after.placement.bearing).toBeDefined();
    expect(after.placement.bearing).toBe(before.placement.bearing);
  });
});

/// A form's polygons and lines as world points, so a mesh and Dion's capture compare by
/// what they draw.
const shape = (
  primitives: readonly { readonly points: readonly (readonly number[])[] }[]
) =>
  primitives
    .map(p => p.points.map(point => point.map(Math.round).join(',')).join(' '))
    .sort();
const meshShape = (
  mesh: import('../src/catalogue/data.ts').Mesh,
  at: { readonly x: number; readonly y: number; readonly z: number }
) =>
  shape(
    [...mesh.faces, ...mesh.lines].map(p => ({
      points: p.vertices.map(i => {
        const [x, y, z] = mesh.vertices[i]!;
        return [at.x + x, at.y + y, at.z + z];
      })
    }))
  );

describe('Dion residents through the shared chooser', () => {
  test('picks the form Dion’s own rules draw, frame by frame', async () => {
    let compared = 0;
    let flashing = 0;
    for await (const { state, world } of dionRenderCheckpoints()) {
      for (let frame = 0; frame < 8; frame += 1) {
        const at = { ...state, frameCounter: state.frameCounter + frame };
        const parts = captureDionParts(world, at);
        const scene = dionEnhancedScene(world, at);
        for (const resident of parts.residents) {
          if (resident.forms === undefined) {
            continue;
          }
          const placement = scene.residents.find(
            r => r.id === `object-slot-${resident.slot}`
          )!;
          const chosen = formMesh(
            placement.forms!,
            {
              x: placement.position.x - at.eye[0],
              y: placement.position.y - at.eye[1],
              z: placement.position.z - at.eye[2]
            },
            scene.clock,
            scene.carriedSlot,
            { glyphs: {} }
          )!;
          expect(meshShape(chosen, placement.position)).toEqual(
            shape(resident.forms.drawn())
          );
          compared += 1;
          flashing += resident.forms.flash === undefined ? 0 : 1;
        }
      }
    }
    expect(compared).toBeGreaterThan(0);
    expect(flashing).toBeGreaterThan(0);
  });

  test('picks the form Dion’s own rules draw along the TOURCRAFT journey', async () => {
    const session = await TourcraftSession.create(tourcraft);
    let compared = 0;
    let articulated = 0;
    const check = () => {
      session.drainSound();
      const [world, state] = session.frameInputs();
      const parts = captureDionParts(world, state);
      const scene = dionEnhancedScene(world, state);
      for (const resident of parts.residents) {
        if (resident.forms === undefined) {
          continue;
        }
        const placement = scene.residents.find(
          r => r.id === `object-slot-${resident.slot}`
        )!;
        const chosen = formMesh(
          placement.forms!,
          {
            x: placement.position.x - state.eye[0],
            y: placement.position.y - state.eye[1],
            z: placement.position.z - state.eye[2]
          },
          scene.clock,
          scene.carriedSlot,
          { glyphs: {} }
        )!;
        expect(meshShape(chosen, placement.position)).toEqual(
          shape(resident.forms.drawn())
        );
        compared += 1;
        articulated += resident.forms.articulated ? 1 : 0;
      }
    };
    check();
    boardOpeningTaxi(session as never);
    let n = 0;
    await continueTourcraft(session, () => {
      n += 1;
      if (n % 150 === 0) {
        check();
      }
    });
    expect(compared).toBeGreaterThan(0);
    expect(articulated).toBeGreaterThan(0);
  });
});

describe('the Dion Enhanced scene’s named gaps (#818)', () => {
  test('no TOURCRAFT frame along the journey names a gap', async () => {
    const session = await TourcraftSession.create(tourcraft);
    const gaps = new Set<string>();
    const look = () => {
      session.drainSound();
      for (const gap of session.enhancedScene().gaps) {
        gaps.add(gap);
      }
    };
    look();
    boardOpeningTaxi(session as never);
    look();
    let n = 0;
    await continueTourcraft(session, () => {
      n += 1;
      if (n % 150 === 0) {
        look();
      }
    });
    expect([...gaps]).toEqual([]);
  });

  test('no checkpoint frame names a gap', async () => {
    const gaps = new Set<string>();
    for await (const { state, world } of dionRenderCheckpoints()) {
      for (const gap of dionEnhancedScene(world, state).gaps) {
        gaps.add(gap);
      }
    }
    expect([...gaps]).toEqual([]);
  });
});
