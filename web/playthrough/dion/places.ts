import type { Page } from '@playwright/test';

import type { Point, RegionBox } from '../core/planner.ts';

/// Where things are on a Dion Body, read from the TOURCRAFT content the page itself serves: a
/// structure's region boxes on a Floor, a Body's centre in the System and a resident's place.
/// The harness plans with these; nothing here writes play.

/// A cell's structure on one Floor: its origin in world units, its regions, structure-local, and
/// the key slots (`dionDoorKey`) required by its keyed doors.
export interface Structure {
  readonly doorKeys: readonly number[];
  readonly origin: Point;
  readonly regions: readonly RegionBox[];
}

export interface Place {
  /// The cell within it, `z * 16 + x`, as `data-cell` publishes it: 08-03 is `0x38`.
  readonly cell: number;
  readonly floor: number;
  /// Workspace group, as `tourcraftIslands.ts` binds it: 18 Capital City, 16 Snow Island.
  readonly group: number;
}

/// Load once per page: the content is several files, and every helper reads it.
const harness = (page: Page) =>
  page.evaluate(async () => {
    const scope = window as unknown as {
      dionPlaythrough?: Promise<{
        bodies: { arrival: number; centre: number[]; offset: number }[];
        residents: { position: number[]; slot: number }[];
        structure: (
          group: number,
          cell: number,
          floor: number
        ) => {
          doorKeys: number[];
          origin: { x: number; z: number };
          regions: { bounds: number[][]; flags: number }[];
        } | null;
      }>;
    };
    scope.dionPlaythrough ??= (async () => {
      const { dionDoorKey } = await import('../../src/dion/frame.ts');
      const { loadTourcraftContent } =
        await import('../../src/dion/tourcraftContent.ts');
      const { tourcraftFrameWorld } =
        await import('../../src/dion/tourcraftFrame.ts');
      const { dionCellStructure } = await import('../../src/dion/world.ts');
      const content = await loadTourcraftContent(
        async path => {
          const text = await (await fetch(path)).text();
          return { text, value: JSON.parse(text) };
        },
        async pathname =>
          new Uint8Array(await (await fetch(pathname)).arrayBuffer())
      );
      const metis = tourcraftFrameWorld(content, 3);
      return {
        bodies: content.system.bodies.map(body => ({
          // The space scan lands on the nearest Body once the range's exponent falls
          // `arrivalGap` (7) below the Body's size exponent (`tourcraftFlight.ts`).
          arrival: 2 ** ((body.encodedSize >>> 16) - 7),
          centre: [...body.centre],
          offset: body.offset
        })),
        residents: metis.residents.map(resident => ({
          position: [...resident.position],
          slot: resident.slot
        })),
        structure: (group: number, cell: number, floor: number) => {
          const world = tourcraftFrameWorld(content, group);
          const entry = world.cells.find(item => item.cell === cell);
          const built =
            entry === undefined
              ? undefined
              : dionCellStructure(world, entry, floor);
          if (entry === undefined || built === undefined) {
            return null;
          }
          const [gx, gz] = world.opening.groupOrigin;
          return {
            doorKeys: built.attachments
              .map(door => dionDoorKey(door, entry))
              .filter(key => key !== 0),
            origin: {
              x: (gx + entry.x) * 0x1_00_00 + entry.origin[0],
              z: (gz + entry.z) * 0x1_00_00 + entry.origin[1]
            },
            regions: built.regions.map(region => ({
              bounds: [[...region.bounds.x], [...region.bounds.z]],
              flags: region.flags
            }))
          };
        }
      };
    })();
    await scope.dionPlaythrough;
  });

/// A cell's structure on a Floor, Floor 0's being the cell's own.
export const structureAt = async (
  page: Page,
  place: Place
): Promise<Structure> => {
  await harness(page);
  const found = await page.evaluate(
    async ({ cell, floor, group }) =>
      (
        await (
          window as unknown as {
            dionPlaythrough: Promise<{
              structure: (
                group: number,
                cell: number,
                floor: number
              ) => Structure | null;
            }>;
          }
        ).dionPlaythrough
      ).structure(group, cell, floor),
    place
  );
  if (found === null) {
    throw new Error(
      `group ${place.group} cell ${place.cell.toString(16)} binds no structure on Floor ${place.floor}`
    );
  }
  return found;
};

/// A Body's centre in the System, by its table offset (44 ERIS), and every other Body's, with
/// the distance from its centre within which a crossing in space arrives over it.
export const bodies = async (
  page: Page
): Promise<
  readonly { arrival: number; centre: readonly number[]; offset: number }[]
> => {
  await harness(page);
  return page.evaluate(
    async () =>
      (
        await (
          window as unknown as {
            dionPlaythrough: Promise<{
              bodies: { arrival: number; centre: number[]; offset: number }[];
            }>;
          }
        ).dionPlaythrough
      ).bodies
  );
};

/// Where a resident lies at a New Game, in world units on its Body.
export const residentAt = async (page: Page, slot: number): Promise<Point> => {
  await harness(page);
  const position = await page.evaluate(
    async slot =>
      (
        await (
          window as unknown as {
            dionPlaythrough: Promise<{
              residents: { position: number[]; slot: number }[];
            }>;
          }
        ).dionPlaythrough
      ).residents.find(resident => resident.slot === slot)?.position ?? null,
    slot
  );
  if (position === null) {
    throw new Error(`no resident in slot ${slot}`);
  }
  return { x: position[0]!, z: position[2]! };
};

/// A structure-local point in world units.
export const world = (structure: Structure, local: Point): Point => ({
  x: structure.origin.x + local.x,
  z: structure.origin.z + local.z
});

/// DION Body table offset.
export const DION_BODY = 16;

/// ERIS POWER GENERATION, ERIS CAPITAL CITY 14-05 (`18:5E`, `structure-013464`, `scale=3,3`).
export const POWER_GEN: Place = { cell: 0x5e, floor: 0, group: 18 };
/// South doorway outside keyless door 596 (`x=[2201,2389], z=[-600,-540]`, exterior region 6
/// `x=[1200,2850], z=[-3000,-600]`).
export const POWER_GEN_OUTSIDE: Point = { x: 2295, z: -750 };
