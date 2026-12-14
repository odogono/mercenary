/// Built starts spend the State Office and Eagle responses by playing them
/// against a temporary world. The saved Group stays opaque to the harness.
import { NOISE_WORDS } from '../../src/damocles/gameplay.ts';
import type { TalkRecord } from '../../src/damocles/save.ts';
import { DamoclesTalk } from '../../src/damocles/talk/host.ts';
import type { DamoclesTalkSession } from '../../src/damocles/talk/worldPort.ts';
import type { BuiltStart } from './starts.ts';

export const talkStart = (saved: TalkRecord, start: BuiltStart): TalkRecord => {
  const gameplay = {
    ...saved.gameplay,
    balance: start.balance ?? saved.gameplay.balance
  };
  if (!start.office) {
    return { ...saved, gameplay };
  }
  const world: DamoclesTalkSession = {
    carriesSlot: () => false,
    gameplay,
    grantWish() {
      throw new Error('Unexpected Wish');
    },
    landedBody: () => 11,
    locationTrigger: () => 4,
    messageText() {
      throw new Error('Unexpected system message');
    },
    noiseWords: new Uint16Array(NOISE_WORDS)
  };
  const story = new DamoclesTalk(world, () => {});
  story.host.deliver([
    { kind: 'entered', trigger: 3 },
    { kind: 'entered', trigger: 4 },
    { kind: 'took', resident: 'object-slot-181' }
  ]);
  let offers = 0;
  let lastPrompt = 0;
  // The first two answers are N. Refusing the third with a zero noise
  // word ends the negotiation. Include the pauses after the reports.
  for (let frame = 0; frame < 9000; frame += 1) {
    const question = story.host.inputOwner;
    if (question && story.host.shown.length !== lastPrompt) {
      lastPrompt = story.host.shown.length;
      offers += 1;
      story.host.input(
        offers === 3 && start.office === 'accepted' ? 'KeyY' : 'KeyN'
      );
    }
    story.advanceFrame();
  }
  const { assignmentCredits } = world.gameplay;
  if (
    !story.host.isQuiet ||
    offers !== 3 ||
    assignmentCredits !== (start.office === 'accepted' ? 20_000_000 : 0)
  ) {
    throw new Error('Could not reconstruct the State Office visit');
  }
  return {
    ...saved,
    gameplay: { ...gameplay, assignmentCredits },
    talk: story.captureSaveSnapshot().talk
  };
};
