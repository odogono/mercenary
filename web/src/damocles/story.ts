/// One engine per session during the comparison in ADR 0101.
import type {
  DisplayCells,
  DisplaySource,
  DocumentMessageId
} from './display.ts';
import type { MessageState, SystemMessageId } from './messages.ts';
import type { Effect, ScriptRules } from './script.ts';
import type { DamoclesTalkSession } from './talk/worldPort.ts';

export const ORIGINAL_SCHEMA = 33;
export const TALK_SCHEMA = 34;
export type DamoclesSaveSchema = typeof ORIGINAL_SCHEMA | typeof TALK_SCHEMA;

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
  keyMake(code: number): void;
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
  readonly schema: DamoclesSaveSchema;
}
