/// The scrolling message bar shared by the original interpreter and NorthTalk.
import type { DionPanelDocument } from './panelDocument.ts';

export interface DionMessageState {
  readonly age: number;
  readonly bar: readonly number[];
  readonly busy: boolean;
  readonly hold: number;
  readonly scrollsOut: boolean;
  readonly serial: number;
  readonly text: string;
}

export const emptyMessage = (): DionMessageState => ({
  age: 0,
  bar: Array<number>(288 * 6).fill(0),
  busy: false,
  hold: 200,
  scrollsOut: false,
  serial: 0,
  text: ''
});

export const startMessage = (
  message: DionMessageState,
  text: string,
  hold: number,
  scrollsOut = false
): DionMessageState => ({
  age: -1,
  bar: message.bar,
  busy: true,
  hold,
  scrollsOut,
  serial: message.serial + 1,
  text
});

export const tickMessage = (
  panel: DionPanelDocument,
  message: DionMessageState
): DionMessageState => {
  const age = message.busy ? message.age + 1 : message.age;
  // Script requests hold+1 ticks. The padded ID path runs 200 then 50.
  const duration = message.scrollsOut ? 250 : message.hold;
  return {
    ...message,
    age,
    bar: scrollBar(panel, message, age),
    busy: message.busy && age < duration
  };
};

const scrollBar = (
  panel: DionPanelDocument,
  message: DionMessageState,
  age: number
): readonly number[] => {
  if (!message.busy) {
    return message.bar;
  }
  const local = message.scrollsOut && age >= 200 ? age - 200 : age;
  if (local < 1 || local > 36) {
    return message.bar;
  }
  const pad = Math.ceil(Math.max(0, 48 - message.text.length) / 2);
  const source = ' '.repeat(pad) + message.text;
  const offset = message.scrollsOut && age >= 200 ? 288 : 0;
  const font = panel.fonts.get('message')!;
  const bar = [...message.bar];
  for (let row = 0; row < 6; row += 1) {
    for (let x = 0; x < 288; x += 1) {
      if (x < 280) {
        bar[row * 288 + x] = message.bar[row * 288 + x + 8]!;
      } else {
        const column = offset + (local - 1) * 8 + x - 280;
        const character = source[Math.floor(column / 6)] ?? ' ';
        bar[row * 288 + x] =
          font.glyphs.get(character)?.[row]?.[column % 6] === '1' ? 1 : 0;
      }
    }
  }
  return bar;
};
