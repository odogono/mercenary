import type { PlaythroughTitle } from '../core/title.ts';
import { OFFERED_BODIES_LIST, PENDING } from './route.ts';

/// The Mercenary III Solution Playthrough: ACAR's two-part solution, with Guyart's hints where
/// ACAR leaves a gap, read from `#screen` and the Dion panel.
export const DION: PlaythroughTitle = {
  capture: async page => {
    const { frame, inventory } = await page.evaluate(() => ({
      frame: { ...document.querySelector<HTMLElement>('#screen')!.dataset },
      inventory: (
        document.querySelector(
          '#dion-panel-controls [data-panel-control=inventory]'
        )?.textContent ?? ''
      ).trim()
    }));
    const cleaned = Object.fromEntries(
      Object.entries(frame).filter(
        (entry): entry is [string, string] => entry[1] !== undefined
      )
    );
    const seconds = Number(cleaned['clock']);
    // The panel's own clock: HH-MM-SS of the day (`dion/panel.ts`).
    const day = ((seconds % 86_400) + 86_400) % 86_400;
    const clock = Number.isNaN(seconds)
      ? ''
      : [day / 3600, (day % 3600) / 60, day % 60]
          .map(part => String(Math.floor(part)).padStart(2, '0'))
          .join('-');
    return {
      frame: cleaned,
      panel: { clock, inventory },
      sessionSeconds: Number(cleaned['tick']) / 50
    };
  },
  closing: [
    'Run time is wall-clock time from the chapter’s start to the end of each step. The panel',
    'clock is the Dion panel’s own clock at that moment, the time of day in the Dion system.'
  ],
  id: 'dion',
  method: [
    'A Solution Playthrough plays a published Mercenary III solution through the browser by',
    'player inputs alone. The solutions are hypothesis checklists, never evidence about the',
    'original by the [Mercenary III research baseline](mercenary-iii-integration.md#pinned-baseline-and-source-inventory),',
    'so a failed step is a lead until it is checked against that baseline. A harness gap is the',
    'steering’s failure, not the session’s; an unconfirmed lead is the session refusing a step.',
    'Triage turns a lead into a missing feature, a confirmed divergence or a solution error.',
    '',
    `Chapters split where the solution moves to another Body. Dion offers ${OFFERED_BODIES_LIST}, covering the full ACAR/*Blow it up* route plus alternate endings (including *Discredit / Tax Swindle* on LOGOS, *Bankrupt Bil / Bacchus Casino* on BACCHUS, and *Blast Bil's Battle Craft Fleet* — last encounter on TOLOSA; the rest seeded as cleared). ACAR does not order the explosives it lists; the order here`,
    'is the harness’s own.'
  ],
  name: 'Mercenary III',
  pending: PENDING,
  /// Local copies and a coverage summary: `restricted/dion-solutions/README.md`. `acar1` is one
  /// route to the "Blow it up" ending; `acar2` is a location table with no route (objects by
  /// Body, keys, vehicles, Transporters, explosives); `guyart` covers all six endings and a
  /// per-island location list.
  solutions: {
    acar1: {
      title:
        'Australian Commodore & Amiga Review 10/10 (October 1993), p. 68, Mercenary III – The Ultimate Solution',
      url: 'https://archive.org/details/australian-commodore-and-amiga-review-the-volume-10-issue-10-1993-10-saturday-magazine-au'
    },
    acar2: {
      title:
        'Australian Commodore & Amiga Review 10/11 (November 1993), p. 68, Mercenary III Solution, Part 2',
      url: 'https://archive.org/details/australian-commodore-and-amiga-review-the-volume-10-issue-11-1993-11-saturday-magazine-au'
    },
    guyart: {
      title: 'Simon Guyart, Hints and Solutions for Mercenary III (1996)',
      url: 'http://mercenarysite.free.fr/mercen.htm'
    }
  }
};
