import { beforeAll, describe, expect, test } from 'bun:test';

import { readErisPresentation } from '../src/damocles/documents.ts';
import { parseDamoclesArrivalPoses } from '../src/damocles/poses.ts';
import {
  DAMOCLES_SAVE_SCHEMA_VERSION,
  damoclesSaveIdentity,
  damoclesWhere,
  decodeDamoclesSave
} from '../src/damocles/save.ts';
import {
  DamoclesSession,
  type DamoclesContent
} from '../src/damocles/session.ts';
import { parseDamoclesStrings } from '../src/damocles/strings.ts';
import {
  bindTradingPost,
  leaveTradingRoom,
  purchase,
  quoteHead,
  quoteReadoutText,
  sell
} from '../src/damocles/tradingPost.ts';
import { erisSurfaceFrom } from '../src/damocles/world.ts';
import { quoteReadoutOf } from '../src/enhanced/frame.ts';
import { structureMeshes } from '../src/structure/selection.ts';
import { damoclesDocuments } from './damocles-documents.ts';
import {
  OUTSIDE,
  admittedStructures,
  reachableNodes,
  routeTo,
  walker,
  type Node,
  type Structure
} from './damocles-reachability.ts';
import { loadCatalogue, modelsOf } from './fixtures/catalogue.ts';

/// The Trading Post economy (#1024, docs/research/damocles-trading-post-prices.md), played at
/// Snow Island's TRADING POST in cell `$43`: Buy Rate 18, Sell Rate 12, with the FRIDGE (slot
/// 113, Base Price 34.25) standing in its trading room. Every case walks in from where the
/// player arrives, so the cell bind and the region scanner run as they do in play.

const POST = 'eris-snow-island-surface-43';
/// MEGA TRADING at Chaldea 05-06 (Buy Rate 16, Sell Rate 10), which offers the HI-FI, slot 86,
/// Base Price 2,500.00.
const MEGA_TRADING = 'gaea-chaldea-metropolis-surface-65';
const HI_FI = 86;
const FRIDGE = 113;
const FRIDGE_BUY = 3425 * 18;
const FRIDGE_SELL = 3425 * 12;
/// The CLIPBOARD, Base Price 0.65, carried in from POSTOFFICE SORTING. It supplies no support,
/// so a Drop beside it is refused with system string 9.
const CLIPBOARD = 143;
const OPENING_BALANCE = 900_000;
const TRADING_ROOM: Node = { floor: 0, region: 8 };
/// Each case walks in and out of the post at the session's own pace.
const WALKS = 60_000;

let content: DamoclesContent;
let post: Structure;
let megaTrading: Structure;
let clipboardBase: number;

beforeAll(async () => {
  const catalogue = await loadCatalogue();
  const doc = readErisPresentation(await Bun.file('damocles/eris.json').json());
  content = {
    catalogue,
    doc,
    documents: await damoclesDocuments(),
    models: modelsOf(catalogue),
    poses: parseDamoclesArrivalPoses(
      await Bun.file('../payload/damocles/arrival-poses.json').json()
    ),
    presentationSha256: 'test',
    strings: parseDamoclesStrings(
      await Bun.file('../payload/damocles/strings.json').json()
    ),
    surface: erisSurfaceFrom(catalogue, modelsOf(catalogue), doc)
  };
  const admitted = await admittedStructures(content);
  post = admitted.structures.find(item => item.ground.id === POST)!;
  megaTrading = admitted.structures.find(
    item => item.ground.id === MEGA_TRADING
  )!;
  const model = catalogue.instances.find(
    item => item.id === `object-slot-${CLIPBOARD}`
  )!.model!;
  clipboardBase = catalogue.modelIndex.find(
    item => item.id === model
  )!.basePrice!;
});

const at = (session: DamoclesSession, structure = post): Node | null =>
  walker(structure, session).at();

const same = (a: Node | null, b: Node): boolean =>
  a !== null && a.floor === b.floor && a.region === b.region;

/// Face a point in the post's local X and Z and walk to it, or on past it until `until` holds.
const walkTo = (
  session: DamoclesSession,
  target: readonly [number, number],
  until?: (node: Node | null) => boolean,
  structure = post
): void => walker(structure, session).walkTo(target, until);

