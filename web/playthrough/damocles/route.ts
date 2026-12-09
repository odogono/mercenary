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

/// The research note the losing Damocles Endings are decoded in: no published solution describes
/// them, so they are played as an Evidence Playthrough (#1048).
const ENDGAME = 'damocles-endgame.md';
const DION = 'DION';

/// The losing Damocles Endings and the deaths a carried NOVABOMB brings, one Playthrough Chapter
/// each, from Chapter 4's start. A chapter's lead-up reuses Chapter 4's solution steps where it
/// shares them; its last step is the ending itself, cited to the endgame note.
export const ENDINGS = {
  carriedInSpace: {
    cite: { note: ENDGAME, section: 'Live runs for #626' },
    id: '9.7',
    proves:
      'with the NOVABOMB carried and the player in space, switching the HI-FI on destroys no Body and kills the player, with OOPS! - YOU’VE BLOWN YOURSELF UP (system string $22)',
    says: 'Carry the NOVABOMB into space and switch the last NOVA TRIGGER on.'
  },
  carriedOnBody: {
    cite: { note: ENDGAME, section: 'Live runs for #626; Answers, item 2' },
    id: '9.6',
    proves:
      'with the NOVABOMB carried and the player on GAEA, switching the HI-FI on destroys GAEA, the player’s Body, and kills the player, with YOU WERE TOO CLOSE - YOU’VE BEEN BLOWN UP (system string $23)',
    says: 'Carry the NOVABOMB and switch the last NOVA TRIGGER on while standing on a Body.',
    target: { body: GAEA }
  },
  clockAccepted: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 4; The endings, $0F'
    },
    id: '9.2',
    proves:
      'with the offer accepted and the player off ERIS, the impact clock reaching zero destroys DAMOCLES and ERIS and fires $0F’s accepted text, the reward money still on offer, with no change to the balance',
    says: 'Let the impact clock run out with the offer accepted, away from ERIS.',
    target: { body: GAEA }
  },
  clockRefused: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 4; The endings, $0F'
    },
    id: '9.3',
    proves:
      'with the offer refused and the player off ERIS, the impact clock reaching zero destroys DAMOCLES and ERIS and fires $0F’s refusal text, with no change to the balance',
    says: 'Let the impact clock run out with the offer refused, away from ERIS.',
    target: { body: GAEA }
  },
  gaea: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 3; The endings, $0E'
    },
    id: '9.5',
    proves:
      'with the NOVABOMB still in Ur City and the player in space, switching the HI-FI on destroys GAEA alone and fires $0E: a major disaster, and the police looking for a mercenary seen at HANTZEN HOUSE',
    says: 'Switch the last NOVA TRIGGER on before the NOVABOMB has been moved.',
    target: { body: GAEA }
  },
  onEris: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 3; The endings, $13'
    },
    id: '9.4',
    proves:
      'EAGLE NINE S E crosses space to ERIS and lands, the NOVABOMB is dropped there, and switching the HI-FI on from space destroys ERIS alone and fires $13: the mission misunderstood; the player lives',
    says: 'Land the NOVABOMB on ERIS, then switch the last NOVA TRIGGER on from space.',
    target: { body: ERIS }
  },
  tooLate: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 3; The endings, $11'
    },
    id: '9.1',
    proves:
      'with less than 5,990 s left, switching the HI-FI on from space with the NOVABOMB on ICARUS destroys ICARUS without arming the drift and fires $11’s accepted text, too late, with no reward credited',
    says: 'Destroy ICARUS as in Chapter 4, but with under 5,990 s left on the impact clock.',
    target: { body: ICARUS }
  },
  unravelling: {
    cite: {
      note: ENDGAME,
      section:
        'What was found, items 3 and 6; The endings, $01 and $1A; Live runs for #626'
    },
    id: '9.8',
    proves:
      'with the AUTHORS COMPUTER still in Authors House, switching the HI-FI on from space with the NOVABOMB on DION destroys DION and the computer with it, which fires $01, the unravelling: every other Body is destroyed in turn from DAMOCLES down to DIALIS, and the 30th destruction fires $1A while the player lives in space, its ARE YOU STILL HERE! following',
    says: 'Land the NOVABOMB on DION, switch the last NOVA TRIGGER on from space, then wait in space.',
    target: { body: DION }
  }
} as const satisfies Record<string, SolutionStep>;

