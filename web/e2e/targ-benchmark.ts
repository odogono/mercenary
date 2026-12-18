import type { Bundle } from '../src/payload/documents.ts';
import type { SaveSnapshot } from '../src/session/save.ts';
import { SiteLedger, openTargWorld } from '../src/session/sites.ts';
import type { Settings } from '../src/settings/index.ts';
import { FixedStepClock } from '../src/shell/clock.ts';
import { createWalkabout } from '../src/shell/session.ts';
import { ESCAPE, REACTIONS, TALK_SCRIPTS } from '../src/talk/scripts.ts';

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
      session.game = {
        ...session.game,
        player: {
          ...session.game.player,
          heading: Math.PI,
          pitch: 0,
          position: {
            x: (cell & 15) * 65_536 + 0x70_00,
            y: 0,
            z: (cell >> 4) * 65_536 + 0x70_00
          },
          roll: 0,
          speed: 0,
          yawVelocity: 0
        }
      };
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

/// Pause with both Walkabouts reachable so CDP can sample the overlap.
export const replacements = async (bundle: Bundle, settings: Settings) => {
  let current = await createWalkabout(bundle, settings);
  const saved = current.session.captureSaveSnapshot();
  let next: typeof current | undefined;
  return {
    async build(load: boolean) {
      next = await createWalkabout(bundle, settings, load ? saved : undefined);
    },
    async close() {
      await current.session.close();
    },
    async commit() {
      if (!next) {
        throw new Error('No candidate');
      }
      const old = current;
      current = next;
      next = undefined;
      await old.session.close();
    }
  };
};
