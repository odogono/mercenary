import { describe, expect, test } from 'bun:test';

import type { EntranceAttachment } from '../src/catalogue/data.ts';
import { readErisPresentation } from '../src/damocles/documents.ts';
import { initialHeadCommands } from '../src/damocles/headCommands.ts';
import {
  DAMOCLES_RESUME_STORAGE_KEY,
  openDamoclesResume,
  readDamoclesResume,
  writeDamoclesResume,
  type ResumeStorage
} from '../src/damocles/resume.ts';
import {
  damoclesSaveIdentity,
  decodeDamoclesSave
} from '../src/damocles/save.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import { parseDamoclesStrings } from '../src/damocles/strings.ts';
import { presentationIdentity } from '../src/damocles/title.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { intent } from '../src/gameCore/index.ts';
import { titleStorageKeys } from '../src/shell/title.ts';
import {
  attachmentOpenLimit,
  type AttachmentLatch
} from '../src/structure/selection.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { ERIS_BODY, arrivalPoses } from './damocles-pose.ts';
import { comparable, initialDamoclesSaveScript } from './damocles-story.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

const content = async (): Promise<DamoclesContent> => {
  const [catalogue, presentation, strings] = await Promise.all([
    loadCatalogue(),
    Bun.file(new URL('../damocles/eris.json', import.meta.url)).text(),
    Bun.file('../payload/damocles/strings.json').json()
  ]);
  const parsed = catalogue;
  const doc = readErisPresentation(JSON.parse(presentation));
  return {
    catalogue: parsed,
    doc,
    documents: await damoclesDocuments(),
    models: modelsOf(parsed),
    poses: await arrivalPoses(),
    presentationSha256: await presentationIdentity([presentation]),
    strings: parseDamoclesStrings(strings),
    surface: erisSurfaceFrom(parsed, modelsOf(parsed), doc)
  };
};

const atSpaceport = async (
  loaded: DamoclesContent,
  x: number,
  z: number,
  heading = 0,
  entranceOpenUnits = 0
): Promise<DamoclesSession> => {
  const entrance = loaded.surface.placements.find(
    placement => placement.id === 'eris-surface-87'
  )!;
  return DamoclesSession.create(loaded, {
    angleBytes: [],
    bodyTurn: 0,
    briefcaseStore: [],
    carried: [],
    craft: null,
    doorsMoving: false,
    elapsed: 0,
    encounter: null,
    footTicks: 0,
    frameAccumulator: 0,
    headCommands: initialHeadCommands(),
    occupancy: { kind: 'onFoot' },
    pendingBriefcaseDrop: null,
    pose: {
      body: ERIS_BODY,
      heading,
      pitch: 0,
      position: {
        x: entrance.position.x + x,
        y: loaded.doc.eye.heightUnits,
        z: entrance.position.z + z
      }
    },
    residence: [],
    running: false,
    script: initialDamoclesSaveScript(),
    scrollCounter: 0,
    spaceMemory: null,
    structure: {
      attachments: entrance.selection!.structure.attachments.map(
        (attachment, index) => ({
          latch: restingLatch(attachment, index === 0 ? entranceOpenUnits : 0),
          openUnits: index === 0 ? entranceOpenUnits : 0,
          slot: attachment.slot
        })
      ),
      doorway: null,
      floor: 0,
      instanceId: entrance.id,
      regionIndex: null,
      ride: null
    }
  });
};

/// The latch a door restored `openUnits` open reads: settled at either end, moving between.
const restingLatch = (
  attachment: EntranceAttachment,
  openUnits: number
): AttachmentLatch =>
  openUnits === 0
    ? 'closed'
    : openUnits === attachmentOpenLimit(attachment)
      ? 'open'
      : 'moving';

const firstAttachmentUnits = (session: DamoclesSession): number =>
  session.snapshot.structure?.attachments[0]?.openUnits ?? 0;

