/// Map Damocles's original triggers to Talk Scripts and turn World Events
/// into the names used by those scripts.
import type { MappedTalkScript } from '../../talk/host.ts';
import computers from './computers.talk' with { type: 'text' };
import endings from './endings.talk' with { type: 'text' };
import landings from './landings.talk' with { type: 'text' };
import locations from './locations.talk' with { type: 'text' };
import pickups from './pickups.talk' with { type: 'text' };
import stateOffice from './stateOffice.talk' with { type: 'text' };

const pickupNames: ReadonlyMap<string, string> = new Map([
  ['object-slot-183', 'V.I.P. Limo key'],
  ['object-slot-181', 'Eagle 9SE key'],
  ['object-slot-151', 'Damocles File'],
  ['object-slot-101', "Author's Computer"],
  ['object-slot-95', 'Magic Crystal'],
  ['object-slot-94', 'Cash Register']
]);

const landingNames: Readonly<Record<number, string>> = {
  32: 'Icarus',
  33: 'Midas',
  34: 'Acheron',
  35: 'Dion',
  36: 'Atropos',
  37: 'Clotho',
  38: 'Lachesis',
  39: 'Gaea',
  40: 'Cronus',
  41: 'Cyclopes',
  43: 'Solon',
  44: 'Theon',
  45: 'Vesta',
  46: 'Metis',
  47: 'Lucan',
  48: 'Logos',
  49: 'Aurora',
  50: 'Triton',
  51: 'Pan',
  52: 'Thalia',
  53: 'Juno',
  54: 'Bacchus',
  55: 'Jason',
  56: 'Tolosa',
  57: 'Perseus',
  58: 'Mentor',
  59: 'Sapphire'
};

const locationNames: Readonly<Record<number, string>> = {
  10: 'security system',
  12: 'answering machine',
  13: 'State Lottery',
  28: 'post office',
  29: 'tax collector',
  30: 'court',
  31: 'estate agent',
  61: 'prison',
  63: 'Uncles Casino',
  7: 'GUM',
  8: 'bank',
  9: 'home'
};

export const placeName = (trigger: number | null): string => {
  if (trigger === 3) {
    return 'State Office entrance';
  }
  if (trigger === 4) {
    return 'State Office briefing';
  }
  return trigger === null
    ? 'elsewhere'
    : (locationNames[trigger] ?? 'elsewhere');
};

const computerNames: Readonly<Record<number, string>> = {
  1: 'destroyed',
  42: 'opened'
};
const endingNames: Readonly<Record<number, string>> = {
  14: 'Gaea destroyed',
  15: 'impact',
  16: 'Icarus destroyed in time',
  17: 'Icarus destroyed too late',
  18: 'Damocles destroyed',
  19: 'Eris destroyed',
  26: 'everything destroyed',
  27: 'Dion destroyed'
};
const wishNames: Readonly<Record<number, string>> = {
  21: 'wish granted',
  22: 'million credits',
  23: 'Eris saved by wish',
  24: "Author's Chair",
  25: 'miracle refused',
  60: 'both saved by wish'
};

const triggerNames = {
  computer: computerNames,
  ending: endingNames,
  wish: wishNames
};

export const DAMOCLES_TALK_SCRIPTS: readonly MappedTalkScript[] = [
  {
    name: 'computers',
    replaces: Object.keys(computerNames).map(Number),
    source: computers
  },
  {
    name: 'endings',
    replaces: [...Object.keys(endingNames), ...Object.keys(wishNames)].map(
      Number
    ),
    source: endings
  },
  {
    name: 'landings',
    replaces: Object.keys(landingNames).map(Number),
    source: landings
  },
  {
    name: 'locations',
    replaces: Object.keys(locationNames).map(Number),
    source: locations
  },
  { name: 'pickups', replaces: [2, 5, 6, 11, 20, 62], source: pickups },
  { name: 'stateOffice', replaces: [3, 4], source: stateOffice }
];

export type DamoclesTalkEvent =
  | { readonly kind: keyof typeof triggerNames; readonly trigger: number }
  | { readonly body: number; readonly kind: 'landed' }
  | { readonly kind: 'took'; readonly resident: string }
  | { readonly kind: 'entered'; readonly trigger: number | null };

/// Landing triggers are Body number + $1F. Eris and Damocles have
/// other uses for their slots and therefore no landing message.
const LANDING_BASE = 0x1f;

export const eventArgument = (event: DamoclesTalkEvent): string | undefined => {
  switch (event.kind) {
    case 'entered':
      return placeName(event.trigger);
    case 'landed':
      return landingNames[event.body + LANDING_BASE];
    case 'took':
      return pickupNames.get(event.resident);
    case 'computer':
    case 'ending':
    case 'wish': {
      const name = triggerNames[event.kind][event.trigger];
      if (name === undefined) {
        throw new Error(`Unknown ${event.kind} trigger ${event.trigger}`);
      }
      return name;
    }
  }
};

/// Only the BOOK, computer and destruction paths still name the original
/// trigger. Pickups, landings and visits already have their own events.
export const eventForTrigger = (trigger: number): DamoclesTalkEvent => {
  if (computerNames[trigger] !== undefined) {
    return { kind: 'computer', trigger };
  }
  if (wishNames[trigger] !== undefined) {
    return { kind: 'wish', trigger };
  }
  return { kind: 'ending', trigger };
};
