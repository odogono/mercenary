import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { record } from '../src/dion/read.ts';
import {
  TOURCRAFT_MANIFEST,
  loadTourcraftContent,
  tourcraftContentIdentity
} from '../src/dion/tourcraftContent.ts';
import { payloadResponse } from '../src/server/payload.ts';
import type { PayloadDocument } from '../src/shell/title.ts';
import { payloadBytes } from './payload-bytes.ts';

const root = resolve(import.meta.dir, '../..');
const documents = (): Map<string, PayloadDocument> => {
  const read = (path: string): PayloadDocument => {
    const text = readFileSync(resolve(root, `.${path}`), 'utf8');
    return { text, value: JSON.parse(text) };
  };
  const manifest = read(TOURCRAFT_MANIFEST);
  const paths = (
    manifest.value as { playableDocuments: { path: string }[] }
  ).playableDocuments.map(d => d.path);
  return new Map([TOURCRAFT_MANIFEST, ...paths].map(p => [p, read(p)]));
};
const load = (docs: Map<string, PayloadDocument>) =>
  loadTourcraftContent(async path => {
    if (path.includes('/catalogue/')) {
      throw new Error('runtime Catalogue read');
    }
    const doc = docs.get(path);
    if (!doc) {
      throw new Error(`${path}: not served`);
    }
    return doc;
  }, payloadBytes);
interface TestDocument {
  geometry: { record: string };
  kind: string;
  playableDocuments: { path: string; sha256: string }[];
  programSha256: string;
  schemaVersion: number;
  sources: Record<string, { ramSha256: string }>;
  title: string;
}
const replace = (
  docs: Map<string, PayloadDocument>,
  path: string,
  mutate: (v: TestDocument) => void
) => {
  const value = structuredClone(docs.get(path)!.value) as TestDocument;
  mutate(value);
  docs.set(path, { text: JSON.stringify(value), value });
};

