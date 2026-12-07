import type { SolutionStep, Target } from '../core/ledger.ts';

/// The published Escape from Targ solutions, step by step, in our own words.
///
/// - `ender`: Szymon Ender's Theft solution (recover the Interstellar Ship in Room 5 with the
///   Novadrive).
/// - `griffiths`: Roy Griffiths's Purchase solution (deliver items to the Colony Craft, earn
///   1,000,000 CR, bring the Antenna to Room 16, hire the Interstellar Ship and launch from 08-08).
///
/// The solutions' own text stays out of the repository; every step is paraphrased with a citation.

const targ = (cell?: string, room?: number): Target => ({
  body: 'TARG',
  ...(cell === undefined ? {} : { cell }),
  ...(room === undefined ? {} : { room })
});

const colony = (room?: number): Target => ({
  body: 'COLONY CRAFT',
  ...(room === undefined ? { cell: '08-08' } : { room })
});

const step = (
  solution: 'ender' | 'griffiths',
  id: string,
  section: string,
  says: string,
  proves: string,
  target: Target
): SolutionStep => ({
  cite: { section, solution },
  id,
  proves,
  says,
  target
});

const evidence = (
  note: string,
  id: string,
  section: string,
  says: string,
  proves: string,
  target: Target
): SolutionStep => ({
  cite: { note, section },
  id,
  proves,
  says,
  target
});

/// Theft Chapter 1: buy and board the Dominion Dart, fly to 09-06, collect Key 18, the Photon
/// Emitter and the Poweramp, then return to the surface and drop Key 18.
export const THEFT_1 = {
  boardDart: step(
    'ender',
    'T1.1',
    'step 1',
    'Buy the Dominion Dart at the crash site and board it.',
    'credits drop to 4,000 and the player is aboard the Dominion Dart (slot 1)',
    targ('08-08')
  ),
  dropKey18: step(
    'ender',
    'T1.5',
    'step 2',
    'Return to the surface at 09-06 and drop Key 18 to keep inventory space free.',
    'the player is back on the surface at 09-06 and Key 18 (slot 18) is no longer carried',
    targ('09-06')
  ),
  enter0906: step(
    'ender',
    'T1.2',
    'step 2',
    'Fly to 09-06 and take the lift down into the Palyar complex.',
    'the player has descended into Room 1',
    targ('09-06', 1)
  ),
  photonEmitter: step(
    'ender',
    'T1.3',
    'step 2',
    'Collect Key 18 and cross the Rewired Room (Room 126) from Medical Supplies to take the Photon Emitter.',
    'Key 18 (slot 18) and the Photon Emitter (slot 16) are carried',
    targ('09-06', 74)
  ),
  poweramp: step(
    'ender',
    'T1.4',
    'step 2',
    'Collect the Poweramp from Room 67.',
    'the Poweramp (slot 28) is carried',
    targ('09-06', 67)
  )
} as const satisfies Record<string, SolutionStep>;

/// Theft Chapter 2: fly to the remote lift at 81-35 and take the Colony Craft key (Key 23).
export const THEFT_2 = {
  colonyKey: step(
    'ender',
    'T2.2',
    'step 3',
    'Take the lift down at 81-35 and collect the Colony Craft key (Key 23).',
    'Key 23 (slot 23) is carried after visiting Room 6 and Room 57',
    targ('81-35', 57)
  ),
  fly8135: step(
    'ender',
    'T2.1',
    'step 3',
    'Fly the Dominion Dart to the remote lift at 81-35 and land on its pad.',
    'the Dominion Dart is grounded on the pad in cell 81-35',
    targ('81-35')
  )
} as const satisfies Record<string, SolutionStep>;

/// Theft Chapter 3: climb to the Colony Craft for Key 19, visit 03-00 (drop Poweramp, take Key 20),
/// then visit 09-05 (take Keys 17 and 22, use the Room 114 random Rewired Room to enter 03-15).
export const THEFT_3 = {
  climbColony: step(
    'ender',
    'T3.1',
    'step 4',
    'Climb to the Colony Craft above 08-08 using the Poweramp-boosted Dart and land on its deck.',
    'the craft is grounded on the Colony Craft deck',
    colony()
  ),
  colonyKey19: step(
    'ender',
    'T3.2',
    'step 4',
    'Descend into the Colony Craft, collect Key 19 from Room 164 and return to the surface.',
    'Key 19 (slot 19) is carried and the player is back on Targ’s surface',
    colony(164)
  ),
  mechanoidKey20: step(
    'ender',
    'T3.3',
    'step 5',
    'Fly to 03-00, drop the Poweramp and descend to collect Key 20 from Room 66.',
    'the Poweramp (slot 28) is dropped and Key 20 (slot 20) is carried',
    targ('03-00', 66)
  ),
  randomRewiredRoom: step(
    'ender',
    'T3.5',
    'step 6',
    'Use the random Rewired Room (Room 114) until it delivers you into the restricted 03-15 complex (Room 104).',
    'the player stands inside Room 104',
    targ('03-15', 104)
  ),
  twoKeys0905: step(
    'ender',
    'T3.4',
    'step 6',
    'Fly to 09-05, descend into Room 2 and collect Keys 17 and 22.',
    'Key 17 (slot 17) and Key 22 (slot 22) are carried',
    targ('09-05', 82)
  )
} as const satisfies Record<string, SolutionStep>;

