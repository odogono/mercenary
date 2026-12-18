import { defineComponent, s } from '@odgn/ecs/component';
import { createWorld } from '@odgn/ecs/world';

import type { EndgameCombat } from '../payload/documents.ts';
import type { SaveSnapshot } from './save.ts';
import type { WorldEvent } from './worldEvents.ts';

/// The Site Ledger and the commit path that changes it.
///
/// The Reference Build keeps one byte per Site holding three things at once —
/// whether it has been destroyed, which faction owned it, and which reaction it
/// has left to dispatch — and the commit path reads and rewrites that byte in a
/// fixed order. Keeping the bytes rather than a set of destroyed cells is what
/// lets a reaction be spent: a Site restored and struck again has the same
/// destroyed bit as the first time and no reaction behind it.

type SiteRules = EndgameCombat['siteDestruction'];

export type Faction = 'mechanoid' | 'palyar';

/// What a strike committed, and what the session owes the scripts because of it.
export type SiteStrike =
  /// The Site was already destroyed. The impact still happened; nothing else did.
  | { readonly kind: 'inert' }
  /// A neutral Site: destroyed, but counted by neither faction and reacted to
  /// by neither.
  | { readonly kind: 'neutral' }
  /// Destroyed and counted for `faction`, the Site's owner. `site` is its low
  /// id before the strike, which selects its reaction. `reaction` is the Benson Script the Site had left,
  /// which is absent once it has been spent.
  | {
      readonly faction: Faction;
      readonly kind: 'destroyed';
      readonly reaction: number | undefined;
      readonly site: number;
    }
  /// Destroyed and counted, and the lead it created reached the Gratitude
  /// Threshold: `grateful` is the faction the player has helped. The thanking
  /// script replaces the Site's own reaction, which is left unspent.
  | {
      readonly faction: Faction;
      readonly grateful: Faction;
      readonly kind: 'gratitude';
      readonly reaction: number;
      readonly site: number;
    }
  /// The Anti Time Bomb put the Site back. Nothing was counted, in either
  /// direction, and no reaction was spent.
  | { readonly kind: 'restored' }
  /// The Site was destroyed, but the player was over a different cell when the
  /// shot landed, so nobody was counted and nobody reacted. The bit stays set,
  /// and the Anti Time Bomb does not get a look either.
  | { readonly kind: 'awayFromPlayer' };

interface StrikeOptions {
  readonly playerCell: number;
  readonly restorationCarried: boolean;
}

const BYTE = 0xff;

const site = defineComponent({ id: 'site', schema: { cell: s.int() } });
const status = defineComponent({ id: 'siteStatus', schema: { byte: s.int() } });
const counts = defineComponent({
  id: 'factionCounts',
  schema: { mechanoid: s.int(), palyar: s.int() }
});

export const openTargWorld = () => createWorld([site, status, counts]);
export type TargWorld = Awaited<ReturnType<typeof openTargWorld>>;
type Entity = ReturnType<TargWorld['create']>;

export class SiteLedger {
  private readonly cells: Entity[] = [];
  private readonly session: Entity;

  constructor(
    private readonly world: TargWorld,
    private readonly rules: SiteRules,
    saved: SaveSnapshot['combat'] = null,
    order: Iterable<number> = rules.initialTable.keys(),
    private readonly onFault?: (cause: unknown) => never
  ) {
    const table = saved?.siteTable ?? rules.initialTable;
    this.session = world.create({
      factionCounts: {
        mechanoid: saved?.mechanoidDestroyed ?? 0,
        palyar: saved?.palyarDestroyed ?? 0
      }
    });
    for (const cell of order) {
      this.cells[cell] = world.create({
        site: { cell },
        siteStatus: { byte: table[cell]! }
      });
    }
    world.flush();
  }

  private access<T>(operation: () => T): T {
    try {
      return operation();
    } catch (error) {
      if (this.onFault !== undefined) {
        this.onFault(error);
      }
      throw error;
    }
  }

