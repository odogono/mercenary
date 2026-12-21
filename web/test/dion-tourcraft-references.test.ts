import { expect, spyOn, test } from 'bun:test';

import { World } from '@odgn/ecs/world';

import { DION_STORAGE } from '../src/dion/save.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { loadTestTourcraftContent } from './dion-journey.ts';

const content = await loadTestTourcraftContent();

test('schema 24 saves NorthTalk without interpreter addresses and rejects schema 23', async () => {
  const session = await TourcraftSession.create(content);
  session.advance(11 / 50);
  const saved = JSON.parse(
    encodeTourcraftRecord(content, session.captureResume(), 'METIS')
  );
  expect(saved.schemaVersion).toBe(24);
  expect(saved.snapshot.story.talk.group.length).toBeGreaterThan(0);
  expect(saved.snapshot.snapshot.narrative).toMatchObject({
    hold: 150,
    pc: null,
    stack: [],
    timed: null,
    timedTarget: null,
    timerBits: 65_496,
    wait: 40
  });
  const decoded = decodeTourcraftRecord(JSON.stringify(saved), content);
  for (const key of [
    'hold',
    'pc',
    'stack',
    'timed',
    'timedTarget',
    'timerBits',
    'wait'
  ]) {
    expect(session.snapshot.narrative).not.toHaveProperty(key);
    expect(decoded.snapshot.snapshot.narrative).not.toHaveProperty(key);
  }
  const old = JSON.stringify({ ...saved, schemaVersion: 23 });
  expect(() => decodeTourcraftRecord(old, content)).toThrow('Start a New Game');
  const storage = new Map([[DION_STORAGE.resume, old]]);
  const result = await readTourcraftSession(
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

test('a damaged NorthTalk Group cannot replace the current session', async () => {
  const session = await TourcraftSession.create(content);
  session.advance(1);
  const saved = JSON.parse(
    encodeTourcraftRecord(content, session.captureResume(), 'METIS')
  );
  saved.snapshot.story.talk.group = 'AAAA';
  const encoded = JSON.stringify(saved);
  const close = spyOn(World.prototype, 'close');
  try {
    const result = await readTourcraftSession(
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
    expect(close).toHaveBeenCalledTimes(1);
    await Promise.all([result.session.close(), result.session.close()]);
    expect(close).toHaveBeenCalledTimes(2);
  } finally {
    close.mockRestore();
    await session.close();
  }
});

test('schema 24 refuses nonempty interpreter state and inconsistent clocks', async () => {
  const session = await TourcraftSession.create(content);
  const encoded = encodeTourcraftRecord(
    content,
    session.captureResume(),
    'METIS'
  );
  for (const [invalid, reason] of [
    [{ pc: 1 }, 'Incompatible script state'],
    [{ stack: [1] }, 'Incompatible script state'],
    [{ timed: { remaining: 1, script: 1 } }, 'Incompatible script state'],
    [{ timedTarget: 1 }, 'Incompatible script state'],
    [{ timerBits: 0 }, 'Invalid schema 24 narrative clock'],
    [{ wait: 0 }, 'Invalid schema 24 narrative clock'],
    [{ hold: 0 }, 'narrative.hold is not an integer'],
    [{ unexpected: 1 }, 'narrative: missing or unknown field']
  ] as const) {
    const saved = JSON.parse(encoded);
    Object.assign(saved.snapshot.snapshot.narrative, invalid);
    expect(() => decodeTourcraftRecord(JSON.stringify(saved), content)).toThrow(
      reason
    );
  }
});

test('a decoded record that fails during frame reconstruction stays protected', async () => {
  const session = await TourcraftSession.create(content);
  session.advance(1);
  const encoded = encodeTourcraftRecord(
    content,
    session.captureResume(),
    'METIS'
  );
  await session.close();
  const plan = spyOn(TourcraftSession.prototype, 'planFrame');
  try {
    plan.mockImplementationOnce(() => {
      throw new Error('Cannot rebuild saved view');
    });
    const result = await readTourcraftSession(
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
    expect(result.reason).toBe('Cannot rebuild saved view');
    expect(result.session.snapshot.tick).toBe(0);
    await result.session.close();
    plan.mockImplementationOnce(() => {
      throw new Error('Cannot build opening view');
    });
    await expect(readTourcraftSession(undefined, content)).rejects.toThrow(
      'Cannot build opening view'
    );
  } finally {
    plan.mockRestore();
  }
});
