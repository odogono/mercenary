import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';

import {
  busPass,
  emptyBusSlots,
  installBuses,
  passengerRows,
  type DionBus,
  type DionBusService
} from '../src/dion/buses.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { payloadBytes } from './payload-bytes.ts';

/// Expected values come from the #1067 reference model
/// (restricted/mercenary-iii-1067/probe/service_model.py), which reproduces the #1065
/// captures: 45/45 lift-run capture pairs and the land evidence's install (f1043/f1343).
const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

/// slot, X, Y, Z, yaw, cell, progress, route index, incX, incZ, heading
type BusRow = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number
];
const row = (b: DionBus): BusRow => [
  b.slot,
  b.position[0],
  b.position[1],
  b.position[2],
  b.yaw,
  b.cell,
  b.progress,
  b.routeIndex,
  b.incX,
  b.incZ,
  b.heading
];
const shared = (s: DionBusService) => [s.counter, s.inCell, s.height];

const ORIGINS: Readonly<Record<number, readonly [number, number]>> = {
  16: [0x20, 0x4_20],
  17: [0x6_00, 0x3_00],
  18: [0x40, 0x80],
  20: [0xc_00, 0x2_00],
  21: [0xa_00, 0xe_00]
};
const CAPITAL_CITY = ORIGINS[18]!;

test('installing Capital City reproduces the land evidence at f1043 and f1343', () => {
  const service = installBuses(content, 18, CAPITAL_CITY);
  // slot, X, Y, Z, yaw, cell: the note's f1043 table; every point is the first of its route.
  expect(service.buses.map(b => row(b).slice(0, 6))).toEqual([
    [16, 0x49_7f_80, 25, 0x88_80_00, 128, 0],
    [17, 0x4e_80_00, 25, 0x8c_7f_80, 64, 0],
    [18, 0x49_80_00, 25, 0x8e_7f_80, 64, 0],
    [19, 0x4d_80_00, 25, 0x8d_80_80, 192, 0],
    [20, 0x48_80_00, 25, 0x88_80_80, 192, 0],
    [21, 0x41_80_80, 25, 0x82_80_00, 0, 0],
    [22, 0x44_7f_80, 25, 0x85_80_00, 128, 0],
    [23, 0x48_80_80, 25, 0x84_80_00, 0, 0],
    [24, 0x44_80_00, 25, 0x89_80_80, 192, 0],
    [25, 0x4f_80_00, 25, 0x85_7f_80, 64, 0],
    [26, 0x4b_80_00, 25, 0x84_80_80, 192, 0],
    [27, 0x49_80_00, 25, 0x89_7f_80, 64, 0]
  ]);
  expect(service.buses.every(b => b.progress === 0 && b.routeIndex === 0)).toBe(
    true
  );
  expect(shared(service)).toEqual([35, 0, 0]);
  expect(emptyBusSlots(service)).toEqual([]);
});

test('one airborne pass moves every bus 16 steps, as captured before the reinstall', () => {
  // Frame 1044 (runs/reinstall/pc-51bee-install.ram): no bus in the player's cell.
  const service = busPass(
    content,
    installBuses(content, 18, CAPITAL_CITY),
    0,
    CAPITAL_CITY
  );
  expect(service.buses.map(row)).toEqual([
    [16, 0x49_7f_80, 25, 0x88_a0_00, 128, 0x89, 8192, 0, 0, 512, 0x2_00],
    [17, 0x4e_5f_f0, 25, 0x8c_7f_80, 64, 0xce, 8192, 0, -513, 0, 0x1_00],
    [18, 0x49_5f_f0, 25, 0x8e_7f_80, 64, 0xe9, 8192, 0, -513, 0, 0x1_00],
    [19, 0x4d_a0_00, 25, 0x8d_80_80, 192, 0xdd, 8192, 0, 512, 0, 0x3_00],
    [20, 0x48_a0_00, 25, 0x88_80_80, 192, 0x88, 8192, 0, 512, 0, 0x3_00],
    [21, 0x41_80_80, 25, 0x82_5f_f0, 0, 0x21, 8192, 0, 0, -513, 0],
    [22, 0x44_7f_80, 25, 0x85_a0_00, 128, 0x54, 8192, 0, 0, 512, 0x2_00],
    [23, 0x48_80_80, 25, 0x84_5f_f0, 0, 0x48, 8192, 0, 0, -513, 0],
    [24, 0x44_a0_00, 25, 0x89_80_80, 192, 0x94, 8192, 0, 512, 0, 0x3_00],
    [25, 0x4f_5f_f0, 25, 0x85_7f_80, 64, 0x5f, 8192, 0, -513, 0, 0x1_00],
    [26, 0x4b_a0_00, 25, 0x84_80_80, 192, 0x4b, 8192, 0, 512, 0, 0x3_00],
    [27, 0x49_5f_f0, 25, 0x89_7f_80, 64, 0x99, 8192, 0, -513, 0, 0x1_00]
  ]);
  expect(shared(service)).toEqual([0, 0, 0]);
});

