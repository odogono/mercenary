import type { DionAction, DionSession } from '../src/dion/session.ts';
import type { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';

/// Journey steps shared by Bun tests, Playwright specs and the browser fixture
/// (`e2e/dion-fixture.ts`), so this module imports nothing Node or Bun only.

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
