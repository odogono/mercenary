import type { DionAction } from '../src/dion/session.ts';
import type { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import type { DionControlOperation } from './dion-controls.ts';

/// The bound fleet's counter and ride, as the TAXICARD journey reads them (#1263).
export const taxiRide = (
  session: TourcraftSession
): {
  readonly counter: number;
  readonly destination: number;
  readonly passenger: boolean;
} => {
  const fleet = session.snapshot.tourcraft!.buses!;
  return {
    counter: fleet.counter,
    destination: fleet.ride.destination,
    passenger: fleet.ride.passenger !== 0
  };
};

/// The external witness is chosen only from the uninterrupted control. Restored
/// branches replay it verbatim, without observing/steering their own state.
export const continueTourcraft = async (
  session: TourcraftSession,
  observe: (operation: DionControlOperation) => void | Promise<void> = () => {}
): Promise<DionControlOperation[]> => {
  const operations: DionControlOperation[] = [];
  const frame = async () => {
    for (let tick = 0; tick < 11; tick++) {
      const operation = { kind: 'advance' as const, seconds: 1 / 50 };
      operations.push(operation);
      session.advance(1 / 50);
      session.drainSound();
      await observe(operation);
    }
  };
  const press = async (action: DionAction) => {
    operations.push({ action, kind: 'press' });
    session.press(action);
    await observe({ action, kind: 'press' });
    await frame();
  };
  const intent = async (value: typeof IDLE) => {
    operations.push({ intent: value, kind: 'intent' });
    session.intent = value;
    await observe({ intent: value, kind: 'intent' });
  };
  const until = async (
    done: () => boolean | Promise<boolean>,
    limit = 2000
  ) => {
    for (let i = 0; i < limit && !(await done()); i++) {
      await frame();
    }
    if (!(await done())) {
      throw new Error('Continuation exceeded its frame budget');
    }
  };
  if (!taxiRide(session).passenger && session.snapshot.cell !== 2) {
    await press('star');
    await until(() => taxiRide(session).counter === 2);
    await press('board');
    await until(() => taxiRide(session).passenger);
  }
  if (taxiRide(session).passenger && session.snapshot.cell !== 2) {
    while (taxiRide(session).destination !== 2) {
      await press('plus');
    }
    await press('star');
    await until(
      () =>
        taxiRide(session).counter === 2 && taxiRide(session).destination === 0
    );
  }
  if (taxiRide(session).passenger) {
    await press('leave');
  }
  const resident = session.snapshot.tourcraft!.residents.find(
    r => r.slot === 13
  )!;
  await until(async () => {
    if (
      session.snapshot.candidate?.slot === 13 &&
      session.snapshot.candidate.exponent <= 9
    ) {
      return true;
    }
    const [x, , z] = session.snapshot.eye;
    const desired =
      (Math.atan2(resident.position[0] - x, resident.position[2] - z) * 1024) /
        (2 * Math.PI) -
      512;
    const difference =
      ((((desired - session.snapshot.heading + 1536) % 1024) + 1024) % 1024) -
      512;
    await intent({
      ...IDLE,
      turn: Math.abs(difference) > 8 ? Math.sign(difference) : 0,
      walk: Math.abs(difference) <= 16 ? 1 : 0
    });
    return false;
  });
  await intent(IDLE);
  await press('board');
  await until(() => session.snapshot.tourcraft!.flight !== null);
  await until(() => session.snapshot.tourcraft!.flight!.mode === 'foot', 1200);
  await until(() => session.snapshot.tourcraft!.encounter.request === 0, 1500);
  await intent({ ...IDLE, walk: 1 });
  for (let i = 0; i < 30; i++) {
    await frame();
  }
  await intent(IDLE);
  for (let i = 0; i < 600; i++) {
    await frame();
  }
  return operations;
};
