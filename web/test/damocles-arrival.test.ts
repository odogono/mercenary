import { beforeAll, describe, expect, test } from 'bun:test';

import {
  ARRIVAL_DESCENT_END_VBL,
  ARRIVAL_ERIS_LANDING_VBL,
  ARRIVAL_HANDOVER_CLOCK_SECONDS,
  ARRIVAL_LEAVE_VBL,
  ARRIVAL_SCRIPT_MESSAGES,
  ARRIVAL_START_CLOCK_SECONDS,
  ARRIVAL_SWEEP_START_VBL,
  ARRIVAL_TOTAL_VBLS,
  ARRIVAL_TOUCHDOWN_VBL,
  ARRIVAL_VBL_SECONDS,
  DamoclesArrivalDirector,
  type DamoclesArrivalPhase
} from '../src/damocles/arrival.ts';
import { readErisPresentation } from '../src/damocles/documents.ts';
import { readHazardEnvironment } from '../src/damocles/hazards.ts';
import { clockReadout, damoclesPanelViewModel } from '../src/damocles/panel.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  damoclesWhere,
  encodeDamoclesSave
} from '../src/damocles/save.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import {
  parseDamoclesStrings,
  presentedText
} from '../src/damocles/strings.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import {
  readGammaSystem,
  type GammaSystemDocument
} from '../src/flyover/documents.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import { arrivalPoses } from './damocles-pose.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// Damocles's recovered Arrival sequence and `script070110` briefing (ADR 0099, #1216).
///
/// Proves the pre-handover director stays outside Damocles Session State and Save Snapshots:
/// watching the full sequence and skipping it at any point land on identical `02-47-28` Capital
/// Spaceport New Game Save Snapshots.

let content: DamoclesContent;
let system: GammaSystemDocument;

beforeAll(async () => {
  const catalogue = await loadCatalogue();
  const doc = readErisPresentation(await Bun.file('damocles/eris.json').json());
  const rawSystem: unknown = await Bun.file(
    '../payload/damocles/system.json'
  ).json();
  system = readGammaSystem(rawSystem);
  const environment = readHazardEnvironment(rawSystem);
  content = {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    environment,
    models: modelsOf(catalogue),
    poses: await arrivalPoses(),
    presentationSha256: 'test',
    strings: parseDamoclesStrings(
      await Bun.file('../payload/damocles/strings.json').json()
    ),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
});

const freshDirector = (): DamoclesArrivalDirector =>
  new DamoclesArrivalDirector({
    doc: content.doc,
    entry: 'fresh',
    noiseWords: content.catalogue.craft?.noise.words ?? new Uint16Array(),
    strings: content.strings,
    system
  });

const encodedSaveOf = (session: DamoclesSession): string =>
  encodeDamoclesSave({
    identity: damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    ),
    savedAt: '2026-12-08T00:00:00.000Z',
    schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
    snapshot: session.captureResume(),
    where: damoclesWhere(session.snapshot)
  });

