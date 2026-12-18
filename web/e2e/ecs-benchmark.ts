import { createCore } from '@northtalk/ts/lean';

import { DamoclesSession } from '../src/damocles/session.ts';
import { damoclesTitle } from '../src/damocles/title.ts';
import { dionTitle } from '../src/dion/title.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { intent, type Intent } from '../src/gameCore/index.ts';
import { fetchAssets, fetchReader, load } from '../src/payload/load.ts';
import type { SaveSnapshot } from '../src/session/save.ts';
import { SiteLedger, openTargWorld } from '../src/session/sites.ts';
import { FixedStepClock } from '../src/shell/clock.ts';
import { createWalkabout, requiredSettings } from '../src/shell/session.ts';
import type { PayloadDocument } from '../src/shell/title.ts';

const core = createCore();
const required = async (path: string) => {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`${path} answered HTTP ${response.status}`);
  }
  return response.text();
};
const read = async (path: string): Promise<PayloadDocument> => {
  const text = await required(path);
  return { text, value: JSON.parse(text) };
};

/// Saving increments NorthTalk's private counter. Compare its continuation instead.
const comparable = (record: unknown) =>
  JSON.parse(
    JSON.stringify(record, (key, value) =>
      key === 'group' && typeof value === 'string'
        ? Array.from(
            core.stateFingerprint(
              Uint8Array.from(atob(value), c => c.charCodeAt(0))
            )
          )
        : value
    )
  );

interface Session {
  advance(seconds: number): unknown;
  close?(): Promise<void>;
  intent: Intent;
  readonly snapshot: unknown;
}

const measure = (count: number, run: () => void) => {
  const start = performance.now();
  for (let i = 0; i < count; i++) {
    run();
  }
  return (performance.now() - start) / count;
};

/// One simulated second per batch, with the same input sequence for both
/// uninterrupted and restored play. Content and module loading finish first.
const workload = async <S extends Session, R>(
  create: (saved?: R) => S | Promise<S>,
  capture: (session: S) => R,
  drain?: (session: S) => void
) => {
  const hz = Math.round(1 / FixedStepClock.stepSeconds);
  const start = performance.now();
  const session = await create();
  const createMs = performance.now() - start;
  const input = intent({ turn: 1, walk: 1 });
  const advance = (target: S) => {
    target.intent = input;
    target.advance(FixedStepClock.stepSeconds);
    drain?.(target);
  };
  return {
    batch() {
      let slowestStepMs = 0;
      const advanceMs = measure(hz, () => {
        const before = performance.now();
        advance(session);
        slowestStepMs = Math.max(slowestStepMs, performance.now() - before);
      });
      const snapshotMs = measure(256, () => {
        void session.snapshot;
      });
      return { advanceMs, slowestStepMs, snapshotMs };
    },
    createMs,
    async finish() {
      const captureMs = measure(16, () => capture(session));
      const record = capture(session);
      const before = performance.now();
      const copies = [];
      for (let i = 0; i < 5; i++) {
        copies.push(await create(record));
      }
      const restoreMs = (performance.now() - before) / 5;
      const restored = copies[0]!;
      for (let i = 0; i < hz; i++) {
        advance(session);
        advance(restored);
      }
      const result = {
        actual: comparable(capture(restored)),
        captureMs,
        expected: comparable(capture(session)),
        restoreMs
      };
      for (const copy of [session, ...copies]) {
        await copy.close?.();
      }
      return result;
    }
  };
};

const prepare = async () => {
  const title = location.search.slice(1);
  if (title === 'damocles') {
    const content = await damoclesTitle.load(read);
    return workload(
      (saved?: Parameters<typeof damoclesTitle.create>[1]) =>
        new DamoclesSession(content, saved),
      s => s.captureResume(),
      s => s.drainEffects()
    );
  }
  if (title === 'dion') {
    const content = await dionTitle.load(read);
    return workload(
      (saved?: Parameters<typeof dionTitle.create>[1]) =>
        new TourcraftSession(content, saved),
      s => s.captureResume(),
      s => {
        s.drainNotes();
        s.deliverEvents(() => true);
      }
    );
  }
  if (title !== 'targ') {
    throw new Error(`Unknown Title ${title}`);
  }
  const bundle = await load(
    fetchReader(new URL('/payload/', location.href).href),
    fetchAssets('/assets/targ.json')
  );
  const settings = requiredSettings(await required('/settings.json'));
  const rules = bundle.endgame.combat.siteDestruction;
  const targ = await workload(
    async (saved?: SaveSnapshot) =>
      (await createWalkabout(bundle, settings, saved)).session,
    s => s.captureSaveSnapshot()
  );
  return {
    ...targ,
    async batch() {
      const timing = targ.batch();
      // Time one fresh census and strike sweep per sample. World startup
      // is measured separately in createMs.
      const world = await openTargWorld();
      try {
        const sweepMs = measure(1, () => {
          const sites = new SiteLedger(world, rules);
          for (const cell of rules.initialTable.keys()) {
            sites.strike(cell, { playerCell: cell, restorationCarried: false });
            sites.strike(cell, { playerCell: cell, restorationCarried: true });
          }
        });
        return { ...timing, sweepMs };
      } finally {
        await world.close();
      }
    }
  };
};

declare global {
  interface Window {
    benchmark: ReturnType<typeof prepare>;
  }
}
window.benchmark = prepare();
