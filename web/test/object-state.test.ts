import { describe, expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/channel.ts';
import { playerState } from '../src/gameCore/index.ts';
import { Interaction } from '../src/interaction/index.ts';
import { IDENTITY } from '../src/orientation/index.ts';
import type {
  EndgameDropRules,
  InteractionDocument
} from '../src/payload/documents.ts';
import { GameplaySession, type SessionContent } from '../src/session/index.ts';
import { TextTable } from '../src/text/index.ts';
import type { ObjectPlacement } from '../src/world/index.ts';

const interactionDocument: InteractionDocument = {
  boardKey: 0x1c,
  boardRange: 2,
  carriedMask: 0x80,
  counts: {},
  craftSlotBound: 8,
  descriptionMask: 0x0c,
  fixedMask: 0x10,
  heavyMask: 0x20,
  inventoryLimit: 10,
  rangeUnit: 256,
  removedFromWorld: 0xff,
  schemaVersion: 1,
  takeKey: 0x16,
  takeRange: 1,
  tooHeavyMessage: 2
};

const dropRules: EndgameDropRules = {
  carriedExemptionSlot: 56,
  carriedMask: 0x80,
  copiesCurrentRoomAndPosition: true,
  emptyInventory: 'return',
  inventorySelection: 'last-carried',
  keyCode: 0x12,
  requiresCarriedExemptionOrFlightState: true
};

const object = (
  slot: number,
  placement: 'room' | 'surface',
  room: number,
  stateFlags = 0
): ObjectPlacement => ({
  detailCube: 1024,
  drawsFarAsPoint: true,
  edges: [],
  faces: [],
  id: `object-${slot}`,
  model: 'test',
  orientation: IDENTITY,
  origin: { x: slot * 10, y: 64, z: slot * 20 },
  placement,
  room,
  slot,
  stateFlags,
  vertices: [],
  withinWorld: true
});

const content = (): SessionContent => ({
  cellSize: 65_536,
  doorwayRules: undefined,
  dropRules,
  flight: undefined,
  interaction: new Interaction(interactionDocument),
  objects: [
    object(20, 'surface', 0, 0x04),
    object(21, 'room', 3, 0x08),
    object(22, 'room', 0xff, 0x10),
    object(56, 'surface', 0)
  ],
  rooms: new Map([[3, { id: 3 } as never]]),
  underground: undefined
});

const scripts = (): BensonChannel =>
  new BensonChannel(
    new TextTable({
      counts: {},
      messages: [],
      schemaVersion: 1,
      unresolvedCodes: [],
      words: []
    })
  );

const session = (): Promise<GameplaySession> =>
  GameplaySession.create(
    content(),
    playerState({ position: { x: 1000, y: 0x12_ff, z: 3000 } })
  );

describe('complete mutable object state', () => {
  test('starts with a complete payload-slot census', async () => {
    const snapshot = (await session()).snapshot;
    expect([...snapshot.objectFlags]).toEqual([
      [20, 0x04],
      [21, 0x08],
      [22, 0x10],
      [56, 0]
    ]);
    expect([...snapshot.residence]).toEqual([
      [20, { kind: 'surface' }],
      [21, { id: 3, kind: 'room' }],
      [22, { kind: 'gone' }],
      [56, { kind: 'surface' }]
    ]);
    expect(snapshot.carriedStack).toEqual([]);
  });

  test.each([undefined, 'reverse'] as const)(
    'duplicate placements keep the first state and the last reach tie (%s)',
    async order => {
      const origin = { x: 1000, y: 64, z: 3000 };
      const gameplay = await GameplaySession.create(
        {
          ...content(),
          objects: [
            object(20, 'surface', 0, 0x04),
            { ...object(56, 'surface', 0), origin },
            { ...object(20, 'room', 3, 0x10), origin },
            object(80, 'surface', 0, 0x88),
            object(21, 'room', 3, 0x84)
          ]
        },
        playerState({ position: origin }),
        undefined,
        undefined,
        order
      );
      try {
        expect([...gameplay.snapshot.residence.keys()]).toEqual([
          20, 56, 80, 21
        ]);
        expect(gameplay.snapshot.carriedStack).toEqual([21, 80]);
        expect(gameplay.reach('take').outcome).toEqual({
          kind: 'took',
          slot: 20
        });
        expect(gameplay.snapshot.objectFlags.get(20)).toBe(0x84);
        expect(gameplay.snapshot.carriedStack).toEqual([21, 80, 20]);
        expect(gameplay['ecs'].queryAll({ with: ['resident'] })).toHaveLength(
          4
        );
      } finally {
        await gameplay.close();
      }
    }
  );

  test('carry appends only once and keeps all three representations aligned', async () => {
    const gameplay = await session();
    gameplay.carry(21);
    gameplay.carry(20);
    gameplay.carry(21);

    expect(gameplay.snapshot.carriedStack).toEqual([21, 20]);
    expect(gameplay.snapshot.residence.get(21)).toEqual({ kind: 'carried' });
    expect(gameplay.snapshot.objectFlags.get(21)! & 0x80).toBe(0x80);
  });
});

describe('Drop', () => {
  test('removes a selected carried object without disturbing acquisition order', async () => {
    const gameplay = await session();
    gameplay.carry(21);
    gameplay.carry(20);

    expect(gameplay.drop(21)).toEqual({
      events: ['tone'],
      outcome: { kind: 'dropped', slot: 21 }
    });
    expect(gameplay.snapshot.carriedStack).toEqual([20]);
    expect(gameplay.snapshot.residence.get(21)).toEqual({
      at: { x: 1000, y: 0x12_00, z: 3000 },
      kind: 'surface'
    });
  });

  test('removes the tail and places it at full current coordinates', async () => {
    const gameplay = await session();
    gameplay.carry(21);
    gameplay.carry(20);

    expect(gameplay.drop()).toEqual({
      events: ['tone'],
      outcome: { kind: 'dropped', slot: 20 }
    });
    expect(gameplay.snapshot.carriedStack).toEqual([21]);
    expect(gameplay.snapshot.objectFlags.get(20)! & 0x80).toBe(0);
    expect(gameplay.snapshot.residence.get(20)).toEqual({
      at: { x: 1000, y: 0x12_00, z: 3000 },
      kind: 'surface'
    });
  });

  test('does nothing when the Carried Stack is empty', async () => {
    const gameplay = await session();
    const before = gameplay.snapshot;

    expect(gameplay.drop()).toEqual({
      events: [],
      outcome: { kind: 'emptyInventory' }
    });
    expect(gameplay.snapshot.objectFlags).toEqual(before.objectFlags);
    expect(gameplay.snapshot.residence).toEqual(before.residence);
  });

  test('places a dropped object inside the current Room', async () => {
    const gameplay = await session();
    gameplay.teleport({ id: 3, kind: 'room' });
    gameplay.carry(20);

    expect(gameplay.drop().outcome).toEqual({ kind: 'dropped', slot: 20 });
    expect(gameplay.snapshot.residence.get(20)).toEqual({
      at: { x: 1000, y: 0x12_00, z: 3000 },
      id: 3,
      kind: 'room'
    });
  });

  test('makes a dropped object visible and reachable at its displaced position', async () => {
    const gameplay = await GameplaySession.create(
      content(),
      playerState({ position: { x: 9000, y: 64, z: 8000 } }),
      scripts()
    );
    gameplay.carry(20);
    gameplay.drop();

    expect(gameplay.reach('take', 20).outcome).toEqual({
      kind: 'took',
      slot: 20
    });
    expect(gameplay.snapshot.carriedStack).toEqual([20]);
  });

  test('refuses an airborne Drop without mutation unless Pyramid is carried', async () => {
    const gameplay = await session();
    gameplay.carry(20);
    gameplay.game = { ...gameplay.game, mode: 'flying' };
    const before = gameplay.snapshot;

    expect(gameplay.drop()).toEqual({
      events: [],
      outcome: { kind: 'airborneRefused' }
    });
    expect(gameplay.snapshot.carriedStack).toEqual(before.carriedStack);
    expect(gameplay.snapshot.residence).toEqual(before.residence);

    gameplay.carry(56);
    expect(gameplay.drop().outcome).toEqual({ kind: 'dropped', slot: 56 });
  });
});