/// Authors House's cell on DION, as the Cell Readout prints it.
const AUTHORS_HOUSE_CELL = '14-13';
const CHAIR_RUN = "Boarding the AUTHOR'S CHAIR, for #1047";

/// The AUTHORS COMPUTER endings (#1049), an Evidence Playthrough: no published solution sends the
/// player to Authors House, so each step cites the endgame note. Both chapters share 7.1 and 7.2;
/// the value set before `*` picks the Body destroyed.
export const AUTHORS_COMPUTER = {
  damocles: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 3; The endings, $12; Live runs for #626'
    },
    id: '7.3b',
    proves:
      'option 4 at value 29, then *, destroys DAMOCLES alone with no drift armed and fires $12: the State President’s promised reward, with no Lloyds’ special reward',
    says: 'Choose option 4, set it to 29 and press *.',
    target: { body: DION, cell: AUTHORS_HOUSE_CELL }
  },
  icarus: {
    cite: {
      note: ENDGAME,
      section: 'What was found, item 3; The endings, $10; Live runs for #626'
    },
    id: '7.3',
    proves:
      'option 4 at value 1, then *, destroys ICARUS with more than 5,990 s left, arms the drift and fires $10: Lloyds’ special reward, then the State President’s promised reward',
    says: 'Choose option 4, set it to 1 and press *.',
    target: { body: DION, cell: AUTHORS_HOUSE_CELL }
  },
  open: {
    cite: { note: ENDGAME, section: `${CHAIR_RUN}; Live runs for #626` },
    id: '7.2',
    proves:
      'at the west wall the AUTHORS COMPUTER can be taken, firing its pickup script (trigger 11), the AUTHOR’S CHAIR boarded with it carried, and, once that script is over, the computer opened from the seat with the $2A warning',
    says: 'Take the AUTHORS COMPUTER, sit on the AUTHOR’S CHAIR and open the computer.',
    target: { body: DION, cell: AUTHORS_HOUSE_CELL }
  },
  westWall: {
    cite: { note: ENDGAME, section: CHAIR_RUN },
    id: '7.1',
    proves:
      'walking east from outside Authors House reaches its west wall in outdoor region 27, from which the chair, the computer and the desk are in reach, with no key',
    says: 'Walk east into Authors House’s west wall.',
    target: { body: DION, cell: AUTHORS_HOUSE_CELL }
  }
} as const satisfies Record<string, SolutionStep>;

