import { arch, platform } from 'node:os';

import { expect, test } from '@playwright/test';

import { loadFlight } from './damocles-play.ts';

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

for (const title of ['targ', 'damocles', 'damocles-flight', 'dion']) {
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
/// Use the same browser boundaries for all Titles. The first animation
/// callback after menu closure measures installation, before browser paint.
/// Confirm that the loaded game advances outside the timed interval.
for (const [title, path, canvas, clock] of [
  ['targ', '/', '#frame', 'elapsed'],
  ['damocles', '/damocles', '#frame', 'elapsed'],
  ['dion', '/dion', '#screen', 'tick']
] as const) {
  test(title + ' browser', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const ready =
      (title === 'targ' ? '#game-surface' : canvas) + '[data-state="ready"]';
    await page.addInitScript(selector => {
      const observer = new MutationObserver(() => {
        if (document.querySelector(selector)) {
          performance.mark('openingReady');
          observer.disconnect();
        }
      });
      observer.observe(document, {
        attributeFilter: ['data-state'],
        subtree: true
      });
    }, ready);
    await page.goto(path);
    await expect(page.locator(ready)).toHaveCount(1);
    const coldMs = await page.evaluate(
      () => performance.getEntriesByName('openingReady')[0]!.startTime
    );
    const surface = page.locator('#game-surface');
    const frame = page.locator(canvas);
    const progress = () => frame.getAttribute('data-' + clock);
    const skip = async () => {
      if (title === 'dion') {
        await expect
          .poll(async () => Number(await progress()))
          .toBeGreaterThan(10);
        return;
      }
      if (title === 'targ') {
        await page.keyboard.press('Space');
        await page.locator('#departure-skip').click();
      } else {
        await page.locator('#arrival-skip').click();
      }
      await expect(surface).toHaveAttribute('data-arrival', 'done');
    };
    await skip();
    await expect(frame).toHaveAttribute('data-z', /.+/);
    const opening = await frame.getAttribute('data-z');
    await page.keyboard.down('ArrowUp');
    const initial = await progress();
    await expect.poll(progress).not.toBe(initial);
    await expect.poll(() => frame.getAttribute('data-z')).not.toBe(opening);
    await page.keyboard.up('ArrowUp');
    const saves = async () => {
      await page.keyboard.press('Escape');
      await page.locator('button[data-goto="saves"]').click();
    };
    await saves();
    const saved = await frame.getAttribute('data-z');
    expect(saved).not.toBe(opening);
    const slot = '.slot-row[data-slot="1"]';
    await page.locator(slot + ' [data-action="save"]').click();
    const load = slot + ' [data-action="load"]';
    await expect(page.locator(load)).toBeEnabled();
    if (title === 'targ') {
      await expect(page.locator(slot + ' .slot-detail')).toContainText(
        'SURFACE'
      );
    }
    await page.keyboard.press('Escape');
    const time = async (selector: string) => {
      await expect(page.locator(selector)).toBeEnabled();
      return page.evaluate(async selector => {
        const root = document.querySelector<HTMLElement>('#game-surface')!;
        const button = document.querySelector<HTMLButtonElement>(selector)!;
        const start = performance.now();
        button.click();
        do {
          await new Promise(requestAnimationFrame);
        } while (root.dataset['layer'] !== 'none');
        return performance.now() - start;
      }, selector);
    };
    await page.locator('#new-game').click();
    await expect(page.locator('#new-game')).toHaveText('CONFIRM NEW GAME');
    const newGameMs = await time('#new-game');
    await skip();
    await expect(frame).toHaveAttribute('data-z', opening!);
    await saves();
    const loadMs = await time(load);
    await expect(frame).toHaveAttribute('data-z', saved!);
    const loaded = await progress();
    if (title === 'targ') {
      await page.keyboard.press('`');
      const input = page.locator('#console-input');
      await input.fill('goto object 1');
      await input.press('Enter');
      await expect(page.locator('#console-log')).toContainText(
        'moved to object 01'
      );
      await page.keyboard.press('`');
      await page.keyboard.press('KeyB');
      await expect(frame).toHaveAttribute('data-craft', '1');
      await page.keyboard.press('Digit9');
      await page.keyboard.down('ArrowDown');
      await expect(frame).toHaveAttribute('data-mode', 'flying');
      await page.keyboard.up('ArrowDown');
      await page.keyboard.press('KeyF');
    }
    if (title === 'damocles') {
      await expect.poll(progress).not.toBe(loaded);
    }
    const entry = title === 'damocles' ? await loadFlight(page) : null;
    const movement = title === 'dion' ? 'ArrowUp' : 'ArrowRight';
    const startZ = await frame.getAttribute('data-z');
    await page.keyboard.down(movement);
    const intervals = await page.evaluate(async () => {
      const samples: number[] = [];
      let previous = await new Promise<number>(requestAnimationFrame);
      while (samples.length < 120) {
        const now = await new Promise<number>(requestAnimationFrame);
        samples.push(now - previous);
        previous = now;
      }
      return samples;
    });
    await page.keyboard.up(movement);
    if (title !== 'damocles') {
      await expect.poll(progress).not.toBe(loaded);
    }
    if (title === 'targ') {
      await expect(frame).toHaveAttribute('data-mode', 'flying');
      await expect.poll(() => frame.getAttribute('data-z')).not.toBe(startZ);
    }
    if (title === 'damocles') {
      await expect(frame).toHaveAttribute('data-space-position', /.+/);
      expect(await frame.getAttribute('data-space-position')).not.toBe(entry);
    }
    expect(errors).toEqual([]);
    process.stdout.write(
      JSON.stringify({
        coldMs,
        frameIntervalMs: stats(intervals),
        loadMs,
        newGameMs,
        title: title + '-browser'
      }) + '\n'
    );
  });
}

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

test('damocles-occupancy', async ({ page }) => {
  const title = 'damocles-occupancy';
  await page.goto('/e2e/ecs-benchmark.html?' + title);
  const samples = await page.evaluate(async () => {
    const bench = await window.benchmark;
    if (!('occupancy' in bench)) {
      throw new Error('Expected Occupancy commands');
    }
    return bench.occupancy();
  });
  process.stdout.write(
    JSON.stringify({
      boardMs: stats(samples.map(s => s.boardMs)),
      leaveMs: stats(samples.map(s => s.leaveMs)),
      title
    }) + '\n'
  );
});
