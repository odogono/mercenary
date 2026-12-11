import { describe, expect, test } from 'bun:test';

import {
  NO_TABLE,
  STRAIGHT_LINE,
  islandSum,
  nearestIsland,
  selectIsland
} from '../src/coast/islands.ts';
import { readErisPresentation } from '../src/damocles/documents.ts';
import {
  classifyPosition,
  coastlineEdges,
  coastlineInBodyUnits,
  type LandSea
} from '../src/damocles/islands.ts';
import {
  SURFACE_CELLS,
  erisSurfaceFrom,
  islandOriginNear,
  surfaceOffset,
  type ErisSurface
} from '../src/damocles/world.ts';
import type { Vector3 } from '../src/orientation/index.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

const load = async (): Promise<ErisSurface> => {
  const [catalogue, presentation] = await Promise.all([
    loadCatalogue(),
    Bun.file(new URL('../damocles/eris.json', import.meta.url)).json()
  ]);
  return erisSurfaceFrom(
    catalogue,
    modelsOf(catalogue),
    readErisPresentation(presentation)
  );
};

/// The 115 probe points of #391, verbatim, as the laboratory asked the Working Authority for
/// them: whole Surface Cells on the Body.
const probePoints = async (): Promise<
  readonly { readonly id: string; readonly x: number; readonly z: number }[]
> =>
  (
    await Bun.file(
      new URL(
        '../../research/damocles-st/scenarios/eris-island-points.json',
        import.meta.url
      )
    ).json()
  ).points;

const answerAt = (surface: ErisSurface, x: number, z: number) =>
  classifyPosition(surface, {
    x: x * surface.grid.cellUnits,
    y: 63,
    z: z * surface.grid.cellUnits
  });