/// The BOOK endings (#1050), an Evidence Playthrough: neither ST Format solution names the BOOK or
/// the MAGIC CRYSTAL, so each step cites the endgame note. Reading a BOOK page with the crystal
/// carried grants that page's wish and takes the crystal, so each wish is its own chapter.
const BOOK_ITEM = 'What was found, item 2';
export const BOOK = {
  book: {
    cite: {
      note: 'damocles-trading-post-prices.md',
      section: 'What a post offers'
    },
    id: '8.2',
    proves:
      'the BOOK, WISHFUL THINKING OF A MERCENARY, is the Offered Object of the Trading Post at Eris surface cell 13,15, and taking it buys it for its Price, 16,000.00, with no key',
    says: 'Buy the BOOK at the Trading Post at Eris 13,15.',
    target: { body: 'ERIS' }
  },
  crystal: {
    cite: { note: ENDGAME, section: BOOK_ITEM },
    id: '8.1',
    proves:
      'EAGLE NINE S E launches from Gaea, crosses space to MIDAS and lands at THE MIDAS PROJECT’s copy at Body Coordinates 2364,376, where the MAGIC CRYSTAL can be taken, with no key',
    says: 'Fly to MIDAS and take the MAGIC CRYSTAL.',
    target: { body: 'MIDAS' }
  },
  miracle: {
    cite: { note: ENDGAME, section: `${BOOK_ITEM}; The endings, $19` },
    id: '8.5',
    proves:
      'with the MAGIC CRYSTAL carried, reading page 8, MERCENARY III NOW, fires $19, WE SAID WE’D GRANT YOU A WISH - NOT A MIRACLE, with no grant line, and the crystal is taken as for every page; nothing is credited and no Body falls',
    says: 'Read page 8, MERCENARY III NOW.',
    target: { body: 'ERIS' }
  },
  sale: {
    cite: {
      note: 'damocles-trading-post-prices.md',
      section: 'Sale, Purchase and the trading-room door'
    },
    id: '8.0',
    proves:
      'in MEGA TRADING’s trading room, with the HI-FI just bought and so still the Last Offered Object, dropping it is a Sale that credits its whole Price, 40,000.00 (2,500.00 × Buy Rate 16), enough for the BOOK’s',
    says: 'Sell the HI-FI back at MEGA TRADING, to pay for the BOOK.',
    target: { body: 'GAEA', cell: '05-06', island: 'CHALDEA METROPOLIS' }
  },
  saveBoth: {
    cite: { note: ENDGAME, section: `${BOOK_ITEM}; The endings, $3C` },
    id: '8.3',
    proves:
      'with the MAGIC CRYSTAL carried, reading page 5, SAVE BOTH ERIS AND DAMOCLES, arms the drift and fires $3C: GRANT YOUR WISH, Lloyds’ lines and its 25,000,000.00 special reward, then the State President’s promised reward; the crystal is taken and no Body falls',
    says: 'Read page 5, SAVE BOTH ERIS AND DAMOCLES.',
    target: { body: 'ERIS' }
  },
  saveEris: {
    cite: { note: ENDGAME, section: `${BOOK_ITEM}; The endings, $17` },
    id: '8.4',
    proves:
      'from a fresh start with the MAGIC CRYSTAL carried, reading page 3, SAVE ERIS FROM DAMOCLES, destroys DAMOCLES alone and fires $17: GRANT YOUR WISH, then the State President’s message and promised reward; the crystal is taken',
    says: 'From a fresh start, read page 3, SAVE ERIS FROM DAMOCLES.',
    target: { body: 'ERIS' }
  },
  toEris: {
    cite: {
      note: 'damocles-space-flight.md',
      section:
        'Range, nearest Body and arrival; Landing; and damocles-trading-post-prices.md, What a post offers (ERIS $FD)'
    },
    id: '8.1b',
    proves:
      'with EAGLE NINE S E carried out of THE MIDAS PROJECT’s copy, dropped and boarded at its door, the craft launches, crosses space to ERIS and lands at the door of the Trading Post at Eris surface cell 13,15, with the MAGIC CRYSTAL carried',
    says: 'Fly the MAGIC CRYSTAL back to ERIS, to the Trading Post that sells the BOOK. This itinerary, MIDAS then the post, is the one chosen for this playthrough: no published solution gives one.',
    target: { body: 'ERIS' }
  }
} as const satisfies Record<string, SolutionStep>;