describe('DamoclesArrivalDirector (ADR 0099)', () => {
  test('watching the full Arrival and skipping at any point produce identical New Game Save Snapshots', () => {
    // Watch the full 7,355-VBL Arrival without advancing the underlying session.
    const watchedSession = new DamoclesSession(content);
    const watchedBase = watchedSession.snapshot;
    const watchedArrival = freshDirector();
    let completed = false;
    for (let vbl = 0; vbl < ARRIVAL_TOTAL_VBLS; vbl += 1) {
      expect(watchedArrival.isActive()).toBe(true);
      completed = watchedArrival.step(ARRIVAL_VBL_SECONDS);
      watchedArrival.present(watchedBase);
      watchedArrival.drainEffects();
    }
    expect(completed).toBe(true);
    expect(watchedArrival.phase).toBe('done');
    expect(watchedArrival.isActive()).toBe(false);

    const watchedSave = encodedSaveOf(watchedSession);
    const watchedSnapshot = watchedSession.captureResume();

    // Handover contract: 02-47-28, on foot on Eris at Capital Spaceport.
    expect(clockReadout(watchedSession.snapshot.impact)).toBe('02-47-28');
    expect(watchedSession.snapshot.impact.seconds).toBe(
      ARRIVAL_HANDOVER_CLOCK_SECONDS
    );
    expect(watchedSession.snapshot.occupancy).toEqual({ kind: 'onFoot' });
    expect(watchedSession.snapshot.pose.position).toEqual({
      x: 4_681_905,
      y: 63,
      z: 8_940_589
    });

    // Skip immediately, mid-descent, mid-space, mid-approach and mid-landing.
    for (const skipAtVbl of [0, 200, 1100, 4000, 7100]) {
      const skippedSession = new DamoclesSession(content);
      const skippedBase = skippedSession.snapshot;
      const skippedArrival = freshDirector();
      for (let vbl = 0; vbl < skipAtVbl; vbl += 1) {
        skippedArrival.step(ARRIVAL_VBL_SECONDS);
        skippedArrival.present(skippedBase);
      }
      skippedArrival.skip();
      expect(skippedArrival.phase).toBe('done');
      expect(skippedArrival.isActive()).toBe(false);
      expect(skippedArrival.drainEffects()).toEqual([]);

      expect(skippedSession.captureResume()).toEqual(watchedSnapshot);
      expect(encodedSaveOf(skippedSession)).toBe(watchedSave);
    }
  });

  test('plays all 15 script070110 briefing messages in order and clears before handover', () => {
    const base = new DamoclesSession(content).snapshot;
    const arrival = freshDirector();
    const expected = ARRIVAL_SCRIPT_MESSAGES.map(id =>
      (presentedText(content.strings, id) ?? '').trim()
    );
    expect(expected).toHaveLength(15);
    expect(expected[0]).toBe('GOOD MORNING');
    expect(expected[14]).toBe('YOU ARE DISEMBARKED');

    const emitted: string[] = [];
    const seenOnRow: string[] = [];
    for (let vbl = 0; vbl < ARRIVAL_TOTAL_VBLS; vbl += 1) {
      arrival.step(ARRIVAL_VBL_SECONDS);
      for (const effect of arrival.drainEffects()) {
        if (effect.type === 'message') {
          const trimmed = effect.text.trim();
          if (trimmed !== '') {
            emitted.push(trimmed);
          }
        }
      }
      const row = arrival.present(base).displayCells.cells.trim();
      if (expected.includes(row) && seenOnRow.at(-1) !== row) {
        seenOnRow.push(row);
      }
    }

    expect(emitted).toEqual(expected);
    expect(seenOnRow).toEqual(expected);
    // The final blank clearing line has already finished well before handover.
    expect(arrival.present(base).displayCells.cells.trim()).toBe('');
  });

  test('walks through descent, space, approach, landing and done with recovered clocks and audio cues', () => {
    const base = new DamoclesSession(content).snapshot;
    const arrival = freshDirector();

    const phases: DamoclesArrivalPhase[] = [arrival.phase];
    const cues = new Map<string, number>();

    // VBL 0: descent starts at 04-19-20 (-15560) with streaks visible.
    const startView = arrival.present(base);
    expect(startView.impact.seconds).toBe(ARRIVAL_START_CLOCK_SECONDS);
    expect(clockReadout(startView.impact)).toBe('04-19-20');
    expect(startView.locationName).toBe('DAMOCLES');
    expect(arrival.descentSkyPass().stars.length).toBeGreaterThan(0);

    const sawSweepNearest = new Set<string>();
    let sawTouchdown = false;
    let sawDisembark = false;

    for (let vbl = 0; vbl < ARRIVAL_TOTAL_VBLS; vbl += 1) {
      arrival.step(ARRIVAL_VBL_SECONDS);
      for (const effect of arrival.drainEffects()) {
        if (effect.type === 'sound-request') {
          cues.set(effect.cue, (cues.get(effect.cue) ?? 0) + 1);
        }
      }
      if (phases.at(-1) !== arrival.phase) {
        phases.push(arrival.phase);
      }
      const presented = arrival.present(base);
      if (
        arrival.vbl >= ARRIVAL_SWEEP_START_VBL &&
        arrival.vbl < ARRIVAL_ERIS_LANDING_VBL
      ) {
        sawSweepNearest.add(presented.locationName);
      }
      if (arrival.vbl === ARRIVAL_ERIS_LANDING_VBL) {
        expect(presented.locationName).toBe('ERIS');
        expect(clockReadout(presented.impact)).toBe('02-49-25');
        expect(presented.craft?.space).toBeNull();
      }
      if (arrival.vbl === ARRIVAL_TOUCHDOWN_VBL) {
        sawTouchdown = true;
        expect(presented.pose.position.y).toBe(63);
        expect(presented.craft?.contact).toBe(0x3f);
        expect(clockReadout(presented.impact)).toBe('02-47-35');
      }
      if (arrival.vbl === ARRIVAL_LEAVE_VBL) {
        sawDisembark = true;
        expect(presented.occupancy).toEqual({ kind: 'onFoot' });
        expect(presented.pose.position).toEqual({
          x: 4_681_905,
          y: 63,
          z: 8_940_589
        });
        expect(clockReadout(presented.impact)).toBe('02-47-28');
        const panel = damoclesPanelViewModel(presented, content.doc);
        expect(panel.locationName).toBe('ERIS');
        expect(panel.locationLabel).toBe('07-08');
        expect(panel.bodyCoordinates).toBe('016-283');
        expect(panel.altitude).toBe('000000');
      }
    }

    expect(phases).toEqual(['descent', 'space', 'approach', 'landing', 'done']);
    expect(sawSweepNearest.has('LOGOS')).toBe(true);
    expect(sawSweepNearest.has('METIS')).toBe(true);
    expect(sawSweepNearest.has('ERIS')).toBe(true);
    expect(sawTouchdown).toBe(true);
    expect(sawDisembark).toBe(true);
    expect(cues.get('descent-start')).toBe(1);
    expect(cues.get('descent-step')).toBe(ARRIVAL_DESCENT_END_VBL);
    expect(cues.get('descent-end')).toBe(1);
  });

  test('done entry bypasses the Arrival completely', () => {
    const base = new DamoclesSession(content).snapshot;
    const bypassed = new DamoclesArrivalDirector({
      doc: content.doc,
      entry: 'done',
      strings: content.strings,
      system
    });
    expect(bypassed.isActive()).toBe(false);
    expect(bypassed.phase).toBe('done');
    expect(bypassed.step(10)).toBe(false);
    expect(bypassed.present(base)).toBe(base);
    expect(bypassed.drainEffects()).toEqual([]);
  });
});
