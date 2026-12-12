# Mercenary III ST laboratory

For production Dion changes, use [the implementation and payload map](../../docs/agents/dion.md). The `capture`/`export` quick start below produces the legacy `payload/dion/*.json` documents the TOURCRAFT export depends on; production uses `m3lab.tourcraft_export`. R8 taxi audits retain historical source via `taxi-source.ts`; they are reference investigations, not prototype migration requirements (ADR 0073).

The reproducible Hatari harness and MIII-only decoders behind `payload/dion/` (#647, #648). Facts from it belong to the **Mercenary III research baseline** pinned in [`config/baseline.json`](config/baseline.json). They are neither Damocles Working-Authority Evidence nor Authoritative Evidence.

Each format is read from Mercenary III's own reader, and that reader's address is cited in the decoder. A probe may import a Damocles laboratory decoder once a counterpart comparison shows the format is identical; provenance stays separate ([ADR 0097](../../docs/adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../../docs/adr/0002-separate-rom-research-from-implementation.md), the decoders emit data with Research Provenance and translate no code. RAM, screenshots, logs and disassembly are Restricted Material, kept under the ignored `restricted/` root.

Each issue's runs live in the main checkout's `restricted/mercenary-iii-<issue>/`; `scripts/worktree-setup.sh` at the repository root links that root into a worktree.

## Modules

| Path | Owns |
| --- | --- |
| `m3lab/__main__.py` | the `capture` and `export` commands; other modules run as `python3 -m m3lab.<module>` |
| `m3lab/boot.py` | cold boot of the pinned baseline and RAM capture at chosen VBLs |
| `m3lab/ram.py` | reading a loaded RAM image, with the source of every value |
| `m3lab/scene.py` | standing at an exact surface pose and capturing the original's frame |
| `m3lab/geometry.py`, `world.py`, `panel.py`, `scripts.py`, `service.py`, `sound.py`, `sky.py`, `text.py` | the METIS taxi slice decoders behind `payload/dion/*.json` |
| `m3lab/census_capture.py`, `census_locations.py`, `census_objects.py` | the full original location and resident census |
| `m3lab/catalogue_*.py` | the Dion Catalogue: surface, objects, interiors, ledger, render inputs, export, preview scenes |
| `m3lab/surface_scenes.py`, `object_scenes.py`, `interior_capture.py`, `interior_scenes.py` | original-scene comparisons for the Catalogue |
| `m3lab/tourcraft_export.py` | the bounded TOURCRAFT export into `payload/dion/tourcraft/` (ADR 0065); Bodies in the specification's `bodyAdmissions` are admitted whole by `body_records`' rule (#1066); `island_services` exports the passenger rows and bus lists their islands install (#1067) |
| `m3lab/head.py` | the Open table, document bank and centre art the Head Commands read, into `presentation/head.json` (ADR 0076) |
| `m3lab/lift.py` | the lift's code checks and a live METIS ride traced under Hatari ([#835](../../docs/research/mercenary-iii-lift.md)) |
| `m3lab/body_records.py` | shared Body-entry table and island-descriptor comparison across the pinned Mercenary III and Damocles images (used by the DAMOCLES, CLOTHO and GAEA landing observers) |
| `scripts/eris-body-landing-evidence.py` | writes and checks `eris-body-landing-evidence.json`: the manual Body Landing on ERIS and the two Eris lift rides, read from the Restricted captures of [#1065](../../docs/research/mercenary-iii-eris-body-landing.md) |
| `scripts/vesta-body-landing-evidence.py` | writes and checks `vesta-body-landing-evidence.json`: the manual Body Landing on VESTA and the election registration, read from the Restricted captures of [#1084](../../docs/research/mercenary-iii-vesta-body-landing.md); reuses the ERIS ledger's readers |
| `scripts/damocles-body-landing-evidence.py` | writes and checks `damocles-body-landing-evidence.json`: the manual Body Landing on DAMOCLES, the RED BEACON with and without its locator, and taking the PULVIN ORE, read from the Restricted captures of [#1110](../../docs/research/mercenary-iii-damocles-body-landing.md); reuses the ERIS ledger's readers and `m3lab.body_records` |
| `scripts/clotho-body-landing-evidence.py` | writes and checks `clotho-body-landing-evidence.json`: the manual Body Landing on CLOTHO, CLOTHO NEW TOWN (group 50), bus 16, PCB POWERGEN's keyless ground door and taking EXPLOSIVE 76, read from the Restricted captures of [#1134](../../docs/research/mercenary-iii-clotho-body-landing.md); reuses the ERIS ledger's readers and `m3lab.body_records` |
| `scripts/gaea-body-landing-evidence.py` | writes and checks `gaea-body-landing-evidence.json`: the manual Body Landing on GAEA, its three islands (`UR CITY` group 7, `VULCAN ISLAND` group 14, `CHALDEA METROPOLIS` group 15), Location Triggers, `PYROTECH SUPPLIES 1` & `2` keyless doors and taking `EXPLOSIVE` 78 (with `EXPLOSIVE` 79), read from the Restricted captures of [#1152](../../docs/research/mercenary-iii-gaea-body-landing.md); reuses the ERIS ledger's readers and `m3lab.body_records` |
| `scripts/dion-body-landing-evidence.py` | writes and checks `dion-body-landing-evidence.json`: the manual Body Landing on DION, its three islands (`BIRMINGHAM ISLAND` group 2, `DION NORTH` group 27, `DION EAST` group 28), Location Triggers, per-cell Trading Post rates (`$20C84..$20CB8`), buying `EXPLOSIVE` 81 (`2:E9`), `EXPLOSIVE` 75 (`27:25`) and `JULES TROPHY` 129 (`27:52`), `2:E9`'s keyless door, `VERDANT PARTY HQ` (`2:E3`, `TRANSPORTER a` 72) and group 27 mine sites, read from the Restricted captures of [#1161](../../docs/research/mercenary-iii-dion-body-landing.md); reuses the ERIS ledger's readers and `m3lab.body_records` |
| `scripts/m68dis.py` | 68000 disassembly of RAM windows, for comparing a Mercenary III routine with its Damocles counterpart; needs capstone (recipe in its docstring) |
| `scripts/compare-slices.py` | the counterpart comparison of [the Transporter report](../../docs/research/mercenary-iii-transporter.md): `compare` classifies each instruction of paired windows (identical / address-only / differs, optionally `--align`ed) and hashes both slices; `find` locates a window's Damocles counterpart; needs capstone |
| `m3lab/island_selection.py` | whether DION keeps its Selected Island along a flown path: `dion-island-selection-path.json` in, `dion-island-selection-path-evidence.json` out ([#1291](#dion-island-selection-path-1291)) |
| `m3lab/route.py` | driving a played route through the original under Hatari, inputs keyed by game frame, with a closed-loop `Planner`; from the ERIS and VESTA Body Landing probes (#1065, #1084); see [Live runs](#live-runs) |
| `scripts/taxi-*.ts` | R8 taxi Save audits, pinned by `taxi-source.ts` and run under `bun test` in `web/` |
| `scripts/taxi-source-eligibility.ts`, `scripts/taxi-eligibility-audit.ts` | R8a necessary source checks and 11 additional ordinary input witnesses; [source eligibility/reference rule](../../docs/research/mercenary-iii-tourcraft-source-eligibility.md), with universal proof gaps retained |
| `scripts/taxi-early-cursor-audit.ts` | R8a ordinary early full-record collision with different retained face cursors; [accepted early canonical policy and witness](../../docs/research/mercenary-iii-tourcraft-source-eligibility.md#ordinary-early-cursor-collision-returned-to-d2), `taxi-early-cursor-evidence.json` and `web/test/dion-early-cursor-ambiguity.test.ts` |
| `scripts/taxi-canonical-reference.ts` | R8a universal departure-order selector with explicit unresolved reachability; fixed-family wait candidates remain separately scoped; [selection proof](../../docs/research/mercenary-iii-tourcraft-source-eligibility.md#direct-decision-procedure-and-safe-reductions) and `web/test/dion-canonical-reference.test.ts` |
| `scripts/taxi-request-count-audit.ts` | R8a exhaustive narrative request-count abstraction: all 33 external counts and eight face-cursor certificates; [scope and matrix](../../docs/research/mercenary-iii-tourcraft-source-eligibility.md#complete-request-count-analysis-for-the-33-controls), `taxi-request-count-evidence.json` and `web/test/dion-request-counts.test.ts` |
| `scripts/taxi-timed-face-audit.ts`, `scripts/taxi-first-id-bound.ts` | R8a exhausted timed narrative classes, eight tagged face certificates and four additional natural sources, with a proved relaxed first-ID bound; [classification scope](../../docs/research/mercenary-iii-tourcraft-source-eligibility.md#timed-face-owner-classification-after-736), `taxi-timed-face-evidence.json` and `taxi-first-id-bound-evidence.json` |
| `scripts/taxi-face-rebuild-audit.ts`, `scripts/taxi-face-snapshot.ts` | R8c accepted shared face-selection tag, nonadvancing output rebuild, original collision and tagged restore/future comparisons; [#736 findings](../../docs/research/mercenary-iii-tourcraft-face-rebuild.md), `taxi-face-rebuild-evidence.json` and `web/test/dion-face-rebuild.test.ts` |
| `m3lab/snapshot_owners.py` | R8b raw unsigned owner observer, coherent opening seeds, actor slots50–63/trajectories, all32 Body phases, VM/input/view/animation and sound-driver fields; [#737 contract](../../docs/research/mercenary-iii-tourcraft-snapshot-fields.md), `tourcraft-snapshot-owner-seeds.json`, `tourcraft-snapshot-sound-seed.json` and `tourcraft-snapshot-restore-evidence.json` |
| (removed) | The #756 R1–R4 evidence ledgers, scripts and tests, about 51 MB, removed when #756 was rescoped; in git history at `ab0d6ddf` |
| `tests/` | unit tests: `PYTHONPATH=.:tests python3 -m unittest discover -s tests` |
| `*.json` here | checked-in evidence ledgers; [the TOURCRAFT milestone index](../../docs/research/mercenary-iii-tourcraft-milestone-review.md#where-each-tickets-work-lives) says which ticket owns each |

## Pinned RAM images

Static comparisons start from two Restricted RAM images, in the main checkout's `restricted/`:

| Image | Path | SHA-256 |
| --- | --- | --- |
| Mercenary III coherent first top | `restricted/mercenary-iii-708/presentation/exact2/start.ram` | `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170` |
| Damocles first world | `restricted/mercenary-iii-1006/damocles-first-world.ram` | `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967` |

```sh
python3 -m venv /tmp/m68 && /tmp/m68/bin/pip install capstone
/tmp/m68/bin/python research/mercenary-iii-st/scripts/compare-slices.py compare \
  restricted/mercenary-iii-708/presentation/exact2/start.ram \
  restricted/mercenary-iii-1006/damocles-first-world.ram 5684C:5688C=555DC:5561C
```

## Live runs

`m3lab.route` replays inputs through the pinned Hatari and reads the pose at every main-loop top. Two Hatari behaviours decide how a route is written:

- **Key inputs by game frame.** Hatari seeds the IKBD clock from the host, so a write at a fixed VBL can land a frame early or late from run to run. `route.run` writes each input at the loop top `$5A41A` of a numbered frame (`$7180`); only the title's Enter is VBL-timed.
- **`statesave` writes the live breakpoints beside the checkpoint** (`<memstate>.debug`), and a restore re-arms them. `route.segment` deletes that file, and a continuation arms its own first breakpoint there.

Long runs go to another machine when this one is loaded; `M3_HATARI` names that machine's Hatari and `M3_HATARI_SHA256` accepts its hash. A probe's route scripts and runs stay in `restricted/mercenary-iii-<issue>/`.

## Quick start

Supply the pinned media under a directory named by `M3_ROM_ROOT`, containing `atarist/Mercenary III.STX` and `atarist/tos/emutos206.img`. The pinned Hatari 2.6.1 binary is checked by hash. Where that build is unavailable, `M3_HATARI` names another binary, and `m3lab.lift live --hatari-sha256` accepts its hash ([the deviation](../../docs/research/mercenary-iii-lift.md)). Every module except `scripts/m68dis.py` and `scripts/compare-slices.py` (its `compare` and `find` commands) uses only the Python standard library; those two need Capstone.

```sh
cd research/mercenary-iii-st
python3 -m m3lab capture --name export      # cold boot; prints the run directory
python3 -m m3lab export --run <run directory>   # writes payload/dion/*.json
R=<run directory>
M3_RAM=$R/v6000.ram M3_OPENING=$R/start.ram M3_ENTRY_RAM=$R/entry.ram \
  PYTHONPATH=.:tests python3 -m unittest discover -s tests
```

`capture` replays R1's spaceport schedule. It saves RAM at the game entry (`entry.ram`, PC `$6AC32`, where the panel artwork DAM6 has just loaded) and at a fresh game's first main-loop top (`start.ram`). It also saves at the loaded-play and journey checkpoints (`v<VBL>.ram`, with screenshots). A run takes about twenty seconds. Pass `loop_top=True` to `boot.Plan` to capture at the main-loop top instead. There, the buffer that `$42C01` names holds the frame drawn from the pose in RAM. The displayed buffer, which a screenshot shows, is the frame before it.

`export` checks every stable slice the research reports published before it decodes anything. Documents from one run share one `source` block. The browser refuses a document from another run, another Title or another program image.

## Full original-game location census

```sh
python3 -m m3lab.census_capture   # prints an ignored full-location-census-* directory
```

This cold-boots the pinned inputs, saves fresh `start.ram`, and executes the
original workspace builder for all 57 groups. Results are saved as
`all-groups/group-00.ram` through `group-56.ram`; the separate
`midas/group-56-uniform.ram` captures MIDAS's 256-cell repetition. Each result
must match its claimed group and authored label pointer. `manifest.json` records
RAM and workspace hashes, source pins and the validated 794 initial group cells
(1,049 with MIDAS repetition, including VOID). All debugger scripts, commands
and captures stay under `restricted/`; this command does not update the Data
Payload. See [the recovery note](../../docs/research/dion-full-location-recovery.md).

Generate the two navigation documents from that capture, from the repository root:

```sh
PYTHONPATH=research/mercenary-iii-st python3 research/mercenary-iii-st/scripts/write-location-docs.py --run <run directory>
```

This writes `docs/dion-object-locations.md` and `docs/dion-structure-locations.md`.
It accounts for all persistent slots, authored groups and named places, including
MIDAS's repeat and the initially absent LOGOS construction. The exact initial
position of a circulating service can differ between fresh boots.

## Dion Catalogue coverage ledger

```sh
python3 -m m3lab.catalogue_ledger --run <census run directory>
PYTHONPATH=.:tests python3 -m unittest tests.test_catalogue_ledger
```

This writes the tracked [`catalogue-ledger.json`](catalogue-ledger.json) from the
census run. It holds every object slot, group, cell binding and selected
structure slot, the Geometry Identities they require, and each identity's owner
ticket, decoder path and recovery state. It decodes no geometry and contains no
RAM. The tests validate the committed ledger and reconcile it with the two
location documents without captures; with `M3_CENSUS_RUN` set they also prove
that it regenerates exactly. Recovery tickets move identities out of `pending`;
see [the data contract](../../docs/dion-catalogue-contract.md).

## Dion surface recovery

```sh
python3 -m m3lab.catalogue_surface capture         # the LOGOS constructed workspace
python3 -m m3lab.catalogue_surface extract --census <census run> \
  --construction <construction run> --out ../../restricted/mercenary-iii-682/surface.json
python3 -m m3lab.surface_scenes scenes             # original scenes against the planner
python3 -m m3lab.surface_scenes coasts             # Land/Sea answers against islands
```

`catalogue_surface` decodes every surface Geometry Identity the Dion Catalogue
needs: structures per alias scale, details, ground records per transform,
islands, street-furniture models and lettering. It writes them only under
`restricted/` and records their hashes in the ledger, which #684 exports from.
`scene` stands the original at any pose through its own object-destination
path; `web/tools/dion-scene.ts` compares that frame with the browser planner.
See [the surface report](../../docs/research/dion-surface-recovery.md).

## DION island selection path (#1291)

The classifier `$571A8` keeps the record `$6F52` names while the island-local
cell (`$70C2`/`$70CA` high words) stays in that record's outer box
(`$571F4..$57202`), and runs the nearest walk `$57544` only when the cell leaves
it. `m3lab.island_selection` shows it on DION, mirroring the Damocles probe of
#1288. It replays the #1161 landing route (aboard, `$7142` = 0, airborne), then
writes `$7146`/`$714E` at the main-loop top, holds the position for two frames
against the craft's motion, and saves RAM at `$5A812`, just after the aboard
draw's classifier call. A standing player after Body setup (`$7142` = 1) runs
no classifier, so the coast probe's teleports cannot show a kept record. Every
point starts at DION NORTH's core. The targets are BIRMINGHAM ISLAND land
inside its outer box, where DION EAST's origin is nearer by the walk's float
sum. Moved there directly, the craft selects DION EAST (`$63086`, group 28)
and reads sea. Moved there through BIRMINGHAM ISLAND's core, it keeps
BIRMINGHAM ISLAND (`$63072`, group 2) and reads land. Run it on almere, where
the Homebrew Hatari is the documented deviation:

```sh
scripts/remote-run.sh -- sh -c 'cd ../research/mercenary-iii-st && \
  M3_HATARI=/opt/homebrew/bin/hatari M3_HATARI_SHA256=47de9d76c6d40520d0cbe26e31d14809a8768875c18632410e4c503532e52331 \
  python3 -m m3lab.island_selection run'
python3 -m m3lab.island_selection run --run <copied run directory>   # rewrite the evidence from captures
python3 -m m3lab.island_selection check                               # the committed run's captures
PYTHONPATH=.:tests python3 -m unittest tests.test_island_selection
```

The run's captures stay on almere under `restricted/mercenary-iii-1291/runs/`
until copied into the main checkout's. The test checks the committed evidence
without them, and regenerates it when they are present.

## Dion object recovery

```sh
python3 -m m3lab.catalogue_objects --census <census run> \
  --out ../../restricted/mercenary-iii-681/objects.json
python3 -m m3lab.object_scenes                   # original scenes against the planner
```

`catalogue_objects` decodes every object Geometry Identity: each record's
header- and viewer-selected forms, colour patches into shared geometry, the
articulated rest pose, and per-slot lettering. It also inventories every
run-time model-table writer, the taxi, bus and craft services, and their driver
heads. `object_scenes` moves one slot in front of the eye at an empty structure
and compares the original's frame with the planner over the object's footprint.
See [the object report](../../docs/research/dion-object-geometry.md).

## Dion interior recovery

```sh
python3 -m m3lab.catalogue_interiors --census <census run> \
  --out ../../restricted/mercenary-iii-683/interiors.json
python3 -m m3lab.interior_capture --census <census run>
python3 -m m3lab.interior_scenes --census <census run>
```

The extraction covers all 198 selected slots, 464 authored Floors and 180 initial
indoor residents, with inherited scale/detail, per-Floor palettes and explicit
association hooks. It accounts separately for slot 46's compact-alias overread:
78 raw census selector IDs, 74 authored geometries. `interior_capture` compares
all 565 original reader contexts; `interior_scenes` captures upper Floors,
attachments, lettering and MIDAS's repeated selector in original frames. Use
`--interiors`, `--interior-comparisons` and `--interior-scenes` when regenerating
the ledger. See [the recovery report](../../docs/research/dion-interior-recovery.md)
for capture and verification recipes. Gameplay reachability stays unverified.

## Integrated Catalogue validation

The [#686 matrix](../../docs/research/dion-catalogue-validation.md) records 38
original-frame comparisons, the corrected decoder/planner defects and the
remaining raster, static-state and reachability limits. From the repository root,
`python3 -m m3lab.catalogue_scenes` prepares ignored exact-pose inputs; from `web/`,
`bun tools/dion-catalogue-compare.ts` compares the drawn RAM buffer with the
Catalogue adapter, and `bun tools/dion-catalogue-coverage.ts` regenerates portable
evidence for all 529 identities and 791 preview checks. Pass that evidence with
`catalogue_ledger --previews research/mercenary-iii-st/catalogue-previews.json`.
Regenerate it after rendering changes; static coverage is not pixel parity.

## Modules

The bounded TOURCRAFT export is implemented by `m3lab.tourcraft_export`, with its source inputs, deterministic identity, admission boundary and comparison command documented in [the I3 content contract](../../docs/dion-tourcraft-content-contract.md). Its numeric comparison ledger is `tourcraft-play-comparison.json`; original RAM and comparison sheets stay ignored under `restricted/`.

| Module | Exports | Readers |
|---|---|---|
| `census_capture.py` | Full original-builder census captures | `$4F0F2..$4F304` |
| `census_locations.py`, `census_objects.py` | All groups, Body placements, residents and names | Full location recovery note |
| `catalogue_ledger.py` | `catalogue-ledger.json`: Dion Catalogue coverage | Census decoders above |
| `catalogue_surface.py` | Surface Geometry Identities, cell grounds, lettering, MIDAS and LOGOS | `$4F142..$4F2A6`, `$5600C..$560B0`, readers below |
| `catalogue_interiors.py`, `interior_capture.py`, `interior_scenes.py` | Authored Floors, resident bindings and original-reader/frame comparisons | `$560E2..$5617E`, `$56D98..$56E5E`, `$53C5E..$53CC4` |
| `catalogue_objects.py` | Object Geometry Identities, forms, lettering, model-table writers, services | `$545AE..$549BA`, `$543B4..$545AE`, `$55050`, writers in the report |
| `scene.py`, `surface_scenes.py`, `object_scenes.py` | Original scenes at exact poses; the #682 and #681 comparisons | `$5A006..$5A15A` |
| `boot.py` | Cold-boot plans and captures | Integration recipe |
| `ram.py` | Provenance-carrying reads | — |
| `geometry.py` | Cells, structures, regions, details, ground, islands, models | `$5600C`, `$5AD2C..$5B2D2`, `$54AEE..$54D20`, `$56204`, `$5761A`, `$571A8`, `$545AE..$549BA` |
| `world.py` | `world.json`: the fifteen occupied cells, residents, palettes, glyphs, frame facts | Above, plus `$55C58`, `$5A578`, `$7CA2`, `$3E000` |
| `sky.py` | `world.json`: METIS observer/phase, 1,868 star records, colours and empty horizon | #646, `$50B10`, `$50B66`, `$571A8` |
| `panel.py` | `panel.json`: artwork, centre box, fonts, strings, readout fields; `playable_panel` serves the centre-box logo as `tourcraft/logo.png` (#701) | `$59C2C`, `$4ED8E`, `$53294`, per-field writers |
| `text.py`, `scripts.py` | `messages.json`, `scripts.json` | `$52AC4`, `$52860..$53002` |
| `sound.py` | `sound.json` | `$530FC`, `$4CB54`/`$4CB6C` |
| `service.py` | `service.json` | `$41F18`, `$51CA2`, `$518AC` |

The findings and their comparisons are reported in [the I1 content-boundary report](../../docs/research/mercenary-iii-i1-content-boundary.md) and [the I2 implementation report](../../docs/research/mercenary-iii-i2-taxi-implementation.md).

## Expanded snapshot owner observations (R8b)

```sh
cd research/mercenary-iii-st
python3 -m m3lab.snapshot_owners ../../restricted/mercenary-iii-708/presentation/exact2/start.ram \
  --opening --out tourcraft-snapshot-owner-seeds.json
PYTHONPATH=.:tests python3 -m unittest discover -s tests -p test_snapshot_owners.py
```

`--opening` requires the exact pinned coherent first-top RAM hash. Without it the same observer reads progressed captures without resetting their owners. The JSON is a numeric research ledger, not a portable Save record; raw source pointers still need the contract's admitted content adapters. PSG registers come from the independent cold-boot trace, rather than absent RAM shadows. Restricted `owner_probe.py`, `scopes.json` and `compare_owners.py` retain the whole-machine continuation recipe; the tracked restore ledger records sampled ranges, hashes, outcomes and limits. These controls do not run the #711 browser codec or the expanded 33-checkpoint matrix.
