import { expect, test } from '@playwright/test';

import { Chapter, type SolutionStep } from '../core/ledger.ts';
import { reboard } from './flight.ts';
import {
  attribute,
  awaitMessage,
  carried,
  listenToMessages,
  number,
  watchPeaks
} from './session.ts';
import { startFrom } from './starts.ts';
import { takeOff } from './steering.ts';
import { DION } from './title.ts';

/// Evidence Playthrough for Mercenary III's *Blast Bil's Battle Craft Fleet* ending (Script `$81`
/// / `129`, `docs/research/mercenary-iii-fleet-ending.md`):
///
/// 1. Start on foot on `TOLOSA` (`$64`) beside the parked `EAGLE 9SE` (`3`), carrying
///    `KEY - EAGLE 9SE` (`181`) and `SHIELD` (`193`), with `flag $0A`, `flag $14` and `flag $16`
///    clear and `88` of the `90` Battle Craft across all 13 encounter programmes already cleared
///    in `$6E50..$6E83`, leaving `TOLOSA` Body-Entry programme `0` with `1` passive `OBSERVER`
///    (`$6E50 = 1`) and `1` hostile `ATTACK SHIP` (`$6E52 = 1`, `fleetRemaining = 2`).
/// 2. Verify firing (`KeyF`) on foot spawns no Player Projectiles (`$511E4`), then board
///    `EAGLE 9SE`, take off and hover airborne.
/// 3. Hold `KeyF` while gently sweeping pitch (`ArrowDown` / `ArrowUp`) to fire live Player
///    Projectiles (`activeProjectiles > 0`), destroy the passive `OBSERVER`
///    (`ENEMY SHIP DESTROYED    -    1 LEFT`, promoting `$6E50 → $6E52` to hostile `ATTACK SHIP`
///    with `hostileCraft >= 1`), and destroy the final hostile `ATTACK SHIP`
///    (`ENEMY SHIP DESTROYED    -    0 LEFT`, `fleetRemaining: 1 → 0`).
/// 4. Observe Script `$81` (`129`) set `flag $14` (`fleetWiped === 'true'`) and universal win
///    `flag $16` (`won === 'true'`) and play the *Blast Bil's Battle Craft Fleet* and State Hero
///    newsflash through `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` with `dead === 'false'`.

const EAGLE = 3;
const KEY_EAGLE = 181;
const SHIELD = 193;
const CLOAKING_DEVICE = 153;

const TOLOSA_OFFSET = 0x64;
/// Opening `51,009,000.00` credits minus `7,500.00` paid on Take for `CLOAKING DEVICE` (`153`).
const START_CASH = '005100150000';

const FLEET_NOTE = 'mercenary-iii-fleet-ending.md';

const STEP = {
  boardAndTakeOff: {
    cite: {
      note: FLEET_NOTE,
      section: '1. Player Projectiles, Firing & Hit Detection (ROM Disassembly)'
    },
    id: 'F.1',
    proves:
      'firing on foot spawns no Player Projectiles ($511E4), the player boarded EAGLE 9SE on TOLOSA with the Body-Entry passive OBSERVER active, took off and hovered airborne',
    says: 'Verify firing (KeyF) is refused on foot, then board the parked EAGLE 9SE on TOLOSA, take off and hover.',
    target: {
      body: 'TOLOSA'
    }
  },
  destroyFinalCraft: {
    cite: {
      note: FLEET_NOTE,
      section:
        '2. Complete Encounter Pair Table ($6E50..$6E83) & Battle Craft Fleet Counter ($52964)'
    },
    id: 'F.2',
    proves:
      'Player Projectiles launch aboard EAGLE 9SE, destroy the passive OBSERVER (ENEMY SHIP DESTROYED - 1 LEFT), promote the encounter to hostile ATTACK SHIP (hostileCraft >= 1), and destroy the final craft (fleetRemaining = 0, hostileCraft = 0, activeEncounterCraft = 0)',
    says: 'Hold KeyF while sweeping pitch (ArrowDown / ArrowUp) to fire Player Projectiles, destroy the passive OBSERVER and promote the encounter to hostile ATTACK SHIP, and destroy the final Battle Craft.',
    target: {
      body: 'TOLOSA'
    }
  },
  fleetWipedEnding: {
    cite: {
      note: FLEET_NOTE,
      section: '4. Script $81 (129, $761EC) & Unoffered Bodies Required'
    },
    id: 'F.3',
    proves:
      'wiping the final Battle Craft fires Script $81, sets flag $14 (fleetWiped) and universal win flag $16 (won), and runs the Blast Bil’s Battle Craft Fleet / State Hero newsflash through MERCENARY WINS FREEDOM OF GAMMA SYSTEM',
    says: 'Observe Script $81 set flag $14 and universal win flag $16 and play the Blast Bil’s Battle Craft Fleet and State Hero newsflash.',
    target: {
      body: 'TOLOSA'
    }
  }
} as const satisfies Record<string, SolutionStep>;

