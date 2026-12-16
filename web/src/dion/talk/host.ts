/// Dion’s NorthTalk host translates story and Taxi events, head turns and message timing.
import { list, text } from '@northtalk/ts/lean';

import { TalkHost, type TalkDisplay } from '../../talk/host.ts';
import {
  TalkSaveRefusedError,
  type TalkSaveSnapshot
} from '../../talk/save.ts';
import type { DionContent } from '../content.ts';
import {
  emptyMessage,
  startMessage,
  tickMessage,
  type DionMessageState
} from '../message.ts';
import type { DriverScriptRecord } from '../tourcraftContent.ts';
import dion from './dion.talk' with { type: 'text' };
import { DION_TALK_SCRIPTS, entries } from './scripts.ts';
import { grants, type DionWorld } from './worldPort.ts';

export { DION_TALK_SCRIPTS } from './scripts.ts';

type StoryEvent =
  | { kind: 'story'; topic: string }
  | { destination: number; key: number; kind: 'taxiStarted'; origin: number }
  | { kind: 'left' };

export interface DionTalkSnapshot {
  readonly message: DionMessageState;
  readonly messagePlaying: boolean;
  readonly talk: TalkSaveSnapshot;
  readonly ticks: number;
}

export class DionTalk implements TalkDisplay {
  private readonly host: TalkHost<StoryEvent>;
  private readonly panel: DionContent['panel'];
  private readonly ticksPerSecond: number;
  private ticks: number;
  private bar: DionMessageState;
  private playing: boolean;

  get message(): DionMessageState {
    return this.bar;
  }

  get messagePlaying(): boolean {
    return this.playing;
  }

  /// The first clear in a bulletin restores ordinary face animation.
  /// Both the clearing line and the announcement itself keep the face idle.
  get speaking(): boolean {
    return (
      this.bar.busy &&
      this.bar.text.trim().length > 0 &&
      !this.host.announcement?.every(line => line.trim().length > 0)
    );
  }

  constructor(
    content: {
      readonly driverScripts: readonly DriverScriptRecord[];
      readonly legacy: Pick<DionContent, 'panel' | 'presentation'>;
    },
    turnDriver: (selector: number) => void,
    saved: DionTalkSnapshot | undefined,
    session: DionWorld
  ) {
    this.panel = content.legacy.panel;
    this.ticksPerSecond = content.legacy.presentation.ticksPerSecond.value;
    this.bar = saved?.message ?? emptyMessage();
    this.ticks = saved?.ticks ?? 0;
    // A line that ended between frames still owns the bar until the next frame.
    this.playing = saved?.messagePlaying ?? false;
    if (
      this.playing !== this.bar.busy &&
      !(
        this.playing &&
        this.ticks > 0 &&
        this.bar.age === (this.bar.scrollsOut ? 250 : this.bar.hold)
      )
    ) {
      throw new TalkSaveRefusedError('inconsistent message bar state');
    }
    const drivers = content.driverScripts.map(record => {
      const route = entries.get(record.script);
      if (route === undefined) {
        throw new Error('Unknown Dion Driver Script ' + record.script);
      }
      return { ...record, route };
    });
    this.host = new TalkHost<StoryEvent>(
      {
        deliver(group, event) {
          if (event.kind === 'story') {
            group.broadcast({ args: [text(event.topic)], name: 'story' });
            return;
          }
          if (event.kind === 'left') {
            group.broadcast({ args: [text('Taxi')], name: event.kind });
            return;
          }
          const matching = drivers.filter(
            r =>
              r.key === event.key &&
              (!r.origin || r.origin === event.origin) &&
              (!r.destination || r.destination === event.destination)
          );
          const routes = matching.map(r => text(r.route));
          group.broadcast({
            args: [list(...routes)],
            name: event.kind
          });
        },
        dialogueName: 'dialogue',
        display: this,
        grants: core => grants(core, turnDriver, session),
        libraries: [{ name: 'dion', source: dion, version: '1' }],
        name: 'dion',
        scripts: DION_TALK_SCRIPTS
      },
      saved?.talk
    );
  }

  step(action: () => void): void {
    this.host.step(action);
  }

  deliver(event: StoryEvent): void {
    this.host.deliver([event]);
  }

  get asking(): boolean {
    return this.host.inputOwner !== undefined;
  }
  get active(): boolean {
    // deferFor uses a wait-for with a deadline. Questions also wait for
    // events, but own the display until answered, so isQuiet covers them.
    return (
      !this.host.isQuiet || this.host.hasRuns(wait => wait !== 'wait-for-any')
    );
  }

  get deferred(): boolean {
    return this.host.hasRuns(wait => wait === 'wait-for-any');
  }

  input(key: string): void {
    if (this.host.inputOwner) {
      this.host.input(key);
    }
  }

  present(line: string, hold: number, scrollsOut: boolean): boolean {
    if (this.bar.busy || this.host.inputOwner || this.host.betweenLines) {
      return false;
    }
    this.bar = startMessage(this.bar, line, hold, scrollsOut);
    this.playing = true;
    return true;
  }

  showText(line: string): void {
    // A single space is a full-length blank message at the end of the
    // opening. Dialogue clears and empty report lines have the short hold.
    const blank = line !== ' ' && !line.trim();
    this.bar = startMessage(this.message, blank ? ' ' : line, blank ? 50 : 200);
    this.playing = true;
  }

  tick(): void {
    this.bar = tickMessage(this.panel, this.message);
    this.ticks++;
  }

  frame(): void {
    this.playing = this.message.busy;
    this.host.advance(this.ticks / this.ticksPerSecond);
    this.ticks = 0;
  }

  captureSaveSnapshot(): DionTalkSnapshot {
    return {
      message: this.message,
      messagePlaying: this.playing,
      talk: this.host.captureSaveSnapshot(),
      ticks: this.ticks
    };
  }
}
