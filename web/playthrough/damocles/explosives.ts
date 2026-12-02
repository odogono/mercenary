import { expect, type Page } from '@playwright/test';

import { HAGGLED_REWARD, balance, presidentsReward } from './novabomb.ts';
import { rotateTo } from './objects.ts';
import { EXPLOSIVES as STEP } from './route.ts';
import type { Playing } from './run.ts';
import { attribute, inventoryHead, pressUntil } from './session.ts';
import { crossTo, descend, launch } from './space.ts';
import { walkTo } from './steering.ts';
import { reboard, takeOffClear, type Parked } from './travel.ts';

/// The stacked EXPLOSIVEs (#1112), an Evidence Playthrough after docs/research/damocles-endgame.md,
/// "The TIMED DETONATOR decoded": eight EXPLOSIVEs together on ICARUS, the last armed at charge 9,
/// destroy ICARUS when it goes off, which with time to spare saves both ERIS and DAMOCLES.

const ICARUS = 'body-1';
const EAGLE = 'object-slot-3';
const EXPLOSIVE = 'EXPLOSIVE';
const DETONATOR = 'TIMED DETONATOR';
/// The EXPLOSIVEs dropped before the armed one: the blast must clear seven others.
const OTHERS = 7;
/// `$7866`, the charge digit: at 9 the blast can destroy its Body.
const CHARGE = 9;
/// `$786A`, the fuse, five seconds a `+`: long enough to walk back to the Eagle and reach space.
const FUSE_SECONDS = 180;
/// How far from the landed Eagle to stack them, in world units: a Drop within reach of the craft
/// would rest on it, and the craft supports nothing.
const CLEAR_OF_THE_EAGLE = 500;
/// How far apart the EXPLOSIVEs are dropped. One can rest on another, but a third on that pair is
/// refused with NO ROOM, so each goes down on open ground, out of the 128 units a Drop rests within.
/// Eight in a line span 2,100 units, well inside the charge-9 blast's reach of 32,768.
const APART = 300;
/// Lloyds' special reward for ICARUS destroyed in time, in hundredths.
const SPECIAL_REWARD = 2_500_000_000;

const centreBox = (page: Page) =>
  page.locator('#panel-damocles [data-panel-control=centre]');

const carried = async (page: Page): Promise<number> =>
  Number(await attribute(page, 'carried'));

/// Drop the head, which must be an EXPLOSIVE, and see the Carried Stack shrink by one.
const dropExplosive = async (page: Page, what: string): Promise<void> => {
  await rotateTo(page, EXPLOSIVE);
  const before = await carried(page);
  await pressUntil(
    page,
    'd',
    async () => (await carried(page)) === before - 1,
    what
  );
};

/// Open the TIMED DETONATOR on its panel, set the charge and the fuse, then with an EXPLOSIVE
/// rotated to the head arm it with `*` (`p`, the laptop's keypad `*`).
const armAnExplosive = async (page: Page): Promise<void> => {
  await rotateTo(page, DETONATOR);
  await page.keyboard.press('Enter');
  await expect(centreBox(page)).toHaveAttribute('data-panel', DETONATOR, {
    timeout: 10_000
  });
  // The panel ignores its keys while the centre box is still opening.
  await expect(page.locator('#frame')).toHaveAttribute(
    'data-centre-box-steps',
    '0',
    { timeout: 10_000 }
  );
  // Open starts the panel's transition, and a keypad key pressed during it is dropped (#649's
  // first run lost one the same way), so the digit is pressed until the panel shows it.
  await pressUntil(
    page,
    `Numpad${CHARGE}`,
    async () =>
      ((await centreBox(page).getAttribute('data-item')) ?? '').startsWith(
        `${CHARGE} `
      ),
    `set charge ${CHARGE}`
  );
  for (let fuse = 0; fuse < FUSE_SECONDS; fuse += 5) {
    // `.`, the laptop's keypad `+`.
    await page.keyboard.press('.');
  }
  const minutes = Math.floor(FUSE_SECONDS / 60);
  const seconds = String(FUSE_SECONDS % 60).padStart(2, '0');
  await expect(centreBox(page)).toHaveAttribute(
    'data-item',
    `${CHARGE} ${minutes}.${seconds}`
  );
  await rotateTo(page, EXPLOSIVE);
  // `*` refuses while the label still scrolls in after the rotation (`$04D6F4`, string 13), so it
  // is pressed until the frame names the EXPLOSIVE armed.
  const armed = new RegExp(String.raw`^armed ${CHARGE} \d+ (7[5-9]|8[0-2])$`);
  await pressUntil(
    page,
    'p',
    async () => armed.test(await attribute(page, 'timed-detonator')),
    'arm the EXPLOSIVE'
  );
};

