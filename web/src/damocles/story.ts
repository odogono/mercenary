/// Damocles's boundary between gameplay and NorthTalk (ADR 0101).
import type {
  DisplayCells,
  DisplaySource,
  DocumentMessageId
} from './display.ts';
import type {
  MessageRules,
  MessageState,
  SystemMessageId
} from './messages.ts';
import type { DamoclesTalkSession } from './talk/worldPort.ts';

export type Effect =
  | {
      /// `door-start` and `door-stop` are the second sound vector's door tone and noise burst
      /// (`$04C37A`, `$04C2B8`), asked for as any door starts and stops moving. `thud` is the
      /// first vector's noise `$04C630`, asked for as an on-foot step is first refused at a
      /// region edge. Aboard (#556), `bump` is `$04C470` on a refused move, `blast` (`$04C5A8`)
      /// and `splash` (`$04C016`) a hard landing on land and at sea, and `throttle` the key
      /// effect `$054848` a throttle key asks for, as a take or a drop does.
      ///
      /// The TOLOSA encounter (#581) asks for `shot` (`$04C610`) as the player fires or downs the
      /// ship, `thud` as the ship fires (`$04C630`, the same programme), and `zap` (`$04C652`) as
      /// its shot hits.
      ///
      /// A script's `if.key` asks for `answer`, the same key effect `$054848`, as the latch
      /// matches (#612), and a write to the balance asks for it as `credit` (#625).
      ///
      /// A BOOK wish arms `spell` (`$04BF5C`) itself, or `bump` for page 8 (#625).
      ///
      /// An Environmental Hazard (#1214) asks for `hazard-alarm` (`$04C16E`) as its countdown
      /// starts outdoors, and `channel-c-off` (`$04C1EE`) as it is held, ended or run out.
      ///
      /// `geiger-click` is `$04C6B2`, which the Geiger tick `$051D26` calls directly while the
      /// GEIGER COUNTER is on near the NOVABOMB (#1213).
      readonly cue:
        | 'answer'
        | 'blast'
        | 'blown-up'
        | 'bump'
        | 'channel-c-off'
        | 'credit'
        | 'door-start'
        | 'door-stop'
        | 'drop'
        | 'geiger-click'
        | 'hazard-alarm'
        | 'shot'
        | 'spell'
        | 'splash'
        | 'take'
        | 'throttle'
        | 'thud'
        | 'transporter'
        | 'zap';
      readonly type: 'sound-request';
    }
  | {
      /// A message has raised the gate and begins to scroll in, with the text it presents. The
      /// ST's VBL sounds channel A from that text as it arrives (#522).
      readonly text: string;
      readonly type: 'message';
    }
  | {
      /// `$0594A4` asked the GHETTOBLASTER's player to start (`$033F68` ← `$0100`) or to stop
      /// (← 1): its switch is on and it is carried, or no longer both (#1213).
      readonly playing: boolean;
      readonly type: 'music';
    };

export interface ScriptRules extends MessageRules {
  /// The Catalogue's `craft.noise` words, which a random skip draws from.
  readonly noise: Uint16Array;
  readonly waitFrames: number;
}

export interface StoryWorld extends DamoclesTalkSession {
  emit(effect: Effect): void;
  readonly rules: ScriptRules;
}

export interface Story<S> {
  advanceFrame(alive: boolean): void;
  readonly busy: boolean;
  capture(): S;
  readonly cells: DisplayCells;
  ending(trigger: number): void;
  keyMake(code: number): boolean;
  landed(body: number): void;
  readonly messages: MessageState<DisplaySource>;
  moved(reselected: boolean): void;
  presentSystem(id: SystemMessageId): void;
  queueRead(id: DocumentMessageId): void;
  step<T>(action: () => T): T;
  took(resident: string): void;
}

export interface Engine<S> {
  create(world: StoryWorld, saved?: S): Story<S>;
}
