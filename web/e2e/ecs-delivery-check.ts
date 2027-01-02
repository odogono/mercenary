import { readFile } from 'node:fs/promises';

import { expect, type Page } from '@playwright/test';

import { damoclesSaveSlot, loadFlight } from './damocles-play.ts';

/// Exercises `@odgn/ecs` through a Title document's own `<script type="importmap">`:
/// verifies entry points and transitive chunks load cleanly, async World
/// construction succeeds, post-load World operations settle synchronously, and
/// the Title document remains error-free and responsive afterwards.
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
  await expect(page.locator('canvas').first()).toBeVisible();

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
    const open = () => createWorld([site, status]);
    type Candidate = Awaited<ReturnType<typeof open>>;

    const first = (target: Candidate) =>
      target.query({ orderBy: [['site', 'cell']], with: ['site', 'status'] })!;
    const values = (target: Candidate) =>
      target
        .queryAll({ orderBy: [['status', 'value']], with: ['status'] })
        .map(row => row.status.value);

    // Asynchronous World construction.
    const world = await open();
    const forwardWorld = await open();
    const reversedWorld = await open();

    try {
      // Everything after construction runs synchronously with no `await`.
      const runSynchronousChecks = () => {
        // 1. Pending component membership (#75).
        const added = world.create({ site: { cell: 1 } });
        world.flush();
        added.status = { value: 1 };
        const pendingAdded = values(world);
        world.flush();
        const storedAdded = values(world);

        // 2. Pending filters and ascending ordering (#75).
        world.create({ site: { cell: 2 }, status: { value: 2 } });
        world.flush();
        first(world).status.value = 3;
        const readFilterOrder = () => ({
          newValue: world
            .queryAll({ where: [['status', 'value', 3]], with: ['status'] })
            .map(row => row.status.value),
          oldValue: world
            .queryAll({ where: [['status', 'value', 1]], with: ['status'] })
            .map(row => row.status.value),
          ordered: values(world)
        });
        const pendingFilter = readFilterOrder();
        world.flush();
        const storedFilter = readFilterOrder();

        // 3. Pending component removal survives read and flush (#76).
        removeComponent(first(world), 'status');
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

        // 4. Synchronous savepoint commit and rollback.
        const committed = world.inSavepoint('commit', () => {
          first(world).status.value = 7;
          world.flush();
          return first(world).status.value;
        });
        let rolledBack = false;
        try {
          world.inSavepoint('abort', () => {
            const row = first(world);
            row.status.value = 99;
            removeComponent(row, 'status');
            world.flush();
            throw new Error('abort');
          });
        } catch {
          rolledBack = true;
        }
        const afterRollback = first(world).status.value;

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
          reversedWorld.create({
            site: { cell },
            status: { value: cell === 51 ? 2 : 1 }
          });
        }
        reversedWorld.flush();

        const forwardCells = forwardWorld
          .queryAll(tieSelection)
          .map(row => row.site.cell);
        const reversedCells = reversedWorld
          .queryAll(tieSelection)
          .map(row => row.site.cell);
        const idsDiffer =
          forwardWorld.query({ where: [['site', 'cell', 50]], with: ['site'] })!
            .id !==
          reversedWorld.query({
            where: [['site', 'cell', 50]],
            with: ['site']
          })!.id;

        return {
          afterRollback,
          committed,
          forwardCells,
          idsDiffer,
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

      const checks = runSynchronousChecks();
      // Confirm the Title page's frame loop stays alive after the ECS checks.
      const frameTicked = await new Promise<boolean>(resolve =>
        requestAnimationFrame(() => resolve(true))
      );
      return { ...checks, frameTicked };
    } finally {
      await world.close();
      await forwardWorld.close();
      await reversedWorld.close();
    }
  });

  // Exercise the actual Targ session under both import maps. A selected
  // Drop must leave the other Resident carried.
  if (routePath === `${basePrefix}/`) {
    await expect(page.locator('#game-surface')).toHaveAttribute(
      'data-state',
      'ready'
    );
    await page.keyboard.press('Space');
    await page.locator('#departure-skip').click();
    await expect(page.locator('#game-surface')).toHaveAttribute(
      'data-arrival',
      'done'
    );
    const frame = page.locator('#frame');
    await expect(frame).toHaveAttribute('data-craft', '');
    const z = await frame.getAttribute('data-z');
    const heading = await frame.getAttribute('data-heading');
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('ArrowRight');
    await expect.poll(() => frame.getAttribute('data-z')).not.toBe(z);
    await expect
      .poll(() => frame.getAttribute('data-heading'))
      .not.toBe(heading);
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('ArrowUp');
    await page.keyboard.press('`');
    const input = page.locator('#console-input');
    const log = page.locator('#console-log');
    for (const [command, response] of [
      ['get 25', 'took object 25'],
      ['get 46', 'took object 46'],
      ['drop 25', 'dropped (25)'],
      ['get 46', 'object 46 is already carried'],
      ['drop 46', 'dropped (46)'],
      ['inventory', 'inventory is empty'],
      ['goto object 1', 'moved to object 01']
    ] as const) {
      await input.fill(command);
      await input.press('Enter');
      await expect(log).toContainText(response);
    }
    await page.keyboard.press('`');
    await page.keyboard.press('KeyB');
    await expect(frame).toHaveAttribute('data-craft', '1');
    await page.keyboard.press('KeyL');
    await expect(frame).toHaveAttribute('data-craft', '');
    await page.keyboard.press('KeyB');
    await expect(frame).toHaveAttribute('data-craft', '1');
    // Dive from a known altitude. A crash returns control on foot beside
    // the parked Dart, which can be boarded again for takeoff.
    await page.keyboard.press('`');
    await input.fill('goto 8 8 1024');
    await input.press('Enter');
    await expect(log).toContainText('moved to cell 08-08 at height 1024');
    await page.keyboard.press('`');
    await expect(frame).toHaveAttribute('data-mode', 'flying');
    await page.keyboard.down('ArrowUp');
    await page.keyboard.press('Digit9');
    await expect(frame).toHaveAttribute('data-craft', '');
    await page.keyboard.up('ArrowUp');
    await expect(frame).toHaveAttribute('data-mode', 'grounded');
    await expect(frame).toHaveAttribute('data-throttle', '0');
    await page.keyboard.press('KeyB');
    await expect(frame).toHaveAttribute('data-craft', '1');
    const ground = Number(await frame.getAttribute('data-y'));
    await page.keyboard.press('Digit9');
    await expect(frame).toHaveAttribute('data-throttle', '9');
    await page.keyboard.down('ArrowDown');
    await expect(frame).toHaveAttribute('data-mode', 'flying');
    await page.keyboard.up('ArrowDown');
    await expect
      .poll(async () => Number(await frame.getAttribute('data-y')))
      .toBeGreaterThan(ground);
    await page.keyboard.press('Space');
    await expect(frame).toHaveAttribute('data-throttle', '0');
  }

  if (routePath.replace(/\/$/, '') === `${basePrefix}/damocles`) {
    await expect(page.locator('#frame')).toHaveAttribute('data-state', 'ready');
    await page.locator('#arrival-skip').click();
    await page.keyboard.press('`');
    const input = page.locator('#console-input');
    for (const [slot, name] of [
      [2, 'occupancy'],
      [3, 'walking']
    ] as const) {
      const value = await readFile(
        new URL(`../test/fixtures/damocles-${name}.save.json`, import.meta.url),
        'utf8'
      );
      await page.evaluate(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: damoclesSaveSlot(slot), value }
      );
    }
    for (const [command, response] of [
      ['get 92', 'took object 92'],
      ['save 1', 'saved slot 1'],
      ['load 1', 'restored slot 1'],
      ['get 92', 'already carried'],
      ['load 2', 'restored slot 2']
    ] as const) {
      await input.fill(command);
      await input.press('Enter');
      await expect(page.locator('#console-log')).toContainText(response);
    }
    await page.keyboard.press('`');
    const frame = page.locator('#frame');
    await expect(frame).toHaveAttribute('data-occupancy', 'object-slot-5');
    await page.keyboard.press('KeyL');
    await expect(frame).toHaveAttribute('data-occupancy', '');
    await page.keyboard.press('KeyB');
    await expect(frame).toHaveAttribute('data-occupancy', 'object-slot-5');
    // Resume just outside the Spaceport with one unit of door travel left.
    await page.keyboard.press('`');
    await input.fill('load 3');
    await input.press('Enter');
    await expect(page.locator('#console-log')).toContainText('restored slot 3');
    await page.keyboard.press('`');
    await expect(frame).toHaveAttribute('data-occupancy', '');
    await expect(frame).toHaveAttribute(
      'data-structure-instance',
      'eris-surface-87'
    );
    await expect(frame).toHaveAttribute('data-region', '2');
    await page.keyboard.down('ArrowUp');
    try {
      await expect(frame).toHaveAttribute('data-region', '0');
    } finally {
      await page.keyboard.up('ArrowUp');
    }
    const heading = await frame.getAttribute('data-heading');
    await page.keyboard.down('ArrowRight');
    try {
      await expect
        .poll(() => frame.getAttribute('data-heading'))
        .not.toBe(heading);
    } finally {
      await page.keyboard.up('ArrowRight');
    }
    const entry = await loadFlight(page);
    await expect
      .poll(() => frame.getAttribute('data-space-position'))
      .not.toBe(entry);
    await page.keyboard.press('KeyL');
    const afterLeave = await frame.getAttribute('data-space-position');
    await expect
      .poll(() => frame.getAttribute('data-space-position'))
      .not.toBe(afterLeave);
    await expect(frame).toHaveAttribute('data-occupancy', 'object-slot-3');
  }

  if (routePath.replace(/\/$/, '') === `${basePrefix}/dion`) {
    await expect(page.locator('#screen')).toHaveAttribute(
      'data-state',
      'ready'
    );
    await expect
      .poll(async () =>
        Number(await page.locator('#screen').getAttribute('data-tick'))
      )
      .toBeGreaterThan(11);
    await page.keyboard.press('`');
    const input = page.locator('#console-input');
    for (const [command, response] of [
      ['get 165', 'took object 165'],
      ['save 1', 'saved slot 1'],
      ['load 1', 'restored slot 1'],
      ['get 165', 'object 165 is already carried']
    ] as const) {
      await input.fill(command);
      await input.press('Enter');
      await expect(page.locator('#console-log')).toContainText(response);
    }
  }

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
    frameTicked: true,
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
