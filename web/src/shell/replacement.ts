import { reportWorldCleanupFailure } from '../session/index.ts';

/// ADR 0105. Only the current request can publish a candidate. A tab can
/// lose and regain ownership during one await, so checking the lock alone
/// is insufficient.
export class SessionReplacement {
  private request: object | undefined;

  get pending(): boolean {
    return this.request !== undefined;
  }

  invalidate(): void {
    this.request = undefined;
  }

  async run<T extends { session: { close(): Promise<void> } } | undefined>(
    mayAdvance: () => boolean,
    build: () => Promise<T>,
    install: (candidate: T) => void
  ): Promise<void> {
    if (this.pending || !mayAdvance()) {
      throw new Error('Session replacement unavailable');
    }
    const request = {};
    this.request = request;
    try {
      const candidate = await build();
      if (this.request !== request || !mayAdvance()) {
        void candidate?.session.close().catch(reportWorldCleanupFailure);
        throw new Error('Session ownership changed');
      }
      install(candidate);
    } finally {
      if (this.request === request) {
        this.request = undefined;
      }
    }
  }
}
