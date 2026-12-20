import { beforeAll, describe, expect, test } from 'bun:test';

import {
  ARRIVAL_DESCENT_END_VBL,
  ARRIVAL_ERIS_LANDING_VBL,
  ARRIVAL_HANDOVER_CLOCK_SECONDS,
  ARRIVAL_LEAVE_VBL,
  ARRIVAL_REST_VBL,
  ARRIVAL_SCRIPT_MESSAGES,
  ARRIVAL_START_CLOCK_SECONDS,
  ARRIVAL_SWEEP_START_VBL,
  ARRIVAL_TOTAL_VBLS,
  ARRIVAL_TOUCHDOWN_VBL,
  ARRIVAL_VBL_HERTZ,
  ARRIVAL_VBL_SECONDS,
  DamoclesArrivalDirector,
  RECORDED_HANDOVER_VBL,
  arrivalBriefing,
  arrivalHazeScale,
  arrivalMoments,
  recordedBriefing,
  skipDamoclesArrival,
  stepDamoclesFrame,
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
import { FixedStepClock } from '../src/shell/clock.ts';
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

const freshDirector = (flight = arrivalMoments): DamoclesArrivalDirector =>
  new DamoclesArrivalDirector({
    doc: content.doc,
    entry: 'fresh',
    flight,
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

const makeHandoverHarness = async () => {
  const session = await DamoclesSession.create(content);
  const arrival = freshDirector();
  const clock = new FixedStepClock();
  let sessionSteps = 0;
  const checkpoints: string[] = [];
  let now = 0;
  const host = {
    arrival,
    canAdvance: () => true,
    clock,
    onArrivalEffects: () => {},
    onHandover: () => {
      checkpoints.push(encodedSaveOf(session));
    },
    onSessionStep: (seconds: number) => {
      sessionSteps += 1;
      session.advance(seconds);
    }
  };
  // Cross multiple fields per frame to check that elapsed time never leaks into play.
  const tickFrame = (deltaMs = 40) => {
    now += deltaMs;
    return stepDamoclesFrame(host, now);
  };
  return {
    arrival,
    checkpoints,
    host,
    session,
    sessionSteps: () => sessionSteps,
    tickFrame
  };
};

describe('DamoclesArrivalDirector (ADR 0099)', () => {
  test('converts title samples and script fields independently of the corrected briefing', () => {
    expect(arrivalMoments).toEqual({
      bodyLanding: (3189 - 1677) / 50,
      rest: (8910 - 1677) / 50,
      stepOut: (9009 - 1677) / 50,
      touchdown: (8668 - 1677) / 50
    });
    expect(RECORDED_HANDOVER_VBL).toBe(9032 - 1677);
    expect(recordedBriefing).toEqual([
      0.2, 3.22, 7.32, 12.5, 15.54, 18.66, 19.78, 22.84, 25.86, 28.88, 31.92,
      39.32, 45.62, 59.02, 62.1, 65.16, 68.24, 73.72, 92.04, 102.74, 116.4,
      123.2, 126.4
    ]);
  });

  test('moving the runway sequence moves its cues and leaves independent lines alone', async () => {
    const flight = {
      ...arrivalMoments,
      rest: arrivalMoments.rest + 5,
      stepOut: arrivalMoments.stepOut + 5,
      touchdown: arrivalMoments.touchdown + 5
    };
    // The flight changes discrete state on the same fields that deliver its cues.
    for (const moments of [arrivalMoments, flight]) {
      for (const at of Object.values(moments)) {
        expect(Math.round(at / ARRIVAL_VBL_SECONDS) / ARRIVAL_VBL_HERTZ).toBe(
          at
        );
      }
    }
    const arrival = freshDirector(flight);
    const base = (await DamoclesSession.create(content)).snapshot;
    arrival.step(flight.touchdown - ARRIVAL_VBL_SECONDS);
    expect(arrival.present(base, 'authentic').craft?.contact).toBe(0);
    expect(arrival.present(base, 'authentic').pose.position.z).toBeLessThan(
      8_939_941
    );
    const messages = arrival
      .drainEffects()
      .filter(effect => effect.type === 'message');
    expect(messages[0]!.at).toBeCloseTo(0.2);
    expect(
      messages.find(message => message.text.includes('1 MIN 20 SECONDS'))!.at
    ).toBeCloseTo(64.82);
    expect(messages.at(-1)!.at).toBeCloseTo(102.74);
    arrival.step(ARRIVAL_VBL_SECONDS);
    expect(arrival.present(base, 'authentic').craft?.contact).toBe(0x3f);
    expect(arrival.present(base, 'authentic').pose.position.y).toBe(63);
    expect(arrival.drainEffects()).toMatchObject([
      {
        at: flight.touchdown,
        text: expect.stringContaining('LANDING COMPLETED')
      }
    ]);
    arrival.step(flight.stepOut - flight.touchdown - ARRIVAL_VBL_SECONDS);
    expect(arrival.present(base, 'authentic').occupancy.kind).toBe('aboard');
    arrival.step(ARRIVAL_VBL_SECONDS);
    expect(arrival.present(base, 'authentic').occupancy.kind).toBe('onFoot');
    expect(arrival.drainEffects()).toMatchObject([
      {
        at: flight.stepOut,
        text: expect.stringContaining('YOU ARE DISEMBARKED')
      }
    ]);
    expect(arrival.step(3)).toBe(true);
    const extended = arrivalBriefing(flight);
    const lines = extended.filter(cue => cue.value?.startsWith('script'));
    expect(lines[0]!.at).toBeCloseTo(0.2);
    expect(lines[8]!.at).toBeCloseTo(64.82);
    expect(lines[12]!.at).toBeCloseTo(92.04);
    expect(lines[13]!.at).toBeCloseTo(144.82);
    expect(lines[14]!.at).toBeCloseTo(151.64);
    expect(extended.at(-1)!.at).toBeCloseTo(154.64);
    expect(() => arrivalBriefing({ ...arrivalMoments, touchdown: 79 })).toThrow(
      /line 9.*-1s.*touchdown at 79s.*offset -80s/
    );
    expect(() =>
      arrivalBriefing({ ...arrivalMoments, stepOut: 141.82 })
    ).toThrow(/line 14.*line 15.*2.000s available/);
  });

  test('the craft reaches the runway rest point before the player steps out', async () => {
    const arrival = freshDirector();
    const base = (await DamoclesSession.create(content)).snapshot;
    arrival.step((ARRIVAL_REST_VBL - 1) * ARRIVAL_VBL_SECONDS);
    expect(arrival.present(base, 'authentic').pose.position.z).toBeLessThan(
      8_940_589
    );
    arrival.step(ARRIVAL_VBL_SECONDS);
    const stopped = arrival.present(base, 'authentic');
    expect(stopped.pose.position.z).toBe(8_940_589);
    expect(stopped.craft?.speed).toBe(0);
    expect(stopped.craft?.panelSpeed).toBe(0);
    expect(stopped.occupancy.kind).toBe('aboard');
  });

  test('the drone and scrolls arrive on their own fields even when a frame crosses several cues', () => {
    const arrival = freshDirector();
    expect(arrival.drainEffects()).toEqual([
      { at: 0, cue: 'descent-start', type: 'sound-request' },
      { at: 0, cue: 'descent-step', type: 'sound-request' }
    ]);
    arrival.step(0.2);
    const greeting = arrival.drainEffects();
    expect(greeting.slice(-2)).toMatchObject([
      { at: 0.2, type: 'message' },
      { at: 0.2, cue: 'descent-step' }
    ]);
    arrival.step(5.87);
    expect(arrival.descent?.at).toBeCloseTo(6.07);
    expect(arrival.descent?.steps).toBe(304);
    arrival.step(6.43);
    expect(arrival.descent).toBeNull();
    const effects = [...greeting, ...arrival.drainEffects()];
    const stamps = effects.map(effect => effect.at);
    expect(stamps).toEqual([...stamps].sort((a, b) => a - b));
    const drone = effects.filter(effect => effect.type === 'sound-request');
    expect(drone.map(effect => effect.at)).toEqual(
      Array.from({ length: 607 }, (_, i) => (i + 1) / 50)
    );
    expect(drone.at(-1)).toMatchObject({ at: 12.14, cue: 'descent-end' });
    expect(effects.at(-1)).toMatchObject({ at: 12.5, type: 'message' });
    expect(arrival.drainEffects()).toEqual([]);
  });

  test('every scroll starts on its boundary and carries its intended timestamp across large advances', async () => {
    const times = [
      0.2, 3.22, 7.32, 12.5, 15.54, 18.66, 19.78, 22.84, 30.24, 33.26, 40.66,
      59.82, 66.12, 69.12, 72.2, 75.26, 78.34, 83.82, 92.04, 102.74, 139.82,
      146.64
    ];
    const arrival = freshDirector();
    const base = (await DamoclesSession.create(content)).snapshot;
    let previous = 0;
    for (const at of times) {
      arrival.step(at - previous - 0.001);
      expect(arrival.drainEffects().some(e => e.type === 'message')).toBe(
        false
      );
      const before = arrival.present(base, 'authentic');
      if (at === 30.24) {
        expect(before.craft?.space).not.toBeNull();
      } else if (at === 139.82) {
        expect(before.craft?.contact).toBe(0);
      } else if (at === 146.64) {
        expect(before.occupancy.kind).toBe('aboard');
      }
      arrival.step(0.001);
      const messages = arrival.drainEffects().filter(e => e.type === 'message');
      expect(messages).toHaveLength(1);
      expect(messages[0]!.at).toBeCloseTo(at, 8);
      const shown = arrival.present(base, 'authentic');
      expect(shown.display.kind).toBe('scrolling');
      expect(shown.displayCells.scrollPixels).toBe(0);
      if (at === 30.24) {
        expect(shown.craft?.space).toBeNull();
      } else if (at === 139.82) {
        expect(shown.craft?.contact).toBe(0x3f);
      } else if (at === 146.64) {
        expect(shown.occupancy.kind).toBe('onFoot');
      }
      previous = at;
    }
    arrival.step(0.72);
    expect(arrival.present(base, 'authentic').displayCells.cells.trim()).toBe(
      'YOU ARE DISEMBARKED'
    );
    arrival.step(2.279);
    expect(clockReadout(arrival.present(base, 'authentic').impact)).toBe(
      '02-47-28'
    );
    expect(arrival.isActive()).toBe(true);
    expect(arrival.step(0.001)).toBe(true);
    expect(arrival.present(base, 'authentic').displayCells.cells.trim()).toBe(
      ''
    );
    for (const delta of [150, 1 / 30, 1 / 120]) {
      const replay = freshDirector();
      const stamps: number[] = [];
      while (replay.isActive()) {
        replay.step(delta);
        for (const effect of replay.drainEffects()) {
          if (effect.type === 'message') {
            stamps.push(Number(effect.at.toFixed(2)));
          }
        }
      }
      expect(stamps).toEqual(times);
    }
  });

  test('Skip drops undrained cues during descent and the final hold', () => {
    for (const seconds of [1, 148]) {
      const arrival = freshDirector();
      arrival.step(seconds);
      arrival.skip();
      expect(arrival.drainEffects()).toEqual([]);
      expect(arrival.step(150)).toBe(false);
      expect(arrival.drainEffects()).toEqual([]);
    }
  });

  test('a visible stall is capped and a pause discards suspended time', async () => {
    const { arrival, host, tickFrame } = await makeHandoverHarness();
    tickFrame(0);
    expect(tickFrame(5000).steps).toBe(12);
    expect(arrival.vbl).toBe(12);
    host.canAdvance = () => false;
    tickFrame(5000);
    host.canAdvance = () => true;
    expect(tickFrame(5000).steps).toBe(0);
    expect(arrival.vbl).toBe(12);
    tickFrame(100);
    expect(arrival.vbl).toBe(17);
  });

  test.each([25, 60, 120, 144])(
    'watching and skipping at %i Hz produce identical New Game Save Snapshots',
    async hz => {
      const frameMs = 1000 / hz;
      // Drive the exact `FixedStepClock` + `stepDamoclesFrame` / `skipDamoclesArrival` handover
      // boundary `boot.ts` uses, including multi-substep browser frames straddling the final hold.

      // Path A: watch the full Arrival via frame ticks until handover.
      const watched = await makeHandoverHarness();
      let handoverFrames = 0;
      while (watched.arrival.isActive()) {
        const result = watched.tickFrame(frameMs);
        if (result.handedOver) {
          handoverFrames += 1;
        } else {
          expect(watched.checkpoints).toHaveLength(0);
        }
      }
      expect(handoverFrames).toBe(1);
      expect(watched.arrival.phase).toBe('done');
      expect(watched.sessionSteps()).toBe(0);
      expect(watched.checkpoints).toHaveLength(1);

      const watchedSave = watched.checkpoints[0]!;
      const watchedSnapshot = watched.session.captureResume();

      // Handover contract: 02-47-28, on foot on Eris at Capital Spaceport.
      expect(clockReadout(watched.session.snapshot.impact)).toBe('02-47-28');
      expect(watched.session.snapshot.impact.seconds).toBe(
        ARRIVAL_HANDOVER_CLOCK_SECONDS
      );
      expect(watched.session.snapshot.occupancy).toEqual({ kind: 'onFoot' });
      expect(watched.session.snapshot.pose.position).toEqual({
        x: 4_681_905,
        y: 63,
        z: 8_940_589
      });

      // Path B: skip immediately, mid-descent, mid-space, mid-approach and mid-landing.
      for (const seconds of [0, 4, 22, 80, 142, 148]) {
        const skipped = await makeHandoverHarness();
        skipped.tickFrame(0);
        for (let index = 0; index < seconds * hz; index += 1) {
          skipped.tickFrame(frameMs);
        }
        expect(skipped.checkpoints).toHaveLength(0);
        expect(skipDamoclesArrival(skipped.host)).toBe(true);
        expect(skipped.arrival.phase).toBe('done');
        expect(skipped.arrival.isActive()).toBe(false);
        expect(skipped.arrival.drainEffects()).toEqual([]);
        expect(skipped.sessionSteps()).toBe(0);
        expect(skipped.checkpoints).toHaveLength(1);

        expect(skipped.session.captureResume()).toEqual(watchedSnapshot);
        expect(skipped.checkpoints[0]).toBe(watchedSave);
        // Skipping again is a no-op and does not double-checkpoint.
        expect(skipDamoclesArrival(skipped.host)).toBe(false);
        expect(skipped.checkpoints).toHaveLength(1);
      }

      // Active play begins cleanly on the next frame after handover (with clock reset).
      watched.tickFrame(frameMs); // re-primes the reset clock
      expect(watched.sessionSteps()).toBe(0);
      for (let frame = 0; frame < Math.ceil(hz / 60); frame += 1) {
        watched.tickFrame(frameMs);
      }
      expect(watched.sessionSteps()).toBeGreaterThan(0);
    }
  );

  test('plays all 15 script070110 briefing messages in order and clears before handover', async () => {
    const base = (await DamoclesSession.create(content)).snapshot;
    const arrival = freshDirector();
    const expected = ARRIVAL_SCRIPT_MESSAGES.map(id =>
      (presentedText(content.strings, id) ?? '').trim()
    );
    expect(expected).toHaveLength(15);
    expect(expected[0]).toBe('GOOD MORNING');
    expect(expected[14]).toBe('YOU ARE DISEMBARKED');

    const emitted: string[] = [];
    const seenOnRow: string[] = [];
    // The landing messages wait for the craft to touch down and the player to step out.
    let landingAt = -1;
    let disembarkedAt = -1;
    for (let vbl = 0; vbl < ARRIVAL_TOTAL_VBLS; vbl += 1) {
      arrival.step(ARRIVAL_VBL_SECONDS);
      for (const effect of arrival.drainEffects()) {
        if (effect.type === 'message') {
          const trimmed = effect.text.trim();
          if (trimmed !== '') {
            emitted.push(trimmed);
          }
          if (trimmed === 'LANDING COMPLETED') {
            landingAt = arrival.vbl;
          } else if (trimmed === 'YOU ARE DISEMBARKED') {
            disembarkedAt = arrival.vbl;
            // The player has stepped out at the runway rest point.
            const stopped = arrival.present(base, 'authentic');
            expect(stopped.craft).toBeNull();
            expect(stopped.occupancy.kind).toBe('onFoot');
            expect(stopped.pose.position).toEqual({
              x: 4_681_905,
              y: 63,
              z: 8_940_589
            });
          }
        }
      }
      const row = arrival.present(base, 'authentic').displayCells.cells.trim();
      // The last message is held until handover clears the row.
      if (vbl === ARRIVAL_TOTAL_VBLS - 2) {
        expect(row).toBe('YOU ARE DISEMBARKED');
      }
      if (expected.includes(row) && seenOnRow.at(-1) !== row) {
        seenOnRow.push(row);
      }
    }

    expect(emitted).toEqual(expected);
    expect(seenOnRow).toEqual(expected);
    expect(landingAt).toBe(ARRIVAL_TOUCHDOWN_VBL);
    expect(disembarkedAt).toBe(ARRIVAL_LEAVE_VBL);
    // Handover clears the row.
    expect(arrival.present(base, 'authentic').displayCells.cells.trim()).toBe(
      ''
    );
  });

  test('walks through descent, space, approach, landing and done with recovered clocks and audio cues', async () => {
    const base = (await DamoclesSession.create(content)).snapshot;
    const arrival = freshDirector();

    const phases: DamoclesArrivalPhase[] = [arrival.phase];
    const cues = new Map<string, number>();

    // VBL 0: descent starts at 04-19-20 (-15560) with streaks visible.
    const startView = arrival.present(base, 'authentic');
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
      const presented = arrival.present(base, 'authentic');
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

  test('the craft parked at handover is not drawn while the player is aboard it', async () => {
    const base = (await DamoclesSession.create(content)).snapshot;
    const craft = 'object-slot-7';
    // The handover surface parks it at the runway rest point.
    expect(
      base.surface.placements.find(placement => placement.id === craft)
        ?.position
    ).toEqual({ x: 4_681_905, y: 0, z: 8_940_589 });
    const arrival = freshDirector();
    const ids = () =>
      arrival
        .present(base, 'authentic')
        .surface.placements.map(placement => placement.id);
    expect(ids()).not.toContain(craft);
    arrival.step(ARRIVAL_VBL_SECONDS * (ARRIVAL_ERIS_LANDING_VBL + 10));
    expect(ids()).not.toContain(craft);
    arrival.step(
      ARRIVAL_VBL_SECONDS * (ARRIVAL_TOUCHDOWN_VBL - ARRIVAL_ERIS_LANDING_VBL)
    );
    expect(ids()).not.toContain(craft);
    arrival.step(ARRIVAL_VBL_SECONDS * (ARRIVAL_LEAVE_VBL - arrival.vbl));
    expect(arrival.present(base, 'authentic').occupancy).toEqual({
      kind: 'onFoot'
    });
    expect(ids()).toContain(craft);
  });

  for (const hz of [60, 120, 144]) {
    test(`samples the approach between fields at ${hz} Hz without advancing cues or play`, async () => {
      const { arrival, session, tickFrame } = await makeHandoverHarness();
      const base = session.snapshot;
      // Repeated NorthTalk saves differ. Compare the first save of each session.
      const save = encodedSaveOf(await DamoclesSession.create(content));
      tickFrame(0);
      arrival.step(arrivalMoments.bodyLanding);
      arrival.drainEffects();
      const field = arrival.present(base, 'authentic');
      expect(tickFrame(1000 / hz).steps).toBe(0);
      const frame = arrival.present(base, 'enhanced');
      expect(frame.pose.position.y).toBeCloseTo(
        25_165_824 - 583_702 / (1.76 * hz),
        4
      );
      expect(arrivalHazeScale(frame.pose.position.y)).toBeLessThan(
        arrivalHazeScale(field.pose.position.y)
      );
      expect(frame.displayCells).toEqual(field.displayCells);
      expect(arrival.present(base, 'authentic').pose).toEqual(field.pose);
      expect(arrival.present(base, 'enhanced').pose).toEqual(frame.pose);
      expect(arrival.vbl).toBe(ARRIVAL_ERIS_LANDING_VBL);
      expect(arrival.drainEffects()).toEqual([]);
      expect(encodedSaveOf(session)).toBe(save);
    });
  }

  for (const preset of ['authentic', 'enhanced'] as const) {
    test.each([50, 120])(
      `${preset} changes flight and instruments together at the four Eris boundaries at %i Hz`,
      async hz => {
        const { arrival, session, tickFrame } = await makeHandoverHarness();
        const base = session.snapshot;
        tickFrame(0);
        let now = 0;
        const at = (seconds: number) => {
          // Split the last frame to sample either side of each boundary exactly.
          while (now + 1 / hz < seconds) {
            tickFrame(1000 / hz);
            now += 1 / hz;
          }
          tickFrame((seconds - now) * 1000);
          now = seconds;
          return arrival.present(base, preset);
        };
        const { bodyLanding, rest, stepOut, touchdown } = arrivalMoments;
        expect(at(bodyLanding - 0.001).craft?.space).not.toBeNull();
        expect(arrival.phase).toBe('space');
        const airborne = at(bodyLanding);
        expect(arrival.phase).toBe('approach');
        expect(airborne.craft?.space).toBeNull();
        expect(airborne.craft?.contact).toBe(0);
        expect(at(touchdown - 0.001).craft?.contact).toBe(0);
        expect(arrival.phase).toBe('approach');
        expect(at(touchdown).craft?.contact).toBe(0x3f);
        expect(arrival.phase).toBe('landing');
        const moving = at(rest - 0.001);
        expect(moving.pose.position.z).toBeLessThan(8_940_589);
        expect(moving.craft?.speed).toBeGreaterThan(0);
        expect(damoclesPanelViewModel(moving, content.doc).speedLabel).not.toBe(
          '+ 000 000 000'
        );
        const stopped = at(rest);
        expect(stopped.pose.position.z).toBe(8_940_589);
        expect(damoclesPanelViewModel(stopped, content.doc).speedLabel).toBe(
          '+ 000 000 000'
        );
        const aboard = at(stepOut - 0.001);
        expect(aboard.occupancy.kind).toBe('aboard');
        expect(
          aboard.surface.placements.some(p => p.id === 'object-slot-7')
        ).toBe(false);
        const outside = at(stepOut);
        expect(outside.occupancy.kind).toBe('onFoot');
        expect(
          outside.surface.placements.some(p => p.id === 'object-slot-7')
        ).toBe(true);
      }
    );
  }

  test('the Haze thins high in Eris atmosphere and is ordinary on the runway', async () => {
    const arrival = freshDirector();
    const base = (await DamoclesSession.create(content)).snapshot;
    const haze = () =>
      arrivalHazeScale(arrival.present(base, 'enhanced').pose.position.y);
    arrival.step(ARRIVAL_VBL_SECONDS * (ARRIVAL_ERIS_LANDING_VBL + 1));
    expect(haze()).toBeGreaterThan(1000);
    arrival.step(ARRIVAL_VBL_SECONDS * (ARRIVAL_TOUCHDOWN_VBL - arrival.vbl));
    expect(haze()).toBe(1);
    expect(arrivalHazeScale(0x4_00_00)).toBe(1);
    expect(arrivalHazeScale(0x8_00_00)).toBe(4);
  });

  test('done entry bypasses the Arrival completely', async () => {
    const base = (await DamoclesSession.create(content)).snapshot;
    const bypassed = new DamoclesArrivalDirector({
      doc: content.doc,
      entry: 'done',
      strings: content.strings,
      system
    });
    expect(bypassed.isActive()).toBe(false);
    expect(bypassed.phase).toBe('done');
    expect(bypassed.step(10)).toBe(false);
    expect(bypassed.present(base, 'authentic')).toBe(base);
    expect(bypassed.drainEffects()).toEqual([]);
  });
});
