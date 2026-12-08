import { expect, type Page } from '@playwright/test';

import type { SolutionStep } from '../core/ledger.ts';
import type { Point, RegionBox } from '../core/planner.ts';
import { balance } from './novabomb.ts';
import { LOCATION_TRIGGERS as STEP } from './route.ts';
import type { Playing } from './run.ts';
import { expectAt, message, pressUntil, row, rowShows } from './session.ts';
import { floorRegions, walkTo } from './steering.ts';
import { rideTo } from './travel.ts';

/// The twelve Location Triggers #1207 ported, an Evidence Playthrough (#1212) after
/// docs/research/damocles-location-triggers.md. Each chapter starts outside one building, walks
/// in, rides its lift where the table names a Floor, and walks into the region the entry names,
/// reading the script's lines off the Damocles Display and the balance off the panel.

/// The structures the table's cells place, by instance.
export const BANK = 'eris-surface-cf';
export const POST_OFFICE = 'eris-surface-ec';
export const EXCHEQUER = 'eris-surface-11';
export const AUTHORS_HOUSE = 'dion-surface-de';
export const NOVAGEN = 'dion-surface-b2';
export const GUM_STORE = 'vesta-surface-73';
export const ESTATE_AGENTS = 'gaea-chaldea-metropolis-surface-86';
export const SOLICITORS = 'metis-surface-60';
export const PRISON = 'metis-surface-62';
export const PALACE_OF_FUN = 'cyclopes-surface-22';
export const CASINO = 'bacchus-surface-31';

/// The balance changes the scripts make, in hundredths (`scripts.ts`).
const GUM_GIFT = 1_000_000;
const FIRST_PRIZE = 100_000_000;
const SECOND_PRIZE = 100_000;

const centre = (region: RegionBox): Point => ({
  x: (region.bounds[0][0] + region.bounds[0][1]) / 2,
  z: (region.bounds[1][0] + region.bounds[1][1]) / 2
});

const lines = (script: number, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `script${script}-inline-${index + 1}`
  );

/// Wait until the Damocles Display shows one of `ids`' records, and say which.
const rowShowsOneOf = async (
  page: Page,
  ids: readonly string[],
  timeoutSeconds = 60
): Promise<string> => {
  const texts = await Promise.all(ids.map(id => message(page, id)));
  let shown = -1;
  await expect
    .poll(
      async () => {
        shown = texts.indexOf(await row(page));
        return shown;
      },
      {
        intervals: [100],
        message: `the Damocles Display never showed any of ${ids.join(', ')}`,
        timeout: timeoutSeconds * 1000
      }
    )
    .toBeGreaterThanOrEqual(0);
  return ids[shown]!;
};

/// Walk to the centre of `region` (1-based, as the table names it) of `instance`'s `floor`,
/// riding the lift there first, while the Damocles Display is watched for the script's first
/// line, which starts as the region is entered, before the walk finishes. Then every later line
/// in `ids` is waited for in turn.
const walkInAndRead = async (
  page: Page,
  instance: string,
  floor: number,
  region: number,
  ids: readonly string[]
): Promise<void> => {
  const texts = await Promise.all(ids.map(id => message(page, id)));
  if (floor !== 0) {
    await rideTo(page, instance, floor);
  }
  const box = (await floorRegions(page, instance, floor))[region - 1];
  if (box === undefined) {
    throw new Error(`${instance} has no region ${region} on Floor ${floor}`);
  }
  await Promise.all([
    rowShows(page, texts[0]!, 90),
    walkTo(page, instance, centre(box), `region ${region} on Floor ${floor}`)
  ]);
  for (const text of texts.slice(1)) {
    await rowShows(page, text, 30);
  }
};

/// A chapter that walks into one building and reads a script that does not touch the balance,
/// or sets it to zero.
const notice =
  (
    step: SolutionStep & { readonly target: { readonly floor: number } },
    instance: string,
    region: number,
    script: number,
    count: number,
    zeroes = false
  ) =>
  async ({ areas, chapter, page }: Playing): Promise<void> => {
    await chapter.step(step, async () => {
      const before = await balance(page);
      expect(before, 'a balance to lose').toBeGreaterThan(0);
      await walkInAndRead(
        page,
        instance,
        step.target.floor,
        region,
        lines(script, count)
      );
      await expectAt(page, areas, step.target);
      await expect
        .poll(() => balance(page), { timeout: 10_000 })
        .toBe(zeroes ? 0 : before);
    });
  };

