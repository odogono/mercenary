import { beforeAll, describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import { initialHeadCommands } from '../src/damocles/headCommands.ts';
import {
  DAMOCLES_RESUME_STORAGE_KEY,
  createDamoclesResumePersistence,
  encodeDamoclesResumeRecord,
  openDamoclesResume,
  readDamoclesResume
} from '../src/damocles/resume.ts';
import {
  damoclesSaveIdentity,
  decodeDamoclesSave,
  type DamoclesSaveSnapshot
} from '../src/damocles/save.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import type { Effect } from '../src/damocles/story.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import { presentationIdentity } from '../src/damocles/title.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { comparable, initialDamoclesSaveScript } from './damocles-story.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';
import { residentSave, resumeStorage } from './fixtures/resident.ts';

let loaded: DamoclesContent;

/// The ask for a message's tone, as the session makes it when the message begins.
const shown = (id: Parameters<typeof presentedText>[1]): Effect => ({
  text: presentedText(loaded.strings, id)!,
  type: 'message'
});

beforeAll(async () => {
  const [catalogueValue, presentation, stringsValue] = await Promise.all([
    loadCatalogue(),
    Bun.file(new URL('../damocles/eris.json', import.meta.url)).json(),
    Bun.file('../payload/damocles/strings.json').json()
  ]);
  const catalogue = catalogueValue;
  const doc = readErisPresentation(presentation);
  loaded = {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    models: modelsOf(catalogue),
    poses: await arrivalPoses(),
    presentationSha256: await presentationIdentity([
      await Bun.file('damocles/eris.json').text()
    ]),
    strings: parseDamoclesStrings(stringsValue),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
});

const besideKey = async (soundPermitted = true): Promise<DamoclesSession> => {
  const parent = loaded.surface.placements.find(
    placement => placement.id === 'eris-surface-87'
  )!;
  const key = loaded.catalogue.instances.find(
    instance => instance.id === 'object-slot-183'
  )!;
  const [x, _y, z] = key.placement!.position;
  return DamoclesSession.create(
    loaded,
    {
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
        body: 'body-11',
        heading: 0,
        pitch: 0,
        position: {
          x: parent.position.x + x,
          y: loaded.doc.eye.heightUnits,
          z: parent.position.z + z
        }
      },
      residence: [],
      running: false,
      script: initialDamoclesSaveScript(),
      scrollCounter: 0,
      spaceMemory: null,
      structure: {
        attachments: parent.selection!.structure.attachments.map(
          attachment => ({
            latch: 'closed' as const,
            openUnits: 0,
            slot: attachment.slot
          })
        ),
        doorway: null,
        floor: 0,
        instanceId: parent.id,
        regionIndex: 0,
        ride: null
      }
    } satisfies DamoclesSaveSnapshot,
    { soundPermitted: () => soundPermitted }
  );
};

const carriedResidence = (instance: string) => ({
  instance,
  residence: {
    kind: 'carried' as const,
    placementClass: loaded.catalogue.instances.find(
      item => item.id === instance
    )!.placementClass!
  }
});

const dynamicAtOrigin = async (
  instance: string,
  carried: readonly string[] = [],
  content = loaded
): Promise<DamoclesSession> =>
  DamoclesSession.create(content, {
    angleBytes: [],
    bodyTurn: 0,
    briefcaseStore: [],
    carried: [...carried],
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
      body: 'body-11',
      heading: 0,
      pitch: 0,
      position: { x: 0, y: content.doc.eye.heightUnits, z: 0 }
    },
    residence: [
      ...carried.map(instance => ({
        instance,
        residence: {
          kind: 'carried' as const,
          placementClass: content.catalogue.instances.find(
            item => item.id === instance
          )!.placementClass!
        }
      })),
      {
        instance,
        residence: {
          body: 'body-11',
          kind: 'surface' as const,
          placementClass: content.catalogue.instances.find(
            item => item.id === instance
          )!.placementClass!,
          position: { x: 0, y: 0, z: 0 }
        }
      }
    ],
    running: false,
    script: initialDamoclesSaveScript(),
    scrollCounter: 0,
    spaceMemory: null,
    structure: null
  });

