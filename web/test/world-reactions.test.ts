import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/channel.ts';
import {
  GameplaySession,
  openingPlayer,
  sessionContent
} from '../src/session/index.ts';
import { flightModel, loadSettings } from '../src/settings/index.ts';
import { createSessionResumePersistence } from '../src/shell/resume.ts';
import {
  ReactionLimitError,
  type ReactionLimits
} from '../src/talk/reactionBudget.ts';
import type { TargTalkScript } from '../src/talk/targ.ts';
import { TextTable } from '../src/text/index.ts';
import { World, room } from '../src/world/index.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const world = new World(bundle);
const settings = loadSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const base = sessionContent(
  world,
  bundle,
  flightModel(settings.flight, bundle.flight!, world.groundExtent)
);
const CRYSTAL = 31;
const CENTRE = { x: 1500, y: 63, z: 1500 };
const content = {
  ...base,
  objects: [
    ...base.objects.filter(object => object.slot !== CRYSTAL),
    {
      ...base.objects.find(object => object.slot === CRYSTAL)!,
      origin: CENTRE,
      placement: 'surface' as const,
      room: 0,
      stateFlags: 0
    },
    {
      ...base.objects[0]!,
      id: 'test-shrine',
      origin: CENTRE,
      placement: 'surface' as const,
      region: { approach: 200, name: 'shrine', script: 'shrine' },
      room: 0,
      slot: 64,
      stateFlags: 0,
      vertices: [
        { x: 1000, y: 0, z: 1000 },
        { x: 2000, y: 500, z: 2000 }
      ]
    }
  ]
};
const script = (source: string): TargTalkScript => ({
  name: 'shrine',
  replaces: [],
  source
});
const create = async (
  source: string,
  reactionLimits?: ReactionLimits,
  order?: 'reverse'
) => {
  const session = await GameplaySession.create(
    content,
    { ...openingPlayer(), position: { x: 0, y: 63, z: 0 } },
    new BensonChannel(new TextTable(bundle.text!)),
    undefined,
    order
  );
  session.useTalkScripts(
    [script(source)],
    reactionLimits === undefined ? {} : { reactionLimits }
  );
  return session;
};
const balance = (session: GameplaySession) =>
  session.observations().observations['credits'];
const roundTrip = `
on begin
  ask world to move "energy crystal", "prison"
  ask world to move "energy crystal", "surface"
end begin
on lost item
  ask world for lies item
  if it = "surface" then ask world to pay 1
end lost
on received item
  ask world to pay 10
  tell sound to silence "voice1"
end received
`;

