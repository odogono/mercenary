import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/channel.ts';
import { intent } from '../src/gameCore/index.ts';
import {
  ReferenceViewport,
  viewportCentre,
  viewportScale
} from '../src/projection/index.ts';
import { atariSTColour, c64Colour } from '../src/scene/index.ts';
import {
  advanceDoorwayTransition,
  doorwayTransitionSeconds,
  doorwayWipeDirection,
  doorwayWipeOf,
  type DoorwayWipeDirection
} from '../src/session/doorwayTransition.ts';
import {
  GameplaySession,
  openingPlayer,
  sessionContent
} from '../src/session/index.ts';
import { flightModel, loadSettings } from '../src/settings/index.ts';
import { planTargFrame } from '../src/shell/enhancedFrame.ts';
import { planFrame } from '../src/shell/frame.ts';
import { TextTable } from '../src/text/index.ts';
import { World } from '../src/world/index.ts';
import { failFlushWhen } from './fixtures/targFlush.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const world = new World(bundle);
const settings = loadSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const content = sessionContent(
  world,
  bundle,
  flightModel(settings.flight, bundle.flight!, world.groundExtent)
);

const doorwayWipeAt = (direction: DoorwayWipeDirection, vbl: number) =>
  doorwayWipeOf({ direction, elapsedSeconds: vbl / 60, startedAt: 0 });

const coverOf = (direction: DoorwayWipeDirection): number[] =>
  Array.from(
    { length: Math.round(doorwayTransitionSeconds(direction) * 60) },
    (_, vbl) => doorwayWipeAt(direction, vbl)!.coverRows
  );

describe('the Doorway Transition timeline', () => {
  test('wipes upward from row 132 to row 4, then holds for 21 VBLs', () => {
    const cover = coverOf('up');
    expect(cover).toHaveLength(54);
    expect(cover.slice(0, 33)).toEqual(
      Array.from({ length: 33 }, (_, step) => 132 - 4 * step)
    );
    expect(cover.slice(33)).toEqual(Array(21).fill(0));
    expect(doorwayWipeAt('up', 10)).toMatchObject({
      cover: 'departed',
      shows: 'arrived'
    });
    expect(doorwayWipeAt('up', 54)).toBeUndefined();
  });

  test('holds the new fill for 25 VBLs, then wipes downward from row 2 to row 130', () => {
    const cover = coverOf('down');
    expect(cover).toHaveLength(58);
    expect(cover.slice(0, 25)).toEqual(Array(25).fill(136));
    expect(cover.slice(25)).toEqual(
      Array.from({ length: 33 }, (_, step) => 2 + 4 * step)
    );
    expect(doorwayWipeAt('down', 30)).toMatchObject({
      cover: 'arrived',
      shows: 'departed'
    });
    expect(doorwayWipeAt('down', 58)).toBeUndefined();
  });

  test('ends once its VBLs have passed, whatever the steps', () => {
    let state = advanceDoorwayTransition(
      { direction: 'up', elapsedSeconds: 0, startedAt: 0 },
      0
    );
    let seconds = 0;
    while (state !== undefined) {
      state = advanceDoorwayTransition(state, 1 / 50);
      seconds += 1 / 50;
    }
    expect(seconds).toBeGreaterThanOrEqual(doorwayTransitionSeconds('up'));
    expect(seconds).toBeLessThan(doorwayTransitionSeconds('up') + 1 / 50);
    expect(doorwayTransitionSeconds('down')).toBe(58 / 60);
  });
});

describe('the Doorway Transition direction', () => {
  // Up walking forward through the Doorway's wall, down backing through it, on
  // every wall: the rule ten real ST crossings confirmed. On foot, heading 0
  // faces −z (north), π/2 −x (west), π +z (south) and 3π/2 +x (east).
  const walls = {
    east: {
      at: { x: 0xf_df, y: 0, z: 0xc_80 },
      faces: (3 * Math.PI) / 2,
      plane: 'zy',
      position: { x: 0x10_00, z: 0xc_00 }
    },
    north: {
      at: { x: 0x5_80, y: 0, z: 0x20 },
      faces: 0,
      plane: 'xy',
      position: { x: 0x5_00, z: 0 }
    },
    south: {
      at: { x: 0xb_80, y: 0, z: 0xf_df },
      faces: Math.PI,
      plane: 'xy',
      position: { x: 0xb_00, z: 0x10_00 }
    },
    west: {
      at: { x: 0x20, y: 0, z: 0x6_80 },
      faces: Math.PI / 2,
      plane: 'zy',
      position: { x: 0, z: 0x6_00 }
    }
  } as const;
  for (const [wall, { at, faces, plane, position }] of Object.entries(walls)) {
    test(`walking forward through the ${wall} wall wipes up`, () => {
      expect(doorwayWipeDirection({ plane, position }, at, faces)).toBe('up');
      expect(
        doorwayWipeDirection({ plane, position }, at, faces + Math.PI * 2)
      ).toBe('up');
      expect(doorwayWipeDirection({ plane, position }, at, faces + 0.7)).toBe(
        'up'
      );
    });
    test(`backing through the ${wall} wall wipes down`, () => {
      expect(
        doorwayWipeDirection({ plane, position }, at, faces + Math.PI)
      ).toBe('down');
      expect(
        doorwayWipeDirection({ plane, position }, at, faces + Math.PI - 0.7)
      ).toBe('down');
    });
  }
});

