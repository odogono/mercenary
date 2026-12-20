import { reportWorldCleanupFailure } from '../session/cleanup.ts';

/// Only the current request can publish a candidate (ADRs 0105 and 0106).
/// A tab can lose and regain ownership during one await, so checking the
/// lock alone is insufficient.
export class SessionReplacement {
  private request: object | undefined;

  get pending(): boolean {
    return this.request !== undefined;
  }

  invalidate(): void {
    this.request = undefined;
  }

  async run<
    T extends { session: { close(): Promise<void> } | undefined } | undefined
  >(
    mayAdvance: () => boolean,
    build: () => Promise<T>,
    prepare: (candidate: T) => () => void
  ): Promise<void> {
    if (this.pending || !mayAdvance()) {
      throw new Error('Session replacement unavailable');
    }
    const request = {};
    this.request = request;
    try {
      const candidate = await build();
      let commit: () => void;
      try {
        if (this.request !== request || !mayAdvance()) {
          throw new Error('Session ownership changed');
        }
        commit = prepare(candidate);
      } catch (error) {
        void candidate?.session?.close().catch(reportWorldCleanupFailure);
        throw error;
      }
      // Preparation has finished. Once ownership transfers, a presentation
      // failure cannot turn a successful Load into a refused one.
      try {
        commit();
      } catch (error) {
        globalThis.reportError(error);
      }
    } finally {
      if (this.request === request) {
        this.request = undefined;
      }
    }
  }
}
