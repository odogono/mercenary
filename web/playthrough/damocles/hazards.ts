import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import { boardFromCarried, rotateTo } from './objects.ts';
import { HAZARDS as STEP } from './route.ts';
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
import { crossTo, faceHeading, launch } from './space.ts';
import {
  MEGA_TRADING,
  MEGA_TRADING_ROOM,
  NIXON,
  NIXON_BACK_ROOM,
  startFrom
} from './starts.ts';
import { local, structureOrigin, walkTo } from './steering.ts';
import { doorOutside } from './travel.ts';

/// Damocles's Environmental Hazards (#1214), an Evidence Playthrough (#1215) after
/// docs/research/damocles-environmental-hazards.md. Each chapter stands on a Body with a hazard,
/// from a built start, and reads what the frame publishes of it: the readings `$787E` and `$7880`
/// (`data-temperature`, `data-pressure`), the gauges' drawn rows (`data-gauges`), the countdown
/// `$7A64` (`data-hazard`), the warning `$7A7C` (`data-hazard-warning`) and the alarm cue.

/// The warning codes `$7A7C` and the system strings they present; a death presents the code + 26.
const COLD = 4;
const HOT = 5;
const NO_AIR = 6;
const DEATH_OFFSET = 26;
/// `$0527CC` clamps each gauge to this many rows.
const GAUGE_MAX = 48;
/// The ST runs the countdown for 500 VBLs, ten seconds; a survival is watched for longer.
const SURVIVAL_MS = 15_000;

const METIS = 'body-15';
const TRITON = 'body-19';
const GAEA = 'body-8';

const hazard = (page: Page) => attribute(page, 'hazard');
const warning = async (page: Page) =>
  Number(await attribute(page, 'hazard-warning'));
const alarms = async (page: Page): Promise<number> =>
  Number(
    /hazard-alarm:(\d+)/.exec(await attribute(page, 'damocles-cues'))?.[1] ??
      '0'
  );
const gauges = async (page: Page) => {
  const [t, p] = (await attribute(page, 'gauges')).split(' ').map(Number);
  return { p: p!, t: t! };
};

/// A built start standing where an arrival Pose stands, on foot, with `carried` and a New Game's
/// state otherwise. The restore runs the hazard evaluator, as the ST's load does (`$058EC0`).
const startAtPose = async (
  page: Page,
  pose: string,
  where: string,
  carried: readonly (readonly [string, string])[]
): Promise<Setup> => {
  await page.goto('/damocles');
  const found = (
    (await (
      await page.request.get('/payload/damocles/arrival-poses.json')
    ).json()) as {
      readonly poses: readonly {
        readonly cell: number;
        readonly id: string;
        readonly position: { readonly x: number; readonly z: number };
      }[];
    }
  ).poses.find(item => item.id === pose);
  if (found === undefined) {
    throw new Error(`no arrival Pose ${pose}`);
  }
  return startFrom(page, {
    assumes: [
      `on foot where the arrival Pose ${pose} stands on ${where}: no route there is played`,
      carried.length === 0
        ? 'nothing carried'
        : `carried: ${carried.map(([, line]) => line).join('; ')}; no route fetching ${carried.length === 1 ? 'it' : 'them'} is played`,
      'unlike a played route: the impact clock, session time and balance are a New Game’s; no offer is accepted'
    ],
    at: { x: found.position.x, z: found.position.z },
    carried: carried.map(([instance]) => instance),
    cell: { x: found.cell & 0x0f, z: found.cell >> 4 },
    flags: 0,
    pose,
    spentTriggers: [],
    where
  });
};