/// The stacked EXPLOSIVEs (#1112), an Evidence Playthrough after docs/research/damocles-endgame.md,
/// "The TIMED DETONATOR decoded": an armed EXPLOSIVE going off at charge 9 destroys its Body when
/// its blast also clears seven other EXPLOSIVEs. No published solution names the route.
const DETONATOR_NOTE = 'The TIMED DETONATOR decoded';
export const EXPLOSIVES = {
  detonate: {
    cite: {
      note: ENDGAME,
      section: `${DETONATOR_NOTE}; What was found, items 3 and 5; The endings, $10`
    },
    id: '8.6c',
    proves:
      'with the player in space, the armed EXPLOSIVE goes off on ICARUS among seven others, which destroys ICARUS with more than 5,990 s left, arms the drift and fires $10: Lloyds’ special reward, then the State President’s promised reward; the player lives',
    says: 'Take off into space and wait for the fuse.',
    target: { body: ICARUS }
  },
  icarus: {
    cite: {
      note: 'damocles-space-flight.md',
      section: 'Range, nearest Body and arrival; Landing'
    },
    id: '8.6',
    proves:
      'EAGLE NINE S E, parked outside MEGA TRADING, is boarded with its key carried, launches from Gaea, crosses space by keys to ICARUS and lands there, with the TIMED DETONATOR and eight EXPLOSIVEs carried',
    says: 'Fly the EXPLOSIVEs and the TIMED DETONATOR to ICARUS and land.',
    target: { body: ICARUS }
  },
  stack: {
    cite: { note: ENDGAME, section: `${DETONATOR_NOTE}; Live runs for #649` },
    id: '8.6b',
    proves:
      'seven EXPLOSIVEs are dropped round the Eagle, 500 units out and 300 apart, since a third on a pair is refused with NO ROOM; the TIMED DETONATOR opens on its panel, takes charge 9 and a fuse, arms the eighth EXPLOSIVE from the head with `*`, and the armed EXPLOSIVE is dropped next to them, all inside the blast’s reach; with no air and no room for a suit among ten carried objects, each Drop starts the ten seconds again and the walk back to the Eagle is 500 units, so the player lives',
    says: 'Lay eight EXPLOSIVEs close together, set the TIMED DETONATOR to charge 9, arm the last and drop it beside the others.',
    target: { body: ICARUS }
  }
} as const satisfies Record<string, SolutionStep>;

/// The same stacked EXPLOSIVEs with DAMOCLES as the target (#1119): the endgame note's "one more
/// way into `$12`". The comet moves along its waypoints, so the crossing re-aims at it, as Chapter 6's.
export const EXPLOSIVES_DAMOCLES = {
  damocles: {
    cite: {
      note: 'damocles-space-flight.md',
      section: 'Range, nearest Body and arrival; Landing'
    },
    id: '8.7',
    proves:
      'EAGLE NINE S E, parked outside MEGA TRADING, is boarded with its key carried, launches from Gaea, crosses space by keys to DAMOCLES while it moves and lands on the comet, with the TIMED DETONATOR and eight EXPLOSIVEs carried',
    says: 'Fly the EXPLOSIVEs and the TIMED DETONATOR to DAMOCLES and land on it.',
    target: { body: DAMOCLES }
  },
  detonate: {
    cite: {
      note: ENDGAME,
      section: `${DETONATOR_NOTE}; What was found, items 3 and 5; The endings, $12`
    },
    id: '8.7c',
    proves:
      'with the player in space, the armed EXPLOSIVE goes off on DAMOCLES among seven others, which destroys DAMOCLES alone without arming the drift and fires $12: the State President’s message and the promised reward, with no Lloyds’ special reward; the player lives',
    says: 'Take off into space and wait for the fuse.',
    target: { body: DAMOCLES }
  },
  stack: {
    ...EXPLOSIVES.stack,
    id: '8.7b',
    target: { body: DAMOCLES }
  }
} as const satisfies Record<string, SolutionStep>;

const DEVICES_NOTE = 'damocles-devices-and-sights.md';
const SPACEPORT = { body: ERIS, cell: '07-08', island: CAPITAL } as const;

