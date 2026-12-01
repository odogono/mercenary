# Escape from Targ ST: remote surface lifts (`81-35` and `136-136`)

Investigated 2026-12-01 for [#1100](https://github.com/odogono/mercenary/issues/1100) under [ADR 0098](../adr/0098-adopt-the-atari-st-edition-as-targs-reference-build.md), from the pinned Atari ST Reference Build (`research/targ-st/config/baseline.json`, Hatari 2.6.1 / EmuTOS 2.06).

**Both remote lifts (`81-35` → Room 6 and `136-136` / `**-**` → Room 7) sit in the same `$47FFA` entrance table as the five inner-city lifts and the Colony Craft.** They share the exact same pad check (`middleByte >> 2 == $1C`), descent/ascent dispatch (`$47EC6`), indoor arrival coordinates (`$0800, $0800`), and Lift Journey duration as Room 1 (`09-06`).

## Reproduction

```sh
cd research/targ-st
python3 -m targlab lift-facts       # byte-check the 68000 lift code and $47FFA table in E1
python3 -m targlab confirm-lifts    # Hatari round-trip probe for Rooms 1, 6, 7 + off-pad refusal
PYTHONPATH=. python3 -m unittest discover -s tests
```

Raw RAM dumps, debugger scripts, and `report.json` live under `restricted/targ-st-lifts-1100/` in the main checkout.

## Static facts in `E1` (`$40000`)

| Fact | Value | Address |
| --- | --- | --- |
| Lift dispatch | Ignores if `$6244C != 0`; branches to `$47F30` on surface (`$623FC == 0`), else walks `$47FFA` by `$62452` (Room) and caches `(cellX << 16 \| cellZ)` at `$624E6`. | `$47EC6` |
| Surface pad check | Requires `$623B2 != 0`, `(X sub-cell high byte) >> 2 == $1C` (28) and `(Z sub-cell high byte) >> 2 == $1C` (28). | `$47F30–$47F56` |
| Surface cell lookup | Masks both cell words with `$00FF00FF` (unsigned `0..255` per axis) and scans `$47FFA` (`room: u16, cellX: u16, cellZ: u16`, terminated by `$0000`). | `$47F5A–$47F7C` |
| Entrance table | Room 1 `[9, 6]`, Room 2 `[9, 5]`, Room 3 `[3, 0]`, Room 4 `[11, 13]`, Room 5 `[3, 15]`, **Room 6 `[81, 35]`** (`$51, $23`), **Room 7 `[136, 136]`** (`$88, $88`), Room 8 `[8, 8]` (Colony Craft). | `$47FFA–$4802B` |
| Restricted access | Room 5 checks `$631E2` bit 7 (pass slot 46) and refuses with message `$39` (57). Rooms 6 and 7 have no access restriction. | `$47F7E–$47F8E` |
| Indoor arrival | At stage 8 (`$400 >> 1`), sets `$623FC = 1`, calls `$44B5A` with `d0 = $62452`, writes `$0800` to X/Z sub-cell (`submergeMiddle = 8`), clears `$624A4`. | `$48138–$48174` |
| Surface arrival | At stage 12 (`$600 >> 1`), restores cell X/Z from `$624E6`/`$624E8` and writes `$7200` to X/Z sub-cell (`surfaceMiddle = 114`). | `$480AE–$480D8` |

## Dynamic Hatari confirmation (`restricted/targ-st-lifts-1100/report.json`)

Each positive case places the player at `(cellX, cellZ)` with sub-cell `($7200, $7200)`, calls `$47EC6` to descend, dumps `room.ram` after `$4817C` stops descent, calls `$47EC6` indoors to ascend, and dumps `surface.ram` after `$4314A` stops ascent.

| Case | Triggered? | Room entered (`$62452`) | Indoor sub-cell | Surfaced cell | Surfaced sub-cell | Down VBLs (`$47EC6`→`$4817C`) | Up VBLs (`$47EC6`→`$4314A`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `room-1-09-06` (control) | yes | `1` (`underground=1`) | `$0800, $0800` | `9, 6` | `$7200, $7200` | `413` (6002→6415) | `412` (6417→6829) |
| `room-6-81-35` | yes | `6` (`underground=1`) | `$0800, $0800` | `81, 35` | `$7200, $7200` | `413` (6002→6415) | `412` (6417→6829) |
| `room-7-136-136` | yes | `7` (`underground=1`) | `$0800, $0800` | `136, 136` | `$7200, $7200` | `414` (6002→6416) | `412` (6419→6831) |
| `off-pad-81-35` (`$6F00, $7200`) | no | `0` (`underground=0`) | — | `81, 35` | `$6F00, $7200` | — | — |

## Notes for future ST Lift Journey migration

The ST lift shares the same 14-stage structure and pad window as the historical C64 Lift Journey, and Rooms 6 and 7 behave identically to Room 1. Two ST-vs-C64 presentation/timing differences were observed and deferred out of #1100:

- **Surface exit sub-cell**: ST writes `$7200` (`surfaceMiddle = 114`), whereas the C64 payload stores `113` (`$7100`); both lie inside the pad window `$7000..$73FF`.
- **Total duration**: ST rides take ~412–414 VBLs (~8.25 s at 50 Hz) compared to the C64 payload's 336–340 PAL frames (~6.76 s). For #1100, Rooms 6 and 7 are wired into the existing 50 Hz `motionRates` track in `payload/underground.json` using the ordinary-room timing (`down: { sceneAt: 193, stopAt: 340 }`, `up: { sceneAt: 206, stopAt: 338 }`).
