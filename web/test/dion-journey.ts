import { readFileSync } from 'node:fs';
import { expect } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { record } from '../src/dion/read.ts';
import type { DionResumeRecord } from '../src/dion/session.ts';
import {
  loadTourcraftContent,
  type TourcraftContent
} from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  boardOpeningTaxi,
  frames,
  openingTaxi,
  press,
  until
} from './dion-steps.ts';
import { payloadBytes } from './payload-bytes.ts';

export { boardOpeningTaxi, frames, openingTaxi, press, until };

export const loadTestTourcraftContent = (): Promise<TourcraftContent> =>
  loadTourcraftContent(async path => {
    const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
    return { text, value: JSON.parse(text) };
  }, payloadBytes);

export const dionBodyConsoleHost = (
  session: TourcraftSession
): DionConsoleHost =>
  ({
    persistence: {
      disarm: () => undefined,
      load: () => ({ kind: 'done' }),
      save: () => ({ kind: 'done' })
    },
    preferences: {
      update: () => undefined
    },
    session: () => session,
    typeface: () => undefined
  }) as unknown as DionConsoleHost;

export const assertBodiesSwitchRenderAndSave = async (
  content: TourcraftContent,
  bodies: readonly { readonly name: string; readonly offset: number }[]
): Promise<void> => {
  const session = await TourcraftSession.create(content);
  frames(session);
  const host = dionBodyConsoleHost(session);

  for (const expected of bodies) {
    const cmd = parseDionConsoleCommand(
      `switch ${expected.name.toLowerCase()}`
    );
    expect(cmd).toBeDefined();
    const lines = executeDionConsoleCommand(cmd!, host);
    expect(lines[0]).not.toMatch(/^switch declined:/);
    expect(session.snapshot.location).toBe(expected.offset);
    expect(tourcraftWhere(session)).toContain(expected.name);

    const frame = session.planFrame();
    expect(frame.description.primitives.length).toBeGreaterThan(0);
    const enhanced = session.enhancedScene();
    expect(enhanced.inSpace).toBe(false);
    expect(enhanced.pose.body).toBe(`dion-${expected.offset}`);

    const record = decodeTourcraftRecord(
      encodeTourcraftRecord(
        content,
        session.captureResume(),
        tourcraftWhere(session)
      ),
      content
    );
    const restored = await TourcraftSession.create(content, record.snapshot);
    expect(restored.snapshot.location).toBe(expected.offset);
    expect(restored.snapshot.eye).toEqual(session.snapshot.eye);
  }
};

/// #1257: one uninterrupted run and, from each `save()`, a run resumed from a Save made there
/// through the codec. `play` steps every run alike; `expectSame` holds each resumed run to the
/// uninterrupted one's whole Session State.
export class Resumes<S extends TourcraftSession> {
  readonly runs: S[];
  constructor(
    private readonly content: TourcraftContent,
    run: S
  ) {
    this.runs = [run];
  }
  get run(): S {
    return this.runs[0]!;
  }
  async save(): Promise<void> {
    const s = this.run;
    s.deliverEvents(() => true);
    const { snapshot } = decodeTourcraftRecord(
      encodeTourcraftRecord(this.content, s.captureResume(), tourcraftWhere(s)),
      this.content
    );
    const Run = s.constructor as unknown as {
      create(content: TourcraftContent, restore: DionResumeRecord): Promise<S>;
    };
    const resumed = await Run.create(this.content, snapshot);
    expect(resumed.snapshot).toEqual(s.snapshot);
    this.runs.push(resumed);
  }
  play(step: (s: S) => void): void {
    for (const s of this.runs) {
      step(s);
    }
  }
  expectSame(): void {
    for (const s of this.runs) {
      s.deliverEvents(() => true);
    }
    this.runs
      .slice(1)
      .forEach(s => expect(s.snapshot).toEqual(this.run.snapshot));
  }
}

/// The record at `path` within a captured Session State, to edit a field in place.
export const saved = (
  value: DionResumeRecord,
  ...path: string[]
): Record<string, unknown> =>
  path.reduce(
    (part, key) => record(part[key], key),
    record(value.snapshot, 'snapshot')
  );

export { comparableResume } from './dion-resume.ts';