/// Theft Chapter 4: inside 03-15, take Key 21, cross the two-way Rewired Room (Room 130) to collect
/// the Novadrive in Room 137, return to Room 5, board the Interstellar Ship, ride up and launch.
export const THEFT_4 = {
  boardShip: step(
    'ender',
    'T4.3',
    'step 8',
    'Return to 03-15, enter dark Room 5 with the Photon Emitter and board the Interstellar Ship.',
    'the player is aboard the Interstellar Ship (slot 7) in Room 5',
    targ('03-15', 5)
  ),
  key21: step(
    'ender',
    'T4.1',
    'step 7',
    'Collect Key 21 from Room 109 inside the restricted complex.',
    'Key 21 (slot 21) is carried',
    targ('03-15', 109)
  ),
  launchEscape: step(
    'ender',
    'T4.4',
    'step 9',
    'Ride Lift 5 to the surface aboard the Interstellar Ship and press Y to launch with the Novadrive.',
    'the Escape starts and its starfield matures (escape 255)',
    targ('03-15')
  ),
  novadrive: step(
    'ender',
    'T4.2',
    'step 8',
    'Cross the two-way Rewired Room (Room 130) to the hidden complex and take the Novadrive from Room 137.',
    'the Novadrive (slot 25) is carried',
    targ('**-**', 137)
  )
} as const satisfies Record<string, SolutionStep>;

/// Purchase Chapter 1: buy and board the Dominion Dart, fly to 09-06, collect the first batch of
/// supplies (Sights, Energy Crystal, Medical Supplies, Catering Provisions, Large Box, Photon Emitter).
export const PURCHASE_1 = {
  boardDart: step(
    'griffiths',
    'P1.1',
    'step 1',
    'Buy the Dominion Dart at the crash site and board it.',
    'credits drop to 4,000 and the player is aboard the Dominion Dart (slot 1)',
    targ('08-08')
  ),
  enter0906: step(
    'griffiths',
    'P1.2',
    'step 2',
    'Fly to 09-06 and descend into the Palyar complex.',
    'the player has descended into Room 1',
    targ('09-06', 1)
  ),
  gather0906: step(
    'griffiths',
    'P1.3',
    'step 2',
    'Collect Sights, Energy Crystal, Medical Supplies, Catering Provisions, Large Box and the Photon Emitter.',
    'slots 40, 31, 41, 44, 34 and 16 are carried and the player returns to the surface',
    targ('09-06', 74)
  )
} as const satisfies Record<string, SolutionStep>;

/// Purchase Chapter 2: fly to 81-35 for Gold and Key 23, then fly to **-** (136-136) for the
/// Winchester and board the high-altitude craft (slot 3).
export const PURCHASE_2 = {
  fly8135: step(
    'griffiths',
    'P2.1',
    'step 3',
    'Fly to the remote lift at 81-35 and land on its pad.',
    'the Dominion Dart is grounded on the pad in cell 81-35',
    targ('81-35')
  ),
  goldAndKey: step(
    'griffiths',
    'P2.2',
    'step 3',
    'Take the lift down at 81-35 to collect Gold (Room 51) and the Colony Craft key (Key 23, Room 57).',
    'Gold (slot 38) and Key 23 (slot 23) are carried',
    targ('81-35', 57)
  ),
  winchesterAndConcord: step(
    'griffiths',
    'P2.3',
    'step 4',
    'Fly to **-** (136-136), descend into Room 7, take the Winchester (Room 142) and board the high-altitude craft (slot 3).',
    'Winchester (slot 43) is carried and the player is aboard craft slot 3',
    targ('**-**', 7)
  )
} as const satisfies Record<string, SolutionStep>;

