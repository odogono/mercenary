import { expect, type Page } from '@playwright/test';

import type { AtlasDestination } from '../../src/damocles/session.ts';
import type { Setup } from '../core/ledger.ts';
import { local, structureOrigin } from './steering.ts';
import { entranceOf } from './travel.ts';

/// A Playthrough Chapter's built start: a fresh session's own snapshot, edited to the state the
/// earlier chapters would have left, and restored through the browser's ordinary Session Resume.
/// Each edit is one of the chapter's stated assumptions, so the ledger can say what was given
/// rather than earned.

export const DAMOCLES_RESUME_KEY =
  'mercenary.browser-shell.damocles.session-resume.v1';

interface StartBase {
  /// One line per assumption, for the ledger.
  readonly assumes: readonly string[];
  /// Where in that cell the player stands, on foot, in world units on the start's Body.
  readonly at: { readonly x: number; readonly z: number };
  /// The balance, record `$00F8`, in hundredths, as an earlier chapter's trades left it. A fresh
  /// session's by default.
  readonly balance?: number;
  /// The slot of an Offered Object an earlier chapter bought at the post the start stands in: the
  /// Trading Post words a Purchase leaves, nothing offered and that slot the Last Offered Object.
  /// The place's bind has offered it, since it stood in the trading room when the start was placed.
  readonly bought?: number;
  /// Objects carried, head first.
  readonly carried: readonly string[];
  /// Script flags set, as `$7BD8` bits (bit 0: the first offer accepted).
  readonly flags: number;
  /// Facing, as the published heading.
  readonly heading?: number;
  /// Objects left lying where a Drop at `at` would place them, in order, before the player is
  /// stood at the start's own `at`: what an earlier chapter dropped and this one comes back to.
  readonly placed?: readonly {
    readonly at: { readonly x: number; readonly z: number };
    readonly slot: number;
  }[];
  /// The accepted offer's reward, the first BCD word of record `$00F9` at `$7C4A`: `0x20` is the 20
  /// million Chapter 1's haggle reaches. A fresh session's, nothing, by default.
  readonly reward?: number;
  /// The time left on the impact clock, in seconds, set just before the start is saved: a start
  /// built late in the countdown. A New Game's hand-over figure by default.
  readonly secondsLeft?: number;
  /// Location and pickup triggers already spent.
  readonly spentTriggers: readonly number[];
  /// The NOVA TRIGGER switch bits `$7872` already set.
  readonly switches?: number;
  /// The Save's place name. ERIS by default.
  readonly where?: string;
}

/// Where the start's session is placed before `at`: a cell, or an Atlas Travel pin.
type StartPlace =
  | {
      readonly atlas?: never;
      /// The workspace cell the player stands in, as `#frame[data-cell]` reads it.
      readonly cell: { readonly x: number; readonly z: number };
      /// An arrival Pose to switch to first, for a start off ERIS; `cell` is then on its Body.
      readonly pose?: string;
    }
  | {
      /// Where Atlas Travel takes the fresh session, in Body Coordinates: it binds the workspace
      /// window that holds the pin, where `cell` counts cells on the grid of the window the
      /// session last bound (after Gaea's Transporter Pose, Ur City's, though the Pose lands in
      /// Chaldea). A point a quarter-cell off is tried where the pin is refused.
      readonly atlas: AtlasDestination;
      readonly cell?: never;
      readonly pose?: never;
    };

export type BuiltStart = StartBase & StartPlace;

/// A built start with its standing point left to the caller.
export type StartWithoutStand = Omit<StartBase, 'at'> & StartPlace;

