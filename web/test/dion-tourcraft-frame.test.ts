import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'bun:test';

import {
  openingFrameState,
  planDionFrame,
  type DionFrameWorld
} from '../src/dion/frame.ts';
import { generalCamera, toCamera } from '../src/dion/raster.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  REGION_EXTERIOR_BIT,
  tourcraftFrameWorld,
  tourcraftOpeningFrameState
} from '../src/dion/tourcraftFrame.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { frames, press } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const sine = (a: number) => Math.sin((((a & 1023) + 0.5) * 2 * Math.PI) / 1024);
const cosine = (a: number) => sine(a + 256);

test('Dion general camera retains the recovered half-step pitch and roll matrix', () => {
  const camera = generalCamera([0, 0, 0], 0x17, 0x1_8f, 0x85);
  const at = toCamera(camera, 120, 30, -600);
  const [sr, cr, sp, cp, sy, cy] = [
    sine(0x17),
    cosine(0x17),
    sine(0x1_8f),
    cosine(0x1_8f),
    sine(0x85),
    cosine(0x85)
  ];
  expect(at.d).toBeCloseTo(cp * sy * 120 + sp * 30 - cp * cy * 600, 9);
  expect(at.u).toBeCloseTo(
    (sr * sp * sy + cr * cy) * 120 -
      sr * cp * 30 -
      (sr * sp * cy - cr * sy) * 600,
    9
  );
  expect(at.v).toBeCloseTo(
    (sr * cy - cr * sp * sy) * 120 +
      cr * cp * 30 +
      (cr * sp * cy + sr * sy) * 600,
    9
  );
});

const admitted = () =>
  loadTourcraftContent(async path => {
    if (path.includes('/catalogue/')) {
      throw new Error('unexpected Catalogue dependency');
    }
    const text = readFileSync(
      resolve(import.meta.dir, '../..', `.${path}`),
      'utf8'
    );
    return { text, value: JSON.parse(text) };
  }, payloadBytes);
test('promoted METIS and TOLOSA worlds cover every cell with their admitted geometry', async () => {
  const content = await admitted();
  for (const group of [3, 23] as const) {
    const world = tourcraftFrameWorld(content, group);
    expect(world.cells).toHaveLength(256);
    expect(world.models.has(279)).toBe(true);
    const state = openingFrameState(world);
    const frame = planDionFrame(world, state);
    expect(frame.description.projection.width).toBe(320);
    expect(
      frame.stats.gaps.some(g => g.includes('outside the exported slice'))
    ).toBe(false);
    expect(frame.stats.gaps.some(g => g.includes('sky Body inventory'))).toBe(
      false
    );
  }
});

test('expanded opening binds live face strings and beacon states rather than Catalogue observations', async () => {
  const content = await admitted();
  const state = tourcraftOpeningFrameState(content);
  expect(state.tokens!.get(0xa1)).toEqual([32]);
  expect(state.tokens!.get(0xa5)).toEqual([32]);
  const world = tourcraftFrameWorld(content, 3);
  expect(world.tourcraft!.beacons.get(165)!.dark.faces).not.toEqual(
    world.tourcraft!.beacons.get(165)!.lit.faces
  );
});

test('a distant promoted beacon draws its recovered lit point and vanishes in the dark phase', async () => {
  const content = await admitted();
  const world = tourcraftFrameWorld(content, 3);
  const opening = openingFrameState(world);
  const counter = (8 - world.blinkPhase.get(165)!) & 7;
  const state = {
    ...opening,
    frameCounter: counter,
    heading: 0,
    residents: new Map([
      [
        165,
        {
          position: [
            opening.eye[0],
            opening.eye[1],
            opening.eye[2] - 70_000
          ] as const,
          yaw: 0
        }
      ]
    ])
  };
  const isolated = {
    ...world,
    cells: [],
    drawList: { fixed: [165], templateTop: 255 }
  };
  const points = planDionFrame(isolated, state).description.primitives.filter(
    p => p.source === 'resident:165'
  );
  expect(points).toHaveLength(1);
  expect(points[0]!.kind).toBe('point');
  expect(
    planDionFrame(isolated, {
      ...state,
      frameCounter: counter + 4
    }).description.primitives.filter(p => p.source === 'resident:165')
  ).toHaveLength(0);
});

test('the promoted numbered TRANSPORTER writes its slot digit for inline lettering', async () => {
  const world = tourcraftFrameWorld(await admitted(), 3);
  const opening = openingFrameState(world);
  const state = {
    ...opening,
    heading: 0,
    residents: new Map([
      [
        67,
        { position: [opening.eye[0], 0, opening.eye[2] - 600] as const, yaw: 0 }
      ]
    ])
  };
  const isolated = {
    ...world,
    cells: [],
    drawList: { fixed: [67], templateTop: 255 }
  };
  const plain = {
    ...isolated,
    models: new Map([[67, { ...world.models.get(67)!, header: undefined }]])
  };
  const primitives = (frame: ReturnType<typeof planDionFrame>) =>
    frame.description.primitives.filter(p => p.source === 'resident:67');
  const expected = primitives(
    planDionFrame(plain, { ...state, tokens: new Map([[0x87, [51]]]) })
  );
  expect(expected.length).toBeGreaterThan(0);
  expect(primitives(planDionFrame(isolated, state))).toEqual(expected);
});