const atStructure = async (
  loaded: DamoclesContent,
  instanceId: string,
  x: number,
  z: number,
  heading = 0,
  firstOpenUnits = 0
): Promise<DamoclesSession> => {
  const placement = loaded.surface.placements.find(p => p.id === instanceId)!;
  return DamoclesSession.create(loaded, {
    angleBytes: [],
    bodyTurn: 0,
    briefcaseStore: [],
    carried: [],
    craft: null,
    doorsMoving: false,
    elapsed: 0,
    encounter: null,
    footTicks: 0,
    frameAccumulator: 0,
    headCommands: initialHeadCommands(),
    occupancy: { kind: 'onFoot' },
    pendingBriefcaseDrop: null,
    pose: {
      body: ERIS_BODY,
      heading,
      pitch: 0,
      position: {
        x: placement.position.x + x,
        y: loaded.doc.eye.heightUnits,
        z: placement.position.z + z
      }
    },
    residence: [],
    running: false,
    script: initialDamoclesSaveScript(),
    scrollCounter: 0,
    spaceMemory: null,
    structure: {
      attachments: placement.selection!.structure.attachments.map(
        (attachment, index) => ({
          latch: restingLatch(attachment, index === 0 ? firstOpenUnits : 0),
          openUnits: index === 0 ? firstOpenUnits : 0,
          slot: attachment.slot
        })
      ),
      doorway: null,
      floor: 0,
      instanceId,
      regionIndex: null,
      ride: null
    }
  });
};

const memoryStorage = (): ResumeStorage & {
  readonly map: Map<string, string>;
} => {
  const map = new Map<string, string>();
  return {
    getItem: key => map.get(key) ?? null,
    map,
    removeItem: key => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    }
  };
};