export const startFrom = async (
  page: Page,
  start: BuiltStart
): Promise<Setup> => {
  // A fresh browser context starts with empty storage, so this first load is a New Game.
  await page.goto('/damocles');
  await expect(page.locator('#frame')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  const encoded = await page.evaluate(async start => {
    const { damoclesTitle } = await import('../../src/damocles/title.ts');
    const { DamoclesSession } = await import('../../src/damocles/session.ts');
    const {
      DAMOCLES_SAVE_SCHEMA_VERSION,
      damoclesSaveIdentity,
      decodeDamoclesSave,
      encodeDamoclesSave
    } = await import('../../src/damocles/save.ts');
    const { stackBytesUnder } =
      await import('../../src/damocles/stackBytes.ts');
    const { residentSlot } = await import('../../src/damocles/world.ts');
    const content = await damoclesTitle.load(
      async pathname => {
        const text = await (await fetch(pathname)).text();
        return { text, value: JSON.parse(text) };
      },
      async pathname =>
        new Uint8Array(await (await fetch(pathname)).arrayBuffer())
    );
    // Moved by the session's own teleport first, so its bound structure is the one the cell
    // selects; the pose is then set within that cell.
    let session = new DamoclesSession(content);
    if (start.atlas === undefined) {
      if (start.pose !== undefined) {
        // Off ERIS the Body's Models stream in after a switch, and the surface the switch builds
        // leaves out a structure whose Model has not landed. Loaded first, the teleport binds the
        // structure in the cell, as the restore that follows will.
        const body = content.poses.poses.find(
          item => item.id === start.pose
        )?.body;
        const errors = await content.models.prefetch(
          content.catalogue.instances
            .filter(instance => instance.location?.body === body)
            .map(instance => instance.model)
        );
        if (body === undefined || errors.length > 0) {
          throw new Error(
            `the start's Pose ${start.pose} did not load: ${errors[0]?.message ?? 'no such Pose'}`
          );
        }
        const switched = session.switchToPose(start.pose);
        if (switched.kind !== 'switched') {
          throw new Error(`the start's Pose ${start.pose}: ${switched.reason}`);
        }
      }
      session.teleportToCell(start.cell.x, start.cell.z);
    } else {
      const atlas = start.atlas;
      const pins = [
        [0, 0],
        [-0.25, 0],
        [0.25, 0],
        [0, -0.25],
        [0, 0.25]
      ].map(([dx, dz]) => ({
        bodyId: atlas.bodyId,
        x: atlas.x + dx!,
        z: atlas.z + dz!
      }));
      const refusals: string[] = [];
      let travelled = false;
      for (const pin of pins) {
        await DamoclesSession.prepareAtlasTravel(content, pin);
        const tried = new DamoclesSession(content);
        const outcome = tried.travelToAtlas(pin);
        if (outcome.kind === 'travelled') {
          session = tried;
          travelled = true;
          break;
        }
        refusals.push(JSON.stringify(outcome));
      }
      if (!travelled) {
        throw new Error(
          `the start's Atlas Travel was refused: ${refusals.join('; ')}`
        );
      }
    }
    const standingAt = async (at: { x: number; z: number }) => {
      const saved = session.captureResume();
      const moved = {
        ...saved,
        pose: {
          ...saved.pose,
          position: { ...saved.pose.position, x: at.x, z: at.z }
        }
      };
      await DamoclesSession.prepare(content, moved);
      const next = new DamoclesSession(content, moved);
      // One frame binds the structure and region there, which decide where a Drop lands.
      next.advance(1 / 50);
      return next;
    };
    for (const item of start.placed ?? []) {
      session = await standingAt(item.at);
      const fetched = session.fetchObject(item.slot);
      if (fetched.kind !== 'fetched') {
        throw new Error(
          `the start could not place object-slot-${item.slot}: ${JSON.stringify(fetched)}`
        );
      }
    }
    if (start.secondsLeft !== undefined) {
      session.setImpactTime(-start.secondsLeft);
    }
    const saved = session.captureResume();
    const carried = new Set(start.carried);
    const snapshot = {
      ...saved,
      carried: [...start.carried],
      pose: {
        ...saved.pose,
        heading: start.heading ?? saved.pose.heading,
        position: { ...saved.pose.position, x: start.at.x, z: start.at.z }
      },
      residence: [
        ...saved.residence.filter(item => !carried.has(item.instance)),
        ...start.carried.map(instance => ({
          instance,
          residence: { kind: 'carried' as const, placementClass: 4 }
        }))
      ],
      script: {
        ...saved.script,
        balance: start.balance ?? saved.script.balance,
        flags: saved.script.flags | start.flags,
        reward: start.reward ?? saved.script.reward,
        triggers: saved.script.triggers.map(trigger =>
          start.spentTriggers.includes(trigger.index)
            ? { ...trigger, armed: false }
            : trigger
        )
      },
      // The given Carried Stack stands on the captured bytes, as schema 29 requires.
      stackBytes: stackBytesUnder(
        saved.stackBytes!,
        start.carried.map(instance => residentSlot(instance)!)
      ),
      switches: (saved.switches ?? 0) | (start.switches ?? 0),
      ...(start.bought !== undefined &&
        saved.tradingPost !== undefined && {
          tradingPost: {
            ...saved.tradingPost,
            lastOffered: start.bought,
            offered: 0
          }
        })
    };
    const identity = damoclesSaveIdentity(
      content.catalogue,
      content.presentationSha256
    );
    const encoded = encodeDamoclesSave({
      identity,
      savedAt: new Date().toISOString(),
      schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
      snapshot,
      where: start.where ?? 'ERIS'
    });
    // Refused here, with the session's own reason, rather than silently on the reload, where a
    // refused record starts a New Game.
    const decoded = decodeDamoclesSave(encoded, identity, content).snapshot;
    await DamoclesSession.prepare(content, decoded);
    new DamoclesSession(content, decoded);
    return encoded;
  }, start);
  // One init script, so nothing else can run between clearing and seeding (Playwright does not
  // order several). It seeds once: the page's own Session Resume writes must stand after that.
  await page.addInitScript(
    ({ encoded, key }) => {
      if (sessionStorage.getItem('playthrough-start') === null) {
        sessionStorage.setItem('playthrough-start', '1');
        localStorage.clear();
        localStorage.setItem(key, encoded);
      }
    },
    { encoded, key: DAMOCLES_RESUME_KEY }
  );
  await page.reload();
  await expect(page.locator('#frame')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  // A refused record would boot a New Game that also reaches ready; the start must be where it
  // was built.
  const restored = await page.locator('#frame').evaluate(node => ({
    x: Number(node.dataset['x']),
    z: Number(node.dataset['z'])
  }));
  if (Math.hypot(restored.x - start.at.x, restored.z - start.at.z) > 50) {
    throw new Error(
      `the built start did not restore: the session stands at ${Math.round(restored.x)}, ${Math.round(restored.z)}`
    );
  }
  return {
    assumes: start.assumes,
    how: 'a built Session Resume record: a fresh session’s snapshot with the assumptions applied'
  };
};

/// The end of Chapter 1, built: on foot beside EAGLE NINE S E at the Moorby School of Flying
/// with its key. The caller adds where, beside the Eagle, to stand.
export const MOORBY_START = {
  assumes: [
    'on foot beside EAGLE NINE S E at the Moorby School of Flying (end of Chapter 1)',
    'KEY - EAGLE 9SE carried, its pickup trigger spent',
    'the first offer accepted (script flag bit 0) and the State Office triggers spent',
    'unlike a played Chapter 1: the impact clock and session time are a New Game’s, not about five minutes on; KEY- V.I.P. LIMO and the DAMOCLES FILE are not carried; the accepted reward is a fresh session’s, not the 20 million the haggle reaches'
  ],
  carried: ['object-slot-181'],
  cell: { x: 9, z: 9 },
  flags: 1,
  spentTriggers: [3, 4, 5]
} as const satisfies StartWithoutStand;

/// NIXON INTR COURT at Metis 05-06, and the spot in its back room where Chapter 2 leaves
/// Transporter slot 67: well away from the WASHBASIN, since a craft dropped with a selection in
/// range is refused (docs/research/damocles-carry-capacity.md).
export const NIXON = 'metis-surface-65';
export const NIXON_BACK_ROOM = { x: -400, z: 1300 } as const;

/// The end of Chapter 2, built: in NIXON INTR COURT's back room, carrying EAGLE NINE S E, the
/// ANTIGRAV and the Eagle's key, with NOVA TRIGGERs 2 and 4 on. The caller places Transporter
/// slot 67 in the back room and says where to stand.
export const NIXON_START = {
  assumes: [
    'on foot in NIXON INTR COURT’s back room at Metis 05-06, beside Transporter slot 67, which lies there (end of Chapter 2)',
    'EAGLE NINE S E, the ANTIGRAV and KEY - EAGLE 9SE carried',
    'NOVA TRIGGERs 2 and 4 switched on, each where it was found rather than where Chapter 2 dropped it',
    'the first offer accepted (script flag bit 0) and the State Office triggers spent',
    'unlike a played Chapter 2: the impact clock and session time are a New Game’s, not about thirty-five minutes on; no landing script has run'
  ],
  carried: ['object-slot-3', 'object-slot-157', 'object-slot-181'],
  cell: { x: 5, z: 6 },
  flags: 1,
  pose: 'metis-transporter',
  spentTriggers: [3, 4, 5],
  switches: 0x50,
  where: 'METIS'
} as const satisfies StartWithoutStand;

/// MEGA TRADING at Chaldea 05-06 on Gaea, and its trading room, where Chapter 3 buys the HI-FI.
export const MEGA_TRADING = 'gaea-chaldea-metropolis-surface-65';
export const MEGA_TRADING_ROOM = { x: 2690, z: -1395 } as const;

/// The end of Chapter 3, built: in MEGA TRADING's trading room, carrying EAGLE NINE S E, the
/// ANTIGRAV, the Eagle's key and the HI-FI just bought, with NOVA TRIGGERs 1, 2 and 4 on. Atlas
/// Travel places it, since after Gaea's Transporter Pose a cell teleport counts cells on Ur City's
/// grid, not Chaldea's. The caller says where to stand.
export const MEGA_TRADING_START = {
  assumes: [
    'on foot in MEGA TRADING’s trading room at Chaldea 05-06 on Gaea (end of Chapter 3)',
    'EAGLE NINE S E, the ANTIGRAV, KEY - EAGLE 9SE and the HI-FI carried, the HI-FI bought at MEGA TRADING',
    'NOVA TRIGGERs 1, 2 and 4 switched on, each where it was found rather than where Chapters 2 and 3 dropped it',
    'a balance of 14,000.00, as Chapter 3’s Sale of the GOLD and Purchase of the HI-FI leave it',
    'the first offer accepted (script flag bit 0) and the State Office triggers spent',
    'unlike a played Chapter 3: the impact clock and session time are a New Game’s, not about an hour on; the accepted reward is a fresh session’s, nothing, not the 20 million the haggle reaches'
  ],
  atlas: { bodyId: 'body-8', x: 261.5, z: 774.5 },
  balance: 1_400_000,
  bought: 86,
  carried: [
    'object-slot-3',
    'object-slot-157',
    'object-slot-181',
    'object-slot-86'
  ],
  flags: 1,
  spentTriggers: [3, 4, 5],
  switches: 0x58,
  where: 'GAEA'
} as const satisfies StartWithoutStand;

/// Chapter 4's start with the haggled offer accepted, so an ending that pays the promised reward
/// pays a figure the balance check can see.
export const MEGA_TRADING_HAGGLED_START = {
  ...MEGA_TRADING_START,
  assumes: [
    ...MEGA_TRADING_START.assumes.slice(0, -1),
    'the accepted reward the 20 million Chapter 1’s haggle reaches (record $00F9 = $0020)',
    'unlike a played Chapter 3: the impact clock and session time are a New Game’s, not about an hour on'
  ],
  reward: 0x20
} as const satisfies StartWithoutStand;

/// The PRESSURE SUIT's Price at the Trading Post at Capital City 15-03 on ERIS, in hundredths
/// (docs/research/damocles-trading-post-prices.md).
const PRESSURE_SUIT_PRICE = 420_000;

/// The BOOK endings' start: Chapter 4's haggled one, suited for MIDAS, which has no air and is
/// too hot (docs/research/damocles-environmental-hazards.md): on foot there the player dies ten
/// seconds out of the craft without a PRESSURE SUIT and the HEAT RESIST SUIT (#1215).
export const SUITED_FOR_MIDAS_START = {
  ...MEGA_TRADING_HAGGLED_START,
  assumes: [
    ...MEGA_TRADING_HAGGLED_START.assumes.slice(0, 1),
    'EAGLE NINE S E, the ANTIGRAV, KEY - EAGLE 9SE and the HI-FI carried, the HI-FI bought at MEGA TRADING; and a PRESSURE SUIT (slot 134), bought for 4,200.00 at the Trading Post at Capital City 15-03 on ERIS, and the HEAT RESIST SUIT, taken in ERIS POWER GENERATION at Capital City 14-05, for MIDAS, which has no air and is too hot: no route fetching them is played',
    ...MEGA_TRADING_HAGGLED_START.assumes.slice(2, 3),
    'a balance of 9,800.00, as Chapter 3’s Sale of the GOLD and Purchase of the HI-FI leave it after the PRESSURE SUIT’s 4,200.00',
    ...MEGA_TRADING_HAGGLED_START.assumes.slice(4)
  ],
  balance: MEGA_TRADING_START.balance - PRESSURE_SUIT_PRICE,
  carried: [...MEGA_TRADING_START.carried, 'object-slot-134', 'object-slot-136']
} as const satisfies StartWithoutStand;

/// The last line of `MEGA_TRADING_START`'s assumptions, with the clock no longer a New Game's.
const LATE_LINE =
  'unlike a played Chapter 3: session time is a New Game’s, not about an hour on';
/// An accepted offer that promised something, so a payout that should not happen shows.
const HAGGLED_LINE =
  'the accepted reward the 20 million Chapter 1’s haggle reaches (record $00F9 = $0020)';

/// Chapter 4's start with the impact clock under the 5,990 s that ICARUS destroyed in time needs,
/// as a route that dawdled would leave it.
export const TOO_LATE_START = {
  ...MEGA_TRADING_START,
  assumes: [
    ...MEGA_TRADING_START.assumes.slice(0, -1),
    'the impact clock set to 5,900 s left, under the 5,990 s that ICARUS destroyed in time needs',
    HAGGLED_LINE,
    LATE_LINE
  ],
  reward: 0x20,
  secondsLeft: 5900
} as const satisfies StartWithoutStand;

/// Chapter 4's start two minutes before the impact, so the clock runs out within the chapter
/// rather than after hours of play.
export const CLOCK_OUT_START = {
  ...MEGA_TRADING_START,
  assumes: [
    ...MEGA_TRADING_START.assumes.slice(0, -1),
    'the impact clock set to 120 s left, so the clock runs out within the chapter rather than after hours of play',
    HAGGLED_LINE,
    LATE_LINE
  ],
  reward: 0x20,
  secondsLeft: 120
} as const satisfies StartWithoutStand;

/// `CLOCK_OUT_START` with the first offer refused: script flag bit 0 clear, and no reward.
export const CLOCK_OUT_REFUSED_START = {
  ...CLOCK_OUT_START,
  assumes: CLOCK_OUT_START.assumes
    .filter(line => line !== HAGGLED_LINE)
    .map(line =>
      line.startsWith('the first offer accepted')
        ? 'the first offer refused (script flag bit 0 clear, no reward) and the State Office triggers spent'
        : line
    ),
  flags: 0,
  reward: 0
} as const satisfies StartWithoutStand;

/// Open Damocles and build `start` standing in MEGA TRADING's trading room: where Chapter 4,
/// Chapter 6 and the losing Damocles Endings begin.
export const startInTradingRoom = async (
  page: Page,
  start: StartWithoutStand
): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    ...start,
    at: local(await structureOrigin(page, MEGA_TRADING), MEGA_TRADING_ROOM)
  });
};

