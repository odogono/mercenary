import { expect, type Page } from '@playwright/test';

import { rotateTo } from './objects.ts';
import { DEVICES as STEP } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  centreBox,
  expectAt,
  frame,
  inventoryHead,
  panelReady,
  pressUntil,
  takeUntilHead
} from './session.ts';

/// The remaining Open-table devices and SIGHTS (#1213), an Evidence Playthrough after
/// docs/research/damocles-devices-and-sights.md: outside Capital Spaceport, each device is opened,
/// switched and put down as a player would, and the frame's published state is read back.

/// Masks of `$7872`: the GHETTOBLASTER's bit 1 and the GEIGER COUNTER's bit 7.
const GHETTOBLASTER_MASK = 0x02;
const GEIGER_MASK = 0x80;

const switches = async (page: Page): Promise<number> =>
  Number.parseInt((await attribute(page, 'switches')) || '0', 16);

const geigerClicks = async (page: Page): Promise<number> =>
  Number(
    /geiger-click:(\d+)/.exec(await attribute(page, 'damocles-cues'))?.[1] ??
      '0'
  );

/// Open the head on the centre box and wait for it. A panel still scrolling out is let finish
/// first, and Open is ignored while the Carried Stack still scrolls after a take, so it is pressed
/// until a panel is open.
const openHead = async (page: Page, title: string): Promise<void> => {
  await expect(frame(page)).toHaveAttribute('data-document', '');
  await expect(frame(page)).toHaveAttribute('data-centre-box-steps', '0');
  await pressUntil(
    page,
    'Enter',
    async () => (await attribute(page, 'document')) !== '',
    `open the ${title}`
  );
  await panelReady(page, title);
};

/// Open the head on the centre box, wait for it, and press `+` (`.`) or `-` (`,`) until its lamp
/// reads `lamp`; then close it.
const throwSwitch = async (
  page: Page,
  title: string,
  key: ',' | '.',
  lamp: 'OFF' | 'ON'
): Promise<void> => {
  await openHead(page, title);
  await pressUntil(
    page,
    key,
    async () => (await centreBox(page).getAttribute('data-item')) === lamp,
    `switch the ${title} ${lamp.toLowerCase()}`
  );
  await page.keyboard.press('Enter');
};

const dropHead = async (page: Page, name: string): Promise<void> =>
  pressUntil(
    page,
    'd',
    async () => !(await inventoryHead(page)).startsWith(name),
    `put the ${name} down`
  );

export const playDevices = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.ghettoblaster, async () => {
    await expectAt(page, areas, STEP.ghettoblaster.target);
    await rotateTo(page, 'GHETTOBLASTER');
    await throwSwitch(page, 'GHETTOBLASTER', '.', 'ON');
    await expect(frame(page)).toHaveAttribute('data-music', 'playing');
    expect((await switches(page)) & GHETTOBLASTER_MASK).toBe(
      GHETTOBLASTER_MASK
    );
    await dropHead(page, 'GHETTOBLASTER');
    await expect(frame(page)).toHaveAttribute('data-music', 'stopped');
    expect(
      (await switches(page)) & GHETTOBLASTER_MASK,
      'the switch outlives the drop'
    ).toBe(GHETTOBLASTER_MASK);
    await takeUntilHead(page, 'GHETTOBLASTER');
    await expect(frame(page)).toHaveAttribute('data-music', 'playing');
    await throwSwitch(page, 'GHETTOBLASTER', ',', 'OFF');
    await expect(frame(page)).toHaveAttribute('data-music', 'stopped');
  });

  await chapter.step(STEP.geigerCounter, async () => {
    await expectAt(page, areas, STEP.geigerCounter.target);
    await rotateTo(page, 'GEIGER COUNTER');
    await expect(frame(page)).toHaveAttribute('data-geiger-rate', '0');
    const before = await geigerClicks(page);
    await throwSwitch(page, 'GEIGER COUNTER', '.', 'ON');
    expect((await switches(page)) & GEIGER_MASK).toBe(GEIGER_MASK);
    await expect
      .poll(async () => Number(await attribute(page, 'geiger-rate')))
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await geigerClicks(page)) - before, {
        message: 'the GEIGER COUNTER clicks',
        timeout: 10_000
      })
      .toBeGreaterThan(3);
    await throwSwitch(page, 'GEIGER COUNTER', ',', 'OFF');
    await expect(frame(page)).toHaveAttribute('data-geiger-rate', '0');
  });

  await chapter.step(STEP.aToZ, async () => {
    await expectAt(page, areas, STEP.aToZ.target);
    await rotateTo(page, 'A TO Z COMPUTER');
    await openHead(page, 'A TO Z COMPUTER');
    await expect(frame(page)).toHaveAttribute(
      'data-centre-box-item',
      'CAPITAL   \nSPACEPORT '
    );
    const before = await switches(page);
    for (const key of ['.', ',', 'p']) {
      await page.keyboard.press(key);
    }
    await page.waitForTimeout(300);
    expect(await switches(page), 'its keys switch nothing').toBe(before);
    await expect(frame(page)).toHaveAttribute(
      'data-centre-box-item',
      'CAPITAL   \nSPACEPORT '
    );
    await page.keyboard.press('Enter');
  });

  await chapter.step(STEP.sights, async () => {
    await expectAt(page, areas, STEP.sights.target);
    const sights = page.locator('#frame-sights');
    await expect(frame(page)).toHaveAttribute('data-sights', 'carried');
    await expect(sights).toBeVisible();
    await rotateTo(page, 'SIGHTS');
    await dropHead(page, 'SIGHTS');
    await expect(frame(page)).toHaveAttribute('data-sights', '');
    await expect(sights).toBeHidden();
    await takeUntilHead(page, 'SIGHTS');
    await expect(sights).toBeVisible();
  });
};
