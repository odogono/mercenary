import type { DionContent } from './content.ts';
import { address, list, record } from './read.ts';
import { emptyNarrative, type DionScriptState } from './script.ts';
import type { TourcraftContent } from './tourcraftContent.ts';
import { FLEET_TOTAL } from './tourcraftEncounter.ts';

export const pollDecimal = (v: number) => (v >> 4) * 10 + (v & 15);

const CASH_MODULUS = 1_000_000_000_000n;

export interface TourcraftScriptState extends DionScriptState {
  readonly availabilityBytes: readonly (readonly [number, number])[];
  /// `$71FB`: the ST scancode of the last key the input routine took from the mailbox
  /// (`$56844`), which `if_key` reads (#1099).
  readonly lastKey: number;
  /// `$759A..$75A3`: the name typed on the REGISTRATION CARD, space-padded, which `]` inserts;
  /// `nameCursor` is `$6EC2` less `$759A` (#1086).
  readonly name: string;
  readonly nameCursor: number;
  readonly poll: readonly [number, number];
  readonly timedTarget: number | null;
  readonly timerBits: number;
  /// `$7282`: the script the indoor location-trigger reader `$5B6BE` last requested, 0 when
  /// no row matched (#1086).
  readonly triggerCandidate: number;
}
export type TourcraftScriptEffect =
  /// `set_account` and `add_account` on account `$F8`, the cash `$72DE` (#1099): twelve BCD
  /// digits, set or added with the carry out of the top digit dropped.
  | { readonly kind: 'cash'; readonly value: string }
  | { readonly kind: 'cashAdd'; readonly value: string }
  /// `$55B6A`, as a matching `if_key` plays it.
  | { readonly kind: 'click' }
  | { readonly kind: 'encounter'; readonly request: number }
  | { readonly kind: 'modelSwapA' }
  | { readonly kind: 'modelSwapB' }
  /// `$52EF2`: set (or clear) bit `bit` of slot `slot`'s state byte `$641E+4n` (#1086).
  | {
      readonly bit: number;
      readonly kind: 'objectBit';
      readonly set: boolean;
      readonly slot: number;
    };

/// Taxi and pilot animation sequences are simulation data in both engines.
export const tourcraftService = (
  content: TourcraftContent
): DionContent['service'] => ({
  ...content.legacy.service,
  headTurns: new Map([
    ...content.legacy.service.headTurns,
    ...Object.entries(
      record(content.programmes['headSequences'], 'headSequences')
    ).map(
      ([key, values]) =>
        [
          address(key, 'sequence') - 0x6_fd_44,
          (list(values, 'durations') as number[]).slice(0, -1)
        ] as const
    )
  ])
});

