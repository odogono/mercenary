import { readFileSync } from 'node:fs';
import { expect } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { record } from '../src/dion/read.ts';
import {
  type DionAction,
  type DionResumeRecord,
  type DionSession
} from '../src/dion/session.ts';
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
import { IDLE } from '../src/gameCore/index.ts';

/// The D1 slice's session or the TOURCRAFT one.
export type AnyDionSession = DionSession | TourcraftSession;

/// METIS's taxi at the opening: the D1 slice's single taxi, or slot 16 of the TOURCRAFT
/// session's fleet (#1263).
export const openingTaxi = (
  session: AnyDionSession
): {
  readonly counter: number;
  readonly passenger: boolean;
  readonly position: readonly [number, number, number];
} => {
  const snapshot = session.snapshot;
  if ('taxi' in snapshot) {
    return snapshot.taxi;
  }
  const fleet = snapshot.tourcraft!.buses!;
  return {
    counter: fleet.counter,
    passenger: fleet.ride.passenger !== 0,
    // The fleet is sorted by slot, so the first is slot 16, the taxi.
    position: fleet.buses[0]!.position
  };
};

/// Advances `count` frames' worth of ticks: eleven a frame, or four while the EAGLE is flown
/// (ADR 0058).
export const frames = (session: AnyDionSession, count = 1): void => {
  for (let frame = 0; frame < count; frame += 1) {
    const flight = session.snapshot.tourcraft?.flight;
    const flown = flight?.pilot === 'eagle' && flight.mode !== 'foot';
    session.advance((flown ? 4 : 11) / 50);
  }
};
export const press = (session: AnyDionSession, action: DionAction): void => {
  session.press(action);
  frames(session);
};
export const until = (
  session: AnyDionSession,
  done: () => boolean,
  limit = 2000
): void => {
  for (let frame = 0; !done() && frame < limit; frame += 1) {
    frames(session);
  }
  if (!done()) {
    throw new Error('Journey condition was not reached');
  }
};
export const boardOpeningTaxi = (session: AnyDionSession): void => {
  until(session, () => session.snapshot.reveal === 0);
  press(session, 'activate');
  session.advance(64 / 50);
  press(session, 'star');
  until(session, () => openingTaxi(session).counter === 2);
  until(
    session,
    () =>
      session.snapshot.doors.size > 0 &&
      [...session.snapshot.doors.values()].every(d => d.latch === 'open')
  );
  session.intent = { ...IDLE, walk: 1 };
  until(
    session,
    () => session.snapshot.eye[2] <= openingTaxi(session).position[2] - 500
  );
  session.intent = IDLE;
  press(session, 'board');
  if (!openingTaxi(session).passenger) {
    throw new Error(
      `Not admitted: ${JSON.stringify(session.snapshot.candidate)}`
    );
  }
  until(
    session,
    () =>
      !session.snapshot.narrative.flags[6] &&
      !session.snapshot.narrative.message.busy
  );
};

export const loadTestTourcraftContent = (): Promise<TourcraftContent> =>
  loadTourcraftContent(async path => {
    const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
    return { text, value: JSON.parse(text) };
  });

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

export const assertBodiesSwitchRenderAndSave = (
  content: TourcraftContent,
  bodies: readonly { readonly name: string; readonly offset: number }[]
): void => {
  const session = new TourcraftSession(content);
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
    const restored = new TourcraftSession(content, record.snapshot);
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
  save(): void {
    const s = this.run;
    s.deliverEvents(() => true);
    const { snapshot } = decodeTourcraftRecord(
      encodeTourcraftRecord(this.content, s.captureResume(), tourcraftWhere(s)),
      this.content
    );
    const Run = s.constructor as new (
      content: TourcraftContent,
      restore: DionResumeRecord
    ) => S;
    const resumed = new Run(this.content, snapshot);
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
