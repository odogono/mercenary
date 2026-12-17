import type { Vector3 } from '../orientation/index.ts';
import { FLOATS_PER_VERTEX } from './triangles.ts';

/// The caster grid a Cast Shadow is ray-tested against (ADR 0069). It takes the deduplicated
/// caster triangles in the frame's view space and the direction toward DIALIS in the same
/// space. There is no texel grid in the light's plane, so an edge slides with the sun instead
/// of being resampled, and is as crisp as the polygon edges beside it.

const cross = (a: Vector3, b: Vector3): Vector3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
});

const growCapacity = (current: number, required: number): number => {
  let capacity = Math.max(current, 1);
  while (capacity < required) {
    capacity *= 2;
  }
  return capacity;
};

/// Texture rows are this many texels wide for the triangle and index tables.
export const CASTER_TEXTURE_WIDTH = 2048;
/// Cells per side of the light-space grid the ray test looks a fragment up in.
export const CASTER_GRID_SIZE = 512;
/// The grid covers this far either side of the eye in the light's plane; a receiver beyond it
/// is lit. Cells are 32 units across.
export const CASTER_GRID_HALF_EXTENT = 8192;

export interface CasterGrid {
  /// The light basis in view space: x and y span the grid, z points toward the sun.
  readonly basis: readonly [Vector3, Vector3, Vector3];
  /// Grid origin and inverse cell size in light space.
  readonly bounds: readonly [number, number, number, number];
  /// Per cell, the first index into `indices` and how many follow.
  readonly cells: Int32Array;
  readonly indexRows: number;
  readonly indices: Int32Array;
  readonly triangleRows: number;
  /// Each caster's three corners in light space, one RGBA32F texel per corner.
  readonly triangles: Float32Array;
}

/// Reusable backing buffers for `casterGrid` so steady-state frames allocate no typed arrays.
/// Returned `CasterGrid` views alias these buffers, so callers must consume a grid before the
/// next `casterGrid(..., scratch)` call.
export interface CasterGridScratch {
  readonly cells: Int32Array;
  readonly counts: Int32Array;
  indices: Int32Array;
  ranges: Int16Array;
  triangles: Float32Array;
}

export const createCasterGridScratch = (): CasterGridScratch => ({
  cells: new Int32Array(CASTER_GRID_SIZE * CASTER_GRID_SIZE * 2),
  counts: new Int32Array(CASTER_GRID_SIZE * CASTER_GRID_SIZE),
  indices: new Int32Array(CASTER_TEXTURE_WIDTH),
  ranges: new Int16Array(0),
  triangles: new Float32Array(CASTER_TEXTURE_WIDTH * 4)
});