describe('the Damocles Gameplay Session', () => {
  test('opens on foot in the spaceport cell and hands out immutable snapshots', async () => {
    const session = await DamoclesSession.create(await content());
    const first = session.snapshot;
    const origin = { ...first.pose.position };
    expect(first.occupancy).toEqual({ kind: 'onFoot' });
    expect(first.cell).toEqual({ x: 7, z: 8 });
    expect(first.carried).toEqual([]);
    // The arrival has spent the deadline down to the hand-over's `02-47-28`.
    expect(first.elapsed).toBe(15_560 - 10_048);
    expect(session.advance(0)).toEqual(first);
    session.intent = intent({ walk: 1 });
    const later = session.advance(0.5);
    expect(first.pose.position).toEqual(origin);
    expect(later.elapsed - first.elapsed).toBeCloseTo(0.5, 9);
    expect(later.pose.position).not.toEqual(first.pose.position);
    expect(later.pose.position.y).toBe(63);
  });

  test('steps long frames in bounded pieces', async () => {
    const stepped = await DamoclesSession.create(await content());
    stepped.intent = intent({ walk: 1 });
    const whole = stepped.advance(1);
    const pieces = await DamoclesSession.create(await content());
    pieces.intent = intent({ walk: 1 });
    for (let i = 0; i < 60; i += 1) {
      pieces.advance(1 / 60);
    }
    expect(whole.pose.position.z).toBeCloseTo(
      pieces.snapshot.pose.position.z,
      3
    );
    expect(whole.elapsed - pieces.snapshot.elapsed).toBeCloseTo(0, 9);
    expect(whole.elapsed).toBeCloseTo(15_560 - 10_048 + 1, 9);
  });

  test('refuses swept facade and window steps while preserving free turning', async () => {
    const loaded = await content();
    const entrance = loaded.surface.placements.find(
      placement => placement.id === 'eris-surface-87'
    )!;
    const facade = await atSpaceport(loaded, 1000, -1000);
    facade.intent = intent({ running: true, walk: 1 });
    const afterFacade = facade.advance(1);
    expect(afterFacade.pose.position.z).toBeLessThan(entrance.position.z - 760);

    const turning = await atSpaceport(loaded, 1000, -820);
    turning.intent = intent({ turn: 1, walk: 1 });
    turning.advance(0.03);
    expect(turning.snapshot.pose.heading).toBeGreaterThan(0);
    expect(turning.snapshot.pose.position.z).toBeLessThan(
      entrance.position.z - 800
    );

    const window = await atSpaceport(loaded, 700, 0, Math.PI / 2);
    window.intent = intent({ running: true, walk: 1 });
    window.advance(1);
    expect(window.snapshot.pose.position.x).toBeLessThan(
      entrance.position.x + 840
    );
  });

  test('opens over time, admits the doorway only at the endpoint, and re-closes on retreat', async () => {
    const loaded = await content();
    const opening = await atSpaceport(loaded, 1400, -1000);
    expect(firstAttachmentUnits(opening)).toBe(0);
    opening.advance(1);
    expect(firstAttachmentUnits(opening)).toBeGreaterThan(0);
    expect(firstAttachmentUnits(opening)).toBeLessThan(92);
    opening.advance(2);
    expect(firstAttachmentUnits(opening)).toBe(92);

    const session = await atSpaceport(loaded, 1400, -820, 0, 90);
    session.intent = intent({ walk: 1 });
    session.advance(0.03);
    const entrance = loaded.surface.placements.find(
      placement => placement.id === 'eris-surface-87'
    )!;
    expect(session.snapshot.pose.position.z).toBeLessThan(
      entrance.position.z - 800
    );
    session.advance(0.1);
    expect(session.snapshot.pose.position.z).toBeGreaterThan(
      entrance.position.z - 800
    );

    const retreat = await atSpaceport(loaded, 1400, -1300, 0, 92);
    retreat.advance(1);
    expect(firstAttachmentUnits(retreat)).toBeGreaterThan(0);
    expect(firstAttachmentUnits(retreat)).toBeLessThan(92);
    retreat.advance(2);
    expect(firstAttachmentUnits(retreat)).toBe(0);
  });

  test('opens and re-closes STATE OFFICE with its recovered two-leaf Z constructor', async () => {
    const loaded = await content();
    const office = loaded.surface.placements.find(
      placement => placement.id === 'eris-surface-89'
    )!;
    const attachment = office.selection!.structure.attachments[0]!;
    expect(attachment.constructor).toEqual({ leafCount: 2, motionAxis: 'z' });
    expect(attachment.proximityBox).toEqual({
      x: [100, 500],
      z: [-200, 0]
    });
    expect(attachmentOpenLimit(attachment)).toBe(52);

    const opening = await atStructure(
      loaded,
      office.id,
      330,
      -100,
      (3 * Math.PI) / 2
    );
    opening.advance(1);
    expect(firstAttachmentUnits(opening)).toBeGreaterThan(0);
    expect(firstAttachmentUnits(opening)).toBeLessThan(52);
    opening.advance(1);
    expect(firstAttachmentUnits(opening)).toBe(52);

    opening.intent = intent({ walk: 1 });
    opening.advance(0.25);
    expect(opening.snapshot.pose.position.x).toBeLessThan(
      office.position.x + 290
    );

    const retreat = await atStructure(loaded, office.id, 550, -100, 0, 52);
    retreat.advance(2);
    expect(firstAttachmentUnits(retreat)).toBe(0);
  });

  test('resumes exactly where it left off, from its own key', async () => {
    const storage = memoryStorage();
    const loaded = await content();
    const identity = damoclesSaveIdentity(
      loaded.catalogue,
      loaded.presentationSha256
    );
    const session = await DamoclesSession.create(loaded);
    session.intent = intent({ turn: -1, walk: 1 });
    session.advance(3);
    writeDamoclesResume(storage, identity, session);
    expect([...storage.map.keys()]).toEqual([DAMOCLES_RESUME_STORAGE_KEY]);
    expect(DAMOCLES_RESUME_STORAGE_KEY).toBe(
      'mercenary.browser-shell.damocles.session-resume.v1'
    );
    expect(titleStorageKeys('targ').resume).toBe(
      'mercenary.browser-shell.session-resume.v1'
    );
    expect(titleStorageKeys('damocles').save(1)).toBe(
      'mercenary.browser-shell.damocles.save.v1.slot-1'
    );
    const read = readDamoclesResume(storage, identity);
    expect(read.kind).toBe('restored');
    const restored = await DamoclesSession.create(
      loaded,
      read.kind === 'restored' ? read.snapshot : undefined
    );
    expect(restored.snapshot).toEqual(session.snapshot);
  });

  test('preserves an incompatible record for explicit recovery', async () => {
    const storage = memoryStorage();
    const loaded = await content();
    const identity = damoclesSaveIdentity(
      loaded.catalogue,
      loaded.presentationSha256
    );
    storage.setItem(DAMOCLES_RESUME_STORAGE_KEY, '{"schemaVersion":1}');
    expect(readDamoclesResume(storage, identity).kind).toBe('invalid');
    expect(storage.map.size).toBe(1);
    storage.setItem(DAMOCLES_RESUME_STORAGE_KEY, 'not json');
    expect(readDamoclesResume(storage, identity).kind).toBe('invalid');
    storage.setItem(
      DAMOCLES_RESUME_STORAGE_KEY,
      JSON.stringify({
        elapsed: 1,
        pose: { heading: 0, position: { x: 1, y: 2, z: 3 } },
        schemaVersion: 2
      })
    );
    expect(readDamoclesResume(storage, identity).kind).toBe('invalid');
    expect(readDamoclesResume(undefined, identity).kind).toBe('unavailable');
    const fresh = await DamoclesSession.create(loaded);
    expect(fresh.snapshot.cell).toEqual({ x: 7, z: 8 });
  });

  test('starts a new game from a record whose structure the Catalogue no longer has', async () => {
    // A resume written while the port bound a retired Instance (#673) still decodes, but the
    // session refuses to bind it. Boot must fall back as for an unreadable record, not stop.
    const storage = memoryStorage();
    const loaded = await content();
    const identity = damoclesSaveIdentity(
      loaded.catalogue,
      loaded.presentationSha256
    );
    writeDamoclesResume(
      storage,
      identity,
      await DamoclesSession.create(loaded)
    );
    const record = JSON.parse(storage.map.get(DAMOCLES_RESUME_STORAGE_KEY)!);
    expect(record.snapshot.structure.instanceId).toBe('eris-surface-87');
    record.snapshot.structure.instanceId = 'gaea-surface-25';
    storage.setItem(DAMOCLES_RESUME_STORAGE_KEY, JSON.stringify(record));

    const read = readDamoclesResume(storage, identity);
    expect(read.kind).toBe('restored');
    const kept = await openDamoclesResume(read, loaded);
    expect(kept.read).toEqual({
      kind: 'invalid',
      reason: 'saved structure does not match the current cell'
    });
    expect(storage.map.size).toBe(1);

    expect(kept.session.snapshot).toEqual(
      (await DamoclesSession.create(loaded)).snapshot
    );
  });

  test('teleports to an Eris cell centre without changing heading', async () => {
    const session = await DamoclesSession.create(await content());
    const heading = session.snapshot.pose.heading;
    session.teleportToCell(3, 4);
    expect(session.snapshot.cell).toEqual({ x: 3, z: 4 });
    expect(session.snapshot.pose.heading).toBe(heading);
    expect(session.snapshot.pose.position.y).toBe(63);
    expect(() => session.teleportToCell(99, 0)).toThrow(/not on Eris/);
  });

  test('publishes where the player stands against land and sea', async () => {
    const session = await DamoclesSession.create(await content());
    // The arrival stands in CAPITAL SPACEPORT, inside CAPITAL CITY's authored core box.
    expect(session.snapshot.landSea).toBe('core');
    expect(session.snapshot.island?.areaName).toBe('CAPITAL CITY');
    // Every cell the session can walk to is inside that box: the workspace origin is the
    // island origin, so a 0-15 workspace cell is a 0-15 Island-Local Cell, and CAPITAL CITY's
    // core box reaches 21. The coast is well outside the window, which is why `land` and `sea`
    // are pinned against the probe sweep in damocles-islands.test.ts rather than by walking.
    session.teleportToCell(15, 15);
    expect(session.snapshot.landSea).toBe('core');
    expect(session.snapshot.islandCell).toEqual({ x: 15, z: 15 });
  });
});

