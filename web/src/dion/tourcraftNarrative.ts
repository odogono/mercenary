import type { DionContent } from './content.ts';
import type { DionInstruction } from './narrative.ts';
import { address, list, record } from './read.ts';
import {
  DionNarrative,
  emptyNarrative,
  type DionScriptState
} from './script.ts';
import type {
  DriverScriptRecord,
  TourcraftContent
} from './tourcraftContent.ts';
import { FLEET_TOTAL } from './tourcraftEncounter.ts';

export const pollDecimal = (v: number) => (v >> 4) * 10 + (v & 15);

const digits = (v: unknown, at: string): string => {
  if (typeof v !== 'string' || !/^\d{12}$/.test(v)) {
    throw new Error(`${at}: expected twelve BCD digits`);
  }
  return v;
};

/// `if_account_at_least`'s long and word operands: BCD digits, kept as their hex value.
const bcdOperand = (v: unknown, width: number): number => {
  if (
    typeof v !== 'string' ||
    !new RegExp(String.raw`^\$\d{${width}}$`).test(v)
  ) {
    throw new Error(`account operand: expected ${width} BCD digits`);
  }
  return Number.parseInt(v.slice(1), 16);
};

const CASH = 0xf8;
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

/// The recovered one-opcode scheduler, kept title-local. Damocles's run-to-block
/// interpreter and frame-counted waits cannot implement Dion's VBL-owned timer.
export const tourcraftNarrativeContent = (
  content: TourcraftContent
): DionContent => {
  const routines = [
    ...list(content.programmes['scripts'], 'scripts'),
    content.programmes['sharedReturn']
  ].map(v => {
    const r = record(v, 'routine');
    return {
      instructions: list(r['instructions'], 'instructions').map(v => {
        const i = record(v, 'instruction');
        const operands = list(i['operands'] ?? [], 'operands').map((v, n) =>
          // An account's six BCD bytes, as twelve decimal digits.
          (i['name'] === 'set_account' || i['name'] === 'add_account') &&
          n === 1
            ? Number(digits(v, 'account digits'))
            : i['name'] === 'if_account_at_least' && n > 0
              ? bcdOperand(v, n === 1 ? 8 : 4)
              : typeof v === 'string'
                ? address(v, 'operand')
                : address(record(v, 'operand')['address'], 'operand.address')
        );
        const next = address(
          list(record(i['source'], 'source')['range'], 'range')[1],
          'next'
        );
        return {
          address: address(i['address'], 'address'),
          ...(i['branch'] === undefined
            ? {}
            : {
                branch: {
                  call: record(i['branch'], 'branch')['call'] === true,
                  invert: record(i['branch'], 'branch')['invert'] === true
                }
              }),
          name: String(i['name']),
          next,
          op: address(i['op'], 'op'),
          operands,
          ...(i['target'] === undefined
            ? {}
            : { target: address(i['target'], 'target') }),
          text:
            i['text'] === undefined
              ? undefined
              : String(record(i['text'], 'text')['text'])
        };
      }),
      name: String(r['id'] ?? 'shared-return')
    };
  });
  return {
    ...content.legacy,
    scripts: {
      ...content.legacy.scripts,
      entries: new Map([
        ...content.legacy.scripts.entries,
        ...Object.entries(record(content.programmes['entries'], 'entries')).map(
          ([id, pc]) => [Number(id), address(pc, 'entry')] as const
        )
      ]),
      routines: [...content.legacy.scripts.routines, ...routines]
    },
    service: tourcraftService(content)
  };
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

export class TourcraftNarrative extends DionNarrative {
  declare state: TourcraftScriptState;
  get hasTimedContinuation(): boolean {
    return this.state.timedTarget !== null;
  }
  step(action: () => void): void {
    action();
  }
  connect?(
    content: TourcraftContent,
    restore?: import('./session.ts').DionResumeRecord
  ): void;
  continuation?(): { readonly story: unknown };
  protected effects: TourcraftScriptEffect[] = [];
  private readonly expandedInstructions: ReadonlyMap<number, DionInstruction>;
  constructor(
    content: DionContent,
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
    super(content);
    this.expandedInstructions = new Map(
      content.scripts.routines.flatMap(r =>
        r.instructions.map(i => [i.address, i] as const)
      )
    );
    const flags = Array<boolean>(64).fill(false);
    flags[6] = true;
    flags[15] = true;
    const availabilityBytes: readonly (readonly [number, number])[] =
      seededAvailability.length > 0
        ? seededAvailability.map(([id, v]) => [id, v] as const)
        : [
            [2, 160],
            [3, 224],
            [5, 160],
            [6, 160],
            [15, 160],
            [18, 160],
            [19, 160],
            [22, 224],
            [23, 224],
            [24, 160],
            [25, 224],
            [27, 160],
            [28, 160],
            [41, 192],
            [42, 192],
            [51, 128],
            [52, 128],
            [111, 224],
            [112, 224],
            [115, 160],
            [119, 160],
            [129, 160],
            [135, 224]
          ];
    this.state = restore ?? {
      ...emptyNarrative(),
      availabilityBytes,
      available: availabilityBytes.filter(([, v]) => v & 128).map(([id]) => id),
      flags,
      hold: 150,
      lastKey: keyLatch,
      name: registration.name,
      nameCursor: registration.cursor,
      pc: 0x6_ff_57,
      poll,
      stack: [0x7_66_d5],
      timedTarget: null,
      timerBits: 65_507,
      triggerCandidate: registration.triggerCandidate,
      wait: 29
    };
  }
  protected override request(
    text: string,
    hold: number,
    scrollsOut = false
  ): boolean {
    return super.request(this.messageText(text), hold, scrollsOut);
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
  override start(id: number): boolean {
    const bytes = new Map(this.state.availabilityBytes);
    const availability = bytes.get(id) ?? 0;
    if (!(availability & 128)) {
      return false;
    }
    if (this.state.flags[6]) {
      if (!(availability & 32)) {
        return false;
      }
      this.state = { ...this.state, queued: id };
      return false;
    }
    const entry = this.content.scripts.entries.get(id);
    if (entry === undefined) {
      return false;
    }
    if (!(availability & 64)) {
      bytes.set(id, availability & 127);
    }
    this.enter(entry);
    this.state = {
      ...this.state,
      availabilityBytes: [...bytes],
      available: [...bytes].filter(([, v]) => v & 128).map(([id]) => id)
    };
    return true;
  }
  /// `$4DBF4` at a Taxi's Start (#1262): request the Driver Script of the first record for the
  /// taxi's key whose origin and destination match (0 matching any) and whose script
  /// `$55A1A` finds available, skipping consumed once-only scripts.
  startDriverScript(
    records: readonly DriverScriptRecord[],
    key: number,
    origin: number,
    destination: number
  ): void {
    const bytes = new Map(this.state.availabilityBytes);
    const record = records.find(
      r =>
        r.key === key &&
        (r.origin === 0 || r.origin === origin) &&
        (r.destination === 0 || r.destination === destination) &&
        ((bytes.get(r.script) ?? 0) & 128) !== 0
    );
    if (record !== undefined) {
      this.start(record.script);
    }
  }
  private enter(pc: number): void {
    const flags = [...this.state.flags];
    flags[6] = true;
    const stack =
      this.state.pc === null
        ? this.state.stack
        : [...this.state.stack, this.state.pc];
    if (stack.length > 8) {
      throw new Error('Dion return stack exceeded eight entries');
    }
    this.state = { ...this.state, flags, pc, stack };
  }
  top(seconds: number): void {
    if (!this.state.flags[9] && seconds >= 32_400) {
      this.start(0x77);
    } else if (this.state.flags[9] && seconds >= 61_200) {
      this.start(0x13);
    }
    if (
      this.state.timedTarget !== null &&
      this.state.timerBits >= 32_768 &&
      !this.state.flags[6]
    ) {
      const target = this.state.timedTarget;
      this.state = { ...this.state, timedTarget: null };
      this.enter(target);
    }
  }
  override tick(): void {
    super.tick();
    this.state = {
      ...this.state,
      timerBits: (this.state.timerBits - 1) & 65_535
    };
  }
  override frame(): void {
    if (this.state.message.busy) {
      return;
    }
    if (!this.state.flags[6] && this.state.queued !== null) {
      const id = this.state.queued;
      this.state = { ...this.state, queued: null };
      this.start(id);
    }
    const i =
      this.state.pc === null
        ? undefined
        : this.expandedInstructions.get(this.state.pc);
    if (!i) {
      super.frame();
      return;
    }
    let next = i.next;
    const op = i.operands;
    switch (i.op) {
      case 0x0d:
      case 0x0e: {
        if (op[0] !== CASH) {
          throw new Error('Unsupported account');
        }
        const value = String(op[1]!).padStart(12, '0');
        // `$52C8A`: adding to the cash clicks first; setting it does not.
        if (i.op === 0x0e) {
          this.effects.push({ kind: 'click' });
        }
        this.effects.push({ kind: i.op === 0x0d ? 'cash' : 'cashAdd', value });
        break;
      }
      case 0x0b:
      case 0x0c:
      case 0x12:
      case 0x17:
      case 0x23:
      case 0x29:
      case 0x2b: {
        if (i.op === 0x23 && op[0] !== CASH) {
          throw new Error('Unsupported account');
        }
        // `$17`: the operand below the poll byte `$6EAA`, compared as BCD bytes. `$23`: the
        // 48-bit account at least the long and word operands, as BCD digits. `$29` (`if_6B84`,
        // `$52FE0`): `cmpi.l #$44010032, $6b84.l` (PCB SEATED slot 218 inside LOGOS `8:$32`
        // Floor 0 Region 1). `$2B` (`$52F3E`): the player rides a Taxi (#1262).
        const condition =
          i.op === 0x0b
            ? op[0] === this.state.lastKey
            : i.op === 0x0c
              ? this.held(op[0]!)
              : i.op === 0x17
                ? op[0]! < this.state.poll[0]
                : i.op === 0x23
                  ? BigInt(this.pendingCash()) >=
                    BigInt(
                      op[1]!.toString(16).padStart(8, '0') +
                        op[2]!.toString(16).padStart(4, '0')
                    )
                  : i.op === 0x29
                    ? this.bilInLogosPrison()
                    : i.op === 0x2b
                      ? this.taxiPassenger()
                      : Boolean(this.state.flags[op[0]!]);
        if (i.op === 0x0b && condition) {
          this.effects.push({ kind: 'click' });
        }
        if (condition !== Boolean(i.branch?.invert)) {
          if (!this.expandedInstructions.has(i.target!)) {
            throw new Error('Excluded Dion campaign branch');
          }
          if (i.branch?.call) {
            this.state = { ...this.state, stack: [...this.state.stack, next] };
          }
          next = i.target!;
        }
        break;
      }
      case 0x10: {
        const flag = op[0]!;
        const flags = [...this.state.flags];
        flags[flag] = true;
        // `$52CCA`: setting one of the six advertising flags (0..5) advances `$6EDA`
        // first, then requests script `$10` through `$55A1A` once all six are set.
        this.state = { ...this.state, flags, pc: next };
        if (flag < 6 && flags.slice(0, 6).every(Boolean)) {
          this.start(0x10);
        }
        return;
      }
      case 0x16: {
        // $52DE8: ABCD uses the full operand byte, including bit7.
        const sum = pollDecimal(this.state.poll[0]) + pollDecimal(op[0]!);
        const value =
          op[0]! & 128 ? (sum <= 100 ? 1 : sum - 100) : Math.min(sum, 99);
        const bcd = (v: number) => (Math.floor(v / 10) << 4) | (v % 10);
        this.state = { ...this.state, poll: [bcd(value), bcd(100 - value)] };
        break;
      }
      case 0x1c:
        // `$52EB4`: `move.w #$00FF, ($71FA).w` clears the key-latch byte `$71FB` to `$FF`,
        // so an earlier key press does not immediately answer a following `if_key`.
        this.state = { ...this.state, lastKey: 0xff };
        break;
      case 0x27:
        this.effects.push({ kind: 'modelSwapA' });
        break;
      case 0x28:
        this.effects.push({ kind: 'modelSwapB' });
        break;
      case 0x20:
        // DOOR KEY A 38's bit stays `keyA` (the opening script); any other is the resident's.
        if (op[0] === 0x26 && op[1] === 0x87) {
          super.frame();
          return;
        }
        this.effects.push({
          bit: op[1]! & 7,
          kind: 'objectBit',
          set: (op[1]! & 0x80) !== 0,
          slot: op[0]!
        });
        break;
      case 0x24: {
        const bytes = new Map(this.state.availabilityBytes);
        bytes.set(op[0]!, op[1]!);
        this.state = {
          ...this.state,
          availabilityBytes: [...bytes],
          available: [...bytes].filter(([, v]) => v & 128).map(([id]) => id)
        };
        break;
      }
      case 0x26:
        this.state = {
          ...this.state,
          timedTarget: 0x6_fd_44 + op[1]!,
          timerBits: op[0]!
        };
        break;
      case 0x2a:
        this.effects.push({ kind: 'encounter', request: 0xff_00 | op[0]! });
        break;
      default:
        super.frame();
        return;
    }
    this.state = { ...this.state, pc: next };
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
  protected admits(script: number): boolean {
    return this.content.scripts.entries.has(script);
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
