/// Production narrative selection. The playthrough server substitutes the
/// NorthTalk candidate here, including its separate Save contract.
import { TourcraftNarrative } from './tourcraftNarrative.ts';

export { readTourcraftResume } from './tourcraftRestore.ts';
export const schemaVersion = 23;
export const recordLimit = 262_144;
export const SessionNarrative = TourcraftNarrative;
export { tourcraftNarrativeContent as sessionContent } from './tourcraftNarrative.ts';
