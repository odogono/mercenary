import { describe, expect, test } from 'bun:test';

import { SiteLedger, openTargWorld } from '../src/session/sites.ts';
import { loadPayload } from './replay/artifacts.ts';

const rules = (await loadPayload()).endgame.combat.siteDestruction;

const ledger = async (): Promise<SiteLedger> =>
  new SiteLedger(await openTargWorld(), rules);

/// A Site of each kind, found in the decoded table rather than named here, so
/// these tests keep meaning what they say if the census is ever re-decoded.
const cellWhere = (predicate: (byte: number) => boolean): number => {
  const cell = rules.initialTable.findIndex(predicate);
  expect(cell).toBeGreaterThanOrEqual(0);
  return cell;
};
const neutralCell = cellWhere(byte => (byte & rules.neutralMask) !== 0);
const mechanoidCell = cellWhere(
  byte => (byte & rules.mechanoidMask) !== 0 && (byte & rules.neutralMask) === 0
);
const palyarCell = cellWhere(
  byte =>
    (byte & rules.mechanoidMask) === 0 &&
    (byte & rules.neutralMask) === 0 &&
    (byte & rules.lowIdMask) !== 0
);

/// Destroy Sites of one faction until the other thanks the player. Counted out
/// one strike at a time because the threshold is a lead, not a total.
const destroyUntilThanked = (
  sites: SiteLedger,
  mask: number
): { at: number; reaction: number } => {
  let count = 0;
  for (const [cell, byte] of rules.initialTable.entries()) {
    const owned =
      (byte & rules.neutralMask) === 0 && (byte & rules.mechanoidMask) === mask;
    if (!owned) {
      continue;
    }
    count += 1;
    const struck = sites.strike(cell, {
      playerCell: cell,
      restorationCarried: false
    });
    if (struck.kind === 'gratitude') {
      return { at: count, reaction: struck.reaction };
    }
  }
  throw new Error('no Gratitude Threshold was reached');
};