/// Walk from wherever the player stands in the post's cell to `target`.
const walkToNode = (
  session: DamoclesSession,
  target: Node,
  structure = post
): void => {
  const from = at(session, structure) ?? { floor: 0, region: OUTSIDE };
  const route = routeTo(reachableNodes(structure, new Set(), [from]), target);
  expect(route.length).toBeGreaterThan(0);
  for (const { node, step } of route) {
    if (step?.kind === 'walk') {
      walkTo(session, step.before, undefined, structure);
      walkTo(session, step.after, here => same(here, node), structure);
    }
  }
  expect(at(session, structure)).toEqual(target);
};

/// The region the trading room is entered from, on the route in.
const doorway = (structure = post): Node => {
  const route = routeTo(reachableNodes(structure, new Set()), TRADING_ROOM);
  return route.at(-1)!.from!;
};

/// The Pose's position in the post's local X and Z.
const localOf = (session: DamoclesSession): readonly [number, number] => {
  const { heading, position } = post.ground;
  const here = session.snapshot.pose.position;
  const dx = here.x - position.x;
  const dz = here.z - position.z;
  return [
    dx * Math.cos(heading) - dz * Math.sin(heading),
    (dx * Math.sin(heading) + dz * Math.cos(heading)) * (post.negate ? -1 : 1)
  ];
};

/// Walk out by the arrival region, out of the post's cell and back: two cell binds, the second
/// of them the post's.
const rebind = (session: DamoclesSession): void => {
  walkToNode(session, post.starts[0]!);
  const back = localOf(session);
  walkTo(session, [40_000, 0]);
  expect(session.snapshot.structure).toBeNull();
  walkTo(session, back);
  expect(session.snapshot.structure?.instanceId).toBe(POST);
};

/// A fresh session that has arrived in the post's cell, so its bind has run, and walked into the
/// trading room carrying the CLIPBOARD.
const inTradingRoom = async (): Promise<DamoclesSession> => {
  const session = await post.enter.get(
    `${post.starts[0]!.floor}:${post.starts[0]!.region}`
  )!();
  expect(session.takeObject(CLIPBOARD).kind).toBe('took');
  rebind(session);
  walkToNode(session, TRADING_ROOM);
  return session;
};

const settle = (session: DamoclesSession) => session.advance(0.5);

const words = (session: DamoclesSession) =>
  session.captureResume().tradingPost!;
const balance = (session: DamoclesSession) => session.snapshot.balance;
const presenting = (session: DamoclesSession) => {
  const display = session.snapshot.display;
  return display.kind === 'scrolling' ? display.id : null;
};

/// Rotate the Carried Stack until `slot` is its head, letting each scroll finish.
const headTo = (session: DamoclesSession, slot: number): void => {
  for (let turns = 0; turns < 12; turns += 1) {
    session.advance(0.5);
    if (session.captureResume().carried[0] === `object-slot-${slot}`) {
      return;
    }
    expect(session.rotateForward().kind).toBe('rotated');
  }
  throw new Error(`slot ${slot} never reached the head`);
};

/// Let a presented message scroll away, so the next can present.
const clearMessage = (session: DamoclesSession): void => {
  const message = () => session.captureResume().script.display.message;
  for (let tick = 0; tick < 600 && message() !== null; tick += 1) {
    session.advance(0.1);
  }
  expect(message()).toBeNull();
};

const carries = (session: DamoclesSession, slot: number): boolean =>
  session.captureResume().carried.includes(`object-slot-${slot}`);

/// An object that supplies no support: dropped beside it, the FRIDGE is refused (`$0545B6`).
const NO_SUPPORT = 57;

