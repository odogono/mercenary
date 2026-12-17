import { arch, platform } from 'node:os';

import { expect, test } from '@playwright/test';

const stats = (values: number[]) => {
  values.sort((a, b) => a - b);
  return {
    median: (values[values.length / 2 - 1]! + values[values.length / 2]!) / 2,
    p95: values[Math.ceil(values.length * 0.95) - 1]
  };
};

for (const title of ['targ', 'damocles', 'dion']) {
  test(title, async ({ browser, page }) => {
    const client = await page.context().newCDPSession(page);
    const heap = async () => {
      await client.send('HeapProfiler.collectGarbage');
      return (await client.send('Runtime.getHeapUsage')).usedSize;
    };
    await page.goto(`/e2e/ecs-benchmark.html?${title}`);
    const batch = () =>
      page.evaluate(async () => (await window.benchmark).batch());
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
      return { createMs: bench.createMs, ...bench.finish() };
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
        samples: samples.length,
        title,
        ...timing,
        ...metrics
      }) + '\n'
    );
  });
}
