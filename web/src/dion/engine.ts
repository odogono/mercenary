/// Production narrative selection. The E2E server substitutes the NorthTalk
/// candidate here, including its separate Save contract.
import type { DionResumeRecord } from './session.ts';
import type { TourcraftContent } from './tourcraftContent.ts';
import {
  TourcraftNarrative,
  tourcraftNarrativeContent
} from './tourcraftNarrative.ts';
import { readTourcraftResume } from './tourcraftRestore.ts';

export interface DionEngine {
  readonly readTourcraftResume: (
    value: unknown,
    content: TourcraftContent
  ) => DionResumeRecord;
  readonly recordLimit: number;
  readonly schemaVersion: number;
  readonly sessionContent: typeof tourcraftNarrativeContent;
  readonly SessionNarrative: typeof TourcraftNarrative;
}

export const engine = {
  readTourcraftResume,
  recordLimit: 262_144,
  schemaVersion: 23,
  sessionContent: tourcraftNarrativeContent,
  SessionNarrative: TourcraftNarrative
} satisfies DionEngine;
