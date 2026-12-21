import { drawDionPanel } from '../src/dion/panel.ts';
import { DION_STORAGE } from '../src/dion/save.ts';
import { loadTourcraftContent } from '../src/dion/tourcraftContent.ts';
import { prepareTourcraftFrame } from '../src/dion/tourcraftPresentation.ts';
import {
  createTourcraftResumePersistence,
  decodeTourcraftRecord,
  encodeTourcraftRecord,
  readTourcraftSession
} from '../src/dion/tourcraftSave.ts';
import { TourcraftSession } from '../src/dion/tourcraftSession.ts';
import {
  applyDionControl,
  dionControlCaptures
} from '../test/dion-controls.ts';
import { comparableResume } from '../test/dion-resume.ts';
import { boardOpeningTaxi, frames, press, until } from '../test/dion-steps.ts';
import { taxiRide } from '../test/tourcraft-journey.ts';

const content = await loadTourcraftContent(
  async pathname => {
    const response = await fetch(pathname);
    const text = await response.text();
    return { text, value: JSON.parse(text) };
  },
  async pathname => new Uint8Array(await (await fetch(pathname)).arrayBuffer())
);
let session = await TourcraftSession.create(content);
const canvas = document.getElementById('screen') as HTMLCanvasElement;
const context = canvas.getContext('2d')!;
const image = context.createImageData(320, 200);
const result = document.getElementById('result')!;
// The production page's Authentic frame and panel (`boot.ts`), drawn as it draws them.
const draw = () => {
  session.drainSound();
  image.data.set(prepareTourcraftFrame(session).rgba);
  context.putImageData(image, 0, 0);
  const state = session.captureResume();
  result.textContent = JSON.stringify({
    cell: session.snapshot.cell,
    counter: taxiRide(session).counter,
    eye: session.snapshot.eye,
    heading: session.snapshot.heading,
    tick: session.snapshot.tick
  });
  return state;
};
const stateText = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b))
        )
      : item
  );
/// The Session State a step leaves, with the doors listed and the live intent standing in
/// for the snapshot's `liveIntent`, which is brought up to date only when captured.
const sessionState = (current: TourcraftSession): string =>
  stateText({
    ...current.snapshot,
    doors: [...current.snapshot.doors],
    tourcraft: { ...current.snapshot.tourcraft!, liveIntent: current.intent }
  });
const panelPixels = (current: TourcraftSession): string =>
  JSON.stringify(
    drawDionPanel(current.promoted.legacy.panel, current.panelView()).pixels
  );
const api = {
  checkpoint: async (name: string, spaceport = false) => {
    if (name === 'opening') {
      await session.close();
      session = await TourcraftSession.create(content);
    } else if (name === 'reveal') {
      press(session, 'activate');
      session.advance(16 / 50);
    } else if (name === 'boarding') {
      await session.close();
      session = await TourcraftSession.create(content);
      boardOpeningTaxi(session);
    } else if (name === 'selection') {
      press(session, 'plus');
      if (spaceport) {
        press(session, 'plus');
      }
    } else if (name === 'travel') {
      press(session, 'star');
      frames(session, 111);
    } else if (name === 'turn') {
      frames(session);
    } else if (name === 'arrival') {
      until(
        session,
        () =>
          taxiRide(session).destination === 0 && taxiRide(session).counter === 2
      );
    } else if (name === 'exit') {
      press(session, 'leave');
    } else if (name === 'night') {
      until(session, () => !session.snapshot.day);
    } else {
      throw new Error('Unknown fixture checkpoint');
    }
    return draw();
  },
  pixels: () => Array.from(image.data),
  verifyPersistence: async () => {
    const controls = await dionControlCaptures(content);
    let comparisons = 0;
    for (const { index, name, operations, record } of controls) {
      const uninterrupted = await TourcraftSession.create(content);
      for (const op of operations.slice(0, index)) {
        applyDionControl(uninterrupted, op);
      }
      const saved = await TourcraftSession.create(
        content,
        decodeTourcraftRecord(
          encodeTourcraftRecord(content, uninterrupted.captureResume(), name),
          content
        ).snapshot
      );
      const resume = createTourcraftResumePersistence({
        content,
        onFailure: reason => {
          throw new Error(`${name}: ${reason}`);
        },
        session: () => uninterrupted,
        storage: localStorage
      });
      resume.dirty();
      resume.checkpoint(true);
      const read = await readTourcraftSession(localStorage, content);
      if (read.reason !== null) {
        throw new Error(`${name}: ${read.reason}`);
      }
      const resumed = read.session;
      if (
        stateText(comparableResume(uninterrupted.captureResume())) !==
        stateText(comparableResume(record))
      ) {
        throw new Error(`${name}: control differs`);
      }
      const expectedPanel = panelPixels(uninterrupted);
      for (const restored of [saved, resumed]) {
        restored.intent = uninterrupted.intent;
        if (panelPixels(restored) !== expectedPanel) {
          throw new Error(`${name}: panel differs`);
        }
      }
      const continuation = [
        ...operations.slice(index),
        ...Array.from({ length: 600 }, () => ({
          kind: 'advance' as const,
          seconds: 11 / 50
        }))
      ];
      for (const op of continuation) {
        for (const current of [uninterrupted, saved, resumed]) {
          applyDionControl(current, op);
        }
        const expected = sessionState(uninterrupted);
        for (const restored of [saved, resumed]) {
          if (sessionState(restored) !== expected) {
            throw new Error(`${name}: future differs`);
          }
          comparisons += 1;
        }
      }
      await Promise.all([
        uninterrupted.close(),
        saved.close(),
        resumed.close()
      ]);
    }
    localStorage.removeItem(DION_STORAGE.resume);
    return { comparisons, controls: controls.length };
  }
};
declare global {
  interface Window {
    dionFixture: typeof api;
  }
}
window.dionFixture = api;
draw();
canvas.dataset['state'] = 'ready';
