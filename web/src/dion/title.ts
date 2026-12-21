import { sitePath } from '../shell/sitePath.ts';
import type { TitleRuntime } from '../shell/title.ts';
import type { DionPanelView } from './panel.ts';
import { DION_STORAGE, DION_TITLE } from './save.ts';
import type { DionResumeRecord, DionSnapshot } from './session.ts';
import {
  loadTourcraftContent,
  type TourcraftContent
} from './tourcraftContent.ts';
import { TourcraftSession, tourcraftPanelView } from './tourcraftSession.ts';

/// The served logo PNG (#701), the one binary file Mercenary III's content reads. Only Dion
/// reads bytes, so the shared `TitleRuntime.load` keeps its one document fetcher.
const requiredBytes = async (pathname: string): Promise<Uint8Array> => {
  const response = await fetch(sitePath(pathname));
  if (!response.ok) {
    throw new Error(`${pathname} answered HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

/// One Dion Gameplay Session from the coherent prison opening to on-foot TOLOSA.
/// Destination and shell storage remain METIS throughout the Body change.
export const dionTitle = {
  create: (content, restore?: DionResumeRecord) =>
    TourcraftSession.create(content, restore),
  load: fetch => loadTourcraftContent(fetch, requiredBytes),
  panelViewModel: tourcraftPanelView,
  slug: DION_TITLE,
  storage: DION_STORAGE
} satisfies TitleRuntime<
  DionSnapshot,
  TourcraftContent,
  DionResumeRecord,
  DionPanelView
>;