const PRESSURE_SUIT = [
  'object-slot-134',
  'the PRESSURE SUIT slot 134, the Offered Object of the Trading Post at Capital City 15-03 on ERIS'
] as const;
const HEAT_RESIST_SUIT = [
  'object-slot-136',
  'the HEAT RESIST SUIT, found in ERIS POWER GENERATION at Capital City 14-05'
] as const;
const ACME_UNIVERSAL = [
  'object-slot-135',
  'the ACME UNIVERSAL, the Offered Object of the Trading Post at Birmingham Island 09-14 on DION'
] as const;
const THERMAL_UNDIES = [
  'object-slot-137',
  'THERMAL UNDIES, found on Bare Island on ERIS'
] as const;

export const startOnIcarus = (page: Page) =>
  startAtPose(page, 'icarus', 'ICARUS', []);
export const startOnIcarusInPressureSuit = (page: Page) =>
  startAtPose(page, 'icarus', 'ICARUS', [PRESSURE_SUIT]);
export const startOnIcarusInSuits = (page: Page) =>
  startAtPose(page, 'icarus', 'ICARUS', [HEAT_RESIST_SUIT, PRESSURE_SUIT]);
export const startOnIcarusInAcme = (page: Page) =>
  startAtPose(page, 'icarus', 'ICARUS', [ACME_UNIVERSAL]);
export const startOnBacchus = (page: Page) =>
  startAtPose(page, 'bacchus-transporter', 'BACCHUS', []);
export const startOnBacchusInThermalUndies = (page: Page) =>
  startAtPose(page, 'bacchus-transporter', 'BACCHUS', [THERMAL_UNDIES]);

/// In NIXON INTR COURT's back room on METIS, carrying nothing: indoors, where a warning is held.
export const startInNixon = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    assumes: [
      'on foot in NIXON INTR COURT’s back room at Metis 05-06, where Chapter 2 ends: no route there is played',
      'nothing carried',
      'unlike a played route: the impact clock, session time and balance are a New Game’s; no offer is accepted'
    ],
    at: local(await structureOrigin(page, NIXON), NIXON_BACK_ROOM),
    carried: [],
    cell: { x: 5, z: 6 },
    flags: 0,
    pose: 'metis-transporter',
    spentTriggers: [],
    where: 'METIS'
  });
};

/// On foot in MEGA TRADING on GAEA carrying EAGLE NINE S E and its key, as the space steering's
/// own checks start.
export const startInMegaTradingWithTheEagle = async (
  page: Page
): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    assumes: [
      'on foot in MEGA TRADING’s trading room at Chaldea 05-06 on GAEA: no route there is played',
      'EAGLE NINE S E and KEY - EAGLE 9SE carried, as Chapter 2 takes them',
      'the first offer accepted (script flag bit 0) and the State Office triggers spent',
      'unlike a played route: the impact clock, session time and balance are a New Game’s'
    ],
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM),
    atlas: { bodyId: GAEA, x: 261.5, z: 774.5 },
    carried: ['object-slot-3', 'object-slot-181'],
    flags: 1,
    spentTriggers: [3, 4, 5],
    where: 'GAEA'
  });
};

/// Wait until the countdown runs with `code` the warning and the alarm has sounded.
const alarmed = async (page: Page, code: number): Promise<void> => {
  await expect
    .poll(
      async () => ({
        counting: (await hazard(page)).startsWith('counting'),
        warning: await warning(page)
      }),
      { message: `the countdown runs with warning ${code}`, timeout: 15_000 }
    )
    .toEqual({ counting: true, warning: code });
  expect(await alarms(page), 'the alarm sounded').toBeGreaterThan(0);
};

/// Watch for `SURVIVAL_MS`, longer than the countdown, while no warning stands and no alarm sounds.
const survives = async (page: Page): Promise<void> => {
  const before = await alarms(page);
  const until = Date.now() + SURVIVAL_MS;
  while (Date.now() < until) {
    expect(await hazard(page), 'no warning stands').toBe('clear');
    expect(await attribute(page, 'screen')).not.toBe('dead');
    await page.waitForTimeout(500);
  }
  expect(await alarms(page), 'no alarm sounded').toBe(before);
};

