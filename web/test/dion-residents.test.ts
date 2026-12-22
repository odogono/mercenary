import { expect, spyOn, test } from 'bun:test';

import { World } from '@odgn/ecs/world';

import {
  DionResidents,
  openDionWorld,
  scriptResidents
} from '../src/dion/residents.ts';
import { DION_STORAGE } from '../src/dion/save.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { GameplayState } from '../src/session/gameplayWorld.ts';
import { frames, loadTestTourcraftContent } from './dion-journey.ts';
import { residentSave, resumeStorage } from './fixtures/resident.ts';

const content = await loadTestTourcraftContent();
const encoded = await residentSave('dion-resident');
const saved = decodeTourcraftRecord(encoded, content).snapshot;

for (const [name, slot] of [
  ['stack', 50],
  ['stored', 63]
] as const) {
  test(`carry.${name} rejects transient slot ${slot} without overwriting Resume`, async () => {
    const record = JSON.parse(encoded);
    record.snapshot.snapshot.tourcraft.carry[name].push(slot);
    const invalid = JSON.stringify(record);
    const reason = `carry.${name}: no persistent Resident at slot ${slot}`;
    expect(() => decodeTourcraftRecord(invalid, content)).toThrow(reason);
    const result = await readTourcraftSession(
      resumeStorage(DION_STORAGE.resume, invalid),
      content
    );
    expect(result.reason).toContain(reason);
    expect(result.session.snapshot.tick).toBe(0);
    await result.session.close();
  });
}

test('unusual representable orders, stored BRIEFCASE and unstaged positions round-trip', async () => {
  const record = JSON.parse(encoded);
  const snapshot = record.snapshot.snapshot;
  const e = snapshot.tourcraft;
  const stack = [135, 104, 103, 75, 76, 77, 78, 79, 80, 81, 220];
  e.carry.stack = stack;
  e.carry.stored = [108];
  snapshot.gauges.inventory = stack.length * 2;
  for (const row of e.residents) {
    if (stack.includes(row.slot) || row.slot === 108) {
      row.state |= 128;
      row.bodyOffset = 0x78;
    }
  }
  const unusual = decodeTourcraftRecord(
    JSON.stringify(record),
    content
  ).snapshot;
  const session = await TourcraftSession.create(content, unusual, 'reverse');
  try {
    const restored = decodeTourcraftRecord(
      encodeTourcraftRecord(content, session.captureResume(), 'METIS'),
      content
    ).snapshot;
    expect(restored.snapshot.tourcraft!.residents).toEqual(e.residents);
    expect(restored.snapshot.tourcraft!.carry).toEqual(e.carry);
    expect(restored.snapshot.gauges.inventory).toBe(22);
  } finally {
    await session.close();
  }
});

test('model replacement and a failed multi-row write preserve the original identities and order', async () => {
  const session = await TourcraftSession.create(content);
  const opening = session.snapshot;
  await session.close();
  const ecs = await openDionWorld();
  try {
    const objects = new DionResidents(
      new GameplayState(ecs),
      opening,
      'reverse'
    );
    const first = objects.publish(opening);
    const e = first.tourcraft!;
    expect(e.residents).toHaveLength(232);
    expect(e.residents.map(r => r.slot)).toEqual(
      opening.tourcraft!.residents.map(r => r.slot)
    );
    expect(Object.isFrozen(e.residents[0]!.position)).toBe(true);
    const changed = objects.publish(
      {
        ...first,
        tourcraft: {
          ...e,
          residents: scriptResidents(e.residents, { kind: 'modelSwapA' })
        }
      },
      first
    );
    expect(objects.model(97)).toBe(316);
    expect(objects.model(218)).toBe(317);
    const next = changed.tourcraft!;
    expect(() =>
      objects.commit(() => {
        objects.publish(
          {
            ...changed,
            tourcraft: {
              ...next,
              carry: { ...next.carry, stack: [135, 103], stored: [104] },
              residents: scriptResidents(next.residents, { kind: 'modelSwapB' })
            }
          },
          changed
        );
        expect(objects.model(218)).toBeNull();
        expect(objects.carried(104)).toBe(true);
        throw new Error('interrupt operation');
      })
    ).toThrow('interrupt operation');
    const rolledBack = objects.publish(opening).tourcraft!;
    expect(rolledBack.carry).toEqual(next.carry);
    expect(rolledBack.residents).toEqual(next.residents);
    expect(objects.model(218)).toBe(317);
    expect(e.residents.find(r => r.slot === 97)!.model).not.toBe(316);
  } finally {
    await ecs.close();
  }
});

test('an ECS failure while seeding a valid Save cannot be mistaken for an invalid record', async () => {
  const flush = spyOn(World.prototype, 'flush').mockImplementationOnce(() => {
    throw new Error('World unavailable');
  });
  try {
    await expect(
      readTourcraftSession(resumeStorage(DION_STORAGE.resume, encoded), content)
    ).rejects.toThrow('World unavailable');
  } finally {
    flush.mockRestore();
  }
});

test('a failed Take stops play and publishes no changes to the checkpoint or sound queue', async () => {
  const session = await TourcraftSession.create(content, saved);
  frames(session, 6);
  session.drainSound();
  const before = session.snapshot;
  const flush = spyOn(World.prototype, 'flush').mockImplementationOnce(() => {
    throw new Error('write failed');
  });
  try {
    expect(() => session.takeObject(103)).toThrow('write failed');
    expect(session.snapshot.tourcraft!.carry).toEqual(before.tourcraft!.carry);
    expect(session.snapshot.tourcraft!.residents).toEqual(
      before.tourcraft!.residents
    );
    expect(session.snapshot.tourcraft!.events).toEqual(
      before.tourcraft!.events
    );
    expect(() => session.advance(1)).toThrow('session stopped');
    expect(() => session.captureResume()).toThrow('session stopped');
    expect(() => session.drainSound()).toThrow('session stopped');
  } finally {
    flush.mockRestore();
    await session.close();
  }
});

test('a placed Resident keeps its METIS coordinates across a Body switch and a reversed restore', async () => {
  const live = await TourcraftSession.create(content);
  frames(live, 3);
  expect(live.fetchObject(165).kind).toBe('fetched');
  const placement = live.snapshot.tourcraft!.residents.find(
    r => r.slot === 165
  )!;
  expect(placement.bodyOffset).toBe(60);
  expect(live.switchToBody('VESTA').kind).toBe('switched');
  live.drainSound();
  const away = decodeTourcraftRecord(
    encodeTourcraftRecord(content, live.captureResume(), 'VESTA'),
    content
  ).snapshot;
  const restored = await TourcraftSession.create(content, away, 'reverse');
  for (const session of [live, restored]) {
    expect(session.switchToBody('METIS').kind).toBe('switched');
    expect(
      session.snapshot.tourcraft!.residents.find(r => r.slot === 165)
    ).toEqual(placement);
    await session.close();
  }
});
