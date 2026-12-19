import type { SessionResumeStorage } from '../../src/shell/resume.ts';

/// Encoded before Phase 2 at 84a357c9. Only the Title's own Session Resume
/// key may read the fixture. Recovery must leave the source record intact.
export const residentSave = (title: 'targ' | 'damocles' | 'dion') =>
  Bun.file(new URL(`./${title}-resident.save.json`, import.meta.url)).text();

export const resumeStorage = (
  key: string,
  encoded: string
): SessionResumeStorage => ({
  getItem: name => (name === key ? encoded : null),
  removeItem() {
    throw new Error('Unexpected Session Resume removal');
  },
  setItem() {
    throw new Error('Unexpected Session Resume write');
  }
});
