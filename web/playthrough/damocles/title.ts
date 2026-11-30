import type { PlaythroughTitle } from '../core/title.ts';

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
    'clock is the Damocles Panel’s own clock at that moment, the time left before impact.'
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
  solutions: {
    stf14: {
      title: 'ST Format 14 (September 1990), p. 71, Leisure cheating: Damocles',
      url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf14_3.jpg'
    },
    stf15: {
      title: 'ST Format 15 (October 1990), p. 93, Neil Charley',
      url: 'https://www.atarimania.com/st/infos/hi_res/gamebusters-stf15_damocles.jpg'
    },
    stf20: {
      title: 'ST Format 20 (March 1991), p. 90, Tom O’Toole',
      url: 'https://www.atarimania.com/st/infos/hi_res/damocles_solution.jpg'
    }
  }
};
