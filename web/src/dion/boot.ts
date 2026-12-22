import { structureRemoved } from '../damocles/timedDetonator.ts';
import { ViewInterpolator } from '../enhanced/interpolation.ts';
import {
  describeWeather,
  weatherScale,
  type WeatherState
} from '../enhanced/weather.ts';
import { IDLE } from '../gameCore/index.ts';
import { reportWorldCleanupFailure } from '../session/cleanup.ts';
import { installShellChrome } from '../shell/chrome.ts';
import { FixedStepClock } from '../shell/clock.ts';
import { storedConsoleHistory } from '../shell/consoleHistory.ts';
import { installConsole } from '../shell/consoleView.ts';
import { renderControlsPage } from '../shell/controlsView.ts';
import { assertBrowserDocument } from '../shell/documentPath.ts';
import { connectedPads } from '../shell/gamepad.ts';
import { BrowserControlProfile } from '../shell/input.ts';
import { browserKeyNames } from '../shell/keyNames.ts';
import {
  createNewGameAction,
  escapeFrom,
  installSystemMenu
} from '../shell/menu.ts';
import {
  createSessionOwnership,
  installSessionPageLifecycle,
  installSessionTakeover,
  installSessionTakeoverChannel
} from '../shell/ownership.ts';
import {
  installPanelControls,
  recoveredPanelLayout
} from '../shell/panelControls.ts';
import { canvasPointer } from '../shell/pointer.ts';
import {
  createPreferences,
  enhancedStrokesOf,
  hazeScaleOf,
  titlePreferences
} from '../shell/preferences.ts';
import { SessionReplacement } from '../shell/replacement.ts';
import { routeKey, routePad, type RouterState } from '../shell/router.ts';
import { installSaveChooser } from '../shell/saveChooser.ts';
import { installSettingsView } from '../shell/settingsView.ts';
import { sitePath } from '../shell/sitePath.ts';
import { installSuspensionHandlers } from '../shell/suspension.ts';
import type { PayloadDocument } from '../shell/title.ts';
import { applyTypeface } from '../shell/typography.ts';
import { SoundLifecycle } from '../sound/lifecycle.ts';
import { AudioWorkletTransport } from '../sound/transport.ts';
import {
  DION_CONSOLE_BANNER,
  dionMessageTranscript,
  executeDionConsoleCommand,
  parseDionConsoleCommand,
  type DionConsoleCommand,
  type DionConsoleHost
} from './console.ts';
import { CARD_ACTIONS, ST_SCANCODES, dionControlActions } from './controls.ts';
import {
  dionDoorsBetween,
  dionViewContinues,
  type DionEnhancedScene
} from './enhancedScene.ts';
import { installDionPresentation } from './framePresentation.ts';
import { PANEL_TOP, dionLogoRgba } from './panel.ts';
import { dionTakeTargetAt } from './pointer.ts';
import { signed16 } from './read.ts';
import { DION_STORAGE } from './save.ts';
import type { DionAction } from './session.ts';
import type { DionSoundCommand } from './soundChip.ts';
import { dionTitle } from './title.ts';
import {
  activeEncounterCraftCount,
  activeHostileCraftCount,
  activePlayerProjectileCount,
  fleetRemaining
} from './tourcraftEncounter.ts';
import {
  pollDecimal,
  type TourcraftScriptState
} from './tourcraftNarrative.ts';
import { prepareTourcraftFrame } from './tourcraftPresentation.ts';
import {
  createTourcraftResumePersistence,
  createTourcraftSavePersistence,
  readTourcraftSession,
  tourcraftWhere
} from './tourcraftSave.ts';
import { TourcraftSession } from './tourcraftSession.ts';
import {
  FLAG_BANKRUPT_BIL,
  FLAG_FLEET_WIPED,
  FLAG_LAND_TITLE,
  FLAG_PLANNING_PERMISSION
} from './tourcraftState.ts';

/// The Mercenary III Gameplay Session's document, `/dion` (#647).
///
/// Loads only Mercenary III's Data Payload and its authored document. The System Menu,
/// the save chooser and the key router are the shared Browser Shell host; the view and
/// the panel are drawn into one 320 by 200 indexed screen, as the ST draws them, and
/// shown at whole-pixel scale.

const surface = document.getElementById('game-surface')!;
const status = document.getElementById('status')!;
const failure = document.getElementById('failure')!;