describe('the Damocles Island land and sea classifier', () => {
  /// The sweep table of docs/research/damocles-eris-islands.md, "Live classification sweep".
  ///
  /// Those are the answers the Working Authority itself published in `$78A6` over 115 restored
  /// captures, one per point, and they are what this transcription of `$0560F2` has to
  /// reproduce. The engine's answer and the note's transcription agreed on every point, so a
  /// row that this misses is this being wrong and not the note.
  const sweep = [
    {
      core: 2,
      island: 'CAPITAL CITY',
      land: 7,
      points: 20,
      prefix: 'capital-city',
      sea: 11
    },
    {
      core: 1,
      island: 'SNOW ISLAND',
      land: 6,
      points: 17,
      prefix: 'snow-island',
      sea: 10
    },
    {
      core: 2,
      island: 'VELOS CITY',
      land: 5,
      points: 17,
      prefix: 'velos-city',
      sea: 10
    },
    {
      core: 1,
      island: 'BARE ISLAND',
      land: 11,
      points: 27,
      prefix: 'bare-island',
      sea: 15
    },
    {
      core: 2,
      island: 'KEY WEST',
      land: 16,
      points: 34,
      prefix: 'key-west',
      sea: 16
    }
  ] as const;

  test('reproduces the #391 probe sweep, island by island', async () => {
    const surface = await load();
    const points = await probePoints();
    expect(points).toHaveLength(115);
    for (const row of sweep) {
      const mine = points.filter(point =>
        point.id.startsWith(`${row.prefix}-`)
      );
      expect(mine).toHaveLength(row.points);
      const tally: Record<LandSea, number> = { core: 0, land: 0, sea: 0 };
      for (const point of mine) {
        const answer = answerAt(surface, point.x, point.z);
        // Every point selected the record this note's table names, as the engine's own
        // `$7894` did at all 115.
        expect(answer.island?.areaName).toBe(row.island);
        tally[answer.kind] += 1;
      }
      expect(tally).toEqual({ core: row.core, land: row.land, sea: row.sea });
    }
  });

  test('answers the sweep as a whole the way the engine did', async () => {
    const surface = await load();
    const points = await probePoints();
    const tally: Record<LandSea, number> = { core: 0, land: 0, sea: 0 };
    for (const point of points) {
      tally[answerAt(surface, point.x, point.z).kind] += 1;
    }
    expect(tally).toEqual({ core: 8, land: 45, sea: 62 });
  });

  test('puts every offshore probe point at sea and every core point on a core', async () => {
    const surface = await load();
    const points = await probePoints();
    const offshore = points.filter(point => point.id.includes('-offshore-'));
    const cores = points.filter(point => point.id.endsWith('-core'));
    expect(offshore).toHaveLength(20);
    expect(cores).toHaveLength(5);
    for (const point of offshore) {
      expect(answerAt(surface, point.x, point.z).kind).toBe('sea');
    }
    for (const point of cores) {
      expect(answerAt(surface, point.x, point.z).kind).toBe('core');
    }
  });

  test('holds the coast on the three islands with no concave bay', async () => {
    const surface = await load();
    const points = await probePoints();
    // Three cells inside and three cells outside the midpoint of every coastline edge. On a
    // convex island the two answers are land and sea without exception; BARE ISLAND and
    // KEY WEST are excluded because their bays put a point three cells outside one edge
    // inside another lobe of the same island, which the sweep totals above already pin.
    for (const prefix of ['capital-city', 'snow-island', 'velos-city']) {
      const edges = points.filter(point =>
        point.id.startsWith(`${prefix}-edge`)
      );
      expect(edges.length).toBeGreaterThan(0);
      for (const point of edges) {
        const answer = answerAt(surface, point.x, point.z);
        if (point.id.endsWith('-in')) {
          // Inside, which on a cell that also falls in the authored core box reads core.
          expect(answer.kind).not.toBe('sea');
        } else {
          expect(answer.kind).toBe('sea');
        }
      }
    }
  });

  test('classifies across the coordinate seam, where SNOW ISLAND crosses it', async () => {
    const surface = await load();
    // The note's clearest single demonstration that the wrap is real. Asked for these three
    // body x, the engine republished 4082.5, 4095.45 and 4089.55 — the same positions 4096
    // cells along — and answered sea, land, sea.
    expect(answerAt(surface, -13.5, 1064.5).kind).toBe('sea');
    expect(answerAt(surface, -0.5494, 1067.958).kind).toBe('land');
    expect(answerAt(surface, -6.4506, 1066.442).kind).toBe('sea');
    // The same three positions named on the far side of the seam answer identically: they are
    // the same three positions.
    for (const [x, z] of [
      [-13.5, 1064.5],
      [-0.5494, 1067.958],
      [-6.4506, 1066.442]
    ] as const) {
      expect(answerAt(surface, x + SURFACE_CELLS, z).kind).toBe(
        answerAt(surface, x, z).kind
      );
    }
  });

  test('refuses the water damocles.key-west.sav was captured over', async () => {
    const surface = await load();
    // The strongest single capture of #391, and the only one taken over water: position
    // (2620.26, 3639.49), origin 2560,3584, group $15, `$78A6` = $FFFF.
    const answer = answerAt(surface, 2620.26, 3639.49);
    expect(answer.kind).toBe('sea');
    expect(answer.island?.areaName).toBe('KEY WEST');
    expect(answer.island?.origin).toEqual({ x: 2560, z: 3584 });
  });

  test('separates the two 09-08 cells, which are different locations', async () => {
    const surface = await load();
    const capital = answerAt(surface, 73, 136);
    const keyWest = answerAt(surface, 2569, 3592);
    expect(capital.kind).toBe('core');
    expect(keyWest.kind).toBe('core');
    expect(capital.island?.areaName).toBe('CAPITAL CITY');
    expect(keyWest.island?.areaName).toBe('KEY WEST');
    expect(capital.island?.id).not.toBe(keyWest.island?.id);
  });

  test('reads each coastline edge word as the closed cycle of its polygon', async () => {
    const surface = await load();
    for (const island of surface.islands) {
      const edges = coastlineEdges(island);
      expect(edges).toHaveLength(island.coastline.vertices.length);
      // Every vertex is left once and arrived at once: the words are a cycle, not a bag of
      // segments, which is what makes "first edge whose box holds the point" well defined.
      const from = new Set(edges.map(edge => edge.from.join()));
      const to = new Set(edges.map(edge => edge.to.join()));
      expect(from.size).toBe(edges.length);
      expect(to.size).toBe(edges.length);
      expect([...from].sort()).toEqual([...to].sort());
    }
  });
});

