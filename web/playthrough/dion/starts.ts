import { expect, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import type { Point } from '../core/planner.ts';
import { screen } from './session.ts';

/// A Playthrough Chapter's built start: a fresh `TourcraftSession` in the page, moved on by the
/// session's own actions to the state the earlier chapters would have left, round-tripped through
/// the Save codec and restored through the browser's ordinary Session Resume. Each assumption is
/// one line of the ledger, so it says what was given rather than earned.

export interface DionStart {
  /// The session's own actions, in order. Most act on a resident slot, as a player standing at
  /// that object would press them: `take` it, `drop` the carried head on it as the support (or
  /// directly onto the ground when `slot` is omitted), `rotate` the carried stack until `slot` is
  /// its head, or `board` it. `activate` opens the carried head, `register` types a name on the
  /// open REGISTRATION CARD and presses Return, as Chapter 3 does, and `settle` advances until
  /// any running or queued narrative script and carried-label scroll finish. Four are the Shell
  /// Console's: `place` stands the player where the object lies (`goto object`), switching Body
  /// if it lies on another; `body` switches to a named promoted Body (`switch <Body>`); `cell`
  /// stands them at a cell's centre on the bound Body (`goto <x> <z>`); and `fetch` brings the
  /// object to where the player stands (`fetch object`). `fleet` is direct state seeding on
  /// `encounter.pairBytes` (keyed by 4-aligned programme byte offset `0, 4, …, 48`) so an ending
  /// playthrough can start near the final encounter; every seeded programme is disclosed in
  /// `assumes`.
  readonly actions: readonly DionStartAction[];
  /// One line per assumption, for the ledger.
  readonly assumes: readonly string[];
}

export type DionStartAction =
  | {
      readonly action: 'board' | 'fetch' | 'place' | 'rotate' | 'take';
      readonly slot: number;
    }
  | { readonly action: 'drop'; readonly slot?: number }
  | { readonly action: 'activate' }
  | { readonly action: 'answer'; readonly key: string; readonly prompt: string }
  | { readonly action: 'body'; readonly name: string }
  | { readonly action: 'cell'; readonly x: number; readonly z: number }
  | { readonly action: 'clock'; readonly seconds: number }
  | {
      readonly action: 'fleet';
      readonly pairs: Readonly<Record<number, readonly [number, number]>>;
    }
  | { readonly action: 'floor'; readonly floor: number }
  | { readonly action: 'region'; readonly region: number }
  | { readonly action: 'register'; readonly name: string }
  | { readonly action: 'settle'; readonly timed?: boolean }
  | {
      readonly action: 'walk';
      readonly heading: number;
      readonly into: number;
    };

const RESUME_KEY = 'playthrough-dion-start';

const BUS_PASS = 103;
const TAXICARD = 104;
const ACME_UNIVERSAL = 135;
const KEY_EAGLE = 181;
const A_TO_Z = 46;
const RED_BEACON_LOCATOR = 41;
const POWERGLOVE = 157;
const CANDIDATES_LOG = 89;
const PULVIN_ORE = 127;
const EXPLOSIVE_3 = 77;
const EXPLOSIVE_4 = 76;
const EXPLOSIVE_5 = 78;
const EXPLOSIVE_6 = 79;
const EXPLOSIVE_1 = 81;
const EXPLOSIVE_2 = 75;
const JULES_TROPHY = 129;
const TIMED_DETONATOR = 145;
const EAGLE = 3;

const DROP_OPENING_ITEMS_ACTIONS: readonly DionStartAction[] = [
  // Drop BUS PASS (as Chapter 1 step 1.1 does), plus TAXICARD and ACME UNIVERSAL on METIS,
  // so the 10-slot carried stack has room for Chapters 6–9's explosives, trophy and detonator.
  { action: 'rotate', slot: BUS_PASS },
  { action: 'drop' },
  { action: 'rotate', slot: TAXICARD },
  { action: 'drop' },
  { action: 'rotate', slot: ACME_UNIVERSAL },
  { action: 'drop' }
];

const EXPLOSIVES_4_AND_5_ACTIONS: readonly DionStartAction[] = [
  // Take EXPLOSIVE 4 on CLOTHO and EXPLOSIVE 5 on GAEA.
  { action: 'place', slot: EXPLOSIVE_4 },
  { action: 'take', slot: EXPLOSIVE_4 },
  { action: 'settle' },
  { action: 'place', slot: EXPLOSIVE_5 },
  { action: 'take', slot: EXPLOSIVE_5 },
  { action: 'settle' }
];

/// Shared built-start actions through Chapter 7 step 7.1 (taking `EXPLOSIVE` 5 on GAEA) for late
/// chapters (Chapters 8–9), including the inventory drops that keep the 10-slot carried stack
/// under capacity. Callers append their own final purchases and positioning.
export const THROUGH_EXPLOSIVE_5_ACTIONS: readonly DionStartAction[] = [
  ...DROP_OPENING_ITEMS_ACTIONS,
  { action: 'take', slot: KEY_EAGLE },
  { action: 'take', slot: A_TO_Z },
  { action: 'take', slot: RED_BEACON_LOCATOR },
  { action: 'take', slot: POWERGLOVE },
  { action: 'place', slot: CANDIDATES_LOG },
  { action: 'take', slot: CANDIDATES_LOG },
  { action: 'activate' },
  { action: 'register', name: 'ACAR' },
  { action: 'settle' },
  { action: 'place', slot: PULVIN_ORE },
  { action: 'take', slot: PULVIN_ORE },
  { action: 'settle' },
  { action: 'place', slot: EXPLOSIVE_3 },
  { action: 'cell', x: 15, z: 15 },
  { action: 'fetch', slot: EAGLE },
  { action: 'region', region: 17 },
  { action: 'walk', heading: 0, into: 2 },
  {
    action: 'answer',
    key: 'KeyY',
    prompt: "IF IT'S A DEAL - JUST SAY YES? - (OK?)"
  },
  { action: 'settle' },
  { action: 'place', slot: EXPLOSIVE_3 },
  { action: 'take', slot: EXPLOSIVE_3 },
  { action: 'settle' },
  // Drop RED BEACON LOCATOR, CANDIDATE'S LOG, PULVIN ORE and A TO Z COMPUTER on ERIS once
  // Chapters 2–5 are done.
  { action: 'rotate', slot: RED_BEACON_LOCATOR },
  { action: 'drop' },
  { action: 'rotate', slot: CANDIDATES_LOG },
  { action: 'drop' },
  { action: 'rotate', slot: PULVIN_ORE },
  { action: 'drop' },
  { action: 'rotate', slot: A_TO_Z },
  { action: 'drop' },
  ...EXPLOSIVES_4_AND_5_ACTIONS
];

/// Built-start actions for Chapter 10 (the Blow it up ending): standing inside
/// `ERIS POWER GENERATION` (`18:5E`) with the `TIMED DETONATOR`, all 6 `EXPLOSIVE`s,
/// `JULES TROPHY`, `POWERGLOVE` and `KEY - EAGLE 9SE` carried (10/10 slots), the Eagle 9SE parked
/// outside `18:5E`, and universal win `flag $16` clear so Bil's hostile pursuit and Script `$7A`'s
/// Blow it up ending can fire.
export const CHAPTER_10_START_ACTIONS: readonly DionStartAction[] = [
  ...DROP_OPENING_ITEMS_ACTIONS,
  { action: 'take', slot: KEY_EAGLE },
  { action: 'take', slot: POWERGLOVE },
  // Buy EXPLOSIVE 3 (3,600.00) on ERIS, then take EXPLOSIVEs 4–6 on CLOTHO and GAEA.
  { action: 'place', slot: EXPLOSIVE_3 },
  { action: 'take', slot: EXPLOSIVE_3 },
  { action: 'settle' },
  ...EXPLOSIVES_4_AND_5_ACTIONS,
  { action: 'place', slot: EXPLOSIVE_6 },
  { action: 'take', slot: EXPLOSIVE_6 },
  { action: 'settle' },
  // Buy EXPLOSIVE 1 (5,625.00), EXPLOSIVE 2 (2,700.00) and JULES TROPHY (37,500.00) on DION.
  { action: 'place', slot: EXPLOSIVE_1 },
  { action: 'take', slot: EXPLOSIVE_1 },
  { action: 'settle' },
  { action: 'place', slot: EXPLOSIVE_2 },
  { action: 'take', slot: EXPLOSIVE_2 },
  { action: 'settle' },
  { action: 'place', slot: JULES_TROPHY },
  { action: 'take', slot: JULES_TROPHY },
  { action: 'settle' },
  // Park the Eagle outside ERIS POWER GENERATION at ERIS Capital City 14-05's centre and stand
  // at TIMED DETONATOR inside ERIS POWER GENERATION with it taken, matching Chapter 9's position
  // and carried stack on the pre-win branch.
  { action: 'place', slot: TIMED_DETONATOR },
  { action: 'cell', x: 14, z: 5 },
  { action: 'fetch', slot: EAGLE },
  { action: 'place', slot: TIMED_DETONATOR },
  { action: 'take', slot: TIMED_DETONATOR },
  { action: 'settle' }
];

/// Ledger assumptions matching `CHAPTER_10_START_ACTIONS`.
export const CHAPTER_10_START_ASSUMES: readonly string[] = [
  'the BUS PASS (as Chapter 1 step 1.1 does), TAXICARD and ACME UNIVERSAL (Chapter 10 stays on breathable Bodies ERIS and DION where airless life-support warnings do not trigger) dropped on METIS at the start',
  'KEY - EAGLE 9SE and the POWERGLOVE taken, as Chapters 1 and 2 do',
  'Chapters 3–4’s CANDIDATE’S LOG registration (flag $0A) and DAMOCLES PULVIN ORE pickup (which sets universal win flag $16 via $75F0A, permanently suppressing Bil’s hostile pursuit via $523E8 and causing Script $7A at $76094 to print "NOT MUCH POINT REALLY - YOU’VE WON ALREADY") and Chapter 5’s MINERAL TRADING 250,000,000.00-credit deal omitted so Chapter 10 starts on the Blow it up-reachable pre-win branch (flag $16 clear, flag $0A clear, 50,959,575.00 credits instead of Chapter 9’s 300,959,575.00)',
  'all six EXPLOSIVEs (slots 77, 76, 78, 79, 81 and 75) and the JULES TROPHY (slot 129) collected across ERIS, CLOTHO, GAEA and DION out of the opening 51,009,000.00 credits (50,959,575.00 credits remaining), matching the item pickups of Chapters 5–8 without Chapter 5’s 250,000,000.00 MINERAL TRADING sale',
  'the Eagle 9SE parked outside ERIS POWER GENERATION at the centre of ERIS CAPITAL CITY 14-05 (the console’s goto 14 5 and fetch object) and standing at TIMED DETONATOR (slot 145) inside ERIS POWER GENERATION with it taken (10/10 carried slots filled), matching Chapter 9’s location and carried stack on the pre-win branch'
];

/// Ledger assumptions matching `THROUGH_EXPLOSIVE_5_ACTIONS`.
export const THROUGH_EXPLOSIVE_5_ASSUMES: readonly string[] = [
  'the BUS PASS (as Chapter 1 step 1.1 does), TAXICARD and ACME UNIVERSAL (Chapters 8–9 stay on breathable Bodies where airless life-support warnings do not trigger) dropped on METIS at the start',
  'KEY - EAGLE 9SE, the A TO Z COMPUTER, the RED BEACON LOCATOR and the POWERGLOVE taken, as Chapters 1 and 2 do',
  'registered as candidate ACAR with the CANDIDATE’S LOG carried, as Chapter 3 ends',
  'the PULVIN ORE taken on DAMOCLES, having won the election on Bil’s default, as Chapter 4 ends',
  'MINERAL TRADING’s $9D offer of 250,000,000.00 credits accepted and EXPLOSIVE 3 (slot 77) purchased for 3,600.00 credits (301,005,400.00 credits remaining), as Chapter 5 ends',
  'the RED BEACON LOCATOR, CANDIDATE’S LOG, PULVIN ORE and A TO Z COMPUTER (already used in Chapters 2–5) dropped on ERIS after MINERAL TRADING so the 10-slot carried stack has room for Chapters 6–9’s explosives, trophy and detonator',
  'EXPLOSIVE 4 (slot 76) taken on CLOTHO and EXPLOSIVE 5 (slot 78) taken on GAEA, as Chapters 6 and 7 step 7.1 do'
];

export interface DionSetup extends Setup {
  /// Cash string (12-digit BCD in hundredths) restored from the round-tripped Save.
  readonly cash: string;
  /// Where each fetched object stands once the start is built, in world units.
  readonly fetched: Readonly<Record<number, Point>>;
  /// Narrative flags restored from the round-tripped Save.
  readonly flags: readonly boolean[];
}

export const startFrom = async (
  page: Page,
  start: DionStart
): Promise<DionSetup> => {
  // A fresh browser context starts with empty storage, so this first load is a New Game.
  await page.goto('/dion');
  await expect(screen(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  const built = await page.evaluate(async start => {
    const { loadTourcraftContent } =
      await import('../../src/dion/tourcraftContent.ts');
    const { TourcraftSession } =
      await import('../../src/dion/tourcraftSession.ts');
    const { decodeTourcraftRecord, encodeTourcraftRecord, tourcraftWhere } =
      await import('../../src/dion/tourcraftSave.ts');
    const { DION_STORAGE } = await import('../../src/dion/save.ts');
    const { ST_SCANCODES } = await import('../../src/dion/controls.ts');
    const { IDLE } = await import('../../src/gameCore/index.ts');
    const content = await loadTourcraftContent(
      async path => {
        const text = await (await fetch(path)).text();
        return { text, value: JSON.parse(text) };
      },
      async pathname =>
        new Uint8Array(await (await fetch(pathname)).arrayBuffer())
    );
    // The session's candidate is what a player stands facing; the seed sets it to each action's
    // object, outdoors, and lets the action run as the session would run it.
    class Seed extends TourcraftSession {
      facing(slot: number | null) {
        this.state = {
          ...this.state,
          candidate: slot === null ? null : { distance: 0, exponent: 0, slot },
          tourcraft: {
            ...this.state.tourcraft!,
            owners: {
              ...this.state.tourcraft!.owners,
              candidate: { regionFlags: 0x40_00 }
            }
          }
        };
      }
      setFleetPairs(
        pairs: Readonly<Record<number, readonly [number, number]>>
      ) {
        const tc = this.state.tourcraft!;
        const nextPairs = [...tc.encounter.pairBytes];
        for (let i = 0; i < 52; i += 2) {
          nextPairs[i] = 0;
        }
        for (const [programmeOffsetKey, [passive, hostile]] of Object.entries(
          pairs
        )) {
          const offset = Number(programmeOffsetKey);
          if (
            !Number.isInteger(offset) ||
            offset < 0 ||
            offset > 48 ||
            offset % 4 !== 0
          ) {
            throw new Error(
              `fleet start key ${programmeOffsetKey} must be a 4-aligned encounter programme byte offset (0..48)`
            );
          }
          nextPairs[offset] = passive;
          nextPairs[offset + 2] = hostile;
        }
        this.state = {
          ...this.state,
          tourcraft: {
            ...tc,
            encounter: { ...tc.encounter, pairBytes: nextPairs }
          }
        };
      }
    }
    const session = await Seed.create(content);
    try {
      const fetched: Record<number, { x: number; z: number }> = {};
      for (const step of start.actions) {
        if (step.action === 'activate') {
          session.press('activate');
          session.advance(10 * (11 / 50));
          continue;
        }
        if (step.action === 'settle') {
          const isSettled = () =>
            session.snapshot.narrative.queued === null &&
            !session.snapshot.narrative.flags[6] &&
            !session.snapshot.narrative.message.busy &&
            (!step.timed || !session.hasTimedContinuation) &&
            session.snapshot.tourcraft!.carry.scroll === 0;
          const limit = step.timed ? 8000 : 4000;
          for (let i = 0; i < limit; i += 1) {
            if (isSettled()) {
              break;
            }
            session.advance(11 / 50);
            session.drainSound();
          }
          if (!isSettled()) {
            throw new Error("the built start's settle did not finish");
          }
          continue;
        }
        if (step.action === 'register') {
          if (!session.registrationOpen) {
            throw new Error(
              "the built start's register found no open REGISTRATION CARD"
            );
          }
          for (const c of step.name) {
            session.registrationKey(ST_SCANCODES[`Key${c}`]!);
          }
          session.registrationKey(0x1c);
          session.advance(11 / 50);
          if (!session.snapshot.narrative.flags[10]) {
            throw new Error("the built start's register did not set flag 10");
          }
          continue;
        }
        if (step.action === 'body') {
          session.advance(11 / 50);
          const outcome = session.switchToBody(step.name);
          if (outcome.kind === 'declined') {
            throw new Error(
              `the built start's body ${step.name} was declined: ${outcome.reason}`
            );
          }
          session.advance(11 / 50);
          continue;
        }
        if (step.action === 'fleet') {
          session.setFleetPairs(step.pairs);
          continue;
        }
        if (step.action === 'cell') {
          session.advance(11 / 50);
          const outcome = session.teleportToCell(step.x, step.z);
          if (outcome.kind === 'refused') {
            throw new Error(
              `the built start's cell ${step.x}-${step.z} was refused: ${outcome.reason}`
            );
          }
          session.advance(11 / 50);
          continue;
        }
        if (step.action === 'clock') {
          session.advance(11 / 50);
          session.setPanelClock(step.seconds);
          session.advance(11 / 50);
          continue;
        }
        if (step.action === 'floor') {
          session.advance(11 / 50);
          const outcome = session.changeFloor(step.floor);
          if (outcome.kind === 'refused') {
            throw new Error(
              `the built start's floor ${step.floor} was refused: ${outcome.reason}`
            );
          }
          session.advance(11 / 50);
          continue;
        }
        if (step.action === 'region') {
          session.advance(11 / 50);
          const outcome = session.gotoRegion(step.region);
          if (outcome.kind === 'refused') {
            throw new Error(
              `the built start's region ${step.region} was refused: ${outcome.reason}`
            );
          }
          session.advance(11 / 50);
          continue;
        }
        if (step.action === 'walk') {
          session.intent = { ...IDLE, turn: 1 };
          for (let i = 0; i < 80; i += 1) {
            const diff =
              ((session.snapshot.heading - step.heading + 512) & 1023) - 512;
            if (Math.abs(diff) <= 8) {
              break;
            }
            session.advance(11 / 50);
            session.drainSound();
          }
          session.intent = { ...IDLE, walk: 1 };
          for (let i = 0; i < 60; i += 1) {
            if (session.snapshot.region === step.into) {
              break;
            }
            session.advance(11 / 50);
            session.drainSound();
          }
          session.intent = IDLE;
          if (session.snapshot.region !== step.into) {
            throw new Error(
              `the built start's walk did not reach region ${step.into} (ended in ${session.snapshot.region})`
            );
          }
          continue;
        }
        if (step.action === 'answer') {
          const scancode = ST_SCANCODES[step.key];
          if (scancode === undefined) {
            throw new Error(
              `the built start's answer key ${step.key} is unknown`
            );
          }
          let seen = false;
          for (let i = 0; i < 2000; i += 1) {
            if (session.snapshot.narrative.message.text.includes(step.prompt)) {
              seen = true;
              break;
            }
            session.advance(11 / 50);
            session.drainSound();
          }
          if (!seen) {
            throw new Error(
              `the built start's answer never saw prompt "${step.prompt}"`
            );
          }
          session.latchKey(scancode);
          session.advance(11 / 50);
          session.drainSound();
          continue;
        }
        if (step.action === 'rotate') {
          const stack = session.snapshot.tourcraft!.carry.stack;
          if (!stack.includes(step.slot)) {
            throw new Error(
              `the built start's rotate of slot ${step.slot} failed: it is not carried`
            );
          }
          for (let i = 0; i < stack.length; i += 1) {
            if (session.snapshot.tourcraft!.carry.stack[0] === step.slot) {
              break;
            }
            session.press('forward');
            session.advance(44 * (11 / 50));
          }
          continue;
        }
        if (step.action === 'drop' && step.slot === undefined) {
          const dropped = session.snapshot.tourcraft!.carry.stack[0];
          session.facing(null);
          session.press('drop');
          session.advance(44 * (11 / 50));
          if (
            dropped === undefined ||
            session.snapshot.tourcraft!.carry.stack.includes(dropped)
          ) {
            throw new Error(
              `the built start's direct Drop of slot ${dropped} was refused`
            );
          }
          continue;
        }
        const { action, slot } = step;
        if (action === 'place' || action === 'fetch') {
          // The console's actions wait for the opening's first frame.
          session.advance(11 / 50);
          const outcome =
            action === 'place'
              ? session.placeAtObject(slot)
              : session.fetchObject(slot);
          if (outcome.kind !== 'placed' && outcome.kind !== 'fetched') {
            throw new Error(
              `the built start's ${action} of slot ${slot} was refused: ${JSON.stringify(outcome)}`
            );
          }
          session.advance(11 / 50);
          if (action === 'fetch') {
            const resident = session.snapshot.tourcraft!.residents.find(
              r => r.slot === slot
            )!;
            fetched[slot] = {
              x: resident.position[0]!,
              z: resident.position[2]!
            };
          }
          continue;
        }
        session.facing(slot!);
        session.press(action);
        // A Take or Drop scrolls the carried label, and the next is refused until it settles.
        session.advance(
          (action === 'take' || action === 'drop' ? 44 : 1) * (11 / 50)
        );
        if (
          action === 'take' &&
          !session.snapshot.tourcraft!.carry.stack.includes(slot)
        ) {
          throw new Error(
            `the built start's Take of slot ${slot} was refused: it is not carried`
          );
        }
      }
      session.drainSound();
      const encoded = encodeTourcraftRecord(
        content,
        session.captureResume(),
        tourcraftWhere(session)
      );
      // Refused here, with the codec's own reason, rather than silently on the reload, where a
      // refused record starts a New Game.
      const restored = await TourcraftSession.create(
        content,
        decodeTourcraftRecord(encoded, content).snapshot
      );
      try {
        const flight = restored.snapshot.tourcraft!.flight;
        return {
          cash: restored.snapshot.cash,
          encoded,
          fetched,
          flags: [...restored.snapshot.narrative.flags],
          key: DION_STORAGE.resume,
          pilot:
            flight === null || flight.mode === 'foot' ? 'none' : flight.pilot,
          x: restored.snapshot.eye[0]!,
          z: restored.snapshot.eye[2]!
        };
      } finally {
        await restored.close();
      }
    } finally {
      await session.close();
    }
  }, start);
  // One init script, so nothing else can run between clearing and seeding. It seeds once: the
  // page's own Session Resume writes must stand after that.
  await page.addInitScript(
    ({ encoded, key, marker }) => {
      if (sessionStorage.getItem(marker) === null) {
        sessionStorage.setItem(marker, '1');
        localStorage.clear();
        localStorage.setItem(key, encoded);
      }
    },
    { encoded: built.encoded, key: built.key, marker: RESUME_KEY }
  );
  await page.reload();
  await expect(screen(page)).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000
  });
  // A refused record would boot a New Game, which also reaches ready: the page must stand where
  // the start was built, and aboard what it boarded.
  const shown = await screen(page).evaluate(node => ({
    pilot: node.dataset['pilot'] ?? '',
    x: Number(node.dataset['x']),
    z: Number(node.dataset['z'])
  }));
  if (
    shown.pilot !== built.pilot ||
    Math.hypot(shown.x - built.x, shown.z - built.z) > 50
  ) {
    throw new Error(
      `the built start did not restore: the page stands at ${shown.x}, ${shown.z} with pilot ${shown.pilot}, not ${built.x}, ${built.z} with ${built.pilot}`
    );
  }
  return {
    assumes: start.assumes,
    cash: built.cash,
    fetched: built.fetched,
    flags: built.flags,
    how: 'a built Session Resume record: a fresh session moved on by its own actions'
  };
};
