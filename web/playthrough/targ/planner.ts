import type { Page } from '@playwright/test';

import type {
  Doorway,
  DoorwayRules,
  Instance,
  RoomDocument,
  UndergroundDocument
} from '../../src/payload/documents.ts';
import { load } from '../../src/payload/load.ts';

/// Targ room-graph and doorway planner, reading only the static Data Payload.
///
/// Unlike Damocles and Mercenary III (which walk across contiguous `RegionBox` floors), Targ's
/// underground is a directed graph of empty rectangular Rooms connected by discrete wall Doorways,
/// locked by object slots (or the Skeleton Key, slot 48) and 22 rewired Rooms (114–135).

export const CELL_SIZE = 65_536;
export const PAD_OFFSET = 29_184; // (28 << 2) * 256 + 512 — centre of padCovers window [28672, 29696)
export const COLONY_CRAFT_CELL = 8;
export const COLONY_CRAFT_BOX_CENTRE = COLONY_CRAFT_CELL * CELL_SIZE + 28_672; // 552_960
export const COLONY_CRAFT_PAD = COLONY_CRAFT_CELL * CELL_SIZE + PAD_OFFSET; // 553_472
export const COLONY_CRAFT_Y_TARGET = 4_259_328; // midpoint of [4_258_816, 4_259_840)

export interface TargWorldData {
  readonly doorwayRules: DoorwayRules;
  readonly objects: ReadonlyMap<number, Instance>;
  readonly rooms: ReadonlyMap<number, RoomDocument>;
  readonly underground: UndergroundDocument;
}

export const loadWorldData = async (page: Page): Promise<TargWorldData> => {
  const bundle = await load(async name => {
    const response = await page.request.get(`/payload/${name}`);
    return response.ok() ? response.text() : undefined;
  });
  if (bundle.underground === undefined) {
    throw new Error('underground.json is required by the Targ playthrough');
  }
  return {
    doorwayRules: bundle.rooms.doorwayRules,
    objects: new Map(bundle.objects.instances.map(item => [item.slot, item])),
    rooms: new Map(bundle.rooms.rooms.map(room => [room.room, room])),
    underground: bundle.underground
  };
};

export interface DoorwayApproach {
  /// Point just inside the wall, centred on the doorway trigger window.
  readonly approachX: number;
  readonly approachZ: number;
  /// Quarter-turn heading facing squarely into the doorway's wall.
  readonly heading: number;
  /// Point right on the clamped wall boundary.
  readonly wallX: number;
  readonly wallZ: number;
}

const farBound = (extent: number, farMargin: number): number => {
  const cells = Math.max(1, Math.floor(extent / 256));
  return (cells - 1) * 256 + farMargin;
};

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/// Compute the exact wall coordinates and facing angle that satisfy both `Containment.clamp`
/// (`wallContact > 0`) and `DoorwayPredicate.accepts` for a given Room doorway.
export const doorwayApproach = (
  room: RoomDocument,
  doorway: Doorway,
  rules: DoorwayRules
): DoorwayApproach => {
  const near = rules.nearMargin;
  const farX = farBound(room.bounds.max[0]!, rules.farMargin);
  const farZ = farBound(room.bounds.max[2]!, rules.farMargin);
  const standoff = 96;

  if (doorway.plane === 'xy') {
    // Wall at constant Z (north z=0 or south z=max.z).
    const x = clamp((doorway.position.x & ~0xff) + 104, near + 8, farX - 8);
    const isNearWall = doorway.position.z === 0;
    const wallZ = isNearWall ? near : farZ;
    // Reference heading 0 faces -Z; PI faces +Z.
    const heading = isNearWall ? 0 : Math.PI;
    const approachZ = isNearWall
      ? Math.min(farZ - 8, near + standoff)
      : Math.max(near + 8, farZ - standoff);
    return { approachX: x, approachZ, heading, wallX: x, wallZ };
  }

  // `plane === 'zy'`: wall at constant X (west x=0 or east x=max.x).
  const z = clamp((doorway.position.z & ~0xff) + 128, near + 8, farZ - 8);
  const isNearWall = doorway.position.x === 0;
  const wallX = isNearWall ? near : farX;
  // Reference heading +PI/2 faces -X; -PI/2 faces +X.
  const heading = isNearWall ? Math.PI / 2 : -Math.PI / 2;
  const approachX = isNearWall
    ? Math.min(farX - 8, near + standoff)
    : Math.max(near + 8, farX - standoff);
  return { approachX, approachZ: z, heading, wallX, wallZ: z };
};

export interface RoomHop {
  readonly doorway: Doorway;
  readonly from: number;
  readonly to: number;
}

const doorwayDestination = (doorway: Doorway): number | undefined =>
  'room' in doorway.destination ? doorway.destination.room : undefined;