describe('bounded TOURCRAFT content admission', () => {
  test('admits all dependencies without any Catalogue reads', async () => {
    const content = await load(documents());
    expect(content.geometry.size).toBe(499);
    expect(content.promotion.placements).toHaveLength(793);
    expect(content.promotion.surfaceCells).toHaveLength(11_008);
    expect(content.gameplay.initial.source).toBe('gameplay-opening');
    expect(content.system.bodies).toHaveLength(31);
    expect(content.system.drawLists.get(16)).toEqual([0, 29, 7, 6, 5]);
    expect(content.system.drawLists.get(24)).toEqual([0, 29, 7, 5, 4]);
    expect(content.system.drawLists.get(32)).toEqual([0, 29, 9, 10]);
    expect(content.system.drawLists.get(68)).toEqual([0, 29, 18]);
    expect(content.system.drawLists.get(72)).toEqual([0, 29, 17]);
    expect(content.system.drawLists.get(76)).toEqual([0, 29, 20, 21]);
    expect(content.system.drawLists.get(88)).toEqual([0, 29, 23, 24, 25, 26]);
    expect(content.system.drawLists.get(92)).toEqual([0, 29, 22, 24, 25, 26]);
    expect(content.system.drawLists.get(96)).toEqual([0, 29, 22, 23, 25, 26]);
    expect(content.system.drawLists.get(112)).toEqual([0, 29, 27]);
    expect(content.locationTriggers.get(2)).toEqual([
      { cell: 0xef, floor: 1, region: 0, script: 156 },
      { cell: 0xef, floor: 9, region: 0, script: 114 },
      { cell: 0x70, floor: 0, region: 0, script: 152 },
      { cell: 0xb1, floor: 0, region: 7, script: 151 },
      { cell: 0xab, floor: 0, region: 255, script: 142 },
      { cell: 0x9d, floor: 0, region: 255, script: 142 }
    ]);
    expect(content.locationTriggers.get(27)).toEqual([]);
    expect(content.locationTriggers.get(28)).toEqual([
      { cell: 0x44, floor: 0, region: 255, script: 143 }
    ]);
    expect(content.locationTriggers.get(7)).toEqual([
      { cell: 0x39, floor: 0, region: 255, script: 137 }
    ]);
    expect(content.locationTriggers.get(14)).toEqual([
      { cell: 0x88, floor: 0, region: 255, script: 137 }
    ]);
    expect(content.locationTriggers.get(15)).toEqual([
      { cell: 0x86, floor: 0, region: 0, script: 132 },
      { cell: 0x66, floor: 0, region: 7, script: 151 },
      { cell: 0x95, floor: 0, region: 255, script: 137 },
      { cell: 0x59, floor: 0, region: 255, script: 137 },
      { cell: 0x77, floor: 0, region: 255, script: 137 }
    ]);
    expect(content.locationTriggers.get(50)).toEqual([
      { cell: 1, floor: 0, region: 0, script: 140 }
    ]);
    expect(content.contentSha256).toMatch(/^[\da-f]{64}$/);
    expect(content.legacy.world.cells).toHaveLength(15);
    expect(content.legacy.world.roads).toBeUndefined();
    const services = content.islandServices;
    expect([...services.groups.keys()]).toEqual([
      0, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24,
      26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 50, 51, 52,
      53, 54, 55, 56
    ]);
    expect([...services.groups.values()].map(g => g.buses.length)).toEqual([
      0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 12, 2, 4, 0, 0, 0, 0, 1, 1,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0
    ]);
    expect([...services.groups.values()].map(g => g.passengers.length)).toEqual(
      [
        0, 2, 1, 0, 2, 0, 1, 1, 0, 0, 0, 0, 4, 0, 1, 2, 1, 1, 0, 1, 0, 0, 1, 1,
        0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
      ]
    );
    // METIS MOONBASE (3) lists its free taxi in slot 16 on the reviewed 26-point route, and
    // places the TOURCRAFT (13) at the spaceport (#1263; payload/dion/service.json).
    const metis = services.groups.get(3)!;
    expect(
      metis.taxis.map(t => [t.slot, t.rate, t.metadata, t.fare, t.route.length])
    ).toEqual([[16, -1024, 0x25_28_02_0e, 0, 26]]);
    expect(metis.buses).toEqual([]);
    expect(metis.passengers.map(p => [p.slot, p.cell])).toEqual([[13, 2]]);
    // DION's BIRMINGHAM ISLAND (2) holds 2 passenger rows and 9 buses; DION NORTH (27) and
    // DION EAST (28) each hold 1 passenger row and 1 bus (#1162;
    // docs/research/mercenary-iii-dion-body-landing.md).
    const birmingham = services.groups.get(2)!;
    expect(birmingham.buses).toHaveLength(9);
    expect(birmingham.taxis).toEqual([]);
    expect(birmingham.passengers).toHaveLength(2);
    const dionNorth = services.groups.get(27)!;
    expect(dionNorth.buses).toHaveLength(1);
    expect(dionNorth.taxis).toEqual([]);
    expect(dionNorth.passengers).toHaveLength(1);
    const dionEast = services.groups.get(28)!;
    expect(dionEast.buses).toHaveLength(1);
    expect(dionEast.taxis).toEqual([]);
    expect(dionEast.passengers).toHaveLength(1);
    // GAEA's UR CITY (7) holds 1 passenger row; VULCAN ISLAND (14) holds no services;
    // CHALDEA METROPOLIS (15) holds 4 passenger rows and 10 taxis (#1153;
    // docs/research/mercenary-iii-gaea-body-landing.md).
    const urCity = services.groups.get(7)!;
    expect(urCity.buses).toEqual([]);
    expect(urCity.taxis).toEqual([]);
    expect(urCity.passengers).toHaveLength(1);
    const vulcan = services.groups.get(14)!;
    expect(vulcan.buses).toEqual([]);
    expect(vulcan.taxis).toEqual([]);
    expect(vulcan.passengers).toEqual([]);
    const chaldea = services.groups.get(15)!;
    expect(chaldea.buses).toEqual([]);
    expect(chaldea.taxis).toHaveLength(10);
    expect(chaldea.taxis.map(t => t.route.length)).toEqual([
      96, 96, 48, 48, 48, 48, 48, 48, 48, 48
    ]);
    expect(chaldea.passengers).toHaveLength(4);
    // CLOTHO NEW TOWN lists bus 16 on a 28-point loop (#1135;
    // docs/research/mercenary-iii-clotho-body-landing.md).
    const clotho = services.groups.get(50)!;
    expect(
      clotho.buses.map(b => [b.slot, b.rate, b.routeNumber, b.route.length])
    ).toEqual([[16, 512, 13_616, 28]]);
    expect(clotho.taxis).toEqual([]);
    expect(clotho.passengers).toEqual([]);
    // VESTA's Politburo City lists three taxis in slots 16 to 18, each on a 32-point loop
    // (#1085; docs/research/mercenary-iii-vesta-body-landing.md).
    const politburo = services.groups.get(5)!;
    expect(politburo.taxis.map(t => [t.slot, t.rate, t.fare])).toEqual([
      [16, -1024, 0x1_11_11],
      [17, -1024, 0x1_11_11],
      [18, -1024, 0x1_11_11]
    ]);
    expect(politburo.taxis.map(t => t.route.length)).toEqual([32, 32, 32]);
    // TOLOSA's ENTERPRISE BASE lists its free taxi in slot 16 (#1250, #1253).
    const tolosa = services.groups.get(23)!;
    expect(
      tolosa.taxis.map(t => [t.slot, t.metadata, t.fare, t.route.length])
    ).toEqual([[16, 0x28_02_12, 0, 14]]);
    expect(politburo.passengers.map(p => [p.slot, p.cell])).toEqual([
      [13, 4],
      [14, 55]
    ]);
    const expectedTaxis = new Map<number, number>([
      [3, 1],
      [5, 3],
      [8, 1],
      [15, 10],
      [23, 1],
      [24, 1]
    ]);
    expect(
      [...services.groups.values()].every(
        g => g.taxis.length === (expectedTaxis.get(g.group) ?? 0)
      )
    ).toBe(true);
    expect(services.groups.get(18)!.buses.map(b => b.route.length)).toEqual(
      Array.from({ length: 12 }, () => 38)
    );
    expect(services.heights.descent).toHaveLength(20);
    expect(services.heights.rise).toHaveLength(13);
  });

  test('uses the documented path/length golden encoding', async () => {
    expect(
      await tourcraftContentIdentity([
        { path: 'a', text: 'bc' },
        { path: 'd', text: 'e' }
      ])
    ).toBe('adfbc36f7a52dbc748b6832a1c449671d1513fe055dbd799cd15a265f91b9565');
  });

  test('rejects changed served bytes before admitting geometry', async () => {
    const docs = documents();
    replace(docs, '/payload/dion/tourcraft/geometry/model-03005c.json', v => {
      v.geometry.record = '$3005E';
    });
    await expect(load(docs)).rejects.toThrow('model-03005c.json.sha256');
  });

  test('requires every dependency even if a later view never draws it', async () => {
    const docs = documents();
    docs.delete('/payload/dion/tourcraft/geometry/model-038282.json');
    await expect(load(docs)).rejects.toThrow('model-038282.json');
  });

  test.each([
    [
      'foreign Title',
      (v: TestDocument) => {
        v.title = 'damocles';
      },
      'title'
    ],
    [
      'foreign program',
      (v: TestDocument) => {
        v.programSha256 = '0'.repeat(64);
      },
      'programSha256'
    ],
    [
      'foreign kind',
      (v: TestDocument) => {
        v.kind = 'dion-catalogue';
      },
      'kind'
    ],
    [
      'unknown schema',
      (v: TestDocument) => {
        v.schemaVersion = 2;
      },
      'schemaVersion'
    ],
    [
      'foreign capture',
      (v: TestDocument) => {
        v.sources['gameplay-opening']!.ramSha256 = '0'.repeat(64);
      },
      'ramSha256'
    ],
    [
      'path traversal',
      (v: TestDocument) => {
        v.playableDocuments[0]!.path =
          '/payload/dion/tourcraft/../catalogue/catalogue.json';
      },
      'path'
    ],
    [
      'duplicate document',
      (v: TestDocument) => {
        v.playableDocuments.push(v.playableDocuments[0]!);
      },
      'duplicate'
    ],
    [
      'missing dependency listing',
      (v: TestDocument) => {
        v.playableDocuments.splice(8, 1);
      },
      'playableDocuments'
    ],
    [
      'wrong order',
      (v: TestDocument) => {
        [v.playableDocuments[0], v.playableDocuments[1]] = [
          v.playableDocuments[1]!,
          v.playableDocuments[0]!
        ];
      },
      'order'
    ]
  ])(
    'rejects %s with document/field diagnostics',
    async (_name, mutate, field) => {
      const docs = documents();
      replace(docs, TOURCRAFT_MANIFEST, mutate);
      await expect(load(docs)).rejects.toThrow(field);
    }
  );
});