describe('a Damocles Trading Post', () => {
  test(
    'binds its rates and offers the FRIDGE standing in its trading room',
    async () => {
      const session = await inTradingRoom();
      expect(words(session)).toEqual({
        buyRate: 18,
        lastOffered: FRIDGE,
        offered: FRIDGE,
        quote: FRIDGE_BUY,
        sellRate: 12
      });
      expect(balance(session)).toBe(OPENING_BALANCE);
    },
    WALKS
  );

  test(
    'sells the FRIDGE for its Buy-Rate Price and takes it back for a full refund before the player leaves',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      expect(balance(session)).toBe(OPENING_BALANCE - FRIDGE_BUY);
      // The FRIDGE is still the Last Offered Object, so it quotes at the Buy Rate.
      expect(words(session)).toMatchObject({
        lastOffered: FRIDGE,
        offered: 0,
        quote: FRIDGE_BUY
      });
      settle(session);
      expect(session.drop().kind).toBe('dropped');
      expect(balance(session)).toBe(OPENING_BALANCE);
      expect(words(session)).toMatchObject({ offered: FRIDGE });
    },
    WALKS
  );

  test(
    'refuses a Purchase the balance cannot cover with INSUFFICIENT FUNDS',
    async () => {
      const resume = (await inTradingRoom()).captureResume();
      const session = await DamoclesSession.create(content, {
        ...resume,
        script: {
          ...resume.script,
          gameplay: { ...resume.script.gameplay, balance: FRIDGE_BUY - 1 }
        }
      });
      expect(session.takeObject(FRIDGE).kind).toBe('unaffordable');
      expect(presenting(session)).toBe('system-string-12');
      expect(balance(session)).toBe(FRIDGE_BUY - 1);
      expect(carries(session, FRIDGE)).toBe(false);
      expect(words(session)).toMatchObject({ offered: FRIDGE });
    },
    WALKS
  );

  test(
    'refuses a Sale while the post has an Offered Object, and credits nothing',
    async () => {
      const session = await inTradingRoom();
      headTo(session, CLIPBOARD);
      expect(session.drop().kind).toBe('refused');
      expect(presenting(session)).toBe('system-string-11');
      expect(balance(session)).toBe(OPENING_BALANCE);
      expect(carries(session, CLIPBOARD)).toBe(true);
    },
    WALKS
  );

  test(
    'loses the refund once the player leaves the trading room',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      walkToNode(session, doorway());
      expect(words(session)).toMatchObject({
        lastOffered: 0,
        offered: 0,
        quote: 0
      });
      walkToNode(session, TRADING_ROOM);
      expect(words(session).quote).toBe(FRIDGE_SELL);
      settle(session);
      expect(session.drop().kind).toBe('dropped');
      expect(balance(session)).toBe(OPENING_BALANCE - FRIDGE_BUY + FRIDGE_SELL);
    },
    WALKS
  );

  test(
    'takes a Sale straight back for what it paid, and for its Buy-Rate Price after leaving',
    async () => {
      const sell = clipboardBase * 12;
      const buy = clipboardBase * 18;
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      const afterFridge = OPENING_BALANCE - FRIDGE_BUY;
      headTo(session, CLIPBOARD);
      expect(words(session).quote).toBe(sell);
      expect(session.drop().kind).toBe('dropped');
      expect(balance(session)).toBe(afterFridge + sell);
      expect(words(session)).toMatchObject({ offered: CLIPBOARD });
      // Taken straight back, it costs the Quote the Sale left.
      settle(session);
      expect(session.takeObject(CLIPBOARD).kind).toBe('took');
      expect(balance(session)).toBe(afterFridge);
      settle(session);
      expect(session.drop().kind).toBe('dropped');
      expect(balance(session)).toBe(afterFridge + sell);
      // Leaving re-quotes the Offered Object at the Buy Rate, and entering leaves that Quote.
      walkToNode(session, doorway());
      expect(words(session)).toMatchObject({
        lastOffered: CLIPBOARD,
        offered: CLIPBOARD,
        quote: buy
      });
      walkToNode(session, TRADING_ROOM);
      expect(words(session).quote).toBe(buy);
      expect(session.takeObject(CLIPBOARD).kind).toBe('took');
      expect(balance(session)).toBe(afterFridge + sell - buy);
    },
    WALKS
  );

  test(
    'takes the Offered Object only in its trading room',
    async () => {
      const session = await inTradingRoom();
      walkToNode(session, doorway());
      expect(session.takeObject(FRIDGE).kind).toBe('notForSale');
      expect(balance(session)).toBe(OPENING_BALANCE);
    },
    WALKS
  );

  test(
    'credits a Sale whose placement is refused, and pays it again after the next bind',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      settle(session);
      // Stand an object that supplies no support where the FRIDGE would go.
      expect(session.fetchObject(NO_SUPPORT).kind).toBe('fetched');
      settle(session);
      expect(session.drop().kind).toBe('refused');
      expect(presenting(session)).toBe('system-string-9');
      expect(balance(session)).toBe(OPENING_BALANCE);
      expect(carries(session, FRIDGE)).toBe(true);
      expect(words(session)).toMatchObject({ offered: FRIDGE });
      clearMessage(session);
      // The marker names the FRIDGE in the player's hands, so a second Drop is refused.
      expect(session.drop().kind).toBe('refused');
      expect(presenting(session)).toBe('system-string-11');
      expect(balance(session)).toBe(OPENING_BALANCE);
      // Taking the other object is free: it is not the Offered Object.
      expect(session.takeObject(NO_SUPPORT).kind).toBe('took');
      expect(balance(session)).toBe(OPENING_BALANCE);
      // The next bind finds nothing in the room and clears the marker.
      rebind(session);
      walkToNode(session, TRADING_ROOM);
      expect(words(session)).toMatchObject({
        lastOffered: 0,
        offered: 0
      });
      headTo(session, FRIDGE);
      expect(words(session).quote).toBe(FRIDGE_SELL);
      expect(session.drop().kind).toBe('dropped');
      expect(balance(session)).toBe(OPENING_BALANCE + FRIDGE_SELL);
    },
    // This case walks back into the Trading Room after the second bind.
    2 * WALKS
  );

  test(
    'keeps its words across a Save and refuses a record without them',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      const identity = damoclesSaveIdentity(
        content.catalogue,
        content.presentationSha256
      );
      const saved = (schemaVersion: number, snapshot: object) =>
        JSON.stringify({
          identity,
          savedAt: '2026-11-29T08:00:00Z',
          schemaVersion,
          snapshot,
          where: damoclesWhere(session.snapshot)
        });
      const decode = (encoded: string) =>
        decodeDamoclesSave(encoded, identity, {
          catalogue: content.catalogue,
          documents: content.documents,
          poses: content.poses,
          strings: content.strings
        }).snapshot;
      const resume = session.captureResume();
      const current = decode(saved(DAMOCLES_SAVE_SCHEMA_VERSION, resume));
      expect(words(await DamoclesSession.create(content, current))).toEqual(
        resume.tradingPost!
      );
      const { tradingPost, ...older } = resume;
      void tradingPost;
      // A current Save without the words is malformed, not migrated.
      expect(() => decode(saved(DAMOCLES_SAVE_SCHEMA_VERSION, older))).toThrow(
        /tradingPost must be a record/
      );
    },
    WALKS
  );

  test(
    'binds the destination post on Atlas Travel into its trading room',
    async () => {
      const { body, position } = (await inTradingRoom()).snapshot.pose;
      const { cellUnits } = content.doc.grid;
      const target = {
        bodyId: body,
        x: position.x / cellUnits,
        z: position.z / cellUnits
      };
      await DamoclesSession.prepareAtlasTravel(content, target);
      const session = await DamoclesSession.create(content);
      expect(session.travelToAtlas(target)).toEqual({ kind: 'travelled' });
      expect(at(session)).toEqual(TRADING_ROOM);
      // Paused in the Atlas, before any step, the economy is already the post's.
      expect(words(session)).toMatchObject({
        buyRate: 18,
        offered: FRIDGE,
        quote: FRIDGE_BUY
      });
      settle(session);
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      expect(balance(session)).toBe(OPENING_BALANCE - FRIDGE_BUY);
    },
    WALKS
  );

  test(
    'refuses a BRIEFCASE Drop confirmed in the trading room while the post has an Offered Object',
    async () => {
      const session = await inTradingRoom();
      walkToNode(session, post.starts[0]!);
      // Eleven carried, the BRIEFCASE at the head, so a Drop first warns with system string 1.
      const carried = [
        'object-slot-108',
        `object-slot-${CLIPBOARD}`,
        ...[92, 178, 151, 157, 158, 180, 183, 202, 203].map(
          slot => `object-slot-${slot}`
        )
      ];
      const resume = session.captureResume();
      const loaded = await DamoclesSession.create(content, {
        ...resume,
        carried,
        residence: [
          ...resume.residence.filter(item => !carried.includes(item.instance)),
          ...carried.map(instance => ({
            instance,
            residence: {
              kind: 'carried' as const,
              placementClass: content.catalogue.instances.find(
                item => item.id === instance
              )!.placementClass!
            }
          }))
        ]
      });
      settle(loaded);
      expect(loaded.drop().kind).toBe('refused');
      expect(presenting(loaded)).toBe('system-string-1');
      clearMessage(loaded);
      walkToNode(loaded, TRADING_ROOM);
      clearMessage(loaded);
      expect(loaded.drop().kind).toBe('refused');
      expect(presenting(loaded)).toBe('system-string-11');
      expect(carries(loaded, 108)).toBe(true);
      expect(balance(loaded)).toBe(OPENING_BALANCE);
    },
    WALKS
  );

  test(
    'quotes the head again when a rotation is refused mid-scroll',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      settle(session);
      expect(session.rotateForward().kind).toBe('rotated');
      const quoted = words(session).quote;
      const resume = session.captureResume();
      expect(resume.scrollCounter).not.toBe(0);
      // A stored Quote the refresh must replace: `$04DC7A` and `$04DCFC` branch to the quote.
      const restored = await DamoclesSession.create(content, {
        ...resume,
        tradingPost: { ...resume.tradingPost!, quote: quoted + 1 }
      });
      expect(words(restored).quote).toBe(quoted + 1);
      expect(restored.rotateBackward().kind).toBe('refused');
      expect(words(restored).quote).toBe(quoted);
      expect(restored.captureResume().carried).toEqual(resume.carried);
      expect(restored.captureResume().scrollCounter).toBe(resume.scrollCounter);
    },
    WALKS
  );

  test(
    'quotes the Stale Head on entering with empty hands, and keeps it across a Save',
    async () => {
      const session = await inTradingRoom();
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      walkToNode(session, doorway());
      expect(words(session)).toMatchObject({ offered: 0, quote: 0 });
      // Put both down where the player arrived, the CLIPBOARD last: no Sale, empty hands.
      walkToNode(session, post.starts[0]!);
      settle(session);
      expect(session.drop().kind).toBe('dropped');
      settle(session);
      expect(session.drop().kind).toBe('dropped');
      expect(session.captureResume().carried).toEqual([]);
      expect(session.captureResume().stackBytes![0]).toBe(CLIPBOARD);
      walkToNode(session, TRADING_ROOM);
      // Nothing tests the count: the CLIPBOARD the last Drop left is quoted at the Sell Rate.
      expect(words(session).quote).toBe(clipboardBase * 12);
      // A rotation with nothing carried moves nothing, but quotes the Stale Head again.
      settle(session);
      expect(session.rotateForward().kind).toBe('refused');
      expect(words(session).quote).toBe(clipboardBase * 12);
      const identity = damoclesSaveIdentity(
        content.catalogue,
        content.presentationSha256
      );
      const resume = session.captureResume();
      const restored = await DamoclesSession.create(
        content,
        decodeDamoclesSave(
          JSON.stringify({
            identity,
            savedAt: '2026-11-29T08:00:00Z',
            schemaVersion: DAMOCLES_SAVE_SCHEMA_VERSION,
            snapshot: resume,
            where: damoclesWhere(session.snapshot)
          }),
          identity,
          {
            catalogue: content.catalogue,
            documents: content.documents,
            poses: content.poses,
            strings: content.strings
          }
        ).snapshot
      );
      expect(restored.captureResume().stackBytes).toEqual(resume.stackBytes);
      walkToNode(restored, doorway());
      expect(words(restored).quote).toBe(0);
      walkToNode(restored, TRADING_ROOM);
      expect(words(restored).quote).toBe(clipboardBase * 12);
    },
    // Walk back into the Trading Room both before saving and after loading.
    2 * WALKS
  );
});