/// Shared gameplay state for registration, cash, inventory and location triggers.
export abstract class TourcraftNarrative {
  state: TourcraftScriptState;
  abstract start(script: number): boolean;
  protected abstract admits(script: number): boolean;
  protected abstract request(
    text: string,
    hold: number,
    scrollsOut?: boolean
  ): boolean;
  protected effects: TourcraftScriptEffect[] = [];
  constructor(
    protected readonly content: DionContent,
    restore?: TourcraftScriptState,
    protected readonly held: (slot: number) => boolean = () => false,
    poll: readonly [number, number] = [0x27, 0x73],
    registration: {
      readonly cursor: number;
      readonly name: string;
      readonly triggerCandidate: number;
    } = { cursor: 0, name: ' '.repeat(10), triggerCandidate: 0 },
    keyLatch = 0,
    private readonly cash: () => string = () => '000000000000',
    seededAvailability: readonly (readonly [number, number])[] = [],
    private readonly statusCounters: () => {
      readonly fleetRemaining?: number;
      readonly mineSites: number;
      readonly shields: number;
    } = () => ({ fleetRemaining: FLEET_TOTAL, mineSites: 6, shields: 5 }),
    protected readonly bilInLogosPrison: () => boolean = () => false,
    /// `$2B` (`$52F3E`): the player is a Taxi's passenger (`$6EB3` bit 6 with rate `$6CBC` < 0).
    protected readonly taxiPassenger: () => boolean = () => false
  ) {
    const flags = Array<boolean>(64).fill(false);
    flags[6] = true;
    flags[15] = true;
    const availabilityBytes = seededAvailability;
    this.state = restore ?? {
      ...emptyNarrative(),
      availabilityBytes,
      available: availabilityBytes.filter(([, v]) => v & 128).map(([id]) => id),
      flags,
      hold: 150,
      lastKey: keyLatch,
      name: registration.name,
      nameCursor: registration.cursor,
      poll,
      timedTarget: null,
      timerBits: 65_507,
      triggerCandidate: registration.triggerCandidate,
      wait: 29
    };
  }
  idMessage(id: number): boolean {
    const message = this.content.messages[id];
    return (
      message !== undefined &&
      this.request(message.text, 200, message.scrollsOut)
    );
  }
  /// `$52860`: one row of a document a Read hands to the message bar, held as an ID message is.
  present(text: string, scrollsOut: boolean): boolean {
    return this.request(text, 200, scrollsOut);
  }
  protected messageText(text: string): string {
    const counters = this.statusCounters();
    return text
      .replaceAll('[', String(pollDecimal(this.state.poll[0])))
      .replaceAll('^0', String(pollDecimal(this.state.poll[1])))
      .replaceAll('^1', String(counters.mineSites))
      .replaceAll('^2', String(counters.fleetRemaining ?? FLEET_TOTAL))
      .replaceAll('^3', String(counters.shields))
      .replaceAll(']', this.state.name.trimEnd());
  }
  /// The cash as this frame's undrained account effects leave it.
  protected pendingCash(): string {
    let cash = BigInt(this.cash());
    for (const e of this.effects) {
      if (e.kind === 'cash') {
        cash = BigInt(e.value);
      } else if (e.kind === 'cashAdd') {
        cash = (cash + BigInt(e.value)) % CASH_MODULUS;
      }
    }
    return String(cash).padStart(12, '0');
  }
  /// `$56844`: a key the input routine takes from the mailbox is latched in `$71FB`.
  latchKey(scancode: number): void {
    this.state = { ...this.state, lastKey: scancode };
  }
  /// `$567AE`: a key while the REGISTRATION CARD (a category-7 panel) is open. Return sets
  /// flag 10 and requests registration `$0F`, and the caller closes the panel; another key's
  /// character (`$56AA2`) is typed at the cursor, Backspace (8) rubs out the one before it,
  /// and the cursor stops at ten (#1086). Says whether the panel closes.
  registrationKey(scancode: number, keymap: readonly number[]): boolean {
    if (scancode === 0x1c) {
      const flags = [...this.state.flags];
      flags[10] = true;
      this.state = { ...this.state, flags };
      this.start(0x0f);
      return true;
    }
    const code = keymap[scancode] ?? 0;
    const { name, nameCursor } = this.state;
    if (code === 0) {
      return false;
    }
    if (code === 8) {
      if (nameCursor > 0) {
        const at = nameCursor - 1;
        this.state = {
          ...this.state,
          name: `${name.slice(0, at)} ${name.slice(at + 1)}`,
          nameCursor: at
        };
      }
      return false;
    }
    if (nameCursor < 10) {
      this.state = {
        ...this.state,
        name: `${name.slice(0, nameCursor)}${String.fromCharCode(code)}${name.slice(nameCursor + 1)}`,
        nameCursor: nameCursor + 1
      };
    }
    return false;
  }
  /// `$5B6BE` after a region re-scan: the first row matching the cell, the region (0 is any
  /// region while region flag bit 14 is clear) and the Floor (negative is any) requests its
  /// script if it is not the last candidate; no match clears the candidate. Only an admitted
  /// script is requested, so another Body's rows for unported scripts leave play unchanged.
  locationTrigger(
    rows: readonly {
      readonly cell: number;
      readonly floor: number;
      readonly region: number;
      readonly script: number;
    }[],
    at: {
      readonly cell: number;
      readonly floor: number;
      readonly region: number;
      readonly regionFlags: number;
    }
  ): number | null {
    const row = rows.find(
      r =>
        r.cell === at.cell &&
        (r.region === 0
          ? (at.regionFlags & 0x40_00) === 0
          : r.region === (at.region & 0xff)) &&
        (r.floor >= 0x80 || r.floor === (at.floor & 0xff))
    );
    if (row === undefined) {
      this.state = { ...this.state, triggerCandidate: 0 };
      return null;
    }
    if (row.script === this.state.triggerCandidate) {
      return null;
    }
    this.state = { ...this.state, triggerCandidate: row.script };
    return this.requestScript(row.script);
  }
  /// `$55A1A` for a trigger's script: an admitted one is started, and any other is returned,
  /// so the session can name it as unported (ADR 0064).
  private requestScript(script: number): number | null {
    if (!this.admits(script)) {
      return script;
    }
    this.start(script);
    return null;
  }
  /// `$55FE4` on a surface cell change at ground level: each region-`$FF` row for the new
  /// cell requests its script, with no candidate kept.
  surfaceTrigger(
    rows: readonly {
      readonly cell: number;
      readonly region: number;
      readonly script: number;
    }[],
    cell: number
  ): number | null {
    const row = rows.find(r => r.cell === cell && r.region === 0xff);
    return row === undefined ? null : this.requestScript(row.script);
  }
  drainEffects(): TourcraftScriptEffect[] {
    const effects = this.effects;
    this.effects = [];
    return effects;
  }
}