test("a lift run in Capital City stops, descends, idles and rises with a bus in the player's cell", () => {
  // On foot in cell $38, one pass a frame from a fresh install. From pass 68 a bus reaches
  // a point while one shares the player's cell: 4 moves, 20 heights, 29 idle, 13 heights.
  const checkpoints = new Map<number, readonly number[]>([
    [1, [0, 0, 0, 25]],
    [67, [0, 1, 0, 25]],
    [68, [35, 1, 0, 25]],
    [72, [31, 1, 0, 25]],
    [77, [31, 1, 5, 10]],
    [93, [30, 1, 21, 0]],
    [122, [1, 1, 21, 0]],
    [127, [1, 1, 26, 45]],
    [136, [0, 1, 34, 25]],
    [137, [0, 1, 34, 25]],
    [200, [0, 0, 0, 25]]
  ]);
  const buses = new Map<number, readonly BusRow[]>([
    [
      1,
      [
        [16, 0x49_7f_80, 25, 0x88_a0_00, 128, 0x89, 8192, 0, 0, 512, 0x2_00],
        [17, 0x4e_5f_f0, 25, 0x8c_7f_80, 64, 0xce, 8192, 0, -513, 0, 0x1_00],
        [18, 0x49_5f_f0, 25, 0x8e_7f_80, 64, 0xe9, 8192, 0, -513, 0, 0x1_00],
        [19, 0x4d_a0_00, 25, 0x8d_80_80, 192, 0xdd, 8192, 0, 512, 0, 0x3_00],
        [20, 0x48_a0_00, 25, 0x88_80_80, 192, 0x88, 8192, 0, 512, 0, 0x3_00],
        [21, 0x41_80_80, 25, 0x82_5f_f0, 0, 0x21, 8192, 0, 0, -513, 0],
        [22, 0x44_7f_80, 25, 0x85_a0_00, 128, 0x54, 8192, 0, 0, 512, 0x2_00],
        [23, 0x48_80_80, 25, 0x84_5f_f0, 0, 0x48, 8192, 0, 0, -513, 0],
        [24, 0x44_a0_00, 25, 0x89_80_80, 192, 0x94, 8192, 0, 512, 0, 0x3_00],
        [25, 0x4f_5f_f0, 25, 0x85_7f_80, 64, 0x5f, 8192, 0, -513, 0, 0x1_00],
        [26, 0x4b_a0_00, 25, 0x84_80_80, 192, 0x4b, 8192, 0, 512, 0, 0x3_00],
        [27, 0x49_5f_f0, 25, 0x89_7f_80, 64, 0x99, 8192, 0, -513, 0, 0x1_00]
      ]
    ],
    [
      68,
      [
        [16, 0x49_7f_80, 25, 0x89_80_00, 128, 0x99, 0, 1, 0, 512, 0x2_00],
        [17, 0x4d_80_00, 25, 0x8c_7f_80, 64, 0xcd, 0, 1, -513, 0, 0x1_00],
        [18, 0x48_80_80, 25, 0x8e_80_00, 0, 0xe8, 0, 1, 0, -513, 0],
        [19, 0x4e_80_80, 25, 0x8d_80_00, 0, 0xde, 0, 1, 0, -513, 0],
        [20, 0x49_80_00, 25, 0x88_80_80, 192, 0x89, 0, 1, 512, 0, 0x3_00],
        [21, 0x41_80_00, 25, 0x81_80_80, 192, 0x11, 0, 1, 512, 0, 0x3_00],
        [22, 0x44_7f_80, 25, 0x86_80_00, 128, 0x64, 0, 1, 0, 512, 0x2_00],
        [23, 0x48_80_00, 25, 0x83_7f_80, 64, 0x38, 0, 1, -513, 0, 0x1_00],
        [24, 0x45_80_00, 25, 0x89_80_80, 192, 0x95, 0, 1, 512, 0, 0x3_00],
        [25, 0x4e_80_80, 25, 0x85_80_00, 0, 0x5e, 0, 1, 0, -513, 0],
        [26, 0x4c_80_00, 25, 0x84_80_80, 192, 0x4c, 0, 1, 512, 0, 0x3_00],
        [27, 0x48_80_00, 25, 0x89_7f_80, 64, 0x98, 0, 1, -513, 0, 0x1_00]
      ]
    ],
    [
      127,
      [
        [16, 0x49_7f_80, 45, 0x89_88_00, 128, 0x99, 2048, 1, 0, 512, 0x2_00],
        [17, 0x4d_77_fc, 45, 0x8c_7f_80, 64, 0xcd, 2048, 1, -513, 0, 0x1_00],
        [18, 0x48_80_80, 45, 0x8e_77_fc, 0, 0xe8, 2048, 1, 0, -513, 0],
        [19, 0x4e_80_80, 45, 0x8d_77_fc, 0, 0xde, 2048, 1, 0, -513, 0],
        [20, 0x49_88_00, 45, 0x88_80_80, 192, 0x89, 2048, 1, 512, 0, 0x3_00],
        [21, 0x41_88_00, 45, 0x81_80_80, 192, 0x11, 2048, 1, 512, 0, 0x3_00],
        [22, 0x44_7f_80, 45, 0x86_88_00, 128, 0x64, 2048, 1, 0, 512, 0x2_00],
        [23, 0x48_77_fc, 45, 0x83_7f_80, 64, 0x38, 2048, 1, -513, 0, 0x1_00],
        [24, 0x45_88_00, 45, 0x89_80_80, 192, 0x95, 2048, 1, 512, 0, 0x3_00],
        [25, 0x4e_80_80, 45, 0x85_77_fc, 0, 0x5e, 2048, 1, 0, -513, 0],
        [26, 0x4c_88_00, 45, 0x84_80_80, 192, 0x4c, 2048, 1, 512, 0, 0x3_00],
        [27, 0x48_77_fc, 45, 0x89_7f_80, 64, 0x98, 2048, 1, -513, 0, 0x1_00]
      ]
    ],
    [
      137,
      [
        [16, 0x49_7f_80, 25, 0x89_8a_00, 128, 0x99, 2560, 1, 0, 512, 0x2_00],
        [17, 0x4d_75_fb, 25, 0x8c_7f_80, 64, 0xcd, 2560, 1, -513, 0, 0x1_00],
        [18, 0x48_80_80, 25, 0x8e_75_fb, 0, 0xe8, 2560, 1, 0, -513, 0],
        [19, 0x4e_80_80, 25, 0x8d_75_fb, 0, 0xde, 2560, 1, 0, -513, 0],
        [20, 0x49_8a_00, 25, 0x88_80_80, 192, 0x89, 2560, 1, 512, 0, 0x3_00],
        [21, 0x41_8a_00, 25, 0x81_80_80, 192, 0x11, 2560, 1, 512, 0, 0x3_00],
        [22, 0x44_7f_80, 25, 0x86_8a_00, 128, 0x64, 2560, 1, 0, 512, 0x2_00],
        [23, 0x48_75_fb, 25, 0x83_7f_80, 64, 0x38, 2560, 1, -513, 0, 0x1_00],
        [24, 0x45_8a_00, 25, 0x89_80_80, 192, 0x95, 2560, 1, 512, 0, 0x3_00],
        [25, 0x4e_80_80, 25, 0x85_75_fb, 0, 0x5e, 2560, 1, 0, -513, 0],
        [26, 0x4c_8a_00, 25, 0x84_80_80, 192, 0x4c, 2560, 1, 512, 0, 0x3_00],
        [27, 0x48_75_fb, 25, 0x89_7f_80, 64, 0x98, 2560, 1, -513, 0, 0x1_00]
      ]
    ],
    [
      200,
      [
        [16, 0x49_7f_80, 25, 0x8a_9e_00, 128, 0xa9, 7680, 2, 0, 512, 0x2_00],
        [17, 0x4c_80_80, 25, 0x8c_61_f1, 0, 0xcc, 7680, 2, 0, -513, 0],
        [18, 0x48_9e_00, 25, 0x8d_80_80, 192, 0xd8, 7680, 2, 512, 0, 0x3_00],
        [19, 0x4e_80_80, 25, 0x8c_61_f1, 0, 0xce, 7680, 2, 0, -513, 0],
        [20, 0x4a_7f_80, 25, 0x88_9e_00, 128, 0x8a, 7680, 2, 0, 512, 0x2_00],
        [21, 0x42_61_f1, 25, 0x81_7f_80, 64, 0x12, 7680, 2, -513, 0, 0x1_00],
        [22, 0x44_7f_80, 25, 0x87_9e_00, 128, 0x74, 7680, 2, 0, 512, 0x2_00],
        [23, 0x47_61_f1, 25, 0x83_7f_80, 64, 0x37, 7680, 2, -513, 0, 0x1_00],
        [24, 0x46_9e_00, 25, 0x89_80_80, 192, 0x96, 7680, 2, 512, 0, 0x3_00],
        [25, 0x4e_61_f1, 25, 0x84_7f_80, 64, 0x4e, 7680, 2, -513, 0, 0x1_00],
        [26, 0x4d_9e_00, 25, 0x84_80_80, 192, 0x4d, 7680, 2, 512, 0, 0x3_00],
        [27, 0x47_61_f1, 25, 0x89_7f_80, 64, 0x97, 7680, 2, -513, 0, 0x1_00]
      ]
    ]
  ]);
  let service = installBuses(content, 18, CAPITAL_CITY);
  for (let pass = 1; pass <= 200; pass += 1) {
    service = busPass(content, service, 0x38, CAPITAL_CITY);
    const expected = checkpoints.get(pass);
    if (expected !== undefined) {
      expect(
        [...shared(service), service.buses[0]!.position[1]],
        `pass ${pass}`
      ).toEqual([...expected]);
    }
    const rows = buses.get(pass);
    if (rows !== undefined) {
      expect(service.buses.map(row), `pass ${pass}`).toEqual([...rows]);
    }
  }
});

