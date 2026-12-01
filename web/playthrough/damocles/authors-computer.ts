import { expect, type Page } from '@playwright/test';

import { balance, presidentsReward } from './novabomb.ts';
import { AUTHORS_COMPUTER as STEP } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  expectAt,
  inventoryHead,
  message,
  pressUntil,
  row,
  rowShows
} from './session.ts';
import { AUTHORS_HOUSE } from './starts.ts';
import { local, structureOrigin, walkTo } from './steering.ts';

/// The AUTHORS COMPUTER endings (#1049), an Evidence Playthrough after
/// docs/research/damocles-endgame.md: from outside Authors House on DION, walk into its west wall,
/// take the computer, sit on the AUTHOR'S CHAIR, open the computer and destroy a Body with option 4.

const ICARUS = 'body-1';
const DAMOCLES = 'body-29';
const CHAIR = 'object-slot-14';
const COMPUTER = 'AUTHORS COMPUTER';
/// Outdoor region selector 27, where the #1047 walk stopped; the frame publishes its index.
const WEST_WALL_REGION = '26';
/// Just west of the wall in region 27, where the computer, raised 38 units on the desk, is the
/// nearest object: at #1047's own stop the chair is, and the port's Take picks the nearest.
const BESIDE_THE_COMPUTER = { x: -2060, z: -30 } as const;
/// #1047's own stop at the wall, (−2022, −131), where the chair is nearer than the desk once the
/// computer is carried: Board takes the nearest object, as Take does.
const BESIDE_THE_CHAIR = { x: -2030, z: -130 } as const;
/// The ICARUS step's limit, and the rewards, in hundredths: Lloyds' special reward and the 20
/// million the start's accepted offer promised.
const ICARUS_LIMIT_SECONDS = 5990;
const SPECIAL_REWARD = 2_500_000_000;
const PROMISED_REWARD = 2_000_000_000;

const centreBox = (page: Page) =>
  page.locator('#panel-damocles [data-panel-control=centre]');

const destroyed = async (page: Page): Promise<string[]> =>
  (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean);

/// 7.1 and 7.2: walk into the west wall, take the computer, step along to the chair, board it and
/// open the computer.
const seatedAtTheComputer = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.westWall, async () => {
    const origin = await structureOrigin(page, AUTHORS_HOUSE);
    await walkTo(
      page,
      null,
      local(origin, BESIDE_THE_COMPUTER),
      'Authors House’s west wall',
      20
    );
    expect(await attribute(page, 'region'), 'outdoor region 27').toBe(
      WEST_WALL_REGION
    );
    await expectAt(page, areas, STEP.westWall.target);
  });

  await chapter.step(STEP.open, async () => {
    const before = await inventoryHead(page);
    // Taking the computer fires its pickup script, trigger 11, watched for from before the key.
    const [pickedUp, watched] = await Promise.all([
      message(page, 'script11-inline-1'),
      message(page, 'script11-inline-2')
    ]);
    const firstLine = rowShows(page, pickedUp, 30);
    await pressUntil(
      page,
      't',
      async () => (await inventoryHead(page)) !== before,
      `take the ${COMPUTER}`
    );
    // The label scrolls in, so the head is read once it has settled.
    await expect
      .poll(() => inventoryHead(page), {
        message: 'the nearest object taken',
        timeout: 10_000
      })
      .toBe(COMPUTER);
    await firstLine;
    // The warning `$2A` is armed `$80`, so it is lost while another script runs: the pickup
    // script's last line, then its 50-frame clearing line, must be over before Open.
    await rowShows(page, watched, 30);
    await expect.poll(() => row(page), { timeout: 30_000 }).not.toBe(watched);
    await page.waitForTimeout(2000);
    await walkTo(
      page,
      null,
      local(await structureOrigin(page, AUTHORS_HOUSE), BESIDE_THE_CHAIR),
      'beside the AUTHOR’S CHAIR',
      20
    );
    expect(await attribute(page, 'region'), 'still outdoor region 27').toBe(
      WEST_WALL_REGION
    );
    await pressUntil(
      page,
      'b',
      async () => (await attribute(page, 'occupancy')) === CHAIR,
      'sit on the AUTHOR’S CHAIR'
    );
    expect(
      await attribute(page, 'region'),
      'the region boarded from, kept while seated'
    ).toBe(WEST_WALL_REGION);
    // The warning is watched for from before Enter: it can come and go while its text is fetched.
    const warning = rowShows(
      page,
      await message(page, 'script42-inline-1'),
      30
    );
    await page.keyboard.press('Enter');
    await expect(centreBox(page)).toHaveAttribute('data-panel', COMPUTER, {
      timeout: 10_000
    });
    await warning;
    // The panel ignores its keys while the centre box is still opening.
    await expect(page.locator('#frame')).toHaveAttribute(
      'data-centre-box-steps',
      '0',
      { timeout: 10_000 }
    );
  });
};

/// 7.3 and 7.3b: option 4, stepped up to `value` with `.` (the keypad `+`), then `P` (`*`).
/// `firstLine`, when given, is the id of the ending's first line, watched for from before `*`.
const destroyBody = async (
  page: Page,
  value: number,
  body: string,
  name: string,
  firstLine?: string
): Promise<number> => {
  const line =
    firstLine === undefined ? undefined : await message(page, firstLine);
  const before = await balance(page);
  await page.keyboard.press('Numpad4');
  await expect(page.locator('#frame')).toHaveAttribute('data-computer', '4 0');
  for (let step = 0; step < value; step += 1) {
    await page.keyboard.press('.');
  }
  await expect(page.locator('#frame')).toHaveAttribute(
    'data-computer',
    `4 ${value}`
  );
  const shown = line === undefined ? undefined : rowShows(page, line, 180);
  await page.keyboard.press('p');
  await expect
    .poll(() => destroyed(page), { message: `${name} destroyed` })
    .toContain(body);
  await shown;
  return before;
};

/// The AUTHORS COMPUTER sets ICARUS's number: ICARUS destroyed in time, `$10` then `$12`'s body.
export const playComputerIcarus = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await seatedAtTheComputer(playing);
  await chapter.step(STEP.icarus, async () => {
    const before = await destroyBody(
      page,
      1,
      ICARUS,
      'ICARUS',
      'script16-inline-2'
    );
    // Arming copies the impact clock, which counts up to zero, into the drift.
    const left = -Number((await attribute(page, 'drift')) || Number.NaN);
    expect(
      left,
      'the drift armed with ICARUS destroyed in time'
    ).toBeGreaterThan(ICARUS_LIMIT_SECONDS);
    await presidentsReward(page);
    expect((await balance(page)) - before).toBe(
      SPECIAL_REWARD + PROMISED_REWARD
    );
    expect(await destroyed(page), 'ICARUS alone destroyed').toEqual([ICARUS]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// The AUTHORS COMPUTER sets DAMOCLES's number: DAMOCLES destroyed, `$12`.
export const playComputerDamocles = async (playing: Playing): Promise<void> => {
  const { chapter, page } = playing;
  await seatedAtTheComputer(playing);
  await chapter.step(STEP.damocles, async () => {
    const before = await destroyBody(page, 29, DAMOCLES, 'DAMOCLES');
    expect(
      await attribute(page, 'drift'),
      'destroying DAMOCLES arms no drift'
    ).toBe('');
    await presidentsReward(page);
    expect(
      (await balance(page)) - before,
      'the promised reward alone, with no Lloyds’ special reward'
    ).toBe(PROMISED_REWARD);
    expect(
      await destroyed(page),
      'DAMOCLES alone destroyed: ERIS saved'
    ).toEqual([DAMOCLES]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
