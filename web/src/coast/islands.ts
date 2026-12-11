import { triangulate } from '../catalogue/geometry.ts';
import {
  craftAdd,
  craftFloat,
  craftSquare,
  type CraftArithmetic
} from '../craft/pass.ts';
import type { Vector3 } from '../orientation/index.ts';

export interface CoastGrid {
  readonly cellUnits: number;
}
export interface CoastIsland {
  readonly boxes: readonly {
    readonly x: readonly [number, number];
    readonly z: readonly [number, number];
  }[];
  readonly coastline: {
    readonly edges: readonly number[];
    readonly vertices: readonly (readonly [number, number])[];
  };
  readonly origin: { readonly x: number; readonly z: number };
}
/// Straight-line distance, for a surface no Reference Build searches: Targ's authored Islands.
export const STRAIGHT_LINE = 'straight-line';
/// No table, for a surface of at most one island record, which never searches. A surface of
/// several records that carries it is refused rather than measured by some other rule.
export const NO_TABLE = 'no-table';
/// How `nearestIsland` measures a surface: through a Title's `$60000` antilog table, as
/// `$056490` does, by straight-line distance where the surface is authored, or not at all.
export type IslandArithmetic =
  Pick<CraftArithmetic, 'exp'> | typeof NO_TABLE | typeof STRAIGHT_LINE;
export interface CoastSurface<T extends CoastIsland = CoastIsland> {
  readonly arithmetic: IslandArithmetic;
  readonly grid: CoastGrid;
  readonly islands: readonly T[];
}
const SURFACE_CELLS = 4096;
const wrapSurface = (cell: number): number =>
  ((cell % SURFACE_CELLS) + SURFACE_CELLS) % SURFACE_CELLS;
const surfaceSpan = (from: number, to: number): number => {
  const gap = wrapSurface(from - to);
  return Math.min(gap, SURFACE_CELLS - gap);
};
const surfaceOffset = (from: number, origin: number): number => {
  const gap = wrapSurface(from - origin);
  return gap >= SURFACE_CELLS / 2 ? gap - SURFACE_CELLS : gap;
};
const bodyCellOf = (p: Vector3, grid: CoastGrid) => ({
  x: wrapSurface(Math.floor(p.x / grid.cellUnits)),
  z: wrapSurface(Math.floor(p.z / grid.cellUnits))
});

/// What `$056488` seeds `$7890` with before the walk: larger than any real sum.
const UNSET = 0x7f_ff_10_00;
/// Where a Surface Cell's origin sits in the long `$056490` subtracts from: the cell word
/// shifted into the high word.
const CELL_LONG = 0x1_00_00;

/// One axis of the sum: the gap from a position (a long whose high word is the cell) to an
/// origin cell, as a float through `$04BDD4`, squared through the log tables.
const squared = (
  arithmetic: Pick<CraftArithmetic, 'exp'>,
  origin: number,
  at: number
): number => craftSquare(arithmetic, craftFloat(origin * CELL_LONG - at));

/// The sum `$056490` compares for one record: `(origin word << 16) − $7A92` and the same in z,
/// each converted with `$04BDD4` (which sign-extends from 28 bits, so the gap is taken the
/// short way round the surface) and squared through the log tables, then added with `$04BD34`.
/// It is what the engine holds in `$7890` for the record it keeps.
export const islandSum = (
  arithmetic: Pick<CraftArithmetic, 'exp'>,
  grid: CoastGrid,
  island: CoastIsland,
  position: Vector3
): number => {
  const scale = CELL_LONG / grid.cellUnits;
  return craftAdd(
    squared(arithmetic, island.origin.x, Math.floor(position.x * scale)),
    squared(arithmetic, island.origin.z, Math.floor(position.z * scale))
  );
};

/// A record's squared straight-line distance from a position, in Surface Cells.
const straightLine = (
  grid: CoastGrid,
  island: CoastIsland,
  position: Vector3
): number =>
  surfaceSpan(position.x / grid.cellUnits, island.origin.x) ** 2 +
  surfaceSpan(position.z / grid.cellUnits, island.origin.z) ** 2;

/// The nearest island of an authored surface, by straight-line distance on the wrapping surface.
const nearestByStraightLine = <T extends CoastIsland>(
  islands: readonly T[],
  position: Vector3,
  grid: CoastGrid
): T | undefined => {
  let nearest: T | undefined;
  let best = Number.POSITIVE_INFINITY;
  for (const island of islands) {
    const distance = straightLine(grid, island, position);
    if (distance < best) {
      best = distance;
      nearest = island;
    }
  }
  return nearest;
};