export const playBankAlarm = notice(STEP.bankAlarm, BANK, 6, 8, 2);
export const playPostOffice = notice(STEP.postOffice, POST_OFFICE, 3, 28, 3);
export const playTaxCollector = notice(
  STEP.taxCollector,
  EXCHEQUER,
  3,
  29,
  4,
  true
);
/// Region 1 of AUTHORS HOUSE is its door; region 2 is the hall behind it.
export const playSecurityWarning = notice(
  STEP.securityWarning,
  AUTHORS_HOUSE,
  2,
  10,
  2
);
export const playEstateAgent = notice(
  STEP.estateAgent,
  ESTATE_AGENTS,
  3,
  31,
  4,
  true
);
export const playCourtReparations = notice(
  STEP.courtReparations,
  SOLICITORS,
  3,
  30,
  4,
  true
);
export const playPrison = notice(STEP.prison, PRISON, 1, 61, 4);

/// NOVAGEN OFFICE: in at the door for `$09`, then up to Floor 1 and west through door region 4
/// into region 5 for `$0C`.
export const playNovagen = async (playing: Playing): Promise<void> => {
  await notice(STEP.arrivalHome, NOVAGEN, 1, 9, 1)(playing);
  await notice(STEP.answeringMachine, NOVAGEN, 5, 12, 1)(playing);
};

export const playGumGift = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.gumGift, async () => {
    const before = await balance(page);
    await walkInAndRead(page, GUM_STORE, 0, 1, lines(7, 3));
    await expectAt(page, areas, STEP.gumGift.target);
    await expect
      .poll(() => balance(page), { timeout: 10_000 })
      .toBe(before + GUM_GIFT);
  });
};

export const playLotteryWithoutTicket = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.lotteryNoTicket, async () => {
    const before = await balance(page);
    await walkInAndRead(page, PALACE_OF_FUN, 0, 1, [
      'script13-inline-1',
      'script13-inline-2'
    ]);
    await expectAt(page, areas, STEP.lotteryNoTicket.target);
    await page.waitForTimeout(2000);
    expect(await balance(page), 'no ticket, no prize').toBe(before);
  });
};

export const playLotteryWithTicket = async ({
  areas,
  chapter,
  page
}: Playing): Promise<void> => {
  await chapter.step(STEP.lotteryTicket, async () => {
    const before = await balance(page);
    await walkInAndRead(page, PALACE_OF_FUN, 0, 1, ['script13-inline-1']);
    const drawn = await rowShowsOneOf(page, [
      'script13-inline-3',
      'script13-inline-4',
      'script13-inline-5'
    ]);
    await expectAt(page, areas, STEP.lotteryTicket.target);
    const prize =
      drawn === 'script13-inline-3'
        ? FIRST_PRIZE
        : drawn === 'script13-inline-4'
          ? SECOND_PRIZE
          : 0;
    chapter.note(`the draw showed ${drawn}, a prize of ${prize / 100}`);
    await expect
      .poll(() => balance(page), { timeout: 10_000 })
      .toBe(before + prize);
  });
};

/// UNCLES CASINO: the welcome and the question, then `answer` pressed until the outcome shows.
const casino =
  (accept: boolean) =>
  async ({ areas, chapter, page }: Playing): Promise<void> => {
    const step = accept ? STEP.casinoAccepted : STEP.casinoDeclined;
    await chapter.step(step, async () => {
      const before = await balance(page);
      expect(before, 'a balance to bet').toBeGreaterThan(0);
      await walkInAndRead(page, CASINO, 0, 1, lines(63, 2));
      const outcomes = accept
        ? ['script63-inline-3', 'script63-inline-4']
        : ['script63-inline-5'];
      const texts = await Promise.all(outcomes.map(id => message(page, id)));
      await pressUntil(
        page,
        accept ? 'y' : 'n',
        async () => texts.includes(await row(page)),
        accept ? 'take the bet' : 'decline the bet',
        30_000
      );
      const shown = outcomes[texts.indexOf(await row(page))]!;
      await expectAt(page, areas, step.target);
      const after =
        shown === 'script63-inline-3'
          ? 0
          : shown === 'script63-inline-4'
            ? before * 2
            : before;
      if (accept) {
        chapter.note(
          `the bet was ${shown === 'script63-inline-4' ? 'won' : 'lost'}`
        );
      }
      await expect.poll(() => balance(page), { timeout: 10_000 }).toBe(after);
    });
  };

export const playCasinoAccepted = casino(true);
export const playCasinoDeclined = casino(false);
