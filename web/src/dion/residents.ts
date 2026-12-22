import { defineComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

import {
  GameplayState,
  ResidentIndex,
  carriedStack
} from '../session/gameplayWorld.ts';
import {
  drop,
  hasHeldBit,
  inventoryGauge,
  rotate,
  stackCapacity,
  take,
  type CarriedResident,
  type CarryCandidate,
  type CarryPlace,
  type CarryWorld,
  type DionCarry
} from './carry.ts';
import type { DionSnapshot } from './session.ts';
import type { TourcraftScriptEffect } from './tourcraftNarrative.ts';

type Residence = Omit<CarriedResident, 'slot' | 'model' | 'state'>;
type Label = Pick<DionCarry, 'incoming' | 'label' | 'scroll'>;

// A missing model is independent of identity. Model zero is valid.
const NO_MODEL = -1;
const resident = defineComponent({
  id: 'resident',
  schema: {
    bits: s.int(),
    model: s.int(),
    slot: s.int(),
    where: s.json<Residence>()
  }
});
const inventory = defineComponent({
  id: 'inventory',
  schema: { display: s.json<Label>(), stored: s.array('eid') }
});

export const openDionWorld = () =>
  createWorld([resident, carriedStack, inventory]);
export type DionWorld = Awaited<ReturnType<typeof openDionWorld>>;
type Entity = ReturnType<DionWorld['create']>;
type Row = Pick<Entity, 'id' | 'resident'> & { readonly ordinal: number };

const residence = ({
  association,
  body,
  bodyOffset,
  cell,
  group,
  position,
  yaw,
  zone
}: Residence): Residence =>
  Object.freeze({
    association,
    body,
    bodyOffset,
    cell,
    group,
    position: Object.freeze([...position] as const),
    yaw,
    zone
  });
const display = ({ incoming, label, scroll }: DionCarry) =>
  Object.freeze({ incoming, label, scroll });
const project = (r: Row['resident']): CarriedResident =>
  Object.freeze({
    ...r.where,
    model: r.model === NO_MODEL ? null : r.model,
    slot: r.slot,
    state: r.bits
  });

/// The opening order is also the Save order. Entity allocation and changes of
/// model, Body or Held Bit never reorder or replace an identity.
export class DionResidents {
  private readonly index = new ResidentIndex<number, Row>();
  private readonly rows: readonly Row[];
  private readonly stack: Entity['carriedStack'];
  private readonly inventory: Entity['inventory'];
  private readonly ref = (slot: number) => this.index.require(slot).id;
  private readonly slot = (id: number) => this.index.resolve(id).resident.slot;

  constructor(
    private readonly state: GameplayState<DionWorld>,
    opening: DionSnapshot,
    order?: 'reverse'
  ) {
    const { carry, residents } = opening.tourcraft!;
    for (let index = 0; index < residents.length; index++) {
      const ordinal =
        order === 'reverse' ? residents.length - index - 1 : index;
      const r = residents[ordinal]!;
      const entity = state.world.create({
        resident: {
          bits: r.state,
          model: r.model ?? NO_MODEL,
          slot: r.slot,
          where: residence(r)
        }
      });
      this.index.add(r.slot, {
        id: entity.id,
        ordinal,
        resident: entity.resident
      });
    }
    this.rows = residents.map(r => this.index.require(r.slot));
    const session = state.world.create({
      carriedStack: { members: carry.stack.map(this.ref) },
      inventory: { display: display(carry), stored: carry.stored.map(this.ref) }
    });
    this.stack = session.carriedStack;
    this.inventory = session.inventory;
    state.world.flush();
  }

  commit<T>(operation: () => T): T {
    return this.state.commit(operation);
  }

  ordinal(slot: number) {
    return this.index.require(slot).ordinal;
  }

  find(slot: number) {
    const row = this.index.byKey.get(slot);
    return row && this.state.access(() => project(row.resident));
  }

  model(slot: number) {
    const model = this.state.access(
      () => this.index.byKey.get(slot)?.resident.model
    );
    return model === NO_MODEL ? null : model;
  }

  held(slot: number): boolean {
    return this.state.access(() =>
      hasHeldBit(this.index.byKey.get(slot)?.resident.bits ?? 0)
    );
  }

  carried(slot: number): boolean {
    const row = this.index.byKey.get(slot);
    return (
      !!row &&
      this.state.access(
        () =>
          this.stack.members.includes(row.id) ||
          this.inventory.stored.includes(row.id)
      )
    );
  }

  /// Read the ordered references at the command boundary. Keep the preceding
  /// frame's candidate even if a later system has moved another Resident.
  command(
    snapshot: DionSnapshot,
    world: CarryWorld,
    action: 'take' | 'forward' | 'backward' | 'drop',
    body: number,
    candidate: CarryCandidate | null,
    place?: CarryPlace
  ) {
    const carry = this.state.access(() => this.carry());
    const { pawn, residents } = snapshot.tourcraft!;
    const economy = { cash: snapshot.cash, pawn };
    if (action === 'take') {
      return take(
        carry,
        residents,
        world,
        candidate,
        body,
        economy,
        snapshot.region
      );
    }
    return action === 'drop'
      ? drop(carry, residents, world, candidate, place!, economy)
      : rotate(carry, residents, world, action);
  }

  private carry(): DionCarry {
    const stack = Object.freeze(this.stack.members.map(this.slot));
    return Object.freeze({
      ...this.inventory.display,
      capacity: stackCapacity(stack),
      stack,
      stored: Object.freeze(this.inventory.stored.map(this.slot))
    });
  }

  /// Rules propose immutable changes. Publish only projections of committed
  /// components, sharing unchanged rows with older snapshots. The rest of the
  /// session (including a pawn debit) cannot observe a half-written stack.
  publish(next: DionSnapshot, previous?: DionSnapshot): DionSnapshot {
    const before = previous?.tourcraft;
    const e = next.tourcraft!;
    if (
      before &&
      before.carry === e.carry &&
      before.residents === e.residents
    ) {
      return next;
    }
    const write = () => {
      let residents = e.residents;
      if (!before) {
        residents = Object.freeze(this.rows.map(row => project(row.resident)));
      } else if (before.residents !== residents) {
        if (residents.length !== this.rows.length) {
          throw new Error('Incomplete Resident set');
        }
        const projected: CarriedResident[] = [];
        for (let i = 0; i < residents.length; i++) {
          const r = residents[i]!;
          const old = before.residents[i]!;
          if (old === r) {
            projected.push(old);
            continue;
          }
          if (old.slot !== r.slot) {
            throw new Error('Resident slot changed');
          }
          const live = this.rows[i]!.resident;
          if (r.state !== old.state) {
            live.bits = r.state;
          }
          if (r.model !== old.model) {
            live.model = r.model ?? NO_MODEL;
          }
          live.where = residence(r);
          projected.push(project(live));
        }
        residents = Object.freeze(projected);
      }
      let carry = e.carry;
      if (before && before.carry !== carry) {
        if (before.carry.stack !== carry.stack) {
          this.stack.members = carry.stack.map(this.ref);
        }
        if (before.carry.stored !== carry.stored) {
          this.inventory.stored = carry.stored.map(this.ref);
        }
        this.inventory.display = display(carry);
      }
      if (before?.carry !== carry) {
        carry = this.carry();
      }
      return {
        ...next,
        gauges: { ...next.gauges, inventory: inventoryGauge(carry) },
        tourcraft: { ...e, carry, residents }
      };
    };
    return before ? this.state.commit(write) : this.state.access(write);
  }
}

/// `$52F6A` binds BIL'S CHAIR (97) and P C BIL (218) to entries 316 and 317
/// and clears the fixed bit on the chair and table (224). `$52EF2` changes a
/// Resident state bit. The election sets DOOR KEY A's Held Bit this way
/// without changing either ordered list (#1086).
export const scriptResidents = (
  residents: readonly CarriedResident[],
  effect: Extract<
    TourcraftScriptEffect,
    { kind: 'modelSwapA' | 'modelSwapB' | 'objectBit' }
  >
) =>
  residents.map(r => {
    if (effect.kind === 'objectBit') {
      if (r.slot !== effect.slot) {
        return r;
      }
      const mask = 1 << effect.bit;
      return { ...r, state: effect.set ? r.state | mask : r.state & ~mask };
    }
    const reveal = effect.kind === 'modelSwapA';
    if (r.slot === 97) {
      return { ...r, model: 316, state: reveal ? r.state & ~0x10 : r.state };
    }
    if (r.slot === 218) {
      return { ...r, model: reveal ? 317 : null };
    }
    return reveal && r.slot === 224 ? { ...r, state: r.state & ~0x10 } : r;
  });
