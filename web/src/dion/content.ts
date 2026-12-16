import { sha256 } from '../hash/index.ts';
import type { PayloadDocument } from '../shell/title.ts';
import {
  DION_DOCUMENTS,
  checkSameCapture,
  dionDocumentPath,
  readDionHeader,
  type DionDocumentKind,
  type DionSource
} from './documents.ts';
import { readDionLogoPng } from './logoPng.ts';
import {
  readDionMessages,
  readDionScripts,
  readDionService,
  readDionSound,
  type DionMessage,
  type DionScripts,
  type DionService,
  type DionSoundProgramme
} from './narrative.ts';
import {
  readDionLogoImage,
  readDionPanelBody,
  type DionPanelDocument
} from './panelDocument.ts';
import {
  DION_PRESENTATION_PATH,
  checkCoverage,
  readDionPresentation,
  type DionPresentation
} from './presentation.ts';
import { DionDocumentError } from './read.ts';
import { readDionWorldBody, type DionWorld } from './world.ts';

/// Everything the METIS Destination loads, validated against the pinned baseline.
export interface DionContent {
  /// SHA-256 over every document's served text, in a fixed order: the content a Save
  /// or Session Resume would continue (#344's rule, as Damocles applies it).
  readonly contentSha256: string;
  readonly messages: readonly DionMessage[];
  readonly panel: DionPanelDocument;
  readonly presentation: DionPresentation;
  readonly scripts: DionScripts;
  readonly service: DionService;
  readonly sound: readonly DionSoundProgramme[];
  readonly source: DionSource;
  readonly world: DionWorld;
}

/// The session only consumes gameplay data. Original scripts remain part of
/// the validated export and its content identity.
export type DionGameplayContent = Pick<
  DionContent,
  'messages' | 'panel' | 'presentation' | 'service' | 'sound' | 'world'
>;

const labelled = <T>(pathname: string, read: () => T): T => {
  try {
    return read();
  } catch (error) {
    throw new DionDocumentError(
      `${pathname}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};

export const contentIdentity = async (
  texts: readonly string[]
): Promise<string> => sha256(texts.join('\u0000'));

/// The panel's logo PNG as served, and the path it was served at (#701).
export interface DionLogoFile {
  readonly bytes: Uint8Array;
  readonly path: string;
}

/// Read the six payload documents, the panel's logo PNG and the authored presentation,
/// refusing any that belong to another Title or baseline, or that came from a different
/// capture. The logo PNG is pinned by `panel.json`, so the content identity, which covers
/// that document's text, covers the PNG too.
export const readDionContent = async (
  documents: ReadonlyMap<DionDocumentKind, PayloadDocument>,
  presentation: PayloadDocument,
  logo: DionLogoFile
): Promise<DionContent> => {
  const headers = new Map<
    DionDocumentKind,
    ReturnType<typeof readDionHeader>
  >();
  for (const kind of DION_DOCUMENTS) {
    const document = documents.get(kind);
    if (document === undefined) {
      throw new DionDocumentError(`${dionDocumentPath(kind)} was not loaded`);
    }
    headers.set(
      kind,
      labelled(dionDocumentPath(kind), () =>
        readDionHeader(document.value, kind)
      )
    );
  }
  labelled(DION_PAYLOAD_LABEL, () =>
    checkSameCapture(
      new Map([...headers].map(([kind, header]) => [kind, header.source]))
    )
  );
  const body = (kind: DionDocumentKind) => headers.get(kind)!.body;
  const source = headers.get('world')!.source;
  const world = labelled(dionDocumentPath('world'), () =>
    readDionWorldBody(body('world'), source)
  );
  const logoPixels = await readDionLogoPng(
    labelled(dionDocumentPath('panel'), () => readDionLogoImage(body('panel'))),
    logo.bytes,
    logo.path
  ).catch((error: unknown) => {
    throw new DionDocumentError(
      error instanceof Error ? error.message : String(error)
    );
  });
  const panel = labelled(dionDocumentPath('panel'), () =>
    readDionPanelBody(body('panel'), logoPixels)
  );
  const messages = labelled(dionDocumentPath('messages'), () =>
    readDionMessages(body('messages'), 'messages')
  );
  const scripts = labelled(dionDocumentPath('scripts'), () =>
    readDionScripts(body('scripts'), 'scripts')
  );
  const sound = labelled(dionDocumentPath('sound'), () =>
    readDionSound(body('sound'), 'sound')
  );
  const service = labelled(dionDocumentPath('service'), () =>
    readDionService(body('service'), 'service')
  );
  const authored = labelled(DION_PRESENTATION_PATH, () =>
    readDionPresentation(presentation.value)
  );
  labelled(DION_PRESENTATION_PATH, () =>
    checkCoverage(
      authored,
      Object.fromEntries(DION_DOCUMENTS.map(kind => [kind, body(kind)]))
    )
  );
  return {
    contentSha256: await contentIdentity([
      ...DION_DOCUMENTS.map(kind => documents.get(kind)!.text),
      presentation.text
    ]),
    messages,
    panel,
    presentation: authored,
    scripts,
    service,
    sound,
    source,
    world
  };
};

const DION_PAYLOAD_LABEL = '/payload/dion';
