import { describe, expect, test } from 'bun:test';

import {
  CASTER_GRID_HALF_EXTENT,
  CASTER_GRID_SIZE,
  casterGrid,
  createCasterGridScratch,
  type CasterGrid
} from '../src/rendering/castShadows.ts';
import { FLOATS_PER_VERTEX } from '../src/rendering/triangles.ts';

/// One roof triangle 100 units up and 500 ahead.
const roof = (): Float32Array => {
  const vertices = new Float32Array(3 * FLOATS_PER_VERTEX);
  const corners = [
    [0, 100, 500],
    [100, 100, 500],
    [0, 100, 600]
  ];
  corners.forEach(([x, y, z], index) => {
    vertices.set([x!, y!, z!], index * FLOATS_PER_VERTEX);
  });
  return vertices;
};
const overhead = { x: 0, y: 1, z: 0 };
const angled = (() => {
  const length = Math.hypot(0.3, 0.8, -0.5);
  return { x: 0.3 / length, y: 0.8 / length, z: -0.5 / length };
})();

const makeTriangles = (
  specs: readonly (readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number]
  ])[]
): Float32Array => {
  const vertices = new Float32Array(specs.length * 3 * FLOATS_PER_VERTEX);
  specs.forEach((triangle, triangleIndex) => {
    triangle.forEach(([x, y, z], cornerIndex) => {
      vertices.set(
        [x, y, z],
        (triangleIndex * 3 + cornerIndex) * FLOATS_PER_VERTEX
      );
    });
  });
  return vertices;
};

const bytesOf = (view: ArrayBufferView): Uint8Array =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

const expectBitIdentical = (actual: CasterGrid, expected: CasterGrid): void => {
  expect(actual.basis).toEqual(expected.basis);
  expect(actual.bounds).toEqual(expected.bounds);
  expect(actual.triangleRows).toBe(expected.triangleRows);
  expect(actual.indexRows).toBe(expected.indexRows);
  expect(bytesOf(actual.triangles)).toEqual(bytesOf(expected.triangles));
  expect(bytesOf(actual.cells)).toEqual(bytesOf(expected.cells));
  expect(bytesOf(actual.indices)).toEqual(bytesOf(expected.indices));
};

describe('the Cast Shadow caster grid', () => {
  test('lists a caster in the grid cell under its footprint and no other far away', () => {
    const grid = casterGrid(roof(), overhead);
    const [lx, ly] = grid.basis;
    const point = { x: 30, y: 0, z: 530 };
    const cellOf = (p: typeof point): number => {
      const x = p.x * lx.x + p.y * lx.y + p.z * lx.z;
      const y = p.x * ly.x + p.y * ly.y + p.z * ly.z;
      const column = Math.floor((x + CASTER_GRID_HALF_EXTENT) * grid.bounds[2]);
      const row = Math.floor((y + CASTER_GRID_HALF_EXTENT) * grid.bounds[3]);
      return row * CASTER_GRID_SIZE + column;
    };
    const under = cellOf(point);
    expect(grid.cells[under * 2 + 1]).toBe(1);
    expect(grid.indices[grid.cells[under * 2]!]).toBe(0);
    expect(grid.cells[cellOf({ x: 3000, y: 0, z: 530 }) * 2 + 1]).toBe(0);
  });

  test('produces bit-identical grids across pooled frames that grow, shrink, empty, or fall out of bounds', () => {
    const scratch = createCasterGridScratch();

    // 1. Initial small frame
    expectBitIdentical(
      casterGrid(roof(), overhead, scratch),
      casterGrid(roof(), overhead)
    );

    // 2. Grow past one triangle row and one index row
    const largeSpecs: (readonly [
      readonly [number, number, number],
      readonly [number, number, number],
      readonly [number, number, number]
    ])[] = [];
    for (let i = 0; i < 900; i += 1) {
      const x = ((i % 30) - 15) * 200;
      const z = (Math.floor(i / 30) - 15) * 200;
      largeSpecs.push([
        [x, 120, z],
        [x + 90, 120, z],
        [x, 120, z + 90]
      ]);
    }
    const large = makeTriangles(largeSpecs);
    const largePooled = casterGrid(large, angled, scratch);
    expect(largePooled.triangleRows).toBeGreaterThan(1);
    expect(largePooled.indexRows).toBeGreaterThan(1);
    expectBitIdentical(largePooled, casterGrid(large, angled));

    // Record backing buffers after peak growth: steady-state frames must reuse them.
    const peakBuffers = {
      cells: scratch.cells.buffer,
      counts: scratch.counts.buffer,
      indices: scratch.indices.buffer,
      ranges: scratch.ranges.buffer,
      triangles: scratch.triangles.buffer
    };

    // 3. Shrink back to a small set
    const small = makeTriangles([
      [
        [-200, 80, 100],
        [-100, 80, 100],
        [-200, 80, 200]
      ],
      [
        [400, 150, -300],
        [520, 150, -300],
        [400, 150, -180]
      ]
    ]);
    expectBitIdentical(
      casterGrid(small, angled, scratch),
      casterGrid(small, angled)
    );

    // 4. Empty frame (count === 0)
    const empty = new Float32Array(0);
    expectBitIdentical(
      casterGrid(empty, overhead, scratch),
      casterGrid(empty, overhead)
    );

    // 5. Out-of-bounds triangles only
    const outOfBoundsOnly = makeTriangles([
      [
        [20_000, 100, 20_000],
        [20_100, 100, 20_000],
        [20_000, 100, 20_100]
      ],
      [
        [-20_000, 100, -20_000],
        [-19_900, 100, -20_000],
        [-20_000, 100, -19_900]
      ]
    ]);
    expectBitIdentical(
      casterGrid(outOfBoundsOnly, overhead, scratch),
      casterGrid(outOfBoundsOnly, overhead)
    );

    // 6. Mix of in-bounds and out-of-bounds triangles
    const mixed = makeTriangles([
      [
        [20_000, 100, 20_000],
        [20_100, 100, 20_000],
        [20_000, 100, 20_100]
      ],
      [
        [0, 100, 500],
        [100, 100, 500],
        [0, 100, 600]
      ]
    ]);
    expectBitIdentical(
      casterGrid(mixed, angled, scratch),
      casterGrid(mixed, angled)
    );

    expect(scratch.cells.buffer).toBe(peakBuffers.cells);
    expect(scratch.counts.buffer).toBe(peakBuffers.counts);
    expect(scratch.indices.buffer).toBe(peakBuffers.indices);
    expect(scratch.ranges.buffer).toBe(peakBuffers.ranges);
    expect(scratch.triangles.buffer).toBe(peakBuffers.triangles);
  });
});