test("Evidence Playthrough: Blast Bil's Battle Craft Fleet ending ($81)", async ({
  page
}, testInfo) => {
  test.setTimeout(1_200_000);
  const setup = await startFrom(page, {
    actions: [
      // 1. Acquire KEY - EAGLE 9SE (`181`), SHIELD (`193`), and CLOAKING DEVICE (`153`) via real
      //    Take actions so hostile fire cannot kill the player or clutter the message bar while
      //    waiting for `1 LEFT` to clear before the final kill.
      { action: 'place', slot: KEY_EAGLE },
      { action: 'take', slot: KEY_EAGLE },
      { action: 'place', slot: SHIELD },
      { action: 'take', slot: SHIELD },
      { action: 'place', slot: CLOAKING_DEVICE },
      { action: 'take', slot: CLOAKING_DEVICE },
      { action: 'settle' },
      // 2. Clear 88 of the 90 Battle Craft across all 13 encounter programmes in `$6E50..$6E83`,
      //    leaving TOLOSA programme `0` with 1 passive OBSERVER and 1 hostile ATTACK SHIP.
      { action: 'fleet', pairs: { 0: [1, 1] } },
      // 3. Switch to TOLOSA (raising Body-Entry encounter `$FFFF` for programme `0`) and park
      //    EAGLE 9SE (`3`) beside the player.
      { action: 'body', name: 'TOLOSA' },
      { action: 'fetch', slot: EAGLE },
      { action: 'settle' }
    ],
    assumes: [
      'KEY - EAGLE 9SE (slot 181), SHIELD (slot 193), and CLOAKING DEVICE (slot 153, bought for 7,500.00 credits leaving 51,001,500.00 credits) acquired via real Take actions (flag $0A / $14 / $16 clear)',
      '88 of the 90 Battle Craft across the 13 encounter programmes in $6E50..$6E83 already destroyed (all 13 programmes, un-gated Location Triggers 136/137/140/142/143, PAN/THALIA/PERSEUS Body-Entry rules and the mine-site 2..5 prerequisite are verified in web/test/dion-fleet-ending.test.ts), leaving TOLOSA programme 0 with 1 passive OBSERVER ($6E50 = 1) and 1 hostile ATTACK SHIP ($6E52 = 1, fleetRemaining = 2)',
      'standing on foot on TOLOSA ($64) with Body-Entry programme 0 active and the Eagle 9SE (slot 3) parked beside the player (the console’s goto TOLOSA and fetch object)'
    ]
  });

  expect(
    setup.cash,
    '51,001,500.00 credits after buying CLOAKING DEVICE (7,500.00)'
  ).toBe(START_CASH);
  expect(await number(page, 'location'), 'standing on TOLOSA ($64)').toBe(
    TOLOSA_OFFSET
  );
  expect(await attribute(page, 'pilot'), 'on foot at start').toBe('none');
  expect(
    await number(page, 'fleet-remaining'),
    '2 Battle Craft remaining (1 passive OBSERVER + 1 hostile ATTACK SHIP)'
  ).toBe(2);
  expect(
    await attribute(page, 'fleet-wiped'),
    'flag $14 clear before wiping the fleet'
  ).toBe('false');
  expect(
    await attribute(page, 'won'),
    'universal win flag $16 clear at start'
  ).toBe('false');
  expect(
    await attribute(page, 'registered-candidate'),
    'flag $0A clear so Script $81 takes the State Hero epilogue branch'
  ).toBe('false');
  expect(await attribute(page, 'dead'), 'alive at start').toBe('false');
  const initialStack = await carried(page);
  expect(initialStack, 'KEY - EAGLE 9SE is carried').toContain(
    'KEY - EAGLE 9SE'
  );
  expect(initialStack, 'SHIELD is carried').toContain('SHIELD');

  await listenToMessages(page);

  const chapter = new Chapter(
    DION,
    page,
    testInfo,
    'ending-fleet',
    "Blast Bil's Battle Craft Fleet ending ($81)",
    setup
  );

  await chapter.step(STEP.boardAndTakeOff, async () => {
    await expect
      .poll(async () => number(page, 'active-encounter-craft'), {
        intervals: [100],
        timeout: 15_000
      })
      .toBeGreaterThanOrEqual(1);
    expect(
      await number(page, 'hostile-craft'),
      'TOLOSA Body Entry begins with passive OBSERVER (0 hostile craft)'
    ).toBe(0);

    // Hold KeyF on foot via real `page.keyboard` and verify every observed frame keeps
    // activeProjectiles at 0 (`$511E4`).
    const stopOnFootFire = await watchPeaks(page, ['active-projectiles']);
    await page.keyboard.down('KeyF');
    try {
      await page.waitForTimeout(500);
      expect(
        await number(page, 'active-projectiles'),
        'firing on foot spawns no Player Projectiles ($511E4)'
      ).toBe(0);
    } finally {
      await page.keyboard.up('KeyF');
    }
    const onFootPeaks = await stopOnFootFire();
    expect(
      onFootPeaks['active-projectiles'],
      'no Player Projectiles spawned on any frame while holding KeyF on foot'
    ).toBe(0);

    await reboard(page, setup.fetched[EAGLE]!);
    expect(await attribute(page, 'pilot'), 'aboard EAGLE 9SE').toBe('eagle');
    await takeOff(page, 400);
    await page.keyboard.press('Space');
    expect(await attribute(page, 'contact'), 'airborne in EAGLE 9SE').toBe('0');
    expect(
      await number(page, 'y'),
      'climbing clear of surface'
    ).toBeGreaterThan(400);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.destroyFinalCraft, async () => {
    // Observe peak activeProjectiles and peak hostileCraft across every frame so we catch
    // transient Player Projectiles and passive-to-hostile escalation even if the second
    // Player Projectile already in flight hits the newly spawned hostile ATTACK SHIP a few
    // frames later.
    const stopCombatPeaks = await watchPeaks(page, [
      'active-projectiles',
      'hostile-craft'
    ]);

    // Hold KeyF via real `page.keyboard` and dwell at stepped pitch angles covering both above
    // and below level (`511`) so the orbiting craft crosses the firing line well before the
    // passive OBSERVER's timer expires.
    const PITCH_TARGETS = [511, 519, 503, 527, 495, 535, 487] as const;
    const sweepUntilFleetAtMost = async (
      targetRemaining: number,
      budgetMs: number,
      dwellMs: number,
      singleShot = false
    ): Promise<void> => {
      const deadline = Date.now() + budgetMs;
      if (!singleShot) {
        await page.keyboard.down('KeyF');
      }
      try {
        let stepIndex = 0;
        while (Date.now() < deadline) {
          if ((await number(page, 'fleet-remaining')) <= targetRemaining) {
            break;
          }
          const targetPitch = PITCH_TARGETS[stepIndex % PITCH_TARGETS.length]!;
          stepIndex += 1;
          // Adjust pitch to within ±4 of targetPitch (`ArrowDown` raises nose / decreases pitch;
          // `ArrowUp` lowers nose / increases pitch).
          const adjustDeadline = Date.now() + 4000;
          let heldPitchKey: 'ArrowDown' | 'ArrowUp' | null = null;
          try {
            while (Date.now() < adjustDeadline) {
              if ((await number(page, 'fleet-remaining')) <= targetRemaining) {
                break;
              }
              const pitch = await number(page, 'pitch');
              if (Math.abs(pitch - targetPitch) <= 4) {
                break;
              }
              const wantKey = pitch > targetPitch ? 'ArrowDown' : 'ArrowUp';
              if (heldPitchKey !== wantKey) {
                if (heldPitchKey !== null) {
                  await page.keyboard.up(heldPitchKey);
                }
                await page.keyboard.down(wantKey);
                heldPitchKey = wantKey;
              }
              await page.waitForTimeout(50);
            }
          } finally {
            if (heldPitchKey !== null) {
              await page.keyboard.up(heldPitchKey);
            }
          }
          const dwellUntil = Math.min(deadline, Date.now() + dwellMs);
          while (Date.now() < dwellUntil) {
            if ((await number(page, 'fleet-remaining')) <= targetRemaining) {
              break;
            }
            if (singleShot) {
              // Fire one Player Projectile and wait for it to expire (~6 frames) so a second
              // trailing projectile cannot destroy the promoted hostile ATTACK SHIP while the
              // 4-second `1 LEFT` message is still occupying the bar.
              await page.keyboard.down('KeyF');
              await page.waitForTimeout(100);
              await page.keyboard.up('KeyF');
              await page.waitForTimeout(500);
            } else {
              await page.waitForTimeout(150);
            }
          }
        }
      } finally {
        await page.keyboard.up('ArrowUp').catch(() => {});
        await page.keyboard.up('ArrowDown').catch(() => {});
        await page.keyboard.up('KeyF').catch(() => {});
      }
    };

    // 1. Destroy the passive OBSERVER with single shots (fleetRemaining: 2 -> 1), then wait for
    //    the `$31` scroll-in plus 200-tick hold (~360 ticks) to expire so `message.busy` clears
    //    before the final kill (`$55B00` drops an ID message while the bar is still busy;
    //    `data-message` retains the non-scrolling text until overwritten).
    await sweepUntilFleetAtMost(1, 60_000, 2500, true);
    await awaitMessage(page, 'ENEMY SHIP DESTROYED    -    1 LEFT', 15_000);
    if ((await number(page, 'fleet-remaining')) > 0) {
      const readyTick = (await number(page, 'tick')) + 420;
      await expect
        .poll(async () => number(page, 'tick'), {
          intervals: [150],
          timeout: 20_000
        })
        .toBeGreaterThanOrEqual(readyTick);
      // 2. Destroy the promoted hostile ATTACK SHIP (fleetRemaining: 1 -> 0); dwell a full
      //    56-frame orbit (~5.5 s) at each pitch so the orbiting craft is guaranteed to cross
      //    the firing line.
      await sweepUntilFleetAtMost(0, 90_000, 5500);
    }

    const combatPeaks = await stopCombatPeaks();

    expect(
      combatPeaks['active-projectiles'],
      'Player Projectiles launched aboard EAGLE 9SE'
    ).toBeGreaterThanOrEqual(1);
    expect(
      combatPeaks['hostile-craft'],
      'destroying the passive OBSERVER promoted TOLOSA programme 0 to hostile ATTACK SHIP'
    ).toBeGreaterThanOrEqual(1);
    expect(
      await number(page, 'fleet-remaining'),
      'all 90 Battle Craft destroyed (fleetRemaining === 0)'
    ).toBe(0);
    await awaitMessage(page, 'ENEMY SHIP DESTROYED    -    1 LEFT', 15_000);
    await awaitMessage(page, 'ENEMY SHIP DESTROYED    -    0 LEFT', 15_000);
    expect(await number(page, 'hostile-craft')).toBe(0);
    expect(await number(page, 'active-encounter-craft')).toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.step(STEP.fleetWipedEnding, async () => {
    await expect
      .poll(async () => attribute(page, 'fleet-wiped'), {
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

    await awaitMessage(page, "NEWSFLASH - BIL'S BATTLERS BLASTED", 30_000);
    await awaitMessage(page, 'BATTLE CRAFT FLEET TOTALLY WIPED OUT', 30_000);
    await awaitMessage(page, "MERCENARY DESTROYS P C BIL'S POWER BASE", 30_000);
    await awaitMessage(page, 'P C BIL FLEES AS CREDITORS MOVE IN', 60_000);
    await awaitMessage(page, 'MERCENARY DECLARED STATE HERO', 60_000);
    await awaitMessage(page, 'MERCENARY WINS FREEDOM OF GAMMA SYSTEM', 60_000);

    await expect
      .poll(async () => attribute(page, 'script-active'), {
        intervals: [250],
        timeout: 60_000
      })
      .toBe('false');

    expect(await attribute(page, 'fleet-wiped')).toBe('true');
    expect(await attribute(page, 'won')).toBe('true');
    expect(await number(page, 'fleet-remaining')).toBe(0);
    expect(await attribute(page, 'dead')).toBe('false');
  });

  await chapter.finish();
});
