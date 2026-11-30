import { expect, test, type Page } from '@playwright/test';

import { Chapter } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import {
  boardFromCarried,
  dropHere,
  placement,
  rotateTo,
  switchOn,
  takeTheEagle
} from './objects.ts';
import { CHAPTER_3 as STEP } from './route.ts';
import {
  attribute,
  expectAt,
  field,
  inventoryHead,
  islandAreas,
  pressUntil,
  takeUntilHead
} from './session.ts';
import { NIXON, NIXON_BACK_ROOM, NIXON_START, startFrom } from './starts.ts';
import { local, structureOrigin, walkTo } from './steering.ts';
import { DAMOCLES } from './title.ts';
import {
  flyToEntrance,
  hopByDigit,
  rideTo,
  stepOutOfCube,
  walkIntoTransporter
} from './travel.ts';

/// Playthrough Chapter 3: from NOVA TRIGGER 4 on Metis to buying the HI-FI on Gaea, after ST
/// Format 20 steps 5 and 6.

const GAEA = 'body-8';
/// In a Transporter's cube the frame already publishes the Body it leads to.
const DION = 'body-4';
const ERIS = 'body-11';
/// HANTZENS NEW HOUSE at Ur City 07-01, which holds Transporter slot 64 and the SIDEBOARD.
const HANTZENS = 'gaea-ur-city-surface-17';
/// TRADE COMMISSION at Chaldea 08-08, which holds Transporter slot 70.
const TRADE_COMMISSION = 'gaea-chaldea-metropolis-surface-88';
/// BANK OF GAEA HQ at Chaldea 06-06, whose basement holds GOLD slot 155.
const BANK = 'gaea-chaldea-metropolis-surface-66';
/// The Trading Post at Chaldea 04-06, which has no stock.
const CHALDEA_04_06 = 'gaea-chaldea-metropolis-surface-64';
/// MEGA TRADING at Chaldea 05-06, which offers the HI-FI, slot 86. The two posts share a model.
const MEGA_TRADING = 'gaea-chaldea-metropolis-surface-65';
/// Their trading room, region 9 (index 8), where a Drop is a Sale and taking the Offered Object
/// a Purchase (docs/research/damocles-trading-post-prices.md).
const TRADING_ROOM = { x: 2690, z: -1395 };
/// The balance in hundredths: the panel's cash field, digits only.
const OPENING_BALANCE = 900_000;
const GOLD_SALE = 4_500_000;
const HI_FI_PRICE = 4_000_000;
/// The Quote Readout on the trading room's back wall, as `$04E0BC` prints those Quotes (#1027).
const GOLD_SALE_READOUT = '     45 000-00';
const HI_FI_READOUT = '     40 000-00';

/// The panel's cash field, in hundredths.
const balance = async (page: Page): Promise<number> =>
  Number(
    ((await field(page, 'cash').textContent()) ?? '').replaceAll(/\D/g, '')
  );

test('Chapter 3: Metis to buying the HI-FI on Gaea', async ({
  page
}, testInfo) => {
  await page.goto('/damocles');
  const transporter: Point = local(
    await structureOrigin(page, NIXON),
    NIXON_BACK_ROOM
  );
  // South of the Transporter, outside its cube, so the first walk into it is from the south.
  const setup = await startFrom(page, {
    ...NIXON_START,
    at: { x: transporter.x, z: transporter.z - 150 },
    placed: [{ at: transporter, slot: 67 }]
  });
  const chapter = new Chapter(
    DAMOCLES,
    page,
    testInfo,
    'chapter-3',
    'Metis to buying the HI-FI on Gaea',
    setup
  );
  const areas = await islandAreas(page);

  try {
    await chapter.step(STEP.sideboard, async () => {
      // Walking north into it steps down the ring, off Metis.
      await walkIntoTransporter(page, NIXON, NIXON_BACK_ROOM, 'south');
      expect(
        await attribute(page, 'body'),
        'down the ring to Dion slot 66'
      ).toBe(DION);
      // Key n names slot 64 + n: 0 is Ur City slot 64.
      await hopByDigit(page, 0, GAEA);
      await stepOutOfCube(page, areas);
      await expectAt(page, areas, STEP.sideboard.target);
      await walkTo(
        page,
        HANTZENS,
        await placement(page, 84),
        'beside the SIDEBOARD',
        300
      );
      await takeUntilHead(page, 'SIDEBOARD');
      await switchOn(page, 1);
      await dropHere(page, chapter, HANTZENS, 'SIDEBOARD');
    });

    await chapter.step(STEP.gold, async () => {
      // Walking south into slot 64 steps up the ring, to Eris slot 65; 6 is Chaldea slot 70.
      await walkIntoTransporter(
        page,
        HANTZENS,
        await placement(page, 64),
        'north'
      );
      expect(await attribute(page, 'body'), 'up the ring to Eris slot 65').toBe(
        ERIS
      );
      await hopByDigit(page, 6, GAEA);
      await stepOutOfCube(page, areas);
      await expectAt(page, areas, {
        body: STEP.gold.target.body,
        cell: '08-08',
        island: STEP.gold.target.island
      });
      await boardFromCarried(page, TRADE_COMMISSION);
      const parked = await flyToEntrance(page, BANK);
      await takeTheEagle(page, parked);
      await rideTo(page, BANK, 10);
      await expectAt(page, areas, STEP.gold.target);
      await walkTo(
        page,
        BANK,
        await placement(page, 155),
        'beside the GOLD',
        300
      );
      await takeUntilHead(page, 'GOLD');
    });

    await chapter.step(STEP.sell, async () => {
      await boardFromCarried(page, BANK);
      const parked = await flyToEntrance(page, CHALDEA_04_06);
      await takeTheEagle(page, parked);
      await walkTo(
        page,
        CHALDEA_04_06,
        TRADING_ROOM,
        'in the trading room',
        60
      );
      await expectAt(page, areas, STEP.sell.target);
      // The frame publishes the region's index: region 9 is index 8.
      expect(await attribute(page, 'region')).toBe('8');
      await rotateTo(page, 'GOLD');
      expect(await attribute(page, 'quote-readout')).toBe(GOLD_SALE_READOUT);
      expect(await balance(page)).toBe(OPENING_BALANCE);
      await pressUntil(
        page,
        'd',
        async () => (await inventoryHead(page)) !== 'GOLD',
        'sell the GOLD'
      );
      await expect
        .poll(() => balance(page), { timeout: 5000 })
        .toBe(OPENING_BALANCE + GOLD_SALE);
      // The GOLD is now on offer, so the Quote stands at what the Sale paid.
      expect(await attribute(page, 'quote-readout')).toBe(GOLD_SALE_READOUT);
    });

    await chapter.step(STEP.buy, async () => {
      await boardFromCarried(page, CHALDEA_04_06);
      const parked = await flyToEntrance(page, MEGA_TRADING);
      await takeTheEagle(page, parked);
      await walkTo(page, MEGA_TRADING, TRADING_ROOM, 'in the trading room', 60);
      await expectAt(page, areas, STEP.buy.target);
      expect(await attribute(page, 'region')).toBe('8');
      expect(await attribute(page, 'quote-readout')).toBe(HI_FI_READOUT);
      await walkTo(
        page,
        MEGA_TRADING,
        await placement(page, 86),
        'beside the HI-FI',
        300
      );
      await takeUntilHead(page, 'HI-FI');
      await expect
        .poll(() => balance(page), { timeout: 5000 })
        .toBe(OPENING_BALANCE + GOLD_SALE - HI_FI_PRICE);
    });
  } finally {
    await chapter.finish();
  }
});
