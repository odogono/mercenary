import { expect, test, type Page } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import { residentAt, structureAt, type Place } from './places.ts';
import {
  attribute,
  awaitMessage,
  carried,
  listenToMessages,
  number,
  pressUntil,
  rotateTo
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for Mercenary III's *Bankrupt Bil / Bacchus Casino* ending (Script `$76`
/// / `118`, `docs/research/mercenary-iii-casino-ending.md`):
///
/// 1. Start on `BACCHUS · BACCHUS WAYSTATION · 00-03` (`24:$30`, outside `BOSHERS BAR`) carrying
///    `ELECTROMAGNET` (`131`, taken from `CLOTHO · AMPLIN ELECTONICS` `50:$56`), with the shared
///    casino bankroll `$731E` at its opening `150` (`150M IGC`) and `flag $0A`, `flag $10`,
///    `flag $16` and `flag $17` clear.
/// 2. Walk through `BOSHERS BAR`'s keyless outer door into Region `1` (firing Location Trigger
///    Script `$3E`), face `FRUIT MACHINE` (`146`), and open `ELECTROMAGNET` (`131`) in the Head
///    panel (`NumpadEnter`).
/// 3. Press `Space` to stake `1M IGC` on `FRUIT MACHINE` (`146`), use `ELECTROMAGNET`
///    (`NumpadAdd`) to stop all three reels on Bell (`34` / `$22`), and collect the `50M IGC`
///    Magic Jackpot (`casinoBankroll: 150 → 101`, `cash: +49M` net).
/// 4. Play three more rigged `50M` jackpots (`101 → 52 → 3 → -1`) until `$731E` goes negative
///    (`-1`), firing Script `$76` (`118`), setting `flag $10` (`bankruptBil === 'true'`) while
///    leaving universal win `flag $16` clear (`won === 'false'`), and running the *Bankrupt Bil*
///    and State Hero newsflash through `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`.

const TRANSPORTER_A_BACCHUS = 65;
const ELECTROMAGNET = 131;
const FRUIT_MACHINE = 146;

const BACCHUS_OFFSET = 0x5c;
/// Reel glyph immediately before Bell (`34` / `$22`, wrapping `39 → 34`). Because `NumpadAdd`
/// (`plus`) is latched as `pending` for the next game pass, pressing `+` when the active reel
/// shows `39` steps it onto Bell (`34`) and locks it there on that pass.
const PRE_BELL_GLYPH = 39;

/// `BOSHERS BAR`, `BACCHUS · BACCHUS WAYSTATION · 00-03` (group `24`, cell `$30`).
const BOSHERS_BAR: Place = { cell: 0x30, floor: 0, group: 24 };

/// Stand this far north (+Z) of `FRUIT MACHINE` inside Region `1` and face it to play.
const REACH = 180;

/// Opening cash (`51,009,000.00`) and cash after the first net `+49M` Magic Jackpot (`100,009,000.00`).
const START_CASH = '005100900000';
const AFTER_FIRST_JACKPOT_CASH = '010000900000';

const CASINO_NOTE = 'mercenary-iii-casino-ending.md';

const STEP = {
  bankruptCasino: {
    cite: {
      note: CASINO_NOTE,
      section: '3. Script $76 (118, $75E9D, avail = $E0) — Complete Flow'
    },
    id: 'C.3',
    proves:
      'draining the shared casino bankroll ($731E) below zero fires Script $76, sets flag $10 (bankruptBil) while leaving flag $16 (won) clear, and runs the Bankrupt Bil / State Hero newsflash',
    says: 'Continue rigging 50M Magic Jackpots on the FRUIT MACHINE until the casino bankroll ($731E) goes negative and triggers Script $76.',
    target: {
      body: 'BACCHUS',
      cell: '00-03',
      floor: 0,
      island: 'BACCHUS WAYSTATION'
    }
  },
  enterBoshersBar: {
    cite: {
      note: CASINO_NOTE,
      section: '1. Unoffered Body: BACCHUS (body-23, offset $5C, group 24)'
    },
    id: 'C.1',
    proves:
      'the player entered BOSHERS BAR (24:$30), heard Location Trigger Script $3E, faced FRUIT MACHINE (146) and opened ELECTROMAGNET (131) in the Head panel',
    says: 'Enter BOSHERS BAR (24:$30) on BACCHUS, walk up to the FRUIT MACHINE (146) and open ELECTROMAGNET (131).',
    target: {
      body: 'BACCHUS',
      cell: '00-03',
      floor: 0,
      island: 'BACCHUS WAYSTATION'
    }
  },
  rigFirstJackpot: {
    cite: {
      note: CASINO_NOTE,
      section: '2. Casino Minigames & Rigging Mechanics (ROM Disassembly)'
    },
    id: 'C.2',
    proves:
      'Space starts FRUIT MACHINE (1M stake), ELECTROMAGNET (+) locks all three reels on Bell ($22 / 34), and stage 5 pays 50M IGC (bankroll 150 → 101)',
    says: 'Play FRUIT MACHINE with Space and use ELECTROMAGNET (+) to lock three Bells for the first 50M Magic Jackpot.',
    target: {
      body: 'BACCHUS',
      cell: '00-03',
      floor: 0,
      island: 'BACCHUS WAYSTATION'
    }
  }
} as const satisfies Record<string, SolutionStep>;

/// Play one `FRUIT MACHINE` (`146`) spin with `Space` and use the open `ELECTROMAGNET` (`131`,
/// `NumpadAdd`) to stop each active reel (`stage` 1..3) on Bell (`34` / `$22`), then wait for
/// stage `5` payout (or Script `$76` bankruptcy) to complete.
const rigBellJackpot = async (page: Page): Promise<void> => {
  await expect
    .poll(async () => number(page, 'fruit-stage'), {
      intervals: [100],
      timeout: 30_000
    })
    .toBe(0);

  await pressUntil(
    page,
    'Space',
    async () => (await number(page, 'fruit-stage')) >= 1,
    'Start FRUIT MACHINE spin with Space'
  );

  await page.evaluate(
    bell =>
      new Promise<void>((resolve, reject) => {
        const screen = document.querySelector<HTMLElement>('#screen')!;
        let lastDispatchedFrame = -1;
        const timer = window.setTimeout(() => {
          observer.disconnect();
          reject(
            new Error(
              `FRUIT MACHINE reels never aligned on Bell: stage=${screen.dataset['fruitStage']} reels=${screen.dataset['fruitReels']}`
            )
          );
        }, 30_000);

        const check = () => {
          const stage = Number(screen.dataset['fruitStage']);
          if (stage === 0 || stage >= 4) {
            window.clearTimeout(timer);
            observer.disconnect();
            resolve();
            return;
          }
          const frame = Number(screen.dataset['frame']);
          if (stage >= 1 && stage <= 3 && frame !== lastDispatchedFrame) {
            const reels = (screen.dataset['fruitReels'] ?? '')
              .split(',')
              .map(Number);
            if (reels[stage - 1] === bell) {
              lastDispatchedFrame = frame;
              // Bypass `page.keyboard` here (as in `targ/flight.ts`) because ELECTROMAGNET must
              // stop the reel on the exact frame it shows `PRE_BELL_GLYPH`; a Playwright IPC
              // round-trip would miss the single-frame window.
              window.dispatchEvent(
                new KeyboardEvent('keydown', { code: 'NumpadAdd' })
              );
              window.dispatchEvent(
                new KeyboardEvent('keyup', { code: 'NumpadAdd' })
              );
            }
          }
        };

        const observer = new MutationObserver(check);
        observer.observe(screen, {
          attributeFilter: ['data-fruit-reels', 'data-fruit-stage']
        });
        check();
      }),
    PRE_BELL_GLYPH
  );

  await expect
    .poll(
      async () =>
        (await number(page, 'fruit-stage')) === 0 ||
        (await attribute(page, 'bankrupt-bil')) === 'true',
      {
        intervals: [250],
        timeout: 60_000
      }
    )
    .toBe(true);
};

test('Evidence Playthrough: Bankrupt Bil / Bacchus Casino ending ($76)', async ({
  page
}, testInfo) => {
  test.setTimeout(1_200_000);
  const setup = await startFrom(page, {
    actions: [
      // 1. Acquire ELECTROMAGNET (`131`) from CLOTHO · AMPLIN ELECTONICS (`50:$56`).
      { action: 'place', slot: ELECTROMAGNET },
      { action: 'take', slot: ELECTROMAGNET },
      { action: 'settle' },
      // 2. Travel to BACCHUS using TRANSPORTER a (`65`) as placement anchor and stand outside
      //    BOSHERS BAR (`24:$30`, cell `00-03`).
      { action: 'place', slot: TRANSPORTER_A_BACCHUS },
      { action: 'cell', x: 0, z: 3 },
      { action: 'settle' }
    ],
    assumes: [
      'ELECTROMAGNET (slot 131, CLOTHO AMPLIN ELECTONICS 50:$56) acquired via a real Take action',
      'standing on BACCHUS at BACCHUS WAYSTATION 00-03 (outside BOSHERS BAR 24:$30, opening 51,009,000.00 credits, shared casino bankroll $731E = 150, flag $0A / $10 / $16 / $17 clear)'
    ]
  });

  expect(setup.cash, 'opening 51,009,000.00 credits').toBe(START_CASH);
  expect(await number(page, 'location'), 'standing on BACCHUS ($5C)').toBe(
    BACCHUS_OFFSET
  );
  expect(await number(page, 'cell'), 'in cell 00-03 ($30)').toBe(0x30);
  expect(
    await number(page, 'casino-bankroll'),
    'opening casino bankroll $731E is 150'
  ).toBe(150);
  expect(
    await attribute(page, 'bankrupt-bil'),
    'flag $10 clear before bankrupting casino'
  ).toBe('false');
  expect(
    await attribute(page, 'won'),
    'universal win flag $16 clear at start'
  ).toBe('false');
  expect(
    await attribute(page, 'bil-president'),
    'flag $17 clear so Script $76 takes the Bankrupt Bil win path'
  ).toBe('false');
  expect(
    await attribute(page, 'registered-candidate'),
    'flag $0A clear so Script $76 takes the State Hero epilogue branch'
  ).toBe('false');
  expect(await attribute(page, 'dead'), 'alive at start').toBe('false');
  expect(await carried(page), 'ELECTROMAGNET is carried').toContain(
    'ELECTROMAGNET'
  );

  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'ending-casino',
    'Bankrupt Bil / Bacchus Casino ending ($76)',
    setup
  );

  const boshersBar = await structureAt(page, BOSHERS_BAR);
  const fruitMachine = await residentAt(page, FRUIT_MACHINE);

  await chapter.step(STEP.enterBoshersBar, async () => {
    expect(
      boshersBar.doorKeys,
      'BOSHERS BAR Floor 0 outer door is keyless'
    ).toEqual([]);
    await walkThrough(
      page,
      boshersBar,
      {
        x: fruitMachine.x - boshersBar.origin.x,
        z: fruitMachine.z + REACH - boshersBar.origin.z
      },
      'FRUIT MACHINE inside BOSHERS BAR'
    );
    expect(await number(page, 'region'), 'inside BOSHERS BAR Region 1').toBe(1);
    await awaitMessage(page, 'BOSHERS BAR', 30_000);
    await awaitMessage(
      page,
      'MATCH REELS 1 AND 2 - PAYS YOU TO - PAYS 2',
      90_000
    );
    await expect
      .poll(async () => attribute(page, 'script-active'), {
        intervals: [250],
        timeout: 90_000
      })
      .toBe('false');

    await face(page, fruitMachine);

    const centre = page.locator(
      '#dion-panel-controls [data-panel-control=centre]'
    );
    await rotateTo(page, 'ELECTROMAGNET');
    await page.keyboard.press('NumpadEnter');
    await expect(centre).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(async () => number(page, 'reveal'), {
        intervals: [100],
        timeout: 10_000
      })
      .toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.rigFirstJackpot, async () => {
    expect(await number(page, 'casino-bankroll')).toBe(150);
    await rigBellJackpot(page);
    expect(
      await number(page, 'casino-bankroll'),
      'first 50M Magic Jackpot reduces casino bankroll 150 + 1 - 50 = 101'
    ).toBe(101);
    expect(
      await attribute(page, 'cash'),
      'first 50M Magic Jackpot nets +49M IGC (51,009,000 → 100,009,000)'
    ).toBe(AFTER_FIRST_JACKPOT_CASH);
    expect(await attribute(page, 'bankrupt-bil')).toBe('false');
    expect(await attribute(page, 'won')).toBe('false');
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.bankruptCasino, async () => {
    // Bankroll starts this step at 101; 3 rigged 50M jackpots (each net -49) drain it below 0,
    // with a 2-spin retry margin in case a reel stops one tick late.
    const EXPECTED_REMAINING_JACKPOTS = 3;
    const JACKPOT_RETRY_MARGIN = 2;
    const MAX_JACKPOT_ATTEMPTS =
      EXPECTED_REMAINING_JACKPOTS + JACKPOT_RETRY_MARGIN;
    for (let spin = 0; spin < MAX_JACKPOT_ATTEMPTS; spin += 1) {
      if (
        (await attribute(page, 'bankrupt-bil')) === 'true' ||
        (await number(page, 'casino-bankroll')) < 0
      ) {
        break;
      }
      await rigBellJackpot(page);
    }

    await expect
      .poll(async () => attribute(page, 'bankrupt-bil'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');
    expect(
      await number(page, 'casino-bankroll'),
      'shared casino bankroll $731E went negative (-1)'
    ).toBe(-1);

    await awaitMessage(page, 'NEWSFLASH - BIL BANKRUPT', 30_000);
    await awaitMessage(page, "BACCHUS CASINO'S CLEANED OUT", 30_000);
    await awaitMessage(page, 'MERCENARY SCOOPS MAGIC JACKPOT PAYOUT', 30_000);
    await awaitMessage(
      page,
      'PRESIDENT BIL FLEES AS CREDITORS MOVE IN',
      60_000
    );
    await awaitMessage(page, 'MERCENARY DECLARED STATE HERO', 60_000);
    await awaitMessage(page, 'MERCENARY WINS FREEDOM OF GAMMA SYSTEM', 60_000);

    expect(await attribute(page, 'bankrupt-bil')).toBe('true');
    expect(
      await attribute(page, 'won'),
      'authentic Script $76 sets flag $10 while leaving universal win flag $16 clear'
    ).toBe('false');
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.finish();
});