describe('the Body Coordinate wrap', () => {
  test('takes the shorter way round rather than the arithmetic difference', () => {
    expect(surfaceOffset(35, 32)).toBe(3);
    expect(surfaceOffset(32, 35)).toBe(-3);
    // Snow Island's west coast: body x 4088 is eight cells west of the origin, not 4056 east.
    expect(surfaceOffset(4088, 32)).toBe(-40);
    expect(surfaceOffset(0, SURFACE_CELLS - 1)).toBe(1);
  });

  test('places an island on the wrap image nearest the eye, whole', async () => {
    const surface = await load();
    const snow = surface.islands.find(
      island => island.areaName === 'SNOW ISLAND'
    )!;
    const cell = surface.grid.cellUnits;
    // Standing east of the island the origin is its own 32; standing at the seam west of it
    // the origin is 4128, the same cell one surface along, so the coastline stays one shape.
    const east = islandOriginNear(
      { x: 40 * cell, y: 63, z: 1060 * cell },
      surface.grid,
      snow
    );
    const seam = islandOriginNear(
      { x: -1 * cell, y: 63, z: 1060 * cell },
      surface.grid,
      snow
    );
    expect(east.x / cell).toBe(32);
    expect(seam.x / cell).toBe(32);
    const far = islandOriginNear(
      { x: 4090 * cell, y: 63, z: 1060 * cell },
      surface.grid,
      snow
    );
    expect(far.x / cell).toBe(SURFACE_CELLS + 32);

    // Whole either way: the span of the drawn coastline is the island's own, never a surface.
    for (const eye of [
      { x: 40 * cell, y: 63, z: 1060 * cell },
      { x: 4090 * cell, y: 63, z: 1060 * cell }
    ]) {
      const drawn = coastlineInBodyUnits(snow, surface.grid, eye);
      const xs = drawn.map(([x]) => x / cell);
      expect(Math.max(...xs) - Math.min(...xs)).toBe(64);
      expect(drawn).toHaveLength(snow.coastline.vertices.length);
    }
  });
});

type Outline = readonly (readonly [number, number])[];

const signedArea = (vertices: Outline): number =>
  vertices.reduce((sum, [x, z], index) => {
    const [nx, nz] = vertices[(index + 1) % vertices.length]!;
    return sum + (x * nz - nx * z);
  }, 0) / 2;

const isConvex = (vertices: Outline): boolean => {
  const signs = vertices.map((_, index) => {
    const [ax, az] = vertices[index]!;
    const [bx, bz] = vertices[(index + 1) % vertices.length]!;
    const [cx, cz] = vertices[(index + 2) % vertices.length]!;
    return Math.sign((bx - ax) * (cz - bz) - (bz - az) * (cx - bx));
  });
  return new Set(signs.filter(sign => sign !== 0)).size === 1;
};

