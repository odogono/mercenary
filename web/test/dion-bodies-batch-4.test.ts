import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import {
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleHost
} from '../src/dion/console.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { frames } from './dion-journey.ts';

/// #1228 (Map 5 Batch 4): offer 5 multi-island and large Bodies — ACHERON (`body-03`,
/// group 6, 28 cells, 7-floor tombs/sphynxes), LACHESIS (`body-07`, group 52 + 9 bare
/// `group 0` islands), CYCLOPES (`body-10`, group 53 + 4 bare `group 0` islands,
/// `KARAOKE MACHINE` 94), LUCAN (`body-16`, 12 empty-workspace islands groups 29..40),
/// and MENTOR (`body-27`, group 26, 23 cells).

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
});

const BATCH_4_BODIES = [
  {
    cells: 28,
    drawList: [0, 29, 2],
    groups: [6],
    id: 'body-03',
    name: 'ACHERON',
    offset: 12,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 5,
    drawList: [0, 29, 6, 5, 4],
    groups: [52, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    id: 'body-07',
    name: 'LACHESIS',
    offset: 28,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 15,
    drawList: [0, 29, 8, 9],
    groups: [53, 0, 0, 0, 0],
    id: 'body-10',
    name: 'CYCLOPES',
    offset: 40,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 0,
    drawList: [0, 29, 11, 12, 13, 14, 15],
    groups: [29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40],
    id: 'body-16',
    name: 'LUCAN',
    offset: 64,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  },
  {
    cells: 23,
    drawList: [0, 29, 28],
    groups: [26],
    id: 'body-27',
    name: 'MENTOR',
    offset: 108,
    skyDay: 0x00_01,
    skyNight: 0x00_01
  }
] as const;

const consoleHost = (session: TourcraftSession): DionConsoleHost =>
  ({
    persistence: {
      disarm: () => undefined,
      load: () => ({ kind: 'done' }),
      save: () => ({ kind: 'done' })
    },
    preferences: {
      update: () => undefined
    },
    session: () => session,
    typeface: () => undefined
  }) as unknown as DionConsoleHost;

describe('Map 5 Batch 4 — ACHERON, LACHESIS, CYCLOPES, LUCAN, MENTOR (#1228)', () => {
  test('all 5 Bodies are admitted whole with exact sky draw lists, multi-island groups, placements, ACHERON lifts, and empty services', () => {
    for (const expected of BATCH_4_BODIES) {
      const body = content.promotion.bodyPlacements.find(
        b => b.id === expected.id
      );
      expect(body).toBeDefined();
      expect(body!.name).toBe(expected.name);
      expect(body!.offset).toBe(expected.offset);
      expect(body!.islands.map(i => i.group)).toEqual([...expected.groups]);

      expect(content.system.drawLists.get(expected.offset)).toEqual([
        ...expected.drawList
      ]);

      const placements = content.promotion.placements.filter(
        p => p.body === expected.id
      );
      expect(placements).toHaveLength(expected.cells);

      for (const group of new Set(expected.groups)) {
        const serviceGroup = content.islandServices.groups.get(group);
        expect(serviceGroup).toBeDefined();
        expect(serviceGroup!.buses).toHaveLength(0);
        expect(serviceGroup!.taxis).toHaveLength(0);
        expect(serviceGroup!.passengers).toHaveLength(0);
      }

      const sysBody = content.system.bodies.find(
        b => b.offset === expected.offset
      );
      expect(sysBody).toBeDefined();
      expect(sysBody!.skyDay).toBe(expected.skyDay);
      expect(sysBody!.skyNight).toBe(expected.skyNight);
    }

    // Verify ACHERON's multi-floor sphynxes (5 floors) and tombs (7 floors).
    const floorCount = (group: number, cell: number): number => {
      const placement = content.promotion.placements.find(
        p => p.group === group && p.cell === cell
      );
      expect(placement).toBeDefined();
      return content.promotion.floors.get(placement!.slot)!.length;
    };
    expect(floorCount(6, 0x03)).toBe(5);
    expect(floorCount(6, 0x30)).toBe(7);
    expect(floorCount(6, 0x36)).toBe(7);
    expect(floorCount(6, 0x63)).toBe(5);
  });

  test('each Body switches cleanly via Dion Console, renders Authentic & Enhanced, and survives Save/Resume', () => {
    const session = new TourcraftSession(content);
    frames(session);
    const host = consoleHost(session);

    for (const expected of BATCH_4_BODIES) {
      const cmd = parseDionConsoleCommand(
        `switch ${expected.name.toLowerCase()}`
      );
      expect(cmd).toBeDefined();
      const lines = executeDionConsoleCommand(cmd!, host);
      expect(lines[0]).not.toMatch(/^switch declined:/);
      expect(session.snapshot.location).toBe(expected.offset);
      expect(tourcraftWhere(session)).toContain(expected.name);

      // Both renderers produce valid output on the Body.
      const frame = session.planFrame();
      expect(frame.description.primitives.length).toBeGreaterThan(0);
      const enhanced = session.enhancedScene();
      expect(enhanced.inSpace).toBe(false);
      expect(enhanced.pose.body).toBe(`dion-${expected.offset}`);

      // Save/Resume round-trip preserves Body and pose.
      const record = decodeTourcraftRecord(
        encodeTourcraftRecord(
          content,
          session.captureResume(),
          tourcraftWhere(session)
        ),
        content
      );
      const restored = new TourcraftSession(content, record.snapshot);
      expect(restored.snapshot.location).toBe(expected.offset);
      expect(restored.snapshot.eye).toEqual(session.snapshot.eye);
    }
  });

  test('KARAOKE MACHINE (94 inside IDI PALACE OF FUN on CYCLOPES) can be visited and taken', () => {
    const session = new TourcraftSession(content);
    frames(session);
    const placed = session.placeAtObject(94);
    expect(placed).toEqual({ body: 'CYCLOPES', kind: 'placed', slot: 94 });
    expect(session.snapshot.location).toBe(40);
    expect(session.takeObject(94)).toEqual({ kind: 'took', slot: 94 });
  });
});