describe('the Site Ledger a shot commits to', () => {
  test('one entity per cell and a single pair of counters own the live values', async () => {
    const world = await openTargWorld();
    try {
      const sites = new SiteLedger(
        world,
        rules,
        null,
        [...rules.initialTable.keys()].reverse()
      );
      const rows = world.queryAll({
        orderBy: [['site', 'cell']],
        with: ['site', 'siteStatus']
      });
      expect(rows.map(row => row.site.cell)).toEqual([
        ...rules.initialTable.keys()
      ]);
      const counters = world.queryAll({ with: ['factionCounts'] });
      expect(counters).toHaveLength(1);
      const target = rows[mechanoidCell]!;
      sites.strike(mechanoidCell, {
        playerCell: mechanoidCell,
        restorationCarried: false
      });
      expect(target.siteStatus.byte).toBe(sites.bytes[mechanoidCell]!);
      expect(counters[0]!.factionCounts.mechanoid).toBe(1);
      target.siteStatus.byte = rules.initialTable[mechanoidCell]!;
      world.flush();
      expect(sites.destroyed(mechanoidCell)).toBeFalse();
      expect(sites.mechanoidDestroyed).toBe(1);
    } finally {
      await world.close();
    }
  });

  test('starts as the decoded partition, with nothing destroyed', async () => {
    const sites = await ledger();

    expect(sites.destroyedCells()).toEqual([]);
    expect(sites.palyarDestroyed).toBe(0);
    expect(sites.mechanoidDestroyed).toBe(0);
    expect(sites.bytes).toHaveLength(256);
  });

  test('destroys a faction Site, counts it, and dispatches its reaction', async () => {
    const sites = await ledger();
    const expected =
      rules.reactionDispatchBase |
      (rules.initialTable[mechanoidCell]! & rules.lowIdMask);

    const struck = sites.strike(mechanoidCell, {
      playerCell: mechanoidCell,
      restorationCarried: false
    });

    expect(struck).toEqual({
      faction: 'mechanoid',
      kind: 'destroyed',
      reaction: expected,
      site: rules.initialTable[mechanoidCell]! & rules.lowIdMask
    });
    expect(sites.destroyedCells()).toEqual([mechanoidCell]);
    expect(sites.mechanoidDestroyed).toBe(1);
    expect(sites.palyarDestroyed).toBe(0);
  });

  test('counts a Palyar Site against the other counter', async () => {
    const sites = await ledger();

    sites.strike(palyarCell, {
      playerCell: palyarCell,
      restorationCarried: false
    });

    expect(sites.palyarDestroyed).toBe(1);
    expect(sites.mechanoidDestroyed).toBe(0);
  });

  test('destroys a neutral Site without counting or reacting', async () => {
    const sites = await ledger();

    expect(
      sites.strike(neutralCell, {
        playerCell: neutralCell,
        restorationCarried: false
      })
    ).toEqual({ kind: 'neutral' });
    // Destroyed all the same: the bit is set, it simply means nothing to anyone.
    expect(sites.destroyedCells()).toEqual([neutralCell]);
    expect(sites.palyarDestroyed).toBe(0);
    expect(sites.mechanoidDestroyed).toBe(0);
  });

  test('does not count or react to a Site twice', async () => {
    const sites = await ledger();
    sites.strike(mechanoidCell, {
      playerCell: mechanoidCell,
      restorationCarried: false
    });

    expect(
      sites.strike(mechanoidCell, {
        playerCell: mechanoidCell,
        restorationCarried: false
      })
    ).toEqual({ kind: 'inert' });
    expect(sites.mechanoidDestroyed).toBe(1);
    expect(sites.destroyedCells()).toEqual([mechanoidCell]);
  });

  test('spends a reaction, so a restored Site reacts only once', async () => {
    const sites = await ledger();
    const first = sites.strike(palyarCell, {
      playerCell: palyarCell,
      restorationCarried: false
    });
    expect(first.kind).toBe('destroyed');

    // The Anti Time Bomb puts it back, and the next shot destroys it again.
    expect(
      sites.strike(palyarCell, {
        playerCell: palyarCell,
        restorationCarried: true
      })
    ).toEqual({ kind: 'restored' });
    expect(sites.destroyedCells()).toEqual([]);
    const again = sites.strike(palyarCell, {
      playerCell: palyarCell,
      restorationCarried: false
    });

    // A spent Site has lost its id, so it is destroyed again as no Site in
    // particular.
    expect(again).toEqual({
      faction: 'palyar',
      kind: 'destroyed',
      reaction: undefined,
      site: 0
    });
  });

  test('restores an intact Site without counting it', async () => {
    const sites = await ledger();

    expect(
      sites.strike(mechanoidCell, {
        playerCell: mechanoidCell,
        restorationCarried: true
      })
    ).toEqual({ kind: 'restored' });
    expect(sites.destroyedCells()).toEqual([]);
    expect(sites.mechanoidDestroyed).toBe(0);
    expect(sites.bytes[mechanoidCell]).toBe(rules.initialTable[mechanoidCell]!);
  });

  test('leaves a counter alone when it restores a destroyed Site', async () => {
    const sites = await ledger();
    sites.strike(mechanoidCell, {
      playerCell: mechanoidCell,
      restorationCarried: false
    });

    sites.strike(mechanoidCell, {
      playerCell: mechanoidCell,
      restorationCarried: true
    });

    // Restoration never moves a counter in either direction.
    expect(sites.mechanoidDestroyed).toBe(1);
    expect(sites.destroyedCells()).toEqual([]);
  });

  test('destroys but does not report a Site struck from over its neighbour', async () => {
    const sites = await ledger();
    const elsewhere = (mechanoidCell + 1) % 256;

    const struck = sites.strike(mechanoidCell, {
      playerCell: elsewhere,
      restorationCarried: false
    });

    // The Site is gone, and neither faction hears about it.
    expect(struck).toEqual({ kind: 'awayFromPlayer' });
    expect(sites.destroyedCells()).toEqual([mechanoidCell]);
    expect(sites.mechanoidDestroyed).toBe(0);
    // Its reaction is unspent, so being over it next time still works.
    expect(sites.bytes[mechanoidCell]! & rules.lowIdMask).toBe(
      rules.initialTable[mechanoidCell]! & rules.lowIdMask
    );
  });

  test('does not restore a Site struck from over its neighbour', async () => {
    const sites = await ledger();
    const elsewhere = (mechanoidCell + 1) % 256;

    // The Anti Time Bomb is tested after the cell gate, so it never gets a look.
    expect(
      sites.strike(mechanoidCell, {
        playerCell: elsewhere,
        restorationCarried: true
      })
    ).toEqual({ kind: 'awayFromPlayer' });
    expect(sites.destroyedCells()).toEqual([mechanoidCell]);
  });

  test('dispatches every reaction the census carries', async () => {
    for (const row of rules.reactions) {
      const sites = await ledger();
      const cell = row.cells[0]!;

      expect(
        sites.strike(cell, { playerCell: cell, restorationCarried: false })
      ).toMatchObject({
        kind: 'destroyed',
        reaction: row.script
      });
    }
  });
});

describe('the Gratitude Threshold a lead reaches', () => {
  test('thanks the Palyar side once the Mechanoid lead reaches the threshold', async () => {
    const { at, reaction } = destroyUntilThanked(
      await ledger(),
      rules.mechanoidMask
    );

    expect(reaction).toBe(rules.factionObjective.palyarScript);
    expect(at).toBe(rules.factionObjective.threshold);
  });

  test('thanks the Mechanoid side one Site later, as the complement makes it', async () => {
    const { at, reaction } = destroyUntilThanked(await ledger(), 0);

    expect(reaction).toBe(rules.factionObjective.mechanoidScript);
    // The negative arm complements before comparing, so this side needs one
    // more Site than the other to say the same thing.
    expect(at).toBe(rules.factionObjective.threshold + 1);
  });

  test('leaves the reaction of the Site that reached it unspent', async () => {
    const sites = await ledger();
    destroyUntilThanked(sites, rules.mechanoidMask);
    const lastStruck = sites
      .destroyedCells()
      .filter(cell => (rules.initialTable[cell]! & rules.lowIdMask) !== 0)
      .at(-1)!;

    // The threshold branch jumps past the wipe, so the low id survives.
    expect(sites.bytes[lastStruck]! & rules.lowIdMask).toBe(
      rules.initialTable[lastStruck]! & rules.lowIdMask
    );
  });
});
