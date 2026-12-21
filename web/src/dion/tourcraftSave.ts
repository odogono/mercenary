import {
  createSessionResumePersistence,
  type SessionResumeStorage
} from '../shell/resume.ts';
import { createSlotPersistence, type SaveSlot } from '../shell/saves.ts';
import {
  TALK_SAVE_CODE_UNIT_LIMIT,
  TalkSaveRefusedError
} from '../talk/save.ts';
import { ridingTaxi } from './buses.ts';
import { int, record } from './read.ts';
import {
  DION_STORAGE,
  DionRecordRefused,
  dionRecordIdentity,
  type DionSaveRecord
} from './save.ts';
import type { DionResumeRecord } from './session.ts';
import { readTourcraftResume, type TourcraftResume } from './talk/engine.ts';
import type { TourcraftContent } from './tourcraftContent.ts';
import { bodyName } from './tourcraftIslands.ts';
import { TourcraftSession } from './tourcraftSession.ts';

/// Schema 24 already stores the NorthTalk continuation. Moving the retired
/// interpreter fields out of live state leaves the Save format unchanged,
/// so players can continue games started after the NorthTalk switch.
export const TOURCRAFT_SAVE_SCHEMA_VERSION = 24;
const MAX_BYTES = 262_144 + TALK_SAVE_CODE_UNIT_LIMIT;
const limit = (encoded: string) => {
  if (new TextEncoder().encode(encoded).length > MAX_BYTES) {
    throw new DionRecordRefused('Save exceeds the Mercenary III size limit');
  }
};
export const tourcraftWhere = (session: TourcraftSession) => {
  const s = session.snapshot;
  const name =
    s.location === 65_535 ? 'SPACE' : bodyName(session.promoted, s.location);
  const taxi = ridingTaxi(session.promoted, s.tourcraft?.buses);
  return `${name} ${s.cell & 15}-${s.cell >> 4}${s.tourcraft?.flight?.mode !== 'foot' && s.tourcraft?.flight ? (s.tourcraft.flight.pilot === 'eagle' ? ' · EAGLE' : ' · TOURCRAFT') : taxi ? ' · TAXI' : ''}`;
};

/// The two 16-bit counters advanced once per simulation tick in schema 24.
const retiredInterpreterFields = (tick: number) => ({
  hold: 150,
  pc: null,
  stack: [],
  timed: null,
  timedTarget: null,
  timerBits: (65_507 - tick) & 65_535,
  wait: (29 + tick) & 65_535
});

const decodeResume = (
  value: unknown,
  content: TourcraftContent
): TourcraftResume => {
  const resume = record(value, 'resume');
  const state = record(resume['snapshot'], 'snapshot');
  const { hold, pc, stack, timed, timedTarget, timerBits, wait, ...narrative } =
    record(state['narrative'], 'narrative');
  if (
    pc !== null ||
    !Array.isArray(stack) ||
    stack.length ||
    timed !== null ||
    timedTarget !== null
  ) {
    throw new Error('Incompatible script state. Start a New Game.');
  }
  int(hold, 'narrative.hold', 37, 65_535);
  const result = readTourcraftResume(
    { ...resume, snapshot: { ...state, narrative } },
    content
  );
  const expected = retiredInterpreterFields(result.snapshot.tick);
  if (wait !== expected.wait || timerBits !== expected.timerBits) {
    throw new Error('Invalid schema 24 narrative clock');
  }
  return result;
};

