import type { SessionResumeStorage } from '../../src/shell/resume.ts';

/// Encoded with the pre-Phase 2 codecs at 84a357c9.
export const residentSave = (
  fixture:
    | 'targ-resident'
    | 'damocles-resident'
    | 'damocles-cross-body'
    | 'dion-resident'
    | 'dion-vesta-election'
) => Bun.file(new URL(`./${fixture}.save.json`, import.meta.url)).text();

/// Only the Title's own Session Resume key may read the fixture.
/// Recovery must leave the source record intact.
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
