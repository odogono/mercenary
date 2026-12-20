import { defineComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

import type { Residence } from '../world/index.ts';
import type { SaveSnapshot } from './save.ts';

const site = defineComponent({ id: 'site', schema: { cell: s.int() } });
const status = defineComponent({ id: 'siteStatus', schema: { byte: s.int() } });
const counts = defineComponent({
  id: 'factionCounts',
  schema: { mechanoid: s.int(), palyar: s.int() }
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
const stack = defineComponent({
  id: 'carriedStack',
  schema: { members: s.array('eid') }
});

export const openTargWorld = () =>
  createWorld([site, status, counts, resident, placement, attributes, stack]);
export type TargWorld = Awaited<ReturnType<typeof openTargWorld>>;
export type Entity = ReturnType<TargWorld['create']>;

/// Site and Resident writes in one gameplay operation share a savepoint.
/// Only the outer caller publishes the result to the rest of the session.
export class TargState {
  private writing = false;
  readonly session: Entity;

  constructor(
    readonly world: TargWorld,
    saved: SaveSnapshot['combat'],
    private readonly onFault?: (cause: unknown) => never
  ) {
    this.session = world.create({
      carriedStack: { members: [] },
      factionCounts: {
        mechanoid: saved?.mechanoidDestroyed ?? 0,
        palyar: saved?.palyarDestroyed ?? 0
      }
    });
  }

  access<T>(operation: () => T): T {
    try {
      return operation();
    } catch (error) {
      this.onFault?.(error);
      throw error;
    }
  }

  commit<T>(operation: () => T): T {
    if (this.writing) {
      return operation();
    }
    return this.access(() =>
      this.world.inSavepoint('gameplay', () => {
        this.writing = true;
        try {
          const result = operation();
          this.world.flush();
          return result;
        } finally {
          this.writing = false;
        }
      })
    );
  }
}
