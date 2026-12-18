import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';

import { BensonChannel } from '../src/benson/channel.ts';
import {
  GameplaySession,
  openingPlayer,
  sessionContent,
  type PresentationEvent,
  type SessionContent
} from '../src/session/index.ts';
import {
  SAVE_SCHEMA_VERSION,
  decodeSave,
  encodeSave,
  type SaveSnapshot
} from '../src/session/save.ts';
import { SiteLedger, openTargWorld } from '../src/session/sites.ts';
import type { WorldEvent } from '../src/session/worldEvents.ts';
import {
  bensonPacing,
  flightModel,
  loadSettings
} from '../src/settings/index.ts';
import {
  SESSION_RESUME_STORAGE_KEY,
  createSessionResumePersistence,
  readSessionResume,
  restoreSessionResume,
  type SessionResumeStorage
} from '../src/shell/resume.ts';
import { saveEnvironment } from '../src/shell/session.ts';
import { COMMERCE, ESCAPE, REACTIONS } from '../src/talk/scripts.ts';
import type { TargTalkScript } from '../src/talk/targ.ts';
import type { WorldPort } from '../src/talk/worldPort.ts';
import { TextTable } from '../src/text/index.ts';
import { SURFACE, World, room, type Residence } from '../src/world/index.ts';
import { loadPayload, repositoryRoot } from './replay/artifacts.ts';
import { talkScript } from './talkParity.ts';

/// Compares the ECS Site Ledger with Targ's pre-migration behaviour (#1337, #1340).
///
/// Every recorded expectation uses stable Title keys (cell indices 0..255,
/// faction names, ordered events, dialogue lines and PRNG draws) so the results
/// remain valid regardless of ECS entity allocation order.

const bundle = await loadPayload();
const world = new World(bundle);
const settings = loadSettings(
  await Bun.file(join(repositoryRoot, 'settings.json')).text()
);
if (
  bundle.flight === undefined ||
  bundle.text === undefined ||
  bundle.benson === undefined
) {
  throw new Error('the Data Payload is incomplete');
}

const baseContent = sessionContent(
  world,
  bundle,
  flightModel(settings.flight, bundle.flight, world.groundExtent)
);
// Omit hostile craft movement so combat hits cannot interrupt queued dialogue;
// Talk Scripts still set Attack State through the World Port.
// Note: because `hostile` is omitted here, hostile craft movement, hostile hits,
// the `hostileShot` Save field, and hostile-hit credit loss are outside this
// baseline and remain covered by `site-destruction.test.ts`,
// `hostile-craft.test.ts`, and the Targ playthroughs in #1342.
const content: SessionContent = (() => {
  const copy = { ...baseContent };
  delete copy.hostile;
  return copy;
})();

const environment = saveEnvironment(bundle, settings);
const pacing = bensonPacing(settings);
const textTable = new TextTable(bundle.text);
const rules = bundle.endgame.combat.siteDestruction;
const detector = bundle.objectEffects.metalDetector;

const FRAME = 1 / 20;
const CELL = 0x1_00_00;
const DART = 1;
const SHIP = 7;
const NOVADRIVE = 25;
const PASS = 46;
const ADVERT_CELL = 50;
const FIXED_SAVED_AT = '2026-12-17T00:00:00.000Z';
const PRE_ECS_SAVE_FIXTURES = {
  midQueue: join(
    repositoryRoot,
    'web/test/fixtures/site-ledger-mid-queue.save.json'
  ),
  postRestoration: join(
    repositoryRoot,
    'web/test/fixtures/site-ledger-post-restoration.save.json'
  )
} as const;

const cellWhere = (
  predicate: (byte: number, cell: number) => boolean
): number => {
  const cell = rules.initialTable.findIndex(predicate);
  if (cell < 0) {
    throw new Error('no Site cell matched predicate');
  }
  return cell;
};

const cellForReaction = (lowId: number): number => {
  const row = rules.reactions.find(entry => entry.lowId === lowId);
  if (row === undefined || row.cells.length === 0) {
    throw new Error(`no Site cell carries reaction low id ${lowId}`);
  }
  return row.cells[0]!;
};

/// Non-zero neutral cell, kept distinct from cell 0's special Metal Detector rule.
const NEUTRAL_CELL = cellWhere(
  (byte, cell) => cell > 0 && (byte & rules.neutralMask) !== 0
);
const NOVABILL_CELL = cellForReaction(4);
const SABINS_CELL = cellForReaction(6);
const WALTON_CELL = cellForReaction(7);
const GENERIC_PALYAR_CELL = cellForReaction(2);
const GENERIC_MECHANOID_CELL = cellForReaction(3);

/// Neighbour directly west of the Author's Advert (cell 50 -> cell 49), so a
/// shot fired east from past cell 49's band strikes cell 50 away from player.
const ADVERT_WEST_NEIGHBOUR = ADVERT_CELL - 1;

const SCRIPTS = talkScript(REACTIONS, ESCAPE);
const ESCAPE_SCRIPTS = talkScript(REACTIONS, ESCAPE, COMMERCE);

/// Read-only Talk Script that queries `world.advertIntact` (`world.destroyed(50)`)
/// through the live World Port and records the boolean in credits (+1 if intact).
const ADVERT_PROBE_SCRIPT: TargTalkScript = {
  name: 'advertProbe',
  replaces: [],
  source: [
    'on begin',
    '  ask world for advertIntact',
    '  if it then ask world to pay 1',
    'end begin'
  ].join('\n')
};

class MemoryResumeStorage implements SessionResumeStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

/// Test subclass exposing the protected World Port for full 256-cell sweeps on
/// both fresh and restored sessions without changing production visibility.
class ProbedGameplaySession extends GameplaySession {
  static worldPortOf(session: GameplaySession): WorldPort {
    return ProbedGameplaySession.prototype.worldPort.call(session);
  }
}

const reversedCells = [...rules.initialTable.keys()].reverse();
const reversedSession = {
  create: (
    data: SessionContent,
    player: ReturnType<typeof openingPlayer>,
    benson: BensonChannel
  ) => GameplaySession.create(data, player, benson, undefined, 'reverse'),
  restore: (
    data: SessionContent,
    benson: BensonChannel,
    snapshot: SaveSnapshot,
    talk: { scripts: readonly TargTalkScript[] }
  ) => GameplaySession.restore(data, benson, snapshot, talk, 'reverse')
};

const bensonChannel = (): BensonChannel => new BensonChannel(textTable, pacing);

/// Finds the smallest non-negative seed whose first random byte satisfies `wanted`.
const findSeedWhere = async (
  wanted: (byte: number) => boolean
): Promise<bigint> => {
  const probe = await GameplaySession.create(content, openingPlayer());
  for (let seed = 0n; seed < 100_000n; seed += 1n) {
    probe.seedRandom(seed);
    if (wanted(probe.nextRandomByte())) {
      return seed;
    }
  }
  throw new Error('no seed matched the requested random byte predicate');
};

/// Seed whose first draw is <= 80 (triggers generic Site attacker roll).
const ATTACKING_ROLL_SEED = await findSeedWhere(byte => byte <= 80);

const cellPosition = (cell: number, altitude = 0) => ({
  x: (cell & 0x0f) * CELL + 0x70_00,
  y: altitude,
  z: (cell >> 4) * CELL + 0x70_00
});

const positionOverCell = (session: GameplaySession, cell: number): void => {
  const position = cellPosition(cell, 0);
  session.game = {
    ...session.game,
    player: {
      ...session.game.player,
      heading: Math.PI,
      pitch: 0,
      position,
      roll: 0,
      speed: 0,
      yawVelocity: 0
    }
  };
};

/// Positions the player over `westCell` past its own band facing east, so a
/// fired shot strikes `westCell + 1` while the player remains over `westCell`.
const positionToStrikeEastNeighbour = (
  session: GameplaySession,
  westCell: number
): void => {
  const across = westCell & 0x0f;
  const depth = westCell >> 4;
  session.game = {
    ...session.game,
    player: {
      ...session.game.player,
      heading: (3 * Math.PI) / 2,
      pitch: 0,
      position: {
        x: across * CELL + 40_000,
        y: 0,
        z: depth * CELL + 0x70_00
      },
      roll: 0,
      speed: 0,
      yawVelocity: 0
    }
  };
};