/// Mercenary III narrative flag indices (`$6EA4`, #1182).
const FLAG_ELECTION_DECLARED = 0x09;
const FLAG_REGISTERED_CANDIDATE = 0x0a;
const FLAG_BLOW_IT_UP_WON = 0x11;
const FLAG_PRESIDENT = 0x12;
const FLAG_TAX_SWINDLE = 0x13;
const FLAG_WON = 0x16;
const FLAG_BIL_PRESIDENT = 0x17;
const FLAG_DEPUTISED = 0x18;
const FLAG_BILL_DECIDED = 0x27;
/// Resident slot for `DOOR KEY A` (`$22` / 34), whose bit 7 (`$80`) Script `$77` sets silently.
const SLOT_DOOR_KEY_A = 34;
const canvas = document.getElementById('screen') as HTMLCanvasElement;
const chrome = installShellChrome(surface, {
  catalogueLabel: 'CATALOGUE',
  cataloguePath: sitePath('/dion/catalogue'),
  logo: { name: 'MERCENARY III', typeface: 'damocles' },
  menuTitle: 'MERCENARY III',
  settings: [
    'presentation',
    'shadows',
    'shadow-depth',
    'ambient',
    'haze',
    'extended',
    'audio'
  ]
});

/// The pointer's slack around the candidate in the Enhanced view, in CSS pixels, as Damocles's.
const ENHANCED_HIT_SLOP = 12;

const noop = (): void => {};
let animation: number | undefined;
let running = true;
let retire = (): void => {
  running = false;
};
let viewPresentation: ReturnType<typeof installDionPresentation> | undefined;

const fail = (error: unknown): void => {
  if (!running) {
    return;
  }
  retire();
  if (animation !== undefined) {
    cancelAnimationFrame(animation);
  }
  viewPresentation?.dispose();
  canvas.hidden = true;
  status.hidden = true;
  failure.hidden = false;
  failure.textContent = error instanceof Error ? error.message : String(error);
};

