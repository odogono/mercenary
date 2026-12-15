/// Damocles's candidate Talk Scripts (ADR 0101). The browser switches all
/// triggers together. No interpreter or script-bank text is needed here.
import {
  bool,
  nothing,
  num,
  shape,
  text,
  type TsCore
} from '@northtalk/ts/lean';

import { TalkHost } from '../../talk/host.ts';
import type { TalkSaveSnapshot } from '../../talk/save.ts';
import { LOTTERY_TICKET_SLOT } from '../gameplay.ts';
import type { SystemMessageId } from '../messages.ts';
import { DamoclesTalkDisplay, type DialogueSnapshot } from './display.ts';
import {
  DAMOCLES_TALK_SCRIPTS,
  eventArgument,
  placeName,
  type DamoclesTalkEvent
} from './scripts.ts';
import { DamoclesWorldPort, type DamoclesTalkSession } from './worldPort.ts';

export type DialogueEffect =
  | { readonly text: string; readonly type: 'message' }
  | { readonly cue: 'answer' | 'credit'; readonly type: 'sound-request' };

export interface DamoclesTalkSnapshot {
  readonly display: DialogueSnapshot;
  readonly talk: TalkSaveSnapshot;
}

const TOLOSA = 25;
const VBL_SECONDS = 1 / 50;

const grants = (
  core: TsCore,
  session: DamoclesTalkSession,
  emit: (effect: DialogueEffect) => void
) => {
  const port = new DamoclesWorldPort(session);
  const world = core.defineCapability('world', {
    acceptAssignment: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_call, millions) => {
        port.acceptAssignment(Number(millions.toBigInt()) * 1_000_000);
        return nothing;
      },
      mode: 'immediate'
    },
    credit: {
      args: [shape.number],
      cost: { fuel: 1 },
      do: (_call, amount) => {
        port.credit(Number(amount.toBigInt()));
        emit({ cue: 'credit', type: 'sound-request' });
        return nothing;
      },
      mode: 'immediate'
    },
    doubleBalance: {
      cost: { fuel: 1 },
      do: () => {
        port.doubleBalance();
        emit({ cue: 'credit', type: 'sound-request' });
        return nothing;
      },
      mode: 'immediate'
    },
    hasTicket: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => bool(session.carriesSlot(LOTTERY_TICKET_SLOT)),
      mode: 'immediate',
      result: shape.bool
    },
    here: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => text(placeName(session.locationTrigger())),
      mode: 'immediate',
      result: shape.text
    },
    noise: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => num(port.drawNoiseWord()),
      mode: 'immediate',
      result: shape.number
    },
    onTolosa: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => bool(session.landedBody() === TOLOSA),
      mode: 'immediate',
      result: shape.bool
    },
    reward: {
      ask: 'for',
      cost: { fuel: 1 },
      do: () => num(session.gameplay.assignmentCredits),
      mode: 'immediate',
      result: shape.number
    },
    startEncounter: {
      cost: { fuel: 1 },
      do: () => {
        port.startEncounter();
        return nothing;
      },
      mode: 'immediate'
    },
    zeroBalance: {
      cost: { fuel: 1 },
      do: () => {
        port.zeroBalance();
        return nothing;
      },
      mode: 'immediate'
    }
  });
  const sound = core.defineCapability('sound', {
    answer: {
      cost: { fuel: 1 },
      fire: () => emit({ cue: 'answer', type: 'sound-request' }),
      mode: 'fire-and-forget'
    }
  });
  return {
    sound: sound.grant('all', undefined),
    world: world.grant('all', undefined)
  };
};

export class DamoclesTalk {
  readonly display: DamoclesTalkDisplay;
  readonly host: TalkHost<DamoclesTalkEvent>;

  constructor(
    private readonly session: DamoclesTalkSession,
    emit: (effect: DialogueEffect) => void,
    saved?: DamoclesTalkSnapshot
  ) {
    this.display = new DamoclesTalkDisplay(
      session,
      line => emit({ text: line, type: 'message' }),
      saved?.display
    );
    this.host = new TalkHost<DamoclesTalkEvent>(
      {
        deliver(group, event) {
          const argument = eventArgument(event);
          if (argument !== undefined) {
            group.broadcast({ args: [text(argument)], name: event.kind });
          }
        },
        dialogueName: 'dialogue',
        display: this.display,
        grants: core => grants(core, session, emit),
        name: 'damocles',
        scripts: DAMOCLES_TALK_SCRIPTS
      },
      saved?.talk
    );
  }

  /// As in the original session, a busy display drops system messages.
  /// The visible question keeps the row throughout the answer wait too.
  presentSystem(id: SystemMessageId): void {
    if (!this.host.inputOwner && !this.display.messagePlaying) {
      this.display.presentSystem(id);
    }
  }

  advanceFrame(allowWish = true): void {
    this.display.advanceFrame(this.host.inputOwner === undefined);
    if (allowWish && this.display.takeWish()) {
      this.session.grantWish();
    }
    this.host.advance(VBL_SECONDS);
  }

  captureSaveSnapshot(): DamoclesTalkSnapshot {
    return {
      display: this.display.captureSaveSnapshot(),
      talk: this.host.captureSaveSnapshot()
    };
  }
}
