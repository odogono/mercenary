import { test, type Page } from '@playwright/test';

import type { Setup } from '../core/ledger.ts';
import {
  playAcme,
  playEmergencyEscape,
  playHeldIndoors,
  playNoAir,
  playSuits,
  playThermalUndies,
  playTooCold,
  playTooHot,
  startInMegaTradingWithTheEagle,
  startInNixon,
  startOnBacchus,
  startOnBacchusInThermalUndies,
  startOnIcarus,
  startOnIcarusInAcme,
  startOnIcarusInPressureSuit,
  startOnIcarusInSuits
} from './hazards.ts';
import { recordRun, type Playing } from './run.ts';

/// Damocles's Environmental Hazards (#1214), an Evidence Playthrough (#1215): one Playthrough
/// Chapter per hazard or protection, each from a built start on a Body that has it.

const CHAPTERS: readonly {
  readonly id: string;
  /// Most chapters stand still for the countdown; the escape crosses space first.
  readonly minutes: number;
  readonly play: (playing: Playing) => Promise<void>;
  readonly start: (page: Page) => Promise<Setup>;
  readonly title: string;
}[] = [
  {
    id: 'hazard-no-air',
    minutes: 5,
    play: playNoAir,
    start: startOnIcarus,
    title: 'No air on ICARUS: suffocated'
  },
  {
    id: 'hazard-too-hot',
    minutes: 5,
    play: playTooHot,
    start: startOnIcarusInPressureSuit,
    title: 'Too hot on ICARUS in a PRESSURE SUIT: fried'
  },
  {
    id: 'hazard-too-cold',
    minutes: 5,
    play: playTooCold,
    start: startOnBacchus,
    title: 'Too cold on BACCHUS: frozen'
  },
  {
    id: 'hazard-suits',
    minutes: 5,
    play: playSuits,
    start: startOnIcarusInSuits,
    title: 'A PRESSURE SUIT and the HEAT RESIST SUIT on ICARUS'
  },
  {
    id: 'hazard-acme-universal',
    minutes: 5,
    play: playAcme,
    start: startOnIcarusInAcme,
    title: 'The ACME UNIVERSAL on ICARUS'
  },
  {
    id: 'hazard-thermal-undies',
    minutes: 5,
    play: playThermalUndies,
    start: startOnBacchusInThermalUndies,
    title: 'THERMAL UNDIES on BACCHUS'
  },
  {
    id: 'hazard-indoors',
    minutes: 8,
    play: playHeldIndoors,
    start: startInNixon,
    title: 'Held indoors on METIS'
  },
  {
    id: 'hazard-emergency-escape',
    // A crossing of three ten-minute attempts and a ten-minute descent.
    minutes: 50,
    play: playEmergencyEscape,
    start: startInMegaTradingWithTheEagle,
    title: 'The emergency escape over TRITON'
  }
];

for (const chapter of CHAPTERS) {
  test(`Evidence Playthrough: ${chapter.title}`, async ({ page }, testInfo) => {
    test.setTimeout(chapter.minutes * 60_000);
    await recordRun(
      page,
      testInfo,
      {
        id: chapter.id,
        setup: await chapter.start(page),
        title: chapter.title
      },
      chapter.play
    );
  });
}
