import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import { screen } from './session.ts';

/// A Playthrough Chapter's built start: a fresh `TourcraftSession` in the page, moved on by the
/// session's own actions to the state the earlier chapters would have left, round-tripped through
/// the Save codec and restored through the browser's ordinary Session Resume. Each assumption is
/// one line of the ledger, so it says what was given rather than earned.

export interface DionStart {
  /// The session's own actions, in order, each on the resident slot it acts on, as a player
  /// standing at that object would press them: `take` it, `drop` the carried head on it as the
  /// support, or `board` it.
  readonly actions: readonly {
    readonly action: 'board' | 'drop' | 'take';
    readonly slot: number;
  }[];
  /// One line per assumption, for the ledger.
  readonly assumes: readonly string[];
}

const RESUME_KEY = 'playthrough-dion-start';

export const startFrom = async (
  page: Page,
  start: DionStart
): Promise<Setup> => {
  // A fresh browser context starts with empty storage, so this first load is a New Game.
  await page.goto('/dion');
  await expect(screen(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  const built = await page.evaluate(async start => {
    const { loadTourcraftContent } =
      await import('../../src/dion/tourcraftContent.ts');
    const { TourcraftSession } =
      await import('../../src/dion/tourcraftSession.ts');
    const { decodeTourcraftRecord, encodeTourcraftRecord, tourcraftWhere } =
      await import('../../src/dion/tourcraftSave.ts');
    const { DION_STORAGE } = await import('../../src/dion/save.ts');
    const content = await loadTourcraftContent(async path => {
      const text = await (await fetch(path)).text();
      return { text, value: JSON.parse(text) };
    });
    // The session's candidate is what a player stands facing; the seed sets it to each action's
    // object, outdoors, and lets the action run as the session would run it.
    class Seed extends TourcraftSession {
      facing(slot: number) {
        this.state = {
          ...this.state,
          candidate: { distance: 0, exponent: 0, slot },
          tourcraft: {
            ...this.state.tourcraft!,
            owners: {
              ...this.state.tourcraft!.owners,
              candidate: { regionFlags: 0x40_00 }
            }
          }
        };
      }
    }
    const session = new Seed(content);
    for (const { action, slot } of start.actions) {
      session.facing(slot);
      session.press(action);
      // A Take scrolls the carried label, and the next Take is refused until it settles.
      session.advance((action === 'take' ? 44 : 1) * (11 / 50));
    }
    session.drainSound();
    const encoded = encodeTourcraftRecord(
      content,
      session.captureResume(),
      tourcraftWhere(session)
    );
    // Refused here, with the codec's own reason, rather than silently on the reload, where a
    // refused record starts a New Game.
    const restored = new TourcraftSession(
      content,
      decodeTourcraftRecord(encoded, content).snapshot
    );
    const flight = restored.snapshot.tourcraft!.flight;
    return {
      encoded,
      key: DION_STORAGE.resume,
      pilot: flight === null || flight.mode === 'foot' ? 'none' : flight.pilot,
      x: restored.snapshot.eye[0]!,
      z: restored.snapshot.eye[2]!
    };
  }, start);
  // One init script, so nothing else can run between clearing and seeding. It seeds once: the
  // page's own Session Resume writes must stand after that.
  await page.addInitScript(
    ({ encoded, key, marker }) => {
      if (sessionStorage.getItem(marker) === null) {
        sessionStorage.setItem(marker, '1');
        localStorage.clear();
        localStorage.setItem(key, encoded);
      }
    },
    { encoded: built.encoded, key: built.key, marker: RESUME_KEY }
  );
  await page.reload();
  await expect(screen(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  // A refused record would boot a New Game, which also reaches ready: the page must stand where
  // the start was built, and aboard what it boarded.
  const shown = await screen(page).evaluate(node => ({
    pilot: node.dataset['pilot'] ?? '',
    x: Number(node.dataset['x']),
    z: Number(node.dataset['z'])
  }));
  if (
    shown.pilot !== built.pilot ||
    Math.hypot(shown.x - built.x, shown.z - built.z) > 50
  ) {
    throw new Error(
      `the built start did not restore: the page stands at ${shown.x}, ${shown.z} with pilot ${shown.pilot}, not ${built.x}, ${built.z} with ${built.pilot}`
    );
  }
  return {
    assumes: start.assumes,
    how: 'a built Session Resume record: a fresh session moved on by its own actions'
  };
};
