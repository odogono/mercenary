import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'bun:test';

import {
  doorwayApproach,
  findRoomPath,
  type TargWorldData
} from '../playthrough/targ/planner.ts';
import { DoorwayPredicate } from '../src/navigation/index.ts';
import { load } from '../src/payload/load.ts';

const payloadDir = resolve(import.meta.dir, '../../payload');

const loadPayload = async (): Promise<TargWorldData> => {
  const bundle = await load(async name => {
    try {
      return readFileSync(resolve(payloadDir, name), 'utf8');
    } catch {
      return undefined;
    }
  });
  return {
    doorwayRules: bundle.rooms.doorwayRules,
    objects: new Map(bundle.objects.instances.map(item => [item.slot, item])),
    rooms: new Map(bundle.rooms.rooms.map(room => [room.room, room])),
    underground: bundle.underground!
  };
};

describe('Targ playthrough room-graph planner', () => {
  test('doorwayApproach satisfies DoorwayPredicate.accepts on every in-bounds doorway', async () => {
    const world = await loadPayload();
    const predicate = new DoorwayPredicate(world.doorwayRules);
    let checked = 0;
    for (const room of world.rooms.values()) {
      const farX =
        (Math.max(1, Math.floor(room.bounds.max[0]! / 256)) - 1) * 256 +
        world.doorwayRules.farMargin;
      for (const doorway of room.doorways) {
        // Room 81 (Prison) has one doorway placed beyond Containment's clamped farX bound.
        if (doorway.plane === 'xy' && doorway.position.x > farX) {
          continue;
        }
        checked += 1;
        const approach = doorwayApproach(room, doorway, world.doorwayRules);
        expect(
          predicate.accepts(
            doorway,
            { x: approach.wallX, y: 0, z: approach.wallZ },
            approach.heading
          )
        ).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(450);
  });

  test('routes through previousRoom teleporters and respects keys and Skeleton Key', async () => {
    const world = await loadPayload();
    // Room 1 -> Room 74 (Photon Emitter) crosses two-way teleporter Room 126 without keys.
    const toPhoton = findRoomPath(world, 1, 74, []);
    expect(toPhoton?.map(h => h.to)).toContain(126);
    expect(toPhoton?.at(-1)?.to).toBe(74);

    // Room 68 (Large Box) is unreachable without Key 18 or Skeleton Key 48.
    expect(findRoomPath(world, 1, 68, [])).toBeNull();
    expect(findRoomPath(world, 1, 68, [18])?.at(-1)?.to).toBe(68);
    expect(findRoomPath(world, 1, 68, [48])?.at(-1)?.to).toBe(68);

    // Never uses Room 127 (World Flip) or Room 114 (random teleporter) as an intermediate hop.
    const toShip = findRoomPath(world, 104, 5, [16, 23, 19, 20, 17, 22, 21]);
    expect(toShip).not.toBeNull();
    for (const hop of toShip!) {
      expect(hop.to).not.toBe(127);
      expect(hop.to).not.toBe(114);
    }
  });
});