/// The text every Quote Readout prints from the session's Quote.
const readout = (session: DamoclesSession) =>
  quoteReadoutText(session.snapshot.quote);

/// How many strokes `text` takes in the readout's font.
const strokes = (text: string): number =>
  [...text].reduce(
    (sum, character) =>
      sum +
      (content.catalogue.quoteReadoutGlyphs['0']![character]!.lines?.length ??
        0),
    0
  );

/// The readout meshes the session's frame draws for the post from where the player stands.
const drawn = (session: DamoclesSession, structure = post) => {
  const snapshot = session.snapshot;
  return structureMeshes(
    structure.ground,
    snapshot.pose,
    structure.negate,
    undefined,
    snapshot.structure?.regionIndex ?? null,
    undefined,
    undefined,
    'onFoot',
    quoteReadoutOf(content.surface, readout(session))
  ).filter(mesh => mesh.lines.some(line => line.colour === '#882222'));
};

/// The Quote Readout (#1027): the trading room's back wall prints the Quote, `$CD19` being the
/// formatted `$7956`. `damocles.key-west` holds the FRIDGE's `        616-50` after this bind.
describe('the Quote Readout at Snow Island', () => {
  test(
    'prints the FRIDGE on offer, holds it through a Purchase, and re-quotes once the player leaves',
    async () => {
      const session = await inTradingRoom();
      expect(readout(session)).toBe('        616-50');
      const [mesh] = drawn(session);
      expect(mesh?.lines).toHaveLength(strokes('        616-50'));
      // Bought, the FRIDGE is still the Last Offered Object: the Quote stands.
      expect(session.takeObject(FRIDGE).kind).toBe('took');
      expect(readout(session)).toBe('        616-50');
      // Leaving with nothing on offer quotes nothing, which the street side shows.
      walkToNode(session, doorway());
      expect(readout(session)).toBe('          0-00');
      // Coming back in quotes the head, the FRIDGE now at the Sell Rate: 34.25 x 12.
      walkToNode(session, TRADING_ROOM);
      expect(readout(session)).toBe('        411-00');
      expect(drawn(session)[0]?.lines).toHaveLength(strokes('        411-00'));
    },
    WALKS
  );

  test(
    'prints the HI-FI at MEGA TRADING, and its Sell-Rate Price once bought and brought back in',
    async () => {
      const arrived = await megaTrading.enter.get(
        `${megaTrading.starts[0]!.floor}:${megaTrading.starts[0]!.region}`
      )!();
      // ST Format 20 step 6 sells the GOLD first: 54,000.00 covers the HI-FI.
      const resume = arrived.captureResume();
      const session = await DamoclesSession.create(content, {
        ...resume,
        script: {
          ...resume.script,
          gameplay: { ...resume.script.gameplay, balance: 5_400_000 }
        }
      });
      walkToNode(session, TRADING_ROOM, megaTrading);
      expect(readout(session)).toBe('     40 000-00');
      expect(drawn(session, megaTrading)[0]?.lines).toHaveLength(
        strokes('     40 000-00')
      );
      expect(session.takeObject(HI_FI).kind).toBe('took');
      expect(balance(session)).toBe(1_400_000);
      expect(readout(session)).toBe('     40 000-00');
      walkToNode(session, doorway(megaTrading), megaTrading);
      expect(readout(session)).toBe('          0-00');
      // Re-entered, the HI-FI is no longer the Last Offered Object: 2,500.00 x 10.
      walkToNode(session, TRADING_ROOM, megaTrading);
      expect(readout(session)).toBe('     25 000-00');
      expect(drawn(session, megaTrading)[0]?.lines).toHaveLength(
        strokes('     25 000-00')
      );
    },
    WALKS
  );
});

