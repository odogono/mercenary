# Escape from Targ ST: remote surface lifts (`81-35` and `136-136`)

Investigated 2026-12-01 for [#1100](https://github.com/odogono/mercenary/issues/1100) under [ADR 0098](../adr/0098-adopt-the-atari-st-edition-as-targs-reference-build.md), from the pinned Atari ST Reference Build (`research/targ-st/config/baseline.json`, Hatari 2.6.1 / EmuTOS 2.06).

**Both remote lifts (`81-35` → Room 6 and `136-136` / `**-**` → Room 7) sit in the same `$47FFA` entrance table as the five inner-city lifts and the Colony Craft.** They share the exact same pad check (`middleByte >> 2 == $1C`), descent/ascent dispatch (`$47EC6`), indoor arrival coordinates (`$0800, $0800`), surface exit sub-cell (`$7200`), retained Occupancy (`$623FE`), and Lift Journey duration as Room 1 (`09-06`).

## Reproduction

```sh
cd research/targ-st
python3 -m targlab lift-facts       # byte-check the 68000 lift code and $47FFA table in E1
python3 -m targlab export-lifts     # deterministically update payload/underground.json & manifest.json
python3 -m targlab confirm-lifts    # Hatari round-trip probe (Rooms 1, 6, 7, boarded craft, off-pad)
PYTHONPATH=. python3 -m unittest discover -s tests
```

Raw RAM dumps, debugger scripts, and `report.json` (recording `emulatorSha256`: `47de9d76…2331`) live under `restricted/targ-st-lifts-1100/` in the main checkout.

## Static facts in `E1` (`$40000`)

| Fact | Value | Address |
| --- | --- | --- |
| Lift dispatch | Ignores if `$6244C != 0`; branches to `$47F30` on surface (`$623FC == 0`), else walks `$47FFA` by `$62452` (Room) and caches `(cellX << 16 \| cellZ)` at `$624E6`. | `$47EC6` |
| Surface pad check | Requires `$623B2 != 0`, `(X sub-cell high byte) >> 2 == $1C` (28) and `(Z sub-cell high byte) >> 2 == $1C` (28). | `$47F30–$47F56` |
| Surface cell lookup | Masks both cell words with `$00FF00FF` (unsigned `0..255` per axis) and scans `$47FFA` (`room: u16, cellX: u16, cellZ: u16`, terminated by `$0000`). | `$47F5A–$47F7C` |
| Entrance table | Room 1 `[9, 6]`, Room 2 `[9, 5]`, Room 3 `[3, 0]`, Room 4 `[11, 13]`, Room 5 `[3, 15]`, **Room 6 `[81, 35]`** (`$51, $23`), **Room 7 `[136, 136]`** (`$88, $88`), Room 8 `[8, 8]` (Colony Craft). | `$47FFA–$4802B` |
| Restricted access | Room 5 checks `$631E2` bit 7 (pass slot 46) and refuses with message `$39` (57). Rooms 6 and 7 have no access restriction. | `$47F7E–$47F8E` |
| Indoor arrival | At stage 8 (`$400 >> 1`), sets `$623FC = 1`, calls `$44B5A` with `d0 = $62452`, writes `$0800` to X/Z sub-cell (`submergeMiddle = 8`), clears `$624A4`, leaves `$623FE` (Occupancy) intact. | `$48138–$48174` |
| Surface arrival | At stage 12 (`$600 >> 1`), restores cell X/Z from `$624E6`/`$624E8` and writes `$7200` to X/Z sub-cell (`surfaceMiddle = 114`), leaving `$623FE` (Occupancy) intact. | `$480AE–$480D8` |

## Dynamic Hatari confirmation (`restricted/targ-st-lifts-1100/report.json`)

Each positive case places the player at `(cellX, cellZ)` with sub-cell `($7200, $7200)` and initial Occupancy `$623FE` (`$8000` on foot, or craft slot `1` / `3`), calls `$47EC6` to descend, steps through `$47F92` / `$48140` / `$4817C`, dumps `room.ram`, calls `$47EC6` indoors to ascend, steps through `$47F26` / `$480B6` / `$4314A`, and dumps `surface.ram`.

| Case | Occupancy (`$623FE`) | Room entered | Indoor sub-cell | Surfaced cell | Surfaced sub-cell | Down VBLs (`sceneAt` / `stopAt`) | Up VBLs (`sceneAt` / `stopAt`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `room-1-09-06` (control) | `$8000` → `$8000` → `$8000` | `1` (`underground=1`) | `$0800, $0800` | `9, 6` | `$7200, $7200` | `228` / `413` | `236` / `412` |
| `room-6-81-35` | `$8000` → `$8000` → `$8000` | `6` (`underground=1`) | `$0800, $0800` | `81, 35` | `$7200, $7200` | `229` / `413` | `236` / `412` |
| `room-7-136-136` | `$8000` → `$8000` → `$8000` | `7` (`underground=1`) | `$0800, $0800` | `136, 136` | `$7200, $7200` | `229` / `414` | `237` / `412` |
| `boarded-room-6-81-35` | `1` → `1` → `1` | `6` (`underground=1`) | `$0800, $0800` | `81, 35` | `$7200, $7200` | `229` / `413` | `236` / `412` |
| `boarded-room-7-136-136` | `3` → `3` → `3` | `7` (`underground=1`) | `$0800, $0800` | `136, 136` | `$7200, $7200` | `229` / `414` | `237` / `412` |
| `off-pad-81-35` (`$6F00, $7200`) | `$8000` | `0` (`underground=0`) | — | `81, 35` | `$6F00, $7200` | refused | — |

## Notes & follow-up ([#1115](https://github.com/odogono/mercenary/issues/1115))

Rooms 6 and 7 use the ST surface exit offset `$7200` (`surfaceMiddle: 114`) directly in `payload/underground.json` while Rooms 1–5 retain `$7100` (`113`) for frozen C64 Golden Trace compatibility. Migrating the remaining C64-derived `lift` timing (`228–229 / 413–414` down, `236–237 / 412` up vs C64 `193 / 336–340` down, `204–208 / 338` up), `$42FAC` motion/palette table, YM2149 audio, and `$7200` exit across Rooms 1–5 is tracked in [#1115](https://github.com/odogono/mercenary/issues/1115).
