import { clock, type ChapterLedger } from '../core/ledger.ts';
import type { PlaythroughTitle } from '../core/title.ts';
import { AUTHORS_COMPUTER, CHAPTER_4 } from './route.ts';

/// The steps that destroy ICARUS in time, Chapter 4's NOVABOMB and the AUTHORS COMPUTER's, and the
/// time one must leave on the impact clock for the drift to be armed (docs/research/damocles-endgame.md). Arming copies `$793C`, which counts up to zero,
/// into the drift, so the frame's drift is the clock at the moment ICARUS was destroyed, and the
/// time left then is its negation. The step's own end comes after the ending's messages.
const ICARUS_STEPS: readonly string[] = [
  CHAPTER_4.detonate.id,
  AUTHORS_COMPUTER.icarus.id
];
const ICARUS_LIMIT_SECONDS = 5990;

/// How long was left when ICARUS was destroyed, for a chapter whose ICARUS step passed.
const icarusMargin = (ledger: ChapterLedger): readonly string[] => {
  const frame = ledger.steps.find(
    step => ICARUS_STEPS.includes(step.id) && step.outcome === 'passed'
  )?.evidence?.frame;
  const left = -Number(frame?.['drift'] || Number.NaN);
  return Number.isNaN(left)
    ? []
    : [
        `When ICARUS was destroyed the impact clock had ${clock(left)} left, ${clock(left - ICARUS_LIMIT_SECONDS)} more than the ${ICARUS_LIMIT_SECONDS.toLocaleString('en')} s that ICARUS destroyed in time needs.`
      ];
};

/// The Damocles Solution Playthrough: three ST Format solutions, read from `#frame` and the
/// Damocles Panel.
export const DAMOCLES: PlaythroughTitle = {
  capture: async page => {
    const { frame, panel } = await page.evaluate(() => {
      const frame = {
        ...document.querySelector<HTMLElement>('#frame')!.dataset
      };
      const panel: Record<string, string> = {};
      for (const node of document.querySelectorAll<HTMLElement>(
        '#panel-damocles [data-field]'
      )) {
        panel[node.dataset['field']!] = (node.textContent ?? '').trim();
      }
      const inventory = document.querySelector(
        '#panel-damocles [data-panel-control=inventory]'
      );
      panel['inventory'] = (inventory?.textContent ?? '').trim();
      return { frame, panel };
    });
    const cleaned = Object.fromEntries(
      Object.entries(frame).filter(
        (entry): entry is [string, string] => entry[1] !== undefined
      )
    );
    return {
      frame: cleaned,
      panel,
      sessionSeconds: Number(cleaned['elapsed'])
    };
  },
  closing: [
    'Run time is wall-clock time from the chapter’s start to the end of each step. The panel',
    'clock is the Damocles Panel’s own clock at that moment: the time left before impact, and,',
    'once the impact has passed, the time since it, counting up.'
  ],
  id: 'damocles',
  method: [
    'A Solution Playthrough plays a published Damocles solution through the browser by player',
    'inputs alone. The solutions are hypothesis checklists, never Working-Authority Evidence',
    '([the behaviour catalogue’s research method](behavior-catalogue.md#research-method)), so',
    'a failed step is a lead until it is checked against the Working Authority. A harness gap is',
    'the steering’s failure, not the session’s; an unconfirmed lead is the session refusing a',
    'step. Triage turns a lead into a missing feature, a confirmed divergence or a solution error.'
  ],
  name: 'Damocles',
  /// Local copies and a coverage summary: `restricted/damocles-solutions/README.md`. All three
  /// win by bombing the threat: `stf14` and `stf15` drop the NOVABOMB on DAMOCLES, `stf20` on
  /// ICARUS. None covers a losing ending, the AUTHOR'S COMPUTER, the MAGIC CRYSTAL or the BOOK's
  /// ending (`stf20` only suggests reading the BOOK), so those chapters are Evidence Playthroughs.
  solutions: {
    stf14: {
      title: 'ST Format 14 (September 1990), p. 71, Leisure cheating: Damocles',
      url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf14_3.jpg'
    },
    stf15: {
      continued: 'https://stformat.com/stf15/pages_nx1500/stf15_094.jpg',
      title: 'ST Format 15 (October 1990), pp. 93–94, Neil Charley',
      url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf15_damocles.jpg'
    },
    stf20: {
      title: 'ST Format 20 (March 1991), p. 90, Tom O’Toole',
      url: 'https://www.atarimania.com/st/infos/hi_res/damocles_solution.jpg'
    }
  },
  summary: icarusMargin
};