/// Under an orthographic sun every shadow ray from a fragment is one point in the light's
/// plane, so finding what lies between a fragment and the sun is a single grid cell's list of
/// triangles tested in two dimensions, then compared along the light's depth.
export const casterGrid = (
  casters: Float32Array,
  sun: Vector3,
  scratch?: CasterGridScratch
): CasterGrid => {
  const lz = sun;
  const up: Vector3 =
    Math.abs(lz.y) > 0.999 ? { x: 0, y: 0, z: 1 } : { x: 0, y: 1, z: 0 };
  const rawX = cross(up, lz);
  const lengthX = Math.hypot(rawX.x, rawX.y, rawX.z);
  const lx = { x: rawX.x / lengthX, y: rawX.y / lengthX, z: rawX.z / lengthX };
  const ly = cross(lz, lx);
  const count = casters.length / (3 * FLOATS_PER_VERTEX);
  const triangleRows = Math.max(
    1,
    Math.ceil((count * 3) / CASTER_TEXTURE_WIDTH)
  );
  const triangleLength = triangleRows * CASTER_TEXTURE_WIDTH * 4;
  let triangles: Float32Array;
  if (scratch !== undefined) {
    if (scratch.triangles.length < triangleLength) {
      scratch.triangles = new Float32Array(
        growCapacity(scratch.triangles.length, triangleLength)
      );
    }
    triangles = scratch.triangles.subarray(0, triangleLength);
  } else {
    triangles = new Float32Array(triangleLength);
  }
  const lxX = lx.x;
  const lxY = lx.y;
  const lxZ = lx.z;
  const lyX = ly.x;
  const lyY = ly.y;
  const lyZ = ly.z;
  const lzX = lz.x;
  const lzY = lz.y;
  const lzZ = lz.z;
  for (let corner = 0; corner < count * 3; corner += 1) {
    const offset = corner * FLOATS_PER_VERTEX;
    const px = casters[offset]!;
    const py = casters[offset + 1]!;
    const pz = casters[offset + 2]!;
    const base = corner * 4;
    triangles[base] = px * lxX + py * lxY + pz * lxZ;
    triangles[base + 1] = px * lyX + py * lyY + pz * lyZ;
    triangles[base + 2] = px * lzX + py * lzY + pz * lzZ;
    triangles[base + 3] = 0;
  }
  if (scratch !== undefined) {
    triangles.fill(0, count * 3 * 4);
  }
  // The eye is the view space's origin, so it is the light plane's origin too.
  const minX = -CASTER_GRID_HALF_EXTENT;
  const minY = -CASTER_GRID_HALF_EXTENT;
  const size = CASTER_GRID_SIZE;
  if (count === 0) {
    const cells =
      scratch !== undefined
        ? scratch.cells.fill(0)
        : new Int32Array(size * size * 2);
    const indices =
      scratch !== undefined
        ? scratch.indices.subarray(0, CASTER_TEXTURE_WIDTH).fill(0)
        : new Int32Array(CASTER_TEXTURE_WIDTH);
    return {
      basis: [lx, ly, lz],
      bounds: [0, 0, 0, 0],
      cells,
      indexRows: 1,
      indices,
      triangleRows,
      triangles
    };
  }
  const inverseX = size / (2 * CASTER_GRID_HALF_EXTENT);
  const inverseY = inverseX;
  const counts =
    scratch !== undefined
      ? scratch.counts.fill(0)
      : new Int32Array(size * size);
  const rangeLength = count * 4;
  let ranges: Int16Array;
  if (scratch !== undefined) {
    if (scratch.ranges.length < rangeLength) {
      scratch.ranges = new Int16Array(
        growCapacity(scratch.ranges.length, rangeLength)
      );
    }
    ranges = scratch.ranges;
  } else {
    ranges = new Int16Array(rangeLength);
  }
  const maxCell = size - 1;
  for (let triangle = 0; triangle < count; triangle += 1) {
    const tBase = triangle * 12;
    const ax = triangles[tBase]!;
    const ay = triangles[tBase + 1]!;
    const bx = triangles[tBase + 4]!;
    const by = triangles[tBase + 5]!;
    const cx = triangles[tBase + 8]!;
    const cy = triangles[tBase + 9]!;
    const fx0 = Math.min(ax, bx, cx);
    const fy0 = Math.min(ay, by, cy);
    const fx1 = Math.max(ax, bx, cx);
    const fy1 = Math.max(ay, by, cy);
    const rBase = triangle * 4;
    if (
      (fx1 - minX) * inverseX < 0 ||
      (fy1 - minY) * inverseY < 0 ||
      (fx0 - minX) * inverseX >= size ||
      (fy0 - minY) * inverseY >= size
    ) {
      // An empty range: the scatter loop never runs for this triangle.
      ranges[rBase] = 1;
      ranges[rBase + 1] = 1;
      ranges[rBase + 2] = 0;
      ranges[rBase + 3] = 0;
      continue;
    }
    const x0 = Math.min(
      maxCell,
      Math.max(0, Math.floor((fx0 - minX) * inverseX))
    );
    const y0 = Math.min(
      maxCell,
      Math.max(0, Math.floor((fy0 - minY) * inverseY))
    );
    const x1 = Math.min(
      maxCell,
      Math.max(0, Math.floor((fx1 - minX) * inverseX))
    );
    const y1 = Math.min(
      maxCell,
      Math.max(0, Math.floor((fy1 - minY) * inverseY))
    );
    ranges[rBase] = x0;
    ranges[rBase + 1] = y0;
    ranges[rBase + 2] = x1;
    ranges[rBase + 3] = y1;
    for (let y = y0; y <= y1; y += 1) {
      const row = y * size;
      for (let x = x0; x <= x1; x += 1) {
        counts[row + x]! += 1;
      }
    }
  }
  const cells =
    scratch !== undefined ? scratch.cells : new Int32Array(size * size * 2);
  let total = 0;
  for (let cell = 0; cell < size * size; cell += 1) {
    cells[cell * 2] = total;
    cells[cell * 2 + 1] = 0;
    total += counts[cell]!;
  }
  const indexRows = Math.max(1, Math.ceil(total / CASTER_TEXTURE_WIDTH));
  const indexLength = indexRows * CASTER_TEXTURE_WIDTH;
  let indices: Int32Array;
  if (scratch !== undefined) {
    if (scratch.indices.length < indexLength) {
      scratch.indices = new Int32Array(
        growCapacity(scratch.indices.length, indexLength)
      );
    }
    indices = scratch.indices.subarray(0, indexLength);
  } else {
    indices = new Int32Array(indexLength);
  }
  for (let triangle = 0; triangle < count; triangle += 1) {
    const rBase = triangle * 4;
    const x0 = ranges[rBase]!;
    const y0 = ranges[rBase + 1]!;
    const x1 = ranges[rBase + 2]!;
    const y1 = ranges[rBase + 3]!;
    for (let y = y0; y <= y1; y += 1) {
      const row = y * size;
      for (let x = x0; x <= x1; x += 1) {
        const cell = (row + x) * 2;
        indices[cells[cell]! + cells[cell + 1]!] = triangle;
        cells[cell + 1]! += 1;
      }
    }
  }
  if (scratch !== undefined) {
    indices.fill(0, total);
  }
  return {
    basis: [lx, ly, lz],
    bounds: [minX, minY, inverseX, inverseY],
    cells,
    indexRows,
    indices,
    triangleRows,
    triangles
  };
};
