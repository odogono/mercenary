import {
  closePanel,
  runHeadCommand,
  type HeadCommandState,
  type HeadTable
} from '../interaction/headCommands.ts';
import type { HeadCommand } from '../interaction/index.ts';
import { documentFor, type DamoclesDocuments } from './documentBank.ts';

export {
  CENTRE_BOX_ROWS,
  initialHeadCommands,
  tickCentreBox,
  TRANSITION_VBLS,
  type CentreBox,
  type HeadCommandState,
  type OpenPanel as OpenDocument
} from '../interaction/headCommands.ts';

/// The document, switch, TIMED DETONATOR and AUTHORS COMPUTER modes of the Head Commands (#598, #627, #628, #635,
/// docs/research/damocles-head-commands.md).
///
/// Only Open reads the Carried Stack's head. Read, Next and Previous act on the document already
/// open, whatever the head has rotated to since. The open document shows on the Benson Panel's
/// centre box, which scrolls the old panel out and the new one in over 64 VBLs; the keypad is
/// ignored until it finishes. A Read hands the current item's body to the message reveal, which
/// the script state owns, so this module only says which body to queue.

/// A panel as the centre box draws it: the title, what is drawn in its field if anything has
/// been, and the Open table row's two colours as ST `0RGB`. A document's field is its current
/// item's name; a switch's is its lamp, ON or OFF (`$04D992`); the AUTHORS COMPUTER's is its
/// option's value, three digits (`$04DA5A`); the A TO Z COMPUTER's is its two ten-character
/// rows joined by a newline (`$04DA06`).
export interface DocumentPanel {
  readonly colour15: number;
  readonly colour3: number;
  readonly item: string | null;
  readonly kind: 'aToZ' | 'computer' | 'document' | 'switch' | 'timedDetonator';
  /// The AUTHORS COMPUTER's option, `PARAMETER No`, once drawn; null on every other panel.
  readonly parameter: number | null;
  /// The activation-table item identity, also needed by the recovered panel art selector.
  readonly slot: number;
  readonly title: string;
}

/// A mode-6 row of the Open table at `$04D2C4`: a switch, whose index halved is its bit of the
/// long `$7872` (`$04D420`). The four disguised detonators are bits 3 to 6, whose title strips
/// read NOVA TRIGGER 1 to 4 in the #626 captures; the TV CONTROL is bit 0, which `$053440` reads
/// as `$7875` bit 0 to fade the TELEVISION's screen in and out (#816), and its title strip is its
/// model's name, `   TV CONTROL   ` at `$039921`. The GHETTOBLASTER is bit 1, which the music
/// gate `$0594A4` reads, and the GEIGER COUNTER bit 7, which the rate `$04C814` reads (#1213,
/// docs/research/damocles-devices-and-sights.md).
export interface SwitchRow {
  readonly colour15: number;
  readonly colour3: number;
  readonly index: number;
  readonly slot: number;
  readonly title: string;
}

export const SWITCH_ROWS: readonly SwitchRow[] = [
  {
    colour15: 0x0_44,
    colour3: 0x3_77,
    index: 0x00,
    slot: 93,
    title: 'TV CONTROL'
  },
  {
    colour15: 0x4_04,
    colour3: 0x7_37,
    index: 0x02,
    slot: 121,
    title: 'GHETTOBLASTER'
  },
  {
    colour15: 0x6_00,
    colour3: 0x7_55,
    index: 0x06,
    slot: 84,
    title: 'NOVA TRIGGER 1'
  },
  {
    colour15: 0x6_00,
    colour3: 0x7_55,
    index: 0x08,
    slot: 85,
    title: 'NOVA TRIGGER 2'
  },
  {
    colour15: 0x6_00,
    colour3: 0x7_55,
    index: 0x0a,
    slot: 86,
    title: 'NOVA TRIGGER 3'
  },
  {
    colour15: 0x6_00,
    colour3: 0x7_55,
    index: 0x0c,
    slot: 87,
    title: 'NOVA TRIGGER 4'
  },
  {
    colour15: 0x6_40,
    colour3: 0x7_60,
    index: 0x0e,
    slot: 149,
    title: 'GEIGER COUNTER'
  }
];

