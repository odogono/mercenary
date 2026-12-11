import { nearestIsland } from '../coast/islands.ts';
import type { TourcraftContent } from './tourcraftContent.ts';

export type PromotedIsland =
  TourcraftContent['promotion']['bodyPlacements'][number]['islands'][number];

/// An admitted Body's placement record, by its offset.
export const promotedBody = (content: TourcraftContent, offset: number) => {
  const body = content.promotion.bodyPlacements.find(b => b.offset === offset);
  if (body === undefined) {
    throw new Error(`Body ${offset} is not admitted`);
  }
  return body;
};

/// The island whose workspace is bound at a raw-unit position on a Body: the one nearest
/// the position on the wrapping surface, as Damocles measures it (`nearestIsland`,
/// docs/research/damocles-island-census.md). Mercenary III's island list, Body entry and
/// nearest-island walk `$57544` are Damocles's, relocated
/// (docs/research/mercenary-iii-eris-body-landing.md, docs/research/dion-surface-recovery.md),
/// so this is the same rule, squared through Mercenary III's own antilog table.
/// A Body of one island always binds that island. Space (65535) and no Body (−1) keep
/// METIS's workspace bound, as the opening binds it.
export const activeIsland = (
  content: TourcraftContent,
  offset: number,
  position: { readonly x: number; readonly z: number }
): PromotedIsland => {
  const islands = promotedBody(
    content,
    offset === 65_535 || offset === -1 ? 60 : offset
  ).islands;
  if (islands.length === 1) {
    return islands[0]!;
  }
  const nearest = nearestIsland(
    {
      arithmetic: content.arithmetic,
      grid: { cellUnits: 65_536 },
      islands: islands.map(island => ({
        boxes: [],
        coastline: { edges: [], vertices: [] },
        island,
        origin: { x: island.origin[0], z: island.origin[1] }
      }))
    },
    { x: position.x, y: 0, z: position.z }
  );
  return nearest!.island;
};

/// The workspace group bound at an eye position `[x, y, z]` on a Body.
export const activeGroup = (
  content: TourcraftContent,
  offset: number,
  eye: readonly [number, number, number] | readonly number[]
): number => activeIsland(content, offset, { x: eye[0]!, z: eye[2]! }).group;

/// A Body's name as the promotion records it (`ERIS`, `METIS`, `TOLOSA`).
export const bodyName = (content: TourcraftContent, offset: number): string =>
  promotedBody(content, offset).name;
