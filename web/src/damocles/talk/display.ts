/// Scroll NorthTalk dialogue on the Damocles Display and retain the row
/// and remaining reading time across Saves.
import type { TalkDisplay } from '../../talk/host.ts';
import {
  BLANK_DAMOCLES_ROW,
  DAMOCLES_ROW_CELLS,
  advanceDisplay,
  beneathOf,
  displayCells,
  startDisplay,
  type DamoclesDisplay,
  type DisplayCells
} from '../display.ts';

const PARAGRAPH_BREAK_FRAMES = 50;
const MESSAGE_FRAMES = 200;

/// Keep the row's reveal and the reading hold together. The final row
/// may stay on screen long after the Run that wrote it has ended.
export interface DialogueSnapshot {
  readonly remainingFrames: number;
  readonly row: DamoclesDisplay<'dialogue'>;
  readonly text: string;
}

export class DamoclesTalkDisplay implements TalkDisplay {
  private state: DialogueSnapshot;

  constructor(
    private readonly onMessage: (text: string) => void,
    saved?: DialogueSnapshot
  ) {
    this.state = saved ?? {
      remainingFrames: 0,
      row: { cells: BLANK_DAMOCLES_ROW, kind: 'held', plane: 0 },
      text: ''
    };
  }

  get messagePlaying(): boolean {
    return this.state.remainingFrames > 0;
  }

  get cells(): DisplayCells {
    return displayCells(this.state.row, this.state.text);
  }

  showText(line: string): void {
    if (line.length > DAMOCLES_ROW_CELLS) {
      throw new Error('Damocles dialogue exceeds one row');
    }
    // Only an empty string is a paragraph break. The shared clear in
    // talk/dialogue.talk sends ten spaces and gets a full message hold.
    // Choose the duration before normalising both to a blank row.
    const remainingFrames =
      line === '' ? PARAGRAPH_BREAK_FRAMES : MESSAGE_FRAMES;
    const text = line.trim() === '' ? BLANK_DAMOCLES_ROW : line;
    this.state = {
      remainingFrames,
      row: startDisplay('dialogue', beneathOf(this.state.row)),
      text
    };
    this.onMessage(text);
  }

  advanceFrame(): void {
    if (!this.messagePlaying) {
      return;
    }
    const { remainingFrames, row, text } = this.state;
    this.state = {
      remainingFrames: remainingFrames - 1,
      row: advanceDisplay(row, text),
      text
    };
  }

  captureSaveSnapshot(): DialogueSnapshot {
    return this.state;
  }
}
