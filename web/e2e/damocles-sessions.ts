import { DamoclesSession } from '../src/damocles/session.ts';
import { reportWorldCleanupFailure } from '../src/session/cleanup.ts';

/// A fixture may need several temporary sessions to prepare and validate a Save.
export const withSessions = async <T>(
  run: (create: typeof DamoclesSession.create) => Promise<T>
): Promise<T> => {
  const opened: DamoclesSession[] = [];
  try {
    return await run(async (...args) => {
      const session = await DamoclesSession.create(...args);
      opened.push(session);
      return session;
    });
  } finally {
    await Promise.all(
      opened.map(session => session.close().catch(reportWorldCleanupFailure))
    );
  }
};