const motionOf = (session: DamoclesSession) =>
  session['ecs'].query({ with: ['occupancy', 'playerMotion'] })!.playerMotion;

test('a pre-migration walk and Session Resume cross the Spaceport door on the same tick', async () => {
  const loaded = await content();
  const identity = damoclesSaveIdentity(
    loaded.catalogue,
    loaded.presentationSha256
  );
  const text = await Bun.file(
    new URL('./fixtures/damocles-walking.save.json', import.meta.url)
  ).text();
  const saved = decodeDamoclesSave(text, identity, loaded).snapshot;
  const live = await atSpaceport(loaded, 1400, -820, 0, 90);
  const sessions = [live];
  try {
    live.toggleRunning();
    live.intent = intent({ walk: 1 });
    live.advance(0.025);
    expect(comparable(live.captureResume())).toEqual(comparable(saved));
    const storage = memoryStorage();
    writeDamoclesResume(storage, identity, live);
    const resume = readDamoclesResume(storage, identity, loaded);
    if (resume.kind !== 'restored') {
      throw new Error(resume.kind);
    }
    sessions.push(
      await DamoclesSession.create(loaded, saved, {
        allocationOrder: 'reverse'
      })
    );
    expect(motionOf(sessions[1]!).pose.position).not.toBe(saved.pose.position);
    sessions.push(await DamoclesSession.create(loaded, resume.snapshot));
    for (const session of sessions) {
      const m = motionOf(session);
      expect(m.pose).toEqual(saved.pose);
      expect(m.running).toBeTrue();
      expect(m.footTicks).toBe(1);
      expect(session.snapshot.frameAccumulator).toBe(0.25);
      expect(firstAttachmentUnits(session)).toBe(91);
      expect(session.snapshot).toEqual(live.snapshot);
      session.drainEffects();
    }
    for (let i = 0; i < 18; i++) {
      const frames = sessions.map(session => {
        session.intent = intent({
          look: i >= 8 ? 1 : 0,
          running: session.running,
          turn: i >= 12 ? 1 : 0,
          walk: 1
        });
        session.advance(1 / 60);
        const { pose, structure } = session.snapshot;
        return {
          effects: session.drainEffects(),
          pose,
          saved: comparable(session.captureResume()),
          structure
        };
      });
      expect(frames[0]!.structure?.regionIndex).toBe(i < 3 ? 2 : i < 7 ? 1 : 0);
      expect(frames[1]).toEqual(frames[0]);
      expect(frames[2]).toEqual(frames[0]);
    }

    expect(live.snapshot.pose.pitch).not.toBe(saved.pose.pitch);
    expect(live.captureResume().pose.pitch).toBe(saved.pose.pitch);
    live.recentreLook();
    expect(live.snapshot.pose.pitch).toBe(saved.pose.pitch);
  } finally {
    await Promise.all(sessions.map(session => session.close()));
  }
});