interface DialogueTracker {
  lines: string[];
  recorded: object | undefined;
}

const createDialogueTracker = (): DialogueTracker => ({
  lines: [],
  recorded: undefined
});

const recordCompletedLine = (
  session: GameplaySession,
  tracker: DialogueTracker
): void => {
  const message = session.snapshot.bensonMessage;
  if (
    message?.completedText !== undefined &&
    message.occurrence !== tracker.recorded
  ) {
    tracker.lines.push(message.completedText.trim());
    tracker.recorded = message.occurrence;
  }
};

const advanceAndCollect = (
  session: GameplaySession,
  tracker: DialogueTracker,
  seconds: number,
  step = FRAME
): WorldEvent[] => {
  const worldEvents: WorldEvent[] = [];
  for (let left = seconds; left > 1e-9; left -= step) {
    const dt = Math.min(step, left);
    worldEvents.push(...session.advance(dt).worldEvents);
    recordCompletedLine(session, tracker);
  }
  return worldEvents;
};

const settleDialogue = (
  session: GameplaySession,
  tracker: DialogueTracker,
  maxSeconds = 90
): WorldEvent[] => {
  const worldEvents: WorldEvent[] = [];
  for (let elapsed = 0; elapsed < maxSeconds; elapsed += 0.25) {
    worldEvents.push(...advanceAndCollect(session, tracker, 0.25, FRAME));
    const quiet =
      (session.talk?.isQuiet ?? true) &&
      !(session.benson?.messagePlaying ?? false);
    if (quiet) {
      return worldEvents;
    }
  }
  throw new Error('dialogue did not settle within timeout');
};

/// Waits out the active impact lifecycle so the next shot can be fired.
const waitOutImpact = (
  session: GameplaySession,
  tracker: DialogueTracker
): void => {
  advanceAndCollect(session, tracker, (rules.impactFrames + 1) * FRAME, FRAME);
};

/// Intermediate checkpoints recorded from the pre-ECS ledger. The byte and
/// cumulative totals are explicit, including when a strike emits no events.
const initialSites = (combat?: NonNullable<SaveSnapshot['combat']>) => ({
  mechanoidDestroyed: combat?.mechanoidDestroyed ?? 0,
  palyarDestroyed: combat?.palyarDestroyed ?? 0,
  siteTable: [...(combat?.siteTable ?? rules.initialTable)]
});
type ExpectedSites = ReturnType<typeof initialSites>;

const destruction = (
  cell: number,
  faction: 'mechanoid' | 'palyar',
  site: number,
  reacting: boolean
): WorldEvent => ({ cell, faction, kind: 'destroyed', reacting, site });

const checkpoint = (
  byte: number,
  palyarDestroyed: number,
  mechanoidDestroyed: number,
  ...events: WorldEvent[]
) => ({ byte, events, mechanoidDestroyed, palyarDestroyed });

const hits = {
  advert: checkpoint(128, 1, 0, destruction(50, 'palyar', 5, true)),
  inertAdvert: checkpoint(128, 4, 0),
  mechanoid: checkpoint(192, 0, 2, destruction(1, 'mechanoid', 3, true)),
  neutral: checkpoint(160, 0, 0),
  novabill: checkpoint(192, 0, 1, destruction(131, 'mechanoid', 4, true)),
  palyar: checkpoint(128, 2, 0, destruction(5, 'palyar', 2, true)),
  queuedPalyar: checkpoint(128, 2, 1, destruction(5, 'palyar', 2, true)),
  repeatedThanks: checkpoint(133, 107, 0, destruction(50, 'palyar', 5, false), {
    faction: 'mechanoid',
    kind: 'gratitude'
  }),
  restoreAdvert: checkpoint(5, 0, 0),
  restoreAdvertAfterTwo: checkpoint(5, 0, 2),
  restoreAfterThanks: checkpoint(5, 106, 0),
  restoreNeutral: checkpoint(32, 0, 0),
  restoreNovabill: checkpoint(64, 0, 2),
  restoreSpent: checkpoint(0, 2, 0),
  sabins: checkpoint(198, 0, 105, destruction(60, 'mechanoid', 6, false), {
    faction: 'palyar',
    kind: 'gratitude'
  }),
  spentAdvert: checkpoint(128, 3, 0, destruction(50, 'palyar', 0, false)),
  spentPalyar: checkpoint(128, 4, 0, destruction(5, 'palyar', 0, false)),
  thanks: checkpoint(133, 106, 0, destruction(50, 'palyar', 5, false), {
    faction: 'mechanoid',
    kind: 'gratitude'
  }),
  walton: checkpoint(128, 1, 1, destruction(6, 'palyar', 7, true))
};

const bombOverCell = async (
  session: GameplaySession,
  expectedSites: ExpectedSites,
  tracker: DialogueTracker,
  cell: number,
  hit: ReturnType<typeof checkpoint>
): Promise<{
  readonly events: readonly PresentationEvent[];
  readonly worldEvents: readonly WorldEvent[];
}> => {
  positionOverCell(session, cell);
  expect(session.fire().outcome.kind).toBe('fired');
  const settled = session.advance(FRAME);
  recordCompletedLine(session, tracker);

  expectedSites.siteTable[cell] = hit.byte;
  expectedSites.palyarDestroyed = hit.palyarDestroyed;
  expectedSites.mechanoidDestroyed = hit.mechanoidDestroyed;
  expect(settled.events).toContainEqual({
    impact: { sound: rules.impactSound }
  });
  expect(settled.worldEvents).toEqual(hit.events);
  await assertSiteState(session, expectedSites);
  return { events: settled.events, worldEvents: settled.worldEvents };
};

/// Fires from over `westCell` so the projectile lands on `westCell + 1`,
/// leaving the reaction intact even with the Anti Time Bomb.
const bombEastNeighbour = async (
  session: GameplaySession,
  expectedSites: ExpectedSites,
  tracker: DialogueTracker,
  westCell: number
): Promise<{
  readonly events: readonly PresentationEvent[];
  readonly worldEvents: readonly WorldEvent[];
}> => {
  const targetCell = westCell + 1;
  positionToStrikeEastNeighbour(session, westCell);
  expect(session.fire().outcome.kind).toBe('fired');

  const events: PresentationEvent[] = [];
  const worldEvents: WorldEvent[] = [];
  for (let frame = 0; frame < rules.impactFrames; frame += 1) {
    const settled = session.advance(FRAME);
    recordCompletedLine(session, tracker);
    events.push(...settled.events);
    worldEvents.push(...settled.worldEvents);
    if (
      settled.events.some(
        event =>
          typeof event === 'object' &&
          'impact' in event &&
          event.impact.sound === rules.impactSound
      )
    ) {
      break;
    }
  }

  expect(targetCell).toBe(ADVERT_CELL);
  expectedSites.siteTable[targetCell] = 133;
  expect(events).toContainEqual({ impact: { sound: rules.impactSound } });
  expect(worldEvents).toEqual([]);
  await assertSiteState(session, expectedSites);
  return { events, worldEvents };
};

/// Queries `world.advertIntact` (`world.destroyed(50)`) through the live Talk
/// World Port on a read-only restored copy of `snapshot` so the live session is
/// not disturbed.
const probeAdvertIntactViaWorldPort = async (
  snapshot: SaveSnapshot
): Promise<boolean> => {
  const probe = await GameplaySession.restore(
    content,
    bensonChannel(),
    { ...snapshot, talk: null },
    { scripts: [ADVERT_PROBE_SCRIPT] }
  );
  probe.begin();
  const intact =
    probe.observations().observations['credits'] === snapshot.credits + 1;
  await probe.close();
  return intact;
};

/// Surface readings recorded in the seven pre-ECS snapshots.
const surfaceReadings: Readonly<Record<number, number>> = {
  0: 2,
  131: 6,
  49: 6,
  5: 5,
  50: 5,
  6: 5,
  60: 6,
  9: 2
};