test('exported control header and OBSERVER records retain R6 original field order', async () => {
  const content = await load(documents());
  const flights = content.programmes['flights'] as Record<
    string,
    { header: unknown }
  >;
  expect(flights['$66D2A']!.header).toEqual({
    eyeY: 63,
    systemEye: [0x3_a9_80, 64, 0xb_18_a0],
    x: 0x09_e1_79_64,
    yaw: 0x1_fc,
    z: 0x04_2a_78_b2
  });
  // The return's header (#1254, docs/research/mercenary-iii-tolosa-onward-services.md).
  expect(flights['$66E4E']!.header).toEqual({
    eyeY: 63,
    systemEye: [1_666_000, 64, 1_817_600],
    x: 0x0a_b2_95_55,
    yaw: 0xfd_7a,
    z: 0x06_23_89_eb
  });
  const encounter = content.programmes['encounter'] as {
    trajectories: { records: unknown[] }[];
  };
  expect(encounter.trajectories[0]!.records[0]).toEqual({
    count: 14,
    shift: 4,
    x: 500,
    y: 4500,
    z: 500
  });
});

const repin = (
  docs: Map<string, PayloadDocument>,
  path: string,
  mutate: (v: Record<string, unknown>) => void
) => {
  const value = structuredClone(record(docs.get(path)!.value, 'test document'));
  mutate(value);
  const text = JSON.stringify(value);
  docs.set(path, { text, value });
  replace(docs, TOURCRAFT_MANIFEST, manifest => {
    manifest.playableDocuments.find(d => d.path === path)!.sha256 = createHash(
      'sha256'
    )
      .update(text)
      .digest('hex');
  });
};
test('selected served text changes the admitted identity, independent of transport parsed values', async () => {
  const docs = documents();
  const before = await load(docs);
  const path = '/payload/dion/tourcraft/presentation/system.json';
  const text = docs.get(path)!.text + '\n';
  docs.set(path, { text, value: { title: 'foreign transport cache' } });
  replace(docs, TOURCRAFT_MANIFEST, m => {
    m.playableDocuments.find(d => d.path === path)!.sha256 = createHash(
      'sha256'
    )
      .update(text)
      .digest('hex');
  });
  expect((await load(docs)).contentSha256).not.toBe(before.contentSha256);
});