/// Authors House on DION, cell 14-13, and where its start stands: west of the house's west wall,
/// on the line the walk takes east into outdoor region 27 (docs/research/damocles-endgame.md,
/// "Boarding the AUTHOR'S CHAIR, for #1047"). Structure-local.
export const AUTHORS_HOUSE = 'dion-surface-de';
export const WEST_OF_AUTHORS_HOUSE = { x: -2400, z: -30 } as const;

/// The AUTHORS COMPUTER endings' built start (#1049): on foot on DION outside Authors House,
/// carrying nothing, with the first offer accepted at 20 million. Atlas Travel places it.
export const AUTHORS_HOUSE_START = {
  assumes: [
    'on foot on DION at Birmingham Island 14-13, west of Authors House: no route to DION is played, since the walk from its Transporter at 03-14 is about 725,000 units',
    'nothing carried',
    'the first offer accepted (script flag bit 0) and the State Office triggers spent',
    HAGGLED_LINE,
    'the impact clock set to 9,000 s left, more than the 5,990 s that ICARUS destroyed in time needs, as a route here from a New Game’s 10,050 s would leave it',
    'unlike a played route: session time is a New Game’s; no NOVA TRIGGER is switched on'
  ],
  atlas: { bodyId: 'body-4', x: 3266.5, z: 1327.5 },
  carried: [],
  flags: 1,
  reward: 0x20,
  secondsLeft: 9000,
  spentTriggers: [3, 4, 5],
  where: 'DION'
} as const satisfies StartWithoutStand;