const requiredJson = async (pathname: string): Promise<PayloadDocument> => {
  const response = await fetch(sitePath(pathname));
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

const boot = async (): Promise<void> => {
  assertBrowserDocument(location.pathname, 'dion');
  document.documentElement.dataset['title'] = dionTitle.slug;
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  let checkpointOnExit = noop;
  installSessionPageLifecycle(() => {
    checkpointOnExit();
    retire();
  });
  const promoted = await dionTitle.load(requiredJson);
  if (!running) {
    return;
  }
  const content = promoted.legacy;
  const logo = dionLogoRgba(content.panel);
  chrome.showLogo(new ImageData(logo.data, logo.width, logo.height));
  const notice = (text: string): void => {
    status.hidden = false;
    status.textContent = text;
  };
  const audio = new SoundLifecycle<DionSoundCommand>(
    new AudioWorkletTransport(
      {},
      {
        onFailure: reason => notice(`Sound unavailable: ${reason}`),
        processor: 'dion-ym',
        workletUrl: sitePath('/src/dion/soundWorklet.ts')
      }
    )
  );
  // Mercenary III's own preferences (ADR 0063): its presentation, its audio and Extended
  // Controls, kept apart from Targ's and Damocles's.
  let applyControlPreferences: (changed: {
    readonly extendedControls: boolean;
  }) => void = noop;
  const preferences = createPreferences({
    location: titlePreferences(dionTitle.slug),
    onChange: changed => {
      audio.setMuted(changed.audioMuted);
      audio.setVolume(changed.audioVolume);
      applyControlPreferences(changed);
    },
    storage,
    surface
  });
  audio.setMuted(preferences.current().audioMuted);
  audio.setVolume(preferences.current().audioVolume);
  let handleOwnershipLost = noop;
  const ownership = createSessionOwnership({
    locks: navigator.locks,
    name: DION_STORAGE.lock,
    onLost: () => handleOwnershipLost()
  });
  const replacement = new SessionReplacement();
  let generation = 0;
  const invalidate = () => {
    generation++;
    replacement.invalidate();
  };
  let retireSession = noop;
  let closeChannel = noop;
  retire = () => {
    if (!running) {
      return;
    }
    running = false;
    invalidate();
    ownership.release();
    audio.dispose();
    closeChannel();
    retireSession();
  };
  await ownership.claim();
  if (!running) {
    ownership.release();
    return;
  }
  const opened = await readTourcraftSession(storage, promoted);
  if (!running) {
    await opened.session.close().catch(reportWorldCleanupFailure);
    return;
  }
  let protectResume = opened.reason !== null;
  let session = opened.session;
  retireSession = () => {
    void session.close().catch(reportWorldCleanupFailure);
  };
  const available = () =>
    running && !replacement.pending && ownership.mayAdvance();
  const mayPlay = () => available() && !protectResume && !session.failure;
  applyControlPreferences = changed => {
    if (mayPlay() && !changed.extendedControls) {
      session.recentreLook();
    }
  };
  let snapshot = session.snapshot;
  const initialFrame = prepareTourcraftFrame(session);

  const context = canvas.getContext('2d');
  if (context === null) {
    throw new Error(
      'The browser gave no 2D canvas for the Mercenary III screen.'
    );
  }
  const image = context.createImageData(320, 200);
  canvas.hidden = false;
  status.hidden = true;

  const act = (action: DionAction): void => {
    if (!mayPlay()) {
      return;
    }
    session.press(action);
    checkpoint();
  };
  // Damocles's Control Profile, whole (ADR 0064). Held keys reach the Movement Intent, and the
  // session walks it on the shared foot step and region clamp.
  const controls = new BrowserControlProfile(
    dionControlActions({
      act,
      extendedControls: () => preferences.current().extendedControls,
      keyMake: code => session.latchKey(code),
      keypadDigit: digit => {
        if (session.keypadDigit(digit)) {
          checkpoint();
        }
      },
      launch: () => {
        session.launchCraft();
        checkpoint();
      },
      // On foot in a lift the Floor keys are the lift's, as Damocles's are.
      liftKey: floor => {
        if (!session.inLift) {
          return false;
        }
        session.rideLift(floor);
        checkpoint();
        return true;
      },
      passenger: () => session.aboard,
      recentreLook: () => session.recentreLook(),
      throttleKey: key => {
        session.throttleKey(key);
        checkpoint();
      },
      throttleNotchStep: direction => {
        session.throttleNotchStep(direction);
        checkpoint();
      },
      throttleScale: direction => {
        session.throttleScale(direction);
        checkpoint();
      },
      transporterKey: digit => {
        if (!session.inTransporter) {
          return false;
        }
        session.transporterKey(digit);
        checkpoint();
        return true;
      }
    }),
    // The run mode is Session State, as Damocles's is, so a Save and a reload keep it.
    {
      running: () => session.running,
      toggleRunning: () => {
        session.toggleRunning();
        checkpoint();
      }
    }
  );
  const keyNames = browserKeyNames();
  const clock = new FixedStepClock();
  // The Enhanced view, drawn between frames (ADR 0078).
  const views = new ViewInterpolator<DionEnhancedScene>(
    dionViewContinues,
    // A door the frame moved is drawn part way, as the view's eye is.
    (from, to, t) => {
      const doors = dionDoorsBetween(from, to, t);
      return doors === null ? to : session.enhancedScene(doors);
    }
  );
  const release = (): void => {
    controls.releaseAll();
    clock.reset();
    session.intent = IDLE;
  };
  installSuspensionHandlers(window, document, release);

  const menu = installSystemMenu({
    onLayer: layer => {
      if (layer === 'controls') {
        renderControlsPage(
          chrome.pages.controls,
          controls.describe(session.inLift, keyNames)
        );
      }
    },
    pages: chrome.pages,
    release,
    surface
  });
  handleOwnershipLost = () => {
    invalidate();
    release();
    audio.suspend();
    shellConsole.close();
    chrome.takeOver.hidden = false;
    menu.show('ownership');
    notice('This Mercenary III session is active in another tab.');
  };
  // Weather over the Body's Haze (ADR 0090): picked from Body Time each frame, never stored.
  // The `weather` console command pins it for tests; the pin is not saved.
  let weatherOverride: WeatherState | null = null;
  const weatherWhere = () => {
    const scene = session.enhancedScene();
    return scene.inSpace || scene.surface.atmosphere?.hazeHalfDistance == null
      ? null
      : { body: scene.pose.body, localDays: session.bodyDays() };
  };
  viewPresentation = installDionPresentation({
    light: () => preferences.current(),
    notice,
    onRecovered: () => {
      if (status.textContent?.startsWith('Enhanced unavailable.')) {
        status.hidden = true;
      }
    },
    onShownChange: () => settingsView.refresh(),
    redraw: () => draw(),
    screen: canvas,
    stored: () => preferences.current().presentationPreset ?? 'enhanced',
    strokes: () => enhancedStrokesOf(preferences.current()),
    weather: body =>
      weatherScale(body, session.bodyDays(), weatherOverride) *
      hazeScaleOf(preferences.current())
  });
  const presentation = viewPresentation;
  const settingsView = installSettingsView({
    onPresentationChange: () => presentation.changed(),
    page: chrome.pages.settings,
    preferences,
    presentationShown: () => presentation.shown(),
    root: document.documentElement,
    storage,
    typefaceKey: DION_STORAGE.typeface
  });
  // A failed World can no longer supply a checkpoint. Keep the menu alive
  // so a Load or New Game can install a healthy replacement.
  const recoverFault = (error: unknown) => {
    if (!session.failure || error !== session.failure) {
      return false;
    }
    protectResume = true;
    release();
    audio.suspend();
    menu.show('menu');
    notice(session.failure.message);
    return true;
  };
  const makeResume = () =>
    createTourcraftResumePersistence({
      content: promoted,
      onFailure: reason => notice(`Session Resume unavailable: ${reason}`),
      session: () => session,
      storage
    });
  let resume = makeResume();
  const flush = (): void => {
    if (mayPlay() && ownership.mayPersist()) {
      resume.checkpoint(true);
    }
  };
  const checkpoint = (): void => {
    if (mayPlay() && ownership.mayPersist()) {
      resume.dirty();
      resume.checkpoint(true);
    }
  };
  // Suspension preserves undelivered PSG commands. The first playing frame
  // resets audio from the installed session's delivered register image.
  const replace = (
    source: 'load' | 'new' | 'takeover',
    build: () => ReturnType<typeof readTourcraftSession>
  ) =>
    replacement.run(
      source === 'new' ? ownership.mayAdvance : ownership.mayPersist,
      () => {
        release();
        audio.suspend();
        return build();
      },
      ({ reason, session: next }) => {
        const prepared = prepareTourcraftFrame(next);
        const nextSnapshot = next.snapshot;
        return () => {
          const previous = session;
          audio.clearPending();
          session = next;
          snapshot = nextSnapshot;
          protectResume = reason !== null;
          void previous.close().catch(reportWorldCleanupFailure);
          status.hidden = true;
          chrome.takeOver.hidden = true;
          if (source === 'takeover') {
            resume = makeResume();
          } else if (ownership.mayPersist()) {
            // Replace the record in one write so a failed New Game write keeps the old one.
            resume.dirty();
            resume.checkpoint(true);
          }
          if (reason !== null) {
            notice(
              `Could not resume: ${reason}. New Game or Load starts a session.`
            );
          }
          views.reset();
          menu.show(protectResume ? 'menu' : 'none');
          draw(prepared);
        };
      }
    );
  const persistence = createTourcraftSavePersistence({
    capture: () => {
      if (!ownership.mayPersist()) {
        throw new Error('This session is active in another tab');
      }
      if (!available()) {
        throw new Error(
          'Wait for session replacement to finish before saving.'
        );
      }
      if (protectResume || session.failure) {
        throw new Error('Load a Save or choose New Game before saving.');
      }
      return {
        snapshot: session.captureResume(),
        where: tourcraftWhere(session)
      };
    },
    content: promoted,
    release,
    restore: record =>
      replace('load', async () => ({
        reason: null,
        session: await TourcraftSession.create(promoted, record)
      })),
    storage
  });
  installSaveChooser({ page: chrome.pages.saves, persistence });

  const shellConsole = installConsole<DionConsoleHost, DionConsoleCommand>(
    chrome.console,
    {
      pads: () => navigator.getGamepads?.() ?? [],
      persistence,
      preferences,
      report: lines => shellConsole.write(lines),
      session: () => session,
      setWeather: weather => {
        weatherOverride = weather;
      },
      typeface: face => {
        applyTypeface(document.documentElement, face, {
          key: DION_STORAGE.typeface,
          storage
        });
      },
      weather: () => describeWeather(weatherWhere(), weatherOverride)
    },
    release,
    {
      banner: DION_CONSOLE_BANNER,
      execute: (command, host) => {
        if (replacement.pending) {
          return ['Session replacement in progress.'];
        }
        if (!ownership.mayAdvance()) {
          return ['This session is active in another tab.'];
        }
        if (
          protectResume &&
          command.kind !== 'help' &&
          command.kind !== 'load' &&
          command.kind !== 'pads'
        ) {
          return ['Restore a Save or choose New Game before continuing.'];
        }
        let lines;
        try {
          lines = executeDionConsoleCommand(command, host);
        } catch (error) {
          if (recoverFault(error)) {
            return [session.failure!.message];
          }
          throw error;
        }
        snapshot = session.snapshot;
        if (
          command.kind === 'setTime' ||
          command.kind === 'setClock' ||
          command.kind === 'dropObject' ||
          command.kind === 'fetchObject' ||
          command.kind === 'floor' ||
          command.kind === 'getObject' ||
          command.kind === 'gotoCell' ||
          command.kind === 'gotoObject' ||
          command.kind === 'gotoRoom' ||
          command.kind === 'switchBody'
        ) {
          checkpoint();
        }
        views.reset();
        draw();
        return lines;
      },
      parse: parseDionConsoleCommand,
      persistence: storedConsoleHistory(storage, DION_STORAGE.consoleHistory)
    }
  );

  let panelPixels: Uint8ClampedArray<ArrayBuffer> | undefined;
  // The panel's controls, laid once the session's actions exist.
  let drawPanelControls = noop;
  // The scene last drawn, kept for the frames between the session's steps.
  let built: DionEnhancedScene | undefined;
  const currentScene = (): DionEnhancedScene =>
    (built ??= session.enhancedScene());
  /// The Enhanced view alone, between the frames the session runs (ADR 0078).
  const drawView = (): void => {
    if (panelPixels !== undefined) {
      viewPresentation?.render(
        () => views.view(currentScene(), session.passPhase(clock.leftover)),
        panelPixels,
        session.flashWhite
      );
    }
  };
  const draw = (prepared = prepareTourcraftFrame(session)): void => {
    const { planned } = prepared;
    image.data.set(prepared.rgba);
    context.putImageData(image, 0, 0);
    panelPixels = prepared.rgba.subarray(PANEL_TOP * 320 * 4);
    built = undefined;
    drawView();
    const root = canvas.dataset;
    root['cell'] = String(snapshot.cell);
    root['region'] = String(snapshot.region);
    root['x'] = String(snapshot.eye[0]);
    root['z'] = String(snapshot.eye[2]);
    root['heading'] = String(snapshot.heading);
    root['pitch'] = String(snapshot.pitch);
    root['tick'] = String(snapshot.tick);
    root['frame'] = String(snapshot.frame);
    root['clock'] = String(snapshot.clock.seconds);
    root['polygons'] = String(planned.stats.polygons);
    root['lines'] = String(planned.stats.lines);
    root['models'] = planned.stats.models.join(' ');
    root['lit'] = planned.stats.lit.join(' ');
    root['gaps'] = planned.stats.gaps.join('; ');
    root['content'] = promoted.contentSha256;
    root['location'] = String(snapshot.location);
    root['playback'] = String(snapshot.tourcraft!.flight?.mode ?? 'inactive');
    root['playbackFrame'] = String(snapshot.tourcraft!.flight?.frameWord ?? 0);
    // `$7180`, the frame word the original's recorded routes key their inputs to (#1076).
    root['frameWord'] = String(snapshot.frameCounter);
    // The craft the player is aboard, or `none` on foot: read by the Solution Playthrough.
    const flight = snapshot.tourcraft!.flight;
    root['pilot'] =
      flight === null || flight.mode === 'foot' ? 'none' : flight.pilot;
    // The craft's ground contact, 63 standing and 0 once airborne, or empty with no craft.
    root['contact'] = flight === null ? '' : String(flight.craft.contact);
    // The craft's roll word, empty with no craft; and in space its System position, signed, as
    // `x y z`, empty elsewhere. Read by the Solution Playthrough's flight (#1068).
    root['roll'] = flight === null ? '' : String(flight.craft.roll);
    root['space'] =
      flight?.mode === 'space'
        ? [flight.space.x, flight.space.y, flight.space.z]
            .map(value => String(value | 0))
            .join(' ')
        : '';
    // The ride on the bound island's fleet (#1253, #1263).
    const fleet = snapshot.tourcraft!.buses;
    const ride = fleet?.ride;
    root['passenger'] = String((ride?.passenger ?? 0) !== 0);
    root['counter'] = String(fleet?.counter ?? 0);
    root['destination'] = String(ride?.destination ?? 0);
    root['start'] = String(ride?.start ?? false);
    root['call'] = String(ride?.call ?? false);
    // The ridden fleet service's slot and its current route point, empty when not riding one; and
    // each fleet service as `slot:x:z`. Read by the Solution Playthrough.
    const ridden = fleet?.buses.find(b => b.slot === ride?.passenger);
    root['taxiSlot'] = ridden === undefined ? '' : String(ridden.slot);
    root['taxiPoint'] = ridden === undefined ? '' : String(ridden.routeIndex);
    // A bus ride's Stop Request (`$717C`) and the Bus Stop the BUS PASS names, 0 for its own
    // lines (#1261).
    root['stopRequest'] = String(ride?.stopRequest ?? false);
    root['panelStop'] = String(snapshot.cardDestination);
    root['services'] = (fleet?.buses ?? [])
      .map(b => `${b.slot}:${b.position[0]}:${b.position[2]}`)
      .join(' ');
    root['reveal'] = String(snapshot.reveal);
    root['day'] = String(snapshot.day);
    root['cash'] = snapshot.cash;
    root['message'] = snapshot.narrative.message.text;
    root['scriptActive'] = String(snapshot.narrative.flags[6]);
    const lift = snapshot.tourcraft!.lift;
    root['floor'] = String(lift.floor);
    root['floorLabel'] = String(lift.ride?.label ?? lift.floor);
    root['y'] = String(snapshot.eye[1]);
    const tc = snapshot.tourcraft!;
    const narrative = snapshot.narrative as TourcraftScriptState;
    root['mineSitesRemaining'] = String(tc.mineSitesRemaining);
    root['won'] = String(Boolean(narrative.flags[FLAG_WON]));
    root['bankruptBil'] = String(Boolean(narrative.flags[FLAG_BANKRUPT_BIL]));
    root['fleetWiped'] = String(Boolean(narrative.flags[FLAG_FLEET_WIPED]));
    root['fleetRemaining'] = String(fleetRemaining(tc.encounter.pairBytes));
    root['activeProjectiles'] = String(
      activePlayerProjectileCount(tc.encounter)
    );
    root['activeEncounterCraft'] = String(
      activeEncounterCraftCount(tc.encounter)
    );
    root['casinoBankroll'] = String(signed16(tc.devices.machine.credit));
    root['fruitStage'] = String(tc.devices.machine.stage);
    root['fruitReels'] = tc.devices.machine.reels.join(',');
    root['blowItUpWon'] = String(Boolean(narrative.flags[FLAG_BLOW_IT_UP_WON]));
    root['electionDeclared'] = String(
      Boolean(narrative.flags[FLAG_ELECTION_DECLARED])
    );
    root['registeredCandidate'] = String(
      Boolean(narrative.flags[FLAG_REGISTERED_CANDIDATE])
    );
    root['president'] = String(Boolean(narrative.flags[FLAG_PRESIDENT]));
    root['taxSwindle'] = String(Boolean(narrative.flags[FLAG_TAX_SWINDLE]));
    root['bilPresident'] = String(Boolean(narrative.flags[FLAG_BIL_PRESIDENT]));
    root['deputised'] = String(Boolean(narrative.flags[FLAG_DEPUTISED]));
    root['landTitle'] = String(Boolean(narrative.flags[FLAG_LAND_TITLE]));
    root['planningPermission'] = String(
      Boolean(narrative.flags[FLAG_PLANNING_PERMISSION])
    );
    root['instantPrisonBuilt'] = String(
      !structureRemoved(tc.structureDamage, 8, 0x32)
    );
    root['billDecided'] = String(Boolean(narrative.flags[FLAG_BILL_DECIDED]));
    root['doorKeyA'] = String(
      tc.residents.some(
        r => r.slot === SLOT_DOOR_KEY_A && (r.state & 0x80) !== 0
      )
    );
    root['poll'] = String(pollDecimal(narrative.poll[0]));
    root['pollBil'] = String(pollDecimal(narrative.poll[1]));
    root['dead'] = String(tc.dead);
    root['debrisPasses'] = String(tc.debris?.passes ?? 0);
    root['detonatorArmed'] = String(tc.timedDetonator.armed);
    root['detonatorCharge'] = String(tc.timedDetonator.charge);
    root['detonatorFuse'] = String(tc.timedDetonator.fuse);
    root['hostileCraft'] = String(activeHostileCraftCount(tc.encounter));
    drawPanelControls();
  };

  const newGame = createNewGameAction(() => {
    if (!available()) {
      notice(
        replacement.pending
          ? 'Session replacement in progress.'
          : 'This session is active in another tab.'
      );
      return;
    }
    const request = generation;
    void replace('new', async () => ({
      reason: null,
      session: await TourcraftSession.create(promoted)
    })).catch(error => {
      if (generation === request) {
        notice(`New Game failed: ${String(error)}`);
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

  const routerState = (): RouterState => ({
    chromeFocus: document.activeElement?.closest('[data-shell-chrome]') != null,
    console: shellConsole.isOpen() ? 'open' : 'closed',
    layer: menu.layer(),
    opening: 'none'
  });
  const resetSound = (): void => {
    audio.send({
      at: session.snapshot.tick / 50,
      commands: [
        {
          kind: 'reset',
          state: {
            ...session.snapshot.sound,
            registers: session.snapshot.tourcraft!.events.deliveredRegisters
          }
        }
      ]
    });
  };
  const unlock = (): void => {
    if (available() && audio.phase === 'locked') {
      void audio.unlock();
      resetSound();
    }
  };
  window.addEventListener('pointerdown', unlock);
  const pointerMayAct = (): boolean => {
    const state = routerState();
    return (
      !state.chromeFocus &&
      state.console === 'closed' &&
      state.layer === 'none' &&
      mayPlay()
    );
  };
  // The pointer Accommodation for the Carried Stack, its panels and the run mode (#599), shared
  // with Damocles's panel. Each is a Semantic Action a key already gives.
  const panel = content.panel;
  const panelControls = installPanelControls(
    document.getElementById('dion-panel-controls')!,
    recoveredPanelLayout({
      centre: panel.centre.box,
      inventory: panel.fields.inventoryName,
      runLamp: {
        rows: panel.fields.lamps.rows,
        x: panel.fields.lamps.x[2]!,
        y: panel.fields.lamps.y
      }
    }),
    {
      command: command => {
        if (command !== 'parameter') {
          act(CARD_ACTIONS[command]);
        }
      },
      mayAct: pointerMayAct,
      open: () => act(CARD_ACTIONS.open),
      rotate: direction => act(direction),
      toggleRunning: () => controls.toggleRunning()
    },
    [canvas.parentElement!]
  );
  drawPanelControls = (): void => {
    const { box } = snapshot.tourcraft!.head;
    const name = session.openItemName;
    panelControls.update({
      centre: {
        label: session.documentOpen
          ? `${name ?? 'Open panel'}. Read or activate item`
          : 'Mercenary III logo',
        open: session.documentOpen,
        parameter: false,
        resting: box.steps === 0 && box.from === null
      },
      head: {
        inventory: snapshot.tourcraft!.carry.label.trim(),
        opens: session.headOpens
      },
      running: session.running
    });
  };
  drawPanelControls();
  // A press on the drawn take candidate takes it, as `T` does (#756).
  canvas.parentElement!.addEventListener('click', event => {
    const state = routerState();
    const slot = session.snapshot.candidate?.slot;
    const target = (): boolean => {
      // The Enhanced view hits the candidate where it draws it, as Damocles's pointer does.
      const enhanced = viewPresentation?.targetAt(
        { x: event.clientX, y: event.clientY },
        slot,
        ENHANCED_HIT_SLOP
      );
      if (enhanced !== undefined) {
        return enhanced;
      }
      const pointer = canvasPointer(canvas, {
        x: event.clientX,
        y: event.clientY
      });
      return (
        pointer !== undefined &&
        dionTakeTargetAt(
          session.planFrame().description,
          slot,
          pointer.point,
          pointer.hitSlop
        )
      );
    };
    if (
      event.button !== 0 ||
      state.chromeFocus ||
      state.console !== 'closed' ||
      state.layer !== 'none' ||
      !mayPlay() ||
      !target()
    ) {
      return;
    }
    act('take');
    event.preventDefault();
  });
  window.addEventListener('keydown', event => {
    unlock();
    // While the REGISTRATION CARD is open its keys type a name, as the ST's do (#1086).
    const scancode = ST_SCANCODES[event.code];
    if (
      scancode !== undefined &&
      routeKey(routerState(), event) === 'game' &&
      mayPlay() &&
      session.registrationKey(scancode)
    ) {
      event.preventDefault();
      return;
    }
    switch (routeKey(routerState(), event)) {
      case 'escape': {
        const outcome = escapeFrom(
          menu.layer(),
          shellConsole.isOpen() ? 'open' : 'closed'
        );
        if (outcome.kind === 'closeConsole') {
          shellConsole.close();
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
        if (!mayPlay()) {
          return;
        }
        if (controls.keyDown(event)) {
          event.preventDefault();
        }
        return;
      default:
        return;
    }
  });
  window.addEventListener('keyup', event => {
    if (controls.keyUp(event) && routeKey(routerState(), event) === 'game') {
      event.preventDefault();
    }
  });

  const takeover = installSessionTakeoverChannel({
    mayPersist: ownership.mayPersist,
    name: DION_STORAGE.lock,
    onYield: () => {
      flush();
      ownership.release();
      handleOwnershipLost();
    }
  });
  chrome.takeOver.hidden = ownership.mayAdvance();
  installSessionTakeover({
    button: chrome.takeOver,
    channel: takeover,
    generation: () => generation,
    onFailure: error => {
      handleOwnershipLost();
      notice(`Takeover failed: ${String(error)}`);
    },
    onOwned: () =>
      replace('takeover', () => readTourcraftSession(storage, promoted)),
    ownership,
    retired: () => !running
  });
  closeChannel = () => takeover.close();
  checkpointOnExit = flush;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flush();
      audio.suspend();
    }
  });
  draw(initialFrame);
  if (opened.reason !== null && ownership.mayAdvance()) {
    menu.show('menu');
    notice(
      `Could not resume: ${opened.reason}. New Game or Load starts a session.`
    );
  } else if (!ownership.mayAdvance()) {
    menu.show('ownership');
    notice('This Mercenary III session is active in another tab.');
  }
  checkpoint();
  canvas.dataset['state'] = 'ready';
  const frame = (timestamp: number): void => {
    if (!running) {
      return;
    }
    try {
      if (session.failure && !protectResume && ownership.mayAdvance()) {
        recoverFault(session.failure);
      }
      if (replacement.pending || session.failure) {
        clock.reset();
        animation = requestAnimationFrame(frame);
        return;
      }
      // The pads are read before the steps, as a key event arrives before them, and Start is
      // Escape from play, as it is in Damocles: the pad has no other way to the System Menu.
      // A pad acts in play only while a key would.
      if (
        controls.pollPads(
          connectedPads(navigator),
          mayPlay() ? routePad(routerState()) : 'held'
        )
      ) {
        menu.show('menu');
      }
      const steps = clock.frame(timestamp, seconds => {
        if (menu.layer() === 'none' && mayPlay() && !document.hidden) {
          if (audio.suspended) {
            audio.resume();
            resetSound();
          }
          session.intent = shellConsole.isOpen() ? IDLE : controls.intent;
          session.fire(!shellConsole.isOpen() && controls.firing);
          const message = session.snapshot.narrative.message.serial;
          snapshot = session.advance(seconds);
          // Every message the bar starts to show is logged to the Shell Console, as Damocles's are.
          if (snapshot.narrative.message.serial !== message) {
            shellConsole.write(
              dionMessageTranscript(snapshot.narrative.message.text)
            );
          }
          const notes = session.drainNotes();
          if (notes.length > 0) {
            // Unported effects take their input and do nothing (ADR 0064); say which.
            shellConsole.write(notes.map(note => `not ported yet: ${note}`));
          }
          session.deliverEvents(event => {
            if (audio.phase !== 'unlocked') {
              // Locked/failed output accepts silence. Unlock resets from this
              // delivered image; it must not replay minutes of old PSG writes.
              return true;
            }
            audio.send({
              at: event.tick / 50,
              commands: [
                {
                  kind: 'registers',
                  registers: event.writes.map(
                    w => [w.register, w.value] as const
                  )
                }
              ]
            });
            return true;
          });
          snapshot = session.snapshot;
          if (ownership.mayPersist()) {
            resume.dirty();
            resume.checkpoint();
          }
        }
      });
      if (menu.layer() !== 'none') {
        flush();
        audio.suspend();
      }
      if (steps > 0) {
        draw();
      } else if (views.blending) {
        drawView();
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
};
await boot().catch(fail);
