import { join } from 'node:path';
import { expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/index.ts';
import { intent } from '../src/gameCore/index.ts';
import {
  GameplaySession,
  openingPlayer,
  sessionContent
} from '../src/session/index.ts';
import { decodeSave, type SaveSnapshot } from '../src/session/save.ts';
import { bensonPacing, flightModel } from '../src/settings/index.ts';
import {
  SESSION_RESUME_STORAGE_KEY,
  createSessionResumePersistence,
  readSessionResume,
  restoreSessionResume
} from '../src/shell/resume.ts';
import {
  createWalkabout,
  requiredSettings,
  saveEnvironment
} from '../src/shell/session.ts';
import { TextTable } from '../src/text/index.ts';
import { World } from '../src/world/index.ts';
import { residentSave, resumeStorage } from './fixtures/resident.ts';
import { failFlushWhen } from './fixtures/targFlush.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const open = async (snapshot?: SaveSnapshot) =>
  (await createWalkabout(bundle, settings, snapshot, [])).session;

const reverse = async (snapshot?: SaveSnapshot) => {
  const world = new World(bundle);
  const content = sessionContent(
    world,
    bundle,
    flightModel(settings.flight, bundle.flight!, world.groundExtent)
  );
  const channel = new BensonChannel(
    new TextTable(bundle.text!),
    bensonPacing(settings)
  );
  return snapshot === undefined
    ? GameplaySession.create(
        content,
        openingPlayer(),
        channel,
        undefined,
        'reverse'
      )
    : GameplaySession.restore(content, channel, snapshot, undefined, 'reverse');
};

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

const occupiedEntity = (session: GameplaySession) =>
  session['ecs'].query({ with: ['occupancy', 'carriedStack'] })!.occupancy
    .craft;

test.each([
  ['forward', open],
  ['reverse', reverse]
] as const)(
  'Targ %s allocation preserves selected Drop, re-Take and tail order across a pre-ECS Resident Save and Session Resume',
  async (_, start) => {
    const encoded = await residentSave('targ-resident');
    const saved = decodeSave(encoded, environment).snapshot;
    const sessions: GameplaySession[] = [];
    try {
      const live = await start();
      sessions.push(live);
      live.seedRandom(1n);
      for (const slot of [25, 46, 20]) {
        take(live, slot);
      }
      dropped(live, 46, 46);
      sessions.push(await start(saved));
      const resume = await restoreSessionResume(
        readSessionResume(
          resumeStorage(SESSION_RESUME_STORAGE_KEY, encoded),
          environment
        ),
        start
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
  }
);

test('one entity per slot owns placement and independent bits, the session stack references those entities', async () => {
  const session = await reverse();
  try {
    const ecs = session['ecs'];
    const rows = ecs.queryAll({
      with: ['resident', 'objectFlags', 'placement']
    });
    const slots = new Set(session.content.objects.map(object => object.slot));
    expect(rows.length).toBe(slots.size);
    expect(new Set(rows.map(row => row.resident.slot))).toEqual(slots);
    const before = session.snapshot;
    take(session, 25);
    take(session, 46);
    const stack = ecs.queryAll({ with: ['carriedStack', 'factionCounts'] });
    expect(stack).toHaveLength(1);
    const ids = [25, 46].map(
      slot => rows.find(row => row.resident.slot === slot)!.id
    );
    expect(stack[0]!.carriedStack.members).toEqual(ids);
    const item = rows.find(row => row.resident.slot === 46)!;
    expect(item.objectFlags.bits).toBe(8);
    expect(session.snapshot.objectFlags.get(46)).toBe(0x88);
    expect(before.carriedStack).toEqual([]);
    expect(before.objectFlags.get(46)).toBe(8);
    dropped(session, 46);
    expect(session.residenceOf(46)).toEqual(item.placement.where);
  } finally {
    await session.close();
  }
});

test.each(['Take', 'Drop', 'Boarding', 'Reach Boarding', 'Leave'])(
  '%s rolls back on a failed flush and preserves the good checkpoint',
  async operation => {
    const session = await open();
    try {
      take(session, 25);
      if (operation === 'Reach Boarding') {
        expect(session.placeAtObject(1).kind).toBe('placed');
        session.takeSettled();
      }
      if (operation === 'Leave') {
        session.board(1);
        session.takeSettled();
      }
      const before = session.snapshot;
      let record: string | null = null;
      const persistence = createSessionResumePersistence({
        encode: () => JSON.stringify(session.captureSaveSnapshot()),
        storage: {
          getItem: () => record,
          removeItem: () => {
            record = null;
          },
          setItem: (_, value) => {
            record = value;
          }
        }
      });
      persistence.dirty();
      expect(persistence.checkpoint(true).kind).toBe('written');
      const good = record;
      const ecs = session['ecs'];
      const flush = ecs.flush.bind(ecs);
      ecs.flush = () => {
        flush();
        throw new Error('failed after Resident writes');
      };
      expect(() => {
        if (operation === 'Take') {
          session.takeObject(46);
        } else if (operation === 'Drop') {
          session.drop();
        } else if (operation === 'Reach Boarding') {
          session.reach('board');
        } else if (operation === 'Leave') {
          session.leaveCraft();
        } else {
          session.board(1);
        }
      }).toThrow('failed after Resident writes');
      expect(session.snapshot).toEqual(before);
      expect(session['unpresented']).toEqual({ events: [], worldEvents: [] });
      expect(() => session.advance(1 / 60)).toThrow('Targ ECS stopped');
      expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
      persistence.dirty();
      expect(persistence.checkpoint(true).kind).toBe('failed');
      expect(record).toBe(good);
    } finally {
      await session.close();
    }
  }
);

test('a failed crash ejection keeps the Dart occupied and unplaced', async () => {
  const session = await open();
  try {
    session.board(1);
    session.placeInAir({ ...session.game.player.position, y: 0x4_00 });
    session.throttleNotchValue(9);
    session.intent = intent({ pitch: -1 });
    const dart = occupiedEntity(session);
    const ecs = session['ecs'];
    const flightState = () => ecs.query({ with: ['flightState'] })!.flightState;
    let beforeEjection = session.game;
    failFlushWhen(session, 'failed after crash parking', () => {
      // The proposed touchdown and cleared Occupancy must share this flush.
      if (
        flightState().touchdown !== 'crashed' ||
        session.occupancy.kind !== 'onFoot'
      ) {
        return false;
      }
      beforeEjection = session.game;
      return true;
    });
    expect(() => {
      for (let frame = 0; frame < 500; frame++) {
        session.advance(1 / 50);
      }
    }).toThrow('failed after crash parking');
    expect(beforeEjection.mode).toBe('flying');
    expect(session.game).toBe(beforeEjection);
    expect(flightState().mode).toBe('flying');
    expect(flightState().touchdown ?? undefined).toBeUndefined();
    expect(flightState().throttle).toBe(beforeEjection.throttle);
    expect(session.snapshot.player).toEqual(beforeEjection.player);
    expect(ecs.query({ with: ['playerMotion'] })!.playerMotion.player).toEqual(
      beforeEjection.player
    );
    expect(occupiedEntity(session)).toBe(dart);
    expect(session.occupancy).toEqual({ kind: 'aboard', slot: 1 });
    expect(session.game.craft).toBe(1);
    expect(session.residenceOf(1)).toEqual({ kind: 'gone' });
    expect(session['unpresented']).toEqual({ events: [], worldEvents: [] });
    expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
  } finally {
    await session.close();
  }
});

test('reading an unknown slot is harmless and Boarding it cannot create a Resident', async () => {
  const session = await open();
  try {
    const before = session.snapshot;
    expect(session.residenceOf(999)).toEqual({ kind: 'surface' });
    expect(session.takeObject(999).outcome.kind).toBe('missing');
    expect(() => session.board(999)).toThrow('Unknown Resident slot 999');
    expect(session.snapshot).toEqual(before);
  } finally {
    await session.close();
  }
});

test.each([
  ['forward', open],
  ['reverse', reverse]
] as const)(
  'Targ %s allocation restores the pre-Phase 3 Dart through Save and Resume and keeps the parked pose',
  async (_, start) => {
    const encoded = await Bun.file(
      new URL('./fixtures/targ-occupancy.save.json', import.meta.url)
    ).text();
    const saved = decodeSave(encoded, environment).snapshot;
    const live = await start();
    const sessions = [live];
    try {
      live.seedRandom(1n);
      live.board(1);
      live.takeSettled();
      live.game = {
        ...live.game,
        player: {
          ...live.game.player,
          heading: 1.25,
          position: { ...live.game.player.position, x: 555_555 }
        }
      };
      sessions.push(await start(saved));
      const resume = await restoreSessionResume(
        readSessionResume(
          resumeStorage(SESSION_RESUME_STORAGE_KEY, encoded),
          environment
        ),
        start
      );
      if (resume.kind !== 'restored') {
        throw new Error(JSON.stringify(resume));
      }
      sessions.push(resume.session);
      for (const session of sessions) {
        expect(session.captureSaveSnapshot()).toEqual(saved);
        expect(session.takeSettled().worldEvents).toEqual([]);
        const ecs = session['ecs'];
        const dart = ecs.query({
          where: [['resident', 'slot', 1]],
          with: ['resident']
        })!;
        expect(occupiedEntity(session)).toBe(dart.id);
        expect(session.leaveCraft()).toEqual({ events: ['tone'], slot: 1 });
        expect(session.takeSettled().worldEvents).toEqual([
          { craft: 1, kind: 'left' }
        ]);
        expect(occupiedEntity(session) ?? null).toBeNull();
        expect(session.game.craft).toBeUndefined();
        expect(session.residenceOf(1)).toMatchObject({
          at: { x: 555_555 },
          heading: 1.25,
          kind: 'surface'
        });
        expect(session.leaveCraft()).toBeUndefined();
        session.game = {
          ...session.game,
          player: { ...session.game.player, heading: 0 }
        };
        expect(session.reach('board', 1)).toEqual({
          events: ['tone'],
          outcome: { kind: 'boarded', slot: 1 }
        });
        expect(session.game.player.heading).toBe(1.25);
        expect(session.game.craft).toBe(1);
        expect(occupiedEntity(session)).toBe(dart.id);
        expect(session.residenceOf(1)).toEqual({ kind: 'gone' });
        expect(session.takeSettled().worldEvents).toEqual([
          { craft: 1, kind: 'boarded' }
        ]);
        expect(session.reach('board', 1)).toEqual({
          events: [],
          outcome: { kind: 'alreadyAboard' }
        });
        expect(session.takeSettled().worldEvents).toEqual([]);
        session.advance(1 / 60);
      }
      for (const other of sessions.slice(1)) {
        expect(other.captureSaveSnapshot()).toEqual(live.captureSaveSnapshot());
      }
    } finally {
      await Promise.all(sessions.map(session => session.close()));
    }
  }
);

test('slot zero remains aboard when replacing movement state and is distinct from on foot', async () => {
  const session = await open();
  try {
    expect(session.observations().observations['occupancy']).toBe(0x80);
    session.board(0);
    session.game = { ...session.game, craft: undefined, mode: 'flying' };
    expect(session.leaveCraft()).toBeUndefined();
    expect(session.game.craft).toBe(0);
    expect(session.observations().observations['occupancy']).toBe(0);
    expect(session.captureSaveSnapshot().game.craft).toBe(0);
    session.game = { ...session.game, mode: 'grounded' };
    expect(session.leaveCraft()?.slot).toBe(0);
    expect(session.observations().observations['occupancy']).toBe(0x80);
    expect(session.captureSaveSnapshot().game.craft).toBeNull();
  } finally {
    await session.close();
  }
});
