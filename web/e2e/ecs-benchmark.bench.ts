import { arch, platform } from 'node:os';

import { expect, test } from '@playwright/test';

const stats = (values: readonly number[]) => {
  if (values.length === 0) {
    throw new Error('No benchmark samples');
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    max: sorted.at(-1)!,
    median:
      sorted.length % 2 === 1
        ? sorted[mid]!
        : (sorted[mid - 1]! + sorted[mid]!) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1]!
  };
};

test('summarises odd and even samples without reordering them', () => {
  expect(stats(Object.freeze([4, 1, 2]))).toEqual({
    max: 4,
    median: 2,
    p95: 4
  });
  expect(stats([4, 1, 3, 2])).toEqual({ max: 4, median: 2.5, p95: 4 });
  expect(() => stats([])).toThrow('No benchmark samples');
});

for (const title of ['targ', 'damocles', 'dion']) {
  test(title, async ({ browser, page }) => {
    const client = await page.context().newCDPSession(page);
    const heap = async () => {
      await client.send('HeapProfiler.collectGarbage');
      return (await client.send('Runtime.getHeapUsage')).usedSize;
    };
    await page.goto(`/e2e/ecs-benchmark.html?${title}`);
    const batch = () =>
      page.evaluate(async () => {
        const bench = await window.benchmark;
        if (!('batch' in bench)) {
          throw new Error('Expected simulation');
        }
        return bench.batch();
      });
    for (let i = 0; i < 5; i++) {
      await batch();
    }
    const before = await heap();
    const samples: Record<string, number>[] = [];
    for (let i = 0; i < 30; i++) {
      samples.push(await batch());
    }
    const heapDeltaBytes = (await heap()) - before;
    const { actual, expected, ...timing } = await page.evaluate(async () => {
      const bench = await window.benchmark;
      if (!('finish' in bench)) {
        throw new Error('Expected simulation');
      }
      return { createMs: bench.createMs, ...(await bench.finish()) };
    });
    expect(actual).toEqual(expected);
    const metrics = Object.fromEntries(
      Object.keys(samples[0]!).map(key => [
        key,
        stats(samples.map(sample => sample[key]!))
      ])
    );
    process.stdout.write(
      JSON.stringify({
        chromium: browser.version(),
        heapDeltaBytes,
        host: `${platform()}-${arch()}`,
        initialHeapBytes: before,
        samples: samples.length,
        title,
        ...timing,
        ...metrics
      }) + '\n'
    );
  });
}

