import { intent } from '../src/gameCore/index.ts';
import type { Bundle } from '../src/payload/documents.ts';
import type { SaveSnapshot } from '../src/session/save.ts';
import { SiteLedger, openTargWorld } from '../src/session/sites.ts';
import type { Settings } from '../src/settings/index.ts';
import { FixedStepClock } from '../src/shell/clock.ts';
import { createWalkabout } from '../src/shell/session.ts';
import { ESCAPE, REACTIONS, TALK_SCRIPTS } from '../src/talk/scripts.ts';
import { positionOverCell } from '../test/site-position.ts';

type Rules = Bundle['endgame']['combat']['siteDestruction'];

export const sweep = async (rules: Rules) => {
  // Group operations to reduce timer quantisation, particularly on fast ledgers.
  const count = 16;
  const start = performance.now();
  const worlds = [];
  for (let i = 0; i < count; i++) {
    worlds.push(await openTargWorld());
  }
  const allocation = performance.now();
  try {
    const ledgers = worlds.map(world => new SiteLedger(world, rules));
    const strikes = performance.now();
    for (const sites of ledgers) {
      for (const cell of rules.initialTable.keys()) {
        sites.strike(cell, { playerCell: cell, restorationCarried: false });
      }
    }
    const restores = performance.now();
    for (const sites of ledgers) {
      for (const cell of rules.initialTable.keys()) {
        sites.strike(cell, { playerCell: cell, restorationCarried: true });
      }
    }
    const end = performance.now();
    if (ledgers.some(sites => sites.destroyedCells().length !== 0)) {
      throw new Error('Anti Time Bomb left destroyed Sites');
    }
    return {
      allocateMs: (strikes - allocation) / count,
      restorationMs: (end - restores) / count,
      strikeMs: (restores - strikes) / count,
      sweepMs: (end - allocation) / count,
      worldMs: (allocation - start) / count
    };
  } finally {
    for (const world of worlds) {
      await world.close();
    }
  }
};

const frame = FixedStepClock.stepSeconds;

/// Turn the Dart at speed with a Player Projectile in flight. Keep setup,
/// firing and validation outside the Step timings.
export const flightWorkload = async (bundle: Bundle, settings: Settings) => {
  const { session } = await createWalkabout(bundle, settings, undefined, []);
  try {
    session.seedRandom(1n);
    session.board(1);
    session.placeInAir({ ...session.game.player.position, y: 12_000 });
    session.throttleNotchValue(9);
    session.intent = intent({ turn: 1 });
    for (let i = 0; i < 60; i++) {
      session.advance(frame);
    }
    const before = session.game.player;
    if (session.fire().outcome.kind !== 'fired') {
      throw new Error('Dart could not fire');
    }
    let slowestFlightStepMs = 0;
    let elapsed = 0;
    const steps = 60;
    for (let i = 0; i < steps; i++) {
      const start = performance.now();
      session.advance(frame);
      const duration = performance.now() - start;
      elapsed += duration;
      slowestFlightStepMs = Math.max(slowestFlightStepMs, duration);
    }
    const after = session.game.player;
    if (
      session.game.mode !== 'flying' ||
      after.heading === before.heading ||
      after.position.z === before.position.z
    ) {
      throw new Error('Dart did not turn in flight');
    }
    return { flightStepMs: elapsed / steps, slowestFlightStepMs };
  } finally {
    await session.close();
  }
};