class BeaconSession extends TourcraftSession {
  target(slot: number): void {
    this.state = {
      ...this.state,
      candidate: { distance: 0, exponent: 0, slot },
      tourcraft: {
        ...this.state.tourcraft!,
        owners: {
          ...this.state.tourcraft!.owners,
          candidate: { regionFlags: 0x40_00 }
        }
      }
    };
  }
  get world(): DionFrameWorld {
    return this.content.world as DionFrameWorld;
  }
}

/// BLUE BEACON 174's drawn primitives on eight consecutive frames, seen from a short step
/// back on TOLOSA; each frame's are fingerprinted.
const blueBeaconFrames = (s: BeaconSession): string[] => {
  expect(s.placeAtObject(174)).toMatchObject({
    body: 'TOLOSA',
    kind: 'placed'
  });
  s.intent = { ...IDLE, walk: -1 };
  frames(s, 15);
  s.intent = IDLE;
  const seen: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    frames(s);
    const drawn = planDionFrame(
      s.world,
      s.expandedFrameState()
    ).description.primitives.filter(p =>
      String((p as { source?: unknown }).source).startsWith('resident:174')
    );
    expect(drawn.length).toBeGreaterThan(0);
    seen.push(
      JSON.stringify(drawn.map(p => (p as { colour?: unknown }).colour))
    );
  }
  return seen;
};

test('the BLUE BEACON on TOLOSA stays dark without its locator, and flashes four frames lit, four dark, with it', async () => {
  const content = await admitted();
  const bare = await BeaconSession.create(content);
  frames(bare);
  expect(bare.expandedFrameState().beaconGates?.get(5)).toBe(false);
  expect(new Set(blueBeaconFrames(bare)).size).toBe(1);

  const carried = await BeaconSession.create(content);
  frames(carried);
  carried.target(40);
  press(carried, 'take');
  frames(carried, 40);
  expect(carried.snapshot.tourcraft!.carry.stack[0]).toBe(40);
  expect(carried.expandedFrameState().beaconGates?.get(5)).toBe(true);
  expect(carried.expandedFrameState().beaconGates?.get(4)).toBe(false);

  const seen = blueBeaconFrames(carried);
  // `$543DE..$5442A`: lit while bit 2 of the frame counter plus 174's phase word is clear.
  const phase = carried.world.blinkPhase.get(174) ?? 0;
  const counter = carried.snapshot.frameCounter;
  const lit = seen.map((_, i) => ((counter - 7 + i + phase) & 4) === 0);
  expect(lit.filter(Boolean)).toHaveLength(4);
  expect(new Set(seen).size).toBe(2);
  expect(
    seen.filter((_, i) => lit[i]).every(f => f === seen[lit.indexOf(true)])
  ).toBe(true);
  expect(
    seen.filter((_, i) => !lit[i]).every(f => f === seen[lit.indexOf(false)])
  ).toBe(true);
  // Dark is the form drawn without the locator.
  expect(seen[lit.indexOf(false)]).toBe(blueBeaconFrames(bare)[0]);
});

test('aliased placements bind Floor 0 recovered geometrySlot even when the target slot is not promoted', async () => {
  const content = await admitted();
  const capitalCity = tourcraftFrameWorld(content, 18);
  const cellDf = capitalCity.cells.find(c => c.cell === 0xdf)!;
  expect({
    alias: cellDf.alias,
    slot: cellDf.slot,
    structure: cellDf.structure
  }).toEqual({ alias: 14, slot: 14, structure: 54 });
  const cellFf = capitalCity.cells.find(c => c.cell === 0xff)!;
  expect({
    alias: cellFf.alias,
    slot: cellFf.slot,
    structure: cellFf.structure
  }).toEqual({ alias: 274, slot: 274, structure: 82 });
});

test('empty workspace cells report exterior region flags so on-foot Drop is permitted', async () => {
  const content = await admitted();
  const logos = tourcraftFrameWorld(content, 8, [
    { cell: 0x32, door: 0, group: 8, level: 0, word: 0 }
  ]);
  const empty = logos.structures.get(0)!.get('1,1')!;
  expect(empty.regions[0]!.flags & REGION_EXTERIOR_BIT).not.toBe(0);

  const session = await TourcraftSession.create(content);
  frames(session);
  expect(session.switchToBody('LOGOS')).toMatchObject({ kind: 'switched' });
  expect(session.teleportToCell(2, 3)).toEqual({ kind: 'moved' });
  frames(session, 2);
  const flags =
    session.snapshot.tourcraft!.owners['candidate']!['regionFlags']!;
  expect(flags & REGION_EXTERIOR_BIT).not.toBe(0);
});
