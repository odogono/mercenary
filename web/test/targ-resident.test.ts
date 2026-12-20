import { join } from 'node:path';
import { expect, test } from 'bun:test';

import type { GameplaySession } from '../src/session/index.ts';
import { decodeSave, type SaveSnapshot } from '../src/session/save.ts';
import {
  SESSION_RESUME_STORAGE_KEY,
  readSessionResume,
  restoreSessionResume
} from '../src/shell/resume.ts';
import {
  createWalkabout,
  requiredSettings,
  saveEnvironment
} from '../src/shell/session.ts';
import { residentSave, resumeStorage } from './fixtures/resident.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const open = async (snapshot?: SaveSnapshot) =>
  (await createWalkabout(bundle, settings, snapshot, [])).session;

const take = (session: GameplaySession, slot: number) => {
  expect(session.takeObject(slot)).toEqual({
    events: ['tone'],
    outcome: { kind: 'took', slot }
  });
  expect(session.takeSettled().worldEvents).toEqual([
    { kind: 'took', object: slot }
  ]);
};

const dropped = (session: GameplaySession, slot: number, selected?: number) => {
  expect(session.drop(selected)).toEqual({
    events: ['tone'],
    outcome: { kind: 'dropped', slot }
  });
  expect(session.takeSettled().worldEvents).toEqual([
    { kind: 'dropped', object: slot }
  ]);
};

test('Targ preserves selected Drop, re-Take and tail order across a pre-ECS Resident Save and Session Resume', async () => {
  const encoded = await residentSave('targ-resident');
  const saved = decodeSave(encoded, environment).snapshot;
  const sessions: GameplaySession[] = [];
  try {
    const live = await open();
    sessions.push(live);
    live.seedRandom(1n);
    for (const slot of [25, 46, 20]) {
      take(live, slot);
    }
    dropped(live, 46, 46);
    sessions.push(await open(saved));
    const resume = await restoreSessionResume(
      readSessionResume(
        resumeStorage(SESSION_RESUME_STORAGE_KEY, encoded),
        environment
      ),
      open
    );
    if (resume.kind !== 'restored') {
      throw new Error(JSON.stringify(resume));
    }
    sessions.push(resume.session);
    for (const session of sessions) {
      expect(session.captureSaveSnapshot()).toEqual(saved);
      expect(session.snapshot.carriedStack).toEqual([25, 20]);
      expect(session.residenceOf(46)).toEqual({
        at: { x: 559_104, y: 0, z: 559_104 },
        kind: 'surface'
      });
      expect(session.snapshot.objectFlags.get(46)).toBe(8);
      expect(session.takeSettled().worldEvents).toEqual([]);
      expect(session.reach('take', 46)).toEqual({
        events: ['tone'],
        outcome: { kind: 'took', slot: 46 }
      });
      expect(session.takeSettled().worldEvents).toEqual([
        { kind: 'took', object: 46 }
      ]);
      expect(session.snapshot.objectFlags.get(46)).toBe(0x88);
      expect(session.snapshot.carriedStack).toEqual([25, 20, 46]);
      session.game = { ...session.game, mode: 'flying' };
      const before = session.captureSaveSnapshot();
      expect(session.drop()).toEqual({
        events: [],
        outcome: { kind: 'airborneRefused' }
      });
      expect(session.takeSettled().worldEvents).toEqual([]);
      expect(session.captureSaveSnapshot()).toEqual(before);
      session.game = { ...session.game, mode: 'grounded' };
      dropped(session, 46);
      dropped(session, 20);
      expect(session.snapshot.carriedStack).toEqual([25]);
      session.advance(1 / 60);
    }
    for (const restored of sessions.slice(1)) {
      expect(restored.captureSaveSnapshot()).toEqual(
        live.captureSaveSnapshot()
      );
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});
