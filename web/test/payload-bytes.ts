import { readFileSync } from 'node:fs';

/// A binary payload file read from disk, as the dev server serves it: the bytes fetcher a
/// Title's `load` takes alongside its document fetcher (#701).
export const payloadBytes = async (path: string): Promise<Uint8Array> =>
  new Uint8Array(readFileSync(new URL(`../..${path}`, import.meta.url)));
