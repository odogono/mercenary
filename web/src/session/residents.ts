import { OUT_OF_THE_WORLD, SURFACE_ROOM } from '../interaction/index.ts';
import type { ObjectPlacement, Residence } from '../world/index.ts';
import { ResidentIndex } from './gameplayWorld.ts';
import type { SaveSnapshot } from './save.ts';
import type { Entity, TargState } from './targWorld.ts';

// Keep references to the live components. Resolving each through the entity
// proxy on every snapshot and Shrine observation dominates the cost of a Step.
type Row = Pick<Entity, 'id' | 'resident' | 'placement' | 'objectFlags'>;
type Placement = Exclude<Residence, { kind: 'carried' }>;

const initial = (object: ObjectPlacement): Placement => {
  if (object.room === OUT_OF_THE_WORLD) {
    return { kind: 'gone' };
  }
  if (object.placement === 'surface' || object.room === SURFACE_ROOM) {
    return { kind: 'surface' };
  }
  return { id: object.room, kind: 'room' };
};

/// JSON columns retain their input by reference. Keep even nested positions
/// immutable so a snapshot reader cannot change a Resident outside a commit.
const immutable = (where: Placement): Placement => {
  if (where.kind !== 'gone' && where.at !== undefined) {
    return Object.freeze({ ...where, at: Object.freeze({ ...where.at }) });
  }
  return Object.freeze({ ...where });
};

const carried = Object.freeze({ kind: 'carried' } as const);
const gone = Object.freeze({ kind: 'gone' } as const);

export class TargResidents {
  private readonly index = new ResidentIndex<number, Row>();

  private readonly occupancy: Entity['occupancy'];
  private readonly inventory: Entity['carriedStack'];

  constructor(
    private readonly state: TargState,
    private readonly objects: ReadonlyMap<number, ObjectPlacement>,
    private readonly mask: number,
    saved: SaveSnapshot | null,
    order?: 'reverse'
  ) {
    this.occupancy = state.session.occupancy;
    this.inventory = state.session.carriedStack;
    const flags = new Map(saved?.objectFlags);
    const places = new Map(saved?.residence);
    const held: number[] = [];
    const rows: [number, Row][] = [];
    const slots = [...objects.keys()];
    if (order === 'reverse') {
      slots.reverse();
    }

    for (const slot of slots) {
      const object = objects.get(slot)!;
      const bits = flags.get(slot) ?? object.stateFlags & 0xff;
      const where = places.get(slot) ?? initial(object);
      const inStack = (bits & mask) !== 0 || where.kind === 'carried';
      if (inStack) {
        held.push(slot);
      }
      const entity = state.world.create({
        objectFlags: { bits: bits & ~mask },
        placement: { where: inStack ? gone : immutable(where) },
        resident: { slot }
      });
      const { id, objectFlags, placement, resident } = entity;
      const row = { id, objectFlags, placement, resident };
      rows.push([slot, row]);
    }
    for (const [slot, row] of order === 'reverse' ? rows.reverse() : rows) {
      this.index.add(slot, row);
    }
    const stack = saved?.carriedStack ?? held.sort((a, b) => a - b);
    this.inventory.members = stack.map(slot => this.index.require(slot).id);
    const craft = saved?.game.craft;
    if (craft != null) {
      this.occupancy.craft = this.index.require(craft).id;
    }
    state.world.flush();
  }

  get boarded(): number | undefined {
    return this.state.access(() => {
      const id = this.occupancy.craft;
      return id == null ? undefined : this.index.resolve(id).resident.slot;
    });
  }

  board(slot: number): void {
    this.state.commit(() => {
      this.place(slot, gone);
      this.occupancy.craft = this.index.require(slot).id;
    });
  }

  park(slot: number, where: Placement): void {
    this.state.commit(() => {
      this.place(slot, where);
      this.state.session.occupancy = {};
    });
  }

  get stack(): number[] {
    return this.state.access(() =>
      this.inventory.members.map(id => this.index.resolve(id).resident.slot)
    );
  }

  carries(slot: number): boolean {
    const entity = this.index.byKey.get(slot);
    return (
      entity !== undefined &&
      this.state.access(() => this.inventory.members.includes(entity.id))
    );
  }

  /// A Take clears the placement. Only a loose surface placement can
  /// intersect a Shrine footprint, regardless of the order of the stack.
  forEachSurface(
    visit: (slot: number, at: ObjectPlacement['origin']) => void
  ): void {
    this.state.access(() => {
      for (const [slot, entity] of this.index.byKey) {
        const where = entity.placement.where;
        if (where.kind === 'surface') {
          visit(slot, where.at ?? this.objects.get(slot)!.origin);
        }
      }
    });
  }

  where(slot: number): Residence | undefined {
    const entity = this.index.byKey.get(slot);
    return this.state.access(() =>
      this.carries(slot) ? carried : entity?.placement.where
    );
  }

  flags(slot: number): number {
    return this.state.access(
      () =>
        (this.index.byKey.get(slot)?.objectFlags.bits ?? 0) |
        (this.carries(slot) ? this.mask : 0)
    );
  }

  snapshot() {
    return this.state.access(() => {
      const residence = new Map<number, Residence>();
      const objectFlags = new Map<number, number>();
      const members = this.inventory.members;
      for (const [slot, entity] of this.index.byKey) {
        const held = members.includes(entity.id);
        residence.set(slot, held ? carried : entity.placement.where);
        objectFlags.set(slot, entity.objectFlags.bits | (held ? this.mask : 0));
      }
      return { carriedStack: this.stack, objectFlags, residence };
    });
  }

  setFlags(slot: number, flags: number): void {
    this.state.commit(() => {
      this.index.require(slot).objectFlags.bits = flags & ~this.mask;
    });
  }

  take(slot: number): void {
    this.state.commit(() => {
      const entity = this.index.require(slot);
      const stack = this.inventory;
      if (stack.members.includes(entity.id)) {
        return;
      }
      entity.placement.where = gone;
      stack.members = [...stack.members, entity.id];
    });
  }

  place(slot: number, where: Placement): void {
    this.state.commit(() => {
      const entity = this.index.require(slot);
      const stack = this.inventory;
      if (stack.members.includes(entity.id)) {
        stack.members = stack.members.filter(id => id !== entity.id);
      }
      entity.placement.where = immutable(where);
    });
  }
}