/// The remaining Open-table devices and SIGHTS, an Evidence Playthrough (#1213): each carried
/// outside Capital Spaceport, with the NOVABOMB left on ERIS nearby.
export const DEVICES = {
  aToZ: {
    cite: { note: DEVICES_NOTE, section: 'What was found, item 3' },
    id: '10.3',
    proves:
      'the A TO Z COMPUTER opens on the centre box and, once it has scrolled in, reads CAPITAL / SPACEPORT for the cell; its +, - and * keys change nothing',
    says: 'Open the A TO Z COMPUTER at Capital Spaceport and read where you are.',
    target: SPACEPORT
  },
  geigerCounter: {
    cite: { note: DEVICES_NOTE, section: 'What was found, item 2' },
    id: '10.2',
    proves:
      'switched on while carried on ERIS with the NOVABOMB placed there, the GEIGER COUNTER sets a Geiger rate and clicks; switched off, the rate is 0',
    says: 'Switch the GEIGER COUNTER on near the NOVABOMB, listen, and switch it off.',
    target: SPACEPORT
  },
  ghettoblaster: {
    cite: { note: DEVICES_NOTE, section: 'What was found, item 1' },
    id: '10.1',
    proves:
      'switched on while carried, the GHETTOBLASTER plays; dropped, it stops with its switch left on; taken again, it plays at once; switched off, it stops',
    says: 'Switch the GHETTOBLASTER on, put it down, pick it up again and switch it off.',
    target: SPACEPORT
  },
  sights: {
    cite: { note: DEVICES_NOTE, section: 'What was found, item 4' },
    id: '10.4',
    proves:
      'carried, SIGHTS draws its crosshair over the view; dropped, the crosshair is gone; taken again, it is back',
    says: 'Carry SIGHTS, put them down and pick them up again.',
    target: SPACEPORT
  }
} as const satisfies Record<string, SolutionStep>;

const TRIGGERS_NOTE = 'damocles-location-triggers.md';
const TRIGGER_TABLES = { note: TRIGGERS_NOTE, section: 'The tables' } as const;
const TRIGGER_SCRIPTS = {
  note: TRIGGERS_NOTE,
  section: 'The scripts'
} as const;
const OPENING_ARRIVAL = {
  note: 'damocles-opening-arrival.md',
  section: 'What was found; script070110; The sequence'
} as const;
const OPENING_ARRIVAL_SKIP = {
  note: '../adr/0099-keep-damocles-arrival-outside-save-state.md',
  section: 'Consequences'
} as const;

