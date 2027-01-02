import { defineComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

import { instanceById, type Catalogue } from '../catalogue/data.ts';
import type { CraftProgram } from '../craft/pass.ts';
import {
  BASE_STACK_CAPACITY,
  briefcaseDrop,
  rotateBackward,
  rotateForward
} from '../interaction/carriedStack.ts';
import {
  GameplayState,
  ResidentIndex,
  carriedStack
} from '../session/gameplayWorld.ts';
import { DamoclesFlight, flightState, initialFlight } from './flight.ts';
import { DamoclesPlayer, initialMotion, playerMotion } from './player.ts';
import type { PlacedResidence, Residence } from './residence.ts';
import type { DamoclesSaveSnapshot } from './save.ts';
import {
  BRIEFCASE,
  BRIEFCASE_STORE_OFFSET,
  dropFromStack,
  newGameStackBytes,
  removeFromStack,
  stackBytesAgree,
  stackBytesUnder,
  stackCapacity,
  takeBriefcaseIntoStack,
  takeIntoStack,
  type StackBytes
} from './stackBytes.ts';
import { residentSlot, type Pose } from './world.ts';

const resident = defineComponent({
  id: 'resident',
  schema: { instance: s.string(), where: s.json<Residence | 'catalogue'>() }
});
/// Aboard, the reference names the Resident whose Residence is occupied.
/// The fallback for an invalid Leave is local to this journey. Saves retain
/// only the stable instance ID, so a restored seat falls back to the Catalogue.
const occupancy = defineComponent({
  id: 'occupancy',
  schema: {
    boardedFrom: s.json<PlacedResidence | 'catalogue'>(),
    resident: s.entityId()
  }
});
const inventory = defineComponent({
  id: 'inventory',
  schema: {
    history: s.json<StackBytes>(),
    stored: s.array('eid'),
    warning: s.json<PlacedResidence | false>()
  }
});
const changes = defineComponent({
  id: 'changes',
  schema: {
    // Save order is insertion order, independent of Catalogue and allocation order.
    departures: s.array('eid'),
    // Destruction also marks fixed scenery. It does not erase a prior departure.
    removed: s.json<readonly string[]>()
  }
});

export const openDamoclesWorld = () =>
  createWorld([
    resident,
    occupancy,
    playerMotion,
    flightState,
    carriedStack,
    inventory,
    changes
  ]);
export type DamoclesWorld = Awaited<ReturnType<typeof openDamoclesWorld>>;
type Entity = ReturnType<DamoclesWorld['create']>;
type Row = Pick<Entity, 'id' | 'resident'>;

const immutable = <T extends Residence>(where: T): T =>
  Object.freeze(
    'position' in where
      ? { ...where, position: Object.freeze({ ...where.position }) }
      : { ...where }
  );

/// The two live ranges come from ordered references. Retain only the bytes
/// outside them, including the extra byte shifted in by a scripted removal.
const history = (bytes: StackBytes, held: number, stored: number) => {
  const past = [...bytes];
  past.fill(0, 0, held);
  past.fill(0, BRIEFCASE_STORE_OFFSET, BRIEFCASE_STORE_OFFSET + stored);
  return Object.freeze(past);
};

export class DamoclesResidents {
  readonly flight: DamoclesFlight;
  readonly player: DamoclesPlayer;
  private readonly index = new ResidentIndex<string, Row>();
  private readonly session: Entity;
  private readonly stack: Entity['carriedStack'];
  private readonly inventory: Entity['inventory'];
  private readonly changes: Entity['changes'];

  /// The renderer scans the Catalogue several times per frame. Index only
  /// membership, never copy placement values out of the live components.
  private membership:
    | undefined
    | {
        readonly changed: ReadonlySet<string>;
        readonly removed: ReadonlySet<string>;
        readonly stored: ReadonlySet<string>;
      };

  private get members() {
    return (this.membership ??= this.state.access(() => ({
      changed: new Set(this.changes.departures.map(this.key)),
      removed: new Set(this.removed),
      stored: new Set(this.stored)
    })));
  }

  constructor(
    private readonly state: GameplayState<DamoclesWorld>,
    private readonly catalogue: Catalogue,
    opening: Pose,
    program: CraftProgram | null,
    saved?: DamoclesSaveSnapshot<unknown>,
    order?: 'reverse'
  ) {
    const objects = catalogue.instances.filter(item => item.handling != null);
    const departures = new Map(
      saved?.residence.map(item => [item.instance, item.residence])
    );
    for (const { id: instance } of order === 'reverse'
      ? objects.reverse()
      : objects) {
      const where = departures.get(instance);
      const entity = state.world.create({
        resident: { instance, where: where ? immutable(where) : 'catalogue' }
      });
      this.index.add(instance, { id: entity.id, resident: entity.resident });
    }
    const held = saved?.carried ?? [];
    const stored = saved?.briefcaseStore ?? [];
    const bytes = saved?.stackBytes;
    const initial =
      bytes && stackBytesAgree(bytes, held.map(slot), stored.map(slot))
        ? bytes
        : newGameStackBytes(catalogue);
    const session = state.world.create({
      carriedStack: { members: held.map(this.ref) },
      changes: {
        departures: [...departures.keys()].map(this.ref),
        removed: Object.freeze([...new Set(saved?.removedResidents)])
      },
      flightState: initialFlight(catalogue, saved?.spaceMemory),
      inventory: {
        history: history(initial, held.length, stored.length),
        stored: stored.map(this.ref),
        warning: saved?.pendingBriefcaseDrop
          ? immutable(saved.pendingBriefcaseDrop.residence)
          : false
      },
      occupancy: {
        boardedFrom: 'catalogue',
        ...(saved?.occupancy.kind === 'aboard'
          ? { resident: this.ref(saved.occupancy.instance) }
          : {})
      },
      playerMotion: initialMotion(opening, saved)
    });
    this.session = session;
    this.stack = session.carriedStack;
    this.inventory = session.inventory;
    this.changes = session.changes;
    state.world.flush();
    this.player = new DamoclesPlayer(state, session.playerMotion);
    this.flight = new DamoclesFlight(
      state,
      session.flightState,
      this.player,
      program
    );
  }

  commit<T>(operation: () => T): T {
    try {
      return this.state.commit(operation);
    } finally {
      this.membership = undefined;
    }
  }

  private readonly ref = (key: string) => this.index.require(key).id;
  private readonly key = (id: number) =>
    this.index.resolve(id).resident.instance;

  get occupied(): string | null {
    return this.state.access(() => {
      const id = this.session.occupancy.resident;
      return id == null ? null : this.key(id);
    });
  }

  board(key: string) {
    this.commit(() => {
      const from = this.index.require(key).resident.where;
      if (
        this.occupied !== null ||
        this.isStored(key) ||
        this.isRemoved(key) ||
        (from !== 'catalogue' &&
          (from.kind === 'carried' || from.kind === 'occupied'))
      ) {
        throw new Error('Invalid Damocles Boarding');
      }
      const placementClass =
        from === 'catalogue' ? this.placementClass(key) : from.placementClass;
      this.write(key, { kind: 'occupied', placementClass });
      this.session.occupancy = { boardedFrom: from, resident: this.ref(key) };
    });
  }

  leave(placement: PlacedResidence | undefined) {
    this.commit(() => {
      const key = this.occupied;
      if (key === null) {
        throw new Error('Cannot Leave on foot');
      }
      const where = placement ?? this.session.occupancy.boardedFrom;
      this.write(key, where === 'catalogue' ? undefined : where);
      this.session.occupancy = { boardedFrom: 'catalogue' };
    });
  }

  /// Body Landing, Atlas Travel and Transporter hops clear the old departure.
  forgetDeparture() {
    if (
      this.state.access(
        () => this.session.occupancy.boardedFrom !== 'catalogue'
      )
    ) {
      this.commit(() => {
        this.session.occupancy.boardedFrom = 'catalogue';
      });
    }
  }

  get carried() {
    return this.state.access(() => this.stack.members.map(this.key));
  }

  get stored() {
    return this.state.access(() => this.inventory.stored.map(this.key));
  }

  get capacity() {
    return stackCapacity(this.carried);
  }

  get count() {
    return this.state.access(() => this.stack.members.length);
  }

  get head() {
    return this.state.access(() => {
      const id = this.stack.members[0];
      return id === undefined ? undefined : this.key(id);
    });
  }

  get removed() {
    return this.state.access(() => this.changes.removed);
  }

  get pending() {
    const warning = this.state.access(() => this.inventory.warning);
    return warning ? { head: BRIEFCASE, residence: warning } : null;
  }

  get bytes() {
    return stackBytesUnder(
      this.state.access(() => this.inventory.history),
      this.carried.map(slot),
      this.stored.map(slot)
    );
  }

  get departures() {
    return this.state.access(() =>
      this.changes.departures.map(id => {
        const { instance, where } = this.index.resolve(id).resident;
        if (where === 'catalogue') {
          throw new Error(`Missing departure for ${instance}`);
        }
        return { instance, residence: where };
      })
    );
  }

  departure(key: string) {
    if (!this.members.changed.has(key)) {
      return undefined;
    }
    const where = this.state.access(
      () => this.index.require(key).resident.where
    );
    return where === 'catalogue' ? undefined : where;
  }

  isStored(key: string) {
    return this.members.stored.has(key);
  }

  isRemoved(key: string) {
    return this.members.removed.has(key);
  }

  private write(key: string, where?: Residence) {
    const row = this.index.require(key);
    if (!where) {
      if (row.resident.where === 'catalogue') {
        return;
      }
      this.changes.departures = this.changes.departures.filter(
        id => id !== row.id
      );
      row.resident.where = 'catalogue';
    } else {
      if (row.resident.where === 'catalogue') {
        this.changes.departures = [...this.changes.departures, row.id];
      }
      row.resident.where = immutable(where);
    }
  }

  place(key: string, where?: Residence) {
    if (where?.kind === 'occupied' || key === this.occupied) {
      throw new Error('Direct placement cannot change Occupancy');
    }
    if (
      where?.kind === 'carried' ||
      this.carried.includes(key) ||
      this.isStored(key)
    ) {
      throw new Error(
        `Direct placement cannot change stack membership for ${key}`
      );
    }
    this.commit(() => this.write(key, where));
  }

  remove(keys: readonly string[], preservePlacement = false) {
    if (!keys.length) {
      return;
    }
    this.commit(() => {
      if (!preservePlacement) {
        for (const key of keys) {
          if (this.index.byKey.has(key)) {
            this.write(key);
          }
        }
      }
      this.changes.removed = Object.freeze([
        ...new Set([...this.removed, ...keys])
      ]);
    });
  }

  private rebase(bytes: StackBytes) {
    this.inventory.history = history(
      bytes,
      this.count,
      this.inventory.stored.length
    );
  }

  private placementClass(key: string) {
    return instanceById(this.catalogue, key)?.placementClass ?? 0;
  }

  /// The BOOK removes the crystal before checking room for its gift.
  exchange(key: string, gift: string): boolean {
    return this.commit(() => {
      this.takeAway(key);
      const held = this.carried;
      if (
        held.length === this.capacity ||
        held.includes(gift) ||
        this.isStored(gift)
      ) {
        return false;
      }
      this.take(gift, this.placementClass(gift));
      return true;
    });
  }

  clearBlast(source: string, carried: boolean, targets: readonly string[]) {
    this.commit(() => {
      if (carried) {
        this.takeAway(source);
      }
      this.remove(carried ? targets : [source, ...targets]);
    });
  }

  takeAway(key: string) {
    this.commit(() => {
      const bytes = removeFromStack(this.bytes, this.count, slot(key));
      const ref = this.index.require(key).id;
      this.stack.members = this.stack.members.filter(id => id !== ref);
      this.rebase(bytes);
      if (key === BRIEFCASE || this.count <= BASE_STACK_CAPACITY) {
        this.inventory.warning = false;
      }
      this.remove([key]);
    });
  }

  take(key: string, placementClass: number) {
    this.commit(() => {
      const unpack = key === BRIEFCASE ? this.inventory.stored : [];
      const bytes = unpack.length
        ? takeBriefcaseIntoStack(this.bytes, this.count, unpack.length)
        : takeIntoStack(this.bytes, this.count, slot(key));
      if (this.removed.includes(key)) {
        this.changes.removed = Object.freeze(
          this.removed.filter(item => item !== key)
        );
      }
      this.stack.members = [
        this.index.require(key).id,
        ...this.stack.members,
        ...unpack
      ];
      for (const id of unpack) {
        const instance = this.key(id);
        this.write(instance, {
          kind: 'carried',
          placementClass: this.placementClass(instance)
        });
      }
      if (unpack.length) {
        this.inventory.stored = [];
      }
      this.rebase(bytes);
      this.write(key, { kind: 'carried', placementClass });
    });
  }

  rotate(direction: 1 | -1) {
    this.commit(() => {
      this.stack.members =
        direction === 1
          ? rotateForward(this.stack.members)
          : rotateBackward(this.stack.members);
    });
  }

  warn(where: PlacedResidence) {
    this.commit(() => {
      this.inventory.warning = immutable(where);
    });
  }

  drop(head: string, where: Residence) {
    this.commit(() => {
      const bytes = dropFromStack(
        this.bytes,
        head === BRIEFCASE
          ? Math.min(this.count, BASE_STACK_CAPACITY)
          : this.count
      );
      if (head === BRIEFCASE) {
        const { carried, stored } = briefcaseDrop(this.stack.members);
        this.stack.members = carried;
        this.inventory.stored = stored;
        for (const id of stored) {
          this.write(this.key(id));
        }
        this.inventory.warning = false;
      } else {
        this.stack.members = this.stack.members.slice(1);
      }
      this.rebase(bytes);
      this.write(head, where);
    });
  }
}

const slot = (key: string) => residentSlot(key) ?? -1;
