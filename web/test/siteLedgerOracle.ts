import type {
  EndgameCombat,
  ObjectEffectsDocument
} from '../src/payload/documents.ts';
import type { WorldEvent } from '../src/session/worldEvents.ts';
import type { Location } from '../src/world/index.ts';

/// Test-only comparison oracle capturing the pre-ECS byte-table Site Ledger
/// behaviour for #1337 / #1340, to be retired once permanent behavioural
/// coverage replaces it in #1342.
///
/// Kept independent of `src/session/sites.ts` so switching production storage
/// to the ECS World does not alter the reference implementation.

export type OracleSiteRules = EndgameCombat['siteDestruction'];
export type OracleMetalDetectorRules = ObjectEffectsDocument['metalDetector'];
export type OracleFaction = 'mechanoid' | 'palyar';

export type OracleSiteStrike =
  | { readonly kind: 'inert' }
  | { readonly kind: 'neutral' }
  | {
      readonly faction: OracleFaction;
      readonly kind: 'destroyed';
      readonly reaction: number | undefined;
      readonly site: number;
    }
  | {
      readonly faction: OracleFaction;
      readonly grateful: OracleFaction;
      readonly kind: 'gratitude';
      readonly reaction: number;
      readonly site: number;
    }
  | { readonly kind: 'restored' }
  | { readonly kind: 'awayFromPlayer' };

export interface OracleMetalDetectorInput {
  readonly altitude: number;
  readonly carried: boolean;
  readonly cell: number | undefined;
  readonly liftBensonColour?: number | undefined;
  readonly liftJourneyActive?: boolean;
  readonly location: Location;
}

export interface OracleSiteObservations {
  readonly destroyedCells: string;
  readonly mechanoidDestroyed: number;
  readonly palyarDestroyed: number;
}

export interface OracleSiteSaveProjection {
  readonly mechanoidDestroyed: number;
  readonly palyarDestroyed: number;
  readonly siteTable: readonly number[];
}

const BYTE = 0xff;

/// Ascending lower-case two-digit hex cell list, matching `observationsOf`
/// and independent of any internal storage or ECS allocation order.
export const formatDestroyedCells = (cells: Iterable<number>): string =>
  [...cells]
    .sort((a, b) => a - b)
    .map(cell => cell.toString(16).padStart(2, '0'))
    .join(',');

/// The ordered World Events a Gameplay Session raises for a Site strike.
export const oracleWorldEventsForStrike = (
  cell: number,
  struck: OracleSiteStrike
): WorldEvent[] => {
  const events: WorldEvent[] = [];
  if (struck.kind === 'destroyed' || struck.kind === 'gratitude') {
    events.push({
      cell,
      faction: struck.faction,
      kind: 'destroyed',
      reacting: struck.kind === 'destroyed' && struck.reaction !== undefined,
      site: struck.site
    });
  }
  if (struck.kind === 'gratitude') {
    events.push({
      faction: struck.grateful,
      kind: 'gratitude'
    });
  }
  return events;
};

/// Reference byte-table implementation of Targ's Site Ledger.
export class SiteLedgerOracle {
  private readonly rules: OracleSiteRules;
  private readonly table: number[];
  private palyar = 0;
  private mechanoid = 0;

  constructor(rules: OracleSiteRules, table?: readonly number[]) {
    this.rules = rules;
    this.table = [...(table ?? rules.initialTable)];
  }

  static restore(
    rules: OracleSiteRules,
    table: readonly number[],
    palyar: number,
    mechanoid: number
  ): SiteLedgerOracle {
    const oracle = new SiteLedgerOracle(rules, table);
    oracle.palyar = palyar;
    oracle.mechanoid = mechanoid;
    return oracle;
  }

  get bytes(): readonly number[] {
    return this.table;
  }

  get palyarDestroyed(): number {
    return this.palyar;
  }

  get mechanoidDestroyed(): number {
    return this.mechanoid;
  }