/// The twelve Location Triggers #1207 ported, an Evidence Playthrough (#1212): each walked into
/// from outside its building, up its lift where the entry names a Floor, from a built start on
/// its Body.
export const LOCATION_TRIGGERS = {
  answeringMachine: {
    cite: TRIGGER_TABLES,
    id: '11.6',
    proves:
      'riding NOVAGEN OFFICE’s lift to Floor 1 and walking into region 4 fires $0C: the answering machine’s line, once',
    says: 'Ride up to Floor 1 of NOVAGEN OFFICE and walk west through the door.',
    target: { body: DION, cell: '02-11', floor: 1 }
  },
  arrivalHome: {
    cite: TRIGGER_TABLES,
    id: '11.5',
    proves:
      'walking in at NOVAGEN OFFICE’s door, Floor 0, fires $09: the arrival-home line',
    says: 'Walk into NOVAGEN OFFICE on Birmingham Island, DION.',
    target: { body: DION, cell: '02-11', floor: 0 }
  },
  bankAlarm: {
    cite: TRIGGER_TABLES,
    id: '11.1',
    proves:
      'riding LAWSON BANK HQ’s lift to Floor 10 and walking into region 6, the vault, fires $08: the bank-alarm rebuke, two lines',
    says: 'Ride LAWSON BANK HQ’s lift to the basement and walk into the vault.',
    target: { body: ERIS, cell: '15-12', floor: 10, island: CAPITAL }
  },
  casinoAccepted: {
    cite: TRIGGER_SCRIPTS,
    id: '11.13',
    proves:
      'walking into UNCLES CASINO fires $3F: the welcome and the double-or-quits question; Y takes the bet, and the balance is either doubled (the win line) or zeroed (the loss line)',
    says: 'Walk into UNCLES CASINO on BACCHUS and answer Y to the bet.',
    target: { body: 'BACCHUS', cell: '01-03', floor: 0 }
  },
  casinoDeclined: {
    cite: TRIGGER_SCRIPTS,
    id: '11.14',
    proves:
      'walking into UNCLES CASINO fires $3F; N declines with one line, and the balance is unchanged',
    says: 'Walk into UNCLES CASINO on BACCHUS and answer N to the bet.',
    target: { body: 'BACCHUS', cell: '01-03', floor: 0 }
  },
  courtReparations: {
    cite: TRIGGER_TABLES,
    id: '11.9',
    proves:
      'riding DOOBERRYS SOLICITORS’ lift to Floor 8 and walking out into region 3 fires $1E: the court’s reparations, four lines, and the balance is set to zero',
    says: 'Ride DOOBERRYS SOLICITORS’ lift on METIS to Floor 8 and walk out.',
    target: { body: METIS, cell: '00-06', floor: 8 }
  },
  estateAgent: {
    cite: TRIGGER_TABLES,
    id: '11.8',
    proves:
      'riding ESTATE AGENTS’ lift in Chaldea to Floor 1 and walking out into region 3 fires $1F: the unasked-for sale, four lines, and the balance is set to zero',
    says: 'Ride ESTATE AGENTS’ lift on GAEA to Floor 1 and walk out.',
    target: { body: GAEA, cell: '06-08', floor: 1 }
  },
  gumGift: {
    cite: TRIGGER_TABLES,
    id: '11.7',
    proves:
      'walking into the GUM STORE on VESTA fires $07: the store’s gift, three lines, and 10,000.00 added to the balance',
    says: 'Walk into the GUM STORE in Politburo City, VESTA.',
    target: { body: 'VESTA', cell: '03-07', floor: 0 }
  },
  lotteryNoTicket: {
    cite: TRIGGER_SCRIPTS,
    id: '11.11',
    proves:
      'walking into IDI PALACE OF FUN without the LOTTERY TICKET fires $0D: the draw line, then the no-ticket line, and the balance is unchanged',
    says: 'Walk into IDI PALACE OF FUN on CYCLOPES with no LOTTERY TICKET.',
    target: { body: 'CYCLOPES', cell: '02-02', floor: 0 }
  },
  lotteryTicket: {
    cite: TRIGGER_SCRIPTS,
    id: '11.12',
    proves:
      'walking into IDI PALACE OF FUN carrying the LOTTERY TICKET fires $0D: the draw line, then one of the first prize (1,000,000.00 added), the second prize (1,000.00 added) or the winning number (nothing added)',
    says: 'Walk into IDI PALACE OF FUN on CYCLOPES carrying the LOTTERY TICKET.',
    target: { body: 'CYCLOPES', cell: '02-02', floor: 0 }
  },
  postOffice: {
    cite: TRIGGER_TABLES,
    id: '11.2',
    proves:
      'riding ERIS POST OFFICE HQ’s lift to Floor 1 and walking out into region 3 fires $1C: the post office has moved, three lines',
    says: 'Ride ERIS POST OFFICE HQ’s lift to Floor 1 and walk out.',
    target: { body: ERIS, cell: '12-14', floor: 1, island: CAPITAL }
  },
  prison: {
    cite: TRIGGER_TABLES,
    id: '11.10',
    proves:
      'walking into TIMEWARP PRISON on METIS fires $3D: the prison sentence, four lines',
    says: 'Walk into TIMEWARP PRISON on METIS.',
    target: { body: METIS, cell: '02-06', floor: 0 }
  },
  securityWarning: {
    cite: TRIGGER_TABLES,
    id: '11.4',
    proves:
      'walking in at AUTHORS HOUSE’s door on DION fires $0A: the security system’s warning, two lines',
    says: 'Walk into AUTHORS HOUSE on Birmingham Island, DION.',
    target: { body: DION, cell: AUTHORS_HOUSE_CELL, floor: 0 }
  },
  taxCollector: {
    cite: TRIGGER_TABLES,
    id: '11.3',
    proves:
      'riding EXCHEQUER DISTRICT A’s lift to Floor 1 and walking out into region 3 fires $1D: the tax collector, four lines, and the balance is set to zero',
    says: 'Ride EXCHEQUER DISTRICT A’s lift to Floor 1 and walk out.',
    target: { body: ERIS, cell: '01-01', floor: 1, island: CAPITAL }
  }
} as const satisfies Record<string, SolutionStep>;

