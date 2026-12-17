# Escape from Targ ST Reference Build laboratory

Targ's Reference Build laboratory under [ADR 0098](../../docs/adr/0098-adopt-the-atari-st-edition-as-targs-reference-build.md). Reads and probes the pinned Atari ST release of _Escape from Targ_ for both presentation (Title Logo, Benson Panel, Doorway wipe — ADRs 0063, 0072, 0091) and Game Semantics (such as the surface lift table and round-trip transitions in [#1100](https://github.com/odogono/mercenary/issues/1100)).

The pinned disk is in [`config/baseline.json`](config/baseline.json). Supply it under a directory named by `TARG_ROM_ROOT`, holding `atarist/Mercenary - Escape From Targ (1986)(Novasoft).stx`. Everything uses only the Python standard library.

```sh
cd research/targ-st
python3 -m targlab files      # the disk's GEMDOS files, read through its FAT
python3 -m targlab export     # writes payload/targ-st/title.png and title.json
python3 -m targlab confirm    # Hatari: the title on screen is E0 (needs EmuTOS 2.06 and Hatari 2.6.1)
PYTHONPATH=. python3 -m unittest discover -s tests
```

`export` reads the STX directly: no emulator, no RAM. It checks the `ESCAPE.PRG` loader steps that show `E0` before it decodes anything. `confirm` keeps its RAM and screenshot under the ignored `restricted/targ-st/`. See [the research note](../../docs/research/targ-st-title-logo.md).

The [ST panel investigation](../../docs/research/targ-st-recovered-panel.md) and
[writer follow-up](../../docs/research/targ-st-panel-writers.md) supply the recovered
Benson Panel presentation under ADR 0072:

```sh
python3 -m targlab export-panel   # deterministic payload/targ-st/panel.json
python3 -m targlab confirm-panel  # natural and controlled native-writer captures
```

The exporter excludes the copy tail beyond the visible 64 rows and extracts fonts,
compass slots/ticks and elevation rows, each with source hashes. Raw confirmation
results remain under `restricted/targ-st-panel-743/` in the main checkout. The
browser retains C64-authoritative Session Snapshot adapters and readout meanings.

The [Doorway wipe note](../../docs/research/targ-st-doorway-wipe.md) ([#976](https://github.com/odogono/mercenary/issues/976)) adds a standard-library 68000 disassembler (`targlab/m68k.py`), byte-checked code facts (`targlab/door.py`) and a controlled Hatari probe:

```sh
python3 -m targlab disasm 41AEE:41C64        # E1 at $40000; --ram RAM reads a dump instead
python3 -m targlab door-facts                # check the wipe's code bytes on the pinned disk
python3 -m targlab export-room-palettes      # update Doorway fills in payload/rooms.json & manifest.json
python3 -m targlab confirm-door              # drive both wipe directions in Hatari
python3 -m targlab confirm-door-crossing     # cross real Doorways underground, with keys during the wipe
```

`confirm-door` accepts the installed Hatari if it reports the pinned version, records the build hash it ran, and turns fast-forward off so screenshots show every frame. Its RAM, screenshots and `report.json` go under `restricted/targ-st-door-976/` in the main checkout. `confirm-door-crossing` (`targlab/door_crossing.py`) runs ten cases in parallel. Each sends the player down a lift into a Room, places them near a Doorway and holds the stick byte, then logs the trigger, the wipe and the keys the game reads. It writes to `restricted/targ-st-door-976/crossing/`. Hatari 2.6.1 keeps at most 16 breakpoints, so each case stays under that.

The [remote surface lifts note](../../docs/research/targ-st-remote-lifts.md) ([#1100](https://github.com/odogono/mercenary/issues/1100)) and [ST Lift Journey note](../../docs/research/targ-st-lift-journey.md) ([#1115](https://github.com/odogono/mercenary/issues/1115)) verify the `$47FFA` entrance table, `$42FAC` Lift Journey table, `$43034` VBL stepper, and YM2149 motor audio, export them into `payload/underground.json` and `payload/manifest.json`, and confirm on-foot and boarded-craft round trips in Hatari:

```sh
python3 -m targlab lift-facts                # byte-check lift code and $47FFA table in E1
python3 -m targlab export-lifts              # deterministically update payload/underground.json & manifest.json
python3 -m targlab confirm-lifts             # Hatari round-trip probe (Rooms 1, 6, 7, boarded craft, off-pad)
```

`confirm-lifts` writes RAM dumps, logs, and `report.json` (including `emulatorSha256`) under `restricted/targ-st-lifts-1100/` in the main checkout.