describe('ordinary Eris limo-key take and drop', () => {
  test('observed: restoring an elevated Pose preserves the height used by direct placement', async () => {
    const saved = (
      await dynamicAtOrigin('object-slot-151', ['object-slot-92'])
    ).captureResume();
    const session = await DamoclesSession.create(loaded, {
      ...saved,
      pose: { ...saved.pose, position: { x: 0, y: 380, z: 0 } }
    });
    expect(session.snapshot.pose.position.y).toBe(380);
    expect(session.drop()).toEqual({ kind: 'dropped' });
    expect(session.snapshot.residence).toContainEqual({
      instance: 'object-slot-92',
      residence: {
        body: 'body-11',
        kind: 'surface',
        placementClass: 0,
        position: { x: 0, y: 317, z: 0 }
      }
    });
  });
  test('derived: support height compares world Y before returning parent-local residence', async () => {
    const saved = (await besideKey()).captureResume();
    const key = loaded.catalogue.instances.find(
      instance => instance.id === 'object-slot-183'
    )!;
    const parentModel = loaded.catalogue.instances.find(
      instance => instance.id === 'eris-surface-87'
    )!.model;
    for (const top of [2, 12]) {
      const content = {
        ...loaded,
        catalogue: {
          ...loaded.catalogue,
          modelIndex: loaded.catalogue.modelIndex.map(model =>
            model.id === key.model
              ? { ...model, supportTop: top }
              : model.id === parentModel
                ? { ...model, storeyHeight: 200 }
                : model
          )
        },
        surface: {
          ...loaded.surface,
          placements: loaded.surface.placements.map(placement =>
            placement.id === 'eris-surface-87'
              ? { ...placement, position: { ...placement.position, y: 60 } }
              : placement
          )
        }
      };
      const session = await DamoclesSession.create(content, {
        ...saved,
        carried: ['object-slot-92', 'object-slot-39'],
        residence: ['object-slot-92', 'object-slot-39'].map(carriedResidence)
      });
      expect(session.drop()).toEqual({
        kind: top === 2 ? 'dropped' : 'refused'
      });
      if (top === 2) {
        expect(session.snapshot.residence).toContainEqual({
          instance: 'object-slot-92',
          residence: {
            body: 'body-11',
            insertionGroup: 12,
            kind: 'structure',
            level: 0,
            parent: 'eris-surface-87',
            // `$0546C4`: the support's class, KEY- V.I.P. LIMO's authored 4.
            placementClass: 4,
            position: { x: 1038, y: 2, z: 789 }
          }
        });
      }
    }
  });
  test('derived: slot 74 is drawn but never selected', async () => {
    const session = await dynamicAtOrigin('object-slot-74');
    expect(session.snapshot.residents.map(resident => resident.id)).toContain(
      'object-slot-74'
    );
    expect(session.snapshot.selection).toEqual({ kind: 'none' });
    expect(session.take()).toEqual({ kind: 'refused' });
  });
  test('derived: support uses the native top and refuses unknown or rejected model forms', async () => {
    const supportModel = loaded.catalogue.instances.find(
      instance => instance.id === 'object-slot-151'
    )!.model;
    for (const top of [12, null, undefined] as const) {
      const content = {
        ...loaded,
        catalogue: {
          ...loaded.catalogue,
          modelIndex: loaded.catalogue.modelIndex.map(model => {
            if (model.id !== supportModel) {
              return model;
            }
            const { supportTop: _supportTop, ...withoutTop } = model;
            return top === undefined
              ? withoutTop
              : { ...withoutTop, supportTop: top };
          })
        }
      };
      const session = await dynamicAtOrigin(
        'object-slot-151',
        ['object-slot-92'],
        content
      );
      expect(session.drop()).toEqual({
        kind: top === 12 ? 'dropped' : 'refused'
      });
      if (top === 12) {
        expect(session.snapshot.residence).toContainEqual({
          instance: 'object-slot-92',
          residence: {
            body: 'body-11',
            kind: 'surface',
            // `$0546C4`: the support's class, DAMOCLES FILE's authored 4.
            placementClass: 4,
            position: { x: 0, y: 12, z: 0 }
          }
        });
      }
    }
  });
  test('observed: overflow contents stay hidden at their Catalogue placement', async () => {
    const carried = [
      'object-slot-108',
      'object-slot-92',
      'object-slot-178',
      'object-slot-151',
      'object-slot-157',
      'object-slot-158',
      'object-slot-180',
      'object-slot-202',
      'object-slot-203',
      'object-slot-204',
      'object-slot-183'
    ];
    const session = await DamoclesSession.create(loaded, {
      ...(await besideKey()).captureResume(),
      carried,
      residence: carried.map(carriedResidence),
      script: initialDamoclesSaveScript()
    });
    session.drop();
    session.advance(200 / 50);
    expect(session.drop()).toEqual({ kind: 'dropped' });
    expect(session.snapshot.briefcaseStore).toEqual(['object-slot-183']);
    expect(
      session.snapshot.residents.map(resident => resident.id)
    ).not.toContain('object-slot-183');
    expect(session.snapshot.selection).not.toMatchObject({
      instance: 'object-slot-183'
    });
  });
  test('observed: the live slot-0 flag bypasses both take refusal bits', async () => {
    const content = {
      ...loaded,
      catalogue: {
        ...loaded.catalogue,
        instances: [
          ...loaded.catalogue.instances,
          {
            ...loaded.catalogue.instances.find(
              instance => instance.id === 'object-slot-156'
            )!,
            handling: {
              ...loaded.catalogue.instances.find(
                instance => instance.id === 'object-slot-156'
              )!.handling!,
              carried: true
            },
            id: 'object-slot-0',
            location: null
          }
        ]
      }
    };
    expect(
      (await dynamicAtOrigin('object-slot-156', [], content)).take()
    ).toEqual({
      kind: 'took'
    });
    expect(
      (await dynamicAtOrigin('object-slot-3', [], content)).take()
    ).toEqual({
      kind: 'took'
    });
  });
  test('derived: slot 39 bypasses zero supply and zero requirement as well as rank comparison', async () => {
    const content = {
      ...loaded,
      catalogue: {
        ...loaded.catalogue,
        instances: loaded.catalogue.instances.map(instance =>
          instance.id === 'object-slot-151'
            ? {
                ...instance,
                handling: {
                  ...instance.handling!,
                  byte: 4,
                  suppliedSupportRank: 0
                }
              }
            : instance
        )
      }
    };
    const zeroSupply = await dynamicAtOrigin(
      'object-slot-151',
      ['object-slot-92', 'object-slot-39'],
      content
    );
    expect(zeroSupply.drop()).toEqual({ kind: 'dropped' });
    const zeroRequirement = await dynamicAtOrigin('object-slot-151', [
      'object-slot-215',
      'object-slot-39'
    ]);
    expect(zeroRequirement.drop()).toEqual({ kind: 'dropped' });
  });
  test('takes the selected key atomically and launches slot 2 once', async () => {
    const session = await besideKey();
    expect(session.snapshot.selection).toEqual({
      inRange: true,
      instance: 'object-slot-183',
      kind: 'object'
    });
    expect(session.snapshot.residents.map(resident => resident.id)).toEqual([
      'object-slot-183'
    ]);
    expect(session.snapshot.residents[0]?.mesh?.displayCode).toBe('VL');

    expect(session.take()).toEqual({ kind: 'took' });
    expect(session.snapshot).toMatchObject({
      carried: ['object-slot-183'],
      inventoryLabel: '',
      message: { id: 'dialogue', offset: 0, remainingFrames: 200 },
      scrollCounter: -16
    });
    expect(session.snapshot.residence).toEqual([
      {
        instance: 'object-slot-183',
        residence: { kind: 'carried', placementClass: 4 }
      }
    ]);
    expect(session.snapshot.residents).toEqual([]);
    expect(session.drainEffects()).toEqual([
      shown('script2-inline-1'),
      { cue: 'take', type: 'sound-request' }
    ]);
    expect(session.take()).toEqual({ kind: 'refused' });
    expect(session.drainEffects()).toEqual([]);
  });

  test('gates the opposite action until the inventory label finishes', async () => {
    const session = await besideKey();
    session.take();
    expect(session.drop()).toEqual({ kind: 'refused' });
    session.advance(8 / 50);
    expect(session.snapshot.inventoryLabel).toBe('KEY- V.I');
    session.advance(8 / 50);
    expect(session.snapshot.scrollCounter).toBe(0);
    expect(session.drop()).toEqual({ kind: 'dropped' });
    expect(session.snapshot.carried).toEqual([]);
    expect(session.drainEffects()).toEqual([
      shown('script2-inline-1'),
      { cue: 'take', type: 'sound-request' },
      { cue: 'drop', type: 'sound-request' }
    ]);
  });

  test('presents the missing-group refusal only after slot 2 has parked', async () => {
    const pending = await besideKey();
    pending.take();
    pending.advance(16 / 50);
    const pendingSnapshot = pending.captureResume();
    const inRegion2 = await DamoclesSession.create(loaded, {
      ...pendingSnapshot,
      structure: { ...pendingSnapshot.structure!, regionIndex: 1 }
    });
    expect(inRegion2.drop()).toEqual({ kind: 'refused' });
    expect(inRegion2.snapshot.message?.id).toBe('dialogue');

    pending.advance((1000 - 16) / 50);
    const parkedSnapshot = pending.captureResume();
    const parkedInRegion2 = await DamoclesSession.create(loaded, {
      ...parkedSnapshot,
      structure: { ...parkedSnapshot.structure!, regionIndex: 1 }
    });
    expect(parkedInRegion2.drop()).toEqual({ kind: 'refused' });
    expect(parkedInRegion2.snapshot.message).toEqual({
      id: 'system-string-9',
      offset: 0,
      remainingFrames: 200
    });
    expect(parkedInRegion2.drainEffects()).toEqual([shown('system-string-9')]);
  });

  test('keeps state changes when the recovered sound guard refuses', async () => {
    const session = await besideKey(false);
    expect(session.take()).toEqual({ kind: 'took' });
    expect(session.snapshot.carried).toEqual(['object-slot-183']);
    // `$7A0C` guards the take's cue, not the tone of the message the take launches.
    expect(session.drainEffects()).toEqual([shown('script2-inline-1')]);
  });

  test('takes a non-key surface resident and keeps it at the Carried Stack head', async () => {
    const sunshade = loaded.catalogue.instances.find(
      instance => instance.id === 'object-slot-92'
    )!;
    const [x, _y, z] = sunshade.location!.position;
    const session = await DamoclesSession.create(loaded, {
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
        body: 'body-11',
        heading: 0,
        pitch: 0,
        position: {
          x: x * 65_536,
          y: loaded.doc.eye.heightUnits,
          z: z * 65_536
        }
      },
      residence: [],
      running: false,
      script: initialDamoclesSaveScript(),
      scrollCounter: 0,
      spaceMemory: null,
      structure: null
    });
    expect(session.snapshot.selection).toEqual({
      inRange: true,
      instance: 'object-slot-92',
      kind: 'object'
    });
    expect(session.take()).toEqual({ kind: 'took' });
    expect(session.snapshot.carried).toEqual(['object-slot-92']);
    expect(session.snapshot.residence).toEqual([
      {
        instance: 'object-slot-92',
        residence: { kind: 'carried', placementClass: 0 }
      }
    ]);
  });

  test('rotates the head and drops the newly selected object', async () => {
    const session = await DamoclesSession.create(loaded, {
      angleBytes: [],
      bodyTurn: 0,
      briefcaseStore: [],
      carried: ['object-slot-183', 'object-slot-92'],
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
        body: 'body-11',
        heading: 0,
        pitch: 0,
        position: { x: 0, y: loaded.doc.eye.heightUnits, z: 0 }
      },
      residence: [
        {
          instance: 'object-slot-183',
          residence: { kind: 'carried', placementClass: 4 }
        },
        {
          instance: 'object-slot-92',
          residence: { kind: 'carried', placementClass: 0 }
        }
      ],
      running: false,
      script: initialDamoclesSaveScript(),
      scrollCounter: 0,
      spaceMemory: null,
      structure: null
    });
    expect(session.snapshot.inventoryLabel).toContain('KEY-');
    expect(session.rotateForward()).toEqual({ kind: 'rotated' });
    expect(session.snapshot.carried).toEqual([
      'object-slot-92',
      'object-slot-183'
    ]);
    session.advance(16 / 50);
    expect(session.snapshot.inventoryLabel).toBe('SUNSHADE');
    // Head Commands are bound but not yet given behaviour (#598), so none changes the head.
    for (const command of ['open', 'read', 'next', 'previous'] as const) {
      expect(session.headCommand(command)).toEqual({ kind: 'ignored' });
    }
    expect(session.snapshot.inventoryLabel).toBe('SUNSHADE');
    expect(session.drop()).toEqual({ kind: 'dropped' });
    expect(session.snapshot.carried).toEqual(['object-slot-183']);
    expect(
      session.snapshot.residence.find(
        item => item.instance === 'object-slot-92'
      )?.residence.kind
    ).toBe('surface');
  });

  test('derives capacity and round-trips the BRIEFCASE overflow store', async () => {
    const session = await dynamicAtOrigin('object-slot-108', [
      'object-slot-92',
      'object-slot-178'
    ]);
    expect(session.take()).toEqual({ kind: 'took' });
    expect(session.snapshot.carried).toEqual([
      'object-slot-108',
      'object-slot-92',
      'object-slot-178'
    ]);
    expect(session.snapshot.capacity).toBe(20);
    expect(session.snapshot.briefcaseStore).toEqual([]);

    const carried = [
      'object-slot-108',
      'object-slot-92',
      'object-slot-178',
      'object-slot-151',
      'object-slot-157',
      'object-slot-158',
      'object-slot-180',
      'object-slot-183',
      'object-slot-202',
      'object-slot-203',
      'object-slot-204',
      'object-slot-215',
      'object-slot-225',
      'object-slot-230',
      'object-slot-234'
    ];
    const overflow = await DamoclesSession.create(loaded, {
      angleBytes: [],
      bodyTurn: 0,
      briefcaseStore: [],
      carried,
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
        body: 'body-11',
        heading: 0,
        pitch: 0,
        position: { x: 0, y: loaded.doc.eye.heightUnits, z: 0 }
      },
      residence: carried.map(carriedResidence),
      running: false,
      script: initialDamoclesSaveScript(),
      scrollCounter: 0,
      spaceMemory: null,
      structure: null
    });
    expect(overflow.drop()).toEqual({ kind: 'refused' });
    expect(overflow.snapshot.message?.id).toBe('system-string-1');
    const encoded = await residentSave('damocles-resident');
    const identity = damoclesSaveIdentity(
      loaded.catalogue,
      loaded.presentationSha256
    );
    const saved = decodeDamoclesSave(encoded, identity, loaded).snapshot;
    const manual = await DamoclesSession.create(loaded, saved);
    const resumed = await openDamoclesResume(
      readDamoclesResume(
        resumeStorage(DAMOCLES_RESUME_STORAGE_KEY, encoded),
        identity,
        loaded
      ),
      loaded
    );
    expect(resumed.read.kind).toBe('restored');
    const reversed = await DamoclesSession.create(loaded, saved, {
      allocationOrder: 'reverse'
    });
    const sessions = [overflow, manual, resumed.session, reversed];
    for (const current of sessions) {
      expect(comparable(current.captureResume())).toEqual(comparable(saved));
      expect(current.snapshot.carried).toEqual(carried);
    }
    // The refusal already happened. Restoring must not repeat its presentation.
    expect(overflow.drainEffects()).toEqual([shown('system-string-1')]);
    expect(resumed.session.drainEffects()).toEqual([]);
    expect(manual.drainEffects()).toEqual([]);
    const continuations = await Promise.all(
      sessions.map(async current => {
        expect(current.captureResume().pendingBriefcaseDrop).toEqual({
          head: 'object-slot-108',
          residence: {
            body: 'body-11',
            kind: 'surface',
            placementClass: 0,
            position: { x: 0, y: 0, z: 0 }
          }
        });
        current.intent = { ...current.intent, walk: 1 };
        current.advance(200 / 50);
        current.intent = { ...current.intent, walk: 0 };
        const movedPose = current.snapshot.pose.position;
        expect(movedPose.z).toBeGreaterThan(0);

        // Let each label finish scrolling before the next command.
        expect(current.rotateForward()).toEqual({ kind: 'rotated' });
        expect(current.snapshot.carried).toEqual([
          ...carried.slice(1),
          carried[0]!
        ]);
        current.advance(16 / 50);
        expect(current.snapshot.inventoryLabel).toBe('SUNSHADE');
        expect(current.rotateBackward()).toEqual({ kind: 'rotated' });
        expect(current.snapshot.carried).toEqual(carried);
        current.advance(16 / 50);
        expect(current.snapshot.inventoryLabel).toBe('BRIEFCASE');

        expect(current.drop()).toEqual({ kind: 'dropped' });
        expect(current.snapshot.residence).toContainEqual({
          instance: 'object-slot-108',
          residence: {
            body: 'body-11',
            kind: 'surface',
            placementClass: 0,
            position: { x: movedPose.x, y: 0, z: movedPose.z }
          }
        });
        expect(current.snapshot.carried).toEqual(carried.slice(1, 10));
        expect(current.snapshot.briefcaseStore).toEqual(carried.slice(10));
        const split = current.captureResume();
        expect(
          (await DamoclesSession.create(loaded, split)).snapshot.briefcaseStore
        ).toEqual(carried.slice(10));
        current.advance(16 / 50);
        expect(current.take()).toEqual({ kind: 'took' });
        expect(current.snapshot.carried).toEqual(carried);
        expect(current.snapshot.briefcaseStore).toEqual([]);
        return {
          after: comparable(current.captureResume()),
          effects: current.drainEffects(),
          split: comparable(split)
        };
      })
    );
    expect(continuations[0]!.effects).toEqual([
      { cue: 'take', type: 'sound-request' },
      { cue: 'take', type: 'sound-request' },
      { cue: 'drop', type: 'sound-request' },
      { cue: 'take', type: 'sound-request' }
    ]);
    for (const restored of continuations.slice(1)) {
      expect(restored).toEqual(continuations[0]!);
    }
  });

  test('uses the live ANTIGRAV residence only for the bit-five bypass', async () => {
    const refused = await dynamicAtOrigin('object-slot-3');
    expect(refused.take()).toEqual({ kind: 'refused' });
    expect(refused.snapshot.message?.id).toBe('system-string-2');

    const accepted = await dynamicAtOrigin('object-slot-3', [
      'object-slot-157'
    ]);
    expect(accepted.take()).toEqual({ kind: 'took' });
    expect(accepted.snapshot.carried).toEqual([
      'object-slot-3',
      'object-slot-157'
    ]);

    const liveHandling = {
      ...loaded,
      catalogue: {
        ...loaded.catalogue,
        instances: loaded.catalogue.instances.map(instance =>
          instance.id === 'object-slot-157'
            ? {
                ...instance,
                handling: { ...instance.handling!, carried: true }
              }
            : instance
        )
      }
    };
    const listedNotStacked = await dynamicAtOrigin(
      'object-slot-3',
      [],
      liveHandling
    );
    expect(listedNotStacked.take()).toEqual({ kind: 'took' });
  });

  test('forces a nearby support placement and refuses a failed rank without ground fallback', async () => {
    const supported = await dynamicAtOrigin('object-slot-151', [
      'object-slot-92'
    ]);
    expect(supported.drop()).toEqual({ kind: 'dropped' });
    expect(supported.snapshot.residence).toContainEqual({
      instance: 'object-slot-92',
      residence: {
        body: 'body-11',
        kind: 'surface',
        // The support's class, not SUNSHADE's own authored 0.
        placementClass: 4,
        position: { x: 0, y: 2, z: 0 }
      }
    });

    const refused = await dynamicAtOrigin('object-slot-151', [
      'object-slot-202'
    ]);
    expect(refused.drop()).toEqual({ kind: 'refused' });
    expect(refused.snapshot.carried).toEqual(['object-slot-202']);
    expect(refused.snapshot.message?.id).toBe('system-string-9');
  });
});

