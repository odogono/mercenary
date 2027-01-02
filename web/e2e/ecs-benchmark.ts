import { createCore } from '@northtalk/ts/lean';

import {
  damoclesSaveIdentity,
  decodeDamoclesSave
} from '../src/damocles/save.ts';
import { damoclesTitle } from '../src/damocles/title.ts';
import { dionTitle } from '../src/dion/title.ts';
import { intent, type Intent } from '../src/gameCore/index.ts';
import { fetchAssets, fetchReader, load } from '../src/payload/load.ts';
import type { SaveSnapshot } from '../src/session/save.ts';
import { FixedStepClock } from '../src/shell/clock.ts';
import { createWalkabout, requiredSettings } from '../src/shell/session.ts';
import type { PayloadDocument } from '../src/shell/title.ts';
import { occupancyCommands, residentCommands } from './damocles-benchmark.ts';
import { dionCommands } from './dion-benchmark.ts';
import {
  combatWorkload,
  flightWorkload,
  residentWorkload,
  sweep
} from './targ-benchmark.ts';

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
  drain?: (session: S) => void,
  input = intent({ turn: 1, walk: 1 })
) => {
  const hz = Math.round(1 / FixedStepClock.stepSeconds);
  const start = performance.now();
  const session = await create();
  const createMs = performance.now() - start;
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
      const snapshotMs = measure(2048, () => {
        void session.snapshot;
      });
      return { advanceMs, slowestStepMs, snapshotMs };
    },
    createMs,
    async finish() {
      const copies: S[] = [];
      try {
        const captureMs = measure(16, () => capture(session));
        const record = capture(session);
        const before = performance.now();
        for (let i = 0; i < 5; i++) {
          copies.push(await create(record));
        }
        const restoreMs = (performance.now() - before) / 5;
        const restored = copies[0]!;
        for (let i = 0; i < hz; i++) {
          advance(session);
          advance(restored);
        }
        return {
          actual: comparable(capture(restored)),
          captureMs,
          expected: comparable(capture(session)),
          restoreMs
        };
      } finally {
        await Promise.all([session, ...copies].map(copy => copy.close?.()));
      }
    }
  };
};

/// Hold both sessions until CDP samples the overlap. Time only construction.
const replacements = async <S extends Session, R>(
  create: (saved?: R) => S | Promise<S>,
  capture: (session: S) => R
) => {
  let current = await create();
  const saved = capture(current);
  let next: S | undefined;
  return {
    async build(load: boolean) {
      const start = performance.now();
      next = await create(load ? saved : undefined);
      return performance.now() - start;
    },
    async close() {
      await next?.close?.();
      await current.close?.();
    },
    async commit() {
      if (!next) {
        throw new Error('No candidate');
      }
      const old = current;
      current = next;
      next = undefined;
      await old.close?.();
    }
  };
};

const prepare = async () => {
  const title = location.search.slice(1);
  if (title === 'dion-residents') {
    const content = await dionTitle.load(read);
    return { commands: () => dionCommands(content) };
  }
  if (title === 'damocles-flight') {
    const content = await damoclesTitle.load(read);
    const text = await required('/test/fixtures/damocles-flight.save.json');
    const identity = damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    );
    const saved = decodeDamoclesSave(text, identity, content).snapshot;
    return workload(
      (record: typeof saved = saved) => damoclesTitle.create(content, record),
      s => {
        const record = s.captureResume();
        if (!record.craft?.space) {
          throw new Error('EAGLE left space');
        }
        return record;
      },
      s => s.drainEffects(),
      intent({ turn: 1 })
    );
  }
  if (title === 'damocles-occupancy') {
    const content = await damoclesTitle.load(read);
    const text = await required('/test/fixtures/damocles-occupancy.save.json');
    return { occupancy: () => occupancyCommands(content, text) };
  }
  if (title === 'damocles-residents') {
    const content = await damoclesTitle.load(read);
    return { commands: () => residentCommands(content) };
  }
  if (title === 'damocles' || title === 'damocles-replacement') {
    const content = await damoclesTitle.load(read);
    const create = (saved?: Parameters<typeof damoclesTitle.create>[1]) =>
      damoclesTitle.create(content, saved);
    if (title === 'damocles-replacement') {
      return replacements(create, s => s.captureResume());
    }
    return workload(
      create,
      s => s.captureResume(),
      s => s.drainEffects()
    );
  }
  if (title === 'dion' || title === 'dion-replacement') {
    const content = await dionTitle.load(read);
    const create = (saved?: Parameters<typeof dionTitle.create>[1]) =>
      dionTitle.create(content, saved);
    if (title === 'dion-replacement') {
      return replacements(create, s => s.captureResume());
    }
    return workload(
      create,
      s => s.captureResume(),
      s => {
        s.drainNotes();
        s.deliverEvents(() => true);
      }
    );
  }
  if (title !== 'targ' && title !== 'replacement') {
    throw new Error(`Unknown Title ${title}`);
  }
  const bundle = await load(
    fetchReader(new URL('/payload/', location.href).href),
    fetchAssets('/assets/targ.json')
  );
  const settings = requiredSettings(await required('/settings.json'));
  const rules = bundle.endgame.combat.siteDestruction;
  if (title === 'replacement') {
    return replacements(
      async (saved?: SaveSnapshot) =>
        (await createWalkabout(bundle, settings, saved)).session,
      s => s.captureSaveSnapshot()
    );
  }
  const targ = await workload(
    async (saved?: SaveSnapshot) =>
      (await createWalkabout(bundle, settings, saved)).session,
    s => s.captureSaveSnapshot()
  );
  const combat = await combatWorkload(bundle, settings);
  return {
    ...targ,
    async batch() {
      const timing = targ.batch();
      return {
        ...timing,
        ...(await sweep(rules)),
        ...(await combat()),
        ...(await flightWorkload(bundle, settings)),
        ...(await residentWorkload(bundle, settings))
      };
    }
  };
};

declare global {
  interface Window {
    benchmark: ReturnType<typeof prepare>;
  }
}
window.benchmark = prepare();