/// Open Damocles and build the AUTHORS COMPUTER endings' start west of Authors House.
export const startBesideAuthorsHouse = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  return startFrom(page, {
    ...AUTHORS_HOUSE_START,
    at: local(await structureOrigin(page, AUTHORS_HOUSE), WEST_OF_AUTHORS_HOUSE)
  });
};

/// The BOOK endings' places (#1050): the Trading Post at Eris surface cell 13,15 that offers the
/// BOOK, and THE MIDAS PROJECT's copy at MIDAS 2364,376 that holds the MAGIC CRYSTAL.
export const BOOK_HOUSE = 'eris-surface-fd';
export const CRYSTAL_PYRAMID = 'midas-the-midas-project-surface-2364-376';

/// The BOOK is the Offered Object of the Trading Post at Eris `$FD`: its Price, 16,000.00 at
/// Buy Rate 16, in hundredths (docs/research/damocles-trading-post-prices.md).
export const BOOK_PRICE = 1_600_000;

/// The stacked EXPLOSIVEs' built start (#1112): on foot outside MEGA TRADING on GAEA, beside a
/// parked EAGLE NINE S E, carrying its key, the TIMED DETONATOR and eight of the nine EXPLOSIVEs.
/// That is ten objects, the carry limit, so the Eagle is parked rather than carried. Atlas Travel
/// places it, as for Chapter 4; the caller says where to stand and leave the Eagle.
export const EXPLOSIVES_START = {
  assumes: [
    'on foot outside MEGA TRADING at Chaldea 05-06 on Gaea, beside EAGLE NINE S E, which lies where a Drop there leaves it',
    'KEY - EAGLE 9SE, the TIMED DETONATOR and EXPLOSIVEs 75 to 82 carried: ten objects, the carry limit, which is why the Eagle is parked rather than carried; no route gathering them is played, since the EXPLOSIVEs lie on ERIS, GAEA, DION and another Body',
    'the first offer accepted (script flag bit 0) and the State Office triggers spent',
    HAGGLED_LINE,
    'unlike a played route: the impact clock and session time are a New Game’s, more than the 5,990 s that ICARUS destroyed in time needs; no NOVA TRIGGER is switched on'
  ],
  atlas: MEGA_TRADING_START.atlas,
  carried: [
    'object-slot-181',
    'object-slot-145',
    'object-slot-75',
    'object-slot-76',
    'object-slot-77',
    'object-slot-78',
    'object-slot-79',
    'object-slot-80',
    'object-slot-81',
    'object-slot-82'
  ],
  flags: 1,
  reward: 0x20,
  spentTriggers: [3, 4, 5],
  where: 'GAEA'
} as const satisfies StartWithoutStand;

