import { sha256 } from '../hash/index.ts';

/// `payload/dion/tourcraft/logo.png`: the centre box's logo, 64 by 32 panel palette
/// indices as a 4-bit indexed PNG (#701), written by `m3lab/panel.py` `logo_png`.
///
/// The panel draws these indices into its indexed screen and recolours 4 and 1 by card
/// state, so a canvas decode, which returns RGB, cannot stand in for this reader. It reads
/// only what the exporter writes: one IHDR of 64 by 32 at 4-bit indexed, IDAT inflated as
/// zlib, every row filter 0.

export const DION_LOGO_IMAGE = 'logo.png';
const WIDTH = 64;
const HEIGHT = 32;
const SPAN = WIDTH / 2;
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/// What `panel.json` says the logo PNG is. It pins the decoded indices, not the file: this
/// reader turns any PNG to the same indices however it was compressed, and compressed bytes
/// depend on the zlib build, which must not reach the content identity.
export interface DionLogoImage {
  /// SHA-256 of the logo's indices, four bits a pixel, high nibble first, rows in order.
  readonly markSha256: string;
}

const inflate = async (data: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(
    await new Response(
      new Blob([data as Uint8Array<ArrayBuffer>])
        .stream()
        .pipeThrough(new DecompressionStream('deflate'))
    ).arrayBuffer()
  );

const ascii = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

/// The logo's packed indices: four bits a pixel, high nibble first, 32 bytes a row.
const packed = async (png: Uint8Array): Promise<Uint8Array> => {
  if (SIGNATURE.some((byte, at) => png[at] !== byte)) {
    throw new Error('is not a PNG');
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const idat: Uint8Array[] = [];
  let header: Uint8Array | undefined;
  for (let at = 8; at < png.length;) {
    if (at + 12 > png.length) {
      throw new Error('ends inside a chunk');
    }
    const length = view.getUint32(at);
    const kind = ascii(png.subarray(at + 4, at + 8));
    const body = png.subarray(at + 8, at + 8 + length);
    if (body.length !== length) {
      throw new Error(`ends inside its ${kind} chunk`);
    }
    if (kind === 'IHDR') {
      header ??= body;
    } else if (kind === 'IDAT') {
      idat.push(body);
    }
    at += 12 + length;
  }
  const expected = [0, 0, 0, WIDTH, 0, 0, 0, HEIGHT, 4, 3, 0, 0, 0];
  if (
    header?.length !== expected.length ||
    expected.some((byte, at) => header[at] !== byte)
  ) {
    throw new Error(`is not a ${WIDTH} by ${HEIGHT} 4-bit indexed PNG`);
  }
  const compressed = new Uint8Array(idat.reduce((n, b) => n + b.length, 0));
  idat.reduce((at, b) => (compressed.set(b, at), at + b.length), 0);
  const raw = await inflate(compressed);
  if (raw.length !== HEIGHT * (SPAN + 1)) {
    throw new Error(`does not inflate to ${HEIGHT} rows`);
  }
  const mark = new Uint8Array(HEIGHT * SPAN);
  for (let y = 0; y < HEIGHT; y++) {
    const at = y * (SPAN + 1);
    if (raw[at] !== 0) {
      throw new Error(`filters row ${y}`);
    }
    mark.set(raw.subarray(at + 1, at + 1 + SPAN), y * SPAN);
  }
  return mark;
};

/// Read the logo PNG to rows of palette indices, refusing any file whose decoded indices
/// are not the ones `panel.json` pins.
export const readDionLogoPng = async (
  image: DionLogoImage,
  png: Uint8Array,
  where: string
): Promise<Uint8Array[]> => {
  let mark: Uint8Array;
  try {
    mark = await packed(png);
  } catch (error) {
    throw new Error(
      `${where} ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if ((await sha256(mark)) !== image.markSha256) {
    throw new Error(`${where} is not the logo panel.json hashes`);
  }
  return Array.from({ length: HEIGHT }, (_, y) => {
    const row = new Uint8Array(WIDTH);
    for (let x = 0; x < WIDTH; x++) {
      const byte = mark[y * SPAN + (x >> 1)]!;
      row[x] = x & 1 ? byte & 0x0f : byte >> 4;
    }
    return row;
  });
};