/// Purchase Chapter 3: climb to the Colony Craft aboard slot 3, deliver the first five items, take
/// the Kitchen Sink, return to 09-06 and take the Skeleton Key (Web).
export const PURCHASE_3 = {
  climbColony: step(
    'griffiths',
    'P3.1',
    'step 5',
    'Climb to the Colony Craft above 08-08 aboard craft slot 3 and land on its deck.',
    'craft slot 3 is grounded on the Colony Craft deck',
    colony()
  ),
  deliverBatch1: step(
    'griffiths',
    'P3.2',
    'step 5',
    'Deliver Winchester, Catering Provisions, Medical Supplies, Gold and Energy Crystal on the Colony Craft.',
    'credits increase by 400,000 CR across the five Palyar delivery rooms',
    colony(173)
  ),
  kitchenSink: step(
    'griffiths',
    'P3.3',
    'step 5',
    'Take the Kitchen Sink from the Colony Craft kitchen (Room 163) and return to Targ’s surface.',
    'Kitchen Sink (slot 47) is carried and the player is back on Targ’s surface',
    colony(163)
  ),
  skeletonKey: step(
    'griffiths',
    'P3.4',
    'step 6',
    'Fly to 09-06, descend into Room 1 and take the fixed Skeleton Key (Web) in Room 88 using the Kitchen Sink.',
    'Skeleton Key (slot 48) is carried',
    targ('09-06', 88)
  )
} as const satisfies Record<string, SolutionStep>;

/// Purchase Chapter 4: collect Antenna & Neutron Fuel (09-05), Essential Supply & Captured
/// Mechanoid (03-00) and Useful Armament (11-13), then deliver the second batch on the Colony Craft.
export const PURCHASE_4 = {
  deliverBatch2: step(
    'griffiths',
    'P4.4',
    'step 10',
    'Climb to the Colony Craft and deliver Captured Mechanoid, Neutron Fuel, Essential Supply, Useful Armament and Large Box.',
    'credits reach at least 1,000,000 CR and the player returns to Targ’s surface',
    colony(154)
  ),
  gather0300: step(
    'griffiths',
    'P4.2',
    'step 8',
    'Fly to 03-00 and collect Essential 12939 Supply (Room 50) and the Captured Mechanoid (Room 102).',
    'Essential Supply (slot 42) and Captured Mechanoid (slot 12) are carried',
    targ('03-00', 102)
  ),
  gather0905: step(
    'griffiths',
    'P4.1',
    'step 7',
    'Fly to 09-05 and collect the Antenna (Room 98) and heavy Neutron Fuel (Room 69).',
    'Antenna (slot 30) and Neutron Fuel (slot 29) are carried',
    targ('09-05', 69)
  ),
  gather1113: step(
    'griffiths',
    'P4.3',
    'step 9',
    'Fly to 11-13 and collect Useful Armament (Room 71).',
    'Useful Armament (slot 35) is carried',
    targ('11-13', 71)
  )
} as const satisfies Record<string, SolutionStep>;

/// Purchase Chapter 5: take the Antenna to Room 16 to hire the Interstellar Ship for 999,999 CR,
/// fly to 08-08, wait for Ship Delivery to land, board slot 7 and launch without the Novadrive.
export const PURCHASE_5 = {
  boardAndLaunch: step(
    'griffiths',
    'P5.3',
    'step 11',
    'Board the delivered Interstellar Ship on 08-08 and press Y to launch without a Novadrive.',
    'the Escape starts and its starfield matures (escape 255)',
    targ('08-08')
  ),
  hireShip: step(
    'griffiths',
    'P5.1',
    'step 11',
    'Enter Room 16 (Communication Room) carrying the Antenna and answer Y to hire the Interstellar Ship for 999,999 CR.',
    'credits drop by 999,999 CR and Ship Delivery starts',
    targ('09-06', 16)
  ),
  waitDelivery: step(
    'griffiths',
    'P5.2',
    'step 11',
    'Return to the surface, fly to 08-08 and wait for the hired Interstellar Ship to touch down.',
    'the Interstellar Ship (slot 7) is landed at y = 0 on surface cell 08-08',
    targ('08-08')
  )
} as const satisfies Record<string, SolutionStep>;

/// Evidence Playthrough: Palyar/Mechanoid site destruction, Palyar 500,000 CR gratitude bounty,
/// hostile craft combat encounter, and the annoyed-commander Escape variant (#1218).
export const COMBAT_AND_SITES = {
  annoyedCommanderEscape: evidence(
    'targ-benson-script-survey.md',
    'E1.4',
    'Script 7: the Escape',
    'Board the Interstellar Ship carrying the Novadrive and launch after annoying the Palyar Commander.',
    'Benson plays the annoyed brother-in-law line and Escape matures to escape 255',
    targ('07-09')
  ),
  hostileEncounter: evidence(
    'targ-story-state-survey.md',
    'E1.3',
    'Other rule and narrative facts',
    'Stay aboard the Dominion Dart until the pursuing hostile craft closes in and fires.',
    'the Dart is destroyed (SHIP DESTROYED), attacker clears to false, and play continues',
    targ('07-09')
  ),
  novabillAndBounty: evidence(
    'targ-benson-script-survey.md',
    'E1.1',
    'Scripts 10 and 26: gratitude',
    'Shoot Novabill (cell 03-08) as the 105th destroyed Mechanoid site while carrying the Pass.',
    'Benson reports Palyar gratitude and pays 500,000 CR',
    targ('03-08')
  ),
  palyarSiteAndAttacker: evidence(
    'targ-benson-script-survey.md',
    'E1.2',
    'Scripts 34–50: Faction Reactions',
    'Fly to 07-09 (brother-in-law house, cell 151) and destroy the Palyar site.',
    'Benson reports PALYAR SHIP ATTACKING and the hostile craft spawns (attacker=true)',
    targ('07-09')
  )
} as const satisfies Record<string, SolutionStep>;

