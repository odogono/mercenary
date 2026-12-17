# Data Payload

The tracked documents the browser serves under `/payload/` (ADR 0029). Each is written by a research lab's exporter and read through a typed loader in `web/src/`; take a document's shape from that loader's types rather than probing the JSON. Paths below are relative to `web/src/` unless they start with `research/`.

## Targ (the root)

If you rebuild `rooms.json` with the C64 exporter in `research/c64-reference-build/`, run `python3 -m targlab export-room-palettes` from [the ST lab](../research/targ-st/README.md) afterwards. The C64 exporter replaces the Room palettes. The ST step restores the required `palette.stFill` for every Room and updates `manifest.json`.

`payload/load.ts` loads them in the kit's order and `payload/read.ts` holds a reader per document; `geometry/targ.ts` recovers `objects.json` and `surface.json` as Recovered Baselines.

| Document                                                                                                                                                                               | Read by                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `manifest.json`, `world.json`, `objects.json`, `surface.json`, `rooms.json`, `underground.json`, `endgame.json`, `object-effects.json`, `interaction.json`, `flight.json`, `text.json` | `payload/load.ts`, `payload/read.ts`               |
| `sound.json`                                                                                                                                                                           | `payload/load.ts`, `sound/synth.ts`                |
| `typography.json`, `fonts/`                                                                                                                                                            | `shell/typography.ts`                              |
| `targ-st/panel.json`, `targ-st/title.json`                                                                                                                                             | `shell/targPanelDocument.ts`, `shell/titleLogo.ts` |

## Damocles (`damocles/`)

Written by `research/damocles-st/` (`damocleslab`).

| Document                               | Read by                                                  |
| -------------------------------------- | -------------------------------------------------------- |
| `catalogue.json`, `models/`            | `catalogue/data.ts` (`parseCatalogue`)                   |
| `system.json`                          | `damocles/boot.ts`, `atlas/boot.ts`, `catalogue/boot.ts` |
| `strings.json`                         | `damocles/strings.ts` (`DamoclesStrings`)                |
| `documents.json`, `arrival-poses.json` | `damocles/title.ts`, `damocles/poses.ts`                 |
| `panel.json`                           | `damocles/panelDocument.ts`                              |
| `music.json`                           | `damocles/music.ts`                                      |
| `title.json`                           | `damocles/titleLogo.ts`                                  |

## Mercenary III (`dion/`)

Written by `research/mercenary-iii-st/`; [the Dion map](../docs/agents/dion.md) has the export procedure and identity pins.

| Document                                                                                  | Read by                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tourcraft/` (manifest, `presentation/*.json`, `promotion.json`, `geometry/`)             | `dion/tourcraftContent.ts` (`loadTourcraftContent`): the playable content                                                                                         |
| `catalogue/`                                                                              | `dion/catalogue.ts`, `dionCatalogue/`                                                                                                                             |
| `world.json`, `panel.json`, `scripts.json`, `service.json`, `messages.json`, `sound.json` | `dion/content.ts` through `dion/documents.ts`: the D1 slice, now research and test fixtures; the files of the same names under `tourcraft/` are the playable ones |
