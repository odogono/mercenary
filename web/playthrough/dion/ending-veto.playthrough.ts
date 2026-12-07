import { expect, test } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { residentAt, structureAt, type Place } from './places.ts';
import {
  attribute,
  awaitMessage,
  carried,
  head,
  listenToMessages,
  number,
  pressUntil
} from './session.ts';
import { startFrom } from './starts.ts';
import { face, rideFrom, walkThrough } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for Mercenary III's *Veto the Bill* ending (Script `$70` / `112`,
/// `docs/research/mercenary-iii-veto-ending.md`):
///
/// 1. Start on `VESTA` outside `VESTA PARLIAMENT` (`5:$64`) as a registered candidate with
///    `51%` poll raised through authentic in-game campaign actions (WILMOT AD AGENCY `+6%`,
///    EXCHEQUER back taxes `+6%`, EKMPV AD AGENCY `+7%`, and Meet the People `+5%` — avoiding the
///    6-advert overspend trap `$10`), `flag $16` clear, and the game clock at `08:59:57`
///    (`32,397` s, 3 s before the `$7E90` / `32,400` s election deadline).
/// 2. Wait across `$7E90` so Script `$77` declares the player President (`flag $12 = 1`,
///    `flag $16 = 0`), silently granting `DOOR KEY A` (`34`) bit 7 and playing Ex-President
///    Margaret's foil-Bil message.
/// 3. Walk through `VESTA PARLIAMENT`'s keyed outer door (unlocked by granted `DOOR KEY A`),
///    ride the lift to Floor `3`, and Take `BIL'S BILL` (`123`).
/// 4. Ride the lift to Floor `2` and walk into `NO'S LOBBY` (1-based region `8`) carrying
///    `BIL'S BILL`, triggering Script `$70`, both `750`-tick continuations (`$75E45` and
///    `$75F0A`), `flag $27`, and universal win `flag $16`.

const CANDIDATES_LOG = 89;
const DOOR_KEY_A = 34;
const ERIS_CAPITAL_RESIDENT = 5;
const ERIS_VELOS_RESIDENT = 44;
const VESTA_CHILD = 216;
const BILS_BILL = 123;

/// `VESTA PARLIAMENT`, `VESTA · POLITBURO CITY · 04-06` (group `5`, cell `$64`).
const PARLIAMENT: Place = { cell: 0x64, floor: 0, group: 5 };

/// Structure-local target inside Floor `2` `NO'S LOBBY` (1-based region `8`,
/// `x ∈ [-2040, -960], z ∈ [360, 1140]`), straight north of doorway region `9`
/// (`x ∈ [-1339, -1211], z ∈ [330, 360]`).
const NOS_LOBBY: Point = { x: -1275, z: 550 };

/// Stand this far north of `BIL'S BILL` on Floor `3` and face it to Take it.
const REACH = 90;

/// Opening `51,009,000.00` minus WILMOT (`6M`), EXCHEQUER (`6M`) and EKMPV (`5M`) = `34,009,000.00`.
const START_CASH = '003400900000';

const VETO_NOTE = 'mercenary-iii-veto-ending.md';

const STEP = {
  parliamentAndBill: {
    cite: {
      note: VETO_NOTE,
      section: "2. BIL'S BILL (slot 123) and VESTA PARLIAMENT (5:$64)"
    },
    id: 'V.2',
    proves:
      "the player entered VESTA PARLIAMENT through the DOOR KEY A outer door, rode to Floor 3 and took BIL'S BILL",
    says: "Enter VESTA PARLIAMENT (5:$64) using the granted DOOR KEY A, take the lift to Floor 3 and Take BIL'S BILL.",
    target: {
      body: 'VESTA',
      cell: '04-06',
      floor: 3,
      island: 'POLITBURO CITY'
    }
  },
  vetoTheBill: {
    cite: {
      note: VETO_NOTE,
      section: '3. Script $70 (112, Veto the Bill)'
    },
    id: 'V.3',
    proves:
      'Script $70 sets flag $27 and universal win flag $16 and runs both 750-tick newsflash continuations',
    says: "Take the lift to Floor 2 and carry BIL'S BILL into NO'S LOBBY (region 8) to veto Bil's mining bill.",
    target: {
      body: 'VESTA',
      cell: '04-06',
      floor: 2,
      island: 'POLITBURO CITY'
    }
  },
  winElection: {
    cite: {
      note: VETO_NOTE,
      section: '1. Election deadline timer ($5A3D0..$5A418) and Script $77'
    },
    id: 'V.1',
    proves:
      'Script $77 declares the player President (flag $12) with flag $16 clear, grants DOOR KEY A and plays Margaret’s foil-Bil message',
    says: 'Wait across the 09:00:00 ($7E90 / 32,400 s) election deadline to win the presidency at 51%.',
    target: {
      body: 'VESTA',
      cell: '04-06',
      floor: 0,
      island: 'POLITBURO CITY'
    }
  }
} as const satisfies Record<string, SolutionStep>;

