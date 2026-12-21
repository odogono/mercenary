import { describe, expect, test } from 'bun:test';

import { drawDionPanel } from '../src/dion/panel.ts';
import { DION_STORAGE } from '../src/dion/save.ts';
import {
  createTourcraftResumePersistence,
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession,
  tourcraftWhere
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  applyDionControl,
  dionControlCaptures,
  type DionControlOperation
} from './dion-controls.ts';
import { comparableResume, loadTestTourcraftContent } from './dion-journey.ts';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    }
  };
};
const panel = (session: TourcraftSession) =>
  drawDionPanel(session.promoted.legacy.panel, session.panelView()).pixels;

/// The Session State a step leaves. A snapshot's `liveIntent` is brought up to date only
/// when it is captured (`captureResume`), so the live intent stands in for it.
const state = (session: TourcraftSession) => ({
  ...session.snapshot,
  tourcraft: { ...session.snapshot.tourcraft!, liveIntent: session.intent }
});

describe('restore-complete MIII Saves and Session Resume', () => {
  test('all 33 controls on six trajectories preserve the same future and full panel', async () => {
    const content = await loadTestTourcraftContent();
    const captures = await dionControlCaptures(content);
    expect(captures.length).toBe(33);
    for (const { index, name, operations, record } of captures) {
      // The control replays actual browser inputs from New Game; it is never restored.
      const uninterrupted = await TourcraftSession.create(content);
      for (const operation of operations.slice(0, index)) {
        applyDionControl(uninterrupted, operation);
      }
      expect(comparableResume(uninterrupted.captureResume())).toEqual(
        comparableResume(record)
      );
      const encoded = encodeTourcraftRecord(
        content,
        record,
        name,
        '2026-10-01T00:00:00Z'
      );
      const saved = await TourcraftSession.create(
        content,
        decodeTourcraftRecord(encoded, content).snapshot
      );
      const storage = memory();
      const resume = createTourcraftResumePersistence({
        content,
        onFailure: () => {},
        session: () => uninterrupted,
        storage
      });
      resume.dirty();
      expect(resume.checkpoint(true)).toEqual({ kind: 'written' });
      expect(storage.getItem(DION_STORAGE.resume)).not.toBeNull();
      const { reason, session: resumed } = await readTourcraftSession(
        storage,
        content
      );
      expect(reason).toBeNull();
      expect(panel(saved)).toEqual(panel(uninterrupted));
      expect(panel(resumed)).toEqual(panel(uninterrupted));
      saved.intent = uninterrupted.intent;
      resumed.intent = uninterrupted.intent;
      const continuation: DionControlOperation[] = [
        ...operations.slice(index),
        ...Array.from({ length: 600 }, () => ({
          kind: 'advance' as const,
          seconds: 11 / 50
        }))
      ];
      for (const operation of continuation) {
        for (const session of [uninterrupted, saved, resumed]) {
          applyDionControl(session, operation);
        }
        expect(state(saved)).toEqual(state(uninterrupted));
        expect(state(resumed)).toEqual(state(uninterrupted));
      }
    }
  }, 60_000);
  test('rejects malformed state and other schema, Destination and baseline identities', async () => {
    const content = await loadTestTourcraftContent();
    const s = await TourcraftSession.create(content);
    const record = JSON.parse(
      encodeTourcraftRecord(content, s.captureResume(), tourcraftWhere(s))
    );
    for (const [mutate, reason] of [
      [
        r => {
          r.identity.destination = 'other';
        },
        'Incompatible Mercenary III content'
      ],
      [
        r => {
          r.schemaVersion = 2;
        },
        'Incompatible prototype Save'
      ],
      [
        r => {
          // METIS's taxi, slot 16 of the fleet (#1263).
          r.snapshot.snapshot.tourcraft.buses.buses[0].progress = -1;
        },
        'buses.0.progress'
      ],
      [
        r => {
          r.snapshot.snapshot.narrative.message.bar = [];
        },
        'message.bar'
      ],
      [
        r => {
          r.snapshot.snapshot.narrative.pc = 12;
        },
        'Incompatible script state'
      ],
      [
        r => {
          r.snapshot.snapshot.tick = 100;
        },
        'Simulation phase disagrees with frame'
      ]
    ] as [(r: typeof record) => void, string][]) {
      const bad = structuredClone(record);
      mutate(bad);
      expect(() => decodeTourcraftRecord(JSON.stringify(bad), content)).toThrow(
        reason
      );
    }
  });
});