/// `session` with `instance` placed on the surface far from the player at the origin.
const awayFrom = async (
  session: DamoclesSession,
  instance: string
): Promise<DamoclesSession> => {
  const saved = session.captureResume();
  return DamoclesSession.create(loaded, {
    ...saved,
    residence: [
      ...saved.residence.filter(item => item.instance !== instance),
      {
        instance,
        residence: {
          body: 'body-11',
          kind: 'surface' as const,
          placementClass: loaded.catalogue.instances.find(
            item => item.id === instance
          )!.placementClass!,
          position: { x: 0x4_00_00, y: 0, z: 0 }
        }
      }
    ]
  });
};

const residenceOf = (session: DamoclesSession, instance: string) =>
  session.snapshot.residence.find(item => item.instance === instance)
    ?.residence;

describe('console fetch', () => {
  test('places a far object where a Drop would, leaving the Carried Stack alone', async () => {
    const dropped = await dynamicAtOrigin('object-slot-202', [
      'object-slot-92'
    ]);
    // Nothing for SUNSHADE to rest on: move the origin resident away before dropping.
    const clear = await awayFrom(dropped, 'object-slot-202');
    expect(clear.drop()).toEqual({ kind: 'dropped' });

    const fetching = await awayFrom(
      await dynamicAtOrigin('object-slot-92'),
      'object-slot-92'
    );
    expect(fetching.fetchObject(92)).toEqual({ kind: 'fetched', slot: 92 });
    expect(residenceOf(fetching, 'object-slot-92')).toEqual(
      residenceOf(clear, 'object-slot-92')
    );
    expect(fetching.snapshot.carried).toEqual([]);
    expect(fetching.snapshot.scrollCounter).toBe(0);
    expect(fetching.drainEffects()).toEqual([
      { cue: 'drop', type: 'sound-request' }
    ]);
  });

  test('never takes the fetched object as its own support', async () => {
    const near = await dynamicAtOrigin('object-slot-92');
    const far = await awayFrom(
      await dynamicAtOrigin('object-slot-92'),
      'object-slot-92'
    );
    expect(near.fetchObject(92).kind).toBe('fetched');
    expect(far.fetchObject(92).kind).toBe('fetched');
    expect(residenceOf(near, 'object-slot-92')).toEqual(
      residenceOf(far, 'object-slot-92')
    );
  });

  test('rests on a nearby support, or reports no room in the console only', async () => {
    const supportedWorld = await awayFrom(
      await dynamicAtOrigin('object-slot-151'),
      'object-slot-92'
    );
    expect(supportedWorld.fetchObject(92)).toEqual({
      kind: 'fetched',
      slot: 92
    });
    expect(residenceOf(supportedWorld, 'object-slot-92')).toEqual({
      body: 'body-11',
      kind: 'surface',
      placementClass: 4,
      position: { x: 0, y: 2, z: 0 }
    });

    const refused = await awayFrom(
      await dynamicAtOrigin('object-slot-151'),
      'object-slot-202'
    );
    const before = residenceOf(refused, 'object-slot-202');
    expect(refused.fetchObject(202)).toEqual({ kind: 'noRoom', slot: 202 });
    expect(residenceOf(refused, 'object-slot-202')).toEqual(before);
    expect(refused.snapshot.message).toBeNull();
    expect(refused.drainEffects()).toEqual([]);
  });

  test('moves a heavy object, but not a carried one or while the label scrolls', async () => {
    const heavy = await awayFrom(
      await dynamicAtOrigin('object-slot-3'),
      'object-slot-3'
    );
    expect(heavy.fetchObject(3)).toEqual({ kind: 'fetched', slot: 3 });

    const holding = await dynamicAtOrigin('object-slot-202', [
      'object-slot-92'
    ]);
    expect(holding.fetchObject(92)).toEqual({
      kind: 'alreadyCarried',
      slot: 92
    });
    expect(holding.snapshot.carried).toEqual(['object-slot-92']);

    const scrolling = await DamoclesSession.create(loaded, {
      ...(
        await awayFrom(await dynamicAtOrigin('object-slot-3'), 'object-slot-3')
      ).captureResume(),
      scrollCounter: 16
    });
    expect(scrolling.fetchObject(3)).toEqual({
      kind: 'busy',
      reason: 'the Carried Stack is still scrolling'
    });
  });

  test('a fetched object keeps its new Residence across a Save', async () => {
    const session = await awayFrom(
      await dynamicAtOrigin('object-slot-92'),
      'object-slot-92'
    );
    expect(session.fetchObject(92).kind).toBe('fetched');
    const restored = await DamoclesSession.create(
      loaded,
      session.captureResume()
    );
    expect(residenceOf(restored, 'object-slot-92')).toEqual(
      residenceOf(session, 'object-slot-92')
    );
  });
});