const probeMetalDetector = async (
  snapshot: SaveSnapshot,
  cells: readonly number[]
): Promise<Readonly<Record<string, number | undefined>>> => {
  const probe = await GameplaySession.restore(content, bensonChannel(), {
    ...snapshot,
    talk: null
  });
  expect(probe.location).toEqual(SURFACE);
  expect(probe.snapshot.liftJourney).toBeUndefined();
  const carriedInitially = probe.snapshot.carriedStack.includes(detector.slot);
  if (!carriedInitially) {
    probe.carry(detector.slot);
  }
  const readings: Record<string, number | undefined> = {};
  for (const cell of [...cells].sort((a, b) => a - b)) {
    probe.place(cellPosition(cell, 0));
    const actual = probe.snapshot.bensonColour;
    expect(actual).toBe(surfaceReadings[cell]!);
    readings[`cell:${cell}`] = actual;
  }

  // High-altitude boundary reads neutral even over a faction cell (never cell 0
  // or a neutral Site, which already read neutral at altitude 0).
  const factionCell =
    cells.find(
      cell =>
        cell !== 0 && (rules.initialTable[cell]! & rules.neutralMask) === 0
    ) ?? ADVERT_CELL;
  probe.place(cellPosition(factionCell, 0));
  expect(probe.snapshot.bensonColour).not.toBe(detector.colours.neutral);
  probe.place(cellPosition(factionCell, 0x1_00_00));
  const highAltitude = probe.snapshot.bensonColour;
  expect(highAltitude).toBe(detector.colours.neutral);
  readings['highAltitude'] = highAltitude;

  // Without Metal Detector carried, reading is undefined over a faction cell.
  probe.drop(detector.slot);
  probe.place(cellPosition(factionCell, 0));
  const uncarried = probe.snapshot.bensonColour;
  expect(uncarried).toBeUndefined();
  readings['uncarried'] = uncarried;
  await probe.close();
  return readings;
};

const assertAll256WorldPortCells = (
  session: GameplaySession,
  expectedSites: ExpectedSites
): void => {
  const port = ProbedGameplaySession.worldPortOf(session);
  for (let cell = 0; cell < rules.initialTable.length; cell += 1) {
    expect(port.destroyed(cell)).toBe(
      (expectedSites.siteTable[cell]! & 0x80) !== 0
    );
  }
};

const assertSiteState = async (
  session: GameplaySession,
  expectedSites: ExpectedSites
): Promise<void> => {
  const observed = session.observations().observations;
  const destroyed = expectedSites.siteTable.flatMap((byte, cell) =>
    byte & 0x80 ? [cell.toString(16).padStart(2, '0')] : []
  );
  expect(observed['destroyedCells']).toBe(destroyed.join(','));
  expect(observed['mechanoidDestroyed']).toBe(expectedSites.mechanoidDestroyed);
  expect(observed['palyarDestroyed']).toBe(expectedSites.palyarDestroyed);
  const snapshot = session.captureSaveSnapshot();
  expect(snapshot.combat?.siteTable).toEqual(expectedSites.siteTable);
  expect(snapshot.combat?.palyarDestroyed).toBe(expectedSites.palyarDestroyed);
  expect(snapshot.combat?.mechanoidDestroyed).toBe(
    expectedSites.mechanoidDestroyed
  );
  assertAll256WorldPortCells(session, expectedSites);
  // World Port `advertIntact` is `!world.destroyed(50)`.
  expect(await probeAdvertIntactViaWorldPort(snapshot)).toBe(
    (expectedSites.siteTable[ADVERT_CELL]! & 0x80) === 0
  );
};

/// Compact, allocation-order-independent diff of `siteTable` against `initialTable`.
const siteTableChanges = (
  table: readonly number[]
): readonly (readonly [number, number])[] => {
  const diffs: [number, number][] = [];
  for (let cell = 0; cell < rules.initialTable.length; cell += 1) {
    if (table[cell] !== rules.initialTable[cell]) {
      diffs.push([cell, table[cell]!]);
    }
  }
  return diffs;
};

/// Draws `count` subsequent bytes from a cloned restored copy so we can verify
/// PRNG continuity at any checkpoint without mutating the live session.
const peekNextRandomDraws = async (
  snapshot: SaveSnapshot,
  count = 8
): Promise<readonly number[]> => {
  const probe = await GameplaySession.restore(content, bensonChannel(), {
    ...snapshot,
    talk: null
  });
  const draws: number[] = [];
  for (let i = 0; i < count; i += 1) {
    draws.push(probe.nextRandomByte());
  }
  await probe.close();
  return draws;
};

interface ScenarioReport {
  readonly advertIntact: boolean;
  readonly attackState: boolean;
  readonly credits: number;
  readonly destroyedCells: string;
  readonly dialogueLines: readonly string[];
  readonly mechanoidDestroyed: number;
  readonly metalDetector: Readonly<Record<string, number | undefined>>;
  readonly nextRandomDraws: readonly number[];
  readonly orderedWorldEvents: readonly WorldEvent[];
  readonly palyarDestroyed: number;
  readonly passResidence: Residence;
  readonly randomState: string;
  readonly siteTableChanges: readonly (readonly [number, number])[];
}

const buildScenarioReport = async (
  session: GameplaySession,
  expectedSites: ExpectedSites,
  tracker: DialogueTracker,
  orderedWorldEvents: readonly WorldEvent[],
  metalDetectorCells: readonly number[]
): Promise<ScenarioReport> => {
  await assertSiteState(session, expectedSites);
  if (session.talk !== undefined) {
    expect(
      session.talk.reports.filter(
        report => report.kind !== 'run end' || report.outcome !== 'completed'
      )
    ).toEqual([]);
  }
  const snapshot = session.captureSaveSnapshot();
  const observed = session.observations().observations;
  return {
    advertIntact: await probeAdvertIntactViaWorldPort(snapshot),
    attackState: observed['attackingShip'] as boolean,
    credits: observed['credits'] as number,
    destroyedCells: observed['destroyedCells'] as string,
    dialogueLines: [...tracker.lines],
    mechanoidDestroyed: observed['mechanoidDestroyed'] as number,
    metalDetector: await probeMetalDetector(snapshot, metalDetectorCells),
    nextRandomDraws: await peekNextRandomDraws(snapshot, 8),
    orderedWorldEvents: [...orderedWorldEvents],
    palyarDestroyed: observed['palyarDestroyed'] as number,
    passResidence: session.residenceOf(PASS),
    randomState: snapshot.randomState,
    siteTableChanges: siteTableChanges(snapshot.combat!.siteTable)
  };
};

// Exercise both allocation orders from the first strike and switch order at
// the persistence boundary. All six runs must agree with the same baseline.
const modes = (
  ['uninterrupted', 'encodedSave', 'sessionResume'] as const
).flatMap(via => [
  { resume: reversedSession, start: GameplaySession, via },
  { resume: GameplaySession, start: reversedSession, via }
]);
type PersistenceMode = (typeof modes)[number];

