import type { Page } from '@playwright/test';

import type { Craft } from '../../src/catalogue/data.ts';

/// The parts of the Damocles Catalogue the harness reads, fetched once per page. The file is
/// several megabytes and Playwright's request context keeps every response body, so each helper
/// fetching its own copy grew a chapter by that much per walk.

export interface CatalogueInstance {
  readonly id: string;
  readonly location: { readonly position: readonly number[] } | null;
  readonly model: string;
  readonly placement: { readonly position: readonly number[] } | null;
}

/// One Body's entry in the System table the craft pass scans in space: its centre in System
/// units, which a space crossing steers at.
export interface CatalogueBody {
  readonly extent: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface HarnessCatalogue {
  readonly craft: {
    readonly bodies: { readonly entries: readonly CatalogueBody[] };
    readonly constants: Pick<Craft['constants'], 'arrivalGap'>;
  } | null;
  readonly instances: readonly CatalogueInstance[];
  readonly islands: readonly {
    readonly areaName: string | null;
    readonly id: string;
  }[];
}

const cache = new WeakMap<Page, Promise<HarnessCatalogue>>();

export const catalogue = (page: Page): Promise<HarnessCatalogue> => {
  let loaded = cache.get(page);
  if (loaded === undefined) {
    loaded = page.request
      .get('/payload/damocles/catalogue.json')
      .then(response => response.json() as Promise<HarnessCatalogue>);
    cache.set(page, loaded);
  }
  return loaded;
};

export const instance = async (
  page: Page,
  id: string
): Promise<CatalogueInstance | undefined> =>
  (await catalogue(page)).instances.find(item => item.id === id);

/// A Body's System entry by its Catalogue id, `body-<index>`; undefined for any other spelling.
export const systemBody = async (
  page: Page,
  bodyId: string
): Promise<CatalogueBody | undefined> => {
  const index = /^body-(\d+)$/.exec(bodyId)?.[1];
  return index === undefined
    ? undefined
    : (await catalogue(page)).craft?.bodies.entries[Number(index)];
};

/// Every Body's System entry, by its Catalogue id.
export const systemBodies = async (
  page: Page
): Promise<(CatalogueBody & { readonly id: string })[]> =>
  ((await catalogue(page)).craft?.bodies.entries ?? []).map((entry, index) => ({
    ...entry,
    id: `body-${index}`
  }));

/// How close, in System units, the craft must come to a Body's centre for the range scan to
/// raise its Body Landing (`$052FDA`, docs/research/damocles-space-flight.md): the range's
/// exponent word must fall `arrivalGap` short of the extent's. A distance's exponent is the
/// index of its highest set bit, so a landing needs an exponent below the extent's plus the
/// gap: a distance strictly below 2^(extent exponent + gap). DION's is 1,024, LACHESIS's 512.
export const bodyLandingDistance = async (
  page: Page,
  body: CatalogueBody
): Promise<number> => {
  const gap = (await catalogue(page)).craft?.constants.arrivalGap.operand ?? 0;
  return 2 ** ((body.extent >>> 16) + gap);
};
