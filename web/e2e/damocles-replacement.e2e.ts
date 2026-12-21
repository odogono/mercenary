import { expect, test, type Page } from '@playwright/test';

import { DAMOCLES_RESUME_KEY, ready, run } from './damocles-play.ts';

const checkpoint = (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), DAMOCLES_RESUME_KEY);

/// Delay one real candidate after construction. Count retirements independently
/// of the UI, including a candidate discarded after the tab regains ownership.
const delayLoad = async (page: Page) => {
  await page.goto('/damocles');
  await ready(page);
  expect(await run(page, 'save 1')).toContain('saved slot 1');
  await page.evaluate(async () => {
    const { DamoclesSession } = await import('../src/damocles/session.ts');
    const root = document.documentElement.dataset;
    const create = DamoclesSession.create.bind(DamoclesSession);
    const close = DamoclesSession.prototype.close;
    let delayed: typeof DamoclesSession.prototype | undefined;
    DamoclesSession.prototype.close = async function () {
      await close.call(this);
      const key = this === delayed ? 'candidateClosed' : 'previousClosed';
      root[key] = String(Number(root[key] ?? 0) + 1);
    };
    DamoclesSession.create = async (...args) => {
      DamoclesSession.create = create;
      delayed = await create(...args);
      root['waiting'] = 'yes';
      await new Promise<void>(resolve =>
        window.addEventListener('finish-load', () => resolve(), { once: true })
      );
      return delayed;
    };
  });
  const input = page.locator('#console-input');
  await input.fill('load 1');
  await input.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-waiting', 'yes');
  await expect(page.locator('#console-log')).not.toContainText('restored slot');
};

const finish = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('finish-load')));

test('Load pauses play, rejects overlap and retires the previous World on success', async ({
  page
}) => {
  await delayLoad(page);
  const root = page.locator('html');
  const frame = page.locator('#frame');
  const elapsed = await frame.getAttribute('data-elapsed');
  expect(await run(page, 'load 1')).toContain('before continuing');
  await page.keyboard.press('Escape');
  await page.evaluate(
    () =>
      new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
  await expect(frame).toHaveAttribute('data-elapsed', elapsed!);
  await expect(root).not.toHaveAttribute('data-previous-closed', '1');
  await finish(page);
  await expect(root).toHaveAttribute('data-previous-closed', '1');
  await expect(page.locator('#console-log')).toContainText('restored slot 1');
  await expect(root).not.toHaveAttribute('data-candidate-closed', '1');
});

test('a Load overtaken by two ownership transfers cannot replace the resumed game', async ({
  context,
  page
}) => {
  await delayLoad(page);
  const other = await context.newPage();
  await other.goto('/damocles');
  await other.locator('#take-over').click();
  await expect(page.locator('#page-ownership')).toBeVisible();
  await expect(other.locator('#page-ownership')).toBeHidden();
  await page.locator('#take-over').click();
  await expect(page.locator('#page-ownership')).toBeHidden();
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-previous-closed', '1');
  await finish(page);
  await expect(root).toHaveAttribute('data-candidate-closed', '1');
  await expect(root).toHaveAttribute('data-previous-closed', '1');
  await expect(page.locator('#console-log')).not.toContainText('restored slot');
});

test('failed Load and New Game preserve the playable session and checkpoint', async ({
  page
}) => {
  await page.goto('/damocles');
  await ready(page);
  expect(await run(page, 'save 1')).toContain('saved slot 1');
  const saved = await checkpoint(page);
  expect(saved).not.toBeNull();
  await page.evaluate(async () => {
    const { DamoclesSession } = await import('../src/damocles/session.ts');
    DamoclesSession.create = async () => {
      throw new Error('World unavailable');
    };
  });
  expect(await run(page, 'load 1')).toContain('World unavailable');
  expect(await checkpoint(page)).toBe(saved);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const before = await checkpoint(page);
  const start = page.locator('#new-game');
  await start.click();
  await start.click();
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  expect(await checkpoint(page)).toBe(before);
  await page.keyboard.press('Escape');
  const frame = page.locator('#frame');
  const elapsed = await frame.getAttribute('data-elapsed');
  await expect.poll(() => frame.getAttribute('data-elapsed')).not.toBe(elapsed);
});

test('retirement failure is reported separately from a successful Load', async ({
  page
}) => {
  await page.goto('/damocles');
  await ready(page);
  expect(await run(page, 'save 1')).toContain('saved slot 1');
  await page.evaluate(async () => {
    const { DamoclesSession } = await import('../src/damocles/session.ts');
    const close = DamoclesSession.prototype.close;
    DamoclesSession.prototype.close = async function () {
      DamoclesSession.prototype.close = close;
      await close.call(this);
      throw new Error('retirement failed');
    };
  });
  const reported = page.waitForEvent('pageerror');
  expect(await run(page, 'load 1')).toContain('restored slot 1');
  expect((await reported).message).toContain('Could not close ECS World');
  await expect(page.locator('#console-log')).not.toContainText('load refused');
});

test('takeover closes the fallback session and protects an invalid record', async ({
  context,
  page
}) => {
  const owner = await context.newPage();
  await owner.goto('/damocles');
  await ready(owner);
  await owner.keyboard.press('Escape');
  await page.goto('/damocles');
  await expect(page.locator('#page-ownership')).toBeVisible();
  await page.evaluate(async key => {
    const { DamoclesSession } = await import('../src/damocles/session.ts');
    const create = DamoclesSession.create.bind(DamoclesSession);
    DamoclesSession.create = async (...args) => {
      const candidate = await create(...args);
      const close = candidate.close.bind(candidate);
      candidate.close = async () => {
        await close();
        document.documentElement.dataset['candidateClosed'] = 'yes';
      };
      return candidate;
    };
    localStorage.setItem(key, 'invalid resume');
  }, DAMOCLES_RESUME_KEY);
  await page.locator('#take-over').click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-candidate-closed',
    'yes'
  );
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  await expect(page.locator('#status')).toContainText('COULD NOT RESUME');
  expect(await checkpoint(page)).toBe('invalid resume');
});

test('a Resident write fault protects Session Resume and permits recovery from a Save', async ({
  page
}) => {
  await page.goto('/damocles');
  await ready(page);
  expect(await run(page, 'save 1')).toContain('saved slot 1');
  const previous = await checkpoint(page);
  expect(previous).not.toBeNull();
  await page.evaluate(async () => {
    const { World } = await import('@odgn/ecs/world');
    const flush = World.prototype.flush;
    World.prototype.flush = function () {
      World.prototype.flush = flush;
      flush.call(this);
      throw new Error('failed Resident write');
    };
  });
  expect(await run(page, 'get 92')).toContain('Damocles session stopped');
  expect(await checkpoint(page)).toBe(previous);
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  await page.keyboard.press('Escape');
  await page.locator('button[data-goto="saves"]').click();
  await page.locator('.slot-row[data-slot="1"] [data-action="load"]').click();
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'none'
  );
  expect(await run(page, 'get 92')).toContain('took object 92');
});