export const combatWorkload = async (bundle: Bundle, settings: Settings) => {
  const rules = bundle.endgame.combat.siteDestruction;
  const initial = (await createWalkabout(bundle, settings, undefined, []))
    .session;
  initial.board(1);
  initial.seedRandom(1n);
  const snapshot = initial.captureSaveSnapshot();
  await initial.close();
  const saved: SaveSnapshot = {
    ...snapshot,
    combat: {
      ...snapshot.combat!,
      mechanoidDestroyed: rules.factionObjective.threshold - 2
    }
  };
  const scripts = TALK_SCRIPTS.filter(
    script => script.name === REACTIONS || script.name === ESCAPE
  );
  return async () => {
    const { session } = await createWalkabout(bundle, settings, saved, scripts);
    const events: string[] = [];
    const lines = new Set<string>();
    let slowestCombatStepMs = 0;
    let advanceMs = 0;
    let steps = 0;
    const advance = () => {
      const start = performance.now();
      const settled = session.advance(frame);
      const duration = performance.now() - start;
      slowestCombatStepMs = Math.max(slowestCombatStepMs, duration);
      advanceMs += duration;
      steps++;
      for (const event of settled.worldEvents) {
        events.push(event.kind);
      }
      const line = settled.snapshot.bensonMessage?.completedText;
      if (line) {
        lines.add(line.trim());
      }
    };
    const bomb = (cell: number) => {
      positionOverCell(session, cell);
      if (session.fire().outcome.kind !== 'fired') {
        throw new Error('Shot refused');
      }
      for (let i = 0; i < (rules.impactFrames + 2) * 3; i++) {
        advance();
      }
    };
    try {
      // Novabill and Walton queue reports. Restore and destroy spent Novabill,
      // then hit Sabins Cube to reach gratitude without spending its reaction.
      bomb(131);
      bomb(6);
      session.carry(rules.restorationSlot);
      bomb(131);
      session.drop(rules.restorationSlot);
      bomb(131);
      bomb(60);
      for (let i = 0; i < 60 / frame; i++) {
        advance();
      }
      if (
        events.filter(e => e === 'destroyed' || e === 'gratitude').join(',') !==
          'destroyed,destroyed,destroyed,destroyed,gratitude' ||
        !lines.has('NOVABILL - WELL DONE,') ||
        !lines.has('THE WALTON MONUMENT') ||
        !lines.has('MESSAGE FROM PALYARS')
      ) {
        throw new Error(JSON.stringify({ events, lines: [...lines] }));
      }
      return { combatStepMs: advanceMs / steps, slowestCombatStepMs };
    } finally {
      await session.close();
    }
  };
};

/// Time each command separately, outside setup and validation. Each Drop
/// leaves the same object available for the next Take.
export const residentWorkload = async (bundle: Bundle, settings: Settings) => {
  const { session } = await createWalkabout(bundle, settings, undefined, []);
  try {
    if (session.fetchObject(25).outcome.kind !== 'fetched') {
      throw new Error('Missing Resident workload');
    }
    session.takeSettled();
    const count = 256;
    let takeMs = 0;
    let dropMs = 0;
    for (let i = 0; i < count; i++) {
      const start = performance.now();
      const taken = session.reach('take');
      const middle = performance.now();
      const dropped = session.drop();
      const end = performance.now();
      if (
        taken.outcome.kind !== 'took' ||
        taken.outcome.slot !== 25 ||
        dropped.outcome.kind !== 'dropped' ||
        dropped.outcome.slot !== 25
      ) {
        throw new Error('Resident command refused');
      }
      takeMs += middle - start;
      dropMs += end - middle;
      session.takeSettled();
    }
    const slots = [...session.snapshot.residence.keys()].filter(
      slot => session.fetchObject(slot).outcome.kind === 'fetched'
    );
    if (slots.length !== 43) {
      throw new Error('Resident workload changed');
    }
    session.takeSettled();
    const batches = 16;
    const before = performance.now();
    for (let i = 0; i < batches; i++) {
      const { player } = session.game;
      session.game = {
        ...session.game,
        player: {
          ...player,
          position: { ...player.position, x: player.position.x + 1 }
        }
      };
      for (const slot of slots) {
        if (session.fetchObject(slot).outcome.kind !== 'fetched') {
          throw new Error('Placement refused');
        }
      }
    }
    const bulkPlacementMs = (performance.now() - before) / batches;
    return { bulkPlacementMs, dropMs: dropMs / count, takeMs: takeMs / count };
  } finally {
    await session.close();
  }
};
