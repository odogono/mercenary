export const reportWorldCleanupFailure = (error: unknown): void => {
  globalThis.reportError(
    new Error('Could not close ECS World', { cause: error })
  );
};
