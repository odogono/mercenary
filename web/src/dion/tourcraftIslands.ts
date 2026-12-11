import {
  keepsIsland,
  nearestIsland,
  type CoastSurface
} from '../coast/islands.ts';
import type { DionCoastIsland } from './frame.ts';
import { int, list, pair, record } from './read.ts';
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

const box = (v: unknown) => {
  const r = record(v, 'island.box');
  return { x: pair(r['x'], 'island.box.x'), z: pair(r['z'], 'island.box.z') };
};

/// A Body's coast: every island record, at its Body Coordinate origin as `nearestIsland` and
/// the Enhanced scene measure it against the absolute eye, with its land colour. The first box
/// is the record's extent box, the four words before the pointer `$6F52` holds, which the
/// keep test `$571F4..$57202` reads.
export const bodyCoast = (
  content: TourcraftContent,
  offset: number
): CoastSurface<DionCoastIsland> => ({
  arithmetic: content.arithmetic,
  grid: { cellUnits: 65_536 },
  islands: promotedBody(content, offset).islands.map(i => {
    const v = content.geometry.get(i.geometry)!.variants['base']!;

    return {
      boxes: [
        box(v['outer']),
        box(v['core']),
        ...list(v['sea'], 'island.sea').map(box)
      ],
      coastline: {
        edges: list(v['edges'], 'island.edges').map(v => {
          const e = record(v, 'island.edge');
          return (
            (int(e['to'], 'edge.to') << 8) | (int(e['from'], 'edge.from') * 4)
          );
        }),
        vertices: list(v['vertices'], 'island.vertices').map(v =>
          pair(v, 'island.vertex')
        )
      },
      id: i.id,
      landColour: i.landColour,
      origin: { x: i.origin[0], z: i.origin[1] }
    };
  })
});

const coasts = new WeakMap<
  TourcraftContent,
  Map<number, CoastSurface<DionCoastIsland>>
>();

/// `bodyCoast`, built once per content and Body: the selection step runs every craft pass.
const cachedCoast = (
  content: TourcraftContent,
  offset: number
): CoastSurface<DionCoastIsland> => {
  let byBody = coasts.get(content);
  if (byBody === undefined) {
    byBody = new Map();
    coasts.set(content, byBody);
  }
  let coast = byBody.get(offset);
  if (coast === undefined) {
    coast = bodyCoast(content, offset);
    byBody.set(offset, coast);
  }
  return coast;
};

/// The Body a location binds: space (65535) and no Body (−1) keep METIS's workspace, as the
/// opening binds it.
const boundBody = (offset: number): number =>
  offset === 65_535 || offset === -1 ? 60 : offset;

/// The island nearest a raw-unit position on a Body, measured on the wrapping surface as
/// Damocles measures it (`nearestIsland`, docs/research/damocles-island-census.md).
/// Mercenary III's island list and nearest-island walk `$57544` are Damocles's, relocated
/// (docs/research/dion-surface-recovery.md), so this is the same rule, squared through
/// Mercenary III's own antilog table. It answers which island owns a fixed placement, and is
/// the search Body entry (`$5A1F0`) runs; the player's own island is the Selected Island
/// (`selectPromotedIsland`). A Body of one island always answers that island.
export const nearestPromotedIsland = (
  content: TourcraftContent,
  offset: number,
  position: { readonly x: number; readonly z: number }
): PromotedIsland => {
  const islands = promotedBody(content, boundBody(offset)).islands;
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

/// The workspace group of the island nearest an eye position `[x, y, z]` on a Body.
export const nearestGroup = (
  content: TourcraftContent,
  offset: number,
  eye: readonly [number, number, number] | readonly number[]
): number =>
  nearestPromotedIsland(content, offset, { x: eye[0]!, z: eye[2]! }).group;

/// The Selected Island Body entry (`$5A1F0`) picks at an eye position: the nearest, or none
/// in space.
export const entryIsland = (
  content: TourcraftContent,
  location: number,
  eye: readonly [number, number, number] | readonly number[]
): string | null =>
  location === 65_535
    ? null
    : nearestPromotedIsland(content, location, { x: eye[0]!, z: eye[2]! }).id;

/// The island a Selected Island id names on a Body, if it lies there.
export const promotedIsland = (
  content: TourcraftContent,
  offset: number,
  id: string | null
): PromotedIsland | undefined =>
  id === null
    ? undefined
    : promotedBody(content, boundBody(offset)).islands.find(i => i.id === id);

/// The Selected Island as a player-facing question reads it (#1291): the island `held` names,
/// or with none held, as just after Body entry, the nearest.
export const heldPromotedIsland = (
  content: TourcraftContent,
  offset: number,
  position: { readonly x: number; readonly z: number },
  held: string | null
): PromotedIsland =>
  promotedIsland(content, offset, held) ??
  nearestPromotedIsland(content, offset, position);

/// `$571A8`'s keep test (#1291): whether the island `held` names stays selected at a position,
/// because the island-local cell lies in its extent box (`$571F4..$57202`). Otherwise the
/// classifier searches for the nearest (`$57544`). Mercenary III's classifier is Damocles's
/// `$0560F2`, relocated, and its keep test matches instruction for instruction (ADR 0100), so
/// this is the shared `keepsIsland`.
export const keepsPromotedIsland = (
  content: TourcraftContent,
  offset: number,
  position: { readonly x: number; readonly z: number },
  held: string | null
): boolean => {
  const coast = cachedCoast(content, boundBody(offset));
  const island = coast.islands.find(i => i.id === held);
  return (
    island !== undefined &&
    keepsIsland(coast, { x: position.x, y: 0, z: position.z }, island)
  );
};

/// `$571A8`'s selection step: the island `held` names while `keepsPromotedIsland`, and
/// otherwise the nearest.
export const selectPromotedIsland = (
  content: TourcraftContent,
  offset: number,
  position: { readonly x: number; readonly z: number },
  held: string | null
): PromotedIsland =>
  keepsPromotedIsland(content, offset, position, held)
    ? promotedIsland(content, offset, held)!
    : nearestPromotedIsland(content, offset, position);

/// A Body's name as the promotion records it (`ERIS`, `METIS`, `TOLOSA`).
export const bodyName = (content: TourcraftContent, offset: number): string =>
  promotedBody(content, offset).name;