test('Evidence Playthrough: Veto the Bill ending ($70)', async ({
  page
}, testInfo) => {
  test.setTimeout(1_200_000);
  const setup = await startFrom(page, {
    actions: [
      // 1. Register as candidate MERCENARY on VESTA (`5:$45`).
      { action: 'place', slot: CANDIDATES_LOG },
      { action: 'take', slot: CANDIDATES_LOG },
      { action: 'activate' },
      { action: 'register', name: 'MERCENARY' },
      { action: 'settle', timed: true },
      // 2. WILMOT AD AGENCY (`18:$E9`, ERIS Capital City 09-14, Floor 1): 6M, +6% (27% -> 33%).
      { action: 'place', slot: ERIS_CAPITAL_RESIDENT },
      { action: 'cell', x: 9, z: 14 },
      { action: 'floor', floor: 1 },
      { action: 'region', region: 3 },
      { action: 'walk', heading: 256, into: 4 },
      {
        action: 'answer',
        key: 'KeyY',
        prompt: 'DO YOU WANT TO SPEND 6 MILLION? - (OK?)'
      },
      { action: 'settle', timed: true },
      // 3. EXCHEQUER DISTRICT A (`18:$11`, ERIS Capital City 01-01, Floor 4): 6M, +6% (33% -> 39%).
      { action: 'cell', x: 1, z: 1 },
      { action: 'floor', floor: 4 },
      { action: 'region', region: 3 },
      { action: 'walk', heading: 256, into: 4 },
      { action: 'settle', timed: true },
      // 4. EKMPV AD AGENCY (`17:$54`, ERIS Velos City 04-05, Floor 1): 5M, +7% (39% -> 46%).
      { action: 'place', slot: ERIS_VELOS_RESIDENT },
      { action: 'cell', x: 4, z: 5 },
      { action: 'floor', floor: 1 },
      { action: 'region', region: 3 },
      { action: 'walk', heading: 256, into: 4 },
      {
        action: 'answer',
        key: 'KeyY',
        prompt: 'JUST 5 MILLION - WANT TO GO WITH US? - (OK?)'
      },
      { action: 'settle', timed: true },
      // 5. Meet the People (`5:$40`, VESTA GALAXY SPACEPORT, Floor 0, region 11): free, +5% (46% -> 51%).
      { action: 'place', slot: VESTA_CHILD },
      { action: 'cell', x: 0, z: 4 },
      { action: 'region', region: 10 },
      { action: 'walk', heading: 0, into: 11 },
      { action: 'settle', timed: true },
      // 6. Stand outside VESTA PARLIAMENT (`5:$64`) 3 seconds before the 09:00:00 ($7E90) deadline.
      { action: 'cell', x: 4, z: 6 },
      { action: 'clock', seconds: 32_397 }
    ],
    assumes: [
      'registered as election candidate MERCENARY via the CANDIDATE’S LOG on VESTA (flag $0A set, flag $16 clear)',
      'campaign poll raised from 27% to 51% through authentic in-game actions: WILMOT AD AGENCY (+6%, 6M), EXCHEQUER DISTRICT A back taxes (+6%, 6M), EKMPV AD AGENCY (+7%, 5M) and VESTA GALAXY SPACEPORT Meet the People (+5%, free), leaving 34,009,000.00 credits and avoiding the 6-advert overspend penalty ($10)',
      'standing outdoors in front of VESTA PARLIAMENT (VESTA Politburo City 04-06, 5:$64) with the panel clock set to 08:59:57 (32,397 s, three seconds before the $7E90 / 32,400 s election deadline via the console’s clock command)'
    ]
  });

  expect(setup.cash, '34,009,000.00 credits after campaign spend').toBe(
    START_CASH
  );
  expect(
    await attribute(page, 'registered-candidate'),
    'registered as candidate before deadline'
  ).toBe('true');
  expect(await number(page, 'poll'), '51% poll before deadline').toBe(51);
  expect(
    await attribute(page, 'election-declared'),
    'election not yet declared'
  ).toBe('false');
  expect(await attribute(page, 'president'), 'not yet president').toBe('false');
  expect(await attribute(page, 'won'), 'universal win flag $16 clear').toBe(
    'false'
  );
  expect(await attribute(page, 'bill-decided'), 'bill not yet decided').toBe(
    'false'
  );
  expect(
    await attribute(page, 'door-key-a'),
    'DOOR KEY A (slot 34) bit 7 clear before election win'
  ).toBe('false');
  expect(await attribute(page, 'dead'), 'alive at start').toBe('false');

  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'ending-veto',
    'Veto the Bill ending ($70)',
    setup
  );

  await chapter.step(STEP.winElection, async () => {
    await expect
      .poll(async () => attribute(page, 'election-declared'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');
    await expect
      .poll(async () => attribute(page, 'president'), {
        intervals: [250],
        timeout: 60_000
      })
      .toBe('true');
    await awaitMessage(page, 'NEWSFLASH - ELECTION RESULT DECLARED', 30_000);
    await awaitMessage(page, 'P C BIL DEFEATED', 60_000);
    await awaitMessage(
      page,
      'MERCENARY POLLS 52% - APPOINTED PRESIDENT',
      60_000
    );
    await awaitMessage(
      page,
      'NOW YOU HAVE TO FOIL THE PLANS OF P C BIL:',
      90_000
    );
    expect(await attribute(page, 'election-declared')).toBe('true');
    expect(await attribute(page, 'president')).toBe('true');
    expect(await attribute(page, 'registered-candidate')).toBe('false');
    expect(await attribute(page, 'bil-president')).toBe('false');
    expect(
      await attribute(page, 'won'),
      'flag $16 remains clear after winning the election'
    ).toBe('false');
    expect(await attribute(page, 'bill-decided')).toBe('false');
    expect(
      await attribute(page, 'door-key-a'),
      'Script $77 silently grants DOOR KEY A (slot 34) bit 7'
    ).toBe('true');
    expect(await number(page, 'poll')).toBe(52);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.parliamentAndBill, async () => {
    const floor0 = await structureAt(page, PARLIAMENT);
    expect(
      floor0.doorKeys,
      'VESTA PARLIAMENT Floor 0 outer door requires DOOR KEY A (slot 34)'
    ).toContain(DOOR_KEY_A);
    expect(
      await attribute(page, 'door-key-a'),
      'DOOR KEY A (slot 34) bit 7 is held before entering VESTA PARLIAMENT'
    ).toBe('true');
    // Walk through the keyed outer door (`att[4]`, unlocked by granted DOOR KEY A slot 34),
    // into the west lift car and up to Floor 3.
    await rideFrom(page, PARLIAMENT, 3);
    const floor3 = await structureAt(page, { ...PARLIAMENT, floor: 3 });
    const bill = await residentAt(page, BILS_BILL);
    await walkThrough(
      page,
      floor3,
      {
        x: bill.x - floor3.origin.x,
        z: bill.z + REACH - floor3.origin.z
      },
      "BIL'S BILL on Floor 3"
    );
    await face(page, bill);
    await pressUntil(
      page,
      'KeyT',
      async () => (await head(page)) === "BIL'S BILL",
      "Take BIL'S BILL"
    );
    expect(await carried(page), "BIL'S BILL is carried").toContain(
      "BIL'S BILL"
    );
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.vetoTheBill, async () => {
    await rideFrom(page, { ...PARLIAMENT, floor: 3 }, 2);
    const floor2 = await structureAt(page, { ...PARLIAMENT, floor: 2 });
    await walkThrough(page, floor2, NOS_LOBBY, "Floor 2 NO'S LOBBY");

    await expect
      .poll(async () => attribute(page, 'bill-decided'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');
    await expect
      .poll(async () => attribute(page, 'won'), {
        intervals: [250],
        timeout: 30_000
      })
      .toBe('true');

    await awaitMessage(
      page,
      'WE RECOGNISE YOUR AUTHORITY PRESIDENT MERCENARY',
      30_000
    );
    await awaitMessage(page, 'AND THAT YOU REJECT THE BILL YOU HOLD', 30_000);
    await awaitMessage(page, 'NEWSFLASH - DION NORTH SAVED!', 60_000);
    await awaitMessage(
      page,
      "PRESIDENT MERCENARY VETO'S BIL'S MINING BILL",
      60_000
    );
    await awaitMessage(page, 'P C BIL FLEES AS CREDITORS MOVE IN', 90_000);
    await awaitMessage(page, 'MERCENARY DECLARED STATE HERO', 90_000);
    await awaitMessage(page, 'MERCENARY WINS FREEDOM OF GAMMA SYSTEM', 90_000);

    expect(await attribute(page, 'bill-decided')).toBe('true');
    expect(await attribute(page, 'won')).toBe('true');
    expect(await attribute(page, 'president')).toBe('true');
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.finish();
});