const briefcaseWarningFixture = async () => {
  const identity = damoclesSaveIdentity(
    loaded.catalogue,
    loaded.presentationSha256
  );
  const { snapshot } = decodeDamoclesSave(
    await residentSave('damocles-resident'),
    identity,
    loaded
  );
  return { identity, snapshot };
};

describe('Damocles Resident World', () => {
  test('Save and Resume between rotations preserve a pending BRIEFCASE Drop', async () => {
    const { identity, snapshot } = await briefcaseWarningFixture();
    const live = await DamoclesSession.create(loaded, snapshot);
    const sessions = [live];
    try {
      expect(live.rotateForward().kind).toBe('rotated');
      live.advance(16 / 50);
      expect(live.drop().kind).toBe('refused');
      const encoded = encodeDamoclesResumeRecord(identity, live);
      const rotated = decodeDamoclesSave(encoded, identity, loaded).snapshot;
      expect(rotated.carried.at(-1)).toBe('object-slot-108');
      expect(rotated.pendingBriefcaseDrop).toEqual(
        snapshot.pendingBriefcaseDrop
      );
      sessions.push(
        await DamoclesSession.create(loaded, rotated, {
          allocationOrder: 'reverse'
        })
      );
      const resumed = await openDamoclesResume(
        readDamoclesResume(
          resumeStorage(DAMOCLES_RESUME_STORAGE_KEY, encoded),
          identity,
          loaded
        ),
        loaded
      );
      sessions.push(resumed.session);
      expect(resumed.read.kind).toBe('restored');
      live.drainEffects();
      for (const session of sessions) {
        expect(session.drainEffects()).toEqual([]);
        expect(session.drop().kind).toBe('refused');
        expect(session.rotateBackward().kind).toBe('rotated');
        session.advance(4);
        expect(session.drop().kind).toBe('dropped');
        const split = session.captureResume();
        expect(split.pendingBriefcaseDrop).toBeNull();
        expect(split.briefcaseStore).toEqual(snapshot.carried.slice(10));
        expect(split.carried).toEqual(snapshot.carried.slice(1, 10));
        expect(session.drainEffects()).toEqual([
          { cue: 'take', type: 'sound-request' },
          { cue: 'drop', type: 'sound-request' }
        ]);
      }
      for (const copy of sessions.slice(1)) {
        expect(comparable(copy.captureResume())).toEqual(
          comparable(live.captureResume())
        );
      }
    } finally {
      await Promise.all(sessions.map(session => session.close()));
    }
  });

  test('direct placement cannot bypass the stack or BRIEFCASE Store', async () => {
    const { snapshot } = await briefcaseWarningFixture();
    const session = await DamoclesSession.create(loaded, snapshot);
    try {
      const residents = session['residents'];
      const before = session.captureResume();
      expect(() => residents.place(residents.head!)).toThrow(
        'stack membership'
      );
      expect(() =>
        residents.place('object-slot-95', {
          kind: 'carried',
          placementClass: 0
        })
      ).toThrow('stack membership');
      expect(comparable(session.captureResume())).toEqual(comparable(before));
      session.advance(4);
      expect(session.drop().kind).toBe('dropped');
      const split = session.captureResume();
      expect(() => residents.place(residents.stored[0]!)).toThrow(
        'stack membership'
      );
      expect(comparable(session.captureResume())).toEqual(comparable(split));
    } finally {
      await session.close();
    }
  });

  test('a domain failure inside a transaction stops play and preserves its cause', async () => {
    const session = await DamoclesSession.create(loaded);
    try {
      const cause = new Error('invalid Body data');
      expect(() =>
        session['residents'].commit(() => {
          throw cause;
        })
      ).toThrow('Damocles session stopped: Error: invalid Body data');
      expect(session.failure?.cause).toBe(cause);
      expect(() => session.captureResume()).toThrow(session.failure!);
    } finally {
      await session.close();
    }
  });

  test('scripted removal cancels the warning at ten items or when the case leaves', async () => {
    const { snapshot } = await briefcaseWarningFixture();
    for (const slots of [[108], [92, 178, 151, 157, 158]]) {
      const session = await DamoclesSession.create(loaded, snapshot);
      try {
        for (const slot of slots) {
          session['residents'].takeAway(`object-slot-${slot}`);
        }
        expect(session.captureResume().pendingBriefcaseDrop).toBeNull();
      } finally {
        await session.close();
      }
    }
  });

  test('removal preserves the entity, its departure and fixed scenery order across restoration', async () => {
    const session = await DamoclesSession.create(loaded);
    try {
      const world = session['ecs'];
      const keys = () =>
        world
          .queryAll({ with: ['resident'] })
          .map(row => row.resident.instance);
      const expected = loaded.catalogue.instances
        .filter(item => item.handling !== null)
        .map(item => item.id);
      expect(expected.length).toBe(241);
      expect(new Set(keys())).toEqual(new Set(expected));
      const id = 'object-slot-92';
      session.teleportToCell(0, 0);
      expect(session.fetchObject(92).kind).toBe('fetched');
      const before = session.snapshot.residence;
      expect(session.destroyBody('body-11')).toBe(true);
      const saved = session.captureResume();
      expect(saved.removedResidents).toContain(id);
      expect(saved.removedResidents?.some(key => !expected.includes(key))).toBe(
        true
      );
      expect(saved.residence).toEqual(before);
      expect(new Set(keys())).toEqual(new Set(expected));
      const copy = await DamoclesSession.create(loaded, saved, {
        allocationOrder: 'reverse'
      });
      try {
        expect(copy.snapshot.removedResidents).toEqual(saved.removedResidents!);
        expect(copy.snapshot.residence).toEqual(before);
        expect(copy['residenceFor'](id)).toBeUndefined();
      } finally {
        await copy.close();
      }
    } finally {
      await session.close();
    }
  });

  test.each([
    'Take',
    'Drop',
    'rotation',
    'BRIEFCASE split',
    'Body destruction'
  ])(
    '%s rolls back on a failed flush and protects the checkpoint',
    async operation => {
      const { identity, snapshot } = await briefcaseWarningFixture();
      const session =
        operation === 'Take' || operation === 'Drop'
          ? await dynamicAtOrigin('object-slot-92')
          : await DamoclesSession.create(loaded, snapshot);
      try {
        if (operation === 'Drop') {
          expect(session.take().kind).toBe('took');
          session.advance(0.5);
        }
        if (operation === 'BRIEFCASE split') {
          session.advance(4);
        }
        const before = session.snapshot;
        const bytes = session.captureResume().stackBytes;
        session.drainEffects();
        let record = '';
        const persistence = createDamoclesResumePersistence({
          identity,
          session: () => session,
          storage: {
            getItem: () => record,
            removeItem: () => {
              record = '';
            },
            setItem: (_, value) => {
              record = value;
            }
          }
        });
        persistence.dirty();
        expect(persistence.checkpoint(true).kind).toBe('written');
        const good = record;
        const world = session['ecs'];
        const flush = world.flush.bind(world);
        world.flush = () => {
          flush();
          throw new Error('injected flush failure');
        };
        expect(() => {
          if (operation === 'Take') {
            session.take();
          } else if (operation === 'rotation') {
            session.rotateBackward();
          } else if (operation === 'Body destruction') {
            session.destroyBody('body-11');
          } else {
            session.drop();
          }
        }).toThrow('injected flush failure');
        expect(session.snapshot).toEqual(before);
        expect(session['residents'].bytes).toEqual(bytes!);
        expect(session.drainEffects()).toEqual([]);
        expect(() => session.advance(1 / 60)).toThrow(
          'Damocles session stopped'
        );
        expect(() => session.captureResume()).toThrow(
          'Damocles session stopped'
        );
        expect(() => session.rotateForward()).toThrow(
          'Damocles session stopped'
        );
        persistence.dirty();
        expect(persistence.checkpoint(true).kind).toBe('failed');
        expect(record).toBe(good);
      } finally {
        await session.close();
      }
    }
  );

  test('BOOK returns the same gift Resident and rolls back an interrupted exchange', async () => {
    for (const interrupted of [false, true]) {
      const session = await DamoclesSession.create(loaded);
      try {
        const residents = session['residents'];
        const gift = 'object-slot-219';
        const entity = () =>
          session['ecs']
            .queryAll({ with: ['resident'] })
            .find(row => row.resident.instance === gift)!.id;
        const original = entity();
        residents.remove([gift]);
        residents.take('object-slot-95', 0);
        const before = session.snapshot;
        const bytes = residents.bytes;
        if (interrupted) {
          residents.take = () => {
            throw new Error('interrupted gift');
          };
          expect(() => session['exchangeCrystal']()).toThrow(
            'interrupted gift'
          );
          expect(session.snapshot).toEqual(before);
          expect(residents.bytes).toEqual(bytes);
          expect(session.drainEffects()).toEqual([]);
        } else {
          session['exchangeCrystal']();
          expect(residents.carried).toEqual([gift]);
          expect(residents.isRemoved(gift)).toBe(false);
          expect(residents.isRemoved('object-slot-95')).toBe(true);
          expect(entity()).toBe(original);
        }
      } finally {
        await session.close();
      }
    }
  });

  test('a failure halfway through unpacking the BRIEFCASE rolls back every restored object', async () => {
    const { snapshot } = await briefcaseWarningFixture();
    const session = await DamoclesSession.create(loaded, snapshot);
    try {
      session.advance(4);
      expect(session.drop().kind).toBe('dropped');
      session.advance(0.5);
      session.drainEffects();
      const before = session.snapshot;
      const residents = session['residents'];
      const write = residents['write'].bind(residents);
      let writes = 0;
      residents['write'] = (...args) => {
        write(...args);
        if (++writes === 2) {
          throw new Error('interrupted unpack');
        }
      };
      expect(() => session.take()).toThrow('interrupted unpack');
      expect(session.snapshot).toEqual(before);
      expect(session.drainEffects()).toEqual([]);
    } finally {
      await session.close();
    }
  });
});
