import { STREET_SPAN } from '../atlas/bodyRange.ts';
import { atlasHref } from '../atlas/state.ts';
import { browserAtlasHandoff } from '../atlas/travel.ts';
import type { EnhancedSurface } from '../enhanced/scene.ts';
import {
  describeWeather,
  weatherScale,
  weathered,
  type WeatherState
} from '../enhanced/weather.ts';
import { readGammaSystem } from '../flyover/documents.ts';
import { reportWorldCleanupFailure } from '../session/cleanup.ts';
import { SessionReplacement } from '../shell/replacement.ts';
import { sitePath } from '../shell/sitePath.ts';
import { DAMOCLES_CELL_UNITS } from './residence.ts';
import { inOneFrame } from './world.ts';

import './panelElement.ts';

import {
  FLOATS_PER_VERTEX,
  planEnhancedFrame,
  zoomedFieldOfView
} from '../enhanced/frame.ts';
import {
  ViewInterpolator,
  type BlendableView
} from '../enhanced/interpolation.ts';
import { sceneLighting, sunlight } from '../enhanced/lighting.ts';
import { IDLE } from '../gameCore/index.ts';
import {
  DEFAULT_AMBIENT_LIGHT,
  DEFAULT_CAST_SHADOWS,
  DEFAULT_SHADOW_DEPTH
} from '../settings/index.ts';
import { installAudioLifecycle } from '../shell/audioLifecycle.ts';
import { PANEL_SETTINGS, installShellChrome } from '../shell/chrome.ts';
import { FixedStepClock } from '../shell/clock.ts';
import type { ConsoleParseContext } from '../shell/console.ts';
import { storedConsoleHistory } from '../shell/consoleHistory.ts';
import { installConsole } from '../shell/consoleView.ts';
import { renderControlsPage } from '../shell/controlsView.ts';
import { assertBrowserDocument } from '../shell/documentPath.ts';
import { connectedPads, heldPadControls } from '../shell/gamepad.ts';
import {
  BrowserControlProfile,
  SKIP_MESSAGE_CODE,
  type ControlProfileActions
} from '../shell/input.ts';
import { browserKeyNames } from '../shell/keyNames.ts';
import {
  createNewGameAction,
  escapeFrom,
  installSystemMenu
} from '../shell/menu.ts';
import {
  createSessionOwnership,
  installSessionTakeoverChannel,
  type BrowserLockManager
} from '../shell/ownership.ts';
import { centreBoxPage } from '../shell/panelControls.ts';
import { installPanelScale } from '../shell/panelView.ts';
import { canvasPointer } from '../shell/pointer.ts';
import {
  createPreferences,
  enhancedStrokesOf,
  hazeScaleOf,
  titlePreferences
} from '../shell/preferences.ts';
import type { SessionResumePersistence } from '../shell/resume.ts';
import { createSessionResumeNotices } from '../shell/resumeNotices.ts';
import { routeKey, routePad, type RouterState } from '../shell/router.ts';
import { installSaveChooser } from '../shell/saveChooser.ts';
import { ALL_SLOTS } from '../shell/saves.ts';
import { installSettingsView } from '../shell/settingsView.ts';
import { installStorageWatch } from '../shell/storage.ts';
import { installSuspensionHandlers } from '../shell/suspension.ts';
import type { PayloadDocument } from '../shell/title.ts';
import { applyTypeface, loadTypography } from '../shell/typography.ts';
import { AudioWorkletTransport } from '../sound/transport.ts';
import {
  DamoclesArrivalDirector,
  arrivalHazeScale,
  skipDamoclesArrival,
  stepDamoclesFrame,
  type ArrivalEffect,
  type DamoclesArrivalEntry,
  type DronePosition
} from './arrival.ts';
import { cometCentre, impactTime } from './comet.ts';
import {
  DAMOCLES_CONSOLE_BANNER,
  damoclesMessageTranscript,
  executeDamoclesConsoleCommand,
  parseDamoclesConsoleCommand,
  type DamoclesConsoleCommand,
  type DamoclesConsoleHost
} from './console.ts';
import { craftProgram } from './craftProgram.ts';
import { readHazardEnvironment } from './hazards.ts';
import { AUTHORS_COMPUTER_SLOT } from './headCommands.ts';
import { stMakeCode } from './keys.ts';
import { DAMOCLES_MUSIC_PATH, parseDamoclesMusic } from './music.ts';
import { damoclesPanelViewModel } from './panel.ts';
import { readDamoclesPanelDocument } from './panelDocument.ts';
import { installRecoveredDamoclesPanel } from './panelView.ts';
import { damoclesRecoveredPanelView } from './panelWriter.ts';
import { DAMOCLES_PANEL_PATH } from './pitchStrip.ts';
import { computerBoxPoint, damoclesTakeTargetAt } from './pointer.ts';
import { ErisRenderer } from './renderer.ts';
import {
  createDamoclesResumePersistence,
  openDamoclesResume,
  readDamoclesResume,
  removeDamoclesResume,
  writeDamoclesResume
} from './resume.ts';
import { damoclesSaveIdentity, damoclesWhere } from './save.ts';
import { createDamoclesSavePersistence } from './saves.ts';
import {
  NOISE_BANDS,
  NOISE_ROWS,
  SIGHTS_BARS,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  noiseBands,
  presentScreen,
  sightsColour
} from './screen.ts';
import {
  DamoclesSession,
  NEW_GAME_VIEW_EXPONENT,
  type DamoclesScreen
} from './session.ts';
import { DAMOCLES_SUN, skyPass, spaceSkyPass } from './sky.ts';
import {
  DamoclesSoundPresenter,
  type DamoclesSoundCommand,
  type DamoclesSoundDocument
} from './sound.ts';
import { starViewOf, type StarRoutine } from './stars.ts';
import { damoclesTitle } from './title.ts';
import { DAMOCLES_TITLE_PATH, loadDamoclesTitleLogo } from './titleLogo.ts';
import { quoteReadoutText } from './tradingPost.ts';

/// The Damocles Gameplay Session's document (ADR 0043, ADR 0044, ADR 0099).
///
/// Loads none of Targ's Data Payload. System Menu, Saves, Shell Console and the audio transport
/// are the shared Browser Shell host; Damocles plays its own recovered Arrival (`arrival.ts`)
/// outside Save state before handing over to `DamoclesSession` at `02-47-28`.

/// The Catalogue instance of the DAMOCLES FILE, resident slot 151.
const DAMOCLES_FILE = 'object-slot-151';

/// A value as upper-case hex of `digits` digits, as the research notes print bytes and words.
const hex = (value: number, digits: number): string =>
  value.toString(16).toUpperCase().padStart(digits, '0');

const surface = document.getElementById('game-surface')!;
const chrome = installShellChrome(surface, {
  atlasLabel: 'Gamma Atlas',
  catalogueLabel: 'Damocles catalogue',
  logo: { name: 'DAMOCLES', typeface: 'damocles' },
  menuTitle: 'DAMOCLES',
  settings: PANEL_SETTINGS
});
const keys = damoclesTitle.storage;
const status = document.getElementById('status')!;
const failure = document.getElementById('failure')!;
const arrivalSkip = document.getElementById(
  'arrival-skip'
) as HTMLButtonElement;
const canvas = document.getElementById('frame') as HTMLCanvasElement;
const noiseCanvas = document.getElementById('frame-noise') as HTMLCanvasElement;
const sightsCanvas = document.getElementById(
  'frame-sights'
) as HTMLCanvasElement;
const panelSection = document.getElementById('panel')!;
const panelScale = document.getElementById('panel-scale')!;
const panelRoot = document.getElementById('panel-damocles')!;