describe('completed world changes and their reactions', () => {
  test('returns the effects of a reaction from the operation that caused it', async () => {
    const session = await create(`
on begin
  tell sound to silence "voice1"
end begin
`);
    expect(session.begin().events).toContainEqual({
      script: { sound: { symbol: 'voice1.control', value: 0 } }
    });
    expect(() => session.captureSaveSnapshot()).not.toThrow();
    expect(session.takeSettled().events).toEqual([]);
  });

  test.each([undefined, 'reverse'] as const)(
    'preserves separate object moves, queries current state, and returns reaction effects once (%s)',
    async order => {
      // Exactly enough for lost and received, charged once across session and host.
      const session = await create(
        roundTrip,
        { events: 2, fuel: 100_000 },
        order
      );
      const before = balance(session);
      const settled = session.begin();
      expect(() => session.captureSaveSnapshot()).not.toThrow();
      expect(settled.worldEvents).toEqual([
        { kind: 'lost', object: CRYSTAL, region: 'shrine' },
        { kind: 'received', object: CRYSTAL, region: 'shrine' }
      ]);
      expect(balance(session)).toBe(Number(before) + 11);
      expect(settled.events).toContainEqual({
        script: { sound: { symbol: 'voice1.control', value: 0 } }
      });
      expect(session.takeSettled().events).toEqual([]);
      expect(session.takeSettled().worldEvents).toEqual([]);
    }
  );

  test('delivers a reaction-generated change during the same step', async () => {
    const session = await create(`
on begin
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to move item, "surface"
end lost
on received item
  ask world to pay 100
end received
`);
    const before = balance(session);
    expect(session.begin().worldEvents.map(event => event.kind)).toEqual([
      'lost',
      'received'
    ]);
    expect(balance(session)).toBe(Number(before) + 100);
    expect(session.advance(1 / 60).worldEvents).toEqual([]);
  });

  test('settles a Save without moving time and restores without replaying events', async () => {
    const session = await create(roundTrip);
    session.begin();
    const elapsed = session.snapshot.elapsed;
    const saved = session.captureSaveSnapshot();
    expect(session.snapshot.elapsed).toBe(elapsed);
    expect(saved.talk?.now).toBe(0);
    const restored = await GameplaySession.restore(
      content,
      new BensonChannel(new TextTable(bundle.text!)),
      saved,
      { scripts: [script(roundTrip)] }
    );
    expect(restored.takeSettled().worldEvents).toEqual([]);
    expect(balance(restored)).toBe(balance(session));
  });

  test('a compound relocation never visits its intermediate surface position', async () => {
    const session = await create('');
    session.place(CENTRE);
    session.teleport(room(5));
    session.takeSettled();
    // Slot 0 is outside the region. Returning from the Room must not briefly
    // re-enter the Shrine at the previously retained surface position.
    session.placeAtObject(0);
    expect(session.takeSettled().worldEvents).toEqual([
      { kind: 'entered', location: { kind: 'surface' } }
    ]);
  });

  test('fetching an object records its departure from a region', async () => {
    const session = await create('');
    expect(session.fetchObject(CRYSTAL).outcome.kind).toBe('fetched');
    expect(session.takeSettled().worldEvents).toContainEqual({
      kind: 'lost',
      object: CRYSTAL,
      region: 'shrine'
    });
  });

  test('stops a chain of fresh Runs, refuses further changes and Saves, and permits restoring the last good Save', async () => {
    const source = `
on begin
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to move item, "surface"
end lost
on received item
  ask world to move item, "prison"
end received
`;
    const session = await create(source, { events: 8, fuel: 100_000 });
    const good = session.captureSaveSnapshot();
    expect(() => session.begin()).toThrow('delivered events');
    expect(session.failure).toBeInstanceOf(ReactionLimitError);
    expect(session.failure?.message).toContain('scripts that ran: shrine;');
    expect(session.failure?.message).toContain('"kind":"received"');
    expect(() => session.advance(1 / 60)).toThrow(ReactionLimitError);
    expect(() => session.place(CENTRE)).toThrow(ReactionLimitError);
    expect(() => session.captureSaveSnapshot()).toThrow(ReactionLimitError);
    const restored = await GameplaySession.restore(
      content,
      new BensonChannel(new TextTable(bundle.text!)),
      good,
      { scripts: [script(source)] }
    );
    expect(restored.failure).toBeUndefined();
    expect(restored.takeSettled().worldEvents).toEqual([]);
  });

  test('settles timer-caused changes before returning from the step', async () => {
    const session = await create(`
on begin
  wait 10 ms
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to pay 100
end lost
`);
    const before = balance(session);
    session.begin();
    expect(session.advance(1 / 60).worldEvents).toEqual([
      { kind: 'lost', object: CRYSTAL, region: 'shrine' }
    ]);
    expect(balance(session)).toBe(Number(before) + 100);
  });

  test.each(['limit', 'fault'])(
    'preserves the durable checkpoint after a %s',
    async failure => {
      const session =
        failure === 'fault'
          ? await create(`
on begin
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to fix "object 250"
end lost
`)
          : await create(
              `
on begin
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to move item, "surface"
end lost
on received item
  ask world to move item, "prison"
end received
`,
              { events: 8, fuel: 100_000 }
            );
      const records = new Map<string, string>();
      const persistence = createSessionResumePersistence({
        encode: () => JSON.stringify(session.captureSaveSnapshot()),
        storage: {
          getItem: key => records.get(key) ?? null,
          removeItem: key => {
            records.delete(key);
          },
          setItem: (key, value) => {
            records.set(key, value);
          }
        }
      });
      persistence.dirty();
      expect(persistence.checkpoint(true).kind).toBe('written');
      const good = [...records];
      expect(() => session.begin()).toThrow(
        failure === 'fault' ? 'shrine on lost' : ReactionLimitError
      );
      persistence.dirty();
      expect(persistence.checkpoint(true).kind).toBe('failed');
      expect([...records]).toEqual(good);
      expect(persistence.checkpoint(true).kind).toBe('disabled');
    }
  );

  test('shares fuel across a chain of short Runs', async () => {
    const session = await create(
      `
on begin
  ask world to move "energy crystal", "prison"
end begin
on lost item
  ask world to move item, "surface"
end lost
on received item
  ask world to move item, "prison"
end received
`,
      { events: 100_000, fuel: 1000 }
    );
    expect(() => session.begin()).toThrow('execution fuel');
    expect(session.failure).toBeInstanceOf(ReactionLimitError);
  });

  test('bounds a single Run that never yields', async () => {
    const session = await create(
      `on begin\nrepeat forever\nask world to pay 1\nend repeat\nend begin`,
      { events: 100, fuel: 100 }
    );
    expect(() => session.begin()).toThrow('execution fuel');
    expect(session.failure?.message).toContain('shrine on begin');
    expect(session.failure).toBeInstanceOf(ReactionLimitError);
  });
});
