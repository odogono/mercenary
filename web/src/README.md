# web/src

Find the entry point in the page’s HTML under [web/](../). Look for a `///` ownership comment above the imports or the declaration you need. For a large class, [list its members](#large-files).

## Titles

### Targ

- [Browser Shell](shell/boot.ts) for [index.html](../index.html) — routing, System Menu, Shell Console and history, Arrival, input, gamepad, settings and controls. [Panel controls](shell/panelControls.ts) handle the head, centre box and run lamp for all three Titles.
- [ST panel data](shell/targPanelDocument.ts), [writer](shell/targPanelWriter.ts) and [view](shell/targPanelView.ts) use explicit C64 readout adapters (ADR 0072). [Authentic](shell/frame.ts) draws the frame directly. Enhanced uses the shared planner through its [scene adapter](shell/enhancedScene.ts) and draws its own [frame passes](shell/enhancedFrame.ts) (ADR 0087).
- [Gameplay Session](session/index.ts) and [lift journeys](session/liftJourney.ts) (ADR 0018). The [Talk adapter](talk/targ.ts) connects Talk Scripts to the [Benson Display](benson/), sound, Surface Regions and [World Port](talk/worldPort.ts) (ADR 0083). The historical interpreter is a [test oracle](../test/oracle/).
- The [Targ World](session/targWorld.ts) defines components and the savepoint shared by the [Targ player](session/targPlayer.ts), [Residents, Occupancy and the Carried Stack](session/residents.ts) and the [Site Ledger](session/sites.ts) (ADR 0103). The player system commits pose, walking counters, wall contact and vehicle controls on the session entity. Its `flightState` component holds flight mode, the installed Mover, throttle, the latest poweramp reading, the Colony Craft flag and the touchdown verdict. A crash commits the parked craft and the on-foot pose together. The same entity holds the occupied Resident reference. `TargResidents` updates it together with craft placement.

### Damocles

- [Browser Shell](damocles/boot.ts) for [damocles.html](../damocles.html) and [Arrival](damocles/arrival.ts) (ADR 0099). The shared [Presentation Timeline](shell/presentationTimeline.ts) resolves briefing cues against flight moments (ADR 0102). [Panel data](damocles/panelDocument.ts), [writer](damocles/panelWriter.ts), [view](damocles/panelView.ts) and [element](damocles/panelElement.ts) handle the recovered panel and accessible readouts. The authored Targ/Flyover rendition lives in [the shell](shell/) (ADR 0071).
- [Gameplay Session](damocles/session.ts) opens one ECS World before synchronous play. [Residents](damocles/residents.ts) own placement, removal, Occupancy, the Carried Stack and BRIEFCASE state. The [Damocles player](damocles/player.ts) owns the Pose, Free Look, run toggle, wall contact and on-foot pass phase. The [Damocles flight system](damocles/flight.ts) owns craft controls, Mover words, navigation and the craft pass phase. Boarding and Leave commit the Pose and craft with the occupied Resident reference and its Object Residence. All three Titles share [identity lookup, stack references and transactions](session/gameplayWorld.ts). The Gameplay Session coordinates the [sky](damocles/sky.ts), [comet](damocles/comet.ts), [craft data](damocles/craftProgram.ts), [landing policy](damocles/spacePolicy.ts), [Trading Post](damocles/tradingPost.ts), [Carried Stack bytes](damocles/stackBytes.ts), [documents](damocles/documents.ts), [encounter](damocles/encounter.ts), [timed detonator](damocles/timedDetonator.ts) and [sound](damocles/sound.ts). [Gameplay state](damocles/gameplay.ts) holds the balance, extra carried flags, encounter gate and noise cursor.
- [Story interface](damocles/story.ts), [Talk Scripts and adapters](damocles/talk/), [display timing, document blocks and deferred BOOK actions](damocles/messages.ts). The [original interpreter](../test/damocles-original/) runs in comparison tests.

### Mercenary III (Dion)

- [Browser Shell](dion/boot.ts) for [dion.html](../dion.html) runs [TourcraftSession](dion/tourcraftSession.ts), which opens one ECS World before synchronous play. [Residents](dion/residents.ts) own identity, model bindings, placement, Held Bits, the Carried Stack and BRIEFCASE Store. The [Dion map](../../docs/agents/dion.md) pairs feature owners with exporters, Damocles counterparts and focused tests.
- [NorthTalk](dion/talk/engine.ts) runs the live scripts. The [original interpreter](../test/dion-original/) runs in comparison tests.

## Saves and Session Resume

For manual Saves, start with [slot persistence](shell/saves.ts). For Session Resume, read the [contract](../../docs/session-resume.md#session-resume-contract), then trace [writes and restores](shell/resume.ts) and [tab ownership and takeover](shell/ownership.ts). [`titleStorageKeys`](shell/title.ts) supplies the storage keys for both paths.

| Title         | Save codec and schema                          | Manual Saves                                  | Session Resume                                                             |
| ------------- | ---------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------- |
| Targ          | [session/save.ts](session/save.ts)             | [shell/saves.ts](shell/saves.ts)              | [shell/resume.ts](shell/resume.ts)                                         |
| Damocles      | [damocles/save.ts](damocles/save.ts)           | [damocles/saves.ts](damocles/saves.ts)        | [damocles/resume.ts](damocles/resume.ts)                                   |
| Mercenary III | [dion/tourcraftSave.ts](dion/tourcraftSave.ts) | `createTourcraftSavePersistence` in the codec | `readTourcraftSession` and `createTourcraftResumePersistence` in the codec |

Targ ([ADR 0105](../../docs/adr/0105-replace-targ-gameplay-sessions-atomically.md)), Damocles ([ADR 0106](../../docs/adr/0106-replace-damocles-gameplay-sessions-atomically.md)) and Mercenary III ([ADR 0107](../../docs/adr/0107-replace-mercenary-iii-gameplay-sessions-atomically.md)) coordinate Load, New Game and takeover through [session replacement](shell/replacement.ts). Damocles also uses it for Atlas Travel. [Atlas marker moves](damocles/atlasMove.ts) close their temporary World under the ownership lock. For startup or recovery after a refused record, follow the Title's Browser Shell above. See [focused tests](#focused-tests).

## Focused tests

From `web/`, run `bun test test/<file>.test.ts` for unit tests or `PORT=<free-port> bun run test:e2e e2e/<file>.e2e.ts` for browser tests.

- **Saves and Session Resume** — [Save slots](../test/save-slots.test.ts), [Session Resume](../test/session-resume.test.ts) and [tab ownership](../test/session-ownership.test.ts).
- **Load, New Game and takeover** — [replacement coordinator](../test/session-replacement.test.ts), browser tests for [Targ reload, New Game and takeover](../e2e/walkabout.e2e.ts), [Damocles](../e2e/damocles-replacement.e2e.ts), [Atlas Travel](../e2e/atlas-travel.e2e.ts) and [Mercenary III](../e2e/dion-replacement.e2e.ts).
- **Targ Site Ledger** — [strikes and restoration](../test/site-ledger.test.ts), [persistence and faction counter limits](../test/site-persistence.test.ts) and [counting past the census and wraparound](../test/site-counter-boundary.test.ts).
- **Residents, Occupancy and the Carried Stack** — [Targ Take, Drop, Boarding and Leave](../test/targ-resident.test.ts), [Damocles Take and Drop](../test/damocles-take-drop.test.ts), [Boarding and Leave](../test/damocles-boarding.test.ts) and [Body changes](../test/damocles-body-switch.test.ts), [Mercenary III carry](../test/dion-carry-session.test.ts) and [VESTA election](../test/dion-vesta-election.test.ts). The [Phase 2 baseline](../../docs/design/ecs-migration.md#phase-2-baseline) maps each route to its saved fixtures.
- **Damocles movement** — [Spaceport doors, walking and restoration](../test/damocles-session.test.ts), [wall contact, strafing, Free Look and Lifts](../test/damocles-lift.test.ts) and [seated travel](../test/damocles-boarding.test.ts).
- **Targ movement** — [pose, walking, flight, landings, crashes and restoration](../test/targ-player.test.ts), [Free Look and strafing](../test/session-extensions.test.ts) and [Doorway Transitions](../test/doorway-transition.test.ts).
- **ECS delivery and performance** — [commands](../README.md#ecs-readiness), [browser imports](../e2e/ecs-delivery.e2e.ts), [benchmark configuration](../tools/ecs-benchmark.config.ts), [Playwright driver](../e2e/ecs-benchmark.bench.ts) and [simulation workloads](../e2e/ecs-benchmark.ts).

## Engine shared by titles

- [talk/host.ts](talk/host.ts) runs one NorthTalk Group per Gameplay Session, including dialogue, input, reaction limits and continuation storage ([ADR 0101](../../docs/adr/0101-share-northtalk-across-the-titles.md)). Each Title supplies a `TalkTitle`. See [Writing Talk Scripts](../../docs/design/northtalk-authoring.md) for examples from all three Titles. Targ imports [talk/dialogue.talk](talk/dialogue.talk) as `benson` to preserve Save compatibility.
- [gameCore/](gameCore/): the pure simulation step (state, intent, elapsed time).
- [flight/](flight/): Targ's craft Mover, the Reference Build's filters; Damocles and Mercenary III fly with [craft/pass.ts](craft/pass.ts). [onFoot/](onFoot/): the on-foot Mover shared by Damocles and Mercenary III.
- [craft/](craft/): the evidenced Damocles/Mercenary III numeric craft and space passes, arithmetic tables and structural inputs. Each Title owns orchestration and effects (ADR 0074).
- [navigation/](navigation/): Room walls and Doorways. [interaction/](interaction/): shared Carried Stack rules and Head Commands; each Title owns resident state, tables and effects (ADRs 0075/0076).
- [orientation/](orientation/), [projection/](projection/), [math/](math/) (the governed elementary functions, ADR 0022).
- [world/](world/): the render-ready world built from the payload. [coast/](coast/): horizon fill, islands and roads.
- [sky/](sky/): the Targ System, the Orrery read from it, and Body Time. [text/](text/): composing decoded messages.
- [sound/](sound/): Targ’s bounded SID synth, worklet and presenter, and the ST door sound its worklet plays on a YM2149 beside the SID ([targDoorSound.ts](sound/targDoorSound.ts)). Damocles and Dion use the YM2149 core in [damocles/psg.ts](damocles/psg.ts) with their own sound drivers. [soundboard/](soundboard/) owns the listening page and arrangements.
- [scene/](scene/): frame colours. [rendering/](rendering/): the WebGL2 Filled Presentation renderer shared by Damocles and Dion.
- [enhanced/](enhanced/): the shared Enhanced planner (ADR 0077): the scene a Title supplies, the frame, the sky triangles, Sunlight, a Body's Atmosphere and its Haze ([atmosphere.ts](enhanced/atmosphere.ts), ADR 0088), Weather over that Haze ([weather.ts](enhanced/weather.ts), ADR 0090), and the interpolation that draws the view between simulation passes (ADR 0078). [structure/](structure/): structure selection, regions, entrance attachments and their doors ([selection.ts](structure/selection.ts)), the Lift both Titles share ([lift.ts](structure/lift.ts), ADR 0079) and their shared Transporter rules ([transporter.ts](structure/transporter.ts), ADR 0096).
- [settings/](settings/): tuned values kept as data.

## Data and tooling

- [payload/](payload/): loading and validating the Data Payload; [`payload/README.md`](../../payload/README.md) maps each document to its reader. [server/](server/): what [serve.ts](../serve.ts) serves.
- [../playthrough/](../playthrough/): the Solution Playthrough harness, outside `src/`; [its README](../playthrough/README.md) maps it.
- [trace/](trace/): reading Golden Traces, used by Replay Gates and the trace tooling.
- [atlas/](atlas/), [catalogue/](catalogue/), [dionCatalogue/](dionCatalogue/), [flyover/](flyover/), [soundboard/](soundboard/), [targAssetBrowser/](targAssetBrowser/): inspection pages ([atlas.html](../atlas.html), [catalogue.html](../catalogue.html), [dion-catalogue.html](../dion-catalogue.html), [flyover.html](../flyover.html), [sounds.html](../sounds.html), [targ-assets.html](../targ-assets.html)). The Targ Asset Browser lists every Targ model to find what to edit in Blender.
- [geometry/](geometry/): the shared Geometry Asset and Asset Sidecar contract, recovery and composition (ADR 0081). Targ loads its object models and Surface Cells as Recovered Baselines, lays the edited and Authored Assets in [assets/targ/](../../assets/targ/) over them ([targAssets.ts](geometry/targAssets.ts); [tools/targ-assets.ts](../tools/targ-assets.ts) adopts, reviews and freshness-checks them), and the World composes them through the payload readers.
- [geometrySpike/](geometrySpike/): the #671 Blender geometry round-trip spike.
- [hash/](hash/): SHA-256 as hex, shared by every payload and asset identity check.

## Large files

From `web/`, outline a large class such as [damocles/session.ts](damocles/session.ts), [dion/tourcraftSession.ts](dion/tourcraftSession.ts) or [dion/frame.ts](dion/frame.ts) by listing its members.

```sh
rg -n '^  (static |get |set |private )*#?\w+\(' src/damocles/session.ts
```
