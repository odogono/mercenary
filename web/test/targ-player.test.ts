import { join } from 'node:path';
import { expect, test } from 'bun:test';

import { intent, type Intent } from '../src/gameCore/index.ts';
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
import { resumeStorage } from './fixtures/resident.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';

const bundle = await loadPayload();
const settings = requiredSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
const environment = saveEnvironment(bundle, settings);
const open = async (saved?: SaveSnapshot) =>
  (await createWalkabout(bundle, settings, saved, [])).session;

const motion = (session: GameplaySession) =>
  session['ecs'].query({ with: ['occupancy', 'playerMotion'] })!.playerMotion;

const walk = (session: GameplaySession, held: Intent, frames: number) => {
  session.intent = held;
  for (let i = 0; i < frames; i++) {
    session.advance(1 / 50);
  }
};

test('the Room 88 doorway preserves wall contact and the walking interlock through Save and Resume', async () => {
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
    walk(live, intent({ running: true, strafe: -1, turn: 1, walk: 1 }), 12);
    walk(live, intent({ look: 1, walk: -1 }), 9);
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
    walk(live, intent({ walk: 1 }), 1);
    expect(live.captureSaveSnapshot()).toEqual(saved);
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
    walk(session, intent({ walk: 1 }), 2);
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
