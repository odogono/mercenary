import { join } from 'node:path';
import { expect, test } from 'bun:test';

import { intent, type Intent } from '../src/gameCore/index.ts';
import type { GameplaySession } from '../src/session/index.ts';
import {
  SAVE_SCHEMA_VERSION,
  decodeSave,
  encodeSave,
  type SaveSnapshot
} from '../src/session/save.ts';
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
import { resumeStorage } from './fixtures/resident.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const open = async (saved?: SaveSnapshot) =>
  (await createWalkabout(bundle, settings, saved, [])).session;

const addRestoredSessions = async (
  sessions: GameplaySession[],
  encoded: string
) => {
  sessions.push(await open(decodeSave(encoded, environment).snapshot));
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
};

const motion = (session: GameplaySession) =>
  session['ecs'].query({ with: ['occupancy', 'playerMotion'] })!.playerMotion;

const advanceFrames = (
  session: GameplaySession,
  held: Intent,
  frames: number,
  seconds = 1 / 50
) => {
  session.intent = held;
  for (let i = 0; i < frames; i++) {
    session.advance(seconds);
  }
};

test('the Room 88 doorway preserves wall contact and the Step Interlock through Save and Resume', async () => {
  // Captured before moving the player into the World at 21007559.
  const encoded = await Bun.file(
    new URL('./fixtures/targ-walking.save.json', import.meta.url)
  ).text();
  const saved = decodeSave(encoded, environment).snapshot;
  const live = await open();
  const sessions = [live];
  try {
    live.seedRandom(1n);
    // The transient wipe is absent from Saves. Compare settled movement.
    live.doorwayTransitions = false;
    advanceFrames(
      live,
      intent({ running: true, strafe: -1, turn: 1, walk: 1 }),
      12
    );
    advanceFrames(live, intent({ look: 1, walk: -1 }), 9);
    live.recentreLook();
    live.teleport({ id: 1, kind: 'room' });
    live.game = {
      ...live.game,
      player: {
        ...live.game.player,
        heading: (3 * Math.PI) / 2,
        position: { ...live.game.player.position, x: 4056, z: 3200 }
      }
    };
    advanceFrames(live, intent({ walk: 1 }), 1);
    expect(live.captureSaveSnapshot()).toEqual(saved);
    await addRestoredSessions(sessions, encoded);
    for (const session of sessions) {
      expect(session.snapshot).toEqual(live.snapshot);
      expect(session.takeSettled().worldEvents).toEqual([]);
      expect(motion(session)).toMatchObject({
        player: saved.game.player,
        stepInterlock: 2,
        wallContact: 1,
        wallContactLatch: 1
      });
    }
    for (const [frames, held, dt] of [
      [3, intent({}), 1 / 50],
      [30, intent({ strafe: 1 }), 1 / 60],
      [35, intent({ running: true, walk: 1 }), 1 / 50],
      [20, intent({ look: -1, turn: -1, walk: -1 }), 1 / 50]
    ] as const) {
      for (let i = 0; i < frames; i++) {
        const results = sessions.map(session => {
          session.intent = held;
          return session.advance(dt);
        });
        expect(results[1]).toEqual(results[0]);
        expect(results[2]).toEqual(results[0]);
        if (held.strafe !== 0 && i === 0) {
          expect(motion(live).stepInterlock).toBeCloseTo(2 - 20 / 60);
        }
      }
    }
    for (const session of sessions) {
      expect(session.captureSaveSnapshot()).toEqual(live.captureSaveSnapshot());
      expect(motion(session).player).toEqual(session.snapshot.player);
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});

test('the World detaches the input position and keeps previous poses immutable', async () => {
  const session = await open();
  try {
    const position = { ...session.game.player.position, x: 500_000 };
    session.placeInAir(position);
    const before = session.snapshot;
    position.x++;
    expect(motion(session).player.position.x).toBe(position.x - 1);
    expect(Object.isFrozen(before.player)).toBeTrue();
    expect(Object.isFrozen(before.player.position)).toBeTrue();
    advanceFrames(session, intent({ walk: 1 }), 2);
    expect(session.snapshot.player.position.z).not.toBe(
      before.player.position.z
    );
    expect(before.player.position.z).toBe(position.z);
  } finally {
    await session.close();
  }
});

test('equivalent poses reuse the frozen player but a signed zero change survives', async () => {
  const session = await open();
  try {
    const before = session.game.player;
    session.game = {
      ...session.game,
      player: { ...before, position: { ...before.position } }
    };
    expect(session.game.player).toBe(before);
    session.game = { ...session.game, player: { ...before, roll: -0 } };
    expect(motion(session).player.roll).toBe(-0);
    expect(session.captureSaveSnapshot().game.player.roll).toBe(-0);
  } finally {
    await session.close();
  }
});

test('an interrupted walk publishes neither the new pose nor the walking counters', async () => {
  const session = await open();
  try {
    session.teleport({ id: 1, kind: 'room' });
    session.game = { ...session.game, stepInterlock: 2, transitionCooldown: 3 };
    session.takeSettled();
    const before = session.snapshot;
    const ecs = session['ecs'];
    const flush = ecs.flush.bind(ecs);
    ecs.flush = () => {
      flush();
      throw new Error('failed after motion writes');
    };
    session.intent = intent({ walk: 1 });
    expect(() => session.advance(1 / 50)).toThrow('failed after motion writes');
    expect(session.snapshot).toEqual(before);
    expect(motion(session)).toMatchObject({
      player: before.player,
      stepInterlock: 2,
      transitionCooldown: 3
    });
    expect(session['unpresented']).toEqual({ events: [], worldEvents: [] });
    expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
  } finally {
    await session.close();
  }
});

test('Save and Resume continue a Rewired Room’s Room Transition through expiry', async () => {
  const live = await open();
  const sessions = [live];
  try {
    live.teleport({ id: 114, kind: 'room' });
    const encoded = encodeSave({
      environment,
      location: live.snapshot.location,
      savedAt: '2026-12-26T00:00:00.000Z',
      schemaVersion: SAVE_SCHEMA_VERSION,
      snapshot: live.captureSaveSnapshot()
    });
    await addRestoredSessions(sessions, encoded);
    for (const session of sessions) {
      expect(motion(session).transitionCooldown).toBe(10);
      session.advance(1 / 60);
      expect(motion(session).transitionCooldown).toBeCloseTo(10 - 20 / 60);
      advanceFrames(session, intent({}), 25);
      expect(motion(session).transitionCooldown).toBe(0);
      expect(session.captureSaveSnapshot()).toEqual(live.captureSaveSnapshot());
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});

test('a failed Rewired Room arrival preserves the Room, exits and random stream', async () => {
  const session = await open();
  try {
    const before = session.snapshot;
    const random = session['ownRandomState'];
    const ecs = session['ecs'];
    const flush = ecs.flush.bind(ecs);
    ecs.flush = () => {
      const world = flush();
      if (motion(session).transitionCooldown > 0) {
        throw new Error('failed setup');
      }
      return world;
    };
    expect(() => session.teleport({ id: 114, kind: 'room' })).toThrow(
      'failed setup'
    );
    expect(session.snapshot).toEqual(before);
    expect(session['rewired'].has(114)).toBeFalse();
    expect(session['ownRandomState']).toBe(random);
  } finally {
    await session.close();
  }
});

test('walking counters preserve signed zeros across unchanged projections', async () => {
  const session = await open();
  try {
    for (const value of [-0, 0]) {
      session.game = {
        ...session.game,
        stepInterlock: value,
        transitionCooldown: value
      };
      session.game = { ...session.game };
      for (const game of [
        motion(session),
        session.game,
        session.captureSaveSnapshot().game
      ]) {
        expect(game.stepInterlock).toBe(value);
        expect(game.transitionCooldown).toBe(value);
      }
    }
  } finally {
    await session.close();
  }
});

test('the player cannot publish inside another gameplay savepoint', async () => {
  const session = await open();
  try {
    const before = session.game;
    expect(() =>
      session['state'].commit(() => {
        session.game = { ...before, stepInterlock: 2 };
      })
    ).toThrow('outermost');
    expect(session.game).toBe(before);
    expect(motion(session).stepInterlock).toBe(before.stepInterlock);
  } finally {
    await session.close();
  }
});

test('failed placement preserves Free Look and the original pose', async () => {
  const session = await open();
  try {
    advanceFrames(session, intent({ look: 1 }), 3);
    const before = session.game;
    const pitch = session['lookPitch'];
    expect(pitch).not.toBe(0);
    const ecs = session['ecs'];
    const flush = ecs.flush.bind(ecs);
    ecs.flush = () => {
      const world = flush();
      if (motion(session).player.position.x === 500_000) {
        throw new Error('failed placement');
      }
      return world;
    };
    expect(() =>
      session.place({ ...before.player.position, x: 500_000 })
    ).toThrow('failed placement');
    expect(session.game).toBe(before);
    expect(session['lookPitch']).toBe(pitch);
  } finally {
    await session.close();
  }
});

const vehicle = (session: GameplaySession) =>
  session['ecs'].query({ with: ['occupancy', 'playerMotion', 'vehicle'] })!
    .vehicle;

test('block zero and signed throttle survive a vehicle-only change', async () => {
  const session = await open();
  try {
    session.game = { ...session.game, mover: 0 };
    session.game = { ...session.game, throttle: -0 };
    expect(vehicle(session).mover).toBe(0);
    expect(vehicle(session).throttle).toBe(-0);
    const { game } = session.captureSaveSnapshot();
    expect(game.mover).toBe(0);
    expect(game.throttle).toBe(-0);
  } finally {
    await session.close();
  }
});

test('a Dart in flight continues from a pre-migration Save and Session Resume', async () => {
  const encoded = await Bun.file(
    new URL('./fixtures/targ-flight.save.json', import.meta.url)
  ).text();
  const saved = decodeSave(encoded, environment).snapshot;
  const live = await open();
  const sessions = [live];
  try {
    live.seedRandom(1n);
    live.throttleNotchValue(9);
    expect(vehicle(live).throttle).toBe(0);
    live.board(1);
    live.throttleNotchValue(9);
    advanceFrames(live, intent({ pitch: 1 }), 40);
    advanceFrames(live, intent({ turn: 1 }), 10, 1 / 60);
    expect(live.captureSaveSnapshot()).toEqual(saved);
    await addRestoredSessions(sessions, encoded);
    for (const session of sessions) {
      expect(session.snapshot).toEqual(live.snapshot);
      expect(vehicle(session)).toMatchObject({
        mode: 'flying',
        poweramp: false,
        throttle: 8192
      });
      expect(session.takeSettled().worldEvents).toEqual([]);
    }
    for (const [delta, expected, held, frames, dt] of [
      [-1, 4096, intent({ turn: -1 }), 12, 1 / 50],
      [1, 8192, intent({ pitch: -1 }), 5, 1 / 60],
      [0, 0, intent({}), 6, 1 / 50]
    ] as const) {
      for (const session of sessions) {
        if (delta === 0) {
          session.shutThrottle();
        } else {
          session.throttleStep(delta);
        }
        session.intent = held;
        expect(vehicle(session).throttle).toBe(expected);
      }
      for (let i = 0; i < frames; i++) {
        const results = sessions.map(session => session.advance(dt));
        expect(results[1]).toEqual(results[0]);
        expect(results[2]).toEqual(results[0]);
      }
    }
    for (const session of sessions) {
      expect(session.captureSaveSnapshot()).toEqual(live.captureSaveSnapshot());
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});

test('the tumble Mover survives restoration on foot and clears on landing', async () => {
  const live = await open();
  const sessions = [live];
  try {
    live.placeInAir({ ...live.game.player.position, y: 12_000 });
    const saved = live.captureSaveSnapshot();
    expect(saved.game.mover).toBe(9);
    sessions.push(await open(saved));
    for (const session of sessions) {
      expect(vehicle(session).mover).toBe(9);
      expect(session.snapshot.occupancy.kind).toBe('onFoot');
      advanceFrames(session, intent({}), 140);
      expect(vehicle(session).mode).toBe('grounded');
      expect(vehicle(session).mover ?? undefined).toBeUndefined();
      expect(session.captureSaveSnapshot().game.mover).toBeNull();
    }
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});

test('a failed flight Step rolls back the Poweramp reading with the new pose', async () => {
  const session = await open();
  try {
    session.board(1);
    session.throttleNotchValue(9);
    session.carry(session.content.powerampSlot!);
    session.takeSettled();
    session.intent = intent({ pitch: 1 });
    const before = session.game;
    const ecs = session['ecs'];
    const flush = ecs.flush.bind(ecs);
    ecs.flush = () => {
      const world = flush();
      if (
        vehicle(session).poweramp &&
        motion(session).player.speed !== before.player.speed
      ) {
        throw new Error('flight interrupted');
      }
      return world;
    };
    expect(() => session.advance(1 / 50)).toThrow('flight interrupted');
    expect(session.game).toBe(before);
    expect(vehicle(session).poweramp).toBeFalse();
    expect(motion(session).player).toEqual(before.player);
    expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
  } finally {
    await session.close();
  }
});

test('a throttle-only command publishes after the vehicle flush succeeds', async () => {
  const session = await open();
  try {
    session.board(1);
    session.throttleNotchValue(9);
    session.takeSettled();
    const before = session.game;
    const ecs = session['ecs'];
    const flush = ecs.flush.bind(ecs);
    ecs.flush = () => {
      const world = flush();
      if (vehicle(session).throttle === 0) {
        throw new Error('failed throttle');
      }
      return world;
    };
    expect(() => session.shutThrottle()).toThrow('failed throttle');
    expect(session.game).toBe(before);
    expect(session.snapshot.throttleNotch).toBe(9);
    expect(vehicle(session).throttle).toBe(before.throttle);
    expect(() => session.throttleStep(-1)).toThrow('Targ ECS stopped');
  } finally {
    await session.close();
  }
});
