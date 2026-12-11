import { titleStorageKeys } from '../shell/title.ts';
import type { DionContent } from './content.ts';

/// Mercenary III's title-local Save and Session Resume identity (#648).
/// Records bind the pinned program and complete content fingerprint to a validated
/// simulation snapshot. Browser Shell storage and chooser mechanics are shared.

export const DION_TITLE = 'dion' as const;
export const DION_DESTINATION = 'metis' as const;
export const DION_STORAGE = titleStorageKeys(DION_TITLE);

export interface DionRecordIdentity {
  readonly contentSha256: string;
  readonly destination: typeof DION_DESTINATION;
  readonly programSha256: string;
  readonly title: typeof DION_TITLE;
}

export const dionRecordIdentity = (
  content: DionContent
): DionRecordIdentity => ({
  contentSha256: content.contentSha256,
  destination: DION_DESTINATION,
  programSha256: content.source.programSha256,
  title: DION_TITLE
});

export class DionRecordRefused extends Error {
  override readonly name = 'DionRecordRefused';
}

export interface DionSaveRecord<R> {
  readonly identity: DionRecordIdentity;
  readonly savedAt: string;
  readonly schemaVersion: number;
  readonly snapshot: R;
  readonly where: string;
}
