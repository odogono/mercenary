import { expect, type Page } from '@playwright/test';

import { ARRIVAL_SCRIPT_MESSAGES } from '../../src/damocles/arrival.ts';
import { titleStorageKeys } from '../../src/shell/title.ts';
import { ARRIVAL as STEP } from './route.ts';
import type { Playing } from './run.ts';
import { expectAt, field, frame, message } from './session.ts';

/// Damocles’s recovered Arrival sequence (`script070110`), an Evidence Playthrough (#1216,
/// ADR 0099) after `docs/research/damocles-opening-arrival.md`: watches the complete opening
/// through all four phases and 15 briefing messages to the `02-47-28` Capital Spaceport handover,
/// then confirms explicit New Game replays it, Space and the page-chrome Skip button land on the
/// identical handover Save Snapshot, and Session Resume bypasses Arrival on reload.

const surface = (page: Page) => page.locator('#game-surface');
const skipButton = (page: Page) => page.locator('#arrival-skip');

const readResumeSnapshot = async (page: Page): Promise<unknown> =>
  page.evaluate(key => {
    const raw = window.localStorage.getItem(key);
    return raw === null
      ? null
      : (JSON.parse(raw) as { snapshot: unknown }).snapshot;
  }, titleStorageKeys('damocles').resume);

const expectHandover = async (page: Page): Promise<void> => {
  await expect(surface(page)).toHaveAttribute('data-arrival', 'done');
  await expect(skipButton(page)).toBeHidden();
  await expect(frame(page)).toHaveAttribute('data-occupancy', '');
  await expect(frame(page)).toHaveAttribute('data-x', '4681905');
  await expect(frame(page)).toHaveAttribute('data-y', '63');
  await expect(frame(page)).toHaveAttribute('data-z', '8940589');
  await expect(field(page, 'locationName')).toHaveText('ERIS');
  await expect(field(page, 'bodyCoordinates')).toHaveText('016-283');
  await expect(field(page, 'locationLabel')).toHaveText('07-08');
  await expect(field(page, 'altitude')).toHaveText('000000');
  await expect(field(page, 'clock')).toHaveText(/^02-47-2[6-8]$/);
};

const startNewGameFromMenu = async (page: Page): Promise<void> => {
  await page.keyboard.press('Escape');
  await expect(surface(page)).toHaveAttribute('data-layer', 'menu');
  await page.locator('#new-game').click();
  await expect(page.locator('#new-game')).toHaveText('CONFIRM NEW GAME');
  await page.locator('#new-game').click();
  await expect(surface(page)).toHaveAttribute('data-layer', 'none');
  await expect(surface(page)).toHaveAttribute('data-arrival', 'descent');
  await expect(skipButton(page)).toBeVisible();
};

export const playArrival = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  let watchedSnapshot: unknown = null;

  await chapter.step(STEP.watch, async () => {
    const expectedMessages = await Promise.all(
      ARRIVAL_SCRIPT_MESSAGES.map(id => message(page, id))
    );
    await expect(surface(page)).toHaveAttribute('data-arrival', 'descent');
    await expect(skipButton(page)).toBeVisible();
    await expect(field(page, 'locationName')).toHaveText('DAMOCLES');
    await expect(field(page, 'clock')).toHaveText(/^04-19-/);

    // Watch the full recovered Arrival (~147 s at 50 Hz) frame by frame without hurrying it.
    const observed = await page.evaluate(
      ({ expected, resumeKey, timeout }) =>
        new Promise<{
          readonly messages: string[];
          readonly phases: string[];
          readonly snapshot: unknown;
          readonly timedOut: boolean;
        }>(resolve => {
          const surfaceNode =
            document.querySelector<HTMLElement>('#game-surface')!;
          const frameNode = document.querySelector<HTMLElement>('#frame')!;
          const expectedSet = new Set(expected);
          const phases: string[] = [];
          const messages: string[] = [];
          const deadline = performance.now() + timeout;
          const tick = (): void => {
            const phase = surfaceNode.dataset['arrival'] ?? '';
            if (phase !== '' && phases.at(-1) !== phase) {
              phases.push(phase);
            }
            const row = frameNode.dataset['damoclesRow'] ?? '';
            if (expectedSet.has(row) && messages.at(-1) !== row) {
              messages.push(row);
            }
            if (phase === 'done') {
              const raw = window.localStorage.getItem(resumeKey);
              resolve({
                messages,
                phases,
                snapshot:
                  raw === null
                    ? null
                    : (JSON.parse(raw) as { snapshot: unknown }).snapshot,
                timedOut: false
              });
            } else if (performance.now() > deadline) {
              resolve({ messages, phases, snapshot: null, timedOut: true });
            } else {
              requestAnimationFrame(tick);
            }
          };
          tick();
        }),
      {
        expected: expectedMessages,
        resumeKey: titleStorageKeys('damocles').resume,
        timeout: 240_000
      }
    );

    expect(observed.timedOut, 'Arrival reached handover before timeout').toBe(
      false
    );
    expect(observed.phases).toEqual([
      'descent',
      'space',
      'approach',
      'landing',
      'done'
    ]);
    expect(observed.messages).toEqual(expectedMessages);

    await expectHandover(page);
    await expect(frame(page)).toHaveAttribute('data-damocles-row', '');
    watchedSnapshot = observed.snapshot;
    expect(watchedSnapshot).not.toBeNull();

    // Handover gives live walking controls back to the player.
    await page.keyboard.down('ArrowUp');
    try {
      await expect
        .poll(async () => Number(await frame(page).getAttribute('data-z')), {
          timeout: 10_000
        })
        .toBeGreaterThan(8_940_589);
    } finally {
      await page.keyboard.up('ArrowUp');
    }
    await expectAt(page, areas, STEP.watch.target);
  });

  await chapter.step(STEP.skip, async () => {
    // Explicit New Game replays the Arrival and clears Session Resume.
    await startNewGameFromMenu(page);
    expect(await readResumeSnapshot(page)).toBeNull();

    // One-key Skip (Space) lands on the identical 02-47-28 handover snapshot.
    await page.keyboard.press('Space');
    await expectHandover(page);
    const spaceSkipped = await readResumeSnapshot(page);
    expect(spaceSkipped).toEqual(watchedSnapshot);

    // Page-chrome Skip button lands on the identical 02-47-28 handover snapshot.
    await startNewGameFromMenu(page);
    await skipButton(page).click();
    await expectHandover(page);
    const buttonSkipped = await readResumeSnapshot(page);
    expect(buttonSkipped).toEqual(watchedSnapshot);

    // Reloading once Session Resume exists bypasses the Arrival completely.
    await page.reload();
    await expect(frame(page)).toHaveAttribute('data-state', 'ready', {
      timeout: 60_000
    });
    await expect(surface(page)).toHaveAttribute('data-arrival', 'done');
    await expect(skipButton(page)).toBeHidden();
    await expectAt(page, areas, STEP.skip.target);
  });
};
