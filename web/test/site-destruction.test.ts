import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/channel.ts';
import { intent } from '../src/gameCore/index.ts';
import { GameplaySession, sessionContent } from '../src/session/index.ts';
import { flightModel, loadSettings } from '../src/settings/index.ts';
import { TALK_SCRIPTS } from '../src/talk/scripts.ts';
import { TextTable } from '../src/text/index.ts';
import { World } from '../src/world/index.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';
import { withoutScript } from './saveCheckpoint.ts';

const bundle = await loadPayload();
const world = new World(bundle);
const settings = loadSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
if (bundle.flight === undefined) {
  throw new Error('the Data Payload is incomplete');
}
const content = sessionContent(
  world,
  bundle,
  flightModel(settings.flight, bundle.flight, world.groundExtent)
);
const rules = bundle.endgame.combat.siteDestruction;
const CELL = 0x1_00_00;

if (bundle.benson === undefined || bundle.text === undefined) {
  throw new Error('the Data Payload is incomplete');
}
const scripts = (): BensonChannel =>
  new BensonChannel(new TextTable(bundle.text!));

/// A craft sitting over one cell, low enough and near enough the middle of it
/// that a shot fired north crosses the band that carries the cell's Site.
///
/// Built rather than flown to: what is under test is the commit path, and the
/// geometry has to be exact for the test to mean what it says. `fire.test.ts`
/// is what proves a craft can be reached by playing.
const overCell = async (
  cell: number,
  altitude?: number,
  sites = rules
): Promise<GameplaySession> => {
  const across = cell & 0x0f;
  const depth = cell >> 4;
  const position = {
    x: across * CELL + 0x70_00,
    y: 0,
    z: depth * CELL + 0x70_00
  };
  const session = await GameplaySession.create(
    { ...content, sites },
    { heading: Math.PI, pitch: 0, position, roll: 0, speed: 0, yawVelocity: 0 },
    scripts()
  );
  // The Talk Scripts answer what the shots do, as in live play.
  session.useTalkScripts(TALK_SCRIPTS);
  session.board(1);
  // The constructor puts a craft on the ground, so an altitude under test has
  // to be set after it rather than asked for.
  if (altitude !== undefined) {
    session.game = {
      ...session.game,
      player: {
        ...session.game.player,
        position: { ...session.game.player.position, y: altitude }
      }
    };
  }
  return session;
};

/// Fires and gives the shot the one frame it needs to reach the Site.
const bomb = (session: GameplaySession): readonly unknown[] => {
  session.fire();
  return session.advance(1 / 20).events;
};

const cellWhere = (predicate: (byte: number) => boolean): number =>
  rules.initialTable.findIndex(predicate);

const mechanoidCell = cellWhere(
  byte =>
    (byte & rules.mechanoidMask) !== 0 &&
    (byte & rules.neutralMask) === 0 &&
    (byte & rules.lowIdMask) !== 0
);
const neutralCell = cellWhere(byte => (byte & rules.neutralMask) !== 0);

