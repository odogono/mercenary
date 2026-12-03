import type { SolutionStep } from '../core/ledger.ts';
import type { PendingChapter } from '../core/title.ts';

/// The published Mercenary III solution, step by step, in our own words. ACAR Part 1 (`acar1`)
/// gives the route; Part 2 (`acar2`) lists where each object lies; Guyart (`guyart`) fills in
/// what ACAR leaves out. The solutions' own text stays out of the repository.
///
/// Paragraphs count from ACAR Part 1's first, the introduction; Part 2 is cited by its list.
/// Chapter 1's actions are Part 1's; where the Eagle 9SE and its key lie, METIS MOONBASE 02-06,
/// is from Part 2's vehicle and vehicle-key lists.

const METIS = { body: 'METIS', cell: '02-06', island: 'METIS MOONBASE' };

export const CHAPTER_1 = {
  board: {
    cite: { section: '¶2', solution: 'acar1' },
    id: '1.3',
    proves: 'the player is aboard the Eagle 9SE',
    says: 'Board the Eagle 9SE, which stands behind the prison.',
    target: METIS
  },
  busPass: {
    cite: { section: '¶2', solution: 'acar1' },
    id: '1.1',
    proves:
      'the BUS PASS left the carried stack, and every other carried object stayed in it',
    says: 'At the start, drop the Bus Pass: the A–Z computer can do its job later.',
    target: METIS
  },
  key: {
    cite: { section: '¶2', solution: 'acar1' },
    id: '1.2',
    proves: 'the Eagle 9SE’s key is carried',
    says: 'Walk to the back of the prison and take the Eagle 9SE’s key.',
    target: METIS
  },
  takeOff: {
    cite: { section: '¶2', solution: 'acar1' },
    id: '1.4',
    proves: 'the Eagle 9SE has left the ground',
    says: 'Take off in the Eagle 9SE, to fly it on to Eris.',
    target: METIS
  }
} as const satisfies Record<string, SolutionStep>;

const ERIS = 'ERIS';

const step = (
  id: string,
  section: string,
  says: string,
  proves: string,
  target: SolutionStep['target'],
  solution = 'acar1'
): SolutionStep => ({
  cite: { section, solution },
  id,
  proves,
  says,
  ...(target === undefined ? {} : { target })
});

/// Bodies Dion currently offers, in admission order. Both `offers()` and `title.ts`'s prose
/// format this list so admitting a Body updates one place.
export const OFFERED_BODIES = [
  'METIS',
  'TOLOSA',
  'ERIS',
  'VESTA',
  'DAMOCLES',
  'CLOTHO',
  'GAEA'
] as const;

export const OFFERED_BODIES_LIST = `${OFFERED_BODIES.slice(0, -1).join(', ')} and ${OFFERED_BODIES.at(-1)}`;

const offers = (body: string): string =>
  `Dion offers no ${body}: its content holds only ${OFFERED_BODIES_LIST}`;

/// A chapter on ERIS that follows one on a Body Dion does not offer: it waits for that chapter's
/// state, or for a built start of its own.
const follows = (chapter: string, body: string): string =>
  `${chapter} comes first, on ${body}, which Dion does not offer, and no built start stands in for it yet`;

const CAPITAL = (cell: string, floor?: number): SolutionStep['target'] => ({
  body: ERIS,
  cell,
  ...(floor === undefined ? {} : { floor }),
  island: 'CAPITAL CITY'
});

/// Chapter 2: from METIS to ERIS, and the A–Z computer, the Red Beacon Locator and the
/// Powerglove there.
export const CHAPTER_2 = {
  azComputer: step(
    '2.2',
    '¶2',
    'Take the lift to the 9th floor and take the A–Z computer.',
    'the A TO Z COMPUTER is carried',
    CAPITAL('08-03', 9)
  ),
  beacon: step(
    '2.4',
    '¶2',
    'Take the lift to the basement, walk to the back of it and take the Red Beacon Locator.',
    'the RED BEACON LOCATOR is carried',
    CAPITAL('09-02', 10)
  ),
  capital: step(
    '2.1',
    '¶2',
    'Fly the Eagle to Eris and land at Capital City 08-03.',
    'the Eagle stands landed on Eris at 08-03',
    CAPITAL('08-03')
  ),
  powerglove: step(
    '2.6',
    '¶2',
    'Take the Powerglove, which lifts Transporters and some people.',
    'the POWERGLOVE is carried',
    { body: ERIS, cell: '03-04', island: 'SNOW ISLE' }
  ),
  snowIsle: step(
    '2.5',
    '¶2',
    'Go up to the ground floor and fly to Snow Isle 03-04.',
    'the Eagle stands landed on Snow Isle at 03-04',
    { body: ERIS, cell: '03-04', island: 'SNOW ISLE' }
  ),
  stores: step(
    '2.3',
    '¶2',
    'Fly to 09-02 and land.',
    'the Eagle stands landed at 09-02',
    CAPITAL('09-02')
  )
} as const satisfies Record<string, SolutionStep>;

const POLITBURO = {
  body: 'VESTA',
  cell: '05-04',
  island: 'POLITBURO CITY'
} as const;