describe('the recovered shape of each Eris island', () => {
  /// docs/research/damocles-eris-islands.md, "Eris": the five records, their origins, their
  /// coastline extents in Body Coordinates and their land colours. Shape, scale, orientation
  /// and relative placement are all readable from this table, and all four are what a drawn
  /// island has to get right.
  const recovered = [
    {
      area: 'CAPITAL CITY',
      colour: '#006600',
      origin: [64, 128],
      span: [66, 48],
      vertices: 7,
      x: [38, 104],
      z: [112, 160]
    },
    {
      area: 'SNOW ISLAND',
      colour: '#eeeeee',
      origin: [32, 1056],
      span: [64, 36],
      vertices: 6,
      x: [-8, 56],
      z: [1040, 1076]
    },
    {
      area: 'VELOS CITY',
      colour: '#884400',
      origin: [1536, 768],
      span: [56, 48],
      vertices: 6,
      x: [1520, 1576],
      z: [752, 800]
    },
    {
      area: 'BARE ISLAND',
      colour: '#664444',
      origin: [3072, 512],
      span: [84, 44],
      vertices: 11,
      x: [3052, 3136],
      z: [496, 540]
    },
    {
      area: 'KEY WEST',
      colour: '#006600',
      origin: [2560, 3584],
      span: [80, 108],
      vertices: 14,
      x: [2528, 2608],
      z: [3524, 3632]
    }
  ] as const;

  test('draws each island at its recovered placement, scale and orientation', async () => {
    const surface = await load();
    expect(surface.islands).toHaveLength(5);
    expect(surface.baseColour).toBe('#000066');
    const cell = surface.grid.cellUnits;
    for (const want of recovered) {
      const island = surface.islands.find(item => item.areaName === want.area)!;
      expect(island.origin).toEqual({ x: want.origin[0], z: want.origin[1] });
      expect(island.landColour).toBe(want.colour);
      expect(island.coastline.vertices).toHaveLength(want.vertices);
      // Drawn from an eye beside the island, which is where its own wrap image is.
      const eye = {
        x: want.origin[0] * cell,
        y: 63,
        z: want.origin[1] * cell
      };
      const drawn = coastlineInBodyUnits(island, surface.grid, eye);
      const xs = drawn.map(([x]) => x / cell);
      const zs = drawn.map(([, z]) => z / cell);
      // Placement and orientation: the outline sits at the recovered Body Coordinates, not
      // merely at the recovered size somewhere.
      expect([Math.min(...xs), Math.max(...xs)]).toEqual([...want.x]);
      expect([Math.min(...zs), Math.max(...zs)]).toEqual([...want.z]);
      // Scale: the span the table records, in whole Surface Cells.
      expect(Math.max(...xs) - Math.min(...xs)).toBe(want.span[0]);
      expect(Math.max(...zs) - Math.min(...zs)).toBe(want.span[1]);
    }
  });

  test('keeps the two islands the research names concave concave', async () => {
    const surface = await load();
    // A convex hull would swallow BARE ISLAND's central V and both of KEY WEST's bays, and
    // the classifier's answers at those points are what the sweep above pins.
    const byArea = Object.fromEntries(
      surface.islands.map(island => [
        island.areaName,
        island.coastline.vertices
      ])
    );
    expect(isConvex(byArea['BARE ISLAND']!)).toBe(false);
    expect(isConvex(byArea['KEY WEST']!)).toBe(false);
    for (const area of ['CAPITAL CITY', 'SNOW ISLAND', 'VELOS CITY']) {
      expect(isConvex(byArea[area]!)).toBe(true);
    }
    // All five wind the same way, which is what lets one side test serve every edge.
    for (const island of surface.islands) {
      expect(signedArea(island.coastline.vertices)).toBeLessThan(0);
    }
  });
});

describe('the recovered shape of each Lachesis island', () => {
  test('reproduces the #1211 live LACHESIS probe sweep across shapes E and F', async () => {
    const [catalogue, presentation] = await Promise.all([
      loadCatalogue(),
      Bun.file(new URL('../damocles/eris.json', import.meta.url)).json()
    ]);
    const surface = erisSurfaceFrom(
      catalogue,
      modelsOf(catalogue),
      readErisPresentation(presentation),
      { bodyId: 'body-7', origin: { x: 2644, z: 153 } }
    );
    expect(surface.islands).toHaveLength(10);
    expect(surface.baseColour).toBe('#882222');
    // Live Hatari points from runs island-classification-20261207T183846Z-21620e3b and
    // island-classification-20261207T183947Z-148cbd26 (#1211): shapes E and F carry empty
    // [0, 0) core boxes so interior points classify as land (1), never core (0), and both
    // strips are slightly skewed parallelograms sloping south toward their east end.
    const live = [
      ['island-lachesis-0631ac', 2644.0, 153.0, 'land'],
      ['island-lachesis-0631ac', 2646.5, 154.48, 'land'],
      ['island-lachesis-0631ac', 2641.5, 153.5, 'land'],
      ['island-lachesis-0631ac', 2638.5, 153.5, 'sea'],
      ['island-lachesis-0631ac', 2780.5, 153.5, 'sea'],
      ['island-lachesis-0631ac', 2780.5, 151.5, 'land'],
      ['island-lachesis-0631ac', 2785.5, 153.5, 'sea'],
      ['island-lachesis-0631ac', 2646.5, 147.5, 'sea'],
      ['island-lachesis-0631ac', 2646.5, 158.5, 'sea'],
      ['island-lachesis-0631ac', 2690.0, 115.0, 'sea'],
      ['island-lachesis-0631ac', 2644.0, 195.0, 'sea'],
      ['island-lachesis-0631b6', 2644.0, 253.0, 'land'],
      ['island-lachesis-0631b6', 2644.5, 253.5, 'land'],
      ['island-lachesis-0631b6', 2508.5, 253.5, 'land'],
      ['island-lachesis-0631b6', 2501.5, 253.5, 'sea'],
      ['island-lachesis-0631b6', 2780.5, 253.5, 'sea'],
      ['island-lachesis-0631b6', 2780.5, 251.5, 'land'],
      ['island-lachesis-0631b6', 2785.5, 253.5, 'sea'],
      ['island-lachesis-0631b6', 2644.5, 247.5, 'sea'],
      ['island-lachesis-0631b6', 2644.5, 258.5, 'sea']
    ] as const;
    for (const [islandId, x, z, want] of live) {
      const answer = answerAt(surface, x, z);
      expect(answer.island?.id).toBe(islandId);
      expect(answer.kind).toBe(want);
    }
  });
});