describe('a shot that reaches the city', () => {
  test('a fault after counting rolls back the strike and stops play and Save capture', async () => {
    const session = await overCell(mechanoidCell, undefined, {
      ...rules,
      factionObjective: {
        ...rules.factionObjective,
        get threshold(): number {
          throw new Error('failed during strike');
        }
      }
    });
    const before = session.observations().observations;
    expect(() => bomb(session)).toThrow('failed during strike');
    expect(session.failure?.message).toContain('Targ ECS stopped');
    const after = session.observations().observations;
    expect(after['destroyedCells']).toEqual(before['destroyedCells']);
    expect(after['mechanoidDestroyed']).toEqual(before['mechanoidDestroyed']);
    expect(() => session.advance(1 / 20)).toThrow('Targ ECS stopped');
    expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
    await session.close();
  });

  test('a failure removing the projectile rolls back the Site strike and withholds the impact', async () => {
    const session = await overCell(mechanoidCell);
    try {
      session.fire();
      session.takeSettled();
      const before = session.observations().observations;
      const residents = session['residents'];
      const place = residents.place.bind(residents);
      residents.place = (slot, where) => {
        place(slot, where);
        if (slot === rules.projectileSlot && where.kind === 'gone') {
          throw new Error('failed removing shot');
        }
      };
      expect(() => session.advance(1 / 20)).toThrow('failed removing shot');
      const after = session.observations().observations;
      expect(after['destroyedCells']).toEqual(before['destroyedCells']);
      expect(after['mechanoidDestroyed']).toEqual(before['mechanoidDestroyed']);
      expect(session.residenceOf(rules.projectileSlot).kind).toBe('surface');
      expect(session['playerShot']).toBeDefined();
      expect(session['impact']).toBeUndefined();
      expect(session['unpresented']).toEqual({ events: [], worldEvents: [] });
      expect(() => session.captureSaveSnapshot()).toThrow('Targ ECS stopped');
    } finally {
      await session.close();
    }
  });

  test('destroys the Site it lands on and asks for the impact', async () => {
    const session = await overCell(mechanoidCell);

    const events = bomb(session);
    const observed = session.observations().observations;

    expect(events).toContainEqual({ impact: { sound: rules.impactSound } });
    expect(observed['destroyedCells']).toBe(
      mechanoidCell.toString(16).padStart(2, '0')
    );
    expect(observed['mechanoidDestroyed']).toBe(1);
    // The shot is spent on the Site rather than flying through it.
    expect(session.residenceOf(rules.projectileSlot).kind).toBe('gone');
  });

  test('starts the Faction Reaction the Site carries', async () => {
    const session = await overCell(mechanoidCell);
    session.fire();
    const { worldEvents } = session.advance(1 / 20);

    expect(worldEvents).toContainEqual(
      expect.objectContaining({
        cell: mechanoidCell,
        kind: 'destroyed',
        reacting: true
      })
    );
  });

  test('will not fire again while the impact is still playing', async () => {
    const session = await overCell(mechanoidCell);
    bomb(session);

    expect(session.fire().outcome).toEqual({ kind: 'impactActiveRefused' });
  });

  test('counts a neutral Site for nobody', async () => {
    const session = await overCell(neutralCell);

    bomb(session);
    const observed = session.observations().observations;

    expect(observed['destroyedCells']).toBe(
      neutralCell.toString(16).padStart(2, '0')
    );
    expect(observed['palyarDestroyed']).toBe(0);
    expect(observed['mechanoidDestroyed']).toBe(0);
  });

  test('does not count the same Site twice', async () => {
    const session = await overCell(mechanoidCell);
    bomb(session);
    // Wait out the impact so firing is allowed again.
    session.advance(rules.impactFrames / 20);

    bomb(session);

    expect(session.observations().observations['mechanoidDestroyed']).toBe(1);
  });

  test('destroys a Site it reaches from over the next cell, and tells nobody', async () => {
    // The Reference Build draws only the cell the player is in, so a player
    // there could not see the building this shot reaches, let alone aim at it.
    // The branch is pinned because it is what the engine does, and because this
    // implementation draws a wider neighbourhood and can therefore reach it.
    //
    // Standing past this cell's band, pointing along the across axis, so the
    // shot leaves the cell entirely before it reaches a band it can strike.
    const across = mechanoidCell & 0x0f;
    const depth = mechanoidCell >> 4;
    const session = await overCell(mechanoidCell);
    session.game = {
      ...session.game,
      player: {
        ...session.game.player,
        heading: (3 * Math.PI) / 2,
        position: {
          ...session.game.player.position,
          x: across * CELL + 40_000,
          z: depth * CELL + 0x70_00
        }
      }
    };
    const struck = (depth << 4) | (across + 1);

    session.fire();
    session.advance(rules.impactFrames / 20);
    const observed = session.observations().observations;

    // The Site in the next cell is gone, and neither faction was told.
    expect(observed['destroyedCells']).toBe(
      struck.toString(16).padStart(2, '0')
    );
    expect(observed['mechanoidDestroyed']).toBe(0);
    expect(observed['palyarDestroyed']).toBe(0);
  });

  test('passes over the city when it is flying too high', async () => {
    // Above the altitude the hit test allows, and still inside the band.
    const session = await overCell(
      mechanoidCell,
      rules.altitudeMidByteLimit * 0x1_00
    );

    bomb(session);

    expect(session.observations().observations['destroyedCells']).toBe('');
  });
});