/// Damocles’s recovered Arrival sequence and `script070110` briefing (#1216, ADR 0099):
/// watching the full sequence and skipping via Space or the Skip control both land on the exact
/// `02-47-28` Capital Spaceport handover state.
export const ARRIVAL = {
  skip: {
    cite: OPENING_ARRIVAL_SKIP,
    id: '12.2',
    proves:
      'explicit New Game replays the Arrival, Space and the page-chrome Skip control both land on the identical 02-47-28 Capital Spaceport handover snapshot, and reloading with Session Resume bypasses the Arrival',
    says: 'Start a fresh New Game and skip the Arrival with Space and the Skip button, then reload to confirm Session Resume bypasses it.',
    target: { body: ERIS, cell: '07-08', floor: 0, island: CAPITAL }
  },
  watch: {
    cite: OPENING_ARRIVAL,
    id: '12.1',
    proves:
      'a fresh New Game plays the recovered descent, space sweep, Eris approach and landing with all 15 script070110 messages in order and hands over on foot at Capital Spaceport at 02-47-28',
    says: 'Watch the recovered Arrival from New Game through all 15 script070110 messages to the 02-47-28 Capital Spaceport handover.',
    target: { body: ERIS, cell: '07-08', floor: 0, island: CAPITAL }
  }
} as const satisfies Record<string, SolutionStep>;

const HAZARDS_NOTE = 'damocles-environmental-hazards.md';
const EVALUATOR = {
  note: HAZARDS_NOTE,
  section:
    'Hazard evaluator (`$0543FA`), its four callers, and protective items'
} as const;
const COUNTDOWN = {
  note: HAZARDS_NOTE,
  section:
    'Survival countdown, indoor/aboard shielding, and Death State (`$050F0E`)'
} as const;
/// Where the arrival Poses stand: ICARUS's TAKOUSHI BASE, BACCHUS's Transporter.
const ICARUS_POSE = { body: ICARUS, cell: '02-01' } as const;
const BACCHUS_POSE = { body: 'BACCHUS', cell: '02-08' } as const;

