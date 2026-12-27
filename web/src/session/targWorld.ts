import { defineComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

import type { PlayerState } from '../gameCore/index.ts';
import type { Residence } from '../world/index.ts';
import { GameplayState, carriedStack } from './gameplayWorld.ts';
import type { SaveSnapshot } from './save.ts';

const site = defineComponent({ id: 'site', schema: { cell: s.int() } });
const status = defineComponent({ id: 'siteStatus', schema: { byte: s.int() } });
const counts = defineComponent({
  id: 'factionCounts',
  schema: { mechanoid: s.int(), palyar: s.int() }
});

const playerMotion = defineComponent({
  id: 'playerMotion',
  schema: {
    player: s.json<PlayerState>(),
    stepInterlock: s.float(),
    transitionCooldown: s.float(),
    wallContact: s.int(),
    wallContactLatch: s.int()
  }
});
const vehicle = defineComponent({
  id: 'vehicle',
  schema: {
    colonyCraftFlag: s.int(),
    mode: s.enum(['grounded', 'flying']).required(),
    mover: s.int().optional(),
    poweramp: s.boolean(),
    throttle: s.float(),
    touchdown: s.enum(['landed', 'crashed']).optional()
  }
});
const occupancy = defineComponent({
  id: 'occupancy',
  schema: { craft: s.entityId() }
});
const resident = defineComponent({ id: 'resident', schema: { slot: s.int() } });
const placement = defineComponent({
  id: 'placement',
  schema: { where: s.json<Exclude<Residence, { kind: 'carried' }>>() }
});
const attributes = defineComponent({
  id: 'objectFlags',
  schema: { bits: s.int() }
});
export const openTargWorld = () =>
  createWorld([
    site,
    status,
    counts,
    occupancy,
    playerMotion,
    vehicle,
    resident,
    placement,
    attributes,
    carriedStack
  ]);
export type TargWorld = Awaited<ReturnType<typeof openTargWorld>>;
export type Entity = ReturnType<TargWorld['create']>;

/// Player, Site and Resident writes in one gameplay operation share a savepoint.
/// Only the outer caller publishes the result to the rest of the session.
export class TargState extends GameplayState<TargWorld> {
  readonly session: Entity;

  constructor(
    world: TargWorld,
    saved: SaveSnapshot['combat'],
    onFault?: (cause: unknown) => never
  ) {
    super(world, onFault);
    this.session = world.create({
      carriedStack: { members: [] },
      factionCounts: {
        mechanoid: saved?.mechanoidDestroyed ?? 0,
        palyar: saved?.palyarDestroyed ?? 0
      },
      occupancy: {}
    });
  }
}