  get bytes(): number[] {
    return this.access(() => this.cells.map(row => row.siteStatus.byte));
  }

  byte(cell: number): number | undefined {
    return this.access(() => this.cells[cell]?.siteStatus.byte);
  }

  get palyarDestroyed(): number {
    return this.access(() => this.session.factionCounts.palyar);
  }

  get mechanoidDestroyed(): number {
    return this.access(() => this.session.factionCounts.mechanoid);
  }

  destroyed(cell: number): boolean {
    return ((this.byte(cell) ?? 0) & this.rules.destroyedMask) !== 0;
  }

  destroyedCells(): number[] {
    return this.access(() => {
      const destroyed: number[] = [];
      for (const cell of this.cells.keys()) {
        if (
          (this.cells[cell]!.siteStatus.byte & this.rules.destroyedMask) !==
          0
        ) {
          destroyed.push(cell);
        }
      }
      return destroyed;
    });
  }

  impact(cell: number, options: StrikeOptions): WorldEvent[] {
    const struck = this.strike(cell, options);
    if (struck.kind !== 'destroyed' && struck.kind !== 'gratitude') {
      return [];
    }
    const events: WorldEvent[] = [
      {
        cell,
        faction: struck.faction,
        kind: 'destroyed',
        reacting: struck.kind === 'destroyed' && struck.reaction !== undefined,
        site: struck.site
      }
    ];
    if (struck.kind === 'gratitude') {
      events.push({ faction: struck.grateful, kind: 'gratitude' });
    }
    return events;
  }

  strike(cell: number, options: StrikeOptions): SiteStrike {
    return this.access(() =>
      this.world.inSavepoint('siteStrike', () => {
        const result = this.applyStrike(cell, options);
        this.world.flush();
        return result;
      })
    );
  }

  /// One shot arriving at one Site, in the order the Reference Build commits it.
  ///
  /// `playerCell` is where the player was when the shot landed. The Reference
  /// Build compares it against the struck cell before it commits anything, so
  /// bombing a Site from over its neighbour destroys it and tells nobody.
  private applyStrike(cell: number, options: StrikeOptions): SiteStrike {
    const state = this.cells[cell]!.siteStatus;
    const counters = this.session.factionCounts;
    const rules = this.rules;
    const before = state.byte;
    // The impact sets the destroyed bit before anything decides what it meant.
    state.byte = before | rules.destroyedMask;

    if (rules.requiresPlayerCell && options.playerCell !== cell) {
      return { kind: 'awayFromPlayer' };
    }

    // Carrying the Anti Time Bomb turns the strike around, and the count and
    // the reaction are both skipped whatever the Site was before.
    if (options.restorationCarried) {
      state.byte = before & rules.restorationKeepMask;
      return { kind: 'restored' };
    }

    // A Site already destroyed changed nothing, so nothing follows from it.
    if (before === state.byte) {
      return { kind: 'inert' };
    }

    const byte = state.byte;
    if ((byte & rules.neutralMask) !== 0) {
      return { kind: 'neutral' };
    }

    const faction: Faction =
      (byte & rules.mechanoidMask) !== 0 ? 'mechanoid' : 'palyar';
    if (faction === 'mechanoid') {
      counters.mechanoid = (counters.mechanoid + 1) & BYTE;
    } else {
      counters.palyar = (counters.palyar + 1) & BYTE;
    }
    const site = byte & rules.lowIdMask;

    // The lead is one byte wide and the negative arm complements it before
    // comparing, so the two factions reach their thresholds one apart.
    const objective = rules.factionObjective;
    const difference = (counters.mechanoid - counters.palyar) & BYTE;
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
    // A dispatched reaction is spent: the Site keeps everything but its id.
    state.byte = byte & rules.reactionWipeMask;
    return {
      faction,
      kind: 'destroyed',
      reaction: rules.reactionDispatchBase | site,
      site
    };
  }
}