/// Round-trips a session through either compatible encoded Save JSON or Session
/// Resume storage, returning the resumed session and a synced DialogueTracker.
const roundTrip = async (
  session: GameplaySession,
  tracker: DialogueTracker,
  mode: PersistenceMode,
  scripts: readonly TargTalkScript[] = SCRIPTS
): Promise<{
  readonly session: GameplaySession;
  readonly tracker: DialogueTracker;
}> => {
  if (mode.via === 'uninterrupted') {
    return { session, tracker };
  }
  const snapshot = session.captureSaveSnapshot();
  let restored: GameplaySession;
  if (mode.via === 'encodedSave') {
    const encoded = encodeSave({
      environment,
      location: session.location,
      savedAt: FIXED_SAVED_AT,
      schemaVersion: SAVE_SCHEMA_VERSION,
      snapshot
    });
    const decoded = decodeSave(encoded, environment);
    expect(decoded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(decoded.snapshot).toEqual(snapshot);
    restored = await mode.resume.restore(
      content,
      bensonChannel(),
      decoded.snapshot,
      { scripts }
    );
  } else {
    const storage = new MemoryResumeStorage();
    const persistence = createSessionResumePersistence({
      capture: () => ({ location: session.location, snapshot }),
      environment,
      now: () => new Date(FIXED_SAVED_AT),
      storage
    });
    persistence.dirty();
    expect(persistence.checkpoint(true)).toEqual({ kind: 'written' });
    const read = readSessionResume(storage, environment);
    expect(read.kind).toBe('restored');
    const resumed = await restoreSessionResume(read, restoredSnapshot =>
      mode.resume.restore(content, bensonChannel(), restoredSnapshot, {
        scripts
      })
    );
    expect(resumed.kind).toBe('restored');
    if (resumed.kind !== 'restored') {
      throw new Error(`Session Resume failed: ${resumed.kind}`);
    }
    restored = resumed.session;
  }

  expect(restored.captureSaveSnapshot().combat).toEqual(snapshot.combat);
  await session.close();
  // A restored session must not replay historical World Events.
  expect(restored.takeSettled().worldEvents).toEqual([]);

  // Sync the dialogue tracker so an already-completed message currently held on
  // the Benson Display is not double-recorded after restore.
  const nextTracker: DialogueTracker = {
    lines: [...tracker.lines],
    recorded:
      restored.snapshot.bensonMessage?.completedText !== undefined &&
      restored.snapshot.bensonMessage.completedText.trim() ===
        tracker.lines.at(-1)
        ? restored.snapshot.bensonMessage.occurrence
        : undefined
  };
  return { session: restored, tracker: nextTracker };
};

/// Opens a fresh session aboard the Dart, with deterministic PRNG seed,
/// Metal Detector carried, and Talk Scripts wired.
const openCombatSession = async (
  start: PersistenceMode['start'] = GameplaySession,
  seed: bigint = ATTACKING_ROLL_SEED,
  scripts: readonly TargTalkScript[] = SCRIPTS
): Promise<{
  readonly expectedSites: ExpectedSites;
  readonly session: GameplaySession;
  readonly tracker: DialogueTracker;
}> => {
  const session = await start.create(content, openingPlayer(), bensonChannel());
  session.seedRandom(seed);
  session.useTalkScripts(scripts);
  session.board(DART);
  session.carry(detector.slot);
  session.advance(FRAME);
  const tracker = createDialogueTracker();
  const expectedSites = initialSites();
  await assertSiteState(session, expectedSites);
  return { expectedSites, session, tracker };
};

/// Advances until the Escape Talk Script prompts for Y to launch.
const waitForLaunchPrompt = (
  session: GameplaySession,
  runTracker: DialogueTracker
): void => {
  for (let elapsed = 0; elapsed < 30; elapsed += 0.25) {
    advanceAndCollect(session, runTracker, 0.25, FRAME);
    if (session.awaitingAnswer) {
      return;
    }
  }
  throw new Error('Escape launch prompt did not appear within 30 s');
};

/// Restores a checked-in pre-ECS encoded Save JSON string via either manual
/// Save decoding or Session Resume storage.
const restoreEncodedFixture = async (
  encoded: string,
  mode: PersistenceMode
): Promise<GameplaySession> => {
  let restored: GameplaySession;
  if (mode.via === 'encodedSave') {
    const decoded = decodeSave(encoded, environment);
    expect(decoded.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    restored = await mode.resume.restore(
      content,
      bensonChannel(),
      decoded.snapshot,
      { scripts: SCRIPTS }
    );
  } else {
    const storage = new MemoryResumeStorage();
    storage.setItem(SESSION_RESUME_STORAGE_KEY, encoded);
    const read = readSessionResume(storage, environment);
    expect(read.kind).toBe('restored');
    const resumed = await restoreSessionResume(read, restoredSnapshot =>
      mode.resume.restore(content, bensonChannel(), restoredSnapshot, {
        scripts: SCRIPTS
      })
    );
    expect(resumed.kind).toBe('restored');
    if (resumed.kind !== 'restored') {
      throw new Error(`Session Resume failed: ${resumed.kind}`);
    }
    restored = resumed.session;
  }
  expect(restored.captureSaveSnapshot().combat).toEqual(
    decodeSave(encoded, environment).snapshot.combat
  );
  expect(restored.takeSettled().worldEvents).toEqual([]);
  return restored;
};

/// Runs a multi-stage scenario across uninterrupted play, compatible encoded
/// Save, and Session Resume, verifying all three produce identical reports and
/// matching the recorded original expected snapshot.
const compareAcrossPersistenceModes = async (
  runScenario: (mode: PersistenceMode) => Promise<ScenarioReport>
): Promise<ScenarioReport> => {
  const uninterrupted = await runScenario(modes[0]!);
  for (const mode of modes.slice(1)) {
    expect(await runScenario(mode)).toEqual(uninterrupted);
  }
  expect(uninterrupted).toMatchSnapshot();
  return uninterrupted;
};

describe('Site Ledger strike paths', () => {
  test.each([
    ['forward', undefined],
    ['reverse', reversedCells]
  ] as const)(
    'preserves the census and asymmetric gratitude thresholds across all 256 cells (%s)',
    async (_, order) => {
      expect(rules.initialTable).toHaveLength(256);
      for (const [cell, byte] of rules.initialTable.entries()) {
        const changedTable = (value: number) => {
          const table = [...rules.initialTable];
          table[cell] = value;
          return table;
        };
        const world = await openTargWorld();
        try {
          const live = new SiteLedger(world, rules, null, order);
          const neutral = byte === 0x20;
          const faction = byte & 0x40 ? 'mechanoid' : 'palyar';
          const site = byte & 0x1f;
          const spent = byte & 0x60;
          const strike = (restorationCarried: boolean) =>
            live.strike(cell, { playerCell: cell, restorationCarried });
          const check = (value: number, count: number) => {
            expect(live.bytes).toEqual(changedTable(value));
            expect(live.destroyedCells()).toEqual(value & 0x80 ? [cell] : []);
            expect(live.mechanoidDestroyed).toBe(
              !neutral && faction === 'mechanoid' ? count : 0
            );
            expect(live.palyarDestroyed).toBe(
              !neutral && faction === 'palyar' ? count : 0
            );
          };

          expect(strike(false)).toEqual(
            neutral
              ? { kind: 'neutral' }
              : { faction, kind: 'destroyed', reaction: 0x20 | site, site }
          );
          check(spent | 0x80, 1);
          expect(strike(true)).toEqual({ kind: 'restored' });
          check(spent, 1);
          expect(strike(false)).toEqual(
            neutral
              ? { kind: 'neutral' }
              : { faction, kind: 'destroyed', reaction: undefined, site: 0 }
          );
          check(spent | 0x80, 2);
          expect(strike(false)).toEqual({ kind: 'inert' });
          check(spent | 0x80, 2);
        } finally {
          await world.close();
        }

        // An off-cell hit sets only the destroyed flag, even with the Anti Time Bomb.
        for (const restorationCarried of [false, true]) {
          const awayWorld = await openTargWorld();
          try {
            const away = new SiteLedger(awayWorld, rules, null, order);
            const options = {
              playerCell: (cell + 1) % 256,
              restorationCarried
            };
            for (let hit = 0; hit < 2; hit++) {
              expect(away.strike(cell, options)).toEqual({
                kind: 'awayFromPlayer'
              });
              expect(away.bytes).toEqual(changedTable(byte | 0x80));
              expect(away.destroyedCells()).toEqual([cell]);
              expect(away.palyarDestroyed).toBe(0);
              expect(away.mechanoidDestroyed).toBe(0);
            }
          } finally {
            await awayWorld.close();
          }
        }
      }

      // A negative difference is complemented, making the second threshold one higher.
      for (const [faction, mask, threshold, grateful, reaction] of [
        ['mechanoid', 0x40, 105, 'palyar', 10],
        ['palyar', 0, 106, 'mechanoid', 26]
      ] as const) {
        const world = await openTargWorld();
        try {
          const live = new SiteLedger(world, rules, null, order);
          const bytes = [...rules.initialTable];
          let count = 0;
          for (const [cell, byte] of rules.initialTable.entries()) {
            if ((byte & 0x60) !== mask) {
              continue;
            }
            count++;
            const site = byte & 0x1f;
            const hit = live.strike(cell, {
              playerCell: cell,
              restorationCarried: false
            });
            expect(hit).toEqual(
              count === threshold
                ? { faction, grateful, kind: 'gratitude', reaction, site }
                : { faction, kind: 'destroyed', reaction: 0x20 | site, site }
            );
            bytes[cell] = 0x80 | (count === threshold ? byte : mask);
            expect(live.bytes).toEqual(bytes);
            expect(live.palyarDestroyed).toBe(mask === 0 ? count : 0);
            expect(live.mechanoidDestroyed).toBe(mask === 0x40 ? count : 0);
            if (count === threshold) {
              break;
            }
          }
          expect(count).toBe(threshold);
        } finally {
          await world.close();
        }
      }
    }
  );
});

describe('Targ Site Ledger behavioural capture (pre-ECS baseline)', () => {
  test('hit away from the player sets destruction without counting, reacting, restoring, or spending', async () => {
    const report = await compareAcrossPersistenceModes(async mode => {
      const state = await openCombatSession(mode.start);
      const { expectedSites } = state;
      let { session, tracker } = state;
      const worldEvents: WorldEvent[] = [];

      // Strike Author's Advert (cell 50) from over its west neighbour (cell 49).
      const first = await bombEastNeighbour(
        session,
        expectedSites,
        tracker,
        ADVERT_WEST_NEIGHBOUR
      );
      worldEvents.push(...first.worldEvents);
      expect(first.worldEvents).toEqual([]);
      expect(session.observations().observations['destroyedCells']).toBe('32');
      expect(session.observations().observations['palyarDestroyed']).toBe(0);
      expect(session.observations().observations['mechanoidDestroyed']).toBe(0);
      // World Port sees the advert destroyed even though nobody reacted.
      expect(
        await probeAdvertIntactViaWorldPort(session.captureSaveSnapshot())
      ).toBeFalse();
      // Reaction id 5 stays unspent in the Site table.
      expect(
        session.captureSaveSnapshot().combat!.siteTable[ADVERT_CELL]! &
          rules.lowIdMask
      ).toBe(5);
      // Metal Detector over cell 49 still reads Mechanoid (6).
      expect(session.snapshot.bensonColour).toBe(detector.colours.mechanoid);

      waitOutImpact(session, tracker);

      // Carry Anti Time Bomb and strike cell 50 again from over cell 49:
      // `requiresPlayerCell` runs before restoration, so it stays destroyed.
      session.carry(rules.restorationSlot);
      worldEvents.push(...session.advance(FRAME).worldEvents);
      const blockedRestore = await bombEastNeighbour(
        session,
        expectedSites,
        tracker,
        ADVERT_WEST_NEIGHBOUR
      );
      worldEvents.push(...blockedRestore.worldEvents);
      expect(blockedRestore.worldEvents).toEqual([]);
      expect(
        await probeAdvertIntactViaWorldPort(session.captureSaveSnapshot())
      ).toBeFalse();
      waitOutImpact(session, tracker);

      // Persist & resume here before moving over cell 50 to restore and strike.
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);

      // Now move directly over cell 50 carrying Anti Time Bomb: restoration works.
      const restoredHit = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.restoreAdvert
      );
      worldEvents.push(...restoredHit.worldEvents);
      expect(restoredHit.worldEvents).toEqual([]);
      expect(
        await probeAdvertIntactViaWorldPort(session.captureSaveSnapshot())
      ).toBeTrue();
      // Metal Detector over cell 50 reads Palyar (5).
      expect(session.snapshot.bensonColour).toBe(detector.colours.palyar);
      waitOutImpact(session, tracker);

      // Drop Anti Time Bomb and bomb cell 50 on-cell: because the away hit did
      // not spend low id 5, the Author's Advert reaction still dispatches now!
      session.drop(rules.restorationSlot);
      worldEvents.push(...session.advance(FRAME).worldEvents);
      const onCell = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.advert
      );
      worldEvents.push(...onCell.worldEvents);
      expect(onCell.worldEvents).toEqual([
        {
          cell: ADVERT_CELL,
          faction: 'palyar',
          kind: 'destroyed',
          reacting: true,
          site: 5
        }
      ]);
      worldEvents.push(...settleDialogue(session, tracker));

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, ADVERT_WEST_NEIGHBOUR, ADVERT_CELL]
      );
    });

    expect(report.palyarDestroyed).toBe(1);
    expect(report.mechanoidDestroyed).toBe(0);
    expect(report.advertIntact).toBeFalse();
    expect(report.attackState).toBeTrue();
    expect(report.dialogueLines).toContain('THE AUTHORS ADVERT');
  });

  test('neutral Site destroys and restores cleanly without counting, reacting, or drawing random bytes', async () => {
    const report = await compareAcrossPersistenceModes(async mode => {
      const state = await openCombatSession(mode.start);
      const { expectedSites } = state;
      let { session, tracker } = state;
      const worldEvents: WorldEvent[] = [];
      const initialRandomState = session.captureSaveSnapshot().randomState;

      // Strike neutral cell (cell 9): Metal Detector reads neutral (2) before and after.
      positionOverCell(session, NEUTRAL_CELL);
      expect(session.snapshot.bensonColour).toBe(detector.colours.neutral);
      const hit = await bombOverCell(
        session,
        expectedSites,
        tracker,
        NEUTRAL_CELL,
        hits.neutral
      );
      worldEvents.push(...hit.worldEvents);
      expect(hit.worldEvents).toEqual([]);
      expect(session.snapshot.bensonColour).toBe(detector.colours.neutral);
      expect(session.observations().observations['destroyedCells']).toBe(
        NEUTRAL_CELL.toString(16).padStart(2, '0')
      );
      expect(session.observations().observations['palyarDestroyed']).toBe(0);
      expect(session.observations().observations['mechanoidDestroyed']).toBe(0);
      waitOutImpact(session, tracker);

      // Persist & resume while the neutral Site is destroyed.
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);

      // Re-striking the already-destroyed neutral Site is inert.
      const inert = await bombOverCell(
        session,
        expectedSites,
        tracker,
        NEUTRAL_CELL,
        hits.neutral
      );
      worldEvents.push(...inert.worldEvents);
      expect(inert.worldEvents).toEqual([]);
      waitOutImpact(session, tracker);

      // Anti Time Bomb restores the neutral Site with counters untouched.
      session.carry(rules.restorationSlot);
      worldEvents.push(...session.advance(FRAME).worldEvents);
      const restored = await bombOverCell(
        session,
        expectedSites,
        tracker,
        NEUTRAL_CELL,
        hits.restoreNeutral
      );
      worldEvents.push(...restored.worldEvents);
      expect(restored.worldEvents).toEqual([]);
      expect(session.observations().observations['destroyedCells']).toBe('');
      expect(session.snapshot.bensonColour).toBe(detector.colours.neutral);
      // Zero random bytes were consumed anywhere in this neutral flow.
      expect(session.captureSaveSnapshot().randomState).toBe(
        initialRandomState
      );

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, NEUTRAL_CELL, ADVERT_CELL]
      );
    });

    expect(report.destroyedCells).toBe('');
    expect(report.palyarDestroyed).toBe(0);
    expect(report.mechanoidDestroyed).toBe(0);
    expect(report.dialogueLines).toEqual([]);
    expect(report.attackState).toBeFalse();
  });

  test('spent reaction stays spent after Anti Time Bomb restoration while counters keep climbing and PRNG is not re-drawn', async () => {
    const report = await compareAcrossPersistenceModes(async mode => {
      const state = await openCombatSession(mode.start);
      const { expectedSites } = state;
      let { session, tracker } = state;
      const worldEvents: WorldEvent[] = [];

      // 1. Bomb Author's Advert (cell 50, named reaction) and generic Palyar
      // installation (cell 51, rolls 1 PRNG byte <= 80 -> PALYAR SHIP ATTACKING).
      const advertFirst = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.advert
      );
      worldEvents.push(...advertFirst.worldEvents);
      waitOutImpact(session, tracker);
      worldEvents.push(...settleDialogue(session, tracker));

      const randomBeforeGeneric = session.captureSaveSnapshot().randomState;
      const genericFirst = await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_PALYAR_CELL,
        hits.palyar
      );
      worldEvents.push(...genericFirst.worldEvents);
      waitOutImpact(session, tracker);
      worldEvents.push(...settleDialogue(session, tracker));

      // The generic installation consumed one random draw on its first reaction.
      const randomAfterGeneric = session.captureSaveSnapshot().randomState;
      expect(randomAfterGeneric).not.toBe(randomBeforeGeneric);

      // Clear attack state before restoring so we can observe whether the
      // second strike erroneously triggers another reaction.
      session.adjust({ attackingShip: false });

      // Persist & resume after both reactions are spent.
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);

      // 2. Restore both Sites with the Anti Time Bomb: counters stay at 2,
      // World Port sees advertIntact = true, Metal Detector still reads Palyar.
      session.carry(rules.restorationSlot);
      worldEvents.push(
        ...session.advance(FRAME).worldEvents,
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            ADVERT_CELL,
            hits.restoreSpent
          )
        ).worldEvents
      );
      waitOutImpact(session, tracker);
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            GENERIC_PALYAR_CELL,
            hits.restoreSpent
          )
        ).worldEvents
      );
      waitOutImpact(session, tracker);

      expect(session.observations().observations['destroyedCells']).toBe('');
      expect(session.observations().observations['palyarDestroyed']).toBe(2);
      expect(
        await probeAdvertIntactViaWorldPort(session.captureSaveSnapshot())
      ).toBeTrue();
      expect(session.snapshot.bensonColour).toBe(detector.colours.palyar);

      // Persist & resume again while both Sites are restored, counted and spent.
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);

      // 3. Drop Anti Time Bomb and destroy both Sites a second time:
      // counters climb to 4, `reacting: false` & `site: 0`, no dialogue repeats,
      // and the generic installation draws NO additional random byte.
      session.drop(rules.restorationSlot);
      worldEvents.push(...session.advance(FRAME).worldEvents);
      const advertSecond = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.spentAdvert
      );
      worldEvents.push(...advertSecond.worldEvents);
      expect(advertSecond.worldEvents).toEqual([
        {
          cell: ADVERT_CELL,
          faction: 'palyar',
          kind: 'destroyed',
          reacting: false,
          site: 0
        }
      ]);
      waitOutImpact(session, tracker);

      const genericSecond = await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_PALYAR_CELL,
        hits.spentPalyar
      );
      worldEvents.push(...genericSecond.worldEvents);
      expect(genericSecond.worldEvents).toEqual([
        {
          cell: GENERIC_PALYAR_CELL,
          faction: 'palyar',
          kind: 'destroyed',
          reacting: false,
          site: 0
        }
      ]);
      waitOutImpact(session, tracker);

      // 4. Third strike on already-destroyed cell 50 is inert.
      const advertInert = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.inertAdvert
      );
      worldEvents.push(...advertInert.worldEvents);
      expect(advertInert.worldEvents).toEqual([]);
      worldEvents.push(...settleDialogue(session, tracker));

      expect(session.captureSaveSnapshot().randomState).toBe(
        randomAfterGeneric
      );

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, ADVERT_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
      );
    });

    expect(report.palyarDestroyed).toBe(4);
    expect(report.mechanoidDestroyed).toBe(0);
    expect(report.advertIntact).toBeFalse();
    expect(report.attackState).toBeFalse();
    expect(
      report.dialogueLines.filter(line => line === 'THE AUTHORS ADVERT')
    ).toHaveLength(1);
    expect(
      report.dialogueLines.filter(line => line === 'PALYAR SHIP ATTACKING')
    ).toHaveLength(2);
  });

  test('destruction before gratitude delivers ordered events, keeps reaction unspent, and rewards consistently', async () => {
    // Palyar gratitude: Mechanoid lead reaches threshold (105).
    const palyarReport = await compareAcrossPersistenceModes(async mode => {
      const base = await openCombatSession(mode.start);
      const baseSnapshot = base.session.captureSaveSnapshot();
      const nearThreshold = rules.factionObjective.threshold - 1;
      const seededSnapshot: SaveSnapshot = {
        ...baseSnapshot,
        combat: {
          ...baseSnapshot.combat!,
          mechanoidDestroyed: nearThreshold,
          palyarDestroyed: 0
        }
      };
      let session = await mode.start.restore(
        content,
        bensonChannel(),
        seededSnapshot,
        { scripts: SCRIPTS }
      );
      const expectedSites = initialSites(seededSnapshot.combat!);
      let tracker = createDialogueTracker();
      const worldEvents: WorldEvent[] = [];

      // Bomb Sabins Cube (Mechanoid, low id 6): reaches threshold.
      const hit = await bombOverCell(
        session,
        expectedSites,
        tracker,
        SABINS_CELL,
        hits.sabins
      );
      worldEvents.push(...hit.worldEvents);
      expect(hit.worldEvents).toEqual([
        {
          cell: SABINS_CELL,
          faction: 'mechanoid',
          kind: 'destroyed',
          reacting: false,
          site: 6
        },
        { faction: 'palyar', kind: 'gratitude' }
      ]);
      // Sabins Cube's own low id 6 survives because gratitude skipped the wipe.
      expect(
        session.captureSaveSnapshot().combat!.siteTable[SABINS_CELL]! &
          rules.lowIdMask
      ).toBe(6);

      // Advance into gratitude dialogue, then persist & resume mid-report.
      worldEvents.push(...advanceAndCollect(session, tracker, 4, FRAME));
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);
      worldEvents.push(...settleDialogue(session, tracker));

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, SABINS_CELL, ADVERT_CELL]
      );
    });

    expect(palyarReport.mechanoidDestroyed).toBe(
      rules.factionObjective.threshold
    );
    expect(palyarReport.palyarDestroyed).toBe(0);
    expect(palyarReport.passResidence).toEqual({ id: 1, kind: 'room' });
    expect(palyarReport.attackState).toBeFalse();
    expect(palyarReport.dialogueLines).toContain('MESSAGE FROM PALYARS');
    expect(palyarReport.dialogueLines).not.toContain('SABINS CUBE');

    // Mechanoid gratitude: Palyar lead reaches threshold + 1 (106) on cell 50,
    // leaving advert low id 5 unspent across Anti Time Bomb restoration.
    const mechanoidReport = await compareAcrossPersistenceModes(async mode => {
      const base = await openCombatSession(mode.start);
      const baseSnapshot = base.session.captureSaveSnapshot();
      const nearThreshold = rules.factionObjective.threshold;
      const seededSnapshot: SaveSnapshot = {
        ...baseSnapshot,
        combat: {
          ...baseSnapshot.combat!,
          mechanoidDestroyed: 0,
          palyarDestroyed: nearThreshold
        }
      };
      let session = await mode.start.restore(
        content,
        bensonChannel(),
        seededSnapshot,
        { scripts: SCRIPTS }
      );
      const expectedSites = initialSites(seededSnapshot.combat!);
      let tracker = createDialogueTracker();
      const worldEvents: WorldEvent[] = [];

      const hit = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.thanks
      );
      worldEvents.push(...hit.worldEvents);
      expect(hit.worldEvents).toEqual([
        {
          cell: ADVERT_CELL,
          faction: 'palyar',
          kind: 'destroyed',
          reacting: false,
          site: 5
        },
        { faction: 'mechanoid', kind: 'gratitude' }
      ]);
      expect(
        session.captureSaveSnapshot().combat!.siteTable[ADVERT_CELL]! &
          rules.lowIdMask
      ).toBe(5);
      waitOutImpact(session, tracker);

      // Persist & resume mid-gratitude, then settle.
      worldEvents.push(...advanceAndCollect(session, tracker, 3, FRAME));
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);
      worldEvents.push(...settleDialogue(session, tracker));

      // Restore cell 50 and strike again: low id 5 is still present, and
      // `SiteLedger` re-emits a second `gratitude` World Event while the lead
      // remains at or above the threshold. The Talk Script's `thanked` flag
      // suppresses repeated thanks while both World Events remain observable.
      session.carry(rules.restorationSlot);
      worldEvents.push(
        ...session.advance(FRAME).worldEvents,
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            ADVERT_CELL,
            hits.restoreAfterThanks
          )
        ).worldEvents
      );
      waitOutImpact(session, tracker);
      session.drop(rules.restorationSlot);
      worldEvents.push(...session.advance(FRAME).worldEvents);
      const secondHit = await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.repeatedThanks
      );
      worldEvents.push(...secondHit.worldEvents);
      expect(secondHit.worldEvents).toEqual([
        {
          cell: ADVERT_CELL,
          faction: 'palyar',
          kind: 'destroyed',
          reacting: false,
          site: 5
        },
        { faction: 'mechanoid', kind: 'gratitude' }
      ]);
      worldEvents.push(...settleDialogue(session, tracker));

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, ADVERT_CELL, NEUTRAL_CELL]
      );
    });

    expect(mechanoidReport.palyarDestroyed).toBe(
      rules.factionObjective.threshold + 2
    );
    expect(mechanoidReport.mechanoidDestroyed).toBe(0);
    expect(mechanoidReport.passResidence).toEqual({ id: 80, kind: 'room' });
    expect(mechanoidReport.credits).toBe(9000);
    expect(mechanoidReport.dialogueLines).toContain('MESSAGE FROM MECHANOIDS');
    expect(mechanoidReport.dialogueLines).not.toContain('THE AUTHORS ADVERT');
  });

  test('queued dialogue across multiple reacting Sites preserves line order, PRNG draws, and counters across Save and Session Resume', async () => {
    const report = await compareAcrossPersistenceModes(async mode => {
      const state = await openCombatSession(mode.start);
      const { expectedSites } = state;
      let { session, tracker } = state;
      const worldEvents: WorldEvent[] = [];

      // Strike three reacting Sites back-to-back while Benson Display is busy:
      // 1. Novabill (Mechanoid, low id 4, no attacker)
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            NOVABILL_CELL,
            hits.novabill
          )
        ).worldEvents
      );
      waitOutImpact(session, tracker);

      // 2. Walton Monument (Palyar, low id 7, sends Palyar attacker)
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            WALTON_CELL,
            hits.walton
          )
        ).worldEvents
      );
      waitOutImpact(session, tracker);

      // 3. Generic Palyar installation (low id 2, draws 1 PRNG byte <= 80)
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tracker,
            GENERIC_PALYAR_CELL,
            hits.queuedPalyar
          )
        ).worldEvents
      );

      // Persist & resume while the first reaction is mid-display and the next
      // two reactions are queued behind it.
      expect(session.benson?.messagePlaying).toBeTrue();
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      await assertSiteState(session, expectedSites);

      worldEvents.push(...settleDialogue(session, tracker));

      return await buildScenarioReport(
        session,
        expectedSites,
        tracker,
        worldEvents,
        [0, NOVABILL_CELL, WALTON_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
      );
    });

    expect(report.mechanoidDestroyed).toBe(1);
    expect(report.palyarDestroyed).toBe(2);
    expect(report.attackState).toBeTrue();
    expect(report.advertIntact).toBeTrue();
    const novabillIndex = report.dialogueLines.indexOf('NOVABILL - WELL DONE,');
    const waltonIndex = report.dialogueLines.indexOf('THE WALTON MONUMENT');
    const genericIndex = report.dialogueLines.lastIndexOf(
      'PALYAR SHIP ATTACKING'
    );
    expect(novabillIndex).toBeGreaterThanOrEqual(0);
    expect(waltonIndex).toBeGreaterThan(novabillIndex);
    expect(genericIndex).toBeGreaterThan(waltonIndex);
  });

  // Keep the original snapshot key. Its oracle is now the recorded expectation.
  test('World Port destroyed(cell) matches the oracle across all 256 cells and drives live Escape advert refusal', async () => {
    // 1. Direct 256-cell World Port sweep across neutral, away, faction and
    // restored cells in uninterrupted play, encoded Save, and Session Resume.
    for (const mode of modes) {
      const state = await openCombatSession(mode.start);
      let { session, tracker } = state;
      const { expectedSites } = state;

      assertAll256WorldPortCells(session, expectedSites);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        NEUTRAL_CELL,
        hits.neutral
      );
      waitOutImpact(session, tracker);
      await bombEastNeighbour(
        session,
        expectedSites,
        tracker,
        ADVERT_WEST_NEIGHBOUR
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        NOVABILL_CELL,
        hits.novabill
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_MECHANOID_CELL,
        hits.mechanoid
      );
      waitOutImpact(session, tracker);
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      assertAll256WorldPortCells(session, expectedSites);

      // Restore cell 50 and Novabill with Anti Time Bomb, round-trip again,
      // and re-verify all 256 cells.
      session.carry(rules.restorationSlot);
      session.advance(FRAME);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.restoreAdvertAfterTwo
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        NOVABILL_CELL,
        hits.restoreNovabill
      );
      waitOutImpact(session, tracker);
      ({ session, tracker } = await roundTrip(session, tracker, mode));
      assertAll256WorldPortCells(session, expectedSites);
    }

    // 2. End-to-end Escape script `advertIntact` check across persistence modes:
    // away-from-player destruction refuses launch; Anti Time Bomb restoration
    // allows launch after Save and Session Resume.
    const escapeOutcomes = await Promise.all(
      modes.map(async mode => {
        let session = await mode.start.create(
          content,
          openingPlayer(),
          bensonChannel()
        );
        session.seedRandom(ATTACKING_ROLL_SEED);
        // Board the Dart before attaching Commerce so the Dart sale prompt does
        // not run; Escape + Commerce then handle Interstellar Ship launch checks.
        session.board(DART);
        session.carry(detector.slot);
        session.carry(NOVADRIVE);
        session.advance(FRAME);
        session.useTalkScripts(ESCAPE_SCRIPTS);
        let runTracker = createDialogueTracker();
        const runSites = initialSites();

        // Destroy advert away from player (so no reaction message blocks Escape).
        await bombEastNeighbour(
          session,
          runSites,
          runTracker,
          ADVERT_WEST_NEIGHBOUR
        );
        waitOutImpact(session, runTracker);
        ({ session, tracker: runTracker } = await roundTrip(
          session,
          runTracker,
          mode,
          ESCAPE_SCRIPTS
        ));

        // Board Interstellar Ship on surface and press Y: refused because advert is destroyed.
        session.leaveCraft();
        session.advance(FRAME);
        session.board(SHIP);
        waitForLaunchPrompt(session, runTracker);
        session.input('KeyY');
        settleDialogue(session, runTracker);
        const refusedPhase = session.observations().observations['endingPhase'];
        expect(refusedPhase).toBe(0);
        expect(runTracker.lines).toContain("THE AUTHOR WON'T LET");
        expect(runTracker.lines).toContain('FIX HIS ADVERT');

        // Restore advert with Anti Time Bomb from aboard the Ship, round-trip
        // again, and re-board the Ship to re-attempt launch.
        session.carry(rules.restorationSlot);
        session.advance(FRAME);
        await bombOverCell(
          session,
          runSites,
          runTracker,
          ADVERT_CELL,
          hits.restoreAdvert
        );
        waitOutImpact(session, runTracker);
        ({ session, tracker: runTracker } = await roundTrip(
          session,
          runTracker,
          mode,
          ESCAPE_SCRIPTS
        ));

        session.leaveCraft();
        session.advance(FRAME);
        session.board(SHIP);
        waitForLaunchPrompt(session, runTracker);
        session.input('KeyY');
        advanceAndCollect(session, runTracker, 16, FRAME);
        const acceptedPhase =
          session.observations().observations['endingPhase'];
        expect(acceptedPhase).toBe(255);
        expect(runTracker.lines).toContain('ESCAPE FROM TARG');

        return {
          acceptedPhase,
          advertIntact: await probeAdvertIntactViaWorldPort(
            session.captureSaveSnapshot()
          ),
          destroyedCells: session.observations().observations['destroyedCells'],
          lines: runTracker.lines,
          refusedPhase
        };
      })
    );

    for (const result of escapeOutcomes.slice(1)) {
      expect(result).toEqual(escapeOutcomes[0]!);
    }
    expect(escapeOutcomes[0]).toMatchSnapshot();
  });

  test('Metal Detector reads neutral indoors and retains its last reading on a Lift Journey across Save and Session Resume', async () => {
    const readings = await Promise.all(
      modes.map(async mode => {
        const state = await openCombatSession(mode.start);
        let { session, tracker } = state;
        const expectedSites = state.expectedSites;

        // Destroy Novabill, verify live Metal Detector still reports Mechanoid (6).
        await bombOverCell(
          session,
          expectedSites,
          tracker,
          NOVABILL_CELL,
          hits.novabill
        );
        waitOutImpact(session, tracker);
        const onSurfaceOverDestroyed = session.snapshot.bensonColour;
        expect(onSurfaceOverDestroyed).toBe(detector.colours.mechanoid);

        // Persist & resume, then teleport indoors (room 1) and check neutral reading (2).
        ({ session, tracker } = await roundTrip(session, tracker, mode));
        expect(session.snapshot.bensonColour).toBe(detector.colours.mechanoid);
        session.teleport(room(1));
        session.advance(FRAME);
        const indoors = session.snapshot.bensonColour;
        expect(indoors).toBe(detector.colours.neutral);

        // Ride a lift from a Palyar surface entrance, drop the detector mid-lift,
        // persist & resume, and confirm the retained reading survives.
        session.teleport(SURFACE);
        session.leaveCraft();
        session.carry(PASS);
        session.place({
          x: 3 * CELL + 0x71_00,
          y: 128,
          z: 15 * CELL + 0x71_00
        });
        session.advance(FRAME);
        const beforeLift = session.snapshot.bensonColour;
        expect(beforeLift).toBe(detector.colours.palyar);
        session.rideLift();
        session.drop(detector.slot);
        session.advance(1);
        ({ session, tracker } = await roundTrip(session, tracker, mode));
        const midLift = session.snapshot.bensonColour;
        expect(midLift).toBe(detector.colours.palyar);
        expect(midLift).toBe(beforeLift);
        return { beforeLift, indoors, midLift, onSurfaceOverDestroyed };
      })
    );

    for (const result of readings.slice(1)) {
      expect(result).toEqual(readings[0]!);
    }
    expect(readings[0]).toEqual({
      beforeLift: detector.colours.palyar,
      indoors: detector.colours.neutral,
      midLift: detector.colours.palyar,
      onSurfaceOverDestroyed: detector.colours.mechanoid
    });
  });

  test('compatible pre-ECS encoded Saves restore through Save and Session Resume and match uninterrupted play', async () => {
    // 1. Post-restoration Save: both cell 50 and cell 5 were struck, reacted,
    // and restored with Anti Time Bomb (`palyarDestroyed = 2`, low ids spent).
    const postRestoreUninterrupted = await (async () => {
      const { expectedSites, session, tracker } = await openCombatSession();
      const worldEvents: WorldEvent[] = [];
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.advert
      );
      waitOutImpact(session, tracker);
      settleDialogue(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_PALYAR_CELL,
        hits.palyar
      );
      waitOutImpact(session, tracker);
      settleDialogue(session, tracker);
      session.adjust({ attackingShip: false });
      session.carry(rules.restorationSlot);
      session.advance(FRAME);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        ADVERT_CELL,
        hits.restoreSpent
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_PALYAR_CELL,
        hits.restoreSpent
      );
      waitOutImpact(session, tracker);

      // Record only post-checkpoint events and lines so uninterrupted and
      // fixture-restored continuations compare the exact same tail.
      const tailTracker = createDialogueTracker();
      session.drop(rules.restorationSlot);
      worldEvents.push(
        ...session.advance(FRAME).worldEvents,
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tailTracker,
            ADVERT_CELL,
            hits.spentAdvert
          )
        ).worldEvents
      );
      waitOutImpact(session, tailTracker);
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tailTracker,
            GENERIC_PALYAR_CELL,
            hits.spentPalyar
          )
        ).worldEvents
      );
      waitOutImpact(session, tailTracker);
      worldEvents.push(
        ...(
          await bombOverCell(
            session,
            expectedSites,
            tailTracker,
            ADVERT_CELL,
            hits.inertAdvert
          )
        ).worldEvents,
        ...settleDialogue(session, tailTracker)
      );

      return await buildScenarioReport(
        session,
        expectedSites,
        tailTracker,
        worldEvents,
        [0, ADVERT_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
      );
    })();

    const postRestoreJson = await Bun.file(
      PRE_ECS_SAVE_FIXTURES.postRestoration
    ).text();
    for (const mode of modes.filter(item => item.via !== 'uninterrupted')) {
      const restored = await restoreEncodedFixture(postRestoreJson, mode);
      const expectedSites = initialSites(
        decodeSave(postRestoreJson, environment).snapshot.combat!
      );
      await assertSiteState(restored, expectedSites);
      const tailTracker = createDialogueTracker();
      const worldEvents: WorldEvent[] = [];

      restored.drop(rules.restorationSlot);
      worldEvents.push(
        ...restored.advance(FRAME).worldEvents,
        ...(
          await bombOverCell(
            restored,
            expectedSites,
            tailTracker,
            ADVERT_CELL,
            hits.spentAdvert
          )
        ).worldEvents
      );
      waitOutImpact(restored, tailTracker);
      worldEvents.push(
        ...(
          await bombOverCell(
            restored,
            expectedSites,
            tailTracker,
            GENERIC_PALYAR_CELL,
            hits.spentPalyar
          )
        ).worldEvents
      );
      waitOutImpact(restored, tailTracker);
      worldEvents.push(
        ...(
          await bombOverCell(
            restored,
            expectedSites,
            tailTracker,
            ADVERT_CELL,
            hits.inertAdvert
          )
        ).worldEvents,
        ...settleDialogue(restored, tailTracker)
      );

      const report = await buildScenarioReport(
        restored,
        expectedSites,
        tailTracker,
        worldEvents,
        [0, ADVERT_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
      );
      expect(report).toEqual(postRestoreUninterrupted);
    }

    // 2. Mid-queue Save: Novabill is mid-display with Walton Monument and the
    // generic Palyar installation queued behind it.
    const midQueueUninterrupted = await (async () => {
      const { expectedSites, session, tracker } = await openCombatSession();
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        NOVABILL_CELL,
        hits.novabill
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        WALTON_CELL,
        hits.walton
      );
      waitOutImpact(session, tracker);
      await bombOverCell(
        session,
        expectedSites,
        tracker,
        GENERIC_PALYAR_CELL,
        hits.queuedPalyar
      );

      const tailTracker: DialogueTracker = {
        lines: [],
        recorded:
          session.snapshot.bensonMessage?.completedText !== undefined &&
          session.snapshot.bensonMessage.completedText.trim() ===
            tracker.lines.at(-1)
            ? session.snapshot.bensonMessage.occurrence
            : undefined
      };
      const worldEvents = settleDialogue(session, tailTracker);
      return {
        priorLastLine: tracker.lines.at(-1),
        report: await buildScenarioReport(
          session,
          expectedSites,
          tailTracker,
          worldEvents,
          [0, NOVABILL_CELL, WALTON_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
        )
      };
    })();

    const midQueueJson = await Bun.file(PRE_ECS_SAVE_FIXTURES.midQueue).text();
    for (const mode of modes.filter(item => item.via !== 'uninterrupted')) {
      const restored = await restoreEncodedFixture(midQueueJson, mode);
      const expectedSites = initialSites(
        decodeSave(midQueueJson, environment).snapshot.combat!
      );
      await assertSiteState(restored, expectedSites);
      const tailTracker: DialogueTracker = {
        lines: [],
        recorded:
          restored.snapshot.bensonMessage?.completedText !== undefined &&
          restored.snapshot.bensonMessage.completedText.trim() ===
            midQueueUninterrupted.priorLastLine
            ? restored.snapshot.bensonMessage.occurrence
            : undefined
      };
      const worldEvents = settleDialogue(restored, tailTracker);
      const report = await buildScenarioReport(
        restored,
        expectedSites,
        tailTracker,
        worldEvents,
        [0, NOVABILL_CELL, WALTON_CELL, GENERIC_PALYAR_CELL, NEUTRAL_CELL]
      );
      expect(report).toEqual(midQueueUninterrupted.report);
    }
  });
});
