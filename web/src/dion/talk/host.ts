import { nothing, shape, text } from '@northtalk/ts/lean';

import {
  TalkHost,
  type MappedTalkScript,
  type TalkDisplay
} from '../../talk/host.ts';
import type { TalkSaveSnapshot } from '../../talk/save.ts';
import type { DionContent } from '../content.ts';
import {
  emptyMessage,
  startMessage,
  tickMessage,
  type DionMessageState
} from '../message.ts';
import type { DriverScriptRecord } from '../tourcraftContent.ts';
import tolosa from './tolosa.talk' with { type: 'text' };

// The first matching route names the event. The Talk Script owns whether
// the passenger has heard the special greeting and selects the fallback.
const routes = new Map([
  [0x35, 'To P C Bil HQ'],
  [0x43, 'Other TOLOSA ride']
]);

export const DION_TALK_SCRIPTS: readonly MappedTalkScript[] = [
  { name: 'tolosa', replaces: [...routes.keys()], source: tolosa }
];

type TaxiEvent =
  | { destination: number; key: number; kind: 'taxiStarted'; origin: number }
  | { kind: 'leftTaxi' };

export interface DionTalkSnapshot {
  readonly message: DionMessageState;
  readonly talk: TalkSaveSnapshot;
  readonly ticks: number;
}

const turns = new Map([
  ['greeting', 0x4_07],
  ['short glance', 0x4_0a],
  ['double glance', 0x4_10],
  ['long glance', 0x4_15]
]);

/// Comparison host only. The production session still runs TourcraftNarrative.
export class DionTalk implements TalkDisplay {
  private readonly host: TalkHost<TaxiEvent>;
  private readonly panel: DionContent['panel'];
  private readonly ticksPerSecond: number;
  private ticks: number;
  message: DionMessageState;
  messagePlaying: boolean;

  constructor(
    content: {
      readonly driverScripts: readonly DriverScriptRecord[];
      readonly legacy: Pick<DionContent, 'panel' | 'presentation'>;
    },
    turnDriver: (selector: number) => void,
    saved?: DionTalkSnapshot
  ) {
    this.panel = content.legacy.panel;
    this.ticksPerSecond = content.legacy.presentation.ticksPerSecond.value;
    this.message = saved?.message ?? emptyMessage();
    this.ticks = saved?.ticks ?? 0;
    // A line that ended between frames still owns the bar until the next frame.
    this.messagePlaying = this.message.busy || (saved?.talk.started ?? 0) > 0;
    this.host = new TalkHost<TaxiEvent>(
      {
        deliver(group, event) {
          if (event.kind === 'leftTaxi') {
            group.broadcast({ name: event.kind });
            return;
          }
          const record = content.driverScripts.find(
            r =>
              r.key === event.key &&
              (!r.origin || r.origin === event.origin) &&
              (!r.destination || r.destination === event.destination)
          );
          const route = record && routes.get(record.script);
          group.broadcast({
            args: [text(route ?? 'Elsewhere')],
            name: event.kind
          });
        },
        dialogueName: 'dialogue',
        display: this,
        grants(core) {
          const world = core.defineCapability('world', {
            turnDriver: {
              args: [shape.text],
              cost: { fuel: 1 },
              do: (_call, name) => {
                const selector = turns.get(name);
                if (selector === undefined) {
                  throw new Error(`Unknown driver head turn ${name}`);
                }
                turnDriver(selector);
                return nothing;
              },
              mode: 'immediate'
            }
          });
          return { world: world.grant('all', undefined) };
        },
        name: 'dion',
        scripts: DION_TALK_SCRIPTS
      },
      saved?.talk
    );
  }

  deliver(event: TaxiEvent): void {
    this.host.deliver([event]);
  }

  showText(line: string): void {
    const blank = !line.trim();
    this.message = startMessage(
      this.message,
      blank ? ' ' : line,
      blank ? 50 : 200
    );
    this.messagePlaying = true;
  }

  tick(): void {
    this.message = tickMessage(this.panel, this.message);
    this.ticks++;
  }

  frame(): void {
    this.messagePlaying = this.message.busy;
    this.host.advance(this.ticks / this.ticksPerSecond);
    this.ticks = 0;
  }

  captureSaveSnapshot(): DionTalkSnapshot {
    return {
      message: this.message,
      talk: this.host.captureSaveSnapshot(),
      ticks: this.ticks
    };
  }
}