export const playExplosivesOnIcarus = async ({
  chapter,
  page
}: Playing): Promise<void> => {
  /// Where the Eagle lands on ICARUS, to walk back to.
  let parked: Parked | undefined;

  await chapter.step(STEP.icarus, async () => {
    await pressUntil(
      page,
      'b',
      async () => (await attribute(page, 'occupancy')) === EAGLE,
      'board the parked Eagle'
    );
    await takeOffClear(page);
    await launch(page);
    await crossTo(page, ICARUS);
    expect(await attribute(page, 'body')).toBe(ICARUS);
    await descend(page, 'ICARUS');
    expect(await attribute(page, 'body'), 'landed on ICARUS').toBe(ICARUS);
    expect(await attribute(page, 'occupancy'), 'on foot').toBe('');
    parked = {
      at: {
        x: Number(await attribute(page, 'x')),
        z: Number(await attribute(page, 'z'))
      },
      craft: EAGLE
    };
    expect(await carried(page), 'the key, the detonator and 8 EXPLOSIVEs').toBe(
      10
    );
  });

  await chapter.step(STEP.stack, async () => {
    if (parked === undefined) {
      throw new Error('the Eagle was not left on ICARUS');
    }
    const spot = async (index: number, name: string): Promise<void> => {
      await walkTo(
        page,
        null,
        {
          x: parked!.at.x + CLEAR_OF_THE_EAGLE + index * APART,
          z: parked!.at.z
        },
        name,
        60
      );
    };
    for (let count = 1; count <= OTHERS; count += 1) {
      await spot(count - 1, `the spot for EXPLOSIVE ${count}`);
      await dropExplosive(page, `drop EXPLOSIVE ${count} of ${OTHERS}`);
    }
    await spot(OTHERS, 'the spot for the armed EXPLOSIVE');
    await armAnExplosive(page);
    await dropExplosive(page, 'drop the armed EXPLOSIVE beside the others');
    expect(await carried(page), 'the key and the detonator').toBe(2);
    expect(await inventoryHead(page)).not.toBe(EXPLOSIVE);
  });

  await chapter.step(STEP.detonate, async () => {
    if (parked === undefined) {
      throw new Error('the Eagle was not left on ICARUS');
    }
    await reboard(page, parked);
    await takeOffClear(page);
    await launch(page);
    const before = await balance(page);
    await expect
      .poll(
        async () => (await attribute(page, 'destroyed-bodies')).split(' '),
        {
          message: 'ICARUS destroyed when the fuse runs out',
          timeout: (FUSE_SECONDS + 60) * 1000
        }
      )
      .toContain(ICARUS);
    if ((await attribute(page, 'drift')) === '') {
      throw new Error(
        'ICARUS was destroyed but the drift was not armed: too late on the impact clock?'
      );
    }
    // Lloyds' credit comes before the State President's message and the promised reward after
    // it, with the last line, so the balance is read once that line has cleared.
    await presidentsReward(page);
    expect((await balance(page)) - before).toBe(
      SPECIAL_REWARD + HAGGLED_REWARD
    );
    expect(
      (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean),
      'ICARUS alone destroyed'
    ).toEqual([ICARUS]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