interface Observation {
  readonly bodyX: number;
  readonly bodyZ: number;
  readonly classification: LandSea;
  readonly id: string;
  /// Set where the capture stopped the main loop while `$056490` was still walking the list,
  /// so `$7894` held its running best; `record` is the owner of the published origin.
  readonly midWalk?: { readonly read7894: string; readonly repeats: string };
  readonly record: string;
}

const surfaceOf = async (
  bodyId: string,
  origin: { readonly x: number; readonly z: number }
): Promise<ErisSurface> => {
  const [catalogue, presentation] = await Promise.all([
    loadCatalogue(),
    Bun.file(new URL('../damocles/eris.json', import.meta.url)).json()
  ]);
  return erisSurfaceFrom(
    catalogue,
    modelsOf(catalogue),
    readErisPresentation(presentation),
    { bodyId, origin }
  );
};

/// DION's three records, in list order: BIRMINGHAM ISLAND, DION NORTH, DION EAST. Their
/// origins are 64 to 80 cells apart, close enough that the nearest record is often not the
/// one whose coast a position stands by.
const dion = (): Promise<ErisSurface> =>
  surfaceOf('body-4', { x: 3252, z: 1314 });

/// The engine's own `$7894` and `$78A6` at each point of a #395 sweep, read at the position
/// it republished in `$7A92`/`$7A9A` (research/damocles-st/scenarios/<body>-island-sweep.json).
const observations = async (body = 'dion'): Promise<readonly Observation[]> =>
  (
    await Bun.file(
      new URL(
        `../../research/damocles-st/scenarios/${body}-island-sweep.json`,
        import.meta.url
      )
    ).json()
  ).observations;

describe('the #395 sweep of DION, the first classifying sweep off Eris', () => {
  test('selects the record and answers land or sea as the engine did at all 92 points', async () => {
    const surface = await dion();
    const rows = await observations();
    expect(rows).toHaveLength(92);
    for (const row of rows) {
      const answer = answerAt(surface, row.bodyX, row.bodyZ);
      expect({
        id: row.id,
        island: answer.island?.id,
        kind: answer.kind
      }).toEqual({
        id: row.id,
        island: row.record,
        kind: row.classification
      });
    }
  });

  test('measures the nearest record from the sub-cell position, not the whole cell', async () => {
    const surface = await dion();
    // Whole cell (3291,1339) is exactly as far from BIRMINGHAM ISLAND's origin (3252,1314) as
    // from DION NORTH's (3316,1378): 39² + 25² either way. The engine published DION NORTH,
    // which is what the fractional position 3291.19,1339.84 is nearer to.
    expect(answerAt(surface, 3291.19, 1339.84).island?.id).toBe(
      'island-dion-06317e'
    );
  });

  test('classifies a position inside one island against the nearer record, which says sea', async () => {
    const surface = await dion();
    // Inside BIRMINGHAM ISLAND's polygon at its east coast, but nearer DION EAST's origin:
    // the engine measured it against DION EAST's coast and answered sea.
    const answer = answerAt(surface, 3287.5, 1317.5);
    expect(answer.kind).toBe('sea');
    expect(answer.island?.id).toBe('island-dion-063188');
  });
});

/// The engine's answers at the #1288 path points
/// (research/damocles-st/scenarios/dion-island-selection-path-observed.json): each restores a
/// pose holding DION NORTH, pokes any `via` positions in turn, then the point itself.
interface PathReading {
  readonly bodyX: number;
  readonly bodyZ: number;
  readonly classification: number;
  readonly nearestRecord: number;
}
interface PathObservation extends PathReading {
  readonly id: string;
  readonly via?: readonly PathReading[];
}