/// The doorways active in `room` given we entered from `previousRoom` (modelling deterministic
/// `previousRoom` rewired rooms). Room 114 (`random`) is left unrewired here unless explicitly
/// handled by the caller.
export const effectiveDoorways = (
  room: RoomDocument,
  previousRoom: number | undefined
): readonly Doorway[] => {
  const setup = room.specialSetup;
  if (
    setup === undefined ||
    setup.selector !== 'previousRoom' ||
    previousRoom === undefined ||
    room.doorways.length === 0
  ) {
    return room.doorways;
  }
  const first = setup.alternates[0];
  const second = setup.alternates[1];
  const chosen =
    first !== undefined && first.room !== previousRoom
      ? first
      : second !== undefined && second.room !== previousRoom
        ? second
        : undefined;
  if (chosen === undefined) {
    return room.doorways;
  }
  const { arrival: _oldArrival, ...base } = room.doorways[0]!;
  const rewritten: Doorway = {
    ...base,
    ...(chosen.arrival === undefined ? {} : { arrival: chosen.arrival }),
    arrivalCommandIndex: chosen.arrivalCommandIndex,
    arrivalWithinDestination: chosen.arrivalWithinDestination,
    destination: chosen.destination
  };
  return [rewritten, ...room.doorways.slice(1)];
};

const canOpen = (
  doorway: Doorway,
  carried: ReadonlySet<number>,
  skeletonKeySlot: number
): boolean =>
  carried.has(skeletonKeySlot) ||
  doorway.lock === undefined ||
  carried.has(doorway.lock.requiresObject);

/// Find the shortest legal sequence of doorways from `fromRoom` to `toRoom` using the currently
/// carried keys. Avoids Room 127 (World Flip) and Room 114 (random Rewired Room) as intermediate
/// hops unless `toRoom` is one of them.
export const findRoomPath = (
  world: TargWorldData,
  fromRoom: number,
  toRoom: number,
  carriedSlots: readonly number[],
  initialPreviousRoom?: number
): readonly RoomHop[] | null => {
  if (fromRoom === toRoom) {
    return [];
  }
  const carried = new Set(carriedSlots);
  const skeletonKey = world.doorwayRules.skeletonKeySlot;
  const worldFlipRoom = world.doorwayRules.worldFlipRoom;

  interface Node {
    readonly prev: number | undefined;
    readonly room: number;
  }
  const keyOf = (n: Node): string => `${n.room}:${n.prev ?? -1}`;
  const start: Node = { prev: initialPreviousRoom, room: fromRoom };
  const visited = new Set<string>([keyOf(start)]);
  const parent = new Map<
    string,
    { readonly fromKey: string; readonly hop: RoomHop }
  >();
  const queue: Node[] = [start];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentKey = keyOf(current);
    const record = world.rooms.get(current.room);
    if (record === undefined) {
      continue;
    }
    const doorways = effectiveDoorways(record, current.prev);
    for (const doorway of doorways) {
      if (!canOpen(doorway, carried, skeletonKey)) {
        continue;
      }
      const nextRoom = doorwayDestination(doorway);
      if (nextRoom === undefined) {
        continue;
      }
      if (
        nextRoom !== toRoom &&
        (nextRoom === worldFlipRoom || nextRoom === 114)
      ) {
        continue;
      }
      const next: Node = { prev: current.room, room: nextRoom };
      const nextKey = keyOf(next);
      if (visited.has(nextKey)) {
        continue;
      }
      visited.add(nextKey);
      parent.set(nextKey, {
        fromKey: currentKey,
        hop: { doorway, from: current.room, to: nextRoom }
      });
      if (nextRoom === toRoom) {
        const hops: RoomHop[] = [];
        let cursor = nextKey;
        while (cursor !== keyOf(start)) {
          const step = parent.get(cursor)!;
          hops.unshift(step.hop);
          cursor = step.fromKey;
        }
        return hops;
      }
      queue.push(next);
    }
  }
  return null;
};

/// Surface coordinates for the centre of a cell's lift pad.
export const liftPadPosition = (
  cellX: number,
  cellZ: number
): { readonly x: number; readonly z: number } => ({
  x: cellX * CELL_SIZE + PAD_OFFSET,
  z: cellZ * CELL_SIZE + PAD_OFFSET
});

/// Surface coordinates inside cell `(cellX, cellZ)` just south of its site hit band
/// (`[28672, 36864)`), so firing north (`heading = 0`) hits the site with `requiresPlayerCell`.
export const siteFiringPosition = (
  cellX: number,
  cellZ: number
): { readonly x: number; readonly z: number } => ({
  x: cellX * CELL_SIZE + 32_768,
  z: cellZ * CELL_SIZE + 36_000
});
