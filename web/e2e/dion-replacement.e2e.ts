import { expect, test, type Page } from '@playwright/test';

import { DION_STORAGE } from '../src/dion/save.ts';

const ready = (page: Page) =>
  expect(page.locator('#screen')).toHaveAttribute('data-state', 'ready');

const command = async (page: Page, line: string) => {
  const input = page.locator('#console-input');
  if (
    (await page.locator('#game-surface').getAttribute('data-console')) !==
    'open'
  ) {
    await page.keyboard.press('`');
  }
  await input.fill(line);
  await input.press('Enter');
};

const save = async (page: Page) => {
  await command(page, 'save 1');
  await expect(page.locator('#console-log')).toContainText('saved slot 1');
};

const checkpoint = (page: Page) =>
  page.evaluate(key => localStorage.getItem(key), DION_STORAGE.resume);

/// Delay one real candidate after construction. Count retirements independently
/// of the UI, including a candidate discarded after the tab regains ownership.
const delayLoad = async (page: Page, failFrame = false) => {
  await page.goto('/dion');
  await ready(page);
  await save(page);
  await page.evaluate(async failFrame => {
    const { TourcraftSession } =
      await import('../src/dion/tourcraftSession.ts');
    const root = document.documentElement.dataset;
    const create = TourcraftSession.create;
    const close = TourcraftSession.prototype.close;
    let delayed: typeof TourcraftSession.prototype | undefined;
    TourcraftSession.prototype.close = async function () {
      await close.call(this);
      const key = this === delayed ? 'candidateClosed' : 'previousClosed';
      root[key] = String(Number(root[key] ?? 0) + 1);
    };
    TourcraftSession.create = new Proxy(create, {
      async apply(target, receiver, args) {
        TourcraftSession.create = create;
        delayed = await Reflect.apply(target, receiver, args);
        if (failFrame) {
          delayed!.planFrame = () => {
            throw new Error('Frame unavailable');
          };
        }
        root['waiting'] = 'yes';
        await new Promise<void>(resolve =>
          window.addEventListener('finish-load', () => resolve(), {
            once: true
          })
        );
        return delayed;
      }
    });
  }, failFrame);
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
  const frame = page.locator('#screen');
  const elapsed = await frame.getAttribute('data-tick');
  const before = await checkpoint(page);
  await page.evaluate(async () => {
    const { SoundLifecycle } = await import('../src/sound/lifecycle.ts');
    const send = SoundLifecycle.prototype.send;
    SoundLifecycle.prototype.send = function (batch) {
      document.documentElement.dataset['firstSound'] ??=
        batch.commands[0]?.kind;
      send.call(this, batch);
    };
  });
  await command(page, 'load 1');
  await expect(page.locator('#console-log')).toContainText(
    'replacement in progress'
  );
  await page.keyboard.press('Escape');
  await page.evaluate(
    () =>
      new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
  await expect(frame).toHaveAttribute('data-tick', elapsed!);
  expect(await checkpoint(page)).toBe(before);
  expect(await root.getAttribute('data-first-sound')).toBeNull();
  await expect(root).not.toHaveAttribute('data-previous-closed', '1');
  await finish(page);
  await expect(root).toHaveAttribute('data-previous-closed', '1');
  await expect(page.locator('#console-log')).toContainText('restored slot 1');
  await expect(root).toHaveAttribute('data-first-sound', 'reset');
  await expect(root).not.toHaveAttribute('data-candidate-closed', '1');
});

test('a Load overtaken by two ownership transfers cannot replace the resumed game', async ({
  context,
  page
}) => {
  await delayLoad(page);
  const other = await context.newPage();
  await other.goto('/dion');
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

test('failed Load and New Game preserve play and the last checkpoint', async ({
  page
}) => {
  await page.goto('/dion');
  await ready(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'SAVE / LOAD' }).click();
  await page.locator('[data-slot="1"] [data-action="save"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  await page.evaluate(async () => {
    const { TourcraftSession } =
      await import('../src/dion/tourcraftSession.ts');
    TourcraftSession.create = async () => {
      throw new Error('World unavailable');
    };
  });
  const before = await checkpoint(page);
  expect(before).not.toBeNull();
  const start = page.locator('#new-game');
  await start.click();
  await start.click();
  await expect(page.locator('#status')).toContainText('World unavailable');
  expect(await checkpoint(page)).toBe(before);
  await page.keyboard.press('Escape');
  await command(page, 'load 1');
  await expect(page.locator('#console-log')).toContainText(
    'load refused: World unavailable'
  );
  await page.keyboard.press('Escape');
  const screen = page.locator('#screen');
  const tick = await screen.getAttribute('data-tick');
  await expect.poll(() => screen.getAttribute('data-tick')).not.toBe(tick);
});