/// The GHETTOBLASTER (slot 121) and the GEIGER COUNTER (slot 149).
export const GHETTOBLASTER_SLOT = 121;
export const GEIGER_COUNTER_SLOT = 149;
/// Their bits of `$7872`: `$7860` 2 and 14 halved.
export const GHETTOBLASTER_BIT = 1;
export const GEIGER_COUNTER_BIT = 7;

/// The A TO Z COMPUTER's row of the Open table, mode 5 (`$04D36C`): a location readout whose
/// keys, Open aside, do nothing (`$04D3FA` dispatches only modes 2, 3, 4 and 6).
export const A_TO_Z_SLOT = 56;
export const A_TO_Z_ROW = {
  colour15: 0x0_36,
  colour3: 0x2_57,
  slot: A_TO_Z_SLOT,
  title: 'A TO Z COMPUTER'
} as const;
/// SIGHTS, slot 57, which opens no panel: carried, it draws the crosshair (`$051902`).
export const SIGHTS_SLOT = 57;

/// The AUTHORS COMPUTER's row of the Open table, mode 4 (`$04D364`).
export const AUTHORS_COMPUTER_SLOT = 101;
/// The TIMED DETONATOR, slot 145, the object table's only type 3 (`$04D69C`, #635).
export const TIMED_DETONATOR_SLOT = 145;
export const COMPUTER_ROW = {
  colour15: 0x6_66,
  colour3: 0x4_44,
  slot: AUTHORS_COMPUTER_SLOT,
  title: 'AUTHORS COMPUTER'
} as const;

/// The switch row an object slot opens, if it has one.
export const switchFor = (
  slot: number | null | undefined
): SwitchRow | undefined => SWITCH_ROWS.find(row => row.slot === slot);

/// A switch, the AUTHORS COMPUTER, the TIMED DETONATOR or the A TO Z COMPUTER: a panel that pages
/// no items, so its index and item stay 0.
export const pagesNoItems = (slot: number): boolean =>
  switchFor(slot) !== undefined ||
  slot === AUTHORS_COMPUTER_SLOT ||
  slot === TIMED_DETONATOR_SLOT ||
  slot === A_TO_Z_SLOT;

/// Bits 3 to 6 of `$7872`, the four disguised detonators, all of which the NOVABOMB waits on
/// (`$04D44E`).
export const DETONATOR_BITS = 0x78;

/// The bits of `$7872` a ported switch sets: the TV CONTROL's, the GHETTOBLASTER's, the four
/// detonators' and the GEIGER COUNTER's.
export const PORTED_SWITCH_BITS = SWITCH_ROWS.reduce(
  (bits, row) => bits | (1 << (row.index >> 1)),
  0
);

/// The bit of `$7872` a switch sets and clears: `$7860`, the row's index, shifted right once.
export const switchBit = (row: SwitchRow): number => row.index >> 1;

/// The centre box with its panels resolved for drawing. `null` is the DAMOCLES logo.
export interface CentreBoxSnapshot {
  readonly from: DocumentPanel | null;
  readonly steps: number;
  readonly to: DocumentPanel | null;
}

/// `$04D7D8`: a backward wrap sets the index to 8, whatever the document's length.
export const BACKWARD_WRAP_INDEX = 8;
/// `$04D25C`: the NOVAGEN SAFE opens only once `$7A60` is set, which only an explosion does.
/// A small EXPLOSIVE blast sets this gate.
export const NOVAGEN_SAFE_SLOT = 102;

