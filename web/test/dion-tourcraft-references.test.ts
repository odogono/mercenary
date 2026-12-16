import { expect, test } from 'bun:test';

import { DION_STORAGE } from '../src/dion/save.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';

const content = await loadTestTourcraftContent();

test('schema 24 saves NorthTalk without interpreter addresses and rejects schema 23', () => {
  const session = new TourcraftSession(content);
  session.advance(11 / 50);
  const saved = JSON.parse(
    encodeTourcraftRecord(content, session.captureResume(), 'METIS')
  );
  expect(saved.schemaVersion).toBe(24);
  expect(saved.snapshot.story.talk.group.length).toBeGreaterThan(0);
  expect(saved.snapshot.snapshot.narrative).toMatchObject({
    pc: null,
    stack: [],
    timedTarget: null
  });
  const old = JSON.stringify({ ...saved, schemaVersion: 23 });
  expect(() => decodeTourcraftRecord(old, content)).toThrow('Start a New Game');
  const storage = new Map([[DION_STORAGE.resume, old]]);
  const result = readTourcraftSession(
    {
      getItem: key => storage.get(key) ?? null,
      removeItem: key => storage.delete(key),
      setItem: (key, value) => storage.set(key, value)
    },
    content
  );
  expect(result.reason).toContain('Start a New Game');
  expect(storage.get(DION_STORAGE.resume)).toBe(old);
});

test('a damaged NorthTalk Group cannot replace the current session', () => {
  const session = new TourcraftSession(content);
  session.advance(1);
  const saved = JSON.parse(
    encodeTourcraftRecord(content, session.captureResume(), 'METIS')
  );
  saved.snapshot.story.talk.group = 'AAAA';
  const encoded = JSON.stringify(saved);
  const result = readTourcraftSession(
    {
      getItem: () => encoded,
      removeItem: () => {
        throw new Error('unexpected removal');
      },
      setItem: () => {
        throw new Error('unexpected write');
      }
    },
    content
  );
  expect(result.reason).toBeTruthy();
  expect(result.session.snapshot.tick).toBe(0);
});
