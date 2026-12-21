import { describe, expect, test } from 'bun:test';

import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import {
  boardOpeningTaxi,
  comparableResume,
  frames,
  loadTestTourcraftContent,
  press,
  until
} from './dion-journey.ts';
import { METIS_TAXI_SLOT, metisTaxi } from './dion-steps.ts';

const content = await loadTestTourcraftContent();

/// A session resumed from `session`'s Session State, its pending Event batches delivered first
/// as a Save delivers them.
const resume = async (session: TourcraftSession): Promise<TourcraftSession> => {
  session.deliverEvents(() => true);
  return TourcraftSession.create(content, session.captureResume());
};

/// METIS's taxi, slot 16 of the TOURCRAFT fleet (#1263), and the fleet's ride.
const taxi = (session: TourcraftSession) => {
  const fleet = session.snapshot.tourcraft!.buses!;
  const bus = metisTaxi(session);
  return {
    call: fleet.ride.call,
    cell: bus.cell,
    counter: fleet.counter,
    destination: fleet.ride.destination,
    heading: bus.heading,
    passenger: fleet.ride.passenger === METIS_TAXI_SLOT,
    position: bus.position
  };
};

describe('live METIS opening journeys', () => {
  for (const [destination, ride, endpoint, arrival] of [
    [0x60, 112, [0x09_df_80_80, 63, 0x04_30_80_00], true],
    [2, 507, [0x09_e1_80_00, 63, 0x04_2a_80_80], false]
  ] as const) {
    test(`plays to ${destination}, rejects early L, and exits at settled dwell`, async () => {
      const s = await TourcraftSession.create(content);
      const balance = s.snapshot.cash;
      boardOpeningTaxi(s);
      press(s, 'plus');
      if (destination === 2) {
        press(s, 'plus');
      }
      const selected = s.snapshot.eye;
      frames(s, 100);
      expect(s.snapshot.eye).toEqual(selected);
      // Walking aboard changes no service coordinate; player yaw is retained through turns.
      s.intent = { ...IDLE, turn: -1, walk: 1 };
      frames(s, 3);
      s.intent = IDLE;
      const offset = (s.snapshot.heading - taxi(s).heading) & 65_535;
      press(s, 'star');
      const start = s.snapshot.tick;
      frames(s, 10);
      press(s, 'leave');
      expect(taxi(s).passenger).toBe(true);
      frames(s, ride - 11);
      expect(s.snapshot.tick - start).toBe(ride * 11);
      expect(taxi(s).counter).toBe(35);
      expect(taxi(s).destination).toBe(0);
      expect(s.snapshot.narrative.message.text === "WE'VE ARRIVED").toBe(
        arrival
      );
      expect((s.snapshot.heading - taxi(s).heading) & 65_535).toBe(offset);
      frames(s, 21);
      expect(taxi(s).counter).toBe(34);
      press(s, 'leave'); // counter 34 is tested before the service makes it dwell 2.
      expect(taxi(s).passenger).toBe(true);
      expect(taxi(s).counter).toBe(2);
      expect(s.snapshot.eye).toEqual(endpoint);
      frames(s, 3);
      expect(taxi(s).passenger).toBe(true);
      press(s, 'leave');
      expect(taxi(s).passenger).toBe(false);
      const heading = s.snapshot.heading;
      frames(s, 100);
      expect(s.snapshot.eye).toEqual(endpoint);
      expect(s.snapshot.heading).toBe(heading);
      expect(s.snapshot.card).toBe(true);
      expect(s.snapshot.cash).toBe(balance);
      press(s, 'star');
      until(s, () => taxi(s).counter === 2);
      expect(taxi(s).cell).toBe(s.snapshot.cell);
    });
  }
  test('refuses reveal input for 64 ticks, then permits a call with busy unrelated text', async () => {
    const s = await TourcraftSession.create(content);
    until(s, () => s.snapshot.narrative.message.busy);
    press(s, 'activate');
    expect(s.snapshot.reveal).toBe(64);
    press(s, 'star');
    expect(taxi(s).call).toBe(false);
    s.advance(53 / 50);
    expect(s.snapshot.reveal).toBe(0);
    expect(s.snapshot.narrative.message.busy).toBe(true);
    press(s, 'star');
    expect(taxi(s).call).toBe(true);
  });
  test('arms ten admission passes and refuses the nearer prison occupant', async () => {
    const s = await TourcraftSession.create(content);
    press(s, 'board');
    expect(s.snapshot.admission).toBe(9);
    expect(s.snapshot.candidate?.slot).toBe(10);
    frames(s, 9);
    expect(s.snapshot.admission).toBe(0);
    expect(taxi(s).passenger).toBe(false);
  });
});

