import {
  describeWeather,
  weatherScale,
  weathered,
  type WeatherState
} from '../enhanced/weather.ts';
import { IDLE } from '../gameCore/index.ts';
import { fetchAssets, fetchReader, load } from '../payload/load.ts';
import { FrameRenderer } from '../rendering/renderer.ts';
import { reportWorldCleanupFailure } from '../session/cleanup.ts';
import { endingKey } from '../session/ending.ts';
import {
  type PresentationEvent,
  type SessionSnapshot
} from '../session/index.ts';
import { createTargOrrery, skyStateAt, targOrreryFor } from '../sky/index.ts';
import { fetchTargSystem } from '../sky/system.ts';
import { TargPresentationClock, formatTargTime } from '../sky/time.ts';
import { SoundPresenter } from '../sound/presenter.ts';
import { AudioWorkletTransport } from '../sound/transport.ts';
import { OPENING } from '../talk/scripts.ts';
import { locationText } from '../world/index.ts';
import { SURFACE_AXIS_MODULUS } from '../world/surfaceCoordinates.ts';
import { ArrivalDirector, type ArrivalEntry } from './arrival.ts';
import { arrivalFramePlan } from './arrivalField.ts';
import { arrivalPanelViewModel, arrivalStripText } from './arrivalPanel.ts';
import { OPENING_MILESTONES } from './arrivalScript.ts';
import { PANEL_SETTINGS, installShellChrome } from './chrome.ts';
import { FixedStepClock } from './clock.ts';
import {
  executeConsoleCommand,
  parseConsoleLine,
  type ConsoleCommand
} from './console.ts';
import { storedConsoleHistory } from './consoleHistory.ts';
import { installConsole } from './consoleView.ts';
import { sitePath } from './sitePath.ts';

import './damoclesPanelElement.ts';

import { installAudioLifecycle } from './audioLifecycle.ts';
import { renderControlsPage } from './controlsView.ts';
import {
  DESTINATIONS,
  DepartureDirector,
  departureBodiesFrom,
  departureMotionFor,
  type DepartureEntry
} from './departure.ts';
import { installDepartureView } from './departureView.ts';
import { assertBrowserDocument } from './documentPath.ts';
import { drawTargFrame, planTargFrame } from './enhancedFrame.ts';
import { Renderer } from './frame.ts';
import { connectedPads } from './gamepad.ts';
import { BrowserControlProfile } from './input.ts';
import { browserKeyNames } from './keyNames.ts';
import { createNewGameAction, escapeFrom, installSystemMenu } from './menu.ts';
import { BensonMessageTranscript } from './messageTranscript.ts';
import {
  createSessionOwnership,
  installSessionTakeoverChannel,
  type BrowserLockManager
} from './ownership.ts';
import { objectNamesOf, panelViewModel, type PanelContext } from './panel.ts';
import { TARG_PANEL_LAYOUT, installPanelControls } from './panelControls.ts';
import { installPanel, installPanelScale } from './panelView.ts';
import { canvasPointer, takeTargetAt } from './pointer.ts';
import {
  createPreferences,
  effectivePresentation,
  enhancedStrokesOf,
  hazeScaleOf,
  titlePreferences
} from './preferences.ts';
import { SessionReplacement } from './replacement.ts';
import {
  createSessionResumePersistence,
  readSessionResume,
  restoreSessionResume,
  type SessionResumePersistence
} from './resume.ts';
import { createSessionResumeNotices } from './resumeNotices.ts';
import {
  chromeHasKeyboard,
  routeKey,
  routePad,
  type RouterState
} from './router.ts';
import { installSaveChooser } from './saveChooser.ts';
import { ALL_SLOTS, createSavePersistence, slotStorageKey } from './saves.ts';
import {
  createWalkabout,
  requiredSettings,
  saveEnvironment,
  type Walkabout
} from './session.ts';
import { installSettingsView } from './settingsView.ts';
import { installStorageWatch } from './storage.ts';
import { installSuspensionHandlers } from './suspension.ts';
import { readTargPanelDocument } from './targPanelDocument.ts';
import { installTargPanel } from './targPanelView.ts';
import { titleStorageKeys } from './title.ts';
import { loadTargTitleLogo } from './titleLogo.ts';
import { applyTypeface, loadTypography } from './typography.ts';

const VIEWPORT = { height: 800, width: 1280 } as const;

const surface = document.getElementById('game-surface')!;
const chrome = installShellChrome(surface, {
  assetsLabel: 'Asset browser',
  logo: { name: 'MERCENARY', typeface: 'mercenary' },
  menuTitle: 'BENSON G9-ST SYSTEM',
  settings: PANEL_SETTINGS
});
const titleKeys = titleStorageKeys('targ');
const canvas = document.getElementById('frame') as HTMLCanvasElement;
const message = document.getElementById('message')!;
const credits = document.getElementById('credits')!;
const status = document.getElementById('status')!;
const failure = document.getElementById('failure')!;
const consoleElements = chrome.console;
const chromePages = chrome.pages;
const panelRoot = document.getElementById('benson-panel')!;
const panelScale = document.getElementById('panel-scale')!;
const departureElements = {
  commit: document.getElementById('departure-commit') as HTMLButtonElement,
  root: document.getElementById('departure')!,
  skip: document.getElementById('departure-skip') as HTMLButtonElement,
  track: document.getElementById('departure-track')!
};