test('failed takeover releases ownership for retry and an invalid record stays protected', async ({
  context,
  page
}) => {
  const owner = await context.newPage();
  await owner.goto('/dion');
  await ready(owner);
  await owner.keyboard.press('Escape');
  await page.goto('/dion');
  await ready(page);
  await page.evaluate(async () => {
    const { TourcraftSession } =
      await import('../src/dion/tourcraftSession.ts');
    const create = TourcraftSession.create;
    TourcraftSession.create = async () => {
      TourcraftSession.create = create;
      throw new Error('World unavailable');
    };
  });
  await page.locator('#take-over').click();
  await expect(page.locator('#status')).toContainText('Takeover failed');
  expect(
    await page.evaluate(
      async name =>
        navigator.locks.request(name, { ifAvailable: true }, lock => !!lock),
      DION_STORAGE.lock
    )
  ).toBe(true);
  await page.evaluate(
    key => localStorage.setItem(key, 'invalid resume'),
    DION_STORAGE.resume
  );
  await page.locator('#take-over').click();
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  await expect(page.locator('#status')).toContainText('Could not resume');
  await page.keyboard.press('Escape');
  await command(page, 'save 1');
  await expect(page.locator('#console-log')).toContainText('Restore a Save');
  expect(await checkpoint(page)).toBe('invalid resume');
});

test('a failed first frame closes only the candidate and resumes play', async ({
  page
}) => {
  await delayLoad(page, true);
  const root = page.locator('html');
  const frame = page.locator('#screen');
  const tick = await frame.getAttribute('data-tick');
  await finish(page);
  await expect(page.locator('#console-log')).toContainText(
    'load refused: Frame unavailable'
  );
  await expect(root).toHaveAttribute('data-candidate-closed', '1');
  expect(await root.getAttribute('data-previous-closed')).toBeNull();
  await expect.poll(() => frame.getAttribute('data-tick')).not.toBe(tick);
});

test('page exit retires both Worlds without publishing a delayed Load', async ({
  page
}) => {
  await delayLoad(page);
  const before = await checkpoint(page);
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide'))
  );
  await finish(page);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-previous-closed', '1');
  await expect(root).toHaveAttribute('data-candidate-closed', '1');
  expect(await checkpoint(page)).toBe(before);
  await expect(page.locator('#console-log')).not.toContainText('restored slot');
});

test('a failed Resident commit keeps the last checkpoint and allows recovery from a Save', async ({
  page
}) => {
  await page.goto('/dion');
  await ready(page);
  await expect
    .poll(async () =>
      Number(await page.locator('#screen').getAttribute('data-tick'))
    )
    .toBeGreaterThan(15);
  await save(page);
  // Inject the fault in the input task so a service pass cannot consume it.
  const before = await page.evaluate(async key => {
    const { World } = await import('@odgn/ecs/world');
    const input = document.querySelector<HTMLInputElement>('#console-input')!;
    input.value = 'get 165';
    const previous = localStorage.getItem(key);
    const flush = World.prototype.flush;
    World.prototype.flush = function () {
      World.prototype.flush = flush;
      flush.call(this);
      throw new Error('failed Resident write');
    };
    input.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        code: 'Enter',
        key: 'Enter'
      })
    );
    return previous;
  }, DION_STORAGE.resume);
  expect(before).not.toBeNull();
  await expect(page.locator('#status')).toContainText('failed Resident write');
  await expect(page.locator('#game-surface')).toHaveAttribute(
    'data-layer',
    'menu'
  );
  expect(await checkpoint(page)).toBe(before);
  await command(page, 'load 1');
  await expect(page.locator('#console-log')).toContainText('restored slot 1');
  await command(page, 'get 165');
  await expect(page.locator('#console-log')).toContainText('took object 165');
});

test('Load refuses a missing stack reference without changing the active game or stored slot', async ({
  page
}) => {
  await page.goto('/dion');
  await ready(page);
  await save(page);
  await command(page, 'get 165');
  const log = page.locator('#console-log');
  await expect(log).toContainText('took object 165');
  const key = DION_STORAGE.save(1);
  const invalid = await page.evaluate(key => {
    const record = JSON.parse(localStorage.getItem(key)!);
    record.snapshot.snapshot.tourcraft.carry.stack.push(50);
    const text = JSON.stringify(record);
    localStorage.setItem(key, text);
    return text;
  }, key);
  await command(page, 'load 1');
  await expect(log).toContainText(
    'carry.stack: no persistent Resident at slot 50'
  );
  await command(page, 'get 165');
  await expect(log).toContainText('object 165 is already carried');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(
    invalid
  );
});