test.each([
  [
    'wrong template binding',
    'gameplay',
    (v: Record<string, unknown>) => {
      record(v['modelBindings'], 'bindings')['309'] = 'model-03005c';
    },
    'modelBindings.309'
  ],
  [
    'invalid beacon gate',
    'gameplay',
    (v: Record<string, unknown>) => {
      record(record(v['initial'], 'initial')['beaconGates'], 'gates')['4'] =
        'false';
    },
    'beaconGates.4'
  ],
  [
    'missing required beacon binding',
    'gameplay',
    (v: Record<string, unknown>) => {
      delete record(v['modelBindings'], 'bindings')['165'];
    },
    'modelBindings.165'
  ],
  [
    'wrong required beacon binding',
    'gameplay',
    (v: Record<string, unknown>) => {
      record(v['modelBindings'], 'bindings')['165'] = 'model-03005c';
    },
    'modelBindings.165'
  ],
  [
    'missing tone register programme',
    'programmes',
    (v: Record<string, unknown>) => {
      delete record(v['collisionTone'], 'tone')['registers'];
    },
    'collisionTone.registers'
  ],
  [
    'missing encounter pairs',
    'programmes',
    (v: Record<string, unknown>) => {
      delete record(v['encounter'], 'encounter')['pairs'];
    },
    'encounter.pairs'
  ],
  [
    'non-adjacent bus route point',
    'programmes',
    (v: Record<string, unknown>) => {
      const services = record(v['islandServices'], 'services');
      const groups = services['groups'] as {
        buses: { route: { x: number }[] }[];
        group: number;
      }[];
      groups.find(g => g.group === 18)!.buses[0]!.route[5]!.x += 2;
    },
    'islandServices.18.buses[0].route[4]'
  ],
  [
    'bus route point outside a cell nibble',
    'programmes',
    (v: Record<string, unknown>) => {
      const services = record(v['islandServices'], 'services');
      const groups = services['groups'] as {
        buses: { route: { z: number }[] }[];
        group: number;
      }[];
      groups.find(g => g.group === 17)!.buses[1]!.route[0]!.z = 16;
    },
    'islandServices.17.buses[1].route[0].z'
  ],
  [
    'bus route that disagrees with its source range',
    'programmes',
    (v: Record<string, unknown>) => {
      const services = record(v['islandServices'], 'services');
      const groups = services['groups'] as {
        buses: { source: { range: string[] } }[];
        group: number;
      }[];
      // One route point fewer than the record's bytes hold.
      groups.find(g => g.group === 20)!.buses[0]!.source.range[1] = '$42490';
    },
    'islandServices.20.buses[0].source.length'
  ],
  [
    'taxi route that disagrees with its source range',
    'programmes',
    (v: Record<string, unknown>) => {
      const groups = record(v['islandServices'], 'services')['groups'] as {
        group: number;
        taxis: { source: { range: string[] } }[];
      }[];
      // Politburo City's (5) first taxi record, `$41F5A..$41FA6`, one route point short.
      groups.find(g => g.group === 5)!.taxis[0]!.source.range[1] = '$41FA4';
    },
    'islandServices.5.taxis[0].source.length'
  ],
  [
    'taxi record with a bus rate',
    'programmes',
    (v: Record<string, unknown>) => {
      const groups = record(v['islandServices'], 'services')['groups'] as {
        group: number;
        taxis: { rate: number }[];
      }[];
      groups.find(g => g.group === 5)!.taxis[1]!.rate = 1024;
    },
    'islandServices.5.taxis[1].rate'
  ],
  [
    'island list claiming another group’s pointer',
    'programmes',
    (v: Record<string, unknown>) => {
      const groups = record(v['islandServices'], 'services')['groups'] as {
        group: number;
        pointerSource: unknown;
      }[];
      // Velos City (17) claims Snow Island's (16) pointer word.
      groups.find(g => g.group === 17)!.pointerSource = groups.find(
        g => g.group === 16
      )!.pointerSource;
    },
    'islandServices.17.pointerSource.start'
  ],
  [
    'two buses claiming one record',
    'programmes',
    (v: Record<string, unknown>) => {
      const groups = record(v['islandServices'], 'services')['groups'] as {
        buses: { source: unknown }[];
        group: number;
      }[];
      const velos = groups.find(g => g.group === 17)!;
      velos.buses[1]!.source = velos.buses[0]!.source;
    },
    'islandServices.17.buses[1].source.start'
  ],
  [
    'missing island service group',
    'programmes',
    (v: Record<string, unknown>) => {
      (record(v['islandServices'], 'services')['groups'] as unknown[]).pop();
    },
    'islandServices.groups.group'
  ],
  [
    'bad opening',
    'gameplay',
    (v: Record<string, unknown>) => {
      record(record(v['initial'], 'initial')['opening'], 'opening')['cash'] =
        'oops';
    },
    'opening.cash'
  ],
  [
    'foreign nested source',
    'support',
    (v: Record<string, unknown>) => {
      v['source'] = 'other-capture';
    },
    'support.source'
  ],
  [
    'missing model binding',
    'gameplay',
    (v: Record<string, unknown>) => {
      delete record(v['modelBindings'], 'bindings')['320'];
    },
    'modelBindings.320'
  ],
  [
    'invalid body membership',
    'system',
    (v: Record<string, unknown>) => {
      record(record(v['drawLists'], 'lists')['tolosa'], 'tolosa')[
        'bodyIndices'
      ] = [99];
    },
    'bodyIndices'
  ],
  [
    'invalid face animation',
    'gameplay',
    (v: Record<string, unknown>) => {
      record(
        record(record(v['initial'], 'initial')['faceTokens'], 'tokens')['$A1'],
        'token'
      )['baseCursor'] = -1;
    },
    'faceTokens.$A1.baseCursor'
  ]
])(
  'rejects repinned %s before returning playable content',
  async (_name, kind, mutate, field) => {
    const docs = documents();
    repin(docs, `/payload/dion/tourcraft/presentation/${kind}.json`, mutate);
    await expect(load(docs)).rejects.toThrow(field);
  }
);

