/// The shipped engine until the NorthTalk playthroughs pass (ADR 0101).
import { displayCells } from './display.ts';
import { queueRead, wishDue } from './messages.ts';
import type { DamoclesSaveScript } from './save.ts';
import {
  fireTrigger,
  initialScriptState,
  latchKey,
  presentSystemMessage,
  runFrame,
  scriptForSave,
  scriptFromSave,
  type ScriptState,
  type ScriptTransition
} from './script.ts';
import { TRIGGER_FOR_RESIDENT } from './scripts.ts';
import { landingTrigger } from './spacePolicy.ts';
import {
  ORIGINAL_SCHEMA,
  type Engine,
  type Story,
  type StoryWorld
} from './story.ts';

const create = (
  world: StoryWorld,
  saved?: DamoclesSaveScript
): Story<DamoclesSaveScript> => {
  const separate = ({
    balance,
    carried,
    encounter,
    noise,
    zaps,
    ...script
  }: ScriptState) => {
    world.gameplay = {
      assignmentCredits: 0,
      balance,
      carried,
      encounter,
      noise,
      zaps
    };
    return script;
  };
  let script = separate(saved ? scriptFromSave(saved) : initialScriptState());
  // Rebuild each input from live facts, including any trade, inventory
  // operation or noise step since the last transition.
  const input = (): ScriptState => {
    const { assignmentCredits: _credits, ...gameplay } = world.gameplay;
    return { ...script, ...gameplay };
  };
  const apply = ({ effects, state }: ScriptTransition) => {
    script = separate(state);
    for (const effect of effects) {
      world.emit(effect);
    }
  };
  const fire = (trigger: number | null | undefined) => {
    if (trigger != null) {
      apply(fireTrigger(input(), trigger, world.rules));
    }
  };
  return {
    advanceFrame(alive) {
      apply(runFrame(input(), world.rules));
      if (alive && wishDue(script)) {
        script = { ...script, wish: false };
        world.grantWish();
      }
    },
    get busy() {
      return script.message !== null || script.execution !== null;
    },
    capture: () => scriptForSave(input()),
    get cells() {
      const { display } = script;
      return displayCells(
        display,
        display.kind === 'scrolling'
          ? world.rules.messageText(display.id)
          : display.cells
      );
    },
    ending: fire,
    keyMake(code) {
      script = latchKey(script, code);
    },
    landed: body => fire(landingTrigger(body * 4)),
    get messages() {
      return script;
    },
    moved(reselected) {
      if (reselected) {
        fire(world.locationTrigger());
      }
    },
    presentSystem(id) {
      if (script.message === null) {
        apply(presentSystemMessage(input(), id, world.rules));
      }
    },
    queueRead(id) {
      script = queueRead(script, id);
    },
    step: action => action(),
    took: resident => fire(TRIGGER_FOR_RESIDENT[resident])
  };
};

export const engine = {
  create,
  schema: ORIGINAL_SCHEMA
} as const satisfies Engine<DamoclesSaveScript>;