export type HeadCommandOutcome =
  | { readonly kind: 'ignored' }
  | {
      /// `+`, `-` or `*` on the open AUTHORS COMPUTER (`$04D4D0`): the session owns its options.
      readonly key: '*' | '+' | '-';
      readonly kind: 'computer';
    }
  | {
      /// `$04D69C`: the TIMED DETONATOR's `+`, `-` and `*`; the session owns the charge and fuse.
      readonly key: '*' | '+' | '-';
      readonly kind: 'timedDetonator';
    }
  | {
      /// `+` (on) or `-` (off) on the open switch: the session owns `$7872`.
      readonly kind: 'switch';
      readonly on: boolean;
      readonly row: SwitchRow;
    }
  | {
      readonly kind: 'closed' | 'opened' | 'paged';
      readonly state: HeadCommandState;
    }
  | {
      /// The item whose body the message reveal is to queue.
      readonly item: number;
      readonly kind: 'read';
      readonly slot: number;
      readonly state: HeadCommandState;
    };

/// Close the open document: `$054686` clears `$785E` and scrolls the logo back. `$7858` and
/// `$7854` survive the close, but the next Open resets them, so nothing needs keeping.
export const closeDocument = closePanel;

/// Whether Open acts on `head`, the Carried Stack's head slot, once the transition allows a key:
/// it has a document, a switch or the computer in the Open table and is not the shut NOVAGEN
/// SAFE. The computer opens only while `seated` on the AUTHOR'S CHAIR (`$04D268`).
export const opensHead = (
  head: number | undefined,
  documents: DamoclesDocuments,
  seated = false,
  safeGate = false
): head is number =>
  head !== undefined &&
  (head !== NOVAGEN_SAFE_SLOT || safeGate) &&
  (documentFor(documents, head) !== undefined ||
    switchFor(head) !== undefined ||
    head === TIMED_DETONATOR_SLOT ||
    head === A_TO_Z_SLOT ||
    (head === AUTHORS_COMPUTER_SLOT && seated));

/// Damocles's Open table as the shared Head Commands read it.
const damoclesTable = (
  documents: DamoclesDocuments,
  seated: boolean,
  safeGate: boolean
): HeadTable => ({
  items: slot => documentFor(documents, slot)?.items.length ?? 0,
  kind: slot =>
    documentFor(documents, slot) !== undefined
      ? 'document'
      : switchFor(slot) !== undefined
        ? 'switch'
        : slot === TIMED_DETONATOR_SLOT
          ? 'timedDetonator'
          : slot === AUTHORS_COMPUTER_SLOT
            ? 'computer'
            : slot === A_TO_Z_SLOT
              ? 'readout'
              : undefined,
  opens: slot => opensHead(slot, documents, seated, safeGate)
});

/// `$04D3D2` for the document, switch, TIMED DETONATOR, AUTHORS COMPUTER and A TO Z COMPUTER
/// modes; the last ignores every key but Open. `head` is the
/// Carried Stack's head slot, if it has one, and `readPending` is `$7B96`, which a Read waits on.
/// The shared rules are in `interaction/headCommands.ts`; Damocles closes a panel opened again
/// (#595) and leaves index 8 after a backward wrap (`$04D7D8`).
export const headCommand = (
  state: HeadCommandState,
  command: HeadCommand,
  head: number | undefined,
  documents: DamoclesDocuments,
  readPending: boolean,
  seated = false,
  safeGate = false
): HeadCommandOutcome => {
  const outcome = runHeadCommand(
    state,
    command,
    head,
    damoclesTable(documents, seated, safeGate),
    { backwardWrapIndex: () => BACKWARD_WRAP_INDEX, reopen: 'close' },
    readPending
  );
  if (outcome.kind === 'key') {
    return outcome.panel === 'computer' || outcome.panel === 'timedDetonator'
      ? { key: outcome.key, kind: outcome.panel }
      : { kind: 'ignored' };
  }
  if (outcome.kind === 'switch') {
    return { kind: 'switch', on: outcome.on, row: switchFor(outcome.slot)! };
  }
  return outcome;
};
