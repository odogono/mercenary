# web/src

One directory per concern. Pages load a `boot.ts` (`web/*.html` names which). Each module opens with a `///` comment saying what it owns; read that before reading the body.

## Titles

- `shell/`: the Targ Browser Shell (`index.html`): boot, routing, menus, the Shell Console and its history, Saves, Session Resume, Arrival, input, gamepad, settings and controls views. `targPanelDocument.ts`, `targPanelWriter.ts` and `targPanelView.ts` recover the ST panel presentation over explicit C64 readout adapters (ADR 0072). `panelControls.ts` lays the pointer and keyboard controls every Title's panel shares over its pixels: the head, the centre box and the run lamp. Authentic Targ draws through `frame.ts`; Enhanced Targ draws its surface and Rooms through the shared planner, with `enhancedScene.ts` as its adapter and `enhancedFrame.ts` drawing Targ's own passes around the plan (ADR 0087).
- `damocles/`: Damocles play (`damocles.html`). `session.ts` (about 5,000 lines) owns the Gameplay Session; separate files hold Arrival (`arrival.ts`, ADR 0099), Save (`save.ts`), the sky (`sky.ts`), the comet (`comet.ts`), craft data binding (`craftProgram.ts`), landing policy (`spacePolicy.ts`), the Trading Post economy (`tradingPost.ts`), the Carried Stack's bytes (`stackBytes.ts`), documents, the encounter, the detonator and sound.
  `damocles/gameplay.ts` holds the balance, extra carried flags, encounter gate and noise cursor. `damocles/messages.ts` handles the display timing, document blocks and deferred BOOK actions.
  `damocles/talk/` holds the six Talk Scripts, trigger map, World Port and display adapter. `damocles/story.ts` defines the session interface. Save schema 34 stores active Runs and the display together. The original interpreter lives in `test/damocles-original/` for comparisons.
  `panelDocument.ts` validates the recovered panel payload, `panelWriter.ts` owns Damocles's composer and raw-word adapters, and `panelView.ts`/`panelElement.ts` retain accessible readouts and controls. The authored Targ/Flyover rendition remains in `shell/` (ADR 0071).
- `dion/`: Mercenary III (`dion.html`). `boot.ts` runs `TourcraftSession` from `tourcraftSession.ts`, with expanded content, manual EAGLE flight, taxi/TOURCRAFT, interactions and Save/Resume. `TourcraftSession` extends `DionSessionBase` in `session.ts`, which supplies the shared foot behaviour; every taxi and bus runs on the fleet in `buses.ts`. The [NorthTalk adapter](dion/talk/engine.ts) runs all 122 entries and uses `message.ts` for the scrolling bar. Save schema 24 stores the NorthTalk Group and display state. The original interpreter lives in `test/dion-original/` for comparisons. For feature owners, exporters and focused tests, use [the Dion map](../../docs/agents/dion.md).
- `session/`: the Targ Gameplay Session (ADR 0018), its Save and lift journeys.
- `benson/` owns the Benson Display. `talk/targ.ts` connects Targ's Talk Scripts to the display, sound, Surface Regions and World Port (`talk/worldPort.ts`, ADR 0083). The historical interpreter is a test oracle under `test/oracle/`.

## Engine shared by titles

- `talk/host.ts` runs one NorthTalk Group per Gameplay Session, including dialogue, input, reaction limits and continuation storage ([ADR 0101](../../docs/adr/0101-share-northtalk-across-the-titles.md)). Each Title supplies a `TalkTitle`. See [Writing Talk Scripts](../../docs/design/northtalk-authoring.md) for examples from all three Titles. Targ imports `talk/dialogue.talk` as `benson` to preserve Save compatibility.
- `gameCore/`: the pure simulation step (state, intent, elapsed time).
- `flight/`: Targ's craft Mover, the Reference Build's filters; Damocles and Mercenary III fly with `craft/pass.ts`. `onFoot/`: the on-foot Mover shared by Damocles and Mercenary III.
- `craft/`: the evidenced Damocles/Mercenary III numeric craft and space passes, arithmetic tables and structural inputs. Each Title owns orchestration and effects (ADR 0074).
- `navigation/`: Room walls and Doorways. `interaction/`: shared Carried Stack rules and Head Commands; each Title owns resident state, tables and effects (ADRs 0075/0076).
- `orientation/`, `projection/`, `math/` (the governed elementary functions, ADR 0022).
- `world/`: the render-ready world built from the payload. `coast/`: horizon fill, islands and roads.
- `sky/`: the Targ System, the Orrery read from it, and Body Time. `text/`: composing decoded messages.
- `sound/`: Targ’s bounded SID synth, worklet and presenter, and the ST door sound its worklet plays on a YM2149 beside the SID (`targDoorSound.ts`). Damocles and Dion use the YM2149 core in `damocles/psg.ts` with their own sound drivers. `soundboard/` owns the listening page and arrangements.
- `scene/`: frame colours. `rendering/`: the WebGL2 Filled Presentation renderer shared by Damocles and Dion.
- `enhanced/`: the one Enhanced planner Damocles and Dion share (ADR 0077): the scene a Title supplies, the frame, the sky triangles, Sunlight, a Body's Atmosphere and its Haze (`atmosphere.ts`, ADR 0088), Weather over that Haze (`weather.ts`, ADR 0090), and the interpolation that draws the view between simulation passes (ADR 0078). `structure/`: structure selection, regions, entrance attachments and their doors (`selection.ts`), the Lift both Titles share (`lift.ts`, ADR 0079) and their shared Transporter rules (`transporter.ts`, ADR 0096).
- `settings/`: tuned values kept as data.

## Data and tooling

- `payload/`: loading and validating the Data Payload; [`payload/README.md`](../../payload/README.md) maps each document to its reader. `server/`: what `serve.ts` serves.
- `../playthrough/`: the Solution Playthrough harness, outside `src/`; [its README](../playthrough/README.md) maps it.
- `trace/`: reading Golden Traces, used by Replay Gates and the trace tooling.
- `atlas/`, `catalogue/`, `dionCatalogue/`, `flyover/`, `soundboard/`, `targAssetBrowser/`: inspection pages (`atlas.html`, `catalogue.html`, `dion-catalogue.html`, `flyover.html`, `sounds.html`, `targ-assets.html`). The Targ Asset Browser lists every Targ model to find what to edit in Blender.
- `geometry/`: the shared Geometry Asset and Asset Sidecar contract, recovery and composition (ADR 0081). Targ loads its object models and Surface Cells as Recovered Baselines, lays the edited and Authored Assets in `assets/targ/` over them (`targAssets.ts`; `tools/targ-assets.ts` adopts, reviews and freshness-checks them), and the World composes them through the payload readers.
- `geometrySpike/`: the #671 Blender geometry round-trip spike.
- `hash/`: SHA-256 as hex, shared by every payload and asset identity check.

## Large files

To outline a large class such as `damocles/session.ts`, `dion/tourcraftSession.ts` or `dion/frame.ts`, list its members and read the `///` comment above the one you need:

```sh
rg -n '^  (static |get |set |private )*#?\w+\(' src/damocles/session.ts
```