/// A session standing at Room 1's Doorway to Room 88, walking into it.
const atTheDoorway = async (
  transitions: boolean,
  direction: DoorwayWipeDirection = 'up'
): Promise<GameplaySession> => {
  const session = await GameplaySession.create(
    content,
    openingPlayer(),
    new BensonChannel(new TextTable(bundle.text!))
  );
  session.doorwayTransitions = transitions;
  session.teleport({ id: 1, kind: 'room' });
  session.game = {
    ...session.game,
    player: {
      ...session.game.player,
      heading: direction === 'up' ? (3 * Math.PI) / 2 : Math.PI / 2,
      position: { ...session.game.player.position, x: 4056, z: 3200 }
    }
  };
  session.intent = intent({ walk: direction === 'up' ? 1 : -1 });
  return session;
};

const FRAME = 1 / 50;

const maxY = (vertices: Float32Array): number =>
  Math.max(...vertices.filter((_, index) => index % 2 === 1));

describe('taking a Doorway in the Gameplay Session', () => {
  test('the poweramp refreshes while a Doorway Transition suspends the Mover', async () => {
    const session = await atTheDoorway(true);
    try {
      const start = session.advance(FRAME).snapshot;
      expect(start.doorwayTransition).toBeDefined();
      expect(start.core.poweramp).toBeFalse();
      session.carry(session.content.powerampSlot!);
      const during = session.advance(FRAME).snapshot;
      expect(during.doorwayTransition).toBeDefined();
      expect(during.player).toEqual(start.player);
      expect(during.core.poweramp).toBeTrue();
      expect(
        session['ecs'].query({ with: ['flightState'] })!.flightState.poweramp
      ).toBeTrue();
      expect(session.captureSaveSnapshot().game.poweramp).toBeTrue();
    } finally {
      await session.close();
    }
  });

  test('a failed arrival keeps the last walking pose without starting the wipe', async () => {
    const session = await atTheDoorway(true);
    try {
      failFlushWhen(session, 'failed arrival', () => {
        const motion = session['ecs'].query({
          with: ['playerMotion']
        })!.playerMotion;
        // The raw Doorway arrival is x = 0. Fail only the wall-clamped pose.
        return motion.stepInterlock === 2 && motion.player.position.x === 32;
      });
      expect(() => session.advance(FRAME)).toThrow('failed arrival');
      expect(session.snapshot.location).toEqual({ id: 1, kind: 'room' });
      expect(session.snapshot.doorwayTransition).toBeUndefined();
      expect(session.snapshot.player.position.x).toBe(4063);
      expect(session.snapshot.core.stepInterlock).toBe(0);
      expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
    } finally {
      await session.close();
    }
  });

  for (const direction of ['up', 'down'] as const) {
    test(`${direction} changes the wipe and releases movement at the measured times across uneven steps`, async () => {
      const up = direction === 'up';
      const change = (up ? 33 : 25) / 60;
      const end = (up ? 54 : 58) / 60;
      const session = await atTheDoorway(true, direction);
      const start = session.advance(FRAME).snapshot;
      expect(start.doorwayTransition).toMatchObject({
        direction,
        elapsedSeconds: 0,
        startedAt: start.elapsed
      });
      const before = session.advance(change - 0.001).snapshot;
      expect(before.doorwayTransition!.wipe.coverRows).toBe(up ? 4 : 136);
      const changed = session.advance(0.001).snapshot;
      expect(changed.doorwayTransition!.elapsedSeconds).toBeCloseTo(change, 10);
      expect(changed.doorwayTransition!.wipe.coverRows).toBe(up ? 0 : 2);
      const last = session.advance(end - change - 0.003).snapshot;
      expect(last.doorwayTransition!.startedAt).toBe(start.elapsed);
      expect(last.doorwayTransition!.wipe.coverRows).toBe(up ? 0 : 130);
      expect(last.player.position).toEqual(start.player.position);
      const released = session.advance(0.003).snapshot;
      expect(released.doorwayTransition).toBeUndefined();
      expect(released.elapsed - start.elapsed).toBeCloseTo(end, 10);
      expect(released.player.position).toEqual(start.player.position);
      expect(session.advance(FRAME).snapshot.player.position).not.toEqual(
        start.player.position
      );
    });
  }

  test('freezes play for the whole wipe, then lets the player walk on', async () => {
    const session = await atTheDoorway(true);
    const { events, snapshot } = session.advance(FRAME);
    expect(events).toContainEqual({ arrived: { id: 88, kind: 'room' } });
    const transition = snapshot.doorwayTransition!;
    expect(transition.direction).toBe('up');
    expect(transition.departed.location).toEqual({ id: 1, kind: 'room' });
    expect(transition.departed.player.position.x).toBeGreaterThan(4000);
    const arrivedAt = snapshot.player.position;
    const frozenFrames = Math.ceil(
      (doorwayTransitionSeconds('up') - FRAME) / FRAME
    );
    for (let frame = 0; frame < frozenFrames - 1; frame += 1) {
      const step = session.advance(FRAME).snapshot;
      expect(step.doorwayTransition).toBeDefined();
      expect(step.player.position).toEqual(arrivedAt);
    }
    session.advance(FRAME);
    const after = session.advance(FRAME).snapshot;
    expect(after.doorwayTransition).toBeUndefined();
    expect(after.player.position).not.toEqual(arrivedAt);
  });

  test('is off unless asked for, so Golden Traces keep the Reference Build’s timing', async () => {
    const session = await atTheDoorway(false);
    const first = session.advance(FRAME).snapshot;
    expect(first.location).toEqual({ id: 88, kind: 'room' });
    expect(first.doorwayTransition).toBeUndefined();
    const arrivedAt = first.player.position;
    expect(session.advance(FRAME).snapshot.player.position).not.toEqual(
      arrivedAt
    );
  });
});