/// Runs a session on, skipping messages the way a player would, until
/// `until` holds or the patience runs out.
const runOn = (
  session: GameplaySession,
  until: () => boolean,
  seconds = 60
): boolean => {
  for (let tick = 0; tick < seconds; tick += 1) {
    session.advance(1);
    session.skipMessage();
    if (until()) {
      return true;
    }
  }
  return false;
};

describe('the Attack State a Faction Reaction sets', () => {
  /// The one Site whose reaction sends a craft after the player every time
  /// rather than sometimes: the generic reactions roll for it.
  const advertCell = rules.reactions.find(row => row.lowId === 5)!.cells[0]!;

  test('sends a craft after the player', async () => {
    const session = await overCell(advertCell);
    expect(session.observations().observations['attackingShip']).toBeFalse();

    bomb(session);
    const attacked = runOn(
      session,
      () => session.observations().observations['attackingShip'] === true
    );

    expect(attacked).toBeTrue();
  });

  test('ends with the craft lost and the session still being played', async () => {
    const session = await overCell(advertCell);
    bomb(session);
    runOn(
      session,
      () => session.observations().observations['attackingShip'] === true
    );

    // Sit still and let it find them. It does.
    const settled = runOn(
      session,
      () => session.observations().observations['attackingShip'] === false
    );
    const after = session.observations().observations;

    expect(settled).toBeTrue();
    expect(session.snapshot.bensonMessage?.completedText).toContain(
      'SHIP DESTROYED'
    );
    // Which is a craft lost, and nothing more than that.
    expect(after['endingPhase']).toBe(0);
  });
});

describe('a shot fired with the Anti Time Bomb aboard', () => {
  test('shows the impact and leaves the Site standing', async () => {
    const session = await overCell(mechanoidCell);
    session.carry(rules.restorationSlot);

    const events = bomb(session);
    const observed = session.observations().observations;

    // The impact happens either way; what does not happen is the destruction.
    expect(events).toContainEqual({ impact: { sound: rules.impactSound } });
    expect(observed['destroyedCells']).toBe('');
    expect(observed['mechanoidDestroyed']).toBe(0);
    expect(observed['palyarDestroyed']).toBe(0);
  });

  test('leaves the Site able to react when it is next destroyed', async () => {
    const session = await overCell(mechanoidCell);
    session.carry(rules.restorationSlot);
    bomb(session);
    session.advance(rules.impactFrames / 20);

    // Put it down and try again: nothing was spent the first time.
    session.drop();
    bomb(session);
    const observed = session.observations().observations;

    expect(observed['destroyedCells']).toBe(
      mechanoidCell.toString(16).padStart(2, '0')
    );
    expect(observed['mechanoidDestroyed']).toBe(1);
  });
});

describe('a Save taken while a Site is still coming apart', () => {
  test('carries the impact, the ledger and the counters through', async () => {
    const session = await overCell(mechanoidCell);
    bomb(session);
    const before = session.observations().observations;

    const restored = await GameplaySession.restore(
      content,
      session.benson,
      session.captureSaveSnapshot()
    );

    expect(withoutScript(restored.observations().observations)).toEqual(
      withoutScript(before)
    );
    // Including the refusal the impact is still causing.
    expect(restored.fire().outcome).toEqual({ kind: 'impactActiveRefused' });

    // And it comes apart on the same frame it would have.
    restored.advance(rules.impactFrames / 20);
    session.advance(rules.impactFrames / 20);
    // The reaction's Benson Script, lost at the Save, sets its engine flag
    // only in the session that kept running.
    const { engineFlags: _restored, ...after } = withoutScript(
      restored.observations().observations
    );
    const { engineFlags: _kept, ...expected } = withoutScript(
      session.observations().observations
    );
    expect(after).toEqual(expected);
    expect(restored.fire().outcome).toEqual({ kind: 'fired' });
  });
});

