import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'bun:test';

import { drawDionPanel } from '../src/dion/panel.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import {
  decodeTourcraftRecord,
  encodeTourcraftRecord
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import { IDLE } from '../src/gameCore/index.ts';
import { PANEL_TOP } from '../src/shell/panelPixels.ts';
import { frames, until } from './dion-journey.ts';
import { payloadBytes } from './payload-bytes.ts';

const content = await loadTourcraftContent(async path => {
  const text = readFileSync(new URL(`../..${path}`, import.meta.url), 'utf8');
  return { text, value: JSON.parse(text) };
}, payloadBytes);

/// The opening session once the logo has revealed, so input reaches play.
const opened = async (): Promise<TourcraftSession> => {
  const session = await TourcraftSession.create(content);
  until(session, () => session.snapshot.reveal === 0);
  return session;
};

/// How far the eye moves and the heading turns over a few frames of one Intent.
const travel = async (running: boolean, intent: Partial<typeof IDLE>) => {
  const session = await opened();
  if (running) {
    session.toggleRunning();
  }
  const { eye, heading } = session.snapshot;
  session.intent = { ...IDLE, ...intent, running: session.running };
  frames(session, 4);
  const after = session.snapshot;
  return {
    distance: Math.hypot(after.eye[0] - eye[0], after.eye[2] - eye[2]),
    turn: Math.abs(((after.heading - heading + 0x80_00) & 0xff_ff) - 0x80_00)
  };
};

describe('Mercenary III’s run mode (`$50F22`)', () => {
  test('walks 5/3 as far and turns 3/2 as fast, as R latches `$71CE` and `$71D2`', async () => {
    const walked = await travel(false, { walk: 1 });
    const ran = await travel(true, { walk: 1 });
    expect(walked.distance).toBeGreaterThan(0);
    expect(ran.distance / walked.distance).toBeCloseTo(5 / 3, 1);
    const turned = await travel(false, { turn: 1 });
    const spun = await travel(true, { turn: 1 });
    expect(turned.turn).toBeGreaterThan(0);
    expect(spun.turn / turned.turn).toBeCloseTo(3 / 2, 1);
  });

  test('clears the run lamp’s plane 1 while running, and nothing else', async () => {
    const session = await opened();
    const walking = drawDionPanel(content.legacy.panel, session.panelView());
    session.toggleRunning();
    const running = drawDionPanel(content.legacy.panel, session.panelView());
    const changed: [number, number][] = [];
    walking.pixels.forEach((value, index) => {
      if (value !== running.pixels[index]) {
        expect(value & ~running.pixels[index]!).toBe(0b10);
        changed.push([index % 320, PANEL_TOP + Math.floor(index / 320)]);
      }
    });
    expect(changed).toHaveLength(5 * 7);
    expect(changed.every(([x]) => x >= 227 && x <= 231)).toBe(true);
    expect(changed.every(([, y]) => y >= 186 && y <= 192)).toBe(true);
  });

  test('keeps the toggle through a Save and a Resume', async () => {
    const session = await opened();
    session.toggleRunning();
    const record = decodeTourcraftRecord(
      encodeTourcraftRecord(content, session.captureResume(), 'METIS'),
      content
    );
    expect(
      (await TourcraftSession.create(content, record.snapshot)).running
    ).toBe(true);
    session.toggleRunning();
    expect(session.running).toBe(false);
  });
});

describe('the panel controls’ cues', () => {
  test('say the TAXICARD opens, and its panel is open once Open has acted', async () => {
    const session = await opened();
    expect(session.headOpens).toBe(true);
    expect(session.documentOpen).toBe(false);
    session.press('activate');
    frames(session);
    expect(session.documentOpen).toBe(true);
  });
});
