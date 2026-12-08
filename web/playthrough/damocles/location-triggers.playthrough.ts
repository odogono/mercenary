import { test } from '@playwright/test';

import {
  AUTHORS_HOUSE,
  BANK,
  CASINO,
  ESTATE_AGENTS,
  EXCHEQUER,
  GUM_STORE,
  NOVAGEN,
  PALACE_OF_FUN,
  POST_OFFICE,
  PRISON,
  SOLICITORS,
  playBankAlarm,
  playCasinoAccepted,
  playCasinoDeclined,
  playCourtReparations,
  playEstateAgent,
  playGumGift,
  playLotteryWithTicket,
  playLotteryWithoutTicket,
  playNovagen,
  playPostOffice,
  playPrison,
  playSecurityWarning,
  playTaxCollector
} from './location-triggers.ts';
import { recordRun, type Playing } from './run.ts';
import { startOutsideTrigger } from './starts.ts';

/// The twelve Location Triggers #1207 ported, an Evidence Playthrough (#1212): one Playthrough
/// Chapter per building, each from a built start outside its door. A trigger is spent when it
/// fires, so the lottery and the casino each take two chapters, one per branch.

/// What every start gives rather than earns.
const GIVEN =
  'unlike a played route: the impact clock, session time and balance (9,000.00) are a New Game’s; no offer is accepted';

const CHAPTERS: readonly {
  readonly bodyId: string;
  /// Objects carried, head first, each with the line the ledger gives it.
  readonly carried?: readonly (readonly [string, string])[];
  readonly id: string;
  readonly instance: string;
  readonly place: string;
  readonly play: (playing: Playing) => Promise<void>;
  readonly title: string;
  readonly where: string;
}[] = [
  {
    bodyId: 'body-11',
    carried: [
      [
        'object-slot-32',
        'DOOR KEY A slot 32, which the vault door on Floor 10 asks for (key base $20 + index 0), found at Metis Moonbase 01-03'
      ]
    ],
    id: 'trigger-bank-alarm',
    instance: BANK,
    place: 'LAWSON BANK HQ at Capital City 15-12 on ERIS',
    play: playBankAlarm,
    title: 'The bank alarm, $08',
    where: 'ERIS'
  },
  {
    bodyId: 'body-11',
    id: 'trigger-post-office',
    instance: POST_OFFICE,
    place: 'ERIS POST OFFICE HQ at Capital City 12-14 on ERIS',
    play: playPostOffice,
    title: 'The moved post office, $1C',
    where: 'ERIS'
  },
  {
    bodyId: 'body-11',
    id: 'trigger-tax-collector',
    instance: EXCHEQUER,
    place: 'EXCHEQUER DISTRICT A at Capital City 01-01 on ERIS',
    play: playTaxCollector,
    title: 'The tax collector, $1D',
    where: 'ERIS'
  },
  {
    bodyId: 'body-4',
    carried: [
      [
        'object-slot-30',
        'DOOR KEY A slot 30, which AUTHORS HOUSE’s door asks for (key base $1E), found at Chaldea 04-13 on GAEA'
      ]
    ],
    id: 'trigger-security-warning',
    instance: AUTHORS_HOUSE,
    place: 'AUTHORS HOUSE at Birmingham Island 14-13 on DION',
    play: playSecurityWarning,
    title: 'The security warning, $0A',
    where: 'DION'
  },
  {
    bodyId: 'body-4',
    carried: [
      [
        'object-slot-33',
        'DOOR KEY A slot 33, which NOVAGEN OFFICE’s door asks for (key base $21), found in ANNIES BAR, Dion East'
      ]
    ],
    id: 'trigger-novagen',
    instance: NOVAGEN,
    place: 'NOVAGEN OFFICE at Birmingham Island 02-11 on DION',
    play: playNovagen,
    title: 'The arrival home and the answering machine, $09 and $0C',
    where: 'DION'
  },
  {
    bodyId: 'body-14',
    id: 'trigger-gum-gift',
    instance: GUM_STORE,
    place: 'the GUM STORE at Politburo City 03-07 on VESTA',
    play: playGumGift,
    title: 'The GUM STORE’s gift, $07',
    where: 'VESTA'
  },
  {
    bodyId: 'body-8',
    id: 'trigger-estate-agent',
    instance: ESTATE_AGENTS,
    place: 'ESTATE AGENTS at Chaldea 06-08 on GAEA',
    play: playEstateAgent,
    title: 'The estate agent’s sale, $1F',
    where: 'GAEA'
  },
  {
    bodyId: 'body-15',
    id: 'trigger-court-reparations',
    instance: SOLICITORS,
    place: 'DOOBERRYS SOLICITORS at Metis Moonbase 00-06 on METIS',
    play: playCourtReparations,
    title: 'The court’s reparations, $1E',
    where: 'METIS'
  },
  {
    bodyId: 'body-15',
    id: 'trigger-prison',
    instance: PRISON,
    place: 'TIMEWARP PRISON at Metis Moonbase 02-06 on METIS',
    play: playPrison,
    title: 'The prison sentence, $3D',
    where: 'METIS'
  },
  {
    bodyId: 'body-10',
    id: 'trigger-lottery-no-ticket',
    instance: PALACE_OF_FUN,
    place: 'IDI PALACE OF FUN at Idi Centre 02-02 on CYCLOPES',
    play: playLotteryWithoutTicket,
    title: 'The state lottery without a ticket, $0D',
    where: 'CYCLOPES'
  },
  {
    bodyId: 'body-10',
    carried: [
      [
        'object-slot-218',
        'the LOTTERY TICKET, found in LLOYDS GP4 INVESTMENT on CLOTHO'
      ]
    ],
    id: 'trigger-lottery-ticket',
    instance: PALACE_OF_FUN,
    place: 'IDI PALACE OF FUN at Idi Centre 02-02 on CYCLOPES',
    play: playLotteryWithTicket,
    title: 'The state lottery with the LOTTERY TICKET, $0D',
    where: 'CYCLOPES'
  },
  {
    bodyId: 'body-23',
    id: 'trigger-casino-accepted',
    instance: CASINO,
    place: 'UNCLES CASINO at Bacchus Waystation 01-03 on BACCHUS',
    play: playCasinoAccepted,
    title: 'Uncles Casino’s bet taken, $3F',
    where: 'BACCHUS'
  },
  {
    bodyId: 'body-23',
    id: 'trigger-casino-declined',
    instance: CASINO,
    place: 'UNCLES CASINO at Bacchus Waystation 01-03 on BACCHUS',
    play: playCasinoDeclined,
    title: 'Uncles Casino’s bet declined, $3F',
    where: 'BACCHUS'
  }
];

/// A walk in, a ride and a script of a few 200-frame lines: well inside this.
const MINUTES = 8;

for (const trigger of CHAPTERS) {
  test(`Evidence Playthrough: ${trigger.title}`, async ({ page }, testInfo) => {
    test.setTimeout(MINUTES * 60_000);
    const carried =
      trigger.carried === undefined
        ? ['nothing carried']
        : [
            `carried: ${trigger.carried.map(([, line]) => line).join('; ')}; no route fetching it is played`
          ];
    await recordRun(
      page,
      testInfo,
      {
        id: trigger.id,
        setup: await startOutsideTrigger(page, {
          assumes: [
            `on foot outside ${trigger.place}: no route there is played`,
            ...carried,
            GIVEN
          ],
          bodyId: trigger.bodyId,
          carried: (trigger.carried ?? []).map(([instance]) => instance),
          instance: trigger.instance,
          where: trigger.where
        }),
        title: trigger.title
      },
      trigger.play
    );
  });
}
