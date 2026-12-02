import type { PlaythroughTitle } from '../core/title.ts';

/// The Escape from Targ Solution Playthrough: Roy Griffiths's Purchase solution and Szymon Ender's
/// Theft solution from The Mercenary Site, read from `#frame` and the Targ Benson Panel.
export const TARG: PlaythroughTitle = {
  capture: async page => {
    const { frame, panel } = await page.evaluate(() => {
      const frame = {
        ...document.querySelector<HTMLElement>('#frame')!.dataset
      };
      const panel: Record<string, string> = {};
      for (const node of document.querySelectorAll<HTMLElement>(
        '#panel-targ [data-field]'
      )) {
        panel[node.dataset['field']!] = (node.textContent ?? '').trim();
      }
      panel['clock'] = frame['clock'] ?? '';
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
    'clock is the Targ Benson Panel’s own clock at that moment, the time of day on Targ.'
  ],
  id: 'targ',
  method: [
    'A Solution Playthrough plays a published Escape from Targ solution through the browser by',
    'player inputs alone. The solutions are hypothesis checklists, never Authoritative Evidence',
    'from the pinned Atari ST Reference Build ([ADR 0098](../adr/0098-adopt-the-atari-st-edition-as-targs-reference-build.md),',
    '`research/targ-st/config/baseline.json`), so a failed step is a lead until it is checked',
    'against that Reference Build. A harness gap is the steering’s failure, not the session’s;',
    'an unconfirmed lead is the session refusing a step. Triage turns a lead into a missing',
    'feature, a confirmed divergence or a solution error.'
  ],
  name: 'Escape from Targ',
  solutions: {
    ender: {
      title:
        'Szymon Ender, Escape from Targ — Theft Solution (The Mercenary Site)',
      url: 'http://mercenarysite.free.fr/m1sol.htm'
    },
    griffiths: {
      title:
        'Roy Griffiths, Escape from Targ — Purchase Solution (The Mercenary Site)',
      url: 'http://mercenarysite.free.fr/m1sol.htm'
    }
  }
};
