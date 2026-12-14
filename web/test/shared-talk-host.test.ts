import { expect, test } from 'bun:test';

import { nothing, shape, text } from '@northtalk/ts/lean';

import { TalkHost, type TalkTitle } from '../src/talk/host.ts';
import type { TalkSaveSnapshot } from '../src/talk/save.ts';

/// A second Title with its own event, place names, display and World Port.
/// The test controls when a line finishes, independently of simulation time.
class FerrySession {
  readonly talk: TalkHost<{ pier: number }>;
  readonly lines: string[] = [];
  readonly tickets: string[] = [];
  messagePlaying = false;

  constructor(saved?: TalkSaveSnapshot) {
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
