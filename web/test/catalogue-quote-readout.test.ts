import { expect, it } from 'bun:test';

import {
  QUOTE_READOUT_CHARACTERS,
  parseCatalogue
} from '../src/catalogue/data.ts';
import { loadCatalogue, readRawCatalogue } from './fixtures/catalogue.ts';

/// The Quote Readout (#1027): the `<$8A>` record on structure slot 82, the trading structure,
/// and its nine aliases.
const TRADING_STRUCTURES = [
  'structure-015eea',
  'structure-01d550',
  'structure-01db7e',
  'structure-01db90',
  'structure-01dba2',
  'structure-01dbb4',
  'structure-01de96',
  'structure-01dea8',
  'structure-01deba',
  'structure-01decc'
];

it('publishes the Quote Readout on the trading structure and every alias of it', async () => {
  const data = await loadCatalogue();
  const carrying = data.models
    .filter(model => model.structureSelection?.quoteReadouts !== undefined)
    .map(model => model.id)
    .sort();
  expect(carrying).toEqual(TRADING_STRUCTURES);
  const [readout] = data.models.find(model => model.id === 'structure-015eea')!
    .structureSelection!.quoteReadouts!;
  expect(readout).toMatchObject({
    advance: 36,
    anchor: [2450, 160, 1770],
    colour: '#882222',
    face: { index: 27, kind: 'face' },
    font: 0,
    plane: 0,
    scale: [12, 15]
  });
  expect(Object.keys(data.quoteReadoutGlyphs)).toEqual(['0']);
  expect(Object.keys(data.quoteReadoutGlyphs['0']!).sort()).toEqual(
    [...QUOTE_READOUT_CHARACTERS].sort()
  );
});

it('refuses a Quote Readout whose font carries no glyphs', async () => {
  const raw = await readRawCatalogue();
  expect(() => parseCatalogue({ ...raw, quoteReadoutGlyphs: {} })).toThrow(
    'quote readout font 0 has no glyphs'
  );
});

it('names the Quote Readout when its placement is malformed', async () => {
  const raw = await readRawCatalogue();
  const models = raw.models.map(value => {
    const model = value as { id: string; structureSelection?: object };
    if (model.id !== 'structure-015eea') {
      return model;
    }
    const selection = model.structureSelection as {
      quoteReadouts: Record<string, unknown>[];
    };
    return {
      ...model,
      structureSelection: {
        ...selection,
        quoteReadouts: [{ ...selection.quoteReadouts[0], plane: 64 }]
      }
    };
  });
  expect(() => parseCatalogue({ ...raw, models })).toThrow(
    'invalid quote readout plane'
  );
});
