import { expect, test } from 'bun:test';

import { defineObjectKind, nothing, shape, text } from '@northtalk/ts/lean';

import {
  TalkHost,
  type TalkDisplay,
  type TalkTitle
} from '../src/talk/host.ts';
import { DEFAULT_REACTION_LIMITS } from '../src/talk/reactionBudget.ts';
import type { TalkSaveSnapshot } from '../src/talk/save.ts';

/// A second Title with its own event, place names, display and World Port.
/// The test controls when a line finishes, independently of simulation time.
class FerrySession implements TalkDisplay {
  readonly talk: TalkHost<{ pier: number }>;
  readonly lines: string[] = [];
  readonly tickets: string[] = [];
  messagePlaying = false;

  constructor(
    saved?: TalkSaveSnapshot,
    reactionLimits = DEFAULT_REACTION_LIMITS
  ) {
    const title: TalkTitle<{ pier: number }> = {
      deliver(group, event) {
        group.broadcast({
          args: [text(event.pier === 1 ? 'HARBOUR' : 'ISLAND')],
          name: 'docked'
        });
      },
      dialogueName: 'dialogue',
      display: this,
      grants: core => {
        const world = core.defineCapability('world', {
          book: {
            args: [shape.text],
            cost: { fuel: 1 },
            do: (_call, place) => {
              this.tickets.push(place);
              return nothing;
            },
            mode: 'immediate'
          }
        });
        return { world: world.grant('all', undefined) };
      },
      name: 'ferry',
      reactionLimits,
      scripts: [
        {
          name: 'crossing',
          source: `use report, prompt, show, clear from dialogue
on docked place
  report ["NOW AT", place] and wait
  prompt "CROSS?" and wait
  wait for pressed key where key = "Y"
  wait 1 s
  ask world to book place
  show "BOOKED" and wait
  clear and wait
end docked`
        }
      ]
    };
    this.talk = new TalkHost(title, saved);
  }

  showText(line: string): void {
    this.messagePlaying = true;
    this.lines.push(line.trim());
  }

  finishLine(): void {
    this.messagePlaying = false;
    this.talk.advance(0);
  }
}

test('a Title supplies its own events, display and world across a suspended Run', () => {
  const session = new FerrySession();
  session.talk.deliver([{ pier: 1 }]);
  expect(session.lines).toEqual(['NOW AT']);
  session.finishLine();
  session.finishLine();
  expect(session.lines).toEqual(['NOW AT', 'HARBOUR', 'CROSS?']);
  session.talk.input('KeyY');
  session.finishLine();
  session.talk.advance(0.25);

  const restored = new FerrySession(session.talk.captureSaveSnapshot());
  restored.talk.advance(0.74);
  expect(restored.tickets).toEqual([]);
  restored.talk.advance(0.01);
  expect(restored.tickets).toEqual(['HARBOUR']);
  expect(session.tickets).toEqual([]);
  restored.finishLine();
  expect(restored.lines).toEqual(['BOOKED', '']);
  restored.finishLine();
  expect(restored.talk.isQuiet).toBe(true);
});

test('Phase 1 replays a saved prompt and waits for a fresh answer', () => {
  const session = new FerrySession();
  session.talk.deliver([{ pier: 1 }]);
  session.finishLine();
  session.finishLine();
  session.talk.input('KeyY');
  // The pending answer belongs to Phase 2's Save format (ADR 0101).
  const restored = new FerrySession(session.talk.captureSaveSnapshot());
  expect(restored.lines).toEqual(['CROSS?']);
  restored.finishLine();
  restored.talk.advance(1);
  expect(restored.tickets).toEqual([]);
  restored.talk.input('KeyY');
  restored.talk.advance(1);
  expect(restored.tickets).toEqual(['HARBOUR']);
});

test('the host charges the Title’s event limit before delivering a batch', () => {
  const { lines, talk } = new FerrySession(undefined, {
    events: 1,
    fuel: 10_000
  });
  expect(() => talk.deliver([{ pier: 1 }, { pier: 2 }])).toThrow(
    'delivered events'
  );
  expect(lines).toEqual([]);
});

test('the host enforces the Title’s fuel limit', () => {
  const { talk } = new FerrySession(undefined, { events: 1, fuel: 1 });
  expect(() => talk.deliver([{ pier: 1 }])).toThrow('execution fuel');
});

test('a restored object routes messages to its own script', () => {
  const pier = defineObjectKind<string>({ name: 'pier', props: {} });
  const lines: string[] = [];
  const display: TalkDisplay = {
    messagePlaying: false,
    showText: line => lines.push(line)
  };
  const title: TalkTitle<string> = {
    deliver(group, id) {
      const owner = group.objectById(pier.name, id);
      if (owner !== undefined) {
        group.deliver(owner, { name: 'docked' });
      }
    },
    dialogueName: 'dialogue',
    display,
    grants: () => ({}),
    name: 'ports',
    objects: {
      owner: (group, script) => group.object(pier, script, script),
      resolve: (kind, id) => (kind === pier.name ? { native: id } : undefined)
    },
    scripts: ['harbour', 'island'].map(name => ({
      name,
      source: `use show from dialogue
on docked
  show "${name}" and wait
end docked`
    }))
  };
  const saved = new TalkHost(title).captureSaveSnapshot();
  const restored = new TalkHost(title, saved);
  restored.deliver(['island']);
  expect(lines).toEqual(['island']);
  expect(restored.isQuiet).toBe(true);
});
