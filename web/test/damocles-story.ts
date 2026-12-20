import { NOISE_WORDS, initialGameplayState } from '../src/damocles/gameplay.ts';
import type { DamoclesSaveSnapshot, TalkRecord } from '../src/damocles/save.ts';
import {
  DamoclesGameplaySession,
  type DamoclesContent,
  type DamoclesWorld
} from '../src/damocles/session.ts';
import type { Story } from '../src/damocles/story.ts';
import type { DialogueSnapshot } from '../src/damocles/talk/display.ts';
import { engine } from '../src/damocles/talk/engine.ts';
import { DamoclesTalk } from '../src/damocles/talk/host.ts';

/// Build real NorthTalk checkpoints for fixtures that place the player directly.
export const storyAt = (trigger?: number, frames = 0): TalkRecord => {
  const gameplay = { ...initialGameplayState(), assignmentCredits: 0 };
  const world = {
    carriesSlot: () => false,
    gameplay,
    grantWish() {
      throw Error('unexpected wish');
    },
    landedBody: () => null,
    locationTrigger: () => trigger ?? null,
    messageText(): never {
      throw Error('unexpected system message');
    },
    noiseWords: new Uint16Array(NOISE_WORDS)
  };
  const talk = new DamoclesTalk(world, () => {});
  if (trigger === 2) {
    talk.host.deliver([{ kind: 'took', resident: 'object-slot-183' }]);
  } else if (trigger !== undefined) {
    talk.host.deliver([{ kind: 'entered', trigger }]);
  }
  for (let i = 0; i < frames; i++) {
    talk.advanceFrame();
  }
  return {
    ...talk.captureSaveSnapshot(),
    gameplay: world.gameplay,
    location: trigger === 2 ? null : (trigger ?? null)
  };
};
let fresh: TalkRecord | undefined;
export const initialDamoclesSaveScript = () =>
  structuredClone((fresh ??= storyAt()));

/// Observe dispatch at the session boundary. The Group's private variables
/// stay opaque, including which one-time reports have already run.
export class ObservedSession extends DamoclesGameplaySession<TalkRecord> {
  readonly dispatched: Set<number>;
  private readonly observed: Story<TalkRecord>;
  static create(
    content: DamoclesContent,
    saved?: DamoclesSaveSnapshot
  ): Promise<ObservedSession> {
    return this.construct(world => new ObservedSession(world, content, saved));
  }
  private constructor(
    ecs: DamoclesWorld,
    content: DamoclesContent,
    saved?: DamoclesSaveSnapshot
  ) {
    const dispatched = new Set<number>();
    let observed!: Story<TalkRecord>;
    super(
      ecs,
      content,
      {
        ...engine,
        create(world, state) {
          observed = engine.create(world, state);
          const ending = observed.ending;
          observed.ending = trigger => {
            dispatched.add(trigger);
            ending(trigger);
          };
          return observed;
        }
      },
      saved
    );
    this.observed = observed;
    this.dispatched = dispatched;
  }
  get busy() {
    return this.observed.busy;
  }
  get line() {
    const row = this.observed.messages as DialogueSnapshot;
    return row.message?.id === 'dialogue'
      ? row.text.trim() === ''
        ? ''
        : row.text
      : (row.message?.id ?? null);
  }
}

/// Group.save increments its save ID on each call. Compare all Title and
/// host state, then exercise the restored Runs to compare their behaviour.
export const comparable = (saved: DamoclesSaveSnapshot) => ({
  ...saved,
  script: { ...saved.script, talk: { ...saved.script.talk, group: undefined } }
});
