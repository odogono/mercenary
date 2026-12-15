/// Connect NorthTalk to live Damocles events, input, display and checkpoints.
import { stMakeCode } from '../keys.ts';
import type { TalkRecord } from '../save.ts';
import { type Engine, type Story, type StoryWorld } from '../story.ts';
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
  const deliver = (event: DamoclesTalkEvent) =>
    host.react(() => host.deliver([event]));
  return {
    advanceFrame: alive => talk.advanceFrame(alive),
    get busy() {
      return !host.isQuiet;
    },
    capture() {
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
        host.react(() => host.input(answer));
        return true;
      }
      return false;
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
    step: action => host.step(action),
    took: resident => deliver({ kind: 'took', resident })
  };
};

export const engine = {
  create
} as const satisfies Engine<TalkRecord>;
