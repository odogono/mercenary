import { expect, type Page } from '@playwright/test';

import type { SolutionStep } from '../core/ledger.ts';
import {
  HAGGLED_REWARD,
  balance,
  lloydsReward,
  presidentsReward
} from './novabomb.ts';
import { rotateTo } from './objects.ts';
import { EXPLOSIVES, EXPLOSIVES_DAMOCLES } from './route.ts';
import type { Playing } from './run.ts';
import {
  attribute,
  centreBox,
  inventoryHead,
  panelReady,
  pressUntil
} from './session.ts';
import { crossTo, descend, launch } from './space.ts';
import { walkTo } from './steering.ts';
import { reboard, takeOffClear, type Parked } from './travel.ts';

/// The stacked EXPLOSIVEs (#1112, #1119), an Evidence Playthrough after
/// docs/research/damocles-endgame.md, "The TIMED DETONATOR decoded": eight EXPLOSIVEs together on
/// a Body, the last armed at charge 9, destroy that Body when it goes off. On ICARUS with time to
/// spare that saves both ERIS and DAMOCLES (`$10`); on DAMOCLES it saves ERIS (`$12`).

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
///
/// They go down round the Eagle, on a circle `CLEAR_OF_THE_EAGLE` out, rather than in a line away
/// from it. Neither ICARUS nor DAMOCLES has air, and with ten objects carried, the carry limit,
/// there is no room for a suit (docs/research/damocles-environmental-hazards.md, #1215): each Drop
/// runs the hazard evaluator, which starts the ten seconds again, so the walk back from the last
/// one must be short. From the end of a line 2,100 units long the player suffocates on the way.
/// Eight on the circle span some 4.2 radians, well inside the charge-9 blast's reach of 32,768.
const APART = 300;
/// Lloyds' special reward for ICARUS destroyed in time, in hundredths.
const SPECIAL_REWARD = 2_500_000_000;

/// The Body the EXPLOSIVEs go off on, and the ending its destruction should fire.
interface StackTarget {
  readonly body: string;
  /// Whether the destruction arms the drift: ICARUS in time does, DAMOCLES does not.
  readonly drift: boolean;
  readonly name: string;
  /// What the ending credits after the switch, in hundredths: Lloyds' special reward and the
  /// promised one for `$10`, the promised one alone for `$12`.
  readonly reward: number;
  /// Lloyds' special reward, paid alone before `$10`'s last line, or 0 where none is paid.
  readonly special: number;
  readonly steps: {
    readonly detonate: SolutionStep;
    readonly land: SolutionStep;
    readonly stack: SolutionStep;
  };
}

const ICARUS_TARGET: StackTarget = {
  body: 'body-1',
  drift: true,
  name: 'ICARUS',
  reward: SPECIAL_REWARD + HAGGLED_REWARD,
  special: SPECIAL_REWARD,
  steps: {
    detonate: EXPLOSIVES.detonate,
    land: EXPLOSIVES.icarus,
    stack: EXPLOSIVES.stack
  }
};

const DAMOCLES_TARGET: StackTarget = {
  body: 'body-29',
  drift: false,
  name: 'DAMOCLES',
  reward: HAGGLED_REWARD,
  special: 0,
  steps: {
    detonate: EXPLOSIVES_DAMOCLES.detonate,
    land: EXPLOSIVES_DAMOCLES.damocles,
    stack: EXPLOSIVES_DAMOCLES.stack
  }
};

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
  await panelReady(page, DETONATOR);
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

const playStackedExplosives = async (
  { chapter, page }: Playing,
  target: StackTarget
): Promise<void> => {
  const { body, name, steps } = target;
  /// Where the Eagle lands on the target, to walk back to.
  let parked: Parked | undefined;

  await chapter.step(steps.land, async () => {
    await pressUntil(
      page,
      'b',
      async () => (await attribute(page, 'occupancy')) === EAGLE,
      'board the parked Eagle'
    );
    await takeOffClear(page);
    await launch(page);
    await crossTo(page, body);
    expect(await attribute(page, 'body')).toBe(body);
    await descend(page, name);
    expect(await attribute(page, 'body'), `landed on ${name}`).toBe(body);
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

  await chapter.step(steps.stack, async () => {
    if (parked === undefined) {
      throw new Error(`the Eagle was not left on ${name}`);
    }
    const spot = async (index: number, name: string): Promise<void> => {
      await walkTo(
        page,
        null,
        {
          x:
            parked!.at.x +
            CLEAR_OF_THE_EAGLE * Math.cos((index * APART) / CLEAR_OF_THE_EAGLE),
          z:
            parked!.at.z +
            CLEAR_OF_THE_EAGLE * Math.sin((index * APART) / CLEAR_OF_THE_EAGLE)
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

  await chapter.step(steps.detonate, async () => {
    if (parked === undefined) {
      throw new Error(`the Eagle was not left on ${name}`);
    }
    await reboard(page, parked);
    await takeOffClear(page);
    await launch(page);
    const before = await balance(page);
    // Read in the frame that first shows the target destroyed, so the player is known to be in
    // space at the blast rather than arrived over another Body by then: `data-space-nearest` is
    // empty off space.
    const atTheBlast = await page.waitForFunction(
      wanted => {
        const frame = document.querySelector<HTMLElement>('#frame')!;
        const gone = (frame.dataset['destroyedBodies'] ?? '').split(' ');
        return gone.includes(wanted)
          ? { nearest: frame.dataset['spaceNearest'] ?? '' }
          : null;
      },
      body,
      { polling: 'raf', timeout: (FUSE_SECONDS + 60) * 1000 }
    );
    expect(
      (await atTheBlast.jsonValue())!.nearest,
      `in space when ${name} is destroyed`
    ).not.toBe('');
    if (target.drift && (await attribute(page, 'drift')) === '') {
      throw new Error(
        `${name} was destroyed but the drift was not armed: too late on the impact clock?`
      );
    }
    if (!target.drift) {
      expect(
        await attribute(page, 'drift'),
        `destroying ${name} arms no drift`
      ).toBe('');
    }
    if (target.special > 0) {
      // Lloyds' special reward is paid before `$10`'s last line, `system-string-50`; the promised
      // reward after the State President's, so the balance is read once his last line has cleared.
      await lloydsReward(page, before, target.special);
    }
    await presidentsReward(page);
    expect((await balance(page)) - before, 'what the ending credits').toBe(
      target.reward
    );
    expect(
      (await attribute(page, 'destroyed-bodies')).split(' ').filter(Boolean),
      `${name} alone destroyed`
    ).toEqual([body]);
    expect(await attribute(page, 'screen')).not.toBe('dead');
  });
};

/// 8.6 to 8.6c: ICARUS destroyed in time, `$10`.
export const playExplosivesOnIcarus = (playing: Playing): Promise<void> =>
  playStackedExplosives(playing, ICARUS_TARGET);

/// 8.7 to 8.7c: DAMOCLES destroyed, `$12`.
export const playExplosivesOnDamocles = (playing: Playing): Promise<void> =>
  playStackedExplosives(playing, DAMOCLES_TARGET);