const pathRows = async (): Promise<readonly PathObservation[]> =>
  (
    await Bun.file(
      new URL(
        '../../research/damocles-st/scenarios/dion-island-selection-path-observed.json',
        import.meta.url
      )
    ).json()
  ).observations;

/// `$78A6` as the engine publishes it: 0 core, 1 land, `$FFFF` sea.
const engineClass = (word: number): LandSea =>
  word === 0 ? 'core' : word === 1 ? 'land' : 'sea';
const cellsAt = (surface: ErisSurface, reading: PathReading): Vector3 => ({
  x: reading.bodyX * surface.grid.cellUnits,
  y: 63,
  z: reading.bodyZ * surface.grid.cellUnits
});
const recordId = (address: number) =>
  `island-dion-${address.toString(16).padStart(6, '0')}`;

describe('the Selected Island, kept along the path the player took (#1288)', () => {
  test('replays the engine at every step of the probed paths on DION', async () => {
    const surface = await dion();
    const rows = await pathRows();
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      let held = surface.islands.find(i => i.id === 'island-dion-06317e');
      for (const reading of [...(row.via ?? []), row]) {
        held = selectIsland(surface, cellsAt(surface, reading), held);
        const answer = classifyPosition(
          surface,
          cellsAt(surface, reading),
          held
        );
        expect({ id: row.id, island: held?.id, kind: answer.kind }).toEqual({
          id: row.id,
          island: recordId(reading.nearestRecord),
          kind: engineClass(reading.classification)
        });
      }
    }
  });

  test('keeps BIRMINGHAM ISLAND on its east coast from its interior, where the nearest search says DION EAST and sea', async () => {
    const surface = await dion();
    const birmingham = surface.islands.find(i => i.id === 'island-dion-063174');
    const coast = {
      x: 3288 * surface.grid.cellUnits,
      y: 63,
      z: 1320.25 * surface.grid.cellUnits
    };
    expect(nearestIsland(surface, coast)?.id).toBe('island-dion-063188');
    expect(classifyPosition(surface, coast).kind).toBe('sea');
    const kept = selectIsland(surface, coast, birmingham);
    expect(kept?.id).toBe('island-dion-063174');
    expect(classifyPosition(surface, coast, kept).kind).toBe('land');
  });

  test('searches afresh once the player leaves the extent box, and with nothing held', async () => {
    const surface = await dion();
    const birmingham = surface.islands.find(i => i.id === 'island-dion-063174');
    // DION EAST's core: outside BIRMINGHAM ISLAND's extent box x [3226, 3292).
    const east = {
      x: 3320 * surface.grid.cellUnits,
      y: 63,
      z: 1306 * surface.grid.cellUnits
    };
    expect(selectIsland(surface, east, birmingham)?.id).toBe(
      'island-dion-063188'
    );
    expect(selectIsland(surface, east, undefined)?.id).toBe(
      'island-dion-063188'
    );
  });
});

/// The engine's answers on the frame the Selected Island changes (#1295)
/// (research/damocles-st/scenarios/dion-island-switch-frame-observed.json): each restores a pose
/// holding DION NORTH, pokes any `via` position, then a core of another island. `switch` is the
/// classify that first holds the new island; the row is the frame settled after it.
interface SwitchObservation extends PathReading {
  readonly id: string;
  readonly sceneX: number;
  readonly sceneZ: number;
  readonly switch: PathReading & {
    readonly sceneX: number;
    readonly sceneZ: number;
  };
  readonly via?: readonly PathReading[];
}

describe('the frame the Selected Island changes (#1295)', () => {
  test('classifies the cell measured from the old island against the new one, then settles', async () => {
    const surface = await dion();
    const rows: readonly SwitchObservation[] = (
      await Bun.file(
        new URL(
          '../../research/damocles-st/scenarios/dion-island-switch-frame-observed.json',
          import.meta.url
        )
      ).json()
    ).observations;
    expect(rows).toHaveLength(3);
    const island = (address: number) =>
      surface.islands.find(i => i.id === recordId(address))!;
    for (const row of rows) {
      const old = island(row.via?.at(-1)?.nearestRecord ?? 0x06_31_7e);
      const next = island(row.switch.nearestRecord);
      expect(next).not.toBe(old);
      const at = cellsAt(surface, row.switch);
      // `$7A2C`/`$7A34` on the switch frame: the old island's origin, not the new one's.
      expect([
        Math.round(row.switch.sceneX),
        Math.round(row.switch.sceneZ)
      ]).toEqual([
        Math.round(row.switch.bodyX) - old.origin.x,
        Math.round(row.switch.bodyZ) - old.origin.z
      ]);
      expect({
        id: row.id,
        settled: classifyPosition(surface, cellsAt(surface, row), next).kind,
        switch: classifyPosition(surface, at, next, old).kind
      }).toEqual({
        id: row.id,
        settled: engineClass(row.classification),
        switch: engineClass(row.switch.classification)
      });
      // Measured from the new origin the same frame would read core.
      expect(classifyPosition(surface, at, next).kind).toBe('core');
    }
  });
});

