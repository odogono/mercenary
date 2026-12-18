import { expect, type Page } from '@playwright/test';

/// Exercises `@odgn/ecs` through a page's own `<script type="importmap">`:
/// verifies entry points and transitive chunks load cleanly, async World
/// construction succeeds, and post-load queries, removals, savepoints and
/// deterministic ordering all settle synchronously.
export const verifyEcsBrowserDelivery = async (
  page: Page,
  routePath: string,
  basePrefix: '' | '/mercenary'
): Promise<void> => {
  const failures: string[] = [];
  const ecsPaths = new Set<string>();
  const expectedPrefix = `${basePrefix}/node_modules/@odgn/ecs/dist/`;

  page.on('pageerror', error => failures.push(error.message));
  page.on('requestfailed', request =>
    failures.push(`${request.failure()?.errorText} ${request.url()}`)
  );
  page.on('response', response => {
    const status = response.status();
    const url = response.url();
    if (status >= 400) {
      failures.push(`${status} ${url}`);
      return;
    }
    const pathname = new URL(url).pathname;
    if (pathname.startsWith(expectedPrefix)) {
      ecsPaths.add(pathname);
    }
  });

  await page.goto(routePath);
  await page.waitForLoadState('networkidle');

  const outcome = await page.evaluate(async () => {
    const [rootModule, componentModule, worldModule] = await Promise.all([
      import('@odgn/ecs'),
      import('@odgn/ecs/component'),
      import('@odgn/ecs/world')
    ]);
    const { defineComponent, removeComponent, s } = componentModule;
    const { createWorld } = worldModule;

    const site = defineComponent({ id: 'site', schema: { cell: s.int() } });
    const status = defineComponent({
      id: 'status',
      schema: { value: s.int() }
    });

    // Asynchronous World construction.
    const world = await createWorld([site, status]);
    const forwardWorld = await createWorld([site, status]);
    const reversed = await createWorld([site, status]);

    try {
      // Everything after construction runs synchronously with no `await`.
      const runSynchronousChecks = () => {
        // 1. Pending component membership (#75).
        const added = world.create({ site: { cell: 1 } });
        world.flush();
        added.status = { value: 1 };
        const pendingAdded = world
          .queryAll({ orderBy: [['status', 'value']], with: ['status'] })
          .map(row => row.status.value);
        world.flush();
        const storedAdded = world
          .queryAll({ orderBy: [['status', 'value']], with: ['status'] })
          .map(row => row.status.value);

        // 2. Pending filters and ascending ordering (#75).
        world.create({ site: { cell: 2 }, status: { value: 2 } });
        world.flush();
        world.query({
          orderBy: [['site', 'cell']],
          with: ['site', 'status']
        })!.status.value = 3;
        const readFilterOrder = () => ({
          newValue: world
            .queryAll({ where: [['status', 'value', 3]], with: ['status'] })
            .map(row => row.status.value),
          oldValue: world
            .queryAll({ where: [['status', 'value', 1]], with: ['status'] })
            .map(row => row.status.value),
          ordered: world
            .queryAll({ orderBy: [['status', 'value']], with: ['status'] })
            .map(row => row.status.value)
        });
        const pendingFilter = readFilterOrder();
        world.flush();
        const storedFilter = readFilterOrder();

        // 3. Pending component removal survives read and flush (#76).
        const firstRow = world.query({
          orderBy: [['site', 'cell']],
          with: ['site', 'status']
        })!;
        removeComponent(firstRow, 'status');
        const readRemoval = () => ({
          withoutStatus: world.queryAll({
            with: ['site'],
            without: ['status']
          }).length,
          withStatus: world.queryAll({ with: ['status'] }).length
        });
        const pendingRemoval = readRemoval();
        world.flush();
        const storedRemoval = readRemoval();

        // 4. Synchronous savepoint commit & rollback.
        const committed = world.inSavepoint('commit', () => {
          const row = world.query({
            orderBy: [['site', 'cell']],
            with: ['site', 'status']
          })!;
          row.status.value = 7;
          world.flush();
          return world.query({
            orderBy: [['site', 'cell']],
            with: ['site', 'status']
          })!.status.value;
        });
        let rolledBack = false;
        try {
          world.inSavepoint('abort', () => {
            const row = world.query({
              orderBy: [['site', 'cell']],
              with: ['site', 'status']
            })!;
            row.status.value = 99;
            removeComponent(row, 'status');
            world.flush();
            throw new Error('abort');
          });
        } catch {
          rolledBack = true;
        }
        const afterRollback = world.query({
          orderBy: [['site', 'cell']],
          with: ['site', 'status']
        })!.status.value;

        // 5. Deterministic tie-breaking across reversed allocation order.
        const tieSelection = {
          orderBy: [
            ['status', 'value'],
            ['site', 'cell']
          ],
          with: ['site', 'status']
        } as const;
        const forward = [50, 51, 52];
        for (const cell of forward) {
          forwardWorld.create({
            site: { cell },
            status: { value: cell === 51 ? 2 : 1 }
          });
        }
        forwardWorld.flush();
        for (const cell of [...forward].reverse()) {
          reversed.create({
            site: { cell },
            status: { value: cell === 51 ? 2 : 1 }
          });
        }
        reversed.flush();

        const forwardCells = forwardWorld
          .queryAll(tieSelection)
          .map(row => row.site.cell);
        const reversedCells = reversed
          .queryAll(tieSelection)
          .map(row => row.site.cell);
        const forwardId = forwardWorld.query({
          where: [['site', 'cell', 50]],
          with: ['site']
        })!.id;
        const reversedId = reversed.query({
          where: [['site', 'cell', 50]],
          with: ['site']
        })!.id;

        return {
          afterRollback,
          committed,
          forwardCells,
          idsDiffer: forwardId !== reversedId,
          pendingAdded,
          pendingFilter,
          pendingRemoval,
          reversedCells,
          rolledBack,
          rootMatchesComponent: rootModule.defineComponent === defineComponent,
          storedAdded,
          storedFilter,
          storedRemoval
        };
      };

      return runSynchronousChecks();
    } finally {
      await world.close();
      await forwardWorld.close();
      await reversed.close();
    }
  });

  expect(failures).toEqual([]);
  expect(ecsPaths.has(`${expectedPrefix}index.js`)).toBe(true);
  expect(ecsPaths.has(`${expectedPrefix}world/index.js`)).toBe(true);
  expect(
    [...ecsPaths].some(path => path.startsWith(`${expectedPrefix}chunks/`))
  ).toBe(true);

  expect(outcome).toEqual({
    afterRollback: 7,
    committed: 7,
    forwardCells: [50, 52, 51],
    idsDiffer: true,
    pendingAdded: [1],
    pendingFilter: { newValue: [3], oldValue: [], ordered: [2, 3] },
    pendingRemoval: { withoutStatus: 1, withStatus: 1 },
    reversedCells: [50, 52, 51],
    rolledBack: true,
    rootMatchesComponent: true,
    storedAdded: [1],
    storedFilter: { newValue: [3], oldValue: [], ordered: [2, 3] },
    storedRemoval: { withoutStatus: 1, withStatus: 1 }
  });
};