/// Chapter 3: the election on VESTA. ACAR's one sentence is three steps here: the flight, the
/// receptionist and what she asks.
export const CHAPTER_3 = {
  fly: step(
    '3.1',
    '¶2',
    'Fly to Vesta 05-04.',
    'the Eagle stands landed on VESTA at 05-04, outside the ELECTION REGISTRAR',
    POLITBURO
  ),
  receptionist: step(
    '3.2',
    '¶2',
    'Go to reception.',
    'the receptionist asks a prospective candidate to pick up and use the CANDIDATE’S LOG',
    { ...POLITBURO, floor: 1 }
  ),
  register: step(
    '3.3',
    '¶2',
    'Do as the receptionist says.',
    'the player is registered as a candidate for the election',
    { ...POLITBURO, floor: 1 }
  )
} as const satisfies Record<string, SolutionStep>;

/// Chapter 4: DAMOCLES, the flashing light and the Pulvin ore.
export const CHAPTER_4 = {
  light: step(
    '4.1',
    '¶2',
    'Fly to Damocles, find the flashing light and land beside it.',
    'the Eagle stands landed beside the light on Damocles',
    { body: 'DAMOCLES' }
  ),
  ore: step(
    '4.2',
    '¶2',
    'Take the Pulvin ore; PC Bil leaves the election.',
    'the PULVIN ORE is carried and PC Bil stands no longer',
    { body: 'DAMOCLES' }
  )
} as const satisfies Record<string, SolutionStep>;

/// Chapter 5: back to ERIS for the Pulvin ore rights and Explosive 3 at MINERAL TRADING.
export const CHAPTER_5 = {
  explosive: step(
    '5.1',
    'explosives',
    'Take Explosive 3 at Eris Capital 15-15.',
    'EXPLOSIVE 3 is carried',
    { body: ERIS, cell: '15-15', island: 'CAPITAL CITY' },
    'acar2'
  )
} as const satisfies Record<string, SolutionStep>;

/// Chapter 6: CLOTHO NEW TOWN, PCB POWERGEN and Explosive 4.
export const CHAPTER_6 = {
  explosive: step(
    '6.1',
    'explosives',
    'Take Explosive 4 at Clotho New Town 01-01.',
    'EXPLOSIVE 4 is carried',
    { body: 'CLOTHO', cell: '01-01', island: 'NEW TOWN' },
    'acar2'
  )
} as const satisfies Record<string, SolutionStep>;

/// Chapter 7: GAEA CHALDEA METROPOLIS, PYROTECH SUPPLIES 1 and 2, and Explosives 5 and 6.
export const CHAPTER_7 = {
  explosive5: step(
    '7.1',
    'explosives',
    'Take Explosive 5 at Gaea Chaldea Met 03-11.',
    'EXPLOSIVE 5 is carried',
    { body: 'GAEA', cell: '03-11', island: 'CHALDEA MET' },
    'acar2'
  ),
  explosive6: step(
    '7.2',
    'explosives',
    'Take Explosive 6 at Gaea Chaldea Met 11-03.',
    'EXPLOSIVE 6 is carried',
    { body: 'GAEA', cell: '11-03', island: 'CHALDEA MET' },
    'acar2'
  )
} as const satisfies Record<string, SolutionStep>;

/// Every chapter after Chapter 7: each starts on a Body Dion does not offer yet, or follows
/// one that does.
export const PENDING: readonly PendingChapter[] = [
  {
    id: 'chapter-8',
    missing: offers('DION'),
    steps: [
      step(
        '8.1',
        'explosives',
        'Take Explosive 1 at Dion Birmingham 09-14.',
        'EXPLOSIVE 1 is carried',
        { body: 'DION', cell: '09-14', island: 'BIRMINGHAM' },
        'acar2'
      ),
      step(
        '8.2',
        'explosives',
        'Take Explosive 2 at Dion North 05-02.',
        'EXPLOSIVE 2 is carried',
        { body: 'DION', cell: '05-02', island: 'DION NORTH' },
        'acar2'
      ),
      step(
        '8.3',
        '¶4',
        'Buy the trophy at Dion North 02-05.',
        'the JULES TROPHY is carried',
        { body: 'DION', cell: '02-05', island: 'DION NORTH' }
      )
    ],
    title: 'Dion: the last two explosives and the trophy'
  },
  {
    id: 'chapter-9',
    missing: follows('Chapter 8', 'DION'),
    steps: [
      step(
        '9.1',
        '¶4',
        'Fly to Eris Capital 14-05 and take the timed detonator.',
        'the TIMED DETONATOR is carried',
        { body: ERIS, cell: '14-05', island: 'CAPITAL CITY' }
      )
    ],
    title: 'Eris: the timed detonator'
  },
  {
    id: 'chapter-10',
    missing: offers('DION'),
    steps: [
      step(
        '10.1',
        '¶4',
        'Fly back to Dion North and blow up two of the mine sites.',
        'two mine sites are destroyed',
        { body: 'DION', island: 'DION NORTH' }
      ),
      step(
        '10.2',
        '¶4',
        'After the second, fly off the planet: Bil’s forces come after you.',
        'the Eagle is in space with Bil’s forces left behind',
        { body: 'DION' }
      ),
      step(
        '10.3',
        '¶4',
        'Fly back to Dion North and blow up another mine site; repeat until all six are destroyed.',
        'all six mine sites are destroyed',
        { body: 'DION', island: 'DION NORTH' }
      ),
      step('10.4', '¶5', 'The game is won.', 'the session shows the game won', {
        body: 'DION'
      }),
      step(
        '10.5',
        'Blow it up',
        'The six explosives and the detonator put an end to Bil’s mining.',
        'the ending that destroys Bil’s mining is the one shown',
        undefined,
        'guyart'
      )
    ],
    title: 'Dion North: the six mine sites'
  }
];