/// Damocles's Environmental Hazards (#1214), an Evidence Playthrough (#1215): no air, too hot,
/// too cold and too high a pressure, each played from a built start on a Body that has it, with
/// and without the protective objects that counter it.
export const HAZARDS = {
  acme: {
    cite: EVALUATOR,
    id: '13.9',
    proves:
      'on foot on ICARUS carrying only the ACME UNIVERSAL, no warning is raised and no alarm sounds for fifteen seconds; the T gauge stands at the reading, clamped to 48, and P at 0; dropping it runs the evaluator, which raises NO AIR and sounds the alarm',
    says: 'Stand on ICARUS carrying the ACME UNIVERSAL, then put it down.',
    target: ICARUS_POSE
  },
  coldSuit: {
    cite: {
      note: HAZARDS_NOTE,
      section:
        'Original Atari ST bug at `$054434` / `$05443A` (cold-protection infinite loop)'
    },
    id: '13.10',
    proves:
      'on foot on BACCHUS carrying THERMAL UNDIES, no warning is raised and no alarm sounds for fifteen seconds: the port passes the cold test where the ST loops for ever',
    says: 'Stand on BACCHUS carrying THERMAL UNDIES.',
    target: BACCHUS_POSE
  },
  escape: {
    cite: {
      note: HAZARDS_NOTE,
      section: 'High-pressure emergency escape (`$05581C`)'
    },
    id: '13.13',
    proves:
      'aboard EAGLE NINE S E over TRITON, diving some 30 degrees below level until the pressure passes 64 presents PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED and lifts the craft back into space, still aboard',
    says: 'Fly EAGLE NINE S E down into TRITON until the emergency escape lifts it out.',
    target: { body: 'TRITON' }
  },
  fried: {
    cite: COUNTDOWN,
    id: '13.4',
    proves:
      'ten seconds after TOO HOT!, YOU’VE BEEN FRIED shows and the player is in the Damocles Death State: the screen fades to dead and YOU’RE A BIT DEAD follows',
    says: 'Wait out the ten seconds.',
    target: { body: ICARUS }
  },
  frozen: {
    cite: COUNTDOWN,
    id: '13.6',
    proves:
      'ten seconds after TOO COLD!, YOU’VE BEEN FROZEN shows and the player is in the Damocles Death State: the screen fades to dead and YOU’RE A BIT DEAD follows',
    says: 'Wait out the ten seconds.',
    target: { body: 'BACCHUS' }
  },
  heldIndoors: {
    cite: COUNTDOWN,
    id: '13.11',
    proves:
      'on METIS, walking out of NIXON INTR COURT raises NO AIR and sounds the alarm; walking back in holds the countdown, armed, and silences it, and the player lives on indoors for fifteen seconds',
    says: 'Walk out of NIXON INTR COURT on METIS, and straight back in.',
    target: { body: METIS, cell: '05-06' }
  },
  noAir: {
    cite: EVALUATOR,
    id: '13.1',
    proves:
      'on foot on ICARUS carrying nothing, NO AIR! is the warning and the alarm sounds: the P gauge reads 0 and the T gauge steps to the reading, 64 by day or 39 by night, clamped to 48',
    says: 'Stand on ICARUS carrying nothing.',
    target: ICARUS_POSE
  },
  outAgain: {
    cite: COUNTDOWN,
    id: '13.12',
    proves:
      'walking out of NIXON INTR COURT again sounds the alarm again with a fresh ten seconds, and walking back in holds it again',
    says: 'Walk out again, and back in.',
    target: { body: METIS, cell: '05-06' }
  },
  pressureSuit: {
    cite: EVALUATOR,
    id: '13.3',
    proves:
      'on foot on ICARUS carrying only a PRESSURE SUIT, NO AIR is countered and TOO HOT! is the warning instead, and the alarm sounds',
    says: 'Stand on ICARUS carrying a PRESSURE SUIT.',
    target: ICARUS_POSE
  },
  suffocated: {
    cite: COUNTDOWN,
    id: '13.2',
    proves:
      'ten seconds after NO AIR!, YOU’VE BEEN SUFFOCATED shows and the player is in the Damocles Death State: the screen fades to dead, the readings are 0 and 0 while the gauges keep the rows they had, and YOU’RE A BIT DEAD follows',
    says: 'Wait out the ten seconds.',
    target: { body: ICARUS }
  },
  suits: {
    cite: EVALUATOR,
    id: '13.7',
    proves:
      'on foot on ICARUS carrying a PRESSURE SUIT and the HEAT RESIST SUIT, no warning is raised and no alarm sounds for fifteen seconds; dropping the HEAT RESIST SUIT runs the evaluator, which raises TOO HOT! and sounds the alarm',
    says: 'Stand on ICARUS carrying a PRESSURE SUIT and the HEAT RESIST SUIT, then put the HEAT RESIST SUIT down.',
    target: ICARUS_POSE
  },
  tooCold: {
    cite: EVALUATOR,
    id: '13.5',
    proves:
      'on foot on BACCHUS carrying nothing, where the pressure, 11, is above NO AIR’s 10, TOO COLD! is the warning and the alarm sounds',
    says: 'Stand on BACCHUS carrying nothing.',
    target: BACCHUS_POSE
  }
} as const satisfies Record<string, SolutionStep>;