/// The countdown runs out: the death string for `code`, the fade to the Death State with its
/// readings cleared and its gauges kept, then string 33.
const diesOf = async (page: Page, code: number): Promise<void> => {
  await rowShows(
    page,
    await message(page, `system-string-${code + DEATH_OFFSET}`),
    30
  );
  await expect
    .poll(() => attribute(page, 'screen'), {
      message: 'the Death State',
      timeout: 30_000
    })
    .toBe('dead');
  expect(await attribute(page, 'temperature')).toBe('0');
  expect(await attribute(page, 'pressure')).toBe('0');
  const frozen = await gauges(page);
  await rowShows(page, await message(page, 'system-string-33'), 60);
  expect(await gauges(page), 'the gauges keep their rows').toEqual(frozen);
};

const dropHead = async (page: Page, name: string): Promise<void> => {
  await rotateTo(page, name);
  await pressUntil(
    page,
    'd',
    async () => !(await inventoryHead(page)).startsWith(name),
    `put the ${name} down`
  );
};

export const playNoAir = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.noAir, async () => {
    await expectAt(page, areas, STEP.noAir.target);
    await alarmed(page, NO_AIR);
    expect(await attribute(page, 'pressure')).toBe('0');
    // ICARUS reads 64 by day and 39 by night: hot either way.
    const temperature = Number(await attribute(page, 'temperature'));
    expect(temperature).toBeGreaterThanOrEqual(35);
    await expect
      .poll(async () => (await gauges(page)).t)
      .toBe(Math.min(temperature, GAUGE_MAX));
    expect((await gauges(page)).p).toBe(0);
  });
  await chapter.step(STEP.suffocated, () => diesOf(page, NO_AIR));
};

export const playTooHot = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.pressureSuit, async () => {
    await expectAt(page, areas, STEP.pressureSuit.target);
    await alarmed(page, HOT);
  });
  await chapter.step(STEP.fried, () => diesOf(page, HOT));
};

export const playTooCold = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.tooCold, async () => {
    await expectAt(page, areas, STEP.tooCold.target);
    await alarmed(page, COLD);
    expect(Number(await attribute(page, 'pressure'))).toBeGreaterThan(10);
  });
  await chapter.step(STEP.frozen, () => diesOf(page, COLD));
};

export const playSuits = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.suits, async () => {
    await expectAt(page, areas, STEP.suits.target);
    await survives(page);
    await dropHead(page, 'HEAT RESIST SUIT');
    await alarmed(page, HOT);
  });
};

export const playAcme = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.acme, async () => {
    await expectAt(page, areas, STEP.acme.target);
    await survives(page);
    const temperature = Number(await attribute(page, 'temperature'));
    expect(await gauges(page)).toEqual({
      p: 0,
      t: Math.min(temperature, GAUGE_MAX)
    });
    await dropHead(page, 'ACME UNIVERSAL');
    await alarmed(page, NO_AIR);
  });
};

export const playThermalUndies = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.coldSuit, async () => {
    await expectAt(page, areas, STEP.coldSuit.target);
    expect(
      Number(await attribute(page, 'temperature')),
      'too cold'
    ).toBeLessThanOrEqual(20);
    await survives(page);
  });
};

/// Out of NIXON INTR COURT's door until the alarm sounds, and back into its back room, where the
/// countdown is held and the alarm silenced.
const outAndBackIn = async (page: Page): Promise<void> => {
  const before = await alarms(page);
  await walkTo(page, NIXON, await doorOutside(page, NIXON), 'outside', 60);
  await expect
    .poll(async () => (await hazard(page)).startsWith('counting'), {
      message: 'the alarm sounds outdoors',
      timeout: 10_000
    })
    .toBe(true);
  expect(await warning(page)).toBe(NO_AIR);
  expect(await alarms(page), 'a fresh alarm').toBe(before + 1);
  const vbls = Number((await hazard(page)).split(' ')[1]);
  expect(vbls, 'a fresh count').toBeLessThan(250);
  await walkTo(page, NIXON, NIXON_BACK_ROOM, 'the back room');
  await expect
    .poll(() => hazard(page), {
      message: 'the countdown is held indoors',
      timeout: 10_000
    })
    .toBe('armed');
};