test("a Body keeps its own islands' workspaces", async () => {
  const docs = documents();
  repin(docs, '/payload/dion/tourcraft/promotion.json', v => {
    type Body = { islands: { group: number }[]; offset: number };
    const bodies = v['bodyPlacements'] as Body[];
    const eris = bodies.find(b => b.offset === 44)!.islands;
    const metis = bodies.find(b => b.offset === 60)!.islands;
    [eris[1]!.group, metis[0]!.group] = [metis[0]!.group, eris[1]!.group];
  });
  await expect(load(docs)).rejects.toThrow('islands.group');
});

test('matching foreign geometry and selection sources cannot bypass capture admission', async () => {
  const docs = documents();
  repin(docs, '/payload/dion/tourcraft/promotion.json', v => {
    const selected = (v['geometry'] as Record<string, unknown>[]).find(
      g => g['id'] === 'model-03005c'
    )!;
    selected['source'] = 'foreign-capture';
  });
  repin(docs, '/payload/dion/tourcraft/geometry/model-03005c.json', v => {
    v['source'] = 'foreign-capture';
  });
  await expect(load(docs)).rejects.toThrow('source');
});

test.each([
  [
    'missing floor geometrySlot',
    (v: Record<string, unknown>) => {
      const slot = (v['structures'] as Record<string, unknown>[]).find(
        s => s['slot'] === 14
      )!;
      delete (slot['floors'] as Record<string, unknown>[])[0]!['geometrySlot'];
    },
    'structures.14.floors[0].geometrySlot'
  ],
  [
    'non-alias floor 0 geometrySlot disagreeing with slot',
    (v: Record<string, unknown>) => {
      const slot = (v['structures'] as Record<string, unknown>[]).find(
        s => s['slot'] === 82
      )!;
      (slot['floors'] as Record<string, unknown>[])[0]!['geometrySlot'] = 54;
    },
    'structures.82.floors'
  ],
  [
    'conflicting geometrySlot to geometry binding',
    (v: Record<string, unknown>) => {
      const slot = (v['structures'] as Record<string, unknown>[]).find(
        s => s['slot'] === 274
      )!;
      (slot['floors'] as Record<string, unknown>[])[0]!['geometrySlot'] = 54;
    },
    'geometrySlot: disagrees with geometry binding'
  ]
])('rejects repinned promotion %s', async (_name, mutate, field) => {
  const docs = documents();
  repin(docs, '/payload/dion/tourcraft/promotion.json', mutate);
  await expect(load(docs)).rejects.toThrow(field);
});