/// The engine's answers at the #1286 float points: positions within a hundredth of a cell of
/// the bisector of two DION origins, where `$056490`'s float sum and exact distance pick
/// different records (research/damocles-st/scenarios/dion-island-float-sweep.json). `raw` is
/// where the last search ran, in raw units: the position whose sum equals the captured `$7890`.
interface FloatObservation {
  readonly euclideanRecord: string;
  readonly id: string;
  readonly raw: readonly [number, number];
  readonly record: string;
  readonly sum: string;
}

const floatRows = async (): Promise<readonly FloatObservation[]> =>
  (
    await Bun.file(
      new URL(
        '../../research/damocles-st/scenarios/dion-island-float-sweep.json',
        import.meta.url
      )
    ).json()
  ).observations;
/// A raw-unit Body position, as `$7A92`/`$7A9A` hold it.
const rawAt = (row: FloatObservation) => ({
  x: row.raw[0],
  y: 63,
  z: row.raw[1]
});

describe('the #1286 sweep of DION, on the bisectors where the float sum decides', () => {
  test('selects the record the engine did at all 12 points', async () => {
    const surface = await dion();
    const observed = await floatRows();
    expect(observed).toHaveLength(12);
    for (const row of observed) {
      expect({
        id: row.id,
        island: nearestIsland(surface, rawAt(row))?.id
      }).toEqual({ id: row.id, island: row.record });
    }
  });

  test('is not straight-line distance, which picks another record at 7 of them', async () => {
    const surface = await dion();
    const straight: ErisSurface = { ...surface, arithmetic: STRAIGHT_LINE };
    const observed = await floatRows();
    const differing = observed.filter(
      row => row.euclideanRecord !== row.record
    );
    expect(differing).toHaveLength(7);
    for (const row of differing) {
      expect(nearestIsland(straight, rawAt(row))?.id).toBe(row.euclideanRecord);
    }
  });

  test("computes the engine's own $7890 sum, bit for bit", async () => {
    const surface = await dion();
    const { arithmetic } = surface;
    if (arithmetic === STRAIGHT_LINE || arithmetic === NO_TABLE) {
      throw new Error('DION is searched through its antilog table');
    }
    for (const row of await floatRows()) {
      const island = surface.islands.find(i => i.id === row.record)!;
      const sum = islandSum(arithmetic, surface.grid, island, rawAt(row));
      expect({
        id: row.id,
        sum: sum.toString(16).toUpperCase().padStart(8, '0')
      }).toEqual({ id: row.id, sum: row.sum });
    }
  });
});

/// `$056490` itself: every record summed, in list order, on a strict signed `<`.
const fullWalk = (surface: ErisSurface, position: Vector3) => {
  const { arithmetic } = surface;
  if (arithmetic === STRAIGHT_LINE || arithmetic === NO_TABLE) {
    throw new Error('a Damocles Body is searched through its antilog table');
  }
  let best = 0x7f_ff_10_00 | 0;
  let nearest: ErisSurface['islands'][number] | undefined;
  for (const island of surface.islands) {
    const sum = islandSum(arithmetic, surface.grid, island, position) | 0;
    if (sum < best) {
      best = sum;
      nearest = island;
    }
  }
  return nearest;
};