/// How far above the best squared straight-line distance a record may lie and still win on its
/// `islandSum`. The sum is within 0.35% of the exact square: the truncated conversion costs at
/// most 0.1% once squared, the log and antilog tables 0.06%, the add 0.05%. So a record more
/// than 5% further cannot compare smaller than the nearest, and is not summed.
const SHORTLIST = 1.05;
/// The same margin in absolute terms, for a position within a raw unit of an origin.
const SHORTLIST_CELLS = 1e-6;

/// The record `$056490` keeps in `$7894` (#1286): walking the records in list order, the one
/// whose `islandSum` compares smallest as a signed long. The compare is a strict `<`, so the
/// earlier record wins a tie, and there is no square root.
///
/// The sum is exact Euclidean distance to within about a thousandth, so this and exact
/// distance pick different records only within about a hundredth of a cell of the bisector of
/// two origins (docs/research/damocles-island-census.md).
///
/// The engine runs this search only on Body entry and when the player leaves the Selected
/// Island's extent box, so a player's island is `selectIsland`, which calls this only then.
/// Which island owns a fixed placement is asked of this directly (ADR 0100).
export const nearestIsland = <T extends CoastIsland>(
  surface: CoastSurface<T>,
  position: Vector3
): T | undefined => {
  // One record always wins: no sum reaches the seed.
  if (surface.islands.length <= 1) {
    return surface.islands[0];
  }
  const { arithmetic } = surface;
  if (arithmetic === STRAIGHT_LINE) {
    return nearestByStraightLine(surface.islands, position, surface.grid);
  }
  if (arithmetic === NO_TABLE) {
    throw new Error('nearestIsland: island records with no antilog table');
  }
  // Only records near the straight-line nearest can win, so only they are summed; the walk
  // keeps list order, so a tie still goes to the earlier record. When no other record is that
  // near, the nearest wins outright: every sum is below the seed.
  let closest = Number.POSITIVE_INFINITY;
  let runnerUp = Number.POSITIVE_INFINITY;
  let first: T | undefined;
  for (const island of surface.islands) {
    const distance = straightLine(surface.grid, island, position);
    if (distance < closest) {
      runnerUp = closest;
      closest = distance;
      first = island;
    } else if (distance < runnerUp) {
      runnerUp = distance;
    }
  }
  const reach = closest * SHORTLIST + SHORTLIST_CELLS;
  if (runnerUp > reach) {
    return first;
  }
  let nearest: T | undefined;
  let best = UNSET | 0;
  for (const island of surface.islands) {
    if (straightLine(surface.grid, island, position) > reach) {
      continue;
    }
    const sum = islandSum(arithmetic, surface.grid, island, position) | 0;
    if (sum < best) {
      best = sum;
      nearest = island;
    }
  }
  return nearest;
};

export const islandOriginNear = (
  position: Vector3,
  grid: CoastGrid,
  island: CoastIsland
): { readonly x: number; readonly z: number } => {
  const here = bodyCellOf(position, grid);
  // The shift comes off the position's *own* cell, not off its wrapped Body Coordinate: a raw
  // position is an unbounded number and may sit at a negative cell, so taking the image from
  // the wrapped coordinate would put the origin a whole surface away from the point it is
  // supposed to be measured from.
  const axis = (raw: number, origin: number, wrapped: number): number =>
    (Math.floor(raw / grid.cellUnits) - surfaceOffset(wrapped, origin)) *
    grid.cellUnits;
  return {
    x: axis(position.x, island.origin.x, here.x),
    z: axis(position.z, island.origin.z, here.z)
  };
};

/// Where a position stands against the Damocles Island the Session measures from: the
/// three-way answer `$0560F2` publishes in `$78A6`, as `core`, `land` and `sea` rather than as
/// `0`, `1` and `$FFFF` (docs/research/damocles-eris-islands.md).
///
/// It is one query with three consumers. The renderer asks it which colour the ground plane
/// takes and which island it must not fill twice; the walk-block at `$059690` and the
/// disembark refusal at `$057D16` are the same question, and #394 exposes it for them without
/// wiring either.
export type LandSea = 'core' | 'land' | 'sea';

