/// The A TO Z COMPUTER's location readout (#1213, docs/research/damocles-devices-and-sights.md).
///
/// Slot 56's panel draws two ten-character rows (`$04DA06`) from the 20 bytes `$7A70` points at.
/// On every cell update `$054BF8` walks the structure group's place-name table `$7A6C`: a cell
/// that matches points `$7A70` at that place's name, any other cell at the group's own header,
/// and a group with an empty table at a zero byte, which `$04DA06` draws as `OUT OF RANGE`
/// (`$04D9F2`). Leaving a Body into space, or `F10` from the pause menu, points it at
/// `OUT OF RANGE` too (`$04E21E`).
///
/// The tables are the Data Payload's `aToZ` (`payload/damocles/panel.json`), extracted from
/// `DAM0` by `damocleslab.panel_writers.a_to_z`.

/// Two ten-character rows.
export type AToZRows = readonly [string, string];

export interface AToZGroup {
  readonly header: AToZRows;
  /// Place names by the Association B cell byte, X plus 16 × Z.
  readonly places: ReadonlyMap<number, AToZRows>;
}

export interface AToZTable {
  /// `$04D9F2`: `  OUT OF  ` / `  RANGE   `.
  readonly fallback: AToZRows;
  /// The structure groups whose `$7A6C` table is not empty, by group.
  readonly groups: ReadonlyMap<number, AToZGroup>;
}

const fail = (path: string, expected: string): never => {
  throw new Error(
    `/payload/damocles/panel.json: aToZ.${path} should be ${expected}`
  );
};
const record = (value: unknown, path: string): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail(path, 'a record');
const rows = (value: unknown, path: string): AToZRows =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(row => typeof row === 'string' && /^[ -~]{10}$/.test(row))
    ? [value[0] as string, value[1] as string]
    : fail(path, 'two rows of ten printable characters');
const byte = (key: string, path: string, radix: 10 | 16): number => {
  const value = Number.parseInt(key, radix);
  return /^[\da-f]+$/i.test(key) && value >= 0 && value <= 0xff
    ? value
    : fail(path, 'a byte');
};

export const readAToZ = (value: unknown): AToZTable => {
  const root = record(value, '');
  const groups = new Map<number, AToZGroup>();
  for (const [key, entry] of Object.entries(record(root['groups'], 'groups'))) {
    const group = record(entry, `groups.${key}`);
    const places = new Map<number, AToZRows>();
    for (const [cell, name] of Object.entries(
      record(group['places'], `groups.${key}.places`)
    )) {
      places.set(
        byte(cell, `groups.${key}.places.${cell}`, 16),
        rows(name, `groups.${key}.places.${cell}`)
      );
    }
    groups.set(byte(key, `groups.${key}`, 10), {
      header: rows(group['header'], `groups.${key}.header`),
      places
    });
  }
  return { fallback: rows(root['fallback'], 'fallback'), groups };
};

/// Where `$7A70` points: the place at `cell` in structure group `group`, else the group's
/// header, else `OUT OF RANGE`. `cell` is null in space, where `$04E21E` has reset it.
export const aToZRows = (
  table: AToZTable,
  group: number,
  cell: number | null
): AToZRows => {
  if (cell === null) {
    return table.fallback;
  }
  const entry = table.groups.get(group);
  return entry === undefined
    ? table.fallback
    : (entry.places.get(cell) ?? entry.header);
};
