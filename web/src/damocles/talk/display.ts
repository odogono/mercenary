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
    // An empty report entry is the one-second paragraph break. The
    // explicit clear after the Limo and Lloyds gets a full four seconds.
    const text = line.trim() === '' ? BLANK_DAMOCLES_ROW : line;
    this.state = {
      remainingFrames: line === '' ? 50 : 200,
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
