import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, test } from 'bun:test';

import { readDionContent } from '../src/dion/content.ts';
import { readDionLogoPng } from '../src/dion/logoPng.ts';
import { sha256 } from '../src/hash/index.ts';
import {
  dionContent,
  dionLogo,
  dionPayload,
  dionPresentationDocument,
  edited
} from './dion-documents.ts';

/// The centre box's logo is served as a 4-bit indexed PNG that `panel.json` pins (#701).

const pinned = (
  JSON.parse(
    readFileSync(
      new URL('../../payload/dion/panel.json', import.meta.url),
      'utf8'
    )
  ) as { centre: { logo: { pixels: string[] } } }
).centre.logo.pixels;

const served = dionPayload().get('panel')!;
const image = (
  served.value as {
    centre: { logo: { image: { markSha256: string; sha256: string } } };
  }
).centre.logo.image;

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

const chunk = (kind: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(
    [...kind].map(c => c.charCodeAt(0)),
    4
  );
  out.set(data, 8);
  let crc = 0xff_ff_ff_ff;
  for (const byte of out.subarray(4, 8 + data.length)) {
    crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  view.setUint32(8 + data.length, (crc ^ 0xff_ff_ff_ff) >>> 0);
  return out;
};

/// A 64 by 32 4-bit indexed PNG from raw scanlines (filter byte first in each row).
const png = (raw: Uint8Array): Uint8Array => {
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, 64);
  new DataView(header.buffer).setUint32(4, 32);
  header.set([4, 3, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', new Uint8Array(48)),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array())
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};

const scanlines = (rows: readonly string[], filter = 0): Uint8Array =>
  Uint8Array.from(
    rows.flatMap(row => [
      filter,
      ...row.match(/../g)!.map(pair => Number.parseInt(pair, 16))
    ])
  );

/// The PNG `bytes`, with `panel.json` re-pinned to its file hash so only the later checks
/// can refuse it.
const repinned = async (bytes: Uint8Array) => {
  const payload = dionPayload();
  payload.set(
    'panel',
    edited(served, { 'centre.logo.image.sha256': await sha256(bytes) })
  );
  return readDionContent(payload, dionPresentationDocument(), {
    bytes,
    path: '/payload/dion/tourcraft/logo.png'
  });
};

describe('the panel logo PNG', () => {
  test('reads back as the logo the pinned D1 panel holds', async () => {
    const { panel } = await dionContent();
    expect(
      panel.centre.logo.pixels.map(row =>
        [...row].map(i => i.toString(16)).join('')
      )
    ).toEqual(pinned);
  });

  test('is a 4-bit PNG well under the hex rows it replaces', () => {
    const { bytes } = dionLogo();
    expect(bytes.length).toBeLessThan(1024);
    expect(JSON.stringify(pinned).length).toBeGreaterThan(2048);
  });

  test('refuses a PNG whose bytes are not the file panel.json hashes', async () => {
    const { bytes, path } = dionLogo();
    const altered = bytes.slice();
    altered.set([altered.at(-13)! ^ 1], altered.length - 13);
    await expect(
      readDionContent(dionPayload(), dionPresentationDocument(), {
        bytes: altered,
        path
      })
    ).rejects.toThrow(`${path} is not the PNG panel.json hashes`);
  });

  test('refuses a re-encoded PNG whose indices are not the logo', async () => {
    const changed = [...pinned];
    changed[0] = `1${changed[0]!.slice(1)}`;
    await expect(repinned(png(scanlines(changed)))).rejects.toThrow(
      'is not the logo panel.json hashes'
    );
  });

  test('admits a re-encoding of the same indices', async () => {
    const content = await repinned(png(scanlines(pinned)));
    expect(content.panel.centre.logo.pixels).toHaveLength(32);
  });

  test('refuses filtered rows, another depth and a file that is not a PNG', async () => {
    await expect(repinned(png(scanlines(pinned, 1)))).rejects.toThrow(
      'filters row 0'
    );
    const eightBit = png(scanlines(pinned));
    eightBit[8 + 8 + 8] = 8;
    await expect(
      readDionLogoPng(
        { ...image, sha256: await sha256(eightBit) },
        eightBit,
        'logo.png'
      )
    ).rejects.toThrow('is not a 64 by 32 4-bit indexed PNG');
    const text = new TextEncoder().encode('not a png');
    await expect(
      readDionLogoPng(
        { ...image, sha256: await sha256(text) },
        text,
        'logo.png'
      )
    ).rejects.toThrow('logo.png is not a PNG');
  });

  test('refuses a panel that names another file', async () => {
    const payload = dionPayload();
    payload.set(
      'panel',
      edited(served, { 'centre.logo.image.file': 'title.png' })
    );
    await expect(
      readDionContent(payload, dionPresentationDocument(), dionLogo())
    ).rejects.toThrow("centre.logo.image.file is not 'logo.png'");
  });
});