/// The checkpoint cases the finding ran on the original routines at Chaldea, by the pure rules:
/// MEGA TRADING `$65` (Buy 16, Sell 10) offers the HI-FI (slot 86, 2,500.00), and the post at
/// `$64` (Buy 15, Sell 9) has no stock. GOLD is slot 155, 5,000.00.
describe('the Trading Post rules at Chaldea', () => {
  const HI_FI = 86;
  const GOLD = 155;
  const EXPLOSIVE = 75;
  const prices: Record<number, number> = {
    [EXPLOSIVE]: 12_500,
    [GOLD]: 500_000,
    [HI_FI]: 250_000
  };
  const basePriceOf = (slot: number) => prices[slot] ?? null;
  const megaTrading = () =>
    bindTradingPost({ buyRate: 16, sellRate: 10 }, HI_FI, basePriceOf);
  const sixtyFour = () =>
    bindTradingPost({ buyRate: 15, sellRate: 9 }, 0, basePriceOf);

  test('bind-mega-trading: the HI-FI is offered at 40,000.00', () => {
    expect(megaTrading()).toEqual({
      buyRate: 16,
      lastOffered: HI_FI,
      offered: HI_FI,
      quote: 4_000_000,
      sellRate: 10
    });
  });

  test('quote-held-while-offering: the GOLD is not quoted while the HI-FI is offered', () => {
    expect(quoteHead(megaTrading(), GOLD, basePriceOf).quote).toBe(4_000_000);
  });

  test('ST Format 20 step 6: the GOLD sells for 45,000.00 and the HI-FI leaves 14,000.00', () => {
    const quoted = quoteHead(sixtyFour(), GOLD, basePriceOf);
    expect(quoted.quote).toBe(4_500_000);
    const sale = sell(quoted, GOLD, 900_000);
    expect(sale).toMatchObject({ balance: 5_400_000, kind: 'sold' });
    const bought = purchase(megaTrading(), HI_FI, 5_400_000);
    expect(bought).toMatchObject({ balance: 1_400_000, kind: 'bought' });
  });

  test('purchase-unaffordable: the opening 9,000.00 cannot buy the HI-FI', () => {
    expect(purchase(megaTrading(), HI_FI, 900_000).kind).toBe('unaffordable');
  });

  test('sale-leave-requote: GOLD sold at $64 costs 75,000.00 once the player has left', () => {
    const quoted = quoteHead(sixtyFour(), GOLD, basePriceOf);
    const sale = sell(quoted, GOLD, 900_000);
    if (sale.kind !== 'sold') {
      throw new Error('the Sale was refused');
    }
    const left = leaveTradingRoom(sale.state, basePriceOf);
    expect(left.quote).toBe(7_500_000);
    expect(purchase(left, GOLD, sale.balance).kind).toBe('unaffordable');
  });

  test('purchase-leave-no-refund: the HI-FI quotes 25,000.00 at the Sell Rate after leaving', () => {
    const bought = purchase(megaTrading(), HI_FI, 5_400_000);
    if (bought.kind !== 'bought') {
      throw new Error('the Purchase was refused');
    }
    const left = leaveTradingRoom(bought.state, basePriceOf);
    expect(left).toMatchObject({ lastOffered: 0, offered: 0, quote: 0 });
    expect(quoteHead(left, HI_FI, basePriceOf).quote).toBe(2_500_000);
  });

  test('an object with no Base Price quotes nothing', () => {
    expect(quoteHead(sixtyFour(), 74, basePriceOf).quote).toBe(0);
  });

  // The retained twenty-case run `trading-post-20261129T103715Z-780e8a3b` (#1035,
  // restricted/damocles-1035): with empty hands the head byte is quoted, the fresh start's
  // EXPLOSIVE or the object the last Drop left.
  test('stale-head-sell-rate: empty hands at $64 quote the EXPLOSIVE for 1,125.00', () => {
    expect(quoteHead(sixtyFour(), EXPLOSIVE, basePriceOf).quote).toBe(112_500);
  });

  test('stale-head-buy-rate: as the Last Offered Object it quotes 1,875.00', () => {
    const state = { ...sixtyFour(), lastOffered: EXPLOSIVE };
    expect(quoteHead(state, EXPLOSIVE, basePriceOf).quote).toBe(187_500);
  });

  test('stale-head-after-last-sale: the GOLD the Sale leaves in the head byte is quoted at $26 for 45,000.00', () => {
    const sale = sell(quoteHead(sixtyFour(), GOLD, basePriceOf), GOLD, 900_000);
    expect(sale).toMatchObject({ balance: 5_400_000, kind: 'sold' });
    const twentySix = bindTradingPost(
      { buyRate: 18, sellRate: 9 },
      0,
      basePriceOf
    );
    expect(twentySix.quote).toBe(0);
    expect(quoteHead(twentySix, GOLD, basePriceOf).quote).toBe(4_500_000);
  });
});

test(
  'a failed Purchase leaves the balance, Offered Object and stack together',
  async () => {
    const session = await inTradingRoom();
    try {
      const before = session.snapshot;
      const offered = words(session);
      session.drainEffects();
      const world = session['ecs'];
      const flush = world.flush.bind(world);
      world.flush = () => {
        flush();
        throw new Error('Purchase failed');
      };
      expect(() => session.takeObject(FRIDGE)).toThrow('Purchase failed');
      expect(session.snapshot).toEqual(before);
      expect(session['tradingPost']).toEqual(offered);
      expect(session.drainEffects()).toEqual([]);
    } finally {
      await session.close();
    }
  },
  WALKS
);
