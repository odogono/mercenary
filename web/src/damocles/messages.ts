/// The Damocles Display's reading hold, document paging and deferred BOOK
/// action. Both dialogue engines use the same 48-cell reveal and timing.
import {
  DAMOCLES_ROW_CELLS,
  advanceDisplay,
  beneathOf,
  isDocumentMessage,
  startDisplay,
  type DamoclesDisplay,
  type DamoclesMessageId,
  type DisplaySource,
  type DocumentMessageId
} from './display.ts';
import { BOOK_SLOT, MAGIC_CRYSTAL_SLOT } from './gameplay.ts';

export interface Presenting<Id extends DisplaySource = DamoclesMessageId> {
  readonly id: Id;
  /// Where in the record the block presenting starts: 0 but for a document body, which is
  /// longer than the row and so shown 48 cells at a time.
  readonly offset: number;
  readonly remainingFrames: number;
}

/// `$0523B8`'s reload source, bank word `$070102`. Every inline message presents for this many
/// frames, and the shared epilogue moves it rather than passing a duration.
export const ORDINARY_DISPLAY_FRAMES = 0x00_c8;
/// The value the shared epilogue writes before its clearing line.
export const CLEARING_LINE_FRAMES = 0x00_32;

/// `$0523A2`: with the shorten flag `$0523BC` set, reading the terminator cuts the live duration
/// to 50 frames. Only a short final block reads the terminator (`$0547E4`).
export const SHORTENED_DISPLAY_FRAMES = 50;

export interface MessageState<Id extends DisplaySource = DamoclesMessageId> {
  readonly display: DamoclesDisplay<Id>;
  readonly message: Presenting<Id> | null;
  /// `$7B96` and `$7B92`: the document body a Read has queued. The dispatch head presents it
  /// the first frame the gate is down, ahead of any pending trigger or script (`$051944`).
  readonly read: DocumentMessageId | null;
  /// `$7B96` = `$8000`: a Read of the BOOK with the MAGIC CRYSTAL carried has presented, and the
  /// page's action waits for the gate to fall (`$0547F2`). While it waits the dispatch head runs
  /// no script and a second Read is refused, since both share the word.
  readonly wish: boolean;
}

export interface MessageRules<Id extends DisplaySource = DamoclesMessageId> {
  /// Bit 7 of `$6FAA + 4 * slot`, the slot's carried flag, which `$0547F2` reads for the MAGIC
  /// CRYSTAL. Absent, nothing is carried.
  readonly carries?: (slot: number) => boolean;
  readonly messageFrames: number;
  readonly messageText: (id: Id) => string;
}

export const present = <T extends MessageState<DisplaySource>>(
  state: T,
  id: NonNullable<T['message']>['id'],
  frames: number,
  offset = 0
): T => ({
  ...state,
  display: startDisplay(id, beneathOf(state.display), offset),
  message: { id, offset, remainingFrames: frames }
});

/// How long one block of a Read's body holds: the default 200 frames (`$0523BA`), or 50 where
/// the block reads the terminator, which it does when fewer than 48 characters are left.
export const readBlockFrames = (
  text: string,
  offset: number,
  messageFrames: number
): number =>
  text.length - offset < DAMOCLES_ROW_CELLS
    ? SHORTENED_DISPLAY_FRAMES
    : messageFrames;

/// A document body can span more than one row. An exact multiple of
/// 48 cells ends on a full hold, without a trailing empty block.
export const advanceMessage = <
  Id extends DisplaySource,
  T extends MessageState<Id>
>(
  state: T,
  rules: MessageRules<Id>
): T => {
  if (state.message === null) {
    return state;
  }
  const { id, offset, remainingFrames } = state.message;
  const text = rules.messageText(id);
  const display = advanceDisplay(state.display, text);
  if (remainingFrames > 1) {
    return {
      ...state,
      display,
      message: { id, offset, remainingFrames: remainingFrames - 1 }
    };
  }
  const next = offset + DAMOCLES_ROW_CELLS;
  return isDocumentMessage(id) && next < text.length
    ? present(
        { ...state, display },
        id,
        readBlockFrames(text, next, rules.messageFrames),
        next
      )
    : { ...state, display, message: null };
};

/// `$0547C6`: the dispatch head's deferred path, which a Read queued. `$0547F2` then queues the
/// page's action behind the body when the object read, `$7856`, is the BOOK and the MAGIC
/// CRYSTAL is carried.
export const presentRead = <T extends MessageState<DisplaySource>>(
  state: T,
  id: DocumentMessageId,
  rules: MessageRules<DocumentMessageId>
): T =>
  present(
    {
      ...state,
      read: null,
      wish:
        id.startsWith(`document-${BOOK_SLOT}-`) &&
        (rules.carries?.(MAGIC_CRYSTAL_SLOT) ?? false)
    },
    id,
    readBlockFrames(rules.messageText(id), 0, rules.messageFrames)
  );

/// `$04D776`: queue a document body, unless a Read or a wish is already waiting in `$7B96`.
export const queueRead = <T extends MessageState<DisplaySource>>(
  state: T,
  id: DocumentMessageId
): T => (state.read === null && !state.wish ? { ...state, read: id } : state);

/// Whether `$7B96` is non-zero, which a Read waits on.
export const readPending = (state: MessageState<DisplaySource>): boolean =>
  state.read !== null || state.wish;

/// Whether the dispatch head would take the queued wish this frame: `$7B96` is `$8000` and the
/// gate is down. The session runs the page's action (`$04D7F0`) and clears the word.
export const wishDue = (state: MessageState<DisplaySource>): boolean =>
  state.wish && state.message === null;

/// The system strings a native routine presents.
const SYSTEM_MESSAGES = [
  'system-string-0',
  'system-string-1',
  'system-string-11',
  'system-string-12',
  'system-string-13',
  'system-string-17',
  'system-string-18',
  'system-string-2',
  'system-string-20',
  'system-string-21',
  'system-string-22',
  'system-string-3',
  'system-string-30',
  'system-string-31',
  'system-string-32',
  'system-string-33',
  'system-string-34',
  'system-string-35',
  'system-string-4',
  'system-string-48',
  'system-string-49',
  'system-string-5',
  'system-string-6',
  'system-string-8',
  'system-string-9'
] as const;
export type SystemMessageId = (typeof SYSTEM_MESSAGES)[number];
export const isSystemMessage = (value: unknown): value is SystemMessageId =>
  SYSTEM_MESSAGES.some(id => id === value);

/// The message a transition began, if it began one: a reveal at its start that was not there
/// before.
export const shown = <Id extends DisplaySource>(
  before: MessageState<Id>,
  after: MessageState<Id>,
  rules: MessageRules<Id>
): readonly { readonly text: string; readonly type: 'message' }[] =>
  after.display !== before.display &&
  after.display.kind === 'scrolling' &&
  after.display.reveal.pixels === 0
    ? [
        {
          text: rules
            .messageText(after.display.id)
            .slice(after.display.reveal.offset),
          type: 'message'
        }
      ]
    : [];
