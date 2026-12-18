import { expect, test } from 'bun:test';

import { SessionReplacement } from '../src/shell/replacement.ts';

const ownsPlay = () => true;

test('a failed replacement keeps live play and rejects overlapping requests', async () => {
  const replacement = new SessionReplacement();
  const candidate = Promise.withResolvers<undefined>();
  let installs = 0;
  const install = () => {
    installs++;
  };
  const first = replacement.run(ownsPlay, () => candidate.promise, install);
  expect(replacement.pending).toBeTrue();
  await expect(
    replacement.run(ownsPlay, async () => undefined, install)
  ).rejects.toThrow('unavailable');
  candidate.reject(new Error('construction failed'));
  await expect(first).rejects.toThrow('construction failed');
  expect(installs).toBe(0);
  expect(replacement.pending).toBeFalse();
  await replacement.run(ownsPlay, async () => undefined, install);
  expect(installs).toBe(1);
});

test('regaining ownership cannot revive a stale Load or clear the next request', async () => {
  const replacement = new SessionReplacement();
  const next = Promise.withResolvers<undefined>();
  const events: string[] = [];
  const stale = replacement.run(
    ownsPlay,
    async () => ({
      session: {
        close: async () => {
          events.push('closed');
        }
      }
    }),
    () => {
      events.push('stale');
    }
  );
  replacement.invalidate();
  const current = replacement.run(
    ownsPlay,
    () => next.promise,
    () => {
      events.push('installed');
    }
  );
  await expect(stale).rejects.toThrow('ownership changed');
  expect(replacement.pending).toBeTrue();
  expect(events).toEqual(['closed']);
  next.resolve(undefined);
  await current;
  expect(events).toEqual(['closed', 'installed']);
});