/// Open Damocles and build the stacked EXPLOSIVEs' start outside MEGA TRADING's door, with the
/// Eagle left where the player stands.
export const startOutsideMegaTrading = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  const at = await entranceOf(page, MEGA_TRADING);
  return startFrom(page, {
    ...EXPLOSIVES_START,
    at,
    placed: [{ at, slot: 3 }]
  });
};

/// Capital Spaceport on ERIS, cell 07-08, whose door the devices' start stands outside.
export const CAPITAL_SPACEPORT = 'eris-surface-87';

/// The devices' built start (#1213): on foot outside Capital Spaceport carrying the GHETTOBLASTER,
/// the GEIGER COUNTER, the A TO Z COMPUTER and SIGHTS, with the NOVABOMB left on ERIS 1,500 units
/// away along X, where a Drop there leaves it, rather than in Ur City on GAEA.
export const startOutsideSpaceport = async (page: Page): Promise<Setup> => {
  await page.goto('/damocles');
  const at = await entranceOf(page, CAPITAL_SPACEPORT);
  return startFrom(page, {
    assumes: [
      'on foot outside Capital Spaceport on ERIS, 07-08, where a New Game starts',
      'the GHETTOBLASTER, the GEIGER COUNTER, the A TO Z COMPUTER and SIGHTS carried: no route gathering them is played, since they lie on several Bodies',
      'the NOVABOMB left on ERIS 1,500 units from the start, rather than in Ur City on GAEA, where it is found',
      'unlike a played route: the impact clock and session time are a New Game’s; no switch is on and no offer is accepted'
    ],
    at,
    carried: [
      'object-slot-121',
      'object-slot-149',
      'object-slot-56',
      'object-slot-57'
    ],
    cell: { x: 7, z: 8 },
    flags: 0,
    placed: [{ at: { x: at.x - 1500, z: at.z }, slot: 163 }],
    spentTriggers: []
  });
};