test('a failed walking flush publishes no turn, Free Look, contact or sound', async () => {
  const loaded = await content();
  const session = await atSpaceport(loaded, 1000, -820);
  try {
    const storage = memoryStorage();
    const identity = damoclesSaveIdentity(
      loaded.catalogue,
      loaded.presentationSha256
    );
    writeDamoclesResume(storage, identity, session);
    const good = [...storage.map];
    session.intent = intent({ look: 1, running: true, turn: 1, walk: 1 });
    session.drainEffects();
    const before = session.snapshot;
    const world = session['ecs'];
    const flush = world.flush.bind(world);
    let proposed = false;
    world.flush = () => {
      flush();
      const m = motionOf(session);
      proposed =
        m.refused &&
        m.pose.pitch !== before.pose.pitch &&
        m.pose.heading !== before.pose.heading;
      throw new Error('interrupted walk');
    };
    expect(() => session.advance(1 / 30)).toThrow('interrupted walk');
    expect(proposed).toBeTrue();
    world.flush = flush;
    expect(() => session.teleportToCell(3, 4)).toThrow(
      'Damocles session stopped'
    );
    expect(session.snapshot).toEqual(before);
    expect(motionOf(session).refused).toBeFalse();
    expect(session.drainEffects()).toEqual([]);
    expect(() => writeDamoclesResume(storage, identity, session)).toThrow(
      'Damocles session stopped'
    );
    expect([...storage.map]).toEqual(good);
  } finally {
    await session.close();
  }
});

test('an interrupted step across a cell edge leaves the original structure bound', async () => {
  const loaded = await content();
  const entrance = loaded.surface.placements.find(
    p => p.id === 'eris-surface-87'
  )!;
  const units = loaded.surface.grid.cellUnits;
  const edge = (Math.floor(entrance.position.z / units) + 1) * units;
  const session = await atSpaceport(loaded, 0, edge - entrance.position.z - 1);
  try {
    const before = session.snapshot;
    expect(before.structure?.instanceId).toBe(entrance.id);
    session.intent = intent({ walk: 1 });
    const world = session['ecs'];
    const flush = world.flush.bind(world);
    let crossed = false;
    world.flush = () => {
      flush();
      crossed = motionOf(session).pose.position.z >= edge;
      throw new Error('interrupted cell crossing');
    };
    expect(() => session.advance(1 / 30)).toThrow('interrupted cell crossing');
    expect(crossed).toBeTrue();
    expect(session.snapshot).toEqual(before);
  } finally {
    await session.close();
  }
});