  destroyedCells(): number[] {
    const destroyed: number[] = [];
    for (const [cell, byte] of this.table.entries()) {
      if ((byte & this.rules.destroyedMask) !== 0) {
        destroyed.push(cell);
      }
    }
    return destroyed;
  }

  /// World Port `destroyed(cell)` predicate.
  destroyed(cell: number): boolean {
    const byte = this.table[cell];
    return byte !== undefined && (byte & this.rules.destroyedMask) !== 0;
  }

  /// Metal Detector `bensonColour` readout for the given player state.
  metalDetectorColour(
    detector: OracleMetalDetectorRules,
    input: OracleMetalDetectorInput
  ): number | undefined {
    if (input.liftJourneyActive) {
      return input.liftBensonColour;
    }
    if (!input.carried) {
      return undefined;
    }
    if (
      input.location.kind !== 'surface' ||
      Math.floor(input.altitude / 0x1_00_00) >= detector.altitudeHighByteLimit
    ) {
      return detector.colours.neutral;
    }
    if (input.cell === undefined || input.cell === 0) {
      return detector.colours.neutral;
    }
    const flags = this.table[input.cell];
    if (flags === undefined || (flags & detector.neutralMask) !== 0) {
      return detector.colours.neutral;
    }
    return (flags & detector.mechanoidMask) !== 0
      ? detector.colours.mechanoid
      : detector.colours.palyar;
  }

  /// Semantic observation subset owned by the Site Ledger.
  observations(): OracleSiteObservations {
    return {
      destroyedCells: formatDestroyedCells(this.destroyedCells()),
      mechanoidDestroyed: this.mechanoid,
      palyarDestroyed: this.palyar
    };
  }

  /// Save Snapshot combat fields owned by the Site Ledger, indexed 0..255.
  saveProjection(): OracleSiteSaveProjection {
    return {
      mechanoidDestroyed: this.mechanoid,
      palyarDestroyed: this.palyar,
      siteTable: [...this.table]
    };
  }

  /// Applies one strike in the Reference Build's exact commit order.
  strike(
    cell: number,
    options: {
      readonly playerCell: number;
      readonly restorationCarried: boolean;
    }
  ): OracleSiteStrike {
    const rules = this.rules;
    const before = this.table[cell]!;
    this.table[cell] = before | rules.destroyedMask;

    if (rules.requiresPlayerCell && options.playerCell !== cell) {
      return { kind: 'awayFromPlayer' };
    }

    if (options.restorationCarried) {
      this.table[cell] = before & rules.restorationKeepMask;
      return { kind: 'restored' };
    }

    if (before === this.table[cell]) {
      return { kind: 'inert' };
    }

    const byte = this.table[cell]!;
    if ((byte & rules.neutralMask) !== 0) {
      return { kind: 'neutral' };
    }

    const faction: OracleFaction =
      (byte & rules.mechanoidMask) !== 0 ? 'mechanoid' : 'palyar';
    if (faction === 'mechanoid') {
      this.mechanoid = (this.mechanoid + 1) & BYTE;
    } else {
      this.palyar = (this.palyar + 1) & BYTE;
    }
    const site = byte & rules.lowIdMask;

    const objective = rules.factionObjective;
    const difference = (this.mechanoid - this.palyar) & BYTE;
    const trailing = (difference & 0x80) !== 0;
    const lead = trailing ? difference ^ BYTE : difference;
    if (lead >= objective.threshold) {
      return {
        faction,
        grateful: trailing ? 'mechanoid' : 'palyar',
        kind: 'gratitude',
        reaction: trailing ? objective.mechanoidScript : objective.palyarScript,
        site
      };
    }

    if (site === 0) {
      return { faction, kind: 'destroyed', reaction: undefined, site };
    }
    this.table[cell] = byte & rules.reactionWipeMask;
    return {
      faction,
      kind: 'destroyed',
      reaction: rules.reactionDispatchBase | site,
      site
    };
  }
}
