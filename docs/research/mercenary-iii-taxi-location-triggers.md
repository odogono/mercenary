# Mercenary III: Location Triggers during a taxi ride

Research for [#1265](https://github.com/odogono/mercenary/issues/1265), 2026-12-09. The [services census](mercenary-iii-services-census.md#question-2-the-eris-bus) saw a surface Location Trigger start its script during an ERIS bus ride. This report asks the same question of a taxi: does a Location Trigger start its script while the player rides a TAXI through a trigger cell?

Each claim is marked **observed**, meaning seen in a run of the original under Hatari, or **static**, meaning read from code or data. Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, machine states and the probe scripts are Restricted Material under `restricted/mercenary-iii-1265/` in the main checkout. Paths below are relative to that directory.

## Answer

**Yes (observed).** On a CHALDEA METROPOLIS taxi ride, the surface reader ran at every cell the taxi carried the player into. When the taxi entered trigger cell `$77` (7,7), it started script `$89`. The script showed "NEWSFLASH - EXCEPTIONAL AIR ACTIVITY OVER GAEA" while the player was still aboard, wrote the encounter request word `$6FF48` and set flag `$24`. Nothing in the path tests whether the player is aboard a taxi, a bus or neither. The ride was natural: player inputs only, from an existing on-foot checkpoint, with no memory pokes.

An on-foot control in the same run walked back into `$77` after the ride and started script `$89` again.

## Baseline and method

| Item | Value |
| --- | --- |
| Program | `atarist/Mercenary III.STX`, pinned, as [#1250](mercenary-iii-tolosa-onward-services.md#baseline-and-method) |
| Emulator | Hatari 2.6.1 Homebrew build `47de9d76…2e52331`, the deviation recorded by [the lift report](mercenary-iii-lift.md), given through `M3_HATARI` and `M3_HATARI_SHA256`. All runs were on almere |
| Start | `restricted/mercenary-iii-1259/gaea/ckpt/chaldea-7-12.sav` (SHA-256 `f7374ac58ecf0ec7ac1f76a5da0cdade8e54ca60e9fa0825475b023fe1d9fc16`), the [census's](mercenary-iii-services-census.md#natural-on-foot-checkpoints) natural on-foot GAEA checkpoint: group 15, cell `$C7` (7,12), frame 3,030, TAXICARD active |
| Inputs | Key mailbox `$56726` and stick copy `$7056`, written at the main-loop top `$5A41A` of game frame `$7180`. Nothing else is written |
| Runner | The #1259 GAEA `seq.py` and `g_run.py`, copied unchanged into `probe/` |
| Breakpoints | `pclog` at `$55FE4` (the surface reader) and `$55A1A` (script start), armed at frame 3,031, logging the registers at every hit |

**Why CHALDEA (static).** Of the six taxi groups, only LOGOS (8), CHALDEA (15) and BACCHUS (24) have a region-`$FF` (surface) Location Trigger in `programmes.locationTriggers` of `payload/dion/tourcraft/presentation/programmes.json`. VESTA's surface cells `$52` and `$55` are not on any of its taxi routes. CHALDEA already had a natural checkpoint and a ridden taxi. Its surface rows are `$95`, `$59` and `$77`, all running script `$89` ([GAEA landing](mercenary-iii-gaea-body-landing.md#three-workspaces-services-and-location-triggers)). Slot 16's route (from `mercenary-iii-1250/probe/svc_table.py` on `mercenary-iii-1259/gaea/runs/land/f1765.ram`) runs from (7,12) down to row 13, up column 1 to (0,7), and then along row 7 through (7,7) to (8,7) and (8,8) TRADE COMMISSION `$88`. The census's ride stopped at (0,7). This ride uses the same inputs, except that it presses `+` twice instead of once, which selects TRADE COMMISSION, the second destination in the list.

**Register dumps.** Hatari prints a hit's registers before the hit's PC line. The #1259 `pchits.py` pairs each hit with the dump after it, which belongs to the next hit. `probe/pchits2.py` pairs them correctly. Re-reading the #1259 ERIS ride log with it shows that `$55A1A` carried D1 = `$88`, and `$55FE4` carried the cell, as on this taxi. So #1259's notes, which give D1 = `$88` at `$55FE4`, took the value from the `$55A1A` hit that followed. The finding there stands.

## The ride (observed)

Run `runs/ride-walk/`, spec `probe/ride-walk.json`. Inputs: `*` 3,035; turn and walk 3,110–3,739; B 3,741; `+` 3,760 and 3,770; `*` 3,780; L 4,795; turn left 4,800–4,808; walk 4,810–6,300; end 6,400. Run `runs/ride/` (spec `probe/ride.json`) has the same inputs to 3,780, with no L, and ends at 5,000.

| Frame | Observed state | Meaning |
| ---: | --- | --- |
| 3,741 → 3,742 | B: passenger `$6EB2` = `$40` (slot 16) | Aboard; selector stays 1, as in the census ride |
| 3,760, 3,770 | `+` twice: destination `$88` TRADE COMMISSION | |
| 3,780 | `*`: Start. `$55A1A` with D1 = `$56` | The any→`$88` driver script, not a Location Trigger |
| 3,826 … 4,603 | `$55FE4` at every cell change, with A0 = `$7142` and D1 = the new cell as `x<<16 | z`: (7,13), (7,14), (7,13), row 13 west, column 1 north, (0,7), then (1,7) to (6,7) | The surface reader runs for a taxi rider at each cell. For cells with no row, nothing starts |
| 4,635 → 4,636 | `$55FE4` with D1 = (7,7), then **`$55A1A` with D1 = `$89`**. `$71F5` = `$77`, passenger `$40`, eye Y 88 (riding height), script pointer `$76170` (script `$89`'s entry) | **Script `$89` starts during the taxi ride** |
| 4,640 → 4,671 | Flag `$0D` cleared; message busy 4,641–4,658; epilogue `$766BF` at 4,660; flag `$0D` set again | Script `$89` runs to its end |
| 4,645, 4,652 | Screen: "NEWSFLASH - EXCEPTIONAL AIR ACTIVITY OVER GAEA". The navigation reads 07-07 and the TAXI CARD panel shows TRADE COMMISSION / DESTINATION (`newsflash.png`, `newsflash2.png`) | The message is shown to a passenger |
| 4,645 | `$6FF48` = `$0001`; flag `$24` (`$7277` bit 4) still clear | Encounter request written, as on the ERIS bus |
| 4,700 | Flag `$24` set (`$7277` = `$10`) | The once-only message flag |
| 4,699, 4,748 | `$55FE4` at (8,7) and (8,8); no script | |
| 4,766 → 4,788 | Destination reached at `$88`; descent; dwell 2 | Arrival, as in the census ride |
| 4,795 → 4,796 | L: passenger 0, on foot at `[17334272, 63, 50888576]`, cell `$88`, heading 256 | Exit |

Script `$89`'s availability `$7352+$89` stays `$E0`, so the script is repeatable.

**Repeat (observed).** `runs/ride` and `runs/ride-walk` agree at all 1,765 loop tops before frame 4,795 in eye, heading, location, passenger, flags, script pointer, cash, destination, Start, dwell, message busy and clock seconds. Both runs log the same `$55FE4` and `$55A1A` hits, in the same frames and with the same registers (`runs/ride/hits.txt`, `runs/ride-walk/hits.txt`).

## On-foot control (observed)

In the same run, after L at TRADE COMMISSION, the player turns to heading 128 and walks toward (−X, −Z).

| Frame | Observed state |
| ---: | --- |
| 5,870 | `$71F5` = `$78` (8,7), on foot, region 1 |
| 5,873 → 5,874 | `$55FE4`, then **`$55A1A` with D1 = `$89`**. `$71F5` = `$77`, passenger 0, eye Y 63 |
| 5,874 → 5,877 | Flag 6 set and cleared; no message, because flag `$24` is already set |

On foot, `$55FE4` was entered with A0 = `$FF`, and D1 held `(3,7)` rather than the cell. The register contents at entry depend on the caller. This control did not trace why. The same script starts for the same cell whether the player walks or rides.

## Static reading, now observed

Static reading before this run predicted the same answer. The cell-change routine `$55E84` compares the eye's cell with the last one every frame and runs the location update whatever the player is aboard. `$55FE4` is gated only on the eye's Y high word being zero, and a taxi rider sits at Y 88, the same height as a bus rider. The run confirms that no gate distinguishes a taxi passenger: the reader ran at all 25 cell changes from Start to arrival.

## What this means for Dion

Dion holds back Location Triggers while any passenger is aboard (`passengerAboard()`). #1261 opened that gate for bus riders only: `rideFleet` in `web/src/dion/tourcraftSession.ts` calls `cellChanged()` only when `busFleet()` is not null. **The original does not draw that line.** A taxi rider's cell change should run the surface reader as a bus rider's or a walker's does. This report makes no code change; the gate is follow-up work.

Script `$89` itself stays gated out of Dion by #1131's hostile-encounter rule, so a CHALDEA test needs a non-hostile surface trigger on a taxi route, or a port of encounter programme 44.

## Evidence

| Path | SHA-256 |
| --- | --- |
| `probe/seq.py` (the #1259 GAEA copy, unchanged) | `d04b4fb98b63fa75e084a81528436f9f556530354d29970600a2b07f79d30dd6` |
| `probe/g_run.py` (unchanged) | `98ed0c36cd7f38fca0a122a3efc88572d0401a80029ab749c7a95d1f10d6be71` |
| `probe/pchits2.py` | `186d85a6d080ed2a919f5a8a7b2d48afee16be2af4c342f231aecf8b922c9523` |
| `probe/ride.json` | `4f804a638f6a90fd578f9d245673bf41155f05accd4a2c3290994185000a7a58` |
| `probe/ride-walk.json` | `b64834d6188698ea370ac64d5f04eeb391f162570a925f8317c98c1e7e085a64` |
| `runs/ride-walk/newsflash.ram` (frame 4,645, aboard in `$77`) | `946596dffb150024dba1eebaa282442ac76503e79d0bde73329f5b42a388197d` |
| `runs/ride-walk/newsflash.png` | `2014c8fceb24022096403f57cda5d6d39e82e4456f16deee8d88ad4771681b1e` |
| `runs/ride-walk/newsflash2.png` | `d9b8ff2613f57186395d73b6e5f1f90a92547566f7042f7fdd97276c3c313839` |
| `runs/ride-walk/after-89.ram` (frame 4,700) | `59929d3b641cf4acceda8de6372371e012efbc76b8c3b9457c3bce34f23eea3b` |
| `runs/ride-walk/left.ram` (frame 4,800, on foot at `$88`) | `6baacbd44f7918a3e917bb3d0ea76ca12ea7823f70ef001c2aff37e5b0f0106d` |
| `runs/ride-walk/end.ram` (frame 6,400, on foot in `$77`) | `03cb2992b00e535a26cd790cdee49bc2a109a0e6a5033202d41e992a9e2871eb` |
| `runs/ride-walk/end.sav` | `c71aaca9a6d830927df67a6c2ec4189bd9e351abae197876c2052bb2faf33e7a` |
| `runs/ride-walk/track.json` (every loop top) | `738e6a4a9ff85d6a7c91fa702623d2f34eabf38583103c13a2f78d6927498e85` |
| `runs/ride/end.sav` (frame 5,000, aboard at `$88`) | `f6edb188a6416e8736524185890d22af88738c19f4f84dd10da8ca1fe93fa2c4` |
| `runs/ride/track.json` | `2514292213114578800d7589646cec46b255f4beca79016666cbc6f4e3c9f160` |

Each run directory also holds its `hatari.log` (with the `$55FE4` and `$55A1A` register dumps), `steps.json`, the captures named in the tables and `hits.txt`, which is `pchits2.py`'s output.

## Not settled

- Only CHALDEA slot 16 was ridden. METIS and TOLOSA have no surface trigger. The LOGOS (`$32`) and BACCHUS (`$31`) triggers were not ridden through, although their taxis run the same routines (static).
- The encounter that script `$89` requests was not followed.
- Why `$55FE4` is entered with different registers on foot than aboard was not traced.
