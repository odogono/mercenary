import type { GameplaySession } from '../../src/session/index.ts';

/// Fail after writes reach the World, while the gameplay savepoint is open.
export const failFlushWhen = (
  session: GameplaySession,
  message: string,
  matches: () => boolean = () => true
): void => {
  const ecs = session['ecs'];
  const flush = ecs.flush.bind(ecs);
  ecs.flush = () => {
    const world = flush();
    if (matches()) {
      throw new Error(message);
    }
    return world;
  };
};