test.each([
  [
    'missing entries',
    (v: Record<string, unknown>) => {
      v['entries'] = {};
    },
    'entries'
  ],
  [
    'unknown instruction',
    (v: Record<string, unknown>) => {
      const routine = (v['scripts'] as Record<string, unknown>[])[0]!;
      (routine['instructions'] as Record<string, unknown>[])[0]!['name'] =
        'invalid-command';
    },
    'name'
  ],
  [
    'missing face sequences',
    (v: Record<string, unknown>) => {
      delete v['faceSequences'];
    },
    'faceSequences'
  ],
  // Location Triggers (#1099, #1130, #1131): an account op's amount must be twelve BCD digits
  // on the cash (`$F8`), and gated/availability tables must agree with the exported entries.
  [
    'malformed location-trigger account amount',
    (v: Record<string, unknown>) => {
      const triggers = (v['scripts'] as Record<string, unknown>[]).find(
        r => r['id'] === 'location-triggers'
      )!;
      const add = (triggers['instructions'] as Record<string, unknown>[]).find(
        i => i['name'] === 'add_account'
      )!;
      add['operands'] = ['$F8', '0008000000'];
    },
    'malformed add_account'
  ],
  [
    'non-trigger script in gatedLocationTriggers',
    (v: Record<string, unknown>) => {
      v['gatedLocationTriggers'] = [136, 140, 250];
    },
    'gatedLocationTriggers'
  ],
  [
    'missing availability entry',
    (v: Record<string, unknown>) => {
      delete (v['availability'] as Record<string, unknown>)['30'];
    },
    'programmes.availability.closure'
  ],
  [
    'unsupported $2A encounter programme in admitted graph',
    (v: Record<string, unknown>) => {
      const triggers = (v['scripts'] as Record<string, unknown>[]).find(
        r => r['id'] === 'location-triggers'
      )!;
      const encounter = (
        triggers['instructions'] as Record<string, unknown>[]
      ).find(
        i =>
          i['op'] === '$2A' &&
          (i['operands'] as string[] | undefined)?.[0] === '$DB'
      )!;
      encounter['operands'] = ['$CB'];
    },
    'unsupported programme 52'
  ],
  // Driver Scripts (#1262): every taxi key, and METIS's, keeps its Start records.
  [
    "TOLOSA's Driver Script records under another key",
    (v: Record<string, unknown>) => {
      const drivers = v['driverScripts'] as {
        records: { key: number }[];
      };
      for (const r of drivers.records.filter(r => r.key === 0x12)) {
        r.key = 0x13;
      }
    },
    'driverScripts.records.keys'
  ]
])('rejects repinned programme %s', async (_name, mutate, field) => {
  const docs = documents();
  repin(docs, '/payload/dion/tourcraft/presentation/programmes.json', mutate);
  await expect(load(docs)).rejects.toThrow(field);
});

test('the local payload server serves every admitted path and refuses escaping paths', async () => {
  for (const path of documents().keys()) {
    const response = await payloadResponse(path, resolve(root, 'payload'));
    expect(response!.status).toBe(200);
  }
  for (const path of [
    '/payload/dion/tourcraft/geometry/../world.json',
    '/payload/dion/tourcraft/presentation/unknown.json',
    '/payload/dion/tourcraft/geometry/model-03005c.json/extra'
  ]) {
    expect(
      (await payloadResponse(path, resolve(root, 'payload')))!.status
    ).toBe(404);
  }
});