describe('the Faithful view during a Doorway Transition', () => {
  const size = { height: 480, width: 640 };
  const boundary = (rows: number): number => {
    const scale = viewportScale(size);
    return (
      viewportCentre(size).y -
      (ReferenceViewport.height * scale) / 2 +
      rows * scale
    );
  };

  test('splits the view: the old Room’s fill above the edge, the new Room’s lines below', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    // Into the sweep.
    session.advance(10 / 60);
    const snapshot = session.snapshot;
    const wipe = snapshot.doorwayTransition!.wipe;
    expect(wipe.coverRows).toBeGreaterThan(4);
    expect(wipe.coverRows).toBeLessThan(132);
    const plan = planFrame(world, snapshot, size);
    expect(plan.doorwayWipe).toEqual(wipe);
    const { doorwayTransition: _, ...plain } = snapshot;
    const whole = planFrame(world, plain, size);
    // The arrived Room's whole frame, then the departed Room's backdrop over the cover rows.
    expect(plan.batches.slice(0, whole.batches.length)).toEqual([
      ...whole.batches
    ]);
    const cover = plan.batches.slice(whole.batches.length);
    // Room 1, ST entry 10 = $300.
    expect(cover).toHaveLength(1);
    expect(cover[0]!.colour).toEqual({ blue: 0, green: 0, red: 109 });
    expect(cover[0]!.mode).toBe('triangles');
    const bottom = boundary(wipe.coverRows);
    expect(cover[0]!.vertices).toEqual(
      new Float32Array([
        0,
        0,
        size.width,
        0,
        size.width,
        bottom,
        0,
        0,
        size.width,
        bottom,
        0,
        bottom
      ])
    );
  });

  test('a downward wipe keeps the old Room’s frame below the new Room’s fill', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    const base = session.snapshot;
    const transition = base.doorwayTransition!;
    const snapshot = {
      ...base,
      doorwayTransition: {
        ...transition,
        direction: 'down' as const,
        elapsedSeconds: 40 / 60,
        wipe: doorwayWipeAt('down', 40)!
      }
    };
    const plan = planFrame(world, snapshot, size);
    const { doorwayTransition: _, ...arrived } = base;
    const old = planFrame(
      world,
      {
        ...arrived,
        indoor: transition.departed.indoor,
        location: transition.departed.location,
        player: transition.departed.player
      },
      size
    );
    expect(plan.batches.slice(0, old.batches.length)).toEqual([...old.batches]);
    const cover = plan.batches.slice(old.batches.length);
    // Room 88, ST entry 10 = $724.
    expect(cover).toHaveLength(1);
    expect(cover[0]!.colour).toEqual({ blue: 146, green: 73, red: 255 });
    expect(maxY(cover[0]!.vertices)).toBeCloseTo(boundary(2 + 4 * 15), 3);
  });

  test('a dark Room’s wipe is black on black', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    const base = session.snapshot;
    const dark = { background: 0, dark: true, foreground: 0, lineColour: 0 };
    const black = c64Colour(0)!;
    for (const direction of ['up', 'down'] as const) {
      for (const vbl of [0, 20, 40]) {
        const plan = planFrame(
          world,
          {
            ...base,
            doorwayTransition: {
              departed: { ...base.doorwayTransition!.departed, indoor: dark },
              direction,
              elapsedSeconds: vbl / 60,
              startedAt: base.elapsed,
              wipe: doorwayWipeAt(direction, vbl)!
            },
            indoor: dark
          },
          size
        );
        expect(plan.clear).toEqual(black);
        for (const batch of plan.batches) {
          expect(batch.colour).toEqual(black);
        }
      }
    }
  });
});

