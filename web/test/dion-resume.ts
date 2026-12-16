import { createCore } from '@northtalk/ts/lean';

import type { TourcraftResume } from '../src/dion/talk/engine.ts';

/// Compare every saved owner except NorthTalk's monotonically increasing
/// save counter, including all variables, waits and suspended calls.
const core = createCore();
export const comparableResume = (resume: TourcraftResume) => {
  const { story } = resume;
  const group = core.stateFingerprint(
    Uint8Array.from(atob(story.talk.group), char => char.charCodeAt(0))
  );
  return {
    ...resume,
    story: {
      ...story,
      talk: { ...story.talk, group: Array.from(group) }
    }
  };
};