// All 530 full session restores can take over a minute on a CI runner.
test('restores at every frame through taxi cell transitions and descent', async () => {
  const session = await TourcraftSession.create(content);
  boardOpeningTaxi(session);
  press(session, 'plus');
  press(session, 'plus');
  press(session, 'star');
  for (let frame = 0; frame < 530; frame += 1) {
    const restored = await resume(session);
    frames(session);
    frames(restored);
    restored.deliverEvents(() => true);
    session.deliverEvents(() => true);
    expect(restored.snapshot).toEqual(session.snapshot);
  }
}, 120_000);

test('preserves unconsumed B and retries the render-selected candidate for ten frames', async () => {
  const session = await TourcraftSession.create(content);
  until(session, () => session.snapshot.reveal === 0);
  press(session, 'activate');
  session.advance(64 / 50);
  press(session, 'star');
  until(session, () => taxi(session).counter === 2);
  until(session, () =>
    [...session.snapshot.doors.values()].some(d => d.latch === 'open')
  );
  session.intent = { ...IDLE, walk: 1 };
  until(
    session,
    () => session.snapshot.eye[2] <= taxi(session).position[2] + 400
  );
  session.press('board');
  const saved = await resume(session);
  saved.intent = session.intent;
  frames(session);
  frames(saved);
  expect(session.snapshot.admission).toBe(9);
  expect(taxi(session).passenger).toBe(false);
  const pending = await resume(session);
  pending.intent = session.intent;
  let retries = 0;
  while (!taxi(session).passenger && retries < 9) {
    frames(session);
    frames(saved);
    frames(pending);
    retries += 1;
  }
  expect(taxi(session).passenger).toBe(true);
  expect(retries).toBeGreaterThan(0);
  for (const s of [session, saved, pending]) {
    s.deliverEvents(() => true);
  }
  expect(comparableResume(saved.captureResume())).toEqual(
    comparableResume(session.captureResume())
  );
  expect(comparableResume(pending.captureResume())).toEqual(
    comparableResume(session.captureResume())
  );
});

test('opens the prison door one unit per substep and latches after the extra step', async () => {
  const original = await TourcraftSession.create(content);
  original.advance(11 / 50);
  const record = original.captureResume();
  const session = await TourcraftSession.create(content, {
    ...record,
    snapshot: {
      ...record.snapshot,
      narrative: { ...record.snapshot.narrative, keyA: true }
    }
  });
  frames(session, 17);
  expect([...session.snapshot.doors.values()][0]).toEqual({
    latch: 'moving',
    openUnits: 136
  });
  const saved = await resume(session);
  frames(session);
  frames(saved);
  expect([...session.snapshot.doors.values()][0]).toEqual({
    latch: 'open',
    openUnits: 142
  });
  expect(comparableResume(saved.captureResume())).toEqual(
    comparableResume(session.captureResume())
  );
});

test('refuses exponent ten, then admits at exponent nine within the retry window', async () => {
  const s = await TourcraftSession.create(content);
  boardOpeningTaxi(s);
  s.deliverEvents(() => true);
  const r = s.captureResume();
  const eye = [r.snapshot.eye[0], 63, r.snapshot.eye[2] - 1130] as const;
  const heading = 1536;
  const { owners } = r.snapshot.tourcraft!;
  const session = await TourcraftSession.create(content, {
    ...r,
    snapshot: {
      ...r.snapshot,
      eye,
      heading,
      tourcraft: {
        ...r.snapshot.tourcraft!,
        // The craft and view owners mirror the eye and heading (`tourcraftRestore.ts`).
        buses: {
          ...r.snapshot.tourcraft!.buses!,
          ride: {
            ...r.snapshot.tourcraft!.buses!.ride,
            call: true,
            passenger: 0
          }
        },
        owners: {
          ...owners,
          craft: {
            ...owners['craft'],
            x: eye[0],
            y: eye[1],
            yaw: heading,
            z: eye[2]
          },
          view: {
            ...owners['view'],
            eyeX: eye[0],
            eyeY: eye[1],
            eyeZ: eye[2],
            yaw: heading
          }
        }
      }
    }
  });
  // A restore keeps the Saved render-selected candidate (aboard, exponent 5); the first frame
  // renders the edited pose's own.
  frames(session);
  expect(session.snapshot.candidate?.slot).toBe(16);
  expect(session.snapshot.candidate?.exponent).toBe(10);
  session.intent = { ...IDLE, walk: 1 };
  press(session, 'board');
  expect(taxi(session).passenger).toBe(false);
  expect(session.snapshot.admission).toBe(9);
  const saved = await resume(session);
  saved.intent = session.intent;
  for (let f = 0; f < 9 && !taxi(session).passenger; f += 1) {
    frames(session);
    frames(saved);
  }
  expect(taxi(session).passenger).toBe(true);
  session.deliverEvents(() => true);
  saved.deliverEvents(() => true);
  expect(comparableResume(saved.captureResume())).toEqual(
    comparableResume(session.captureResume())
  );
});