describe('the straight-line shortlist in front of the float search', () => {
  test('never changes the answer of the full walk, on the bisectors or off them', async () => {
    let seed = 1286;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (const surface of [
      await dion(),
      await surfaceOf('body-16', { x: 200, z: 0 })
    ]) {
      const cell = surface.grid.cellUnits;
      const positions: Vector3[] = [];
      for (let k = 0; k < 4000; k += 1) {
        positions.push({
          x: Math.floor(random() * SURFACE_CELLS * cell),
          y: 63,
          z: Math.floor(random() * SURFACE_CELLS * cell)
        });
      }
      // Within a hundredth of a cell of each pair's bisector, where the float sum decides.
      for (const a of surface.islands) {
        for (const b of surface.islands) {
          if (a === b) {
            continue;
          }
          const dx = surfaceOffset(b.origin.x, a.origin.x);
          const dz = surfaceOffset(b.origin.z, a.origin.z);
          const length = Math.hypot(dx, dz);
          for (let k = 0; k < 200; k += 1) {
            const along = (random() - 0.5) * 80;
            const across = (random() - 0.5) * 0.02;
            positions.push({
              x: Math.floor(
                (a.origin.x +
                  dx / 2 -
                  (dz / length) * along +
                  (dx / length) * across) *
                  cell
              ),
              y: 63,
              z: Math.floor(
                (a.origin.z +
                  dz / 2 +
                  (dx / length) * along +
                  (dz / length) * across) *
                  cell
              )
            });
          }
        }
      }
      const straight: ErisSurface = { ...surface, arithmetic: STRAIGHT_LINE };
      let decided = 0;
      for (const position of positions) {
        const walked = fullWalk(surface, position)?.id;
        expect(nearestIsland(surface, position)?.id).toBe(walked);
        if (nearestIsland(straight, position)?.id !== walked) {
          decided += 1;
        }
      }
      // Some of the positions are ones only the float sum decides.
      expect(decided).toBeGreaterThan(0);
    }
  });
});

describe('the #395 sweeps of CYCLOPES, GAEA, LACHESIS and LUCAN, from boarded captures', () => {
  /// CYCLOPES's five records, GAEA's three, LACHESIS's ten slivers and LUCAN's ring of twelve,
  /// four of them across the seam, each swept aboard EAGLE NINE S E from a boarded capture.
  const bodies: readonly {
    readonly count: number;
    readonly midWalk: readonly string[];
    readonly name: string;
    readonly surface: () => Promise<ErisSurface>;
    readonly tally: Record<LandSea, number>;
  }[] = [
    {
      count: 105,
      midWalk: [],
      name: 'cyclopes',
      surface: () => surfaceOf('body-10', { x: 3487, z: 1445 }),
      tally: { core: 5, land: 40, sea: 60 }
    },
    {
      count: 61,
      midWalk: [],
      name: 'gaea',
      surface: () => surfaceOf('body-8', { x: 512, z: 1792 }),
      tally: { core: 3, land: 23, sea: 35 }
    },
    {
      count: 211,
      midWalk: [
        'bisector-record-0631f2-record-0631fc-+0-a',
        'bisector-record-0631f2-record-0631fc-+0-b',
        'bisector-record-0631f2-record-0631fc-+12-a',
        'bisector-record-0631f2-record-0631fc-+12-b'
      ],
      name: 'lachesis',
      surface: () => surfaceOf('body-7', { x: 2644, z: 153 }),
      tally: { core: 0, land: 30, sea: 181 }
    },
    {
      count: 324,
      midWalk: ['record-0632ea-offshore-n'],
      name: 'lucan',
      surface: () => surfaceOf('body-16', { x: 200, z: 0 }),
      tally: { core: 12, land: 96, sea: 216 }
    }
  ];

  for (const body of bodies) {
    test(`selects the record and answers land or sea as the engine did on ${body.name}`, async () => {
      const surface = await body.surface();
      const rows = await observations(body.name);
      expect(rows).toHaveLength(body.count);
      // Only the documented mid-walk captures may read `$7894` short of the selected record.
      expect(
        rows.filter(row => row.midWalk !== undefined).map(row => row.id)
      ).toEqual([...body.midWalk]);
      const tally: Record<LandSea, number> = { core: 0, land: 0, sea: 0 };
      for (const row of rows) {
        const answer = answerAt(surface, row.bodyX, row.bodyZ);
        tally[answer.kind] += 1;
        expect({
          id: row.id,
          island: answer.island?.id,
          kind: answer.kind
        }).toEqual({
          id: row.id,
          island: row.record,
          kind: row.classification
        });
      }
      expect(tally).toEqual(body.tally);
    });
  }
});