export const encodeTourcraftRecord = (
  content: TourcraftContent,
  resume: DionResumeRecord,
  where: string,
  savedAt = new Date().toISOString()
): string => {
  readTourcraftResume(resume, content);
  const { snapshot } = resume;
  const encoded = JSON.stringify({
    identity: dionRecordIdentity({
      ...content.legacy,
      contentSha256: content.contentSha256
    }),
    savedAt,
    schemaVersion: TOURCRAFT_SAVE_SCHEMA_VERSION,
    snapshot: {
      ...resume,
      snapshot: {
        ...snapshot,
        narrative: {
          ...snapshot.narrative,
          ...retiredInterpreterFields(snapshot.tick)
        }
      }
    },
    where
  });
  limit(encoded);
  return encoded;
};
export const decodeTourcraftRecord = (
  encoded: string,
  content: TourcraftContent
): DionSaveRecord<DionResumeRecord> => {
  try {
    limit(encoded);
    const r = record(JSON.parse(encoded), 'Save');
    const identity = record(r['identity'], 'identity');
    if (identity['title'] !== 'dion') {
      throw new Error(
        `a ${String(identity['title'])} record, not Mercenary III`
      );
    }
    if (r['schemaVersion'] !== TOURCRAFT_SAVE_SCHEMA_VERSION) {
      throw new Error('Incompatible prototype Save. Start a New Game.');
    }
    const expected = dionRecordIdentity({
      ...content.legacy,
      contentSha256: content.contentSha256
    });
    if (
      Object.keys(identity).length !== 4 ||
      Object.entries(expected).some(([k, v]) => identity[k] !== v)
    ) {
      throw new Error('Incompatible Mercenary III content. Start a New Game.');
    }
    if (
      Object.keys(r).length !== 5 ||
      Object.keys(r).some(
        k =>
          ![
            'schemaVersion',
            'identity',
            'savedAt',
            'where',
            'snapshot'
          ].includes(k)
      )
    ) {
      throw new Error('Invalid Save envelope');
    }
    if (
      typeof r['savedAt'] !== 'string' ||
      !Number.isFinite(Date.parse(r['savedAt'])) ||
      r['savedAt'].length > 64 ||
      typeof r['where'] !== 'string' ||
      r['where'].length > 128
    ) {
      throw new Error('Invalid Save description');
    }
    const snapshot = decodeResume(r['snapshot'], content);
    return {
      identity: expected,
      savedAt: r['savedAt'],
      schemaVersion: TOURCRAFT_SAVE_SCHEMA_VERSION,
      snapshot,
      where: r['where']
    };
  } catch (error) {
    throw new DionRecordRefused(
      error instanceof Error ? error.message : String(error)
    );
  }
};
export const readTourcraftSession = async (
  storage: SessionResumeStorage | undefined,
  content: TourcraftContent
): Promise<{ reason: string | null; session: TourcraftSession }> => {
  let saved: DionResumeRecord | undefined;
  let reason: string | null = null;
  try {
    const encoded = storage?.getItem(DION_STORAGE.resume);
    if (encoded != null) {
      saved = decodeTourcraftRecord(encoded, content).snapshot;
    }
  } catch (error) {
    reason = error instanceof Error ? error.message : String(error);
  }
  // Restoring the NorthTalk Group can still refuse a decoded record.
  // World construction failures must reach the caller, including on takeover.
  try {
    return { reason, session: await TourcraftSession.create(content, saved) };
  } catch (error) {
    if (!saved || !(error instanceof TalkSaveRefusedError)) {
      throw error;
    }
    return {
      reason: error.message,
      session: await TourcraftSession.create(content)
    };
  }
};
export const createTourcraftResumePersistence = (options: {
  content: TourcraftContent;
  onFailure: (reason: string) => void;
  session: () => TourcraftSession;
  storage: SessionResumeStorage | undefined;
}) =>
  createSessionResumePersistence({
    encode: () =>
      encodeTourcraftRecord(
        options.content,
        options.session().captureResume(),
        tourcraftWhere(options.session())
      ),
    onFailure: options.onFailure,
    storage: options.storage,
    storageKey: DION_STORAGE.resume
  });
export const createTourcraftSavePersistence = (options: {
  capture: () => { snapshot: DionResumeRecord; where: string };
  content: TourcraftContent;
  release: () => void;
  restore: (snapshot: DionResumeRecord, slot: SaveSlot) => void | Promise<void>;
  storage: Storage | undefined;
}) =>
  createSlotPersistence({
    capture: options.capture,
    decode: encoded => decodeTourcraftRecord(encoded, options.content),
    encode: (captured, savedAt) =>
      encodeTourcraftRecord(
        options.content,
        captured.snapshot,
        captured.where,
        savedAt
      ),
    release: options.release,
    restore: options.restore,
    slotKey: DION_STORAGE.save,
    storage: options.storage
  });
