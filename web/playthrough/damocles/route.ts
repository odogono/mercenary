import type { SolutionStep } from '../core/ledger.ts';

/// The main route's step table (Novabomb on ICARUS): ST Format 14's opening up to the Eagle,
/// then ST Format 20's steps 2 to 8, cross-checked against ST Format 15.
///
/// Every step is a paraphrase with a citation; the solutions' own text stays out of the
/// repository. A target names an island by the area its workspace publishes and the cell as the
/// Cell Readout prints it, which is how the solutions write them (`07.08` is `07-08`).

const ERIS = 'ERIS';
const CAPITAL = 'CAPITAL CITY';

/// Chapter 1: from the start on foot at Capital Spaceport to EAGLE NINE S E in the air.
export const CHAPTER_1 = {
  backToLimo: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.9',
    proves: 'the player is aboard V.I.P. LIMO again',
    says: 'Get back in the car.',
    target: { body: ERIS, cell: '09-08', island: CAPITAL }
  },
  boardEagle: {
    cite: { section: '¶4', solution: 'stf14' },
    id: '1.10',
    proves: 'the player is aboard EAGLE NINE S E',
    says: 'The craft is at the Moorby School of Flying: get in.',
    target: { body: ERIS, cell: '09-09', island: CAPITAL }
  },
  boardLimo: {
    cite: { section: '¶2', solution: 'stf14' },
    id: '1.2',
    proves: 'the player is aboard V.I.P. LIMO',
    says: 'Get into the limo.',
    target: { body: ERIS, cell: '07-08', island: CAPITAL }
  },
  driveToStateOffice: {
    cite: { section: '¶2', solution: 'stf14' },
    id: '1.3',
    proves: 'the limo stops at the State Office and the player leaves it there',
    says: 'Drive to the first building you find, the State Office.',
    target: { body: ERIS, cell: '09-08', island: CAPITAL }
  },
  eagleKey: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.8',
    proves: 'the inventory head reads KEY - EAGLE 9SE',
    says: 'Fetch the spacecraft key (the President says: the basement).',
    target: { body: ERIS, cell: '09-08', floor: 10, island: CAPITAL }
  },
  haggle: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.7',
    proves:
      'refusing raises the offer to 20 million, accepting it is acknowledged, and the President says where the spacecraft key is',
    says: 'Haggle with the President for the bounty until she offers 20 million, then accept; she says where the spacecraft key is.',
    target: { body: ERIS, cell: '09-08', floor: 2, island: CAPITAL }
  },
  liftToPresident: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.6',
    proves: 'the lift arrives at Floor 2',
    says: 'Take the lift to the President’s office.',
    target: { body: ERIS, cell: '09-08', floor: 2, island: CAPITAL }
  },
  limoKey: {
    cite: { section: '¶2', solution: 'stf14' },
    id: '1.1',
    proves: 'the inventory head reads KEY- V.I.P. LIMO',
    says: 'At Capital Spaceport, go into the building and take the key to the VIP limo.',
    target: { body: ERIS, cell: '07-08', island: CAPITAL }
  },
  readFile: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.5',
    proves: 'the DAMOCLES FILE is carried and a Read shows a document',
    says: 'Take the Damocles file and read it.',
    target: { body: ERIS, cell: '09-08', floor: 0, island: CAPITAL }
  },
  takeOff: {
    cite: { section: '¶4', solution: 'stf14' },
    id: '1.11',
    proves: 'EAGLE NINE S E is airborne and the altitude window counts',
    says: 'Take off.',
    target: { body: ERIS, island: CAPITAL }
  },
  welcome: {
    cite: { section: '¶3', solution: 'stf14' },
    id: '1.4',
    proves: 'the State President’s welcome reaches the Damocles Display',
    says: 'Go inside the State Office.',
    target: { body: ERIS, cell: '09-08', floor: 0, island: CAPITAL }
  }
} as const satisfies Record<string, SolutionStep>;

const KEY_WEST = 'KEY WEST';
const SNOW_ISLAND = 'SNOW ISLAND';
const METIS = 'METIS';
const METIS_MOONBASE = 'METIS MOONBASE';