test.each([
  [16, [], 0],
  [
    17,
    [
      [16, 0x6_04_7f_80, 25, 0x3_00_80_00, 128, 0, 0, 0, 0, 512, 0x2_00],
      [17, 0x6_06_80_00, 25, 0x3_03_7f_80, 64, 0, 0, 0, -513, 0, 0x1_00]
    ],
    35
  ],
  [
    20,
    [
      [16, 0xc_05_80_00, 25, 0x2_04_7f_80, 64, 0, 0, 0, -513, 0, 0x1_00],
      [17, 0xc_05_80_00, 25, 0x2_04_80_80, 192, 0, 0, 0, 512, 0, 0x3_00]
    ],
    35
  ],
  [
    21,
    [
      [16, 0xa_07_80_00, 25, 0xe_08_7f_80, 64, 0, 0, 0, -513, 0, 0x1_00],
      [17, 0xa_07_80_00, 25, 0xe_07_7f_80, 64, 0, 0, 0, -513, 0, 0x1_00],
      [18, 0xa_06_80_00, 25, 0xe_08_80_80, 192, 0, 0, 0, 512, 0, 0x3_00],
      [19, 0xa_05_80_00, 25, 0xe_00_80_80, 192, 0, 0, 0, 512, 0, 0x3_00]
    ],
    35
  ]
] as const)(
  'installs group %i as the model does',
  (group, expected, counter) => {
    const service = installBuses(content, group, ORIGINS[group]!);
    expect(service.buses.map(row)).toEqual([...expected]);
    expect(shared(service)).toEqual([counter, 0, 0]);
    expect(emptyBusSlots(service)).toEqual(
      Array.from(
        { length: 12 - expected.length },
        (_, i) => 16 + expected.length + i
      )
    );
  }
);