export const playHeldIndoors = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.heldIndoors, async () => {
    expect(await attribute(page, 'body')).toBe(METIS);
    // Indoors on an airless Body, the restore's evaluator raises NO AIR and holds it.
    await expect.poll(() => hazard(page)).toBe('armed');
    expect(await warning(page)).toBe(NO_AIR);
    await outAndBackIn(page);
    await expectAt(page, areas, STEP.heldIndoors.target);
    const until = Date.now() + SURVIVAL_MS;
    while (Date.now() < until) {
      expect(await hazard(page), 'held').toBe('armed');
      expect(await attribute(page, 'screen')).not.toBe('dead');
      await page.waitForTimeout(500);
    }
  });
  await chapter.step(STEP.outAgain, async () => {
    await outAndBackIn(page);
    await expectAt(page, areas, STEP.outAgain.target);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

export const playEmergencyEscape = async ({
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.escape, async () => {
    await boardFromCarried(page, MEGA_TRADING);
    // Out of the door the Eagle faces the building; the climb flies forward.
    await faceHeading(page, 0);
    await launch(page);
    await crossTo(page, TRITON);
    expect(await attribute(page, 'body')).toBe(TRITON);
    const escape = await message(page, 'system-string-8');
    // Nose some 30 degrees down at full throttle, then hands off: the pressure passes 64 some 7.7
    // million units up, and the escape's launch flies on by itself. A throttle key would clear
    // its launch swing (`$7B0C`), so nothing is pressed once the dive is set. The swing turns the
    // nose up only from a pitch within 45 degrees below level (`$057F46`); from a steeper dive
    // the launch drives the craft into the ground, which a first run of this chapter did.
    const dive = await page.evaluate(
      async ({ escape, timeout }) => {
        const frame = document.querySelector<HTMLElement>('#frame')!;
        // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
        const key = (code: string, down: boolean) =>
          window.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', {
              code,
              key: code.startsWith('Digit') ? code.slice(5) : code
            })
          );
        // eslint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, which sees no outer scope
        const nextFrame = () =>
          new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        const deadline = performance.now() + timeout;
        let maxPressure = 0;
        // Up lowers the nose.
        key('ArrowUp', true);
        while (
          Number(frame.dataset['pitch']) > -0.5 &&
          performance.now() < deadline
        ) {
          await nextFrame();
        }
        key('ArrowUp', false);
        key('Digit9', true);
        key('Digit9', false);
        while (performance.now() < deadline) {
          maxPressure = Math.max(
            maxPressure,
            Number(frame.dataset['pressure'] ?? 0)
          );
          if ((frame.dataset['damoclesRow'] ?? '') === escape) {
            return { escaped: true, maxPressure };
          }
          if ((frame.dataset['occupancy'] ?? '') === '') {
            break;
          }
          await nextFrame();
        }
        return { escaped: false, maxPressure };
      },
      { escape, timeout: 300_000 }
    );
    if (!dive.escaped) {
      throw new Error(
        `no emergency escape on the way down: the pressure reached ${dive.maxPressure}; y ${await attribute(page, 'y')}, row "${await row(page)}"`
      );
    }
    expect(dive.maxPressure, 'past 64').toBeGreaterThan(64);
    await expect
      .poll(() => attribute(page, 'space-nearest'), {
        message: 'the escape lifts the craft into space',
        timeout: 120_000
      })
      .toMatch(/^body-\d+$/);
    expect(await attribute(page, 'occupancy'), 'still aboard').not.toBe('');
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};
