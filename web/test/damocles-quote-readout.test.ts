import { expect, test } from 'bun:test';

import type {
  FloorLabelGlyph,
  Mesh,
  QuoteReadout,
  StructureSelection
} from '../src/catalogue/data.ts';
import { quoteReadoutText } from '../src/damocles/tradingPost.ts';
import type { ErisPlacement } from '../src/damocles/world.ts';
import { quoteReadoutOf } from '../src/enhanced/frame.ts';
import type { EnhancedSurface } from '../src/enhanced/scene.ts';
import {
  quoteReadoutMesh,
  structureMeshes
} from '../src/structure/selection.ts';
import { ERIS_BODY } from './damocles-pose.ts';

/// The Quote Readout (#1027, docs/research/damocles-structure-wall-text.md#the-quote-readout):
/// `$04E0BC`-`$04E130` prints the Quote at `$CD19`, and token `$8A` draws it as wall text.

test('prints the Quote as the original formats it at $CD19', () => {
  // `damocles.key-west` holds the FRIDGE's 616.50 at Snow Island.
  expect(quoteReadoutText(61_650)).toBe('        616-50');
  expect(quoteReadoutText(0)).toBe('          0-00');
  expect(quoteReadoutText(1)).toBe('          0-01');
  expect(quoteReadoutText(99)).toBe('          0-99');
  // The checkpoint amounts: the HI-FI at MEGA TRADING, and GOLD sold at Chaldea and re-quoted.
  expect(quoteReadoutText(4_000_000)).toBe('     40 000-00');
  expect(quoteReadoutText(4_500_000)).toBe('     45 000-00');
  expect(quoteReadoutText(7_500_000)).toBe('     75 000-00');
  // The thousands separators are always spaces, even between printed digits.
  expect(quoteReadoutText(123_456_789)).toBe('  1 234 567-89');
  // NOVABOMB at MENTOR `$35`'s Buy Rate 142, the largest Quote authored data reaches.
  expect(quoteReadoutText(32_000_000 * 142)).toBe(' 45 440 000-00');
  for (const quote of [0, 1, 61_650, 4_544_000_000]) {
    expect(quoteReadoutText(quote)).toHaveLength(14);
  }
});

// Two stroked glyphs one unit wide, and a space with no points.
const glyphs: Record<string, FloorLabelGlyph> = {
  ' ': { lines: [], points: [] },
  '-': {
    lines: [[0, 1]],
    points: [
      [0, 1],
      [2, 1]
    ]
  },
  '1': {
    lines: [[0, 1]],
    points: [
      [1, 0],
      [1, 2]
    ]
  }
};

const readout: QuoteReadout = {
  advance: 36,
  anchor: [100, 160, 50],
  colour: '#882222',
  face: { index: 0, kind: 'face' },
  font: 0,
  plane: 0,
  scale: [12, 15],
  sourceColour: 0x04_11
};

test('places each character one advance further along the text', () => {
  const mesh = quoteReadoutMesh(readout, glyphs, '1 -');
  expect(mesh.wallTextPlane).toBe(0);
  expect(mesh.vertices).toEqual([
    [112, 160, 50],
    [112, 190, 50],
    [172, 175, 50],
    [196, 175, 50]
  ]);
  expect(mesh.lines.map(line => line.vertices)).toEqual([
    [0, 1],
    [2, 3]
  ]);
  expect(new Set(mesh.lines.map(line => line.colour))).toEqual(
    new Set(['#882222'])
  );
  // The same text keeps its mesh, so the frame's triangulation cache hits.
  expect(quoteReadoutMesh(readout, glyphs, '1 -')).toBe(mesh);
  expect(quoteReadoutMesh(readout, glyphs, '- 1')).not.toBe(mesh);
});

test('lays a ZY-plane readout along Z', () => {
  const mesh = quoteReadoutMesh({ ...readout, plane: 128 }, glyphs, ' 1');
  expect(mesh.vertices).toEqual([
    [100, 160, 98],
    [100, 190, 98]
  ]);
});

const wall: Mesh = {
  faces: [
    { colour: '#000000', sourceColour: 0, sourceIndex: 0, vertices: [0, 1, 2] },
    { colour: '#ffffff', sourceColour: 0, sourceIndex: 1, vertices: [0, 1, 2] }
  ],
  lines: [],
  vertices: [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0]
  ]
};
const structure: StructureSelection = {
  attachments: [],
  detailModel: 'detail',
  detailVariant: 'record',
  plan: wall,
  quoteReadouts: [readout],
  regions: [
    {
      bounds: [
        [-32_768, 32_767],
        [-32_768, 32_767]
      ],
      flags: 0,
      gate: 'none',
      queue: [
        { index: 0, kind: 'face' },
        { index: 1, kind: 'face' }
      ]
    },
    {
      bounds: [
        [-32_768, 32_767],
        [-32_768, 32_767]
      ],
      flags: 0,
      gate: 'none',
      queue: [{ index: 1, kind: 'face' }]
    }
  ],
  scale: [1, 1]
};
const placement: ErisPlacement = {
  faceCount: 2,
  heading: 0,
  id: 'post',
  keyBase: null,
  kind: 'object',
  mesh: undefined,
  modelId: 'model',
  name: 'POST',
  position: { x: 32_768, y: 0, z: 32_768 },
  selection: {
    boxes: { supports: [], walls: [] },
    detail: { faces: [], lines: [], vertices: [] },
    extent: null,
    groups: [
      { boxes: [], default: [] },
      { boxes: [], default: [] }
    ],
    structure
  },
  status: 'decoded'
};
const pose = {
  body: ERIS_BODY,
  heading: 0,
  pitch: 0,
  position: { x: 32_768, y: 10, z: 32_768 }
};
const surface = {
  quoteReadoutGlyphs: { '0': glyphs }
} as unknown as EnhancedSurface;

test('draws the readout straight after the face it rides on, in any region that queues it', () => {
  const text = quoteReadoutOf(surface, '1');
  const inRoom = structureMeshes(
    placement,
    pose,
    false,
    undefined,
    0,
    undefined,
    undefined,
    'onFoot',
    text
  );
  expect(inRoom.map(mesh => mesh.wallTextPlane)).toEqual([
    undefined,
    0,
    undefined
  ]);
  // A region that does not queue the readout's face draws no readout.
  const elsewhere = structureMeshes(
    placement,
    pose,
    false,
    undefined,
    1,
    undefined,
    undefined,
    'onFoot',
    text
  );
  expect(elsewhere.map(mesh => mesh.wallTextPlane)).toEqual([undefined]);
  // Without a Quote the frame prints nothing.
  expect(
    structureMeshes(placement, pose, false, undefined, 0).map(
      mesh => mesh.wallTextPlane
    )
  ).toEqual([undefined, undefined]);
  // Nor in a font the Catalogue carries no glyphs for.
  expect(
    structureMeshes(
      placement,
      pose,
      false,
      undefined,
      0,
      undefined,
      undefined,
      'onFoot',
      quoteReadoutOf({} as EnhancedSurface, '1')
    ).map(mesh => mesh.wallTextPlane)
  ).toEqual([undefined, undefined]);
});

test('draws the readout with the whole structure', () => {
  const whole = structureMeshes(
    placement,
    pose,
    false,
    undefined,
    0,
    undefined,
    undefined,
    'whole',
    quoteReadoutOf(surface, '1')
  );
  expect(whole.filter(mesh => mesh.wallTextPlane === 0)).toHaveLength(1);
});