test('an empty list leaves every bus slot empty and never moves', () => {
  const service = installBuses(content, 16, ORIGINS[16]!);
  expect(emptyBusSlots(service)).toHaveLength(12);
  expect(busPass(content, service, 0, ORIGINS[16]!)).toEqual(service);
});

test("passenger rows place their slots at the rows' poses", () => {
  // slot, cell, zone, X, Z, yaw, by group: the note's rows table ($51A4E..$51B7E).
  const expected: Readonly<Record<number, readonly (readonly number[])[]>> = {
    17: [[12, 4, 2, 0x6_04_82_a8, 0x3_00_79_50, 63]],
    18: [
      [12, 0x12, 5, 0x42_8c_2d, 0x81_79_a3, 0],
      [13, 0x87, 0, 0x47_70_f1, 0x88_75_57, 126]
    ],
    20: [[12, 0x42, 3, 0xc_02_73_9f, 0x2_04_85_41, 128]],
    21: [[12, 0x70, 3, 0xa_00_73_ce, 0xe_07_83_86, 125]]
  };
  for (const [group, rows] of Object.entries(expected)) {
    expect(
      passengerRows(content, Number(group)).map(p => [
        p.slot,
        p.cell,
        p.zone,
        p.position[0],
        p.position[2],
        p.yaw
      ])
    ).toEqual(rows.map(r => [...r]));
    expect(
      passengerRows(content, Number(group)).every(p => p.position[1] === 0)
    ).toBe(true);
  }
  expect(passengerRows(content, 16)).toEqual([]);
  // METIS's row is the TOURCRAFT where the opening holds it (#1263).
  expect(passengerRows(content, 3)).toEqual([
    {
      cell: 2,
      position: [165_771_620, 0, 69_892_274],
      slot: 13,
      yaw: 127,
      zone: 0
    }
  ]);
});