/// Evidence Playthrough: shooting and restoring the Novagen advert (block 50) and Escape refusal
/// branches (without Novadrive, and with the advert destroyed) (#1218).
export const ADVERT_AND_ENDINGS = {
  destroyAdvert: evidence(
    'targ-benson-script-survey.md',
    'E2.2',
    'Scripts 34–50: Faction Reactions',
    'Shoot the Novagen advert (cell 02-03, block 50) from aboard the Dominion Dart.',
    'Benson warns THINGS ARE GOING TO BE TOUGH FROM NOW ON and spawns a Palyar attacker',
    targ('02-03')
  ),
  refuseWithBrokenAdvert: evidence(
    'targ-benson-script-survey.md',
    'E2.3',
    'Script 7: the Escape',
    'Take the Novadrive, board the Interstellar Ship and press Y while block 50 is destroyed.',
    'Benson refuses launch until the advert is fixed and ending remains activePlay',
    targ('02-03')
  ),
  refuseWithoutNovadrive: evidence(
    'targ-benson-script-survey.md',
    'E2.1',
    'Script 7: the Escape',
    'Board the Interstellar Ship on the surface without a Novadrive or hire.',
    'Benson reports NOVADRIVE REQUIRED and ending remains activePlay',
    targ('02-03')
  ),
  restoreAdvertAndEscape: evidence(
    'targ-story-state-survey.md',
    'E2.4',
    'Engine flags',
    'Take Restoration (slot 24), shoot block 50 again to restore it, then launch the Interstellar Ship with the Novadrive.',
    'the advert is restored and Escape matures to escape 255',
    targ('02-03')
  )
} as const satisfies Record<string, SolutionStep>;

/// Evidence Playthrough: the authored surface Shrine at 20-20 (#1218).
export const SECRETS_SHRINE = {
  approachShrine: evidence(
    '../adr/0084-place-authored-content-on-the-surface-and-react-to-it-through-surface-regions.md',
    'E3.1',
    'Decision',
    'Walk into the Shrine surface region at cell 20-20.',
    'Benson announces A SHRINE STANDS HERE',
    targ('20-20')
  ),
  indifferentDrop: evidence(
    '../adr/0084-place-authored-content-on-the-surface-and-react-to-it-through-surface-regions.md',
    'E3.2',
    'Decision',
    'Drop a non-crystal object (Key 18) inside the Shrine region.',
    'Benson reports THE SHRINE IS INDIFFERENT and the item remains takeable',
    targ('20-20')
  ),
  offerCrystal: evidence(
    '../adr/0084-place-authored-content-on-the-surface-and-react-to-it-through-surface-regions.md',
    'E3.3',
    'Decision',
    'Drop the Energy Crystal (slot 31) inside the Shrine region.',
    'Benson accepts the crystal, fixes it permanently, and subsequent approach reports THE SHRINE IS AT PEACE',
    targ('20-20')
  )
} as const satisfies Record<string, SolutionStep>;

/// Evidence Playthrough: Room 127 World Flip and full recovery back to normal controls (#1218).
export const SECRETS_WORLD_FLIP = {
  enterRoom127: evidence(
    'targ-story-state-survey.md',
    'E4.1',
    'Other rule and narrative facts',
    'Cross from Colony Craft Room 144 into Room 127.',
    'worldFlipped toggles to true and Room 127 exits into Room 86',
    colony(127)
  ),
  navigateFlipped: evidence(
    'targ-story-state-survey.md',
    'E4.2',
    'Other rule and narrative facts',
    'Exit Room 127 into Room 86, return to 09-06 surface, fly back to the Colony Craft and descend to Room 8 under flipped controls.',
    'both walking and flying converge while worldFlipped remains true',
    colony(8)
  ),
  recoverWorldFlip: evidence(
    'targ-story-state-survey.md',
    'E4.3',
    'Other rule and narrative facts',
    'Walk back to Room 144 under flipped controls and cross into Room 127 a second time.',
    'worldFlipped toggles back to false',
    colony(127)
  )
} as const satisfies Record<string, SolutionStep>;