/// Chapter 2: from EAGLE NINE S E at Moorby to the fourth NOVA TRIGGER on Metis, after ST Format
/// 20 steps 1 to 4, with ST Format 14 for where the ANTIGRAV is.
export const CHAPTER_2 = {
  antigrav: {
    cite: { section: 'step 1; stf14 ¶5', solution: 'stf20' },
    id: '2.1',
    proves: 'the inventory head reads ANTIGRAV',
    says: 'Fly to Key West 07.07 and take the Antigrav from the basement. ST Format 20 gives the square as 09.02; its own excursion (f), ST Format 14 and ST Format 15 all give Key West 07.07, which this step follows.',
    target: { body: ERIS, cell: '07-07', floor: 10, island: KEY_WEST }
  },
  cupboard: {
    cite: { section: 'step 2', solution: 'stf20' },
    id: '2.2',
    proves:
      'the CUPBOARD is NOVA TRIGGER 2, switches ON from the centre box, and is dropped switched on',
    says: 'Fly to Snow Island 03.00, find NOVA TRIGGER 2 (the cupboard), take it, turn it on and drop it.',
    target: { body: ERIS, cell: '03-00', island: SNOW_ISLAND }
  },
  liftTheEagle: {
    cite: { section: 'step 3', solution: 'stf20' },
    id: '2.3',
    proves: 'EAGLE NINE S E is carried, and the player reaches Floor 10',
    says: 'Fly to Capital City 11.08, pick up the Eagle, take the lift down to the basement.',
    target: { body: ERIS, cell: '11-08', floor: 10, island: CAPITAL }
  },
  transporter: {
    cite: { section: 'step 4', solution: 'stf20' },
    id: '2.4',
    proves:
      'walking south into the Floor 10 Transporter hops up the ring to GAEA 08-08, and digit 3 in the arrival cube goes to Metis slot 67, METIS MOONBASE 00-06 on Floor 9 (docs/research/damocles-arrival-routes.md, "What the handlers do")',
    says: 'Walk into the transporters by their arrowed sides until you come out at the Metis moon base, 00.06. The step takes the first hop by walking and the rest by the digit key.',
    target: { body: METIS, cell: '00-06', floor: 9, island: METIS_MOONBASE }
  },
  washbasin: {
    cite: { section: 'step 4', solution: 'stf20' },
    id: '2.5',
    proves:
      'the WASHBASIN is NOVA TRIGGER 4, switches ON, and is dropped switched on',
    says: 'Ride on round the ring to Metis 00.06. Take the transporter, go outside, drop the Eagle and fly to 05.06; take the Eagle again, go in, walk to the table to open a secret door, go through, drop the transporter and take NOVA TRIGGER 4 (the washbasin); turn it on and drop it.',
    target: { body: METIS, cell: '05-06', island: METIS_MOONBASE }
  }
} as const satisfies Record<string, SolutionStep>;

const GAEA = 'GAEA';
const UR_CITY = 'UR CITY';
const CHALDEA = 'CHALDEA METROPOLIS';

/// Chapter 3: from NOVA TRIGGER 4 on Metis to buying the HI-FI on Gaea, after ST Format 20 steps
/// 5 and 6. The NOVABOMB and ICARUS are the next chapter's, from a start that has bought the HI-FI.
export const CHAPTER_3 = {
  buy: {
    cite: { section: 'step 6', solution: 'stf20' },
    id: '3.4',
    proves:
      "taking the HI-FI, MEGA TRADING's Offered Object, is a Purchase that debits its 40,000.00 Price (2,500.00 × Buy Rate 16) and leaves 14,000.00 (docs/research/damocles-trading-post-prices.md)",
    says: 'Then buy NOVA TRIGGER 3 (the HI-FI) at 05.06.',
    target: { body: GAEA, cell: '05-06', island: CHALDEA }
  },
  gold: {
    cite: { section: 'step 6', solution: 'stf20' },
    id: '3.2',
    proves:
      'the ring takes the player from Ur City to Chaldea slot 70, EAGLE NINE S E flies on Gaea, and the inventory head reads GOLD on Floor 10 of the BANK OF GAEA HQ',
    says: 'Go back through the transporter to Chaldea 08.08, then fly to 06.06 and take the gold bar from the basement.',
    target: { body: GAEA, cell: '06-06', floor: 10, island: CHALDEA }
  },
  sell: {
    cite: { section: 'step 6', solution: 'stf20' },
    id: '3.3',
    proves:
      'dropping the GOLD in the trading room of the Trading Post at Chaldea 04.06 is a Sale, which credits 45,000.00 (5,000.00 × Sell Rate 9) to the balance (docs/research/damocles-trading-post-prices.md)',
    says: 'Fly to 04.06 and sell the gold bar.',
    target: { body: GAEA, cell: '04-06', island: CHALDEA }
  },
  sideboard: {
    cite: { section: 'step 5', solution: 'stf20' },
    id: '3.1',
    proves:
      'walking north into the Transporter dropped in the back room steps down the ring, digit 0 reaches Ur City slot 64, and the SIDEBOARD is NOVA TRIGGER 1, switches ON and is dropped switched on',
    says: 'Walk into the transporters by their arrowed sides until you reach Ur City 07.01. Find NOVA TRIGGER 1 (the sideboard), take it, turn it on and drop it. The step takes the first hop by walking and the rest by the digit key.',
    target: { body: GAEA, cell: '07-01', island: UR_CITY }
  }
} as const satisfies Record<string, SolutionStep>;