describe('a shot that reaches the object it can start a script on', () => {
  const hits = bundle.endgame.combat.objectHits;
  const target = hits.targetSlots.at(-1)!;

  /// Stands the craft just short of the object, pointing at it, outside the
  /// city so the Site families cannot claim the shot first.
  const facingTheObject = async (): Promise<GameplaySession> => {
    const at = world.objects.find(object => object.slot === target)!.origin;
    const session = await GameplaySession.create(
      content,
      {
        heading: Math.PI,
        pitch: 0,
        position: { x: at.x, y: at.y, z: at.z - 4096 },
        roll: 0,
        speed: 0,
        yawVelocity: 0
      },
      scripts()
    );
    session.useTalkScripts(TALK_SCRIPTS);
    session.board(1);
    session.game = {
      ...session.game,
      player: {
        ...session.game.player,
        position: { x: at.x, y: at.y, z: at.z - 4096 }
      }
    };
    return session;
  };

  test('starts the decoded script and puts the object out of the world', async () => {
    const session = await facingTheObject();
    session.adjust({ attackingShip: true });

    session.fire();
    const { events, worldEvents } = session.advance(1 / 20);
    const observed = session.observations().observations;

    expect(events).toContainEqual({ impact: { sound: hits.sound } });
    expect(observed[`objectRoom.${target}`]).toBe(0xff);
    // Any object hit calls off the attack, whichever object it was.
    expect(observed['attackingShip']).toBeFalse();
    // The Talk Scripts hear which object it was.
    expect(worldEvents).toContainEqual({ kind: 'struck', object: target });
    // And the shot is spent.
    expect(session.residenceOf(rules.projectileSlot).kind).toBe('gone');
  });
});

/// The claim the whole milestone is built around, in one place.
///
/// The Reference Build has a Defeat, and none of these reach it: a shot that
/// finds nothing, a Site destroyed, a craft lost to a hostile, the player shot
/// down on foot, and a craft flown into the ground. the Ending phase is the latch
/// an Ending sets, and every one of these leaves it alone.
/// One way combat can go wrong, and the latch it must not set.
const surviving = (name: string, play: (session: GameplaySession) => void) => {
  test(name, async () => {
    const session = await overCell(mechanoidCell);
    expect(session.observations().observations['endingPhase']).toBe(0);

    play(session);

    expect(session.observations().observations['endingPhase']).toBe(0);
  });
};

describe('no combat failure this milestone can reach is an Ending', () => {
  surviving('a shot that expires having reached nothing', session => {
    // Pointed away from the city, so it runs its lifecycle out.
    session.game = {
      ...session.game,
      player: {
        ...session.game.player,
        position: { x: 2_000_000, y: 0, z: 2_000_000 }
      }
    };
    session.fire();
    session.advance(bundle.endgame.combat.fire.lifecycleFrames / 20);
  });

  surviving('a Site destroyed and reacted to', session => {
    bomb(session);
    for (let tick = 0; tick < 40; tick += 1) {
      session.advance(1);
      session.skipMessage();
    }
  });

  surviving('a craft flown into the ground', session => {
    session.throttleNotchValue(10);
    // Up first, because a craft already on the ground cannot be flown into it.
    for (let frame = 0; frame < 200; frame += 1) {
      session.intent = intent({ pitch: 1 });
      session.advance(1 / 20);
      if (session.snapshot.player.position.y > 200_000) {
        break;
      }
    }
    for (let frame = 0; frame < 400; frame += 1) {
      session.intent = intent({ pitch: -1 });
      session.advance(1 / 20);
      if (session.occupancy.kind === 'onFoot') {
        break;
      }
    }

    // It ends on foot, which is a crash rather than an Ending.
    expect(session.observations().observations['occupancy']).toBe(0x80);
  });
});