const requiredJson = async (pathname: string): Promise<PayloadDocument> => {
  const response = await fetch(pathname);
  if (!response.ok) {
    throw new Error(`${pathname} answered HTTP ${response.status}`);
  }
  const text = await response.text();
  try {
    return { text, value: JSON.parse(text) };
  } catch (error) {
    throw new Error(
      `${pathname} is not JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};

let animation: number | undefined;
let running = true;
let disposeSession = (): void => {};
const replacement = new SessionReplacement();
let ownershipGeneration = 0;
const invalidate = () => {
  ownershipGeneration++;
  replacement.invalidate();
};
let stopSound = (): void => {};

const fail = (error: unknown): void => {
  if (!running) {
    return;
  }
  running = false;
  disposeSession();
  if (animation !== undefined) {
    cancelAnimationFrame(animation);
  }
  stopSound();
  canvas.hidden = true;
  panelSection.hidden = true;
  status.hidden = true;
  failure.hidden = false;
  failure.textContent = error instanceof Error ? error.message : String(error);
};

try {
  assertBrowserDocument(location.pathname, 'damocles');
  document.documentElement.dataset['title'] = damoclesTitle.slug;
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  const [loaded, [system, environment], titleLogo, panelDocument, music] =
    await Promise.all([
      damoclesTitle.load(requiredJson),
      // The Gamma System document also carries the Bodies' environment bytes (#1214).
      requiredJson(sitePath('/payload/damocles/system.json')).then(
        document =>
          [
            readGammaSystem(document.value),
            readHazardEnvironment(document.value)
          ] as const
      ),
      requiredJson(DAMOCLES_TITLE_PATH).then(document =>
        loadDamoclesTitleLogo(
          document.value,
          new URL(sitePath('/payload/'), location.href)
        )
      ),
      requiredJson(DAMOCLES_PANEL_PATH).then(document =>
        readDamoclesPanelDocument(document.value)
      ),
      // The GHETTOBLASTER's tune (#1213). Without it the game plays on, and the GHETTOBLASTER is
      // silent.
      requiredJson(DAMOCLES_MUSIC_PATH)
        .then(document => parseDamoclesMusic(document.value))
        .catch(() => null),
      loadTypography()
    ]);
  if (panelDocument.programSha256 !== loaded.catalogue.source.programSha256) {
    throw new Error(
      `${DAMOCLES_PANEL_PATH}: program identity does not match the Catalogue`
    );
  }
  if (titleLogo.logo.programSha256 !== loaded.catalogue.source.programSha256) {
    throw new Error(
      `${DAMOCLES_TITLE_PATH}: program identity does not match the Catalogue`
    );
  }
  chrome.showLogo(titleLogo.image);
  // The range scan in space reads the comet where the impact clock has moved it (#558).
  const content = {
    ...loaded,
    aToZ: panelDocument.aToZ,
    cometAt: (
      clock: number,
      endgame: { readonly drift: number | null; readonly passed: boolean }
    ) => cometCentre(system.comet, impactTime(clock, loaded.doc.time), endgame),
    environment
  };
  applyTypeface(document.documentElement, 'damocles');
  panelRoot.dataset['rendition'] = 'damocles';
  const identity = damoclesSaveIdentity(
    content.catalogue,
    content.presentationSha256
  );
  const handoff = browserAtlasHandoff();
  try {
    handoff.clearPlayer();
  } catch {
    /* Opening the Atlas will explain unavailable storage. */
  }
  let travelToken = new URL(location.href).searchParams.get('atlasTravel');
  let atlasBusy = travelToken !== null;
  let atlasNotice = '';
  const keyNames = browserKeyNames();
  const notices = createSessionResumeNotices({ keyNames });
  const showResumeFailure = (reason: string): void => {
    notices.couldNotResume(
      /start a new game\.?$/i.test(reason)
        ? reason
        : `${reason}. Load a Save or start a New Game.`
    );
  };
  let handleOwnershipLost = invalidate;
  const browserLocks =
    navigator.locks === undefined
      ? undefined
      : (navigator.locks as unknown as BrowserLockManager);
  const ownership = createSessionOwnership({
    locks: browserLocks,
    name: keys.lock,
    onLost: () => handleOwnershipLost()
  });
  let retired = false;
  disposeSession = () => {
    retired = true;
    invalidate();
    ownership.release();
  };
  window.addEventListener('pagehide', () => disposeSession(), { once: true });
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      location.reload();
    }
  });
  let ownershipOutcome = await ownership.claim();
  if (retired) {
    ownership.release();
    throw new Error('Page closed during startup');
  }
  const decodedResume =
    ownershipOutcome.kind === 'owned'
      ? readDamoclesResume(storage, identity, {
          catalogue: content.catalogue,
          documents: content.documents,
          poses: content.poses,
          strings: content.strings
        })
      : ({ kind: 'empty' } as const);
  let opened = await openDamoclesResume(decodedResume, content);
  if (
    ownershipOutcome.kind === 'owned' &&
    !ownership.mayPersist() &&
    !retired
  ) {
    await opened.session.close().catch(reportWorldCleanupFailure);
    ownershipOutcome = { kind: 'blocked' };
    opened = await openDamoclesResume({ kind: 'empty' }, content);
  }
  let session = opened.session;
  if (retired) {
    await session.close().catch(reportWorldCleanupFailure);
    throw new Error('Page closed during startup');
  }
  let checkpointOnExit = (): void => {};
  disposeSession = () => {
    if (retired) {
      return;
    }
    retired = true;
    invalidate();
    if (running) {
      checkpointOnExit();
    }
    ownership.release();
    void session.close().catch(reportWorldCleanupFailure);
  };
  const resumeRead = opened.read;

  let protectResume =
    resumeRead.kind === 'invalid' ||
    (travelToken !== null &&
      (resumeRead.kind === 'unavailable' ||
        ownershipOutcome.kind === 'unsupported'));
  let applyAudioPreferences = (_preferences: {
    readonly audioMuted: boolean;
    readonly audioVolume: number;
  }): void => {};
  // Turning Extended Controls off levels the view Free Look left tilted (ADR 0059).
  let applyControlPreferences = (_preferences: {
    readonly extendedControls: boolean;
  }): void => {};
  const preferences = createPreferences({
    location: titlePreferences('damocles'),
    onChange: changed => {
      applyAudioPreferences(changed);
      applyControlPreferences(changed);
    },
    storage,
    surface
  });
  const noiseWords = content.catalogue.craft?.noise.words ?? new Uint16Array();
  const makeArrival = (entry: DamoclesArrivalEntry): DamoclesArrivalDirector =>
    new DamoclesArrivalDirector({
      doc: content.doc,
      entry,
      noiseWords,
      strings: content.strings,
      system
    });
  // Play automatically on first boot when no Session Resume exists; bypass completely when
  // Session Resume is present (ADR 0099).
  let arrival = makeArrival(
    resumeRead.kind === 'restored' || protectResume ? 'done' : 'fresh'
  );
  const renderer = new ErisRenderer(
    canvas,
    {
      cullBackFaces: content.doc.rendering.cullBackFaces,
      ...(content.doc.lighting.shadows ? { lighting: true } : {})
    },
    () =>
      fail(
        new Error(
          'The graphics context was lost. Reload the page to restore Damocles.'
        )
      )
  );
  canvas.hidden = false;
  panelSection.hidden = false;
  installPanelScale(panelSection, panelScale, (target, onResize) => {
    new ResizeObserver(onResize).observe(target);
  });
  let commitAction = (_action: () => unknown): void => {};

  // The transport reports a failed audio graph once and carries on in silence.
  let audioUnavailable = false;
  const sound = new DamoclesSoundPresenter(
    new AudioWorkletTransport<DamoclesSoundCommand, DamoclesSoundDocument>(
      {
        ...(music === null
          ? {}
          : {
              music: { ...music, addressZero: music.addressZero.bytes }
            }),
        vblHertz: content.doc.time.vblHertz
      },
      {
        onFailure: () => {
          audioUnavailable = true;
          notices.audioUnavailable();
        },
        processor: 'damocles-ym',
        workletUrl: sitePath('/src/damocles/soundWorklet.ts')
      }
    )
  );
  stopSound = () => sound.dispose();
  applyAudioPreferences = changed => {
    sound.setMuted(changed.audioMuted);
    sound.setVolume(changed.audioVolume);
  };
  applyAudioPreferences(preferences.current());

  /// A tally of the Sound Cues the session asked for, as they are drained, and apart from it a
  /// count of the messages whose tone it asked for. They prove requests, not audible output:
  /// #301 reads the tally to see one take ask for exactly one sound, and the presenter's own
  /// state is published beside it.
  const cueTally = new Map<string, number>();
  let messageTones = 0;
  // The GHETTOBLASTER's gate as the session last asked for it (#1213).
  let musicPlaying = false;
  // Every message the bar shows is logged to the Shell Console once it is installed.
  let writeConsole = (_lines: readonly string[]): void => {};
  const drainEffects = (): void => {
    const effects = session.drainEffects();
    for (const effect of effects) {
      if (effect.type === 'message') {
        messageTones += 1;
        writeConsole(damoclesMessageTranscript(effect.text));
      } else if (effect.type === 'music') {
        musicPlaying = effect.playing;
      } else {
        cueTally.set(effect.cue, (cueTally.get(effect.cue) ?? 0) + 1);
      }
    }
    sound.present(effects, snapshot.elapsed);
  };
  // Arrival presentation stays outside session cue tallies: its sounds and messages play through
  // the browser audio presenter and console transcript without altering `data-damocles-cues` or
  // `data-damocles-message-tones`.
  const presentArrivalEffects = (
    effects: readonly ArrivalEffect[],
    descent: DronePosition | null
  ): void => {
    for (const effect of effects) {
      if (effect.type === 'message') {
        writeConsole(damoclesMessageTranscript(effect.text));
      }
    }
    sound.presentArrival(effects, descent);
  };

  // Both take paths, the key and the pointer, come through here. Taking the DAMOCLES FILE shows
  // its recovered keypad instructions (trigger 6); the notice names the keys a laptop has.
  const take = (): void =>
    commitAction(() => {
      if (
        session.take().kind === 'took' &&
        session.snapshot.carried[0] === DAMOCLES_FILE
      ) {
        notices.headCommandKeys();
      }
    });

  // Fire is the held level `firing`, and a Damocles Lift is ridden by the Floor keys through
  // `liftKey`. NorthTalk owns prompt answers. Only the pre-play Arrival
  // can be skipped, using Space or gamepad BACK.
  const controlActions: ControlProfileActions = {
    drop: () => commitAction(() => session.drop()),
    extendedControls: () => preferences.current().extendedControls,
    headCommand: command => commitAction(() => session.headCommand(command)),
    keyMake: code => {
      const make = stMakeCode(code);
      if (make !== undefined && canAdvancePlay() && session.keyMake(make)) {
        checkpointChangedResume();
      }
    },
    keypadDigit: digit => commitAction(() => session.keypadDigit(digit)),
    leaveCraft: () => commitAction(() => session.leave()),
    liftKey: floor => {
      if (!session.inLift) {
        return false;
      }
      commitAction(() => session.rideLift(floor));
      return true;
    },
    transporterKey: digit => {
      if (!session.inTransporter) {
        return false;
      }
      commitAction(() => session.transporterKey(digit));
      return true;
    },
    // The shared profile reads only whether the player is aboard. Its numeric slot is Targ's
    // identity, so the Damocles instance id is only translated here, at the boundary.
    occupancy: () => {
      const occupancy = session.occupancy;
      return occupancy.kind === 'onFoot'
        ? occupancy
        : {
            kind: 'aboard',
            slot: Number(/\d+$/.exec(occupancy.instance)?.[0] ?? 0)
          };
    },
    reach: action => {
      if (action === 'take') {
        take();
      } else if (action === 'board') {
        commitAction(() => session.board());
      }
    },
    // Free Look is never saved, so levelling it has nothing to drain or checkpoint.
    recentreLook: () => session.recentreLook(),
    // The ST's Esc aboard (`$055822`), which the Browser Shell keeps for the System Menu.
    launch: () => commitAction(() => session.launchCraft()),
    rotateStack: direction =>
      commitAction(() =>
        direction === 'forward'
          ? session.rotateForward()
          : session.rotateBackward()
      ),
    // The throttle keys as the ST scancodes the table at `$0557D6` is indexed by: `1`–`9`
    // are `$02`–`$0A`, `0` is `$0B`, `F1`–`F10` are `$3B`–`$44` and Space is `$39` (#556).
    shutThrottle: () => commitAction(() => session.throttleKey(0x39)),
    // The pad's shoulder buttons press a notch's own key (ADR 0059), as Targ's step its ladder.
    throttleNotchStep: direction =>
      commitAction(() => session.throttleNotchStep(direction)),
    throttleNotchValue: notch =>
      commitAction(() => session.throttleKey(notch === 10 ? 0x0b : notch + 1)),
    throttleReverseNotch: notch =>
      commitAction(() => session.throttleKey(0x3a + notch)),
    throttleStep: delta =>
      commitAction(() => session.throttleScale(delta > 0 ? 1 : -1))
  };
  // The run mode is Session State, so a Save, a reload and an Atlas move all keep it.
  const controls = new BrowserControlProfile(controlActions, {
    running: () => session.running,
    toggleRunning: () => commitAction(() => session.toggleRunning())
  });
  const clock = new FixedStepClock();
  // The Enhanced view aboard, drawn between craft passes (ADR 0078). Leaving or reaching a
  // Body cuts it, and so does the Pose moving into another island's frame (ADR 0095).
  const views = new ViewInterpolator<BlendableView>(
    (from, to) =>
      from.pose.body === to.pose.body &&
      (from.eye == null) === (to.eye == null) &&
      inOneFrame(from.pose.position, to.pose.position, DAMOCLES_CELL_UNITS)
  );
  let viewSession = session;
  const release = (): void => {
    controls.releaseAll();
    clock.reset();
    session.intent = IDLE;
    session.firing = false;
  };
  applyControlPreferences = changed => {
    if (!changed.extendedControls) {
      session.recentreLook();
    }
  };
  installSuspensionHandlers(window, document, release);

  let snapshot = session.snapshot;
  let publish = (): void => {};
  const makeResumePersistence = (): SessionResumePersistence =>
    createDamoclesResumePersistence({
      identity,
      onFailure: notices.failed,
      session: () => session,
      storage: ownership.mayPersist() ? storage : undefined
    });
  let resumePersistence = makeResumePersistence();
  const sessionAvailable = (): boolean =>
    !replacement.pending && !atlasBusy && ownership.mayAdvance();
  const mayMutateSession = (): boolean => sessionAvailable() && !protectResume;
  // An ECS fault leaves the previous checkpoint as the recovery point.
  // Keep Load and New Game available even when it happened outside a frame.
  const recoverFault = (error: unknown): boolean => {
    if (session.failure === undefined || error !== session.failure) {
      return false;
    }
    protectResume = true;
    release();
    menu.show('menu');
    notices.couldNotResume(session.failure.message);
    return true;
  };
  commitAction = (action: () => unknown): void => {
    if (!mayMutateSession()) {
      return;
    }
    try {
      action();
      snapshot = session.snapshot;
    } catch (error) {
      if (recoverFault(error)) {
        return;
      }
      throw error;
    }
    drainEffects();
    resumePersistence.dirty();
    resumePersistence.checkpoint(true);
    publish();
  };
  const checkpointChangedResume = (force = true): void => {
    if (
      replacement.pending ||
      protectResume ||
      arrival.isActive() ||
      !ownership.mayPersist()
    ) {
      return;
    }
    resumePersistence.dirty();
    resumePersistence.checkpoint(force);
  };
  const flushResume = (): void => {
    if (!protectResume && !arrival.isActive() && ownership.mayPersist()) {
      resumePersistence.checkpoint(true);
    }
  };
  checkpointOnExit = flushResume;
  const canAdvancePlay = (): boolean =>
    menu.layer() === 'none' && mayMutateSession();
  const completeArrival = (): void => {
    if (document.activeElement === arrivalSkip) {
      arrivalSkip.blur();
    }
    controls.releaseAll();
    views.reset();
    snapshot = session.snapshot;
    // Silence any Arrival drone or message tone and align the audio timebase with handover.
    sound.reset(snapshot.elapsed);
    checkpointChangedResume(true);
    publish();
  };
  const skipArrival = (): void => {
    skipDamoclesArrival({
      arrival,
      canAdvance: canAdvancePlay,
      clock,
      onHandover: completeArrival
    });
  };
  arrivalSkip.addEventListener('click', () => {
    skipArrival();
  });

  const audio = installAudioLifecycle({
    document,
    ownership,
    presenter: sound,
    window
  });
  const menu = installSystemMenu({
    onLayer: layer => {
      audio.layerChanged(layer);
      arrivalSkip.hidden = !arrival.isActive() || layer !== 'none';
      if (arrivalSkip.hidden && document.activeElement === arrivalSkip) {
        arrivalSkip.blur();
      }
      if (layer === 'controls') {
        renderControlsPage(
          chrome.pages.controls,
          controls.describe(session.inLift, keyNames)
        );
      }
      if (layer === 'menu') {
        notices.menuOpened();
        checkpointChangedResume();
      }
    },
    pages: chrome.pages,
    release,
    surface
  });
  if (ownershipOutcome.kind === 'blocked') {
    menu.show('ownership');
  }

  /// All fallible session reads precede a durable Atlas write or New Game
  /// deletion. Publish synchronously and retire the previous World afterwards.
  const prepareSession = (
    next: DamoclesSession,
    entry: DamoclesArrivalEntry,
    source: 'atlas' | 'load' | 'new' | 'takeover'
  ): (() => void) => {
    const nextArrival = makeArrival(entry);
    const nextSnapshot = next.snapshot;
    return () => {
      const previous = session;
      session = next;
      arrival = nextArrival;
      snapshot = nextSnapshot;
      void previous.close().catch(reportWorldCleanupFailure);
      if (protectResume) {
        notices.dismiss();
        if (source !== 'takeover' && travelToken !== null) {
          clearTravelToken();
        }
      }
      protectResume = false;
      atlasNotice = '';
      views.reset();
      sound.reset(arrival.isActive() ? 0 : snapshot.elapsed);
      musicPlaying = false;
      if (source === 'load' && ownership.mayPersist()) {
        resumePersistence.dirty();
        resumePersistence.checkpoint(true);
      }
    };
  };

  const clearTravelToken = () => {
    travelToken = null;
    atlasBusy = false;
    const url = new URL(location.href);
    url.searchParams.delete('atlasTravel');
    history.replaceState(null, '', url.pathname + url.search);
  };

  const persistence = createDamoclesSavePersistence({
    capture: () => {
      if (!mayMutateSession()) {
        throw new Error('Load a Save or choose New Game before saving.');
      }
      return {
        snapshot: session.captureResume(),
        where: damoclesWhere(session.snapshot)
      };
    },
    catalogue: content.catalogue,
    documents: content.documents,
    identity,
    poses: content.poses,
    release,
    restore: saved =>
      replacement.run(
        () => !atlasBusy && ownership.mayAdvance(),
        async () => {
          release();
          await DamoclesSession.prepare(content, saved);
          return { session: await DamoclesSession.create(content, saved) };
        },
        candidate => {
          const install = prepareSession(candidate.session, 'done', 'load');
          return () => {
            install();
            shellConsole.write(['— LOADED SLOT —']);
            menu.show('none');
            publish();
          };
        }
      ),
    slotKey: keys.save,
    storage,
    strings: content.strings
  });
  installStorageWatch(window, ALL_SLOTS.map(keys.save), persistence.dismiss);
  installSaveChooser({ page: chrome.pages.saves, persistence });

  const openAtlas = async (): Promise<void> => {
    if (!mayMutateSession() || !ownership.mayPersist()) {
      atlasNotice =
        'Atlas unavailable: restore or start a game in the owning tab first.';
      return;
    }
    atlasBusy = true;
    release();
    try {
      const current = session.snapshot;
      const body = system.bodies.find(
        item => `body-${item.sourceIndex}` === current.pose.body
      );
      if (!body) {
        throw new Error('The current Body is not in the Atlas.');
      }
      const player = {
        bodyId: body.id,
        destroyedBodies: current.destroyedBodies,
        heading: current.pose.heading,
        x: current.pose.position.x / current.surface.grid.cellUnits,
        z: current.pose.position.z / current.surface.grid.cellUnits
      };
      if (!ownership.mayPersist()) {
        throw new Error('Session ownership changed.');
      }
      handoff.rememberPlayer(player);
      resumePersistence.dirty();
      const checkpoint = resumePersistence.checkpoint(true);
      if (checkpoint.kind === 'failed' || checkpoint.kind === 'disabled') {
        throw new Error(checkpoint.reason);
      }
      const href = atlasHref({
        bodyId: body.id,
        instanceId: null,
        islandId: null,
        level: 'body',
        placeId: null,
        view: { span: STREET_SPAN, x: player.x, z: player.z }
      });
      // A departing document may survive in browser history, but must stop owning play.
      ownership.release();
      location.assign(href);
    } catch (error) {
      atlasBusy = false;
      atlasNotice = `Atlas could not open: ${error instanceof Error ? error.message : String(error)}`;
      publish();
    }
  };
  document.getElementById('menu-atlas')!.addEventListener('click', event => {
    event.preventDefault();
    void openAtlas();
  });

  const applyAtlasTravel = async (): Promise<void> => {
    if (travelToken === null) {
      atlasBusy = false;
      return;
    }
    if (!ownership.mayPersist() && ownershipOutcome.kind !== 'unsupported') {
      return;
    }
    const token = travelToken;
    const generation = ownershipGeneration;
    atlasBusy = true;
    release();
    try {
      if (protectResume || !ownership.mayPersist()) {
        throw new Error(
          'Restore a valid Save or explicitly choose New Game before travelling.'
        );
      }
      const target = handoff.peek(token);
      if (!target) {
        throw new Error(
          'This travel request has expired. Return to the Atlas to choose a pin.'
        );
      }
      atlasNotice = 'Preparing Atlas destination…';
      await replacement.run(
        ownership.mayPersist,
        async () => {
          const saved = session.captureResume();
          await DamoclesSession.prepareAtlasTravel(content, target);
          return { session: await DamoclesSession.create(content, saved) };
        },
        ({ session: candidate }) => {
          const outcome = candidate.travelToAtlas(target);
          if (outcome.kind === 'declined') {
            throw new Error(outcome.reason);
          }
          const install = prepareSession(candidate, 'done', 'atlas');
          if (!handoff.consume(token)) {
            throw new Error('This travel request has expired.');
          }
          try {
            writeDamoclesResume(storage, identity, candidate);
          } catch (error) {
            protectResume = true;
            throw new Error(
              `Arrival could not be saved. Reload to resume your previous game. ${error instanceof Error ? error.message : String(error)}`
            );
          }
          return () => {
            install();
            atlasNotice = 'Arrived at Atlas pin.';
          };
        }
      );
    } catch (error) {
      if (generation !== ownershipGeneration) {
        return;
      }
      atlasNotice = `Atlas travel refused: ${error instanceof Error ? error.message : String(error)}`;
      menu.show('menu');
    } finally {
      if (generation === ownershipGeneration) {
        if (!protectResume) {
          clearTravelToken();
        }
        atlasBusy = false;
        publish();
      }
    }
  };

  type DamoclesConsoleDeps = ConsoleParseContext & DamoclesConsoleHost;
  // Weather over the Body's Haze (ADR 0090): picked from Body Time each frame, never stored.
  // The `weather` console command pins it for tests; the pin is not saved.
  let weatherOverride: WeatherState | null = null;
  const weatherWhere = () => {
    const localDays = session.bodyDays();
    const current = session.snapshot;
    return localDays === null ||
      current.surface.atmosphere?.hazeHalfDistance == null
      ? null
      : { body: current.pose.body, localDays };
  };
  const weatheredSurface = <S extends EnhancedSurface>(
    surface: S,
    body: string
  ): S => {
    const localDays = session.bodyDays();
    const hazeScale = hazeScaleOf(preferences.current());
    return localDays === null && weatherOverride === null && hazeScale === 1
      ? surface
      : {
          ...surface,
          atmosphere: weathered(
            surface.atmosphere,
            weatherScale(body, localDays ?? 0, weatherOverride) * hazeScale
          )
        };
  };
  const consoleHost: DamoclesConsoleDeps = {
    cellsPerAxis: () => content.doc.grid.cellsPerAxis,
    objectActions: () => 'selected',
    openAtlas: () => {
      void openAtlas();
    },
    report: lines => writeConsole(lines),
    // Damocles object slots run 1 through 255, sparsely. Targ's contiguous `objects.length`
    // has no counterpart here, so the bound is the slot byte's range.
    objectSlots: () => 256,
    pads: () => navigator.getGamepads?.() ?? [],
    persistence,
    preferences,
    session: () => session,
    setWeather: weather => {
      weatherOverride = weather;
    },
    typeface: face => {
      applyTypeface(document.documentElement, face, {
        key: keys.typeface,
        storage
      });
    },
    weather: () => describeWeather(weatherWhere(), weatherOverride)
  };
  const shellConsole = installConsole<
    DamoclesConsoleDeps,
    DamoclesConsoleCommand
  >(chrome.console, consoleHost, release, {
    banner: DAMOCLES_CONSOLE_BANNER,
    execute: (command, deps) => {
      if (
        !sessionAvailable() ||
        (protectResume && command.kind !== 'load' && command.kind !== 'help')
      ) {
        return ['Restore a Save or choose New Game before continuing.'];
      }
      let lines: readonly string[];
      try {
        lines = executeDamoclesConsoleCommand(command, deps);
        if (protectResume) {
          // Help and asynchronous Load need no reads from a stopped World.
          return lines;
        }
        snapshot = session.snapshot;
      } catch (error) {
        if (recoverFault(error)) {
          return [session.failure!.message];
        }
        throw error;
      }
      drainEffects();
      views.reset();
      if (
        command.kind === 'dropObject' ||
        command.kind === 'fetchObject' ||
        command.kind === 'floor' ||
        command.kind === 'getObject' ||
        command.kind === 'gotoCell' ||
        command.kind === 'save' ||
        command.kind === 'setTime' ||
        command.kind === 'setImpact' ||
        command.kind === 'setRate' ||
        command.kind === 'switchBody'
      ) {
        checkpointChangedResume();
      }
      publish();
      return lines;
    },
    parse: (line, deps) =>
      parseDamoclesConsoleCommand(line, deps.cellsPerAxis()),
    persistence: storedConsoleHistory(storage, keys.consoleHistory)
  });
  writeConsole = shellConsole.write;

  handleOwnershipLost = () => {
    invalidate();
    sound.reset(snapshot.elapsed);
    sound.suspend();
    release();
    shellConsole.close();
    notices.ownership('SESSION OPENED ELSEWHERE');
    chrome.pages.ownership.querySelector<HTMLElement>(
      '.chrome-title'
    )!.textContent = 'SESSION OPENED ELSEWHERE';
    menu.show('ownership');
  };

  switch (ownershipOutcome.kind) {
    case 'blocked':
      notices.ownership('SESSION ACTIVE IN ANOTHER TAB');
      break;
    case 'owned':
      if (resumeRead.kind === 'restored') {
        notices.resumed();
      } else if (resumeRead.kind === 'invalid') {
        showResumeFailure(resumeRead.reason);
        menu.show('menu');
      } else if (resumeRead.kind === 'unavailable') {
        notices.failed(resumeRead.reason);
      }
      break;
    case 'unsupported':
      notices.ownershipUnavailable();
      break;
  }

  installSettingsView({
    onPresentationChange: () => publish(),
    page: chrome.pages.settings,
    preferences,
    root: document.documentElement,
    storage,
    typefaceKey: keys.typeface
  });

  const takeover = installSessionTakeoverChannel({
    mayPersist: () => ownership.mayPersist(),
    name: keys.ownershipChannel,
    onYield: () => {
      flushResume();
      ownership.release();
      handleOwnershipLost();
    }
  });

  const newGame = createNewGameAction(() => {
    const generation = ownershipGeneration;
    void replacement
      .run(
        () => !atlasBusy && ownership.mayAdvance(),
        async () => {
          release();
          return { session: await DamoclesSession.create(content) };
        },
        candidate => {
          const install = prepareSession(candidate.session, 'fresh', 'new');
          if (ownership.mayPersist()) {
            removeDamoclesResume(storage);
          }
          return () => {
            install();
            shellConsole.write(['— NEW GAME —']);
            menu.show('none');
            publish();
          };
        }
      )
      .catch((error: unknown) => {
        if (generation === ownershipGeneration) {
          notices.failed(
            error instanceof Error ? error.message : String(error)
          );
        }
      });
  });
  const refreshNewGame = (): void => {
    chrome.newGame.textContent = newGame.armed()
      ? 'CONFIRM NEW GAME'
      : 'NEW GAME';
    chrome.newGame.classList.toggle('armed', newGame.armed());
  };
  chrome.newGame.addEventListener('click', () => {
    newGame.press();
    refreshNewGame();
  });
  chrome.newGame.addEventListener('blur', () => {
    newGame.disarm();
    refreshNewGame();
  });

  chrome.takeOver.addEventListener('click', async () => {
    chrome.takeOver.disabled = true;
    const generation = ownershipGeneration;
    try {
      const yielded = await takeover.requestCooperativeTakeover();
      if (retired || generation !== ownershipGeneration) {
        return;
      }
      let outcome = yielded
        ? await ownership.claim()
        : await ownership.takeOver();
      if (
        outcome.kind === 'blocked' &&
        !retired &&
        generation === ownershipGeneration
      ) {
        outcome = await ownership.takeOver();
      }
      if (retired || generation !== ownershipGeneration) {
        ownership.release();
        return;
      }
      if (outcome.kind !== 'owned') {
        return;
      }
      resumePersistence = makeResumePersistence();
      await replacement.run(
        ownership.mayPersist,
        () => {
          const decoded = readDamoclesResume(storage, identity, {
            catalogue: content.catalogue,
            documents: content.documents,
            poses: content.poses,
            strings: content.strings
          });
          return openDamoclesResume(decoded, content);
        },
        ({ read, session: next }) => {
          const protectedRecord =
            read.kind === 'invalid' ||
            (travelToken !== null && read.kind === 'unavailable');
          const install = protectedRecord
            ? undefined
            : prepareSession(
                next,
                read.kind === 'restored' ? 'done' : 'fresh',
                'takeover'
              );
          return () => {
            if (install === undefined) {
              protectResume = true;
              void next.close().catch(reportWorldCleanupFailure);
            } else {
              install();
            }
            notices.dismiss();
            if (read.kind === 'restored') {
              notices.resumed();
            }
            if (read.kind === 'invalid') {
              showResumeFailure(read.reason);
            }
            if (read.kind === 'unavailable') {
              notices.failed(read.reason);
            }
            chrome.pages.ownership.querySelector<HTMLElement>(
              '.chrome-title'
            )!.textContent = 'SESSION ACTIVE IN ANOTHER TAB';
            menu.show(protectResume ? 'menu' : 'none');
          };
        }
      );
      if (generation === ownershipGeneration) {
        await applyAtlasTravel();
      }
    } catch (error) {
      if (generation === ownershipGeneration) {
        ownership.release();
        handleOwnershipLost();
        notices.failed(error instanceof Error ? error.message : String(error));
      }
    } finally {
      chrome.takeOver.disabled = false;
    }
  });

  const routerState = (): RouterState => ({
    chromeFocus: document.activeElement?.closest('[data-shell-chrome]') != null,
    console: shellConsole.isOpen() ? 'open' : 'closed',
    layer: menu.layer(),
    opening: arrival.isActive() ? 'arrival' : 'none'
  });

  /// Whether a pointer action may reach the session: the same gate a key meets on its way to the
  /// game.
  const pointerMayAct = (): boolean => {
    const state = routerState();
    return (
      !state.chromeFocus &&
      state.console === 'closed' &&
      state.layer === 'none' &&
      state.opening === 'none' &&
      canAdvancePlay()
    );
  };

  /// The presentation as `$7964`'s scale exponent draws it (#628): only the field of view moves.
  const zoomedDocs = new Map<number, typeof content.doc>();
  const zoomedDoc = (exponent: number): typeof content.doc => {
    if (exponent === NEW_GAME_VIEW_EXPONENT) {
      return content.doc;
    }
    let doc = zoomedDocs.get(exponent);
    if (doc === undefined) {
      doc = {
        ...content.doc,
        camera: {
          ...content.doc.camera,
          verticalFieldOfViewDegrees: zoomedFieldOfView(
            content.doc.camera.verticalFieldOfViewDegrees,
            exponent
          )
        }
      };
      zoomedDocs.set(exponent, doc);
    }
    return doc;
  };

  const pointerTakeTarget = (event: MouseEvent): string | undefined => {
    const pointer = canvasPointer(canvas, {
      x: event.clientX,
      y: event.clientY
    });
    // While a document is open the world view's clicks page it, so nothing there is a take.
    if (pointer === undefined || !pointerMayAct() || session.documentOpen) {
      return undefined;
    }
    return damoclesTakeTargetAt(
      snapshot,
      zoomedDoc(snapshot.viewExponent).camera,
      { height: canvas.height, width: canvas.width },
      pointer.point,
      pointer.hitSlop,
      content.doc.orientation.modelZ === 'negate'
    );
  };
  canvas.addEventListener('pointermove', event => {
    const target = pointerTakeTarget(event);
    if (target === undefined) {
      delete canvas.dataset['takeTarget'];
    } else {
      canvas.dataset['takeTarget'] = target;
    }
  });
  canvas.addEventListener('pointerleave', () => {
    delete canvas.dataset['takeTarget'];
  });
  canvas.addEventListener('click', event => {
    if (event.button !== 0) {
      return;
    }
    if (session.documentOpen) {
      if (pointerMayAct()) {
        commitAction(() => session.headCommand('next'));
        event.preventDefault();
      }
      return;
    }
    if (pointerTakeTarget(event) === undefined) {
      return;
    }
    take();
    delete canvas.dataset['takeTarget'];
    event.preventDefault();
  });

  // The pointer Accommodation for the Carried Stack and its documents (#599), shared with the
  // other Titles' panels. Each is a Semantic Action a key already gives.
  const panel = installRecoveredDamoclesPanel(
    panelRoot,
    panelDocument,
    {
      // The AUTHORS COMPUTER's field steps its parameter, and the rest of it steps the value.
      centreAt: (point, size) =>
        session.snapshot.headCommands.open?.slot === AUTHORS_COMPUTER_SLOT
          ? computerBoxPoint(point, size)
          : centreBoxPage(point, size),
      close: () => commitAction(() => session.closeDocument()),
      command: command =>
        commitAction(() =>
          command === 'parameter'
            ? session.keypadDigit((session.snapshot.computer.option + 1) % 5)
            : session.headCommand(command)
        ),
      mayAct: pointerMayAct,
      open: () => commitAction(() => session.headCommand('open')),
      rotate: direction =>
        commitAction(() =>
          direction === 'forward'
            ? session.rotateForward()
            : session.rotateBackward()
        ),
      toggleRunning: () => controls.toggleRunning()
    },
    [canvas]
  );

  window.addEventListener('keydown', event => {
    switch (routeKey(routerState(), event)) {
      case 'browser':
      case 'chrome':
      case 'opening-held':
      case 'opening':
        return;
      case 'escape': {
        const outcome = escapeFrom(
          menu.layer(),
          shellConsole.isOpen() ? 'open' : 'closed'
        );
        if (outcome.kind === 'closeConsole') {
          shellConsole.close();
        } else if (
          outcome.layer === 'menu' &&
          menu.layer() === 'none' &&
          session.documentOpen
        ) {
          // Escape closes an open document before it opens the System Menu: the original has no
          // key that closes one, so this is one of the #595 Accommodations.
          commitAction(() => session.closeDocument());
        } else {
          menu.show(outcome.layer);
        }
        event.preventDefault();
        return;
      }
      case 'console-toggle':
        shellConsole.toggle();
        event.preventDefault();
        return;
      case 'game':
        if (!canAdvancePlay()) {
          return;
        }
        if (arrival.isActive()) {
          if (event.code === SKIP_MESSAGE_CODE && !event.repeat) {
            skipArrival();
            event.preventDefault();
          }
          return;
        }
        if (controls.keyDown(event)) {
          event.preventDefault();
        }
    }
  });
  window.addEventListener('keyup', event => {
    if (!controls.keyUp(event)) {
      return;
    }
    if (routeKey(routerState(), event) === 'game') {
      event.preventDefault();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushResume();
    }
  });
  window.addEventListener('pagehide', () => takeover.close());

  const paintNotices = (): void => {
    const save = persistence.message('');
    const resume = notices.message();
    const text =
      atlasNotice ||
      (save.source === 'shell'
        ? save.text
        : resume.source === 'shell'
          ? resume.text
          : '');
    if (text === '') {
      status.hidden = true;
      return;
    }
    status.hidden = false;
    status.textContent = text;
  };

  const expose = (
    shown: typeof snapshot,
    triangles: number,
    drawnPlacements: readonly string[],
    skyBodies: readonly string[],
    stars: number,
    horizonIslandTriangles: number
  ): void => {
    const root = canvas.dataset;
    root['arrival'] = arrival.phase;
    root['body'] = shown.pose.body;
    root['cell'] = `${shown.cell.x}-${shown.cell.z}`;
    // Session time, so a browser pass can measure a speed per session second rather than per
    // wall-clock second, which a loaded browser stretches.
    root['elapsed'] = String(shown.elapsed);
    // The endgame (#624, #625): what the Bodies, the drift and the BOOK's wishes have left.
    root['impactSeconds'] = String(shown.impact.seconds);
    root['destroyedBodies'] = shown.destroyedBodies.join(' ');
    root['drift'] = shown.drift === null ? '' : String(shown.drift);
    // DAMOCLES's System centre, X and Z, where the impact clock has moved it, as the range scan
    // reads it: a playthrough flies to the comet by it (#1051). Empty once it has passed, or once
    // it is destroyed, when the scan no longer selects it (ADR 0057).
    const comet = shown.destroyedBodies.includes('body-29')
      ? null
      : cometCentre(system.comet, shown.impact, {
          drift: shown.drift,
          passed: shown.impactPassed
        });
    root['comet'] = comet === null ? '' : `${comet.x} ${comet.z}`;
    // `$7872`, the switch bits, as hex (#627).
    root['switches'] = shown.switches.toString(16);
    // The GHETTOBLASTER's gate and the Geiger rate `$7A74` (#1213); a Geiger click is tallied
    // among the cues as `geiger-click`.
    root['music'] = musicPlaying ? 'playing' : 'stopped';
    root['geigerRate'] = String(shown.geigerRate);
    // The Environmental Hazard (#1214): the readings `$787E` and `$7880`, the rows the T and P
    // gauges have drawn, `$7A64` as `clear`, `armed` or `counting` with its VBLs, and `$7A7C`.
    const hazard = shown.hazard;
    root['temperature'] = String(hazard.reading.temperature);
    root['pressure'] = String(hazard.reading.pressure);
    root['gauges'] = `${hazard.gauges.t} ${hazard.gauges.p}`;
    root['hazard'] =
      hazard.state.kind === 'counting'
        ? `counting ${hazard.state.vbls}`
        : hazard.state.kind;
    root['hazardWarning'] = String(hazard.warning);
    root['sights'] = shown.screen.sights ? 'carried' : '';
    // The AUTHORS COMPUTER (#628): the option and its value, the panel mask as hex, the view
    // exponent, and the unravelling's next Body, empty until it runs.
    root['computer'] =
      `${shown.computer.option} ${shown.computer.values[shown.computer.option]}`;
    root['panelMask'] = shown.panelMask.toString(16);
    root['viewExponent'] = String(shown.viewExponent);
    root['unravel'] = shown.unravelling ? String(shown.unravelCursor) : '';
    // The TIMED DETONATOR (#635): armed or not, the charge, the fuse or seconds left, and the
    // EXPLOSIVE it names; then the debris counter `$7834`, -1 while a blast is pending.
    const detonator = shown.timedDetonator;
    root['timedDetonator'] =
      `${detonator.armed ? 'armed' : 'safe'} ${detonator.charge} ${detonator.fuse} ${detonator.slot ?? ''}`.trimEnd();
    root['debrisPasses'] = String(shown.debrisPasses);
    // `$636A`, the structure damage table (#650), one six-byte entry a comma, as #649 prints them.
    root['structureDamage'] = shown.structureDamage
      .map(
        entry =>
          `${hex(entry.group, 2)} ${hex(entry.cell, 2)} ${hex(entry.word, 4)} ${hex(entry.level, 2)} ${hex(entry.door, 2)}`
      )
      .join(',');
    root['removedResidents'] = shown.removedResidents.join(' ');
    // The Carried Stack's count `$61CC`: objects that share a name, such as the EXPLOSIVEs, can't
    // be told apart at the head, so a drop is seen here.
    root['carried'] = String(shown.carried.length);
    root['impactPassed'] = String(shown.impactPassed);
    root['x'] = String(shown.pose.position.x);
    root['y'] = String(shown.pose.position.y);
    root['z'] = String(shown.pose.position.z);
    root['heading'] = String(shown.pose.heading);
    // The view's pitch and bank, which the craft Mover moves aboard (#556).
    root['pitch'] = String(shown.pose.pitch);
    root['roll'] = String(shown.pose.roll ?? 0);
    // Space (#558): the launch swing, the nearest Body and its range, and the craft's System
    // position, empty on a Body; and why the Mover stands still, if it does.
    const space = shown.craft?.space ?? null;
    root['craftSwing'] = String(shown.craft?.swing ?? false);
    root['craftHeld'] = shown.craft?.held ?? '';
    root['spaceNearest'] = space?.nearest ?? '';
    root['spaceRange'] = space === null ? '' : String(space.range);
    root['spacePosition'] =
      space === null
        ? ''
        : `${space.position.x} ${space.position.y} ${space.position.z}`;
    root['attachmentOpenUnits'] = String(
      shown.structure?.attachments[0]?.openUnits ?? 0
    );
    root['structureInstance'] = shown.structure?.instanceId ?? '';
    // The Floor the player stands on in that structure, 0 where none is bound.
    root['floor'] = String(shown.structure?.floor ?? 0);
    // A Damocles Lift ride: the Floor the label shows, which steps during one, and the Floor
    // asked for, empty when no ride is pending.
    const ride = shown.structure?.ride ?? null;
    root['floorLabel'] = String(ride?.label ?? shown.structure?.floor ?? 0);
    root['rideDestination'] = ride === null ? '' : String(ride.destination);
    // The instance the player is aboard, empty on foot, so a browser pass can see a board land.
    root['occupancy'] =
      shown.occupancy.kind === 'aboard' ? shown.occupancy.instance : '';
    // Which region of the bound structure the player stands in. It decides which residents are
    // exposed, so a browser pass cannot judge visibility or a region-bound refusal without it.
    root['region'] = String(shown.structure?.regionIndex ?? '');
    // The text every Trading Post's Quote Readout prints, which is drawn as strokes (#1027).
    root['quoteReadout'] = quoteReadoutText(shown.quote);
    // The island record the Cell Readout counts from. One label names two places on two islands,
    // so a browser pass needs both to tell where the player stands; empty on a Body with none.
    root['island'] = shown.island?.id ?? '';
    // The Damocles Display is painted on the aux canvas, so its row has no text a test or a
    // screen reader could read. Publishing the cells is how the row becomes observable.
    root['damoclesRow'] = shown.displayCells.cells.trim();
    // How far a scrolling record has travelled into the row, so a partially revealed message is
    // observable as something other than a shorter string.
    root['damoclesScroll'] = String(shown.displayCells.scrollPixels);
    // Which cells a Read drew, in plane 1, as a string of plane digits (#598).
    root['damoclesPlanes'] = shown.displayCells.planes.join('');
    // The open document as `slot item index`, empty when none is open, and the centre box's
    // transition steps left.
    const open = shown.headCommands.open;
    root['document'] =
      open === null ? '' : `${open.slot} ${open.item} ${open.index}`;
    root['centreBoxSteps'] = String(shown.headCommands.box.steps);
    // What the centre box's field shows once drawn, as the A TO Z COMPUTER's two rows (#1213).
    root['centreBoxItem'] = shown.centreBox.from?.item ?? '';
    root['damoclesCues'] = [...cueTally]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([cue, count]) => `${cue}:${count}`)
      .join(' ');
    root['damoclesMessageTones'] = String(messageTones);
    // Whether the sound presenter is locked, running or suspended, apart from the cue tally.
    root['damoclesAudio'] = audioUnavailable ? 'unavailable' : sound.state;
    root['triangles'] = String(triangles);
    // Every structure and object the frame drew, repeats kept, so a browser pass can tell an
    // occupied craft is not drawn and a left one is drawn once rather than inferring it from a
    // triangle count that also moves with the view.
    root['drawn'] = drawnPlacements.join(' ');
    root['unresolved'] = String(shown.surface.unresolvedCount);
    // The terminator's answer, so a browser pass can say which sky and palette half it expects.
    root['daylight'] = String(shown.daylight);
    // The TOLOSA encounter's screen (#581): what a browser pass can see of a zap and a death.
    const screen = shown.screen;
    root['screen'] = screen.dead
      ? 'dead'
      : screen.noise
        ? 'noise'
        : screen.fade > 0
          ? `fade-${screen.fade}`
          : screen.white
            ? 'white'
            : 'clear';
    // The sky Bodies any of whose disc the frame draws, in draw order (#530).
    root['skyBodies'] = skyBodies.join(' ');
    // The star pixels the frame plots, and the island fill triangles it paints flat over the
    // ground to the horizon, which from high up are all there is of the islands (#578).
    root['skyStars'] = String(stars);
    root['horizonIslandTriangles'] = String(horizonIslandTriangles);
  };
  // The log tables the roll's tangent is divided through, for the flight starfield's shear.
  const starArithmetic =
    content.catalogue.craft === null
      ? null
      : craftProgram(content.catalogue.craft).arithmetic;
  /// The zap's palette-noise loop (#581): bands of the noise table's colours over the view while
  /// it runs, a fresh set every tick.
  let noiseTick = 0;
  const paintNoise = (running: boolean): void => {
    noiseCanvas.hidden = !running;
    if (!running) {
      return;
    }
    noiseTick += 1;
    noiseCanvas.width = NOISE_BANDS;
    noiseCanvas.height = NOISE_ROWS;
    const context = noiseCanvas.getContext('2d');
    if (context === null) {
      return;
    }
    noiseBands(noiseWords, noiseTick).forEach((bands, row) =>
      bands.forEach((colour, band) => {
        context.fillStyle = colour;
        context.fillRect(band, row, 1, 1);
      })
    );
  };
  /// SIGHTS (#1213), painted over the view while carried, in either presentation.
  const paintSights = (screen: DamoclesScreen): void => {
    sightsCanvas.hidden = !screen.sights || screen.noise;
    if (sightsCanvas.hidden) {
      return;
    }
    sightsCanvas.width = VIEW_WIDTH;
    sightsCanvas.height = VIEW_HEIGHT;
    const context = sightsCanvas.getContext('2d');
    if (context === null) {
      return;
    }
    context.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    context.fillStyle = sightsColour(screen);
    for (const bar of SIGHTS_BARS) {
      context.fillRect(bar.x, bar.y, bar.width, bar.height);
    }
  };
  const currentPreset = () =>
    preferences.current().presentationPreset ?? 'enhanced';
  const draw = (): void => {
    const { ambientLight, castShadows, shadowDepth } = preferences.current();
    const preset = currentPreset();
    const enhanced = preset === 'enhanced';
    const arriving = arrival.isActive();
    surface.dataset['arrival'] = arrival.phase;
    arrivalSkip.hidden = !arriving || menu.layer() !== 'none';
    if (arrivalSkip.hidden && document.activeElement === arrivalSkip) {
      arrivalSkip.blur();
    }
    const shown = arriving ? arrival.present(snapshot, preset) : snapshot;
    const space = shown.craft?.space ?? null;
    // Aboard, the Enhanced view is drawn between craft passes (ADR 0078).
    if (viewSession !== session || arriving) {
      views.reset();
      viewSession = session;
    }
    const view = arriving
      ? {
          eye: space?.position ?? null,
          pose: shown.pose,
          residents: shown.residents,
          sky: null,
          surface: shown.surface,
          viewFixed: []
        }
      : views.view(
          {
            eye: space?.position ?? null,
            pose: shown.pose,
            residents: shown.residents,
            sky: null,
            surface: shown.surface,
            viewFixed: []
          },
          enhanced ? session.passPhase(clock.leftover) : null
        );
    const { pose } = view;
    // Which starfield the frame loop takes (#578): space's, `$0505B8` on foot on an island's
    // core, where `$78A6` is 0 and `$7AAA` is not, and the flight branch's anywhere else.
    const onFoot = shown.occupancy.kind === 'onFoot';
    const routine: StarRoutine =
      space !== null
        ? 'space'
        : onFoot && shown.landSea === 'core'
          ? 'onFoot'
          : 'flight';
    // `$05309A` cuts the sky at the view's centre row in ground contact over land (`$7AAA ≠ 0`,
    // `$78A6 ≥ 0`), and in flight leaves the rest to the ground fill.
    const horizonCut =
      onFoot || (shown.craft?.contact !== 0 && shown.landSea !== 'sea');
    const stars =
      starArithmetic === null
        ? null
        : starViewOf(
            pose,
            content.doc.orientation,
            routine,
            onFoot,
            starArithmetic
          );
    // The sky Bodies turn with the accumulator the terminator reads, and the comet moves with
    // the impact clock, so a Save restores all three. Enhanced presentation moves the Bodies
    // smoothly between the engine's steps.
    const sky =
      arriving && arrival.phase === 'descent'
        ? arrival.descentSkyPass()
        : space === null
          ? skyPass(system, {
              body: shown.pose.body,
              daylight: shown.daylight,
              destroyedBodies: shown.destroyedBodies,
              drift: shown.drift,
              horizonCut,
              impact: shown.impact,
              impactPassed: shown.impactPassed,
              position: pose.position,
              sky: shown.surface.sky,
              smooth: enhanced,
              stars,
              turn: shown.bodyTurn
            })
          : spaceSkyPass(system, {
              destroyedBodies: shown.destroyedBodies,
              drift: shown.drift,
              eye: view.eye ?? space.position,
              impact: shown.impact,
              impactPassed: shown.impactPassed,
              inScene: index =>
                (content.catalogue.craft?.bodies[index]?.y ?? 0) >= 0,
              stars
            });
    // The surface comes from the Session Snapshot rather than the presentation document, so a
    // Body switch or a Save restored onto another Body draws that Body's workspace (#379).
    const weatheredShown = weatheredSurface(shown.surface, shown.pose.body);
    // During the Arrival's descent through Eris's atmosphere the Haze thins with altitude, so
    // the ground shows below the craft instead of a wall of sky colour.
    const arrivalHaze =
      arriving && space === null ? arrivalHazeScale(shown.pose.position.y) : 1;
    const plan = planEnhancedFrame(
      arrivalHaze === 1
        ? weatheredShown
        : {
            ...weatheredShown,
            atmosphere: weathered(weatheredShown.atmosphere, arrivalHaze)
          },
      pose,
      zoomedDoc(shown.viewExponent),
      shown.structure,
      view.residents,
      [
        ...shown.carried,
        ...shown.briefcaseStore,
        ...shown.residence.map(item => item.instance),
        ...shown.removedResidents
      ],
      slot => session.carriesSlot(slot),
      shown.daylight,
      {
        ...sky,
        zoom: 2 ** (shown.viewExponent - NEW_GAME_VIEW_EXPONENT)
      },
      space !== null,
      !onFoot,
      // Enhanced presentation draws every part of a structure aboard. The ST's detail-only
      // aboard draw was there for speed.
      enhanced ? 'whole' : 'aboard',
      renderer.outputHeight,
      shown.formClock,
      [],
      enhancedStrokesOf(preferences.current()),
      quoteReadoutText(shown.quote),
      shown.island ?? undefined
    );
    // A Cast Shadow is Enhanced presentation only, and the player may turn it off. Only
    // Sunlight casts one, and a frame without Sunlight draws every face in its recovered colour.
    const sun =
      content.doc.lighting.shadows &&
      enhanced &&
      (castShadows ?? DEFAULT_CAST_SHADOWS) === 'on' &&
      space === null
        ? sunlight({
            daylight: shown.daylight,
            enclosed: plan.enclosed,
            sky: sky.bodies,
            sun: DAMOCLES_SUN
          })
        : null;
    const screen = shown.screen;
    paintNoise(screen.noise);
    paintSights(screen);
    renderer.render(
      presentScreen(plan, screen),
      sun === null
        ? undefined
        : {
            lighting: sceneLighting(content.doc.lighting, pose, sun, {
              ambient: (ambientLight ?? DEFAULT_AMBIENT_LIGHT) / 100,
              shadowDepth: (shadowDepth ?? DEFAULT_SHADOW_DEPTH) / 100
            })
          }
    );
    panel.draw(
      damoclesRecoveredPanelView(shown, content.doc, controls.intent.running),
      damoclesPanelViewModel(shown, content.doc, controls.intent.running),
      {
        open: !arriving && session.documentOpen,
        opens: !arriving && session.headOpens,
        parameter:
          !arriving && shown.headCommands.open?.slot === AUTHORS_COMPUTER_SLOT,
        running: controls.intent.running
      }
    );
    expose(
      shown,
      plan.triangleCount,
      plan.drawnPlacements,
      plan.skyBodies.filter(body => body.drawn).map(body => body.id),
      plan.starCount,
      plan.horizonIslandVertices.length / (3 * FLOATS_PER_VERTEX)
    );
    paintNotices();
  };
  publish = draw;
  draw();
  await applyAtlasTravel();
  if (retired) {
    throw new Error('Page closed during Atlas Travel');
  }
  canvas.dataset['state'] = 'ready';
  let padSkipHeld = false;
  const frame = (timestamp: number): void => {
    if (!running || retired) {
      return;
    }
    try {
      // Persistence can catch an ECS read failure while reporting a failed Save.
      if (session.failure && !protectResume) {
        recoverFault(session.failure);
      }
      // The pads are read before the steps, as a key event arrives before them, and Start is
      // Escape from play: it opens the System Menu even with a document open, as the pad has
      // no other way there.
      const pads = connectedPads(navigator);
      const padRoute = routePad(routerState());
      if (!replacement.pending && controls.pollPads(pads, padRoute)) {
        menu.show('menu');
      }
      if (padRoute === 'skip') {
        const backPressed = heldPadControls(pads).has('BACK');
        if (backPressed && !padSkipHeld) {
          skipArrival();
        }
        padSkipHeld = backPressed;
      } else {
        padSkipHeld = false;
      }
      const { handedOver, steps } = stepDamoclesFrame(
        {
          arrival,
          canAdvance: canAdvancePlay,
          clock,
          onArrivalEffects: presentArrivalEffects,
          onHandover: completeArrival,
          onSessionStep: seconds => {
            session.intent = controls.intent;
            session.firing = controls.firing;
            snapshot = session.advance(seconds);
            drainEffects();
            resumePersistence.dirty();
          }
        },
        timestamp
      );
      if (!handedOver) {
        const movingArrival =
          arrival.isActive() &&
          canAdvancePlay() &&
          arrival.movesBetweenFields(currentPreset());
        if (steps > 0 || views.blending || movingArrival) {
          draw();
        } else {
          paintNotices();
        }
      }
      if (
        !replacement.pending &&
        !protectResume &&
        !arrival.isActive() &&
        ownership.mayPersist()
      ) {
        resumePersistence.checkpoint(false);
      }
      animation = requestAnimationFrame(frame);
    } catch (error) {
      if (recoverFault(error)) {
        animation = requestAnimationFrame(frame);
      } else {
        fail(error);
      }
    }
  };
  animation = requestAnimationFrame(frame);
} catch (error) {
  fail(error);
}
