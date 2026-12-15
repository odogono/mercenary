/// Connect NorthTalk to live Damocles events, input, display and checkpoints.
import { ReactionError } from '../../talk/reactionBudget.ts';
import { stMakeCode } from '../keys.ts';
import type { TalkRecord } from '../save.ts';
import {
  TALK_SCHEMA,
  type Engine,
  type Story,
  type StoryWorld
} from '../story.ts';
import { DamoclesTalk } from './host.ts';
import { eventForTrigger, type DamoclesTalkEvent } from './scripts.ts';

const answers = ['KeyY', 'KeyO', 'KeyN'];
const create = (world: StoryWorld, saved?: TalkRecord): Story<TalkRecord> => {
  if (saved) {
    world.gameplay = saved.gameplay;
  }
  const talk = new DamoclesTalk(world, world.emit, saved);
  const { display, host } = talk;
  let location = saved?.location ?? null;
  let failure: ReactionError | undefined;
  const requireRunning = () => {
    if (failure) {
      throw failure;
    }
  };
  const react = <T>(action: () => T): T => {
    requireRunning();
    try {
      return action();
    } catch (error) {
      if (error instanceof ReactionError) {
        failure = error;
      }
      throw error;
    }
  };
  const deliver = (event: DamoclesTalkEvent) =>
    react(() => host.deliver([event]));
  return {
    advanceFrame: alive => talk.advanceFrame(alive),
    get busy() {
      return !host.isQuiet;
    },
    capture() {
      requireRunning();
      return {
        ...talk.captureSaveSnapshot(),
        gameplay: world.gameplay,
        location
      };
    },
    get cells() {
      return display.cells;
    },
    ending: trigger => deliver(eventForTrigger(trigger)),
    keyMake(code) {
      const answer = answers.find(key => stMakeCode(key) === code);
      if (answer && host.inputOwner) {
        react(() => host.input(answer));
      }
    },
    landed: body => deliver({ body, kind: 'landed' }),
    get messages() {
      return display.captureSaveSnapshot();
    },
    moved() {
      const next = world.locationTrigger();
      if (next !== location) {
        location = next;
        deliver({ kind: 'entered', trigger: location });
      }
    },
    presentSystem: id => talk.presentSystem(id),
    queueRead: id => display.queueRead(id),
    step: action => react(() => host.withBudget(host.newBudget(), action)),
    took: resident => deliver({ kind: 'took', resident })
  };
};

export const engine = {
  create,
  schema: TALK_SCHEMA
} as const satisfies Engine<TalkRecord>;