describe('the Enhanced view during a Doorway Transition', () => {
  const size = { height: 480, width: 640 };
  const enhanced = (
    snapshot: Awaited<ReturnType<typeof atTheDoorway>>['snapshot']
  ) =>
    planTargFrame(
      world,
      snapshot,
      size,
      undefined,
      { preset: 'enhanced', structureReach: 'cell' },
      {
        atmosphere: null,
        outputHeight: 480,
        strokes: {
          lines: { glow: 0, weight: 1 },
          roads: { glow: 0, weight: 1 }
        }
      }
    );
  // The view-fixed cover's colour and lowest edge in view space: its rows run 10 floats apart.
  const coverOf = (frame: ReturnType<typeof enhanced>) => {
    if (frame.kind !== 'shared') {
      throw new Error('expected the shared planner');
    }
    const vertices = frame.plan.viewFixedVertices;
    if (vertices === undefined) {
      return undefined;
    }
    let lowest = Infinity;
    for (let at = 1; at < vertices.length; at += 10) {
      lowest = Math.min(lowest, vertices[at]!);
    }
    return { colour: Array.from(vertices.slice(3, 6)), lowest };
  };

  test('an upward wipe edges the old Room’s backdrop up over the new Room, shaded', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    session.advance(10 / 60);
    const snapshot = session.snapshot;
    const transition = snapshot.doorwayTransition!;
    const { doorwayTransition: _, ...plain } = snapshot;
    const whole = enhanced(plain);
    const frame = enhanced(snapshot);
    expect(frame.kind).toBe('shared');
    expect(coverOf(whole)).toBeUndefined();
    const departed = atariSTColour(transition.departed.indoor!.foreground)!;
    const cover = coverOf(frame)!;
    expect(cover.colour.map(c => Math.round(c * 255))).toEqual([
      departed.red,
      departed.green,
      departed.blue
    ]);
    // The sweep moves the edge up 4 rows a VBL.
    session.advance(5 / 60);
    expect(coverOf(enhanced(session.snapshot))!.lowest).toBeGreaterThan(
      cover.lowest
    );
  });

  test('a downward wipe shows the old Room under the new Room’s backdrop', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    const base = session.snapshot;
    const transition = base.doorwayTransition!;
    const snapshot = {
      ...base,
      doorwayTransition: {
        ...transition,
        direction: 'down' as const,
        elapsedSeconds: 40 / 60,
        wipe: doorwayWipeAt('down', 40)!
      }
    };
    const { doorwayTransition: _, ...arrived } = base;
    const old = enhanced({
      ...arrived,
      indoor: transition.departed.indoor,
      location: transition.departed.location,
      player: transition.departed.player
    });
    const frame = enhanced(snapshot);
    if (frame.kind !== 'shared' || old.kind !== 'shared') {
      throw new Error('expected the shared planner');
    }
    expect(frame.plan.drawnPlacements).toEqual(old.plan.drawnPlacements);
    const arrivedFill = atariSTColour(base.indoor!.foreground)!;
    expect(coverOf(frame)!.colour.map(c => Math.round(c * 255))).toEqual([
      arrivedFill.red,
      arrivedFill.green,
      arrivedFill.blue
    ]);
  });

  test('draws no cover once the sweep has passed', async () => {
    const session = await atTheDoorway(true);
    session.advance(FRAME);
    session.advance(40 / 60);
    expect(session.snapshot.doorwayTransition!.wipe.coverRows).toBe(0);
    expect(coverOf(enhanced(session.snapshot))).toBeUndefined();
  });
});