/// A Location Trigger's built start (#1212): on foot a little way outside `instance`'s door, on
/// its Body, with a New Game's state otherwise. On ERIS the cell is the instance's own, on
/// CAPITAL CITY's grid; elsewhere Atlas Travel places it at the centre of the structure's cell.
export const startOutsideTrigger = async (
  page: Page,
  trigger: {
    readonly assumes: readonly string[];
    /// The Body's catalogue id, for Atlas Travel off ERIS.
    readonly bodyId: string;
    readonly carried?: readonly string[];
    readonly instance: string;
    readonly where: string;
  }
): Promise<Setup> => {
  await page.goto('/damocles');
  const origin = await structureOrigin(page, trigger.instance);
  const cell = Number.parseInt(trigger.instance.split('-').at(-1)!, 16);
  const place =
    trigger.where === 'ERIS'
      ? { cell: { x: cell & 0x0f, z: cell >> 4 } }
      : {
          atlas: {
            bodyId: trigger.bodyId,
            x: Math.floor(origin.x / 65_536) + 0.5,
            z: Math.floor(origin.z / 65_536) + 0.5
          }
        };
  return startFrom(page, {
    ...place,
    assumes: trigger.assumes,
    at: await entranceOf(page, trigger.instance),
    carried: trigger.carried ?? [],
    flags: 0,
    spentTriggers: [],
    where: trigger.where
  });
};