/// The seam probe: ST Format 20's first leg flown the short way, across the wrap of Eris's
/// surface, as a player heading straight for Key West would.
export const CHAPTER_2_SEAM = {
  keyWest: {
    cite: { section: 'step 1; stf14 ¶5', solution: 'stf20' },
    id: '2s.1',
    proves:
      'after the shortest flight from Moorby, Key West’s NEWTON LTD RESEARCH is bound and drawn at its door',
    says: 'Fly from the Moorby School of Flying to Key West 07.07, the short way.',
    target: { body: ERIS, cell: '07-07', island: KEY_WEST }
  }
} as const satisfies Record<string, SolutionStep>;

const ICARUS = 'ICARUS';

/// Chapter 4: from Chaldea on Gaea to the destruction of ICARUS, after ST Format 20 steps 7 and 8,
/// from a start that has bought the HI-FI.
export const CHAPTER_4 = {
  detonate: {
    cite: { section: 'step 8', solution: 'stf20' },
    id: '4.3',
    proves:
      'with the NOVABOMB on ICARUS and the player in space, switching the HI-FI on sets all four NOVA TRIGGER bits ($7872 = $78), destroys ICARUS and arms the drift; the player lives, the State President’s message shows, and Lloyds’ 25,000,000.00 special reward plus the session’s reward is credited (docs/research/damocles-endgame.md)',
    says: 'Take off into space and switch NOVA TRIGGER 3 (the HI-FI) on.',
    target: { body: ICARUS }
  },
  icarus: {
    cite: { section: 'step 8', solution: 'stf20' },
    id: '4.2',
    proves:
      'EAGLE NINE S E launches from Gaea, crosses space by keys to ICARUS and lands there, and the NOVABOMB is dropped on ICARUS',
    says: 'Fly to ICARUS, land and leave the NOVABOMB there.',
    target: { body: ICARUS }
  },
  novabomb: {
    cite: { section: 'step 7', solution: 'stf20' },
    id: '4.1',
    proves:
      'EAGLE NINE S E flies from Chaldea to Ur City across Gaea, and the panel shows NOVABOMB at the head of the Carried Stack on Floor 10 of the building at Ur City 09-02',
    says: 'Fly to Ur City 09.02 and take the NOVABOMB from Floor 10.',
    target: { body: GAEA, cell: '09-02', floor: 10, island: UR_CITY }
  }
} as const satisfies Record<string, SolutionStep>;

const DAMOCLES = 'DAMOCLES';

/// Chapter 6: from MEGA TRADING on Gaea to DAMOCLES destroyed with the NOVABOMB on the comet
/// itself, after ST Format 14's closing paragraphs and ST Format 15's steps 10 and 14 to 16. Chapter 4 put the bomb on ICARUS.
export const CHAPTER_6 = {
  damocles: {
    cite: { section: '¶12; stf15 steps 14–15', solution: 'stf14' },
    id: '6.2',
    proves:
      'EAGLE NINE S E launches from Gaea, crosses space by keys to DAMOCLES while it moves along its waypoints, lands on the comet, and the NOVABOMB is dropped there',
    says: 'Leave the planet by spaceship and head straight for Damocles; land and leave the NOVABOMB on its surface.',
    target: { body: DAMOCLES }
  },
  detonate: {
    cite: { section: '¶12; stf15 step 16', solution: 'stf14' },
    id: '6.3',
    proves:
      'with the NOVABOMB on DAMOCLES and the player in space, switching the HI-FI on sets all four NOVA TRIGGER bits, destroys DAMOCLES without arming the drift, and fires $12: the State President’s message and the promised reward, with no Lloyds’ special reward; the player lives (docs/research/damocles-endgame.md)',
    says: 'Fly to a safe distance and switch all the detonators on: the last, NOVA TRIGGER 3 (the HI-FI).',
    target: { body: DAMOCLES }
  },
  novabomb: {
    cite: { section: '¶10; stf15 step 10', solution: 'stf14' },
    id: '6.1',
    proves:
      'EAGLE NINE S E flies from Chaldea to Ur City across Gaea, and the panel shows NOVABOMB at the head of the Carried Stack on Floor 10 of the building at Ur City 09-02',
    says: 'Go to Ur City 09.02 and take the NOVABOMB from the basement.',
    target: { body: GAEA, cell: '09-02', floor: 10, island: UR_CITY }
  }
} as const satisfies Record<string, SolutionStep>;