for (const title of [
  'replacement',
  'damocles-replacement',
  'dion-replacement'
]) {
  test(title, async ({ page }) => {
    const client = await page.context().newCDPSession(page);
    const heap = async () => {
      await client.send('HeapProfiler.collectGarbage');
      return (await client.send('Runtime.getHeapUsage')).usedSize;
    };
    await page.goto('/e2e/ecs-benchmark.html?' + title);
    await page.evaluate(async () => {
      await window.benchmark;
    });
    const initial = await heap();
    const retained: number[] = [];
    const loads: number[] = [];
    const starts: number[] = [];
    let peak = 0;
    for (let i = 1; i <= 50; i++) {
      const ms = await page.evaluate(
        async load => {
          const bench = await window.benchmark;
          if (!('build' in bench)) {
            throw new Error('Expected replacement');
          }
          return bench.build(load);
        },
        i % 2 === 0
      );
      (i % 2 === 0 ? loads : starts).push(ms);
      peak = Math.max(peak, await heap());
      await page.evaluate(async () => {
        const bench = await window.benchmark;
        if (!('commit' in bench)) {
          throw new Error('Expected replacement');
        }
        await bench.commit();
      });
      if (i % 10 === 0) {
        retained.push(await heap());
      }
    }
    await page.evaluate(async () => {
      const bench = await window.benchmark;
      if ('close' in bench) {
        await bench.close();
      }
    });
    process.stdout.write(
      JSON.stringify({
        initial,
        loadMs: stats(loads),
        newGameMs: stats(starts),
        peak,
        retained,
        title
      }) + '\n'
    );
  });
}
for (const [title, path] of [
  ['Damocles startup', '/damocles'],
  ['Dion startup', '/dion']
] as const) {
  test(title, async ({ page }) => {
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        if (document.querySelector('canvas[data-state="ready"]')) {
          performance.mark('openingReady');
          observer.disconnect();
        }
      });
      observer.observe(document, {
        attributeFilter: ['data-state'],
        subtree: true
      });
    });
    await page.goto(path);
    await expect(page.locator('canvas[data-state="ready"]')).toHaveCount(1);
    const coldMs = await page.evaluate(
      () => performance.getEntriesByName('openingReady')[0]!.startTime
    );
    process.stdout.write(JSON.stringify({ coldMs, title }) + '\n');
  });
}
test('interactive Targ loading', async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('#game-surface[data-state="ready"]')) {
        performance.mark('openingReady');
        observer.disconnect();
      }
    });
    observer.observe(document, {
      attributeFilter: ['data-state'],
      attributes: true,
      subtree: true
    });
  });
  await page.goto('/');
  const surface = page.locator('#game-surface');
  await expect(surface).toHaveAttribute('data-state', 'ready');
  const coldMs = await page.evaluate(
    () => performance.getEntriesByName('openingReady')[0]!.startTime
  );
  const skip = async () => {
    await page.keyboard.press('Space');
    await page.locator('#departure-skip').click();
    await expect(surface).toHaveAttribute('data-arrival', 'done');
  };
  await skip();
  const frame = page.locator('#frame');
  const opening = await frame.getAttribute('data-z');
  await page.keyboard.down('ArrowUp');
  await expect.poll(() => frame.getAttribute('data-z')).not.toBe(opening);
  await page.keyboard.up('ArrowUp');
  const saves = async () => {
    await page.keyboard.press('Escape');
    await page.locator('button[data-goto="saves"]').click();
  };
  await saves();
  const saved = await frame.getAttribute('data-z');
  const slot = page.locator('.slot-row[data-slot="1"]');
  await slot.locator('[data-action="save"]').click();
  await expect(slot.locator('.slot-detail')).toContainText('SURFACE');
  await page.keyboard.press('Escape');
  const newGame = page.locator('#new-game');
  await newGame.click();
  await expect(newGame).toHaveText('CONFIRM NEW GAME');
  // Start inside the click handler's task, excluding Playwright actionability waits.
  const time = (selector: string, z: string | null) =>
    page.evaluate(
      ({ selector, z }) =>
        new Promise<number>(resolve => {
          const root = document.querySelector<HTMLElement>('#game-surface')!;
          const canvas = document.querySelector<HTMLElement>('#frame')!;
          const before = performance.now();
          document.querySelector<HTMLButtonElement>(selector)!.click();
          let elapsed: string | undefined;
          const inspect = () => {
            if (root.dataset['layer'] === 'none') {
              if (z === null && root.dataset['departure'] === 'carousel') {
                resolve(performance.now() - before);
                return;
              }
              if (z !== null && canvas.dataset['z'] === z) {
                if (
                  elapsed !== undefined &&
                  Number(canvas.dataset['elapsed']) > Number(elapsed)
                ) {
                  resolve(performance.now() - before);
                  return;
                }
                elapsed = canvas.dataset['elapsed'];
              }
            }
            requestAnimationFrame(inspect);
          };
          requestAnimationFrame(inspect);
        }),
      { selector, z }
    );
  const newGameMs = await time('#new-game', null);
  await skip();
  await expect(frame).toHaveAttribute('data-z', opening!);
  await saves();
  const loadMs = await time(
    '.slot-row[data-slot="1"] [data-action="load"]',
    saved!
  );
  // Sample live presentation separately from the simulation-only Step budget.
  await page.keyboard.down('ArrowUp');
  const intervals = await page.evaluate(async () => {
    const frames = [];
    let previous: number | undefined;
    while (frames.length < 120) {
      const now = await new Promise<number>(resolve =>
        requestAnimationFrame(resolve)
      );
      if (previous !== undefined) {
        frames.push(now - previous);
      }
      previous = now;
    }
    return frames;
  });
  await page.keyboard.up('ArrowUp');
  await expect.poll(() => frame.getAttribute('data-z')).not.toBe(saved);
  process.stdout.write(
    JSON.stringify({
      coldMs,
      frameIntervalMs: stats(intervals),
      loadMs,
      newGameMs,
      title: 'loading'
    }) + '\n'
  );
});

for (const title of ['damocles-residents', 'dion-residents']) {
  test(title, async ({ page }) => {
    await page.goto('/e2e/ecs-benchmark.html?' + title);
    const samples = await page.evaluate(async () => {
      const bench = await window.benchmark;
      if (!('commands' in bench)) {
        throw new Error('Expected Resident commands');
      }
      return bench.commands();
    });
    process.stdout.write(
      JSON.stringify({
        bulkPlacementMs: stats(samples.map(sample => sample.bulkPlacementMs)),
        dropMs: stats(samples.map(sample => sample.dropMs)),
        takeMs: stats(samples.map(sample => sample.takeMs)),
        title
      }) + '\n'
    );
  });
}
test('Dion menu replacement', async ({ page }) => {
  await page.goto('/dion');
  const screen = page.locator('#screen');
  await expect(screen).toHaveAttribute('data-state', 'ready');
  await expect
    .poll(async () => Number(await screen.getAttribute('data-tick')))
    .toBeGreaterThan(10);
  const saves = async () => {
    await page.keyboard.press('Escape');
    await page.locator('button[data-goto="saves"]').click();
  };
  await saves();
  const slot = '.slot-row[data-slot="1"]';
  await page.locator(slot + ' [data-action="save"]').click();
  await page.keyboard.press('Escape');
  // The observer runs after the installation task has drawn the prepared frame.
  // Start inside the page to exclude automation and button actionability waits.
  const time = (selector: string) =>
    page.evaluate(selector => {
      const surface = document.querySelector<HTMLElement>('#game-surface')!;
      const button = document.querySelector<HTMLButtonElement>(selector)!;
      return new Promise<number>(resolve => {
        const observer = new MutationObserver(() => {
          if (surface.dataset['layer'] === 'none') {
            const elapsed = performance.now() - start;
            observer.disconnect();
            resolve(elapsed);
          }
        });
        observer.observe(surface, { attributeFilter: ['data-layer'] });
        const start = performance.now();
        button.click();
      });
    }, selector);
  await page.locator('#new-game').click();
  await expect(page.locator('#new-game')).toHaveText('CONFIRM NEW GAME');
  const newGameMs = await time('#new-game');
  await saves();
  const loadMs = await time(slot + ' [data-action="load"]');
  process.stdout.write(
    JSON.stringify({ loadMs, newGameMs, title: 'Dion menu replacement' }) + '\n'
  );
});