const panelElements = {
  damoclesCompass: document.getElementById(
    'damocles-compass-canvas'
  ) as HTMLCanvasElement,
  damoclesElevation: document.getElementById(
    'damocles-elevation-canvas'
  ) as HTMLCanvasElement,
  fields: panelRoot.querySelectorAll<HTMLElement>('[data-field]'),
  lamps: panelRoot.querySelectorAll<HTMLElement>('[data-lamp]'),
  root: surface
};

canvas.width = VIEWPORT.width;
canvas.height = VIEWPORT.height;

const requiredText = async (url: URL): Promise<string> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url.pathname} answered HTTP ${response.status}`);
  }
  return await response.text();
};

const updateText = (element: HTMLElement, value: string): void => {
  if (element.textContent !== value) {
    element.textContent = value;
  }
};

const occupation = (snapshot: SessionSnapshot): string =>
  snapshot.occupancy.kind === 'onFoot'
    ? 'ON FOOT'
    : `CRAFT ${String(snapshot.occupancy.slot).padStart(2, '0')}`;

const statusText = (
  snapshot: SessionSnapshot,
  cellSize: number,
  drawn: { readonly lines: number; readonly points: number },
  framesPerSecond: number
): string => {
  const player = snapshot.player;
  const fields = [
    `GRID ${String(Math.trunc(player.position.x / cellSize)).padStart(2, '0')}:${String(Math.trunc(player.position.z / cellSize)).padStart(2, '0')}`,
    `X ${Math.trunc(player.position.x)}  Z ${Math.trunc(player.position.z)}`,
    `HDG ${Math.trunc((player.heading * 180) / Math.PI)}°`,
    occupation(snapshot)
  ];
  if (snapshot.location.kind === 'room') {
    fields.push(locationText(snapshot.location));
  }
  if (snapshot.occupancy.kind === 'aboard') {
    fields.push(
      `ALT ${Math.trunc(player.position.y)}`,
      `THR ${snapshot.throttleNotch}`,
      snapshot.mode === 'flying' ? 'FLYING' : 'GROUNDED'
    );
  }
  fields.push(
    `${drawn.lines} LINES`,
    `${drawn.points} PTS`,
    `${Math.round(framesPerSecond)} FPS`
  );
  return fields.join(' · ');
};

try {
  assertBrowserDocument(location.pathname, 'gameplay');
  // Payload, settings and typography are independent localhost reads, so none waits behind
  // another.
  const [bundle, settingsText, , logo, targPanelDocument, targSystem] =
    await Promise.all([
      load(
        fetchReader(new URL(sitePath('/payload/'), location.href).href),
        fetchAssets(new URL(sitePath('/assets/targ.json'), location.href).href)
      ),
      requiredText(new URL(sitePath('/settings.json'), location.href)),
      loadTypography(),
      // Targ's Title Logo comes from the ST release, since the Reference Build has none (#696).
      loadTargTitleLogo(new URL(sitePath('/payload/'), location.href)),
      requiredText(
        new URL(sitePath('/payload/targ-st/panel.json'), location.href)
      ).then(text => readTargPanelDocument(JSON.parse(text))),
      fetchTargSystem()
    ]);
  chrome.showLogo(logo);
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    storage = undefined;
  }
  // Targ is always drawn in its own typeface, applied before anything is drawn.
  applyTypeface(document.documentElement, 'mercenary');
  const settings = requiredSettings(settingsText);
  // Player presentation choices overlay the tracked tuning document. They never reach the
  // blocks that identify a Save, so changing one cannot make an existing Save unloadable.
  let applyAudioPreferences = (_preferences: {
    readonly audioMuted: boolean;
    readonly audioVolume: number;
  }): void => {};
  // Turning Extended Controls off levels the view Free Look left tilted (ADR 0059).
  let applyControlPreferences = (_preferences: {
    readonly extendedControls: boolean;
  }): void => {};
  const preferences = createPreferences({
    location: titlePreferences('targ'),
    onChange: changed => {
      applyAudioPreferences(changed);
      applyControlPreferences(changed);
    },
    storage,
    surface
  });
  const environment = saveEnvironment(bundle, settings);
  const keyNames = browserKeyNames();
  const notices = createSessionResumeNotices({ keyNames });
  let handleOwnershipLost = (): void => {};
  const browserLocks =
    navigator.locks === undefined
      ? undefined
      : (navigator.locks as unknown as BrowserLockManager);
  const ownership = createSessionOwnership({
    locks: browserLocks,
    onLost: () => handleOwnershipLost()
  });
  const replacement = new SessionReplacement();
  const ownershipOutcome = await ownership.claim();
  const recover = () =>
    restoreSessionResume(readSessionResume(storage, environment), saved =>
      createWalkabout(bundle, settings, saved)
    );
  const resumeRead =
    ownershipOutcome.kind === 'owned'
      ? await recover()
      : ({ kind: 'empty' } as const);
  const initial =
    resumeRead.kind === 'restored'
      ? resumeRead.session
      : await createWalkabout(bundle, settings);
  let session = initial.session;
  let world = initial.world;
  let names = objectNamesOf(world.objects);
  const targClock = new TargPresentationClock(
    () => settings.presentation.sky.dayLengthMinutes
  );
  const orrery = targOrreryFor(
    targSystem,
    effectivePresentation(settings.presentation, preferences.current())
  );
  const renderer = new Renderer(canvas, orrery);
  // Enhanced Targ draws its world through the shared planner's renderer, in the same canvas
  // (ADR 0087); it is made the first time an Enhanced frame needs it.
  let sharedRenderer: FrameRenderer | undefined;
  const shared = (): FrameRenderer =>
    (sharedRenderer ??= new FrameRenderer(
      canvas,
      { cullBackFaces: true, fixedSize: true },
      () => {
        throw new Error(
          'The graphics context was lost. Reload the page to restore the view.'
        );
      }
    ));
  const atmosphere =
    targSystem.bodies.find(body => body.id === targSystem.rotatingBodyId)
      ?.atmosphere ?? null;
  // Weather over TARG's Haze (ADR 0090): picked from Targ's clock each frame, never stored.
  // The `weather` console command pins it for tests; the pin is not saved.
  const weatherBody = targSystem.rotatingBodyId;
  let weatherOverride: WeatherState | null = null;
  const weatherWhere = () =>
    atmosphere?.hazeHalfDistance == null
      ? null
      : {
          body: weatherBody,
          localDays: targClock.days(session.snapshot.elapsed)
        };
  const clock = new FixedStepClock();
  let snapshot = session.snapshot;
  const sound = new SoundPresenter(
    bundle.sound,
    new AudioWorkletTransport(bundle.sound, {
      onFailure: () => notices.audioUnavailable()
    })
  );
  applyAudioPreferences = changed => {
    sound.setMuted(changed.audioMuted, snapshot.elapsed);
    sound.setVolume(changed.audioVolume, snapshot.elapsed);
  };
  applyAudioPreferences(preferences.current());
  // What a new game's Talk Scripts settled as they began waits for the first step the
  // shell presents itself, after the Departure and the Arrival.
  let opening = initial.opening;
  let framesPerSecond = 0;
  let frameCount = 0;
  let frameSeconds = 0;
  let lastFrame: number | undefined;
  const bensonTranscript = new BensonMessageTranscript(snapshot.bensonMessage);
  const scriptsOf = (
    target: Walkabout['session']
  ): NonNullable<typeof session.benson> => {
    const scripts = target.benson;
    if (scripts === undefined) {
      throw new Error('the browser walkabout has no Benson Scripts to present');
    }
    return scripts;
  };
  // The authored opening shares this presentation contract with the Arrival.
  const milestones = OPENING_MILESTONES;
  const arrivalPacing = {
    charactersPerSecond:
      settings.arrival.charactersPerSecond * settings.arrival.timeScale,
    holdSeconds: settings.arrival.holdSeconds,
    timeScale: settings.arrival.timeScale,
    titleCardSeconds: settings.arrival.titleCardSeconds
  };
  /// What the Arrival does with a session that already exists.
  ///
  /// Only a session still inside the opening script's own commentary goes back into the
  /// Arrival; everything else is a game already under way.
  const arrivalEntryFor = (
    fresh: boolean,
    target: Walkabout['session']
  ): ArrivalEntry => {
    if (fresh) {
      return { kind: 'fresh' };
    }
    const scripts = scriptsOf(target);
    return ArrivalDirector.entryFor(
      milestones,
      scripts.activeMessageText,
      target.talk?.speaker === OPENING
    );
  };
  const makeArrival = (fresh: boolean, target = session): ArrivalDirector =>
    new ArrivalDirector({
      bridge: {
        // One fixed step, exactly as the frame loop takes one, so that skipping the Arrival
        // hands the session the same run of steps watching it does.
        advance: seconds => {
          session.intent = IDLE;
          snapshot = session.advance(seconds).snapshot;
          checkpointChangedResume(false);
        },
        playingMessage: () => session.benson?.activeMessageText
      },
      entry: arrivalEntryFor(fresh, target),
      milestones,
      pacing: arrivalPacing
    });
  let arrival = makeArrival(resumeRead.kind !== 'restored');
  // The Departure precedes the Arrival and touches no session: it has no bridge, gives the
  // session no time and checkpoints nothing, so a reload from deep space returns to deep space.
  // Its flyby roster is read from the Targ Orrery under both Presentation Presets — the bodies
  // are bound to the sky model, not to whether the player has the Enhanced sky on (ADR 0040).
  const departureMotion = departureMotionFor(
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const departureBodies = departureBodiesFrom(
    skyStateAt(createTargOrrery(targSystem, settings.presentation.sky), 0)
  );
  const makeDeparture = (entry: DepartureEntry): DepartureDirector =>
    new DepartureDirector({
      bodies: departureBodies,
      destinations: DESTINATIONS,
      entry,
      motion: departureMotion,
      settings: settings.departure
    });
  // A game already under way — a Session Resume — has chosen its Destination already.
  let departure = makeDeparture(
    resumeRead.kind === 'restored' ? 'done' : 'carousel'
  );
  let recordBensonMessage = (): void => {};
  notices.synchronize(snapshot.bensonMessage);

  switch (ownershipOutcome.kind) {
    case 'blocked':
      notices.ownership('SESSION ACTIVE IN ANOTHER TAB');
      break;
    case 'owned':
      if (resumeRead.kind === 'restored') {
        notices.resumed();
      } else if (resumeRead.kind === 'invalid') {
        notices.couldNotResume(resumeRead.reason);
      } else if (resumeRead.kind === 'unavailable') {
        notices.failed(resumeRead.reason);
      }
      break;
    case 'unsupported':
      notices.ownershipUnavailable();
      break;
  }

  /// Shows a stopped session's message and bars returning to play, or clears both.
  const showFailure = (message: string | undefined): void => {
    failure.hidden = message === undefined;
    failure.textContent = message ?? '';
    chromePages.menu.querySelector<HTMLButtonElement>(
      '[data-goto="none"]'
    )!.disabled = message !== undefined;
  };
  const reportSessionFailure = (error: unknown): void => {
    if (session.failure === undefined) {
      throw error;
    }
    controls.releaseAll();
    clock.reset();
    showFailure(session.failure.message);
    menu.show('menu');
  };
  const presentSettled = (): void => {
    const settled = session.takeSettled();
    snapshot = settled.snapshot;
    sound.present(settled);
    recordBensonMessage();
  };
  const captureSettled = () => {
    try {
      presentSettled();
      return {
        location: session.location,
        snapshot: session.captureSaveSnapshot()
      };
    } catch (error) {
      reportSessionFailure(error);
      throw error;
    }
  };

  const makeResumePersistence = (
    protectedRecord = false
  ): SessionResumePersistence =>
    createSessionResumePersistence({
      capture: captureSettled,
      environment,
      onFailure: notices.failed,
      storage: !protectedRecord && ownership.mayPersist() ? storage : undefined
    });
  // Only a successful Load or an explicit New Game can replace a refused record.
  let resumePersistence = makeResumePersistence(resumeRead.kind === 'invalid');
  const checkpointChangedResume = (force = true): void => {
    if (!ownership.mayPersist() || session.failure !== undefined) {
      return;
    }
    resumePersistence.dirty();
    resumePersistence.checkpoint(force);
  };
  const flushResume = (): void => {
    if (ownership.mayPersist() && session.failure === undefined) {
      resumePersistence.checkpoint(true);
    }
  };

  type PresentedAction =
    | void
    | readonly PresentationEvent[]
    | { readonly events: readonly PresentationEvent[] };
  const eventsFrom = (
    result: PresentedAction
  ): readonly PresentationEvent[] => {
    if (result === undefined) {
      return [];
    }
    if (Array.isArray(result)) {
      return result as readonly PresentationEvent[];
    }
    return (result as { readonly events: readonly PresentationEvent[] }).events;
  };
  /// Actions pressed during a Doorway Transition, held until it ends: the ST queues keys in
  /// its keyboard buffer while play is frozen and reads one per pass afterwards (ADR 0091).
  const heldActions: (() => PresentedAction)[] = [];
  const performAndRefresh = (action: () => PresentedAction): void => {
    if (
      replacement.pending ||
      !ownership.mayAdvance() ||
      session.failure !== undefined
    ) {
      return;
    }
    if (snapshot.doorwayTransition !== undefined) {
      heldActions.push(action);
      return;
    }
    const arrivalOwned = arrival.isActive();
    try {
      const result = action();
      snapshot = session.snapshot;
      sound.present({
        events: eventsFrom(result),
        snapshot,
        ...(arrivalOwned ? { suppressTransient: true } : {})
      });
      presentSettled();
      checkpointChangedResume();
    } catch (error) {
      reportSessionFailure(error);
    }
  };

  const controls = new BrowserControlProfile({
    drop: () => performAndRefresh(() => session.drop()),
    extendedControls: () => preferences.current().extendedControls,
    fire: () => performAndRefresh(() => session.fire()),
    leaveCraft: () => performAndRefresh(() => session.leaveCraft()),
    // Targ has no Damocles Lift: its lift is the Lift Journey, ridden with `rideLift`. The live
    // Benson Script owns the message line, so this scripted shell has no pager either.
    occupancy: () => snapshot.occupancy,
    playerInput: code => performAndRefresh(() => session.input(code)),
    reach: action => performAndRefresh(() => session.reach(action)),
    // Free Look is never saved, so levelling it has nothing to present or checkpoint.
    recentreLook: () => session.recentreLook(),
    rideLift: () => performAndRefresh(() => session.rideLift()),
    shutThrottle: () => performAndRefresh(() => session.shutThrottle()),
    // One key hurries Benson along, and during the Arrival that means the whole opening: the
    // narration is finished at once and the opening script is run to the join.
    skipMessage: () =>
      performAndRefresh(() => {
        if (arrival.isActive()) {
          arrival.skipToJoin();
          // Fast-forwarding is synchronous work, not game time. Without resetting here, the
          // next animation frame charges that wall-clock pause to Benson and consumes an entire
          // active display burst before the browser can paint its first entering characters.
          clock.reset();
        } else {
          session.skipMessage();
        }
      }),
    // Targ's relative keys already step its notch ladder, doubling and halving (ADR 0059).
    throttleNotchStep: direction =>
      performAndRefresh(() => session.throttleStep(direction)),
    throttleNotchValue: notch =>
      performAndRefresh(() => session.throttleNotchValue(notch)),
    throttleStep: delta => performAndRefresh(() => session.throttleStep(delta))
  });

  const release = (): void => {
    controls.releaseAll();
    clock.reset();
    session.intent = IDLE;
  };
  applyControlPreferences = changed => {
    if (!changed.extendedControls) {
      session.recentreLook();
    }
  };
  installSuspensionHandlers(window, document, release);

  const audio = installAudioLifecycle({
    document,
    ownership,
    presenter: sound,
    window
  });
  const menu = installSystemMenu({
    onLayer: layer => {
      if (layer === 'none' && session.failure !== undefined) {
        menu.show('menu');
        return;
      }
      audio.layerChanged(layer);
      if (layer === 'controls') {
        renderControlsPage(
          chromePages.controls,
          controls.describe(false, keyNames)
        );
      }
      if (layer === 'menu') {
        notices.menuOpened();
        if (ownership.mayPersist() && session.failure === undefined) {
          resumePersistence.checkpoint(true);
        }
      }
    },
    pages: chromePages,
    release,
    surface
  });
  if (!ownership.mayAdvance()) {
    menu.show('ownership');
  }
  handleOwnershipLost = () => {
    replacement.invalidate();
    sound.resetFromSnapshot(snapshot);
    sound.suspend();
    release();
    shellConsole.close();
    notices.ownership('SESSION OPENED ELSEWHERE');
    chromePages.ownership.querySelector<HTMLElement>(
      '.chrome-title'
    )!.textContent = 'SESSION OPENED ELSEWHERE';
    menu.show('ownership');
  };

  // Chrome roots declare themselves in the markup, so a new surface owns its keys by carrying
  // the attribute rather than by being named here.
  const chromeFocus = (): boolean =>
    document.activeElement?.closest('[data-shell-chrome]') != null;
  const routerState = (): RouterState => ({
    chromeFocus: chromeFocus(),
    console: shellConsole.isOpen() ? 'open' : 'closed',
    layer: menu.layer(),
    opening: departure.atCarousel()
      ? 'carousel'
      : departure.inJourney()
        ? 'journey'
        : arrival.gatesInput()
          ? 'arrival'
          : 'none'
  });

  const prepareWalkabout = (
    restored: Walkabout | undefined,
    resumed: boolean
  ) => {
    if (restored === undefined) {
      // Takeover of an invalid record leaves it protected until Load or New Game.
      const protectedResume = makeResumePersistence(true);
      return () => {
        resumePersistence = protectedResume;
      };
    }
    const nextSnapshot = restored.session.snapshot;
    const nextPersistence = makeResumePersistence();
    const nextNames = objectNamesOf(restored.world.objects);
    const nextDeparture = makeDeparture(resumed ? 'done' : 'carousel');
    const nextArrival = makeArrival(!resumed, restored.session);
    return () => {
      const previous = session;
      session = restored.session;
      world = restored.world;
      names = nextNames;
      snapshot = nextSnapshot;
      resumePersistence = nextPersistence;
      opening = restored.opening;
      departure = nextDeparture;
      arrival = nextArrival;
      heldActions.length = 0;
      void previous.close().catch(reportWorldCleanupFailure);
      targClock.reset();
      showFailure(undefined);
      try {
        sound.resetFromSnapshot(snapshot);
      } catch (error) {
        notices.audioUnavailable();
        globalThis.reportError(error);
      }
    };
  };

  /// Commit the Destination the carousel is on. The journey begins; the Arrival waits at its end.
  /// Published at once so the chrome follows the commit rather than the next frame.
  const commitDestination = (): void => {
    departure.commit();
    publish();
  };
  /// Hurry the committed journey and the Arrival to the join. One control, one outcome: the
  /// game at the status report, identical to the one watching reaches.
  const skipToTarg = (): void =>
    performAndRefresh(() => {
      if (!departure.inJourney()) {
        return;
      }
      departure.skipJourney();
      arrival.skipToJoin();
      // Fast-forwarding is synchronous work, not game time (see the skip key below).
      clock.reset();
    });

  const replace = (saved?: Parameters<typeof createWalkabout>[2]) =>
    replacement.run(
      ownership.mayAdvance,
      () => {
        release();
        return createWalkabout(bundle, settings, saved);
      },
      candidate => {
        const commit = prepareWalkabout(candidate, saved !== undefined);
        return () => {
          commit();
          bensonTranscript.synchronize(snapshot.bensonMessage);
          checkpointChangedResume();
          menu.show('none');
        };
      }
    );

  const persistence = createSavePersistence({
    capture: captureSettled,
    environment,
    release,
    restore: async (savedSnapshot, slot) => {
      await replace(savedSnapshot);
      shellConsole.write(BensonMessageTranscript.loaded(slot));
    },
    storage
  });
  installStorageWatch(
    window,
    ALL_SLOTS.map(slotStorageKey),
    persistence.dismiss
  );
  installSaveChooser({ page: chromePages.saves, persistence });
  const shellConsole = installConsole(
    consoleElements,
    {
      cellSize: () => world.cellSize,
      cellsPerAxis: () => SURFACE_AXIS_MODULUS / world.cellSize,
      hasRoom: id => world.rooms.has(id),
      objectName: slot => bundle.text?.messages[slot]?.text,
      objectSlots: () => world.objects.length,
      pads: () => navigator.getGamepads?.() ?? [],
      persistence,
      preferences,
      present: events => {
        snapshot = session.snapshot;
        sound.present({ events, snapshot });
      },
      reportLoad: lines => shellConsole.write(lines),
      session: () => session,
      setTime: secondsOfDay =>
        targClock.set(session.snapshot.elapsed, secondsOfDay),
      setWeather: weather => {
        weatherOverride = weather;
      },
      time: () => targClock.secondsOfDay(session.snapshot.elapsed),
      typeface: face => {
        applyTypeface(document.documentElement, face, {
          key: titleKeys.typeface,
          storage
        });
      },
      weather: () => describeWeather(weatherWhere(), weatherOverride)
    },
    release,
    {
      execute: (
        command: ConsoleCommand,
        deps: Parameters<typeof executeConsoleCommand>[1]
      ) => {
        try {
          if (replacement.pending || !ownership.mayAdvance()) {
            return ['Session unavailable'];
          }
          const result = executeConsoleCommand(command, deps);
          if (command.kind === 'load') {
            return result;
          }
          presentSettled();
          checkpointChangedResume();
          return result;
        } catch (error) {
          reportSessionFailure(error);
          throw error;
        }
      },
      parse: parseConsoleLine,
      persistence: storedConsoleHistory(storage, titleKeys.consoleHistory)
    }
  );
  recordBensonMessage = () => {
    shellConsole.write(bensonTranscript.observe(snapshot.bensonMessage));
  };
  installSettingsView({
    page: chromePages.settings,
    preferences,
    root: document.documentElement,
    storage,
    typefaceKey: titleKeys.typeface
  });

  const takeover = installSessionTakeoverChannel({
    mayPersist: () => ownership.mayPersist(),
    name: titleKeys.ownershipChannel,
    onYield: () => {
      flushResume();
      ownership.release();
      handleOwnershipLost();
    }
  });

  const newGameButton = chrome.newGame;
  const newGame = createNewGameAction(() => {
    void replace().then(
      () => shellConsole.write(BensonMessageTranscript.newGame()),
      error => notices.failed(String(error))
    );
  });
  const refreshNewGame = (): void => {
    newGameButton.textContent = newGame.armed()
      ? 'CONFIRM NEW GAME'
      : 'NEW GAME';
    newGameButton.classList.toggle('armed', newGame.armed());
  };
  newGameButton.addEventListener('click', () => {
    newGame.press();
    refreshNewGame();
  });
  newGameButton.addEventListener('blur', () => {
    newGame.disarm();
    refreshNewGame();
  });

  const takeOverButton = chrome.takeOver;
  takeOverButton.addEventListener('click', async () => {
    takeOverButton.disabled = true;
    try {
      const yielded = await takeover.requestCooperativeTakeover();
      let outcome = yielded
        ? await ownership.claim()
        : await ownership.takeOver();
      if (outcome.kind === 'blocked') {
        outcome = await ownership.takeOver();
      }
      if (outcome.kind === 'owned') {
        await replacement.run(
          ownership.mayAdvance,
          async () => {
            const recovered = await recover();
            const candidate =
              recovered.kind === 'restored'
                ? recovered.session
                : recovered.kind === 'invalid'
                  ? undefined
                  : await createWalkabout(bundle, settings);
            return { candidate, recovered, session: candidate?.session };
          },
          ({ candidate, recovered }) => {
            const commit = prepareWalkabout(
              candidate,
              recovered.kind === 'restored'
            );
            return () => {
              commit();
              notices.dismiss();
              bensonTranscript.synchronize(snapshot.bensonMessage);
              notices.synchronize(snapshot.bensonMessage);
              if (recovered.kind === 'restored') {
                notices.resumed();
              }
              if (recovered.kind === 'invalid') {
                notices.couldNotResume(recovered.reason);
              }
              if (recovered.kind === 'unavailable') {
                notices.failed(recovered.reason);
              }
            };
          }
        );
        chromePages.ownership.querySelector<HTMLElement>(
          '.chrome-title'
        )!.textContent = 'SESSION ACTIVE IN ANOTHER TAB';
        menu.show('none');
      }
    } catch (error) {
      notices.failed(String(error));
    } finally {
      takeOverButton.disabled = false;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushResume();
    }
  });
  window.addEventListener('pagehide', flushResume);
  window.addEventListener('pagehide', () => takeover.close());

  const pointerTakeTarget = (event: MouseEvent): number | undefined => {
    const state = routerState();
    const interaction = session.content.interaction;
    const pointer = canvasPointer(canvas, {
      x: event.clientX,
      y: event.clientY
    });
    if (
      state.opening !== 'none' ||
      chromeHasKeyboard(state) ||
      interaction === undefined ||
      pointer === undefined ||
      replacement.pending ||
      !ownership.mayAdvance()
    ) {
      return undefined;
    }
    return takeTargetAt(
      world,
      snapshot,
      interaction,
      VIEWPORT,
      pointer.point,
      pointer.hitSlop
    );
  };
  canvas.addEventListener('pointermove', event => {
    const target = pointerTakeTarget(event);
    if (target === undefined) {
      delete canvas.dataset['takeTarget'];
    } else {
      canvas.dataset['takeTarget'] = String(target);
    }
  });
  canvas.addEventListener('pointerleave', () => {
    delete canvas.dataset['takeTarget'];
  });
  canvas.addEventListener('click', event => {
    if (event.button !== 0) {
      return;
    }
    const target = pointerTakeTarget(event);
    if (target === undefined) {
      return;
    }
    performAndRefresh(() => session.reach('take', target));
    delete canvas.dataset['takeTarget'];
    publish();
    event.preventDefault();
  });

  window.addEventListener('keydown', event => {
    switch (routeKey(routerState(), event)) {
      case 'browser':
      case 'chrome':
      case 'opening-held':
        return;
      case 'opening':
        if (!replacement.pending) {
          commitDestination();
        }
        event.preventDefault();
        return;
      case 'escape': {
        // Escape both enters and leaves the chrome, and the console sits over whatever else is
        // open, so one function decides which of the two it reaches.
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
        if (replacement.pending || controls.keyDown(event)) {
          event.preventDefault();
        }
    }
  });
  window.addEventListener('keyup', event => {
    // Key releases always reach the Control Profile first: a key held when chrome took focus
    // must not stay held forever. Only a release it actually consumed needs routing.
    if (!controls.keyUp(event)) {
      return;
    }
    if (routeKey(routerState(), event) === 'game') {
      event.preventDefault();
    }
  });

  installPanelScale(panelRoot, panelScale, (target, onResize) => {
    new ResizeObserver(onResize).observe(target);
  });
  const panel = installPanel(panelElements, {
    targ: installTargPanel(
      document.getElementById('targ-panel-canvas') as HTMLCanvasElement,
      targPanelDocument
    )
  });
  // The run lamp toggles running, as R does: the one panel control Targ's panel has (#599).
  const panelControls = installPanelControls(
    document.getElementById('panel-targ')!,
    TARG_PANEL_LAYOUT,
    {
      mayAct: () => {
        const state = routerState();
        return (
          !state.chromeFocus &&
          state.console === 'closed' &&
          state.layer === 'none' &&
          state.opening === 'none' &&
          !replacement.pending &&
          ownership.mayAdvance()
        );
      },
      toggleRunning: () => {
        controls.toggleRunning();
        publish();
      }
    }
  );
  const departureView = installDepartureView({
    destinations: DESTINATIONS,
    elements: departureElements,
    onCommit: commitDestination,
    onSkip: skipToTarg
  });
  const panelContext = (): PanelContext => ({
    cellSize: world.cellSize,
    clock: formatTargTime(targClock.secondsOfDay(snapshot.elapsed), '-'),
    // Object names are fixed content, so they are gathered once per world rather than per frame.
    objectNames: names
  });
  const publish = (): void => {
    const departing = departure.isActive();
    const arriving = arrival.isActive();
    const phase = arrival.current().kind;
    // Deep space keeps the message window blank: the Departure has no narration of its own, and
    // the title card is the Arrival's first beat, not the Departure's last.
    const narration = departing
      ? ''
      : arriving
        ? arrival.narrationText()
        : undefined;
    const pose = arrival.pose();
    const presentation = effectivePresentation(
      settings.presentation,
      preferences.current()
    );
    const framePresentation = {
      ...presentation,
      orreryElapsed: targClock.elapsed(snapshot.elapsed)
    };
    const sharedOptions = {
      atmosphere: weathered(
        atmosphere,
        weatherScale(
          weatherBody,
          targClock.days(snapshot.elapsed),
          weatherOverride
        ) * hazeScaleOf(preferences.current())
      ),
      outputHeight: canvas.height,
      // The player's weight and glow choices are presentation, so they are read per frame the
      // same way the sky's preset is.
      strokes: enhancedStrokesOf(preferences.current())
    };
    const frame = departing
      ? { kind: 'targ' as const, plan: departure.framePlan(VIEWPORT) }
      : arriving
        ? arrivalFramePlan(phase, {
            field: arrival.fieldProgress(),
            pose,
            presentation: framePresentation,
            shared: sharedOptions,
            size: VIEWPORT,
            snapshot,
            world,
            ...(renderer.orrery === undefined
              ? {}
              : { orrery: renderer.orrery })
          })
        : planTargFrame(
            world,
            snapshot,
            VIEWPORT,
            renderer.orrery,
            framePresentation,
            sharedOptions
          );
    const drawn = drawTargFrame(frame, renderer, shared);
    const player = snapshot.player;
    const panelModel = panelViewModel(
      snapshot,
      panelContext(),
      // Read from the Control Profile rather than from the session's intent, which the release
      // path resets to `IDLE` while the toggle itself stays latched.
      controls.intent.running
    );
    panelControls.update({ running: controls.intent.running });
    panel.draw(
      departing || arriving
        ? arrivalPanelViewModel(
            panelModel,
            {
              narration,
              pose,
              unmeasured: departing || arrival.readsAsterisks()
            },
            world.cellSize
          )
        : panelModel
    );

    recordBensonMessage();
    const saveMessage = persistence.message(
      snapshot.bensonMessage?.displayText ?? ''
    );
    // A Save's own notice still comes first; the Arrival's narration then takes the line ahead
    // of a resume notice, which will still be there to show when the opening is over.
    // A short answer window can pass entirely under a resume notice.
    const publishedMessage =
      session.awaitingAnswer && menu.layer() === 'none'
        ? { source: 'game', text: snapshot.bensonMessage?.displayText ?? '' }
        : saveMessage.source === 'shell'
          ? saveMessage
          : (arrivalStripText(narration) ??
            notices.message(snapshot.bensonMessage));
    updateText(message, publishedMessage.text);
    message.dataset['source'] = publishedMessage.source;
    message.dataset['bensonColour'] =
      publishedMessage.source === 'game' && snapshot.bensonColour !== undefined
        ? String(snapshot.bensonColour)
        : '';
    surface.dataset['arrival'] = phase;
    surface.dataset['departure'] = departure.current().kind;
    surface.dataset['departureMotion'] = departureMotion;
    departureView.update(departure);
    updateText(credits, `${snapshot.credits} CREDITS`);
    updateText(
      status,
      statusText(snapshot, world.cellSize, drawn, framesPerSecond)
    );
    surface.dataset['state'] =
      session.failure === undefined ? 'ready' : 'failed';
    canvas.dataset['lines'] = String(drawn.lines);
    canvas.dataset['points'] = String(drawn.points);
    canvas.dataset['x'] = String(player.position.x);
    canvas.dataset['y'] = String(player.position.y);
    canvas.dataset['z'] = String(player.position.z);
    canvas.dataset['heading'] = String(player.heading);
    canvas.dataset['pitch'] = String(player.pitch);
    canvas.dataset['speed'] = String(player.speed);
    canvas.dataset['throttle'] = String(snapshot.throttleNotch);
    canvas.dataset['mode'] = snapshot.mode;
    canvas.dataset['room'] =
      snapshot.location.kind === 'room' ? String(snapshot.location.id) : '';
    canvas.dataset['cell'] =
      snapshot.location.kind === 'surface' ? panelModel.locationLabel : '';
    canvas.dataset['craft'] =
      snapshot.occupancy.kind === 'aboard'
        ? String(snapshot.occupancy.slot)
        : '';
    canvas.dataset['carried'] = snapshot.carriedStack.join(' ');
    canvas.dataset['credits'] = String(snapshot.credits);
    canvas.dataset['elapsed'] = String(snapshot.elapsed);
    canvas.dataset['clock'] = panelModel.clock;
    canvas.dataset['ending'] = endingKey(snapshot.ending);
    canvas.dataset['lift'] =
      snapshot.liftJourney === undefined ? '' : snapshot.liftJourney.direction;
    const INTERSTELLAR_SHIP_SLOT = 7;
    const HOSTILE_CRAFT_SLOT = 15;
    canvas.dataset['doorwayTransition'] =
      snapshot.doorwayTransition === undefined
        ? ''
        : snapshot.doorwayTransition.direction;
    canvas.dataset['colonyCraft'] = String(session.game.colonyCraftFlag !== 0);
    canvas.dataset['attacker'] = String(
      snapshot.residence.get(HOSTILE_CRAFT_SLOT)?.kind === 'surface'
    );
    canvas.dataset['worldFlipped'] = String(snapshot.worldFlipped);
    canvas.dataset['poweramp'] = String(snapshot.core.poweramp);
    canvas.dataset['running'] = String(controls.intent.running);
    canvas.dataset['benson'] = (
      snapshot.bensonMessage?.completedText ??
      snapshot.bensonMessage?.displayText ??
      ''
    ).trim();
    const shipResidence = snapshot.residence.get(INTERSTELLAR_SHIP_SLOT);
    canvas.dataset['ship'] =
      shipResidence === undefined
        ? ''
        : shipResidence.kind === 'room'
          ? `room ${shipResidence.id}`
          : shipResidence.kind === 'surface' && shipResidence.at !== undefined
            ? `surface ${shipResidence.at.x} ${shipResidence.at.y} ${shipResidence.at.z}`
            : shipResidence.kind;
  };

  publish();
  const frame = (timestamp: number): void => {
    // The pads are read before the steps, as a key event arrives before them, and Start is
    // Escape from play.
    if (
      !replacement.pending &&
      controls.pollPads(connectedPads(navigator), routePad(routerState()))
    ) {
      menu.show('menu');
    }
    // The System Menu pauses the session rather than hiding it: the frame keeps being drawn, so
    // the player can see what they are about to return to, but no time passes.
    if (
      menu.layer() === 'none' &&
      !replacement.pending &&
      ownership.mayAdvance() &&
      session.failure === undefined
    ) {
      try {
        clock.frame(timestamp, seconds => {
          // The Departure gives the session nothing at all; the Arrival then advances the session
          // itself while it presents, so that watching the opening and skipping it hand the
          // session the same run of steps.
          if (departure.isActive()) {
            departure.step(seconds);
            return;
          }
          if (arrival.ownsSession()) {
            arrival.step(seconds);
            return;
          }
          const endingBefore = session.ending;
          session.intent = controls.intent;
          const stepped = session.advance(seconds);
          snapshot = stepped.snapshot;
          const held =
            snapshot.doorwayTransition === undefined
              ? heldActions.shift()
              : undefined;
          if (held !== undefined) {
            performAndRefresh(held);
          }
          if (opening !== undefined) {
            sound.present({ ...opening, snapshot });
            opening = undefined;
          }
          sound.present(stepped);
          // Any move of the Ending Phase is a boundary, not just the one out of
          // active play: a reload during the mature presentation should come back
          // to it rather than replay the phase it had already left.
          checkpointChangedResume(
            endingKey(endingBefore) !== endingKey(session.ending)
          );
        });
      } catch (error) {
        reportSessionFailure(error);
      }
    } else {
      clock.reset();
    }

    if (lastFrame !== undefined) {
      frameCount += 1;
      frameSeconds += Math.max(0, (timestamp - lastFrame) / 1000);
      if (frameSeconds >= 0.5) {
        framesPerSecond = frameCount / frameSeconds;
        frameCount = 0;
        frameSeconds = 0;
      }
    }
    lastFrame = timestamp;
    publish();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
} catch (error) {
  surface.dataset['state'] = 'failed';
  message.textContent = 'Could not start the Browser Shell';
  credits.textContent = '';
  status.textContent = 'STARTUP FAILED';
  failure.hidden = false;
  failure.textContent = String(error);
}
