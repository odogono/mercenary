import {
  SAVE_SCHEMA_VERSION,
  SaveVersionError,
  decodeSave,
  encodeSave,
  type SaveEnvironment,
  type SaveSnapshot
} from '../session/save.ts';
import { TalkSaveRefusedError } from '../talk/save.ts';
import type { Location } from '../world/index.ts';
import type { ReadStorage, RemoveStorage, WriteStorage } from './storage.ts';

export const SESSION_RESUME_STORAGE_KEY =
  'mercenary.browser-shell.session-resume.v1';

export interface SessionResumeStorage
  extends ReadStorage, RemoveStorage, WriteStorage {}

export type SessionResumeRead =
  | { readonly kind: 'empty' }
  | { readonly kind: 'restored'; readonly snapshot: SaveSnapshot }
  | { readonly kind: 'invalid'; readonly reason: string }
  | { readonly kind: 'unavailable'; readonly reason: string };

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/// Only Targ protects a refused record until New Game or Load. Version and
/// story refusals already include that guidance for manual Saves.
const refused = (error: unknown) => ({
  kind: 'invalid' as const,
  reason:
    error instanceof SaveVersionError || error instanceof TalkSaveRefusedError
      ? error.message
      : `${reasonOf(error)} — start a New Game`
});

/// Read the one automatic recovery record without letting it become a fourth Save slot.
/// Preserve incompatible records until the player chooses a replacement.
export const readSessionResume = (
  storage: SessionResumeStorage | undefined,
  environment: SaveEnvironment
): SessionResumeRead => {
  if (storage === undefined) {
    return {
      kind: 'unavailable',
      reason: 'browser storage is unavailable'
    };
  }
  let encoded: string | null;
  try {
    encoded = storage.getItem(SESSION_RESUME_STORAGE_KEY);
  } catch (error) {
    return { kind: 'unavailable', reason: reasonOf(error) };
  }
  if (encoded === null) {
    return { kind: 'empty' };
  }
  try {
    return {
      kind: 'restored',
      snapshot: decodeSave(encoded, environment).snapshot
    };
  } catch (error) {
    return refused(error);
  }
};

/// A structurally valid snapshot can still be incompatible with the current
/// Talk Scripts. Build the candidate session before replacing live play.
export const restoreSessionResume = async <T>(
  read: SessionResumeRead,
  restore: (snapshot: SaveSnapshot) => Promise<T>
): Promise<
  | Exclude<SessionResumeRead, { kind: 'restored' }>
  | { kind: 'restored'; session: T }
> => {
  if (read.kind !== 'restored') {
    return read;
  }
  try {
    return { kind: 'restored', session: await restore(read.snapshot) };
  } catch (error) {
    return refused(error);
  }
};

export type SessionResumeCheckpoint =
  | { readonly kind: 'clean' | 'throttled' | 'written' }
  | { readonly kind: 'disabled' | 'failed'; readonly reason: string };

export interface SessionResumePersistence {
  readonly checkpoint: (force?: boolean) => SessionResumeCheckpoint;
  readonly clear: () => SessionResumeCheckpoint;
  readonly dirty: () => void;
  readonly enabled: () => boolean;
}

export interface SessionResumePersistenceOptions {
  readonly capture?: () => {
    readonly location: Location;
    readonly snapshot: SaveSnapshot;
  };
  readonly encode?: () => string;
  readonly environment?: SaveEnvironment;
  readonly now?: () => Date;
  readonly onFailure?: (reason: string) => void;
  readonly storage: SessionResumeStorage | undefined;
  readonly storageKey?: string;
  readonly time?: () => number;
}

const CHECKPOINT_INTERVAL_MILLISECONDS = 1000;

/// Maintain the durable Session Resume behind a dirty/throttled boundary.
///
/// `checkpoint(true)` is for a semantic or lifecycle boundary. It still avoids serialising a
/// clean session; callers mark a replacement or mutation dirty before asking for the flush.
export const createSessionResumePersistence = (
  options: SessionResumePersistenceOptions
): SessionResumePersistence => {
  const now = options.now ?? (() => new Date());
  const time = options.time ?? (() => performance.now());
  const storageKey = options.storageKey ?? SESSION_RESUME_STORAGE_KEY;
  let changed = false;
  let lastWrite: number | undefined;
  let disabledReason =
    options.storage === undefined
      ? 'browser storage is unavailable'
      : undefined;

  const disable = (reason: string): void => {
    disabledReason = reason;
    options.onFailure?.(reason);
  };
  const encoded = (): string => {
    if (options.encode !== undefined) {
      return options.encode();
    }
    const captured = options.capture!();
    return encodeSave({
      environment: options.environment!,
      location: captured.location,
      savedAt: now().toISOString(),
      schemaVersion: SAVE_SCHEMA_VERSION,
      snapshot: captured.snapshot
    });
  };

  return {
    checkpoint: (force = false): SessionResumeCheckpoint => {
      if (disabledReason !== undefined) {
        return { kind: 'disabled', reason: disabledReason };
      }
      if (!changed) {
        return { kind: 'clean' };
      }
      const timestamp = time();
      if (
        !force &&
        lastWrite !== undefined &&
        timestamp - lastWrite < CHECKPOINT_INTERVAL_MILLISECONDS
      ) {
        return { kind: 'throttled' };
      }
      try {
        options.storage!.setItem(storageKey, encoded());
        changed = false;
        lastWrite = timestamp;
        return { kind: 'written' };
      } catch (error) {
        const reason = reasonOf(error);
        disable(reason);
        return { kind: 'failed', reason };
      }
    },
    clear: (): SessionResumeCheckpoint => {
      if (disabledReason !== undefined) {
        return { kind: 'disabled', reason: disabledReason };
      }
      try {
        options.storage!.removeItem(storageKey);
        changed = false;
        lastWrite = undefined;
        return { kind: 'written' };
      } catch (error) {
        const reason = reasonOf(error);
        disable(reason);
        return { kind: 'failed', reason };
      }
    },
    dirty: () => {
      changed = true;
    },
    enabled: () => disabledReason === undefined
  };
};