export interface LandSeaAnswer<T extends CoastIsland = CoastIsland> {
  /// The record the answer was measured against: the player's Selected Island, or the nearest
  /// where no island is given. Undefined only where the Body carries no record at all.
  readonly island: T | undefined;
  readonly kind: LandSea;
}

/// One coastline edge as the scan at `$0561CE` reads it: the two vertices an edge word names.
export interface CoastlineEdge {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

/// The island-local point, in fractional Surface Cells, that every stage below is tested in.
const localPoint = (
  position: Vector3,
  grid: CoastGrid,
  island: CoastIsland
): readonly [number, number] => {
  const origin = islandOriginNear(position, grid, island);
  return [
    (position.x - origin.x) / grid.cellUnits,
    (position.z - origin.z) / grid.cellUnits
  ];
};

const withinBox = (
  box: CoastIsland['boxes'][number],
  [x, z]: readonly [number, number]
): boolean => x >= box.x[0] && x < box.x[1] && z >= box.z[0] && z < box.z[1];

/// The Selected Island at `position`, stepped from the one held before it (#1288).
///
/// `$0560F2` searches (`$05614E` into `$056488`) only when no record is selected (`$78A2` is
/// zero) or when the island-local cell, the high words of `$7A2C`/`$7A34`, lies outside the
/// selected record's extent box, the four words before `$78A2`; otherwise it keeps the record.
/// So near a coast the Selected Island can be a record other than the nearest: on DION, BIRMINGHAM
/// ISLAND's east coast is nearer DION EAST's origin, and the engine keeps BIRMINGHAM ISLAND
/// there when the player comes from its interior (`dion-island-selection-path-observed.json`).
/// With nothing held, as on Body entry (`$059312`), it is the nearest search.
export const selectIsland = <T extends CoastIsland>(
  surface: CoastSurface<T>,
  position: Vector3,
  held: T | undefined
): T | undefined =>
  held !== undefined && keepsIsland(surface, position, held)
    ? held
    : nearestIsland(surface, position);

/// The keep test alone (`$05613E..$05614C`): whether the floored island-local cell lies in
/// `held`'s extent box, so that `selectIsland` keeps it without searching.
export const keepsIsland = <T extends CoastIsland>(
  surface: CoastSurface<T>,
  position: Vector3,
  held: T
): boolean => {
  const extent = held.boxes[0];
  if (extent === undefined) {
    return false;
  }
  const [x, z] = localPoint(position, surface.grid, held);
  return withinBox(extent, [Math.floor(x), Math.floor(z)]);
};

/// The vertex pair an edge word names.
///
/// Each half is four times a vertex index plus four: the high vertex in bits 8..15 read as
/// `(word >> 6) & $FC`, the low one in `word & $FF`. Bit 15 swaps the pair and bit 14 selects
/// the axis-reversed form; both arrange the Working Authority's own fixed-point arithmetic and
/// neither changes which two vertices the edge joins, so neither is read here.
const edgeVertices = (word: number): readonly [number, number] => [
  ((((word >> 6) & 0xfc) - 4) / 4) | 0,
  (((word & 0xff) - 4) / 4) | 0
];

/// The coastline edges of one island, in the order the backwards scan reads them.
///
/// The words are the closed cycle of the polygon, traversed against the stored vertex order.
/// They are carried rather than derived because the order is the scan's, and the scan stops at
/// the first edge that matches: a cycle rebuilt from the vertex list alone would test the same
/// edges in a different order and could stop at a different one.
export const coastlineEdges = (island: CoastIsland): readonly CoastlineEdge[] =>
  island.coastline.edges.map(word => {
    const [from, to] = edgeVertices(word);
    return {
      from: island.coastline.vertices[from]!,
      to: island.coastline.vertices[to]!
    };
  });

/// Where a position stands against `island`: the player's Selected Island (`selectIsland`), or
/// by default the island nearest the position.
///
/// This replays the staged test rather than filling the coastline polygon, because the stages
/// carry answers a fill cannot give. The core box is authored — smaller than the 16-cell
/// workspace on three of Eris's five islands — so nothing derives it from the outline, and it
/// is what tells the renderer the ground underfoot is already land. The exclusion boxes and
/// the edge order are the Working Authority's own fast path, and an island is land in it by
/// *exhausting* the edge list rather than by any containment test, which is why its two
/// concave islands need no special case.
///
/// The two do agree. Sweeping all 41 coastline records at an eighth of a cell, off the
/// authored lattice, found no point where this answer differs from an even-odd fill of the
/// same polygon: 9,151,488 points, no disagreement (#394). The one tie is a position lying
/// exactly on a coastline edge, which reads sea here.
///
/// `measuredFrom` is the island whose origin the island-local cell is measured from, which is
/// `island` but on the frame the Selected Island changes (#1295): the frame measures the cell
/// (`$58F64`, Mercenary III's `$59CE4`) before the classifier searches and installs the new
/// origin (`$4EB46`, `$4F0D8`), so the switch frame reads the old island's cell against the new
/// island's boxes and coastline.
export const classifyPosition = <T extends CoastIsland>(
  surface: CoastSurface<T>,
  position: Vector3,
  island: T | undefined = nearestIsland(surface, position),
  measuredFrom: CoastIsland | undefined = island
): LandSeaAnswer<T> => {
  // No record to measure from is no coast, and so no sea: the same answer the 21 records
  // sharing the coastline-less stub give, whose extent and core boxes are the whole plane.
  if (island === undefined) {
    return { island: undefined, kind: 'core' };
  }
  const point = localPoint(position, surface.grid, measuredFrom ?? island);
  const [extent, core, ...exclusions] = island.boxes;
  if (extent === undefined || !withinBox(extent, point)) {
    return { island, kind: 'sea' };
  }
  if (core !== undefined && withinBox(core, point)) {
    return { island, kind: 'core' };
  }
  for (const exclusion of exclusions) {
    if (withinBox(exclusion, point)) {
      return { island, kind: 'sea' };
    }
  }
  const [x, z] = point;
  for (const { from, to } of coastlineEdges(island)) {
    const within =
      x >= Math.min(from[0], to[0]) &&
      x <= Math.max(from[0], to[0]) &&
      z >= Math.min(from[1], to[1]) &&
      z <= Math.max(from[1], to[1]);
    if (!within) {
      continue;
    }
    // The first edge whose own box holds the point decides, by which side of it the point
    // lies. The edges run anticlockwise seen from above with north at +z, so the island is to
    // the left of each.
    const side =
      (to[0] - from[0]) * (z - from[1]) - (to[1] - from[1]) * (x - from[0]);
    return { island, kind: side > 0 ? 'land' : 'sea' };
  }
  // Off the end of the edge list, which is how an interior point is reached: land by
  // exhaustion, never by a containment test ($0561D0).
  return { island, kind: 'land' };
};

/// One island's coastline in raw Body units, on the wrap image nearest `eye`.
///
/// The whole record is shifted once, so an island that crosses the coordinate seam is drawn
/// whole rather than torn across it.
export const coastlineInBodyUnits = (
  island: CoastIsland,
  grid: CoastGrid,
  eye: Vector3
): readonly (readonly [number, number])[] => {
  const origin = islandOriginNear(eye, grid, island);
  return island.coastline.vertices.map(([x, z]) => [
    origin.x + x * grid.cellUnits,
    origin.z + z * grid.cellUnits
  ]);
};

type WorldTriangle = readonly [Vector3, Vector3, Vector3];
const degenerate = (triangle: WorldTriangle): boolean => {
  const [a, b, c] = triangle;
  const area = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  return area === 0;
};

export const islandFillTriangles = (
  island: CoastIsland,
  surface: CoastSurface,
  dropUnits: number,
  eye: Vector3
): readonly WorldTriangle[] => {
  const local = island.coastline.vertices;
  if (local.length < 3) {
    return [];
  }
  const corners = triangulate(
    local.map(([x, z]) => [x, 0, z] as const),
    local.map((_, index) => index)
  );
  const body = coastlineInBodyUnits(island, surface.grid, eye);
  const at = (index: number): Vector3 => ({
    x: body[index]![0],
    y: -dropUnits,
    z: body[index]![1]
  });
  const triangles: WorldTriangle[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const triangle: WorldTriangle = [
      at(corners[i]!),
      at(corners[i + 1]!),
      at(corners[i + 2]!)
    ];
    if (!degenerate(triangle)) {
      // Both faces, as the base plane under it has: an island is drawn from above on foot and
      // from below by nothing, but the pair costs two triangles and removes a facing question.
      triangles.push(triangle, [triangle[2], triangle[1], triangle[0]]);
    }
  }
  return triangles;
};
