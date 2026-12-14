/// NorthTalk's dialogue, system messages and Reads share the Damocles row.
/// Only dialogue supplies literal text. Documents resume from their ID and
/// block offset, so a Save need not copy a document's contents.
import type { TalkDisplay } from '../../talk/host.ts';
import {
  BLANK_DAMOCLES_ROW,
  DAMOCLES_ROW_CELLS,
  displayCells,
  type DisplayCells,
  type DocumentMessageId
} from '../display.ts';
import {
  CLEARING_LINE_FRAMES,
  ORDINARY_DISPLAY_FRAMES,
  advanceMessage,
  present,
  presentRead,
  queueRead,
  readPending,
  shown,
  wishDue,
  type MessageRules,
  type MessageState,
  type SystemMessageId
} from '../messages.ts';
import type { DamoclesTalkSession } from './worldPort.ts';

type Source = 'dialogue' | DocumentMessageId | SystemMessageId;

export interface DialogueSnapshot extends MessageState<Source> {
  readonly text: string;
  /// The BOOK action owns the dispatch frame after its final block.
  readonly wishFrame: boolean;
}

export class DamoclesTalkDisplay implements TalkDisplay {
  private state: DialogueSnapshot;
  private readonly rules: MessageRules<Source>;

  constructor(
    session: DamoclesTalkSession,
    private readonly onMessage: (text: string) => void,
    saved?: DialogueSnapshot
  ) {
    this.state = saved ?? {
      display: { cells: BLANK_DAMOCLES_ROW, kind: 'held', plane: 0 },
      message: null,
      read: null,
      text: '',
      wish: false,
      wishFrame: false
    };
    this.rules = {
      carries: slot => session.carriesSlot(slot),
      messageFrames: ORDINARY_DISPLAY_FRAMES,
      messageText: id =>
        id === 'dialogue'
          ? this.state.text || BLANK_DAMOCLES_ROW
          : session.messageText(id)
    };
  }

  get messagePlaying(): boolean {
    return this.state.message !== null || this.state.wishFrame;
  }

  get cells(): DisplayCells {
    const { display } = this.state;
    return displayCells(
      display,
      display.kind === 'scrolling'
        ? this.rules.messageText(display.id)
        : display.cells
    );
  }

  private commit(next: DialogueSnapshot): void {
    if (next === this.state) {
      return;
    }
    const before = this.state;
    this.state = next;
    for (const effect of shown(before, next, this.rules)) {
      this.onMessage(effect.text);
    }
  }

  showText(line: string): void {
    if (line.length > DAMOCLES_ROW_CELLS) {
      throw new Error('Damocles dialogue exceeds one row');
    }
    // Only an empty string is a paragraph break. The shared clear in
    // talk/dialogue.talk sends ten spaces and gets a full message hold.
    const frames = line === '' ? CLEARING_LINE_FRAMES : ORDINARY_DISPLAY_FRAMES;
    const text = line !== '' && line.trim() === '' ? BLANK_DAMOCLES_ROW : line;
    this.commit(present({ ...this.state, text }, 'dialogue', frames));
  }

  presentSystem(id: SystemMessageId): void {
    this.commit(present(this.state, id, this.rules.messageFrames));
  }

  get readPending(): boolean {
    return readPending(this.state);
  }

  queueRead(id: DocumentMessageId): void {
    this.state = queueRead(this.state, id);
  }

  takeWish(): boolean {
    if (!wishDue(this.state)) {
      return false;
    }
    // Keep the row occupied even if granting the Wish delivers a new
    // event synchronously. The host clock still advances on this frame.
    this.state = { ...this.state, wish: false, wishFrame: true };
    return true;
  }

  advanceFrame(allowRead: boolean): void {
    if (this.state.wishFrame) {
      this.state = { ...this.state, wishFrame: false };
    }
    const next = advanceMessage(this.state, this.rules);
    this.commit(
      allowRead && next.message === null && next.read !== null
        ? presentRead(next, next.read, this.rules)
        : next
    );
  }

  captureSaveSnapshot(): DialogueSnapshot {
    return this.state;
  }
}
