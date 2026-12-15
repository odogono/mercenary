import { expect, test } from 'bun:test';

import {
  createCore,
  defineObjectKind,
  nothing,
  shape,
  text
} from '@northtalk/ts/lean';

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
    this.messagePlaying = (saved?.started ?? 0) > 0;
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

test('resumes a scrolling prompt with its early answer exactly once', () => {
  const session = new FerrySession();
  session.talk.deliver([{ pier: 1 }]);
  session.finishLine();
  session.finishLine();
  session.talk.input('KeyY');
  const restored = new FerrySession(session.talk.captureSaveSnapshot());
  expect(restored.lines).toEqual([]);
  expect(restored.talk.inputOwner?.script).toBe('crossing');
  restored.finishLine();
  expect(restored.talk.inputOwner).toBeUndefined();
  restored.talk.advance(1);
  expect(restored.tickets).toEqual(['HARBOUR']);
});

test('the host charges the Title’s event limit before delivering a batch', () => {
  const { lines, talk } = new FerrySession(undefined, {
    events: 1,
    fuel: 10_000
  });
  expect(() =>
    talk.step(() => talk.deliver([{ pier: 1 }, { pier: 2 }]))
  ).toThrow('delivered events');
  expect(() => talk.captureSaveSnapshot()).toThrow('delivered events');
  expect(() => talk.step(() => talk.deliver([{ pier: 1 }]))).toThrow(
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

test('a changed dialogue library cannot silently discard a waiting Run', () => {
  const core = createCore();
  const group = core.newGroup({ name: 'ports' });
  group.addLibrary(
    core.compileLibrary({
      name: 'dialogue',
      source: 'on show line\n  wait 10 s\nend show',
      version: '1'
    })
  );
  const script = {
    name: 'harbour',
    source: 'use show from dialogue\non begin\n  show "HI" and wait\nend begin'
  };
  const title: TalkTitle<string> = {
    deliver: () => {},
    dialogueName: 'dialogue',
    display: { messagePlaying: false, showText: () => {} },
    grants: () => ({}),
    name: 'ports',
    scripts: [script]
  };
  const host = new TalkHost(title);
  group.load({ ...script, grants: host['grants'] });
  const restore = () =>
    new TalkHost(title, {
      dialogue: [],
      group: Buffer.from(group.save({ sources: 'external' })).toString(
        'base64'
      ),
      now: 0,
      question: null,
      started: 0
    });
  expect(restore().isQuiet).toBeTrue();
  group.broadcast({ name: 'begin' });
  group.pump(0n);
  expect(restore).toThrow('a pending Talk Script cannot continue');
});

test('a Group host error names the handlers and events in its pump', () => {
  const { talk } = new FerrySession();
  const group = talk['group'];
  const kind = defineObjectKind<string>({ name: 'dock', props: {} });
  const a = group.object(kind, 'a', 'a');
  const b = group.object(kind, 'b', 'b');
  // Each request is valid in isolation. Processing both creates a cycle.
  group.setParent(a, b);
  group.setParent(b, a);
  expect(() => talk.deliver([{ pier: 1 }])).toThrow(
    /invalid queued parent relationship.*crossing on docked.*"pier":1/
  );
});
