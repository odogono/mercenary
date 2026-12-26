import { defineComponent, s } from '@odgn/ecs/component';

export const carriedStack = defineComponent({
  id: 'carriedStack',
  schema: { members: s.array('eid') }
});

/// Stable Title keys at the boundary, World-local references inside ordered lists.
export class ResidentIndex<K, R extends { readonly id: number }> {
  readonly byKey = new Map<K, R>();
  private readonly byId = new Map<number, R>();

  add(key: K, row: R): void {
    if (this.byKey.has(key)) {
      throw new Error(`Duplicate Resident ${key}`);
    }
    this.byKey.set(key, row);
    this.byId.set(row.id, row);
  }

  require(key: K): R {
    const row = this.byKey.get(key);
    if (!row) {
      throw new Error(
        `Unknown Resident ${typeof key === 'number' ? 'slot ' : ''}${key}`
      );
    }
    return row;
  }

  resolve(id: number): R {
    const row = this.byId.get(id);
    if (!row) {
      throw new Error(`Unknown Resident reference ${id}`);
    }
    return row;
  }
}

interface GameplayWorld {
  flush(): unknown;
  inSavepoint<T>(name: string, operation: () => T): T;
}

/// Nested writes in one gameplay operation share a savepoint. Only its
/// outer caller publishes the result to the rest of the session.
export class GameplayState<W extends GameplayWorld> {
  private writing = false;

  constructor(
    readonly world: W,
    private readonly onFault?: (cause: unknown) => never
  ) {}

  access<T>(operation: () => T): T {
    try {
      return operation();
    } catch (error) {
      this.onFault?.(error);
      throw error;
    }
  }

  get isWriting(): boolean {
    return this.writing;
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
