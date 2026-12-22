/// Opt-in consumer checks for the release gate in docs/design/ecs-site-ledger-verification.md#phase-0-readiness.
/// A failing candidate must not prevent an unrelated gameplay PR from shipping.
import { deepStrictEqual, notStrictEqual, throws } from 'node:assert/strict';

import { defineComponent, removeComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

const site = defineComponent({ id: 'site', schema: { cell: s.int() } });
const status = defineComponent({ id: 'status', schema: { value: s.int() } });
const open = () => createWorld([site, status]);
type Candidate = Awaited<ReturnType<typeof open>>;

const seed = (world: Candidate, cells: number[]) => {
  for (const cell of cells) {
    world.create({ site: { cell }, status: { value: cell } });
  }
  world.flush();
};

const first = (world: Candidate) =>
  world.query({ orderBy: [['site', 'cell']], with: ['site', 'status'] })!;

const values = (world: Candidate) =>
  world
    .queryAll({ orderBy: [['status', 'value']], with: ['status'] })
    .map(row => row.status.value);

const checks: Record<string, (world: Candidate) => void | Promise<void>> = {
  'a compound operation and its dependent read settle synchronously'(world) {
    seed(world, [1]);
    const result = world.inSavepoint('move', () => {
      const row = first(world);
      row.site.cell = 2;
      row.status.value = 4;
      world.flush();
      const current = first(world);
      return [current.site.cell, current.status.value];
    });
    deepStrictEqual(result, [2, 4]);
    deepStrictEqual(values(world), [4]);
  },
  'added component membership (#75)'(world) {
    const row = world.create({ site: { cell: 1 } });
    world.flush();
    row.status = { value: 1 };
    const pending = values(world);
    world.flush();
    deepStrictEqual([pending, values(world)], [[1], [1]]);
  },
  'pending filters and ordering (#75)'(world) {
    seed(world, [1, 2]);
    first(world).status.value = 3;
    const matches = (x: number) =>
      world
        .queryAll({
          where: [['status', 'value', x]],
          with: ['status']
        })
        .map(row => row.status.value);
    const read = () => [matches(1), matches(3), values(world)];
    const pending = read();
    world.flush();
    const expected = [[], [3], [2, 3]];
    deepStrictEqual(
      { pending, stored: read() },
      { pending: expected, stored: expected }
    );
  },
  'removal survives a read and flush (#76)'(world) {
    seed(world, [1]);
    removeComponent(first(world), 'status');
    const read = () => ({
      withoutStatus: world.queryAll({ with: ['site'], without: ['status'] })
        .length,
      withStatus: world.queryAll({ with: ['status'] }).length
    });
    const pending = read();
    world.flush();
    const expected = { withoutStatus: 1, withStatus: 0 };
    deepStrictEqual(
      { pending, stored: read() },
      { pending: expected, stored: expected }
    );
  },
  'rollback preserves earlier work and restores removed components'(world) {
    seed(world, [1]);
    first(world).status.value = 2;
    const failure = new Error('abort purchase');
    for (const flush of [false, true]) {
      throws(
        () =>
          world.inSavepoint('purchase', () => {
            const held = first(world);
            held.site.cell = 9;
            removeComponent(held, 'status');
            if (flush) {
              world.flush();
            }
            throw failure;
          }),
        error => error === failure
      );
      const restored = first(world);
      deepStrictEqual([restored.site.cell, restored.status.value], [1, 2]);
      world.flush();
      deepStrictEqual(values(world), [2]);
    }
  },
  async 'Title keys break ties after reverse allocation'(world) {
    // Cells 50 and 52 tie for first. Cell 51 must come last despite its key.
    for (const cell of [50, 51, 52]) {
      world.create({ site: { cell }, status: { value: cell === 51 ? 2 : 1 } });
    }
    world.flush();
    const selection = {
      orderBy: [
        ['status', 'value'],
        ['site', 'cell']
      ],
      with: ['site', 'status']
    } as const;
    // Save the Title data in cell order, omitting internal entity IDs.
    const saved = world
      .queryAll({
        orderBy: [['site', 'cell']],
        with: ['site', 'status']
      })
      .map(row => ({ cell: row.site.cell, priority: row.status.value }));
    const reversed = await open();
    try {
      for (const { cell, priority } of saved.reverse()) {
        reversed.create({ site: { cell }, status: { value: priority } });
      }
      reversed.flush();
      notStrictEqual(first(world).id, first(reversed).id);
      for (const candidate of [world, reversed]) {
        deepStrictEqual(candidate.query(selection)?.site.cell, 50);
        deepStrictEqual(
          candidate.queryAll(selection).map(row => row.site.cell),
          [50, 52, 51]
        );
      }
    } finally {
      await reversed.close();
    }
  }
};

for (const [name, check] of Object.entries(checks)) {
  const world = await open();
  try {
    await check(world);
    process.stdout.write(`PASS ${name}\n`);
  } catch (error) {
    process.stderr.write(`FAIL ${name}\n${String(error)}\n`);
    process.exitCode = 1;
  } finally {
    await world.close();
  }
}
