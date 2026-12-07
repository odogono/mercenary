# Mercenary III: Audit of the Remaining 18 Gamma System Bodies (Landability, Export Inventory, Novelty Objects, and Admission Batches)

Research for [#1217](https://github.com/odogono/mercenary/issues/1217), part of [#1187](https://github.com/odogono/mercenary/issues/1187), 2026-12-07. It audits all **18 Gamma System Bodies** not yet offered in `/dion` (`METIS`, `TOLOSA`, `ERIS`, `VESTA`, `DAMOCLES`, `CLOTHO`, `GAEA`, `DION`, `LOGOS`, `BACCHUS`) or already researched for `#1201` (`PAN`, `THALIA`, `PERSEUS` in [`mercenary-iii-fleet-ending.md`](mercenary-iii-fleet-ending.md)):

- **Inhabited (9):** `ICARUS` (`body-01`), `MIDAS` (`body-02`), `ACHERON` (`body-03`), `ATROPOS` (`body-05`), `CRONUS` (`body-09`), `CYCLOPES` (`body-10`), `SOLON` (`body-12`), `THEON` (`body-13`), `MENTOR` (`body-27`).
- **Structure / terrain-only (3):** `LACHESIS` (`body-07`), `LUCAN` (`body-16`), `VOID` (`body-30`).
- **Star / barren / empty (6):** `DIALIS` (`body-00`), `AURORA` (`body-18`), `TRITON` (`body-19`), `JUNO` (`body-22`), `JASON` (`body-24`), `SAPPHIRE` (`body-28`).

Findings are recovered from the pinned Mercenary III Atari ST opening image (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`), the Damocles first-world image (`restricted/mercenary-iii-1006/damocles-first-world.ram`, SHA-256 `b019301ec5ac355301613db8e2bf6cd6d4a0df41311b6efedacfea87f2a9c967`), the full 57-group location census (`restricted/mercenary-iii-647/runs/full-location-census-bzjd9ifm`), and six live Hatari runs on `almere`.

Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), the static inspection scripts, Hatari probe script (`restricted/mercenary-iii-1217/bodies-probe.py`), and raw captures (`restricted/mercenary-iii-1217/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per [`research/mercenary-iii-st/README.md`](../../research/mercenary-iii-st/README.md). Throughout this report, **live Hatari observations** (§4) are explicitly distinguished from **static 68000 ROM disassembly**.

## Outcome

- **Exact ROM landability rule (`$53D32..$53F70`, `$5A8E0 → $5A15E`, confirmed live on Hatari):**
  - The space range scan at `$53D32` iterates `a0` from **`[$72AA]` (`$00000074` = `DAMOCLES`, index `29`)** down to `$00` (`DIALIS`), skipping any Body whose `centreY` (`$56DA(a0)`) is negative (Destroyed Bodies). After the 50-pass post-launch hold (`$71A2 == 0`), `$53F4A` copies the nearest Body offset `$6FB6 → $6FB2` and latches Body Landing (`$70BE ← $FFFF`) when `distance_exp - extent_exp < -7` (`cmpi.w #$fff9, d0; bpl $53f70`) — **with one explicit exclusion:**
    - **`DIALIS` (`body-00`, offset `$00`) is unconditionally non-landable:** `$53F54` executes `move.w a0, d0; beq.w $53f70`, skipping `$70BE` whenever `a0 == 0`. Approaching `DIALIS` keeps the craft in space with no heat death (confirmed live in `dialis-approach-e4a5z3x3`).
    - **`VOID` (`body-30`, offset `$78`) is unreachable from space:** its offset `$78` exceeds `[$72AA] = $74`, so `$53D32` never scans it. `VOID` is off-world storage and the death limbo (`$526E8` sets `$713C ← $78` on player death; `$556BA` and `$5549C` refuse Leave and Board on `VOID`).
  - **All 16 other remaining Bodies — including all 5 barren Bodies (`AURORA`, `TRITON`, `JUNO`, `JASON`, `SAPPHIRE`) — are landable from space.** Every one of the 5 barren Bodies has `1` bare `group 0` island descriptor (identical in layout to already-admitted `DAMOCLES`, `body-29`), confirmed live on `AURORA` (`aurora-barren-landing-t_isjrvv`), `TRITON` (`triton-pressure-escape-gp4ha_be`), and `JUNO` (`juno-pressure-escape-a3jm07ab`).
- **Gas-giant atmospheric pressure auto-escape on `TRITON` and `JUNO` (`$59CAC..$59CCA → $56ADC`, confirmed live):**
  - Every surface pass calls `$59CAC`, which computes `pressure ($6F30) = ($6FDD * (256 - alt_hi)) >> 8` (or `0` while `alt_hi > 256`). Whenever **`$6F30 > $40` (`64`)**, `$59CCA` jumps to **`$56ADC`**, displaying system message `$08` (`PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`) and triggering an automatic emergency space launch (`$71A4 ← $FFFF`, `$7248 ← $000EF000`).
  - **`TRITON` (`body-19`, `$6FDD = $78 = 120`)** auto-escapes below `alt_hi = 120` (`Y < $00780000`, confirmed live in `triton-pressure-escape-gp4ha_be` at `Y = $006E0000`, `pressure = 68`).
  - **`JUNO` (`body-22`, `$6FDD = $B4 = 180`)** auto-escapes below `alt_hi = 165` (`Y < $00A50000`, confirmed live in `juno-pressure-escape-a3jm07ab` at `Y = $00A00000`, `pressure = 67`).
  - Carrying `ACME UNIVERSAL` (`slot 135`) does **not** bypass `$59CC6`. Neither Body can be touched down on; both are atmospheric fly-in / auto-escape gas giants.
- **On-foot environmental hazards (`$555F6..$5569C`, static ROM; `ICARUS` environment live-checked in `icarus-no-suit-hazard-y2vyc3aq`):**
  - On foot outdoors without `ACME UNIVERSAL` (`slot 135`, `$663A` bit 7 clear), `$555F6` starts a 10-second death timer (`$70F8 = 2`) for vacuum/thin air (`$6F30 <= $0A` → `$7114 = 6`, `NO AIR! YOU CAN SURVIVE FOR TEN SECONDS`), extreme cold (`$6F2E <= $14` → `$7114 = 4`, `TOO COLD!`), or extreme heat (`$6F2E > $22` → `$7114 = 5`, `TOO HOT!`). Because the player carries `ACME UNIVERSAL` from game start, normal on-foot exploration is safe unless it is dropped.
- **Zero Location Triggers, zero `island_services` (taxis, buses, passengers), and zero pickup scripts across all 18 Bodies (static ROM):**
  - Every workspace group on all 18 Bodies points to the shared empty service list `$41AA6` (`0` taxis, `0` buses, `0` passenger rows) and has `0` Location Triggers at `[$70FC]` and `0` pickup-response entries at `$555EE`.
- **Non-ending interactive & novelty objects:**
  - **`AUTHORS COMPUTER` (`slot 101` / `$65`, mode `4`, `MIDAS` `56:$69`):** Open gate at `$4D686..$4D69C` checks `cmpi.w #$1, $7124.w` (leftover from Damocles's `AUTHOR'S CHAIR` in slot `1`). In Mercenary III, slot `1` is **`SUPERPERSON SUIT`** (`DION` `2:$09`, boardable with `RED BEACON` slot `179`), so opening `AUTHORS COMPUTER` on foot is refused silently, while opening it with `$7124 == 1` opens mode `4` and fires Mercenary III's repurposed **Script `$2A`** (`WELCOME ABOARD MR P C BIL'S PRIVATE SPACECRAFT`, confirmed live in `midas-and-authors-computer-yv0zrp34`). Its mode-`4` parameter handler (`$4D8D4..$4D9A0`) and Body-destruction routine (`$4CD10`, parameter `4` + Read `*`) remain intact in ROM (static ROM).
  - **`ANTIGRAV` (`slot 158` / `$9E`, `THEON` `9:$32` `BURDOCK MEDIA LINK`):** Live ROM handler at `$55398` bypasses bit-5 (`$20`) `TOO HEAVY` Take refusal — **already implemented** in [`web/src/interaction/carriedStack.ts`](../../web/src/interaction/carriedStack.ts#L19) (`takeRefusal`).
  - **`KARAOKE MACHINE` (`slot 94` / `$5E`, `CYCLOPES` `53:$22` `IDI PALACE OF FUN`):** Pure free-Take prop (`state = $04`, `open = None`, zero ROM code references in `$4C000..$5C000`).
  - **`MUSEUM GUIDE` (`slot 112` / `$70`, mode `2` index `12`, `CRONUS` `54:$33`):** Standard document (`WE REGRET FOR ECONOMY THE MUSEUM IS NOW CLOSED`), already exported in `head.json`.
  - **`PULVIN DETECTOR` (`149`, mode `6` index `2`) and `ELECTROMAGNET` (`131`, mode `6` index `0`):** Live on `PAN` (`12:$14`) and `CLOTHO` (`50:$56`), respectively (not on the 18 remaining Bodies), and are already implemented in [`web/src/dion/devices.ts`](../../web/src/dion/devices.ts).
- **Recommended admission plan:** **5 follow-up PR batches** (§5) admit all 16 landable Bodies (leaving `DIALIS` non-landable and `VOID` off-world as in the original ROM), isolating the gas-giant pressure escape (`TRITON`/`JUNO`) and `MIDAS`'s uniform repeating field (`$70C0`) into dedicated batches.

---

## 1. Exact ROM Landability & Environmental Hazard Checks

### Space Body scan and landing gate (`$53D32..$53F70`, `$5A8E0 → $5A15E`)

In the space main loop (`$5A880..$5A8EC`), `$5A8C4` calls `$53D32` to measure distance to every Body and decide whether to latch Body Landing (`$70BE`), and `$5A8E0` dispatches to Body Entry (`$5A15E`) if `$70BE != 0`:

| Step | ROM address | Exact instruction / condition | Effect on the 18 target Bodies |
| --- | :---: | --- | --- |
| Loop upper bound | `$53D48` | `movea.l $72aa.w, a0` (`$72AA = $00000074` in `start.ram`) | Iterates `a0 = $74` (`DAMOCLES`, index `29`) down to `$00` (`DIALIS`, index `0`) by `-4`. **`VOID` (`body-30`, `$78`) is never scanned and cannot be landed on from space.** |
| Destroyed Body skip | `$53D70..$53D74` | `move.l $56da(a0), d4; bmi.w $53e54` | Skips any Body with `centreY < 0` (`$8000` set by `$4CD46`). All 31 Bodies have `centreY = 0` in `start.ram`. |
| Post-launch hold | `$53F3C..$53F46` | `tst.w $71a2.w; beq $53f4a; subq.w #1, $71a2.w` | Suppresses arrival for 50 passes after launching into space. |
| Nearest Body copy | `$53F4A..$53F50` | `move.l $6fb6.w, $6fb2.w; movea.l $6fb2.w, a0` | Selects the closest Body from `$53D32`. |
| **`DIALIS` exclusion** | **`$53F54..$53F56`** | **`move.w a0, d0; beq.w $53f70`** | **Unconditionally blocks Body Landing on `DIALIS` (`body-00`, `a0 == $0000`).** Confirmed live (`dialis-approach-e4a5z3x3`). |
| Arrival radius test | `$53F5A..$53F6A` | `d0 = [$6FAE].w - $5450(a0).w; cmpi.w #$fff9, d0; bpl $53f70; move.w #$ffff, $70be.w` | Latches Body Landing (`$70BE = $FFFF`) whenever distance exponent is at least `8` below the Body's `extent` exponent. Applies identically to all 16 other remaining Bodies (inhabited, terrain-only, and barren). |
| `MIDAS` field latch | `$5A1C6..$5A1DC` | `move.w a0, d0; lsr.w #1, d0; cmpi.w #4, d0; seq.b $70c0.w` | Sets **`$70C0 = $FF`** iff `body_offset == $08` (`MIDAS`, `body-02`), activating the 256-cell repeating field (`$4F2BE`, `$5419C`, `$55E92`, `$56274`, `$56378`, `$59E68`). Confirmed live (`midas-and-authors-computer-yv0zrp34`). |

### Atmospheric pressure auto-escape (`$59CAC..$59CCA → $56ADC`, confirmed live)

On every surface pass, `$59CAC` reads the 4-byte `environment` longword loaded into `$6FDA..$6FDD` from `$7BEA + body_offset`:

- `$6FDA` (byte 0): ocean flag (`$FF` = ocean Body, `$00` = dry Body; `and.b $6fda, $6f56` clears the over-sea bit on dry Bodies at `$58DF2`, `$5A612`, `$5A812`). All 18 target Bodies have `$6FDA = $00` (dry).
- `$6FDB` (byte 1) / `$6FDC` (byte 2): day / night surface temperature copied into `$6F2F` (`$59CD4`/`$59CDC`).
- `$6FDD` (byte 3): base atmospheric pressure.

```m68k
$59CAC: moveq   #$0, d0
$59CAE: move.b  $6fdd.w, d0        ; base pressure ($78=120 on TRITON, $B4=180 on JUNO)
$59CB2: move.w  #$100, d1          ; 256
$59CB6: sub.w   $714a.w, d1        ; d1 = 256 - alt_hi
$59CBA: bmi.b   $59cc0             ; alt_hi > 256 -> pressure = 0
$59CBC: mulu.w  d1, d0
$59CBE: asl.l   #$8, d0
$59CC0: swap    d0                 ; d0 = (base_pressure * (256 - alt_hi)) >> 8
$59CC2: move.w  d0, $6f30.w        ; live atmospheric pressure
$59CC6: cmpi.w  #$40, d0           ; pressure > 64?
$59CCA: bgt.w   $56adc             ; YES -> message $08 + emergency space launch!
```

At `$56ADC`, the ROM prints system message `$08` (`PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`) via `$55B00` and falls straight into the Esc space-launch sequence (`$56AE2..$56B1C`: sets `$71A4 = $FFFF`, `$7248 = $000EF000`, `$700A = $F000`, clears `$70B2`) whenever the craft is outdoors, airborne (`$715E == 0`), and space-capable (`+$1A >= 100`). Because manual Body Landing places the craft at `Y = $01800000` (`alt_hi = 384 > 256`, `pressure = 0`), both gas giants are entered cleanly from space and then eject the craft if it descends too far:

| Gas giant | Offset | `environment` (`$7BEA`) | Base pressure (`$6FDD`) | Max safe `alt_hi` (`pressure <= 64`) | Auto-escape altitude (`pressure >= 65`) | Hatari verification |
| --- | :---: | :---: | ---: | ---: | ---: | --- |
| `TRITON` (`body-19`) | `$4C` | `$000E0E78` | `120` (`$78`) | `120` (`Y >= $00780000`) | `< 120` (`Y < $00780000`) | **Live** (`triton-pressure-escape-gp4ha_be`) |
| `JUNO` (`body-22`) | `$58` | `$000404B4` | `180` (`$B4`) | `165` (`Y >= $00A50000`) | `< 165` (`Y < $00A50000`) | **Live** (`juno-pressure-escape-a3jm07ab`) |

### On-foot environmental hazard check (`$555F6..$5569C`, static ROM)

When the player is on foot outdoors (`$7142 == 1`, `$6EB2 == 0`) and **not** carrying `ACME UNIVERSAL` (`slot 135` / `$87`, `$663A` bit 7 clear), `$555F6` tests three thresholds in order and sets `$70F8 = 2` (10-second survival countdown):

1. `$6F30 <= $0A` (`10`): `$7114 = 6` (`NO AIR! YOU CAN SURVIVE FOR TEN SECONDS`) — applies to all 14 vacuum/thin-atmosphere target Bodies (`$6FDD = $00`, plus `SOLON` `$03`).
2. `$6F2E <= $14` (`20`): `$7114 = 4` (`TOO COLD! YOU CAN SURVIVE FOR TEN SECONDS`) — applies to `AURORA`, `JASON`, `MENTOR`, `SAPPHIRE`, and night-side `THEON`/`LUCAN`.
3. `$6F2E > $22` (`34`): `$7114 = 5` (`TOO HOT! YOU CAN SURVIVE FOR TEN SECONDS`) — applies to `ICARUS` (`$40`/`$27`), `MIDAS` (`$2B`/`$23`), and `ACHERON` (`$2B`/`$23`).

Because the player starts every game carrying `ACME UNIVERSAL` (`slot 135`, `$663A = $84`), normal on-foot exploration of all landable Bodies is safe unless `ACME UNIVERSAL` is dropped.

---

## 2. Per-Body Export Inventory (All 18 Remaining Bodies)

Recovered from `m3lab.body_records.compare_body_records(..., include_sky_draw_list=True)`, `m3lab.census_locations.read_workspace`, `m3lab.census_objects.extract_objects`, and `m3lab.tourcraft_export.service_list` / `passenger_rows` against `start.ram` and `full-location-census-bzjd9ifm`.

Across all 18 Bodies:
- **Damocles comparison (`compare_body_records`):** every Body's `centreY`, `extent`, `colour`, `rotationRate`, `skyNight`, `skyDay`, `environment`, and **entire 10-byte island descriptor list** are byte-identical to Damocles (`damocles-first-world.ram`). Only `centreX`/`centreZ` (system layout) and `selectedLong` (sky draw-list pointer offset) differ.
- **Services & triggers:** every group on all 18 Bodies has **`0` taxis, `0` buses, `0` passenger rows** (pointing to the shared empty service list `$41AA6`), and **`0` Location Triggers** at `[$70FC]`.

### Master inventory table

| Body | Name | Off | Cat. | Landable? | Islands (list addr) | Groups | Cells | Lifts | Sky draw list (`$782A + off`) | `skyNight` / `skyDay` | `environment` (`$7BEA`) | Residents (`start.ram`) |
| --- | --- | :---: | --- | --- | --- | --- | ---: | ---: | --- | :---: | :---: | --- |
| `body-01` | `ICARUS` | `$04` | Inhab. | **Yes** | `1` (`$6304E`) | `51` | `5` | `2` | `$078AC` (`2` B: `[0,29]`) | `$0001`/`$0001` | `$00402700` | `168` `BLACK BEACON` (`51:$11` surf) |
| `body-02` | `MIDAS` | `$08` | Inhab. | **Yes** (`$70C0`) | `1` (`$6305A`) | `56` | `1` (×256) | `0` | `$078AF` (`3` B: `[0,29,3]`) | `$0001`/`$0001` | `$002B2300` | `101` `AUTHORS COMPUTER` (mode `4`, `56:$69`), `118` `COFFEE TABLE` (`56:$69`), `177` `RED BEACON` (`56:$69` surf) |
| `body-03` | `ACHERON` | `$0C` | Inhab. | **Yes** | `1` (`$63066`) | `6` | `28` | `4` | `$078B3` (`3` B: `[0,29,2]`) | `$0001`/`$0001` | `$002B2300` | `167` `BLACK BEACON` (`6:$33` surf) |
| `body-05` | `ATROPOS` | `$14` | Inhab. | **Yes** | `1` (`$63092`) | `55` | `8` | `2` | `$078BD` (`5` B: `[0,29,7,6,4]`) | `$0001`/`$0001` | `$001F1B00` | `170` `BLACK BEACON` (`55:$22` surf) |
| `body-09` | `CRONUS` | `$24` | Inhab. | **Yes** | `1` (`$63130`) | `54` | `0` | `0` | `$078D4` (`4` B: `[0,29,8,10]`) | `$0001`/`$0001` | `$001D1600` | `112` `MUSEUM GUIDE` (mode `2` idx `12`, `54:$33` surf) |
| `body-10` | `CYCLOPES` | `$28` | Inhab. | **Yes** | `5` (`$6313C`) | `53`, `0`×4 | `15` | `0` | `$078D9` (`4` B: `[0,29,8,9]`) | `$0001`/`$0001` | `$001D1600` | `94` `KARAOKE MACHINE` (`53:$22` indoor) |
| `body-12` | `SOLON` | `$30` | Inhab. | **Yes** | `1` (`$631A4`) | `4` | `1` | `0` | `$078E6` (`7` B: `[0,29,11,13..16]`) | `$0010`/`$0353` | `$00181603` | `175` `BLUE BEACON` (`4:$11` surf) |
| `body-13` | `THEON` | `$34` | Inhab. | **Yes** | `1` (`$631B0`) | `9` | `5` | `0` | `$078EE` (`7` B: `[0,29,11,12,14..16]`) | `$0001`/`$0001` | `$001B1200` | `158` `ANTIGRAV` (`9:$32` indoor), `176` `RED BEACON` (`9:$21` surf) |
| `body-27` | `MENTOR` | `$6C` | Inhab. | **Yes** | `1` (`$632C6`) | `26` | `23` | `0` | `$07948` (`3` B: `[0,29,28]`) | `$0001`/`$0001` | `$00090200` | `169` `BLACK BEACON` (`26:$79` surf) |
| `body-07` | `LACHESIS` | `$1C` | Struct. | **Yes** | `10` (`$630AA`) | `52`, `0`×9 | `5` | `0` | `$078C9` (`5` B: `[0,29,6,5,4]`) | `$0001`/`$0001` | `$001F1B00` | None (`0`) |
| `body-16` | `LUCAN` | `$40` | Terrain | **Yes** | `6` (`$631D4`) | `29..34` | `0` | `0` | `$07906` (`7` B: `[0,29,11..15]`) | `$0001`/`$0001` | `$001B1200` | None (`0`) |
| `body-30` | `VOID` | `$78` | Limbo | **No** (`>$72AA`) | `1` (`$632EA`) | `49` | `2` | `2` | `$07959` (`1` B: `[0]`) | `$0777`/`$0777` | `$00000000` | 3 carried (`103`, `104`, `135`) + 3 out-of-world (`74`, `214`, `230`) |
| `body-00` | `DIALIS` | `$00` | Star | **No** (`$53F54`) | `1` (`$63042`) | `0` | `0` | `0` | `$078AA` (`1` B: `[0]`) | `$0000`/`$0000` | `$00161600` | 22 out-of-world pool slots (`9`, `17..27`, `50..59`) |
| `body-18` | `AURORA` | `$48` | Barren | **Yes** | `1` (`$6325A`) | `0` | `0` | `0` | `$07912` (`3` B: `[0,29,17]`) | `$0001`/`$0001` | `$00160600` | None (`0`) |
| `body-19` | `TRITON` | `$4C` | Gas giant | **Yes** (ejects) | `1` (`$63266`) | `0` | `0` | `0` | `$07916` (`4` B: `[0,29,20,21]`) | `$0101`/`$0505` | `$000E0E78` | None (`0`) |
| `body-22` | `JUNO` | `$58` | Gas giant | **Yes** (ejects) | `1` (`$6328A`) | `0` | `0` | `0` | `$07925` (`6` B: `[0,29,23..26]`) | `$0100`/`$0600` | `$000404B4` | None (`0`) |
| `body-24` | `JASON` | `$60` | Barren | **Yes** | `1` (`$632A2`) | `0` | `0` | `0` | `$07933` (`6` B: `[0,29,22,23,25,26]`) | `$0001`/`$0001` | `$00080400` | None (`0`) |
| `body-28` | `SAPPHIRE` | `$70` | Barren | **Yes** | `1` (`$632D2`) | `0` | `0` | `0` | `$0794C` (`3` B: `[0,29,27]`) | `$0001`/`$0001` | `$00060200` | None (`0`) |

### Per-Body details & census notes

- **`ICARUS` (`body-01`, `$04`, `TAKOUSHI BASE`, group `51`):** `centre = (-45000, 0, 36000)`, `extent = $000F1F40`, `colour = $0222`, `rot = $00005490`. Island `$6304E` (`origin = [624, 688]`, `outline = $02BC`, `landColour = $0222`). `5` occupied cells (`group-51.ram`, ws prefix `23b40d01dbcb`), `2` two-floor lifts (`$03`, `$23`), `0` named buildings, `1` resident (`BLACK BEACON` `168` on `51:$11` surface).
- **`MIDAS` (`body-02`, `$08`, `THE MIDAS PROJECT`, group `56`):** `centre = (180000, 0, 120000)`, `extent = $00101F40`, `colour = $0540`, `rot = $00000157`. Island `$6305A` (`origin = [1729, 938]`, `outline = $02B0`, `landColour = $0540`). Body Entry sets `$70C0 = $FF` (`$5A1D8`, confirmed live), turning `group 56` (`1` base cell in `group-56.ram`, ws prefix `c6c6273c25c5`; `256` repeated cells in `midas/group-56-uniform.ram`, ws prefix `a08574d5db95`) into the same 3×3 repeating pyramid field documented for Damocles in [`damocles-midas-field.md`](damocles-midas-field.md). Residents at `56:$69`: `AUTHORS COMPUTER` (`101`, indoor, mode `4`), `COFFEE TABLE` (`118`, indoor), `RED BEACON` (`177`, surface).
- **`ACHERON` (`body-03`, `$0C`, `ACHERON RETREAT`, group `6`):** `centre = (172000, 0, 134400)`, `extent = $000E1E00`, `colour = $0444`, `rot = $00003F2A`. Island `$63066` (`origin = [3419, 298]`, `outline = $02A4`, `landColour = $0444`). `28` occupied cells (`group-06.ram`, ws prefix `75dc5baed814`), `8` named Egyptian-themed structures: `$03` `OSIRIS SHYNX` (5 floors), `$11` `THE TOMB OF SETH`, `$15` `THE TOMB OF NEITH`, `$30` `KING BURDOCK` (7 floors), `$36` `KING BURDOCK` (7 floors), `$51` `THE TOMB OF HORUS`, `$55` `THE TOMB OF MAAT`, `$63` `TANIS SPHYNX` (5 floors). `1` resident (`BLACK BEACON` `167` on `6:$33` surface).
- **`ATROPOS` (`body-05`, `$14`, `ATROPOS WAYSTATION`, group `55`):** `centre = (72000, 0, -302560)`, `extent = $000E1400`, `colour = $0444`, `rot = $0000866E`. Island `$63092` (`origin = [42, 225]`, `outline = $0278`, `landColour = $0444`). `8` occupied cells (`group-55.ram`, ws prefix `9abd4bd24c5c`), `2` multi-floor lifts (`$11` 2 floors, `$21` 3 floors), `1` resident (`BLACK BEACON` `170` on `55:$22` surface).
- **`LACHESIS` (`body-07`, `$1C`, `PULVIN MINES`, group `52` + 9 bare islands):** `centre = (83200, 0, -296800)`, `extent = $00101180`, `colour = $0411`, `rot = $000003F4`. `10` island descriptors (`$630AA..$63104`, `landColour = $0211`): `group 52` at `[2644, 153]` (`5` cells in `group-52.ram`, ws prefix `0668fa5b3ced`) plus `9` bare `group 0` terrain islands stepping north by `+100` in Z (`[2644, 253]` through `[2644, 1053]`). `0` residents.
- **`CRONUS` (`body-09`, `$24`, `CRONUS MUSEUM`, group `54`):** `centre = (-358400, 0, 236800)`, `extent = $000F1400`, `colour = $0322`, `rot = $00000279`. Island `$63130` (`origin = [2564, 873]`, `outline = $01DA`, `landColour = $0322`). `0` occupied cells (`group-54.ram`, empty workspace `5f70bf18a086`): the museum is closed, leaving only `MUSEUM GUIDE` (`slot 112`, mode `2` index `12`) on `54:$33` surface.
- **`CYCLOPES` (`body-10`, `$28`, `IDI CENTRE`, group `53` + 4 bare islands):** `centre = (-364800, 0, 243200)`, `extent = $00101400`, `colour = $0333`, `rot = $00001BBD`. `5` island descriptors (`$6313C..$63164`, `landColour = $0454`): `group 53` at `[3487, 1445]` (`15` cells in `group-53.ram`, ws prefix `a50ffe315635`, named `$22` `IDI PALACE OF FUN`) surrounded by `4` bare `group 0` islands at `[3287, 1645]`, `[3287, 1245]`, `[3687, 1245]`, `[3687, 1645]`. `1` resident (`KARAOKE MACHINE` `94` indoors at `53:$22`).
- **`SOLON` (`body-12`, `$30`, `SOLON BASE`, group `4`):** `centre = (238800, 0, 722000)`, `extent = $000F1180`, `colour = $0333`, `rot = $0000017F`. Island `$631A4` (`origin = [3974, 1396]`, `outline = $0166`, `landColour = $0333`). `1` occupied cell (`group-04.ram`, ws prefix `87623fbacebb`): `$11` `P C BIL STATUE` (`geom = 133`, 1 floor). `1` resident (`BLUE BEACON` `175` on `4:$11` surface).
- **`THEON` (`body-13`, `$34`, `THEON BASE`, group `9`):** `centre = (246000, 0, 720800)`, `extent = $000D1400`, `colour = $0444`, `rot = $0000C9A6`. Island `$631B0` (`origin = [2546, 3334]`, `outline = $015A`, `landColour = $0444`). `5` occupied cells (`group-09.ram`, ws prefix `6c4d264cc8cc`), `3` named buildings: `$13` `ERIS TV MEDIA LINK`, `$23` `SKY-DISNEY MEDIA LINK`, `$32` `BURDOCK MEDIA LINK` (all `geom = 183`, 1 floor). `2` residents: `ANTIGRAV` (`158`, indoors at `9:$32`) and `RED BEACON` (`176`, surface at `9:$21`).
- **`LUCAN` (`body-16`, `$40`, groups `29..34`):** `centre = (234400, 0, 713600)`, `extent = $000E1400`, `colour = $0322`, `rot = $00000F32`. `6` island descriptors (`$631D4..$63206`, `landColour = $0744`) arranged in an arc (`[100,173]`, `[173,100]`, `[200,0]`, `[173,-100]`, `[100,-173]`, `[0,-200]`), binding `groups 29..34`. All 6 groups have `0` cells (`5f70bf18a086`), `0` structures, and `0` residents — pure terrain islands.
- **`MENTOR` (`body-27`, `$6C`, `MENTOR WAYSTATION`, group `26`):** `centre = (3150000, 0, 3150000)`, `extent = $000F1F40`, `colour = $0444`, `rot = $00000238`. Island `$632C6` (`origin = [2817, 268]`, `outline = $0044`, `landColour = $0444`). `23` occupied cells (`group-26.ram`, ws prefix `9c428f86c2fc`), `0` named buildings, `0` lifts, `1` resident (`BLACK BEACON` `169` on `26:$79` surface).
- **Barren & gas-giant Bodies (`AURORA` `body-18`, `TRITON` `body-19`, `JUNO` `body-22`, `JASON` `body-24`, `SAPPHIRE` `body-28`):** Each binds `1` bare `group 0` island (`$6325A`, `$63266`, `$6328A`, `$632A2`, `$632D2`), `0` cells, `0` residents. `AURORA`, `JASON`, and `SAPPHIRE` are vacuum/cold rocky Bodies; `TRITON` and `JUNO` are high-pressure gas giants (§1).
- **Non-landable Bodies (`DIALIS` `body-00`, `VOID` `body-30`):**
  - `DIALIS` (`$00`, `(0, 0, 0)`, `extent = $00161388`) is the Gamma System's star. Landing is blocked at `$53F54`; its 22 `bodyOffset = 0` resident entries are inactive pool slots (`9`, `17..27` buses, `50..59` projectiles/encounters).
  - `VOID` (`$78`, `(50135040, 0, 50135040)`, group `49`, `2` cells `$10`/`$20` with 10 floors each) is above `[$72AA] = $74` and unreachable from space. It serves as off-world storage for initially carried objects (`BUS PASS` `103`, `TAXICARD` `104`, `ACME UNIVERSAL` `135`), unused slots (`74`, `214`, `230`), and the death-state Body (`$526E8`).

---

## 3. Non-Ending Novelty & Interactive Objects

| Object | Slot (Hex) | Body · Location | ROM handler & state | `/dion` status |
| --- | :---: | --- | --- | --- |
| **`AUTHORS COMPUTER`** | `101` (`$65`) | `MIDAS` · `56:$69` Flr `0` Reg `1` | Open mode `4` (`$4D686..$4D69C`, `$4D8D4..$4D9A0`). Gate `cmpi.w #1, $7124` requires boarding `slot 1` (`SUPERPERSON SUIT` on `DION` `2:$09`, key = `RED BEACON` `179`) — leftover from Damocles's `AUTHOR'S CHAIR`. Opening fires **Script `$2A`** (`$708BF`, `WELCOME ABOARD MR P C BIL'S PRIVATE SPACECRAFT`, **confirmed live**). Mode `4` digits `0..4`, `+`/`-` edit `$732A`, and `*` on param `4` calls **`$4CD10`** (Body destruction, `$56DA(a0) ← $8000`, static ROM). Carrying `101` also overrides detail at `$5511C` and hijacks `F10` Quit at `$56BBA` (static ROM). | Currently excluded in `web/src/dion/head.ts:354` (`slot !== 101`). Decide in Batch 5 whether to keep excluded or port Damocles's mode `4` + `$4CD10`. |
| **`ANTIGRAV`** | `158` (`$9E`) | `THEON` · `9:$32` `BURDOCK MEDIA LINK` Flr `0` Reg `1` | Live Take handler at **`$55398`** (`tst.b $6696.w; bmi $553b4`): carrying `158` lifts bit-5 (`$20`) `TOO HEAVY` refusal (same as `POWERGLOVE` `157`). Static ROM. | **Already implemented** in [`web/src/interaction/carriedStack.ts`](../../web/src/interaction/carriedStack.ts#L19). Works automatically once `THEON` is admitted. |
| **`KARAOKE MACHINE`** | `94` (`$5E`) | `CYCLOPES` · `53:$22` `IDI PALACE OF FUN` Flr `0` Reg `1` | Free-Take prop (`state = $04`, `open = None`). Zero code references in `$4C000..$5C000` and no pickup script (static ROM). | Works automatically via ADR 0075 Take/Drop rules once `CYCLOPES` is admitted. |
| **`MUSEUM GUIDE`** | `112` (`$70`) | `CRONUS` · `54:$33` surface | Open mode `2` document (index `12`): `APOLOGY ` / `WE REGRET FOR ECONOMY THE MUSEUM IS NOW CLOSED`. | **Already exported** in `head.json`; works automatically once `CRONUS` is admitted. |
| **`PULVIN DETECTOR`** / **`ELECTROMAGNET`** | `149` / `131` | `PAN` `12:$14` / `CLOTHO` `50:$56` (not on the 18 Bodies) | Open mode `6` switches (indices `2` and `0`); documented in [`mercenary-iii-cards-and-switches.md`](mercenary-iii-cards-and-switches.md) and [`mercenary-iii-casino-ending.md`](mercenary-iii-casino-ending.md). | **Already implemented** in [`web/src/dion/devices.ts`](../../web/src/dion/devices.ts). |
| **Beacons (`167..170, 175..177`) & `COFFEE TABLE` (`118`)** | Various | `ICARUS`, `MIDAS`, `ACHERON`, `ATROPOS`, `SOLON`, `THEON`, `MENTOR` | Free-Take props (`state = $04`/`$05`), no pickup scripts (`$555EE` contains only slots `216`, `218`, `127`). | Work automatically via ADR 0075 Take/Drop rules. |

---

## 4. Live Hatari Probe Results (`almere`)

Six live runs were executed on `almere` via `restricted/mercenary-iii-1217/bodies-probe.py` (Hatari 2.6.1 `/opt/homebrew/bin/hatari`, SHA-256 `47de9d76c6d40520d0cbe26e31d14809a8768875c18632410e4c503532e52331`) and synced to `restricted/mercenary-iii-1217/runs/` in the main checkout:

| Run directory | Setup (poked fields explicitly labelled) | Key live observations |
| --- | --- | --- |
| `dialis-approach-e4a5z3x3` | Poked `idle_script_pokes()` + space flight (`$7142 = 2`, `EAGLE 9SE` `$7144 = 3`, `$71A2 = 0`) at `(0, 0, 1000)` — deep inside `DIALIS`'s arrival radius (`extent = $00161388`). | `v6520..v6600`: **`nearest6FB6 = $00000000` (`DIALIS`)**, **`nearest6FB2 = $00000000`**, `dist6FAE = $00091F3E` (exp `9`, far below `$16 - 7 = $0F`), yet **`land70BE = $0000`**, **`mode7142 = 2`**, `body715A = $FFFFFFFF`. Confirms `$53F54` blocks landing on `DIALIS` with no heat death. |
| `aurora-barren-landing-t_isjrvv` | Poked `idle_script_pokes()` + space flight (`$71A2 = 0`) at `(-783520, 0, 751616)` — inside `AURORA` (`body-18`, `$48`) arrival radius. | `v6520..v6600`: natural Body Landing triggers immediately: **`mode7142 = 0`**, **`body715A = $00000048` (`AURORA`)**, **`posY714A = $01800000`**, **`env6FDA = $00160600`**, **`island70AC = $0006325A`** (group `0` bare terrain). |
| `triton-pressure-escape-gp4ha_be` | Poked `idle_script_pokes()` + space flight (`$71A2 = 0`) at `(-600000, 0, 1290512)` (`TRITON`, `$4C`). At `v6580`: poked altitude down to `Y = $006E0000` (`alt_hi = 110 < 120`). | `v6550`: natural Body Landing onto `TRITON` (`body715A = $4C`, `posY714A = $01800000`, `env6FDA = $000E0E78`, `pressure6F30 = 0`). `v6600`: at `Y = $006E0000`, **`pressure6F30 = 68` (`> 64`)**, **`swing71A4 = $FFFF`**, display = **`PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`**. `v6640`: climbing (`posY714A = $01211900`). `v6750`: back in space (**`mode7142 = 2`**, `body715A = $FFFFFFFF`, `hold71A2 = 28`). |
| `juno-pressure-escape-a3jm07ab` | Poked `idle_script_pokes()` + space flight (`$71A2 = 0`) at `(1650000, 0, 1800512)` (`JUNO`, `$58`). At `v6580`: poked altitude down to `Y = $00A00000` (`alt_hi = 160 < 165`). | `v6550`: natural Body Landing onto `JUNO` (`body715A = $58`, `posY714A = $01800000`, `env6FDA = $000404B4`, `pressure6F30 = 0`). `v6600`: at `Y = $00A00000`, **`pressure6F30 = 67` (`> 64`)**, **`swing71A4 = $FFFF`**, display = **`PRESSURE TOO HIGH - EMERGENCY ESCAPE ACTIVATED`**. `v6640`: climbing (`posY714A = $014E4200`). `v6750`: back in space (**`mode7142 = 2`**, `body715A = $FFFFFFFF`, `hold71A2 = 25`). |
| `midas-and-authors-computer-yv0zrp34` | Poked space flight at `(180000, 0, 120064)` (`MIDAS`, `$08`). At `v6560`: poked on foot (`$7124 = $FFFF`) with `AUTHORS COMPUTER` (`$65`) at stack head (`$563E`), sent real Open key (`$72`) at `v6575`. At `v6620`: poked `$7144 = $7124 = 1` (`slot 1`), sent real Open key (`$72`) at `v6635`. | `v6540`: natural Body Landing onto `MIDAS` sets **`midas70C0 = $FF`** (`island70AC = $0006305A`, `env6FDA = $002B2300`). `v6600`: Open on foot refused (`openSlot6F0E` stays `104`). `v6680..v6760`: with `$7124 = 1`, **`openSlot6F0E = 101`**, **`openMode6F0F = 4`**, and **Script `$2A`** (`$708BF`) runs, displaying **`WELCOME ABOARD MR P C BIL'S PRIVATE SPACECRAFT`**. |
| `icarus-no-suit-hazard-y2vyc3aq` | Poked `idle_script_pokes()` + `outdoor_pose_pokes(ICARUS, ...)` on foot with `ACME UNIVERSAL` carried (`$663A = $84`), then poked `$663A = $04` at `v6580` (without invoking Drop/Leave). | `v6550..v6660`: confirms `ICARUS` (`$04`) binds `env6FDA = $00402700`, `island70AC = $0006304E`, `pressure6F30 = 0`, `temp6F2F = 64`, and stays safe (`hazard7114 = 0`, `deathTimer70F8 = 0`) while `ACME UNIVERSAL` is carried (and that `$555F6` is event-driven on Leave/Drop rather than polled every frame). |

*Probe scope note:* The space-approach runs poke craft position directly inside the target Body's arrival radius with `$71A2 = 0`; the `TRITON`/`JUNO` runs poke altitude below the pressure threshold; the `MIDAS` run pokes `$7124 = 1` and stack head `$563E = $65` while sending real IKBD Open (`$72`) keys. The `VOID` exclusion (`$72AA = $74`), on-foot Leave/Drop environmental death timer (`$555F6..$5569C`), `ANTIGRAV` Take bypass (`$55398`), `KARAOKE MACHINE` lack of handlers, and `AUTHORS COMPUTER` mode-`4` `$4CD10` Body-destruction routine are established from **static 68000 ROM disassembly**.

---

## 5. Recommended Body Admission Batches for `#1187` Follow-Up PRs

Following [`docs/agents/dion.md`](../agents/dion.md#admit-a-body), all 16 landable remaining Bodies group cleanly into **5 admission PR batches** ordered from zero-runtime-change to special-engine-mode:

| Batch | Bodies (count) | Groups / Cells | Shared requirements & runtime work |
| --- | --- | --- | --- |
| **Batch 1 — Barren rocky Bodies & `DIALIS` guard** | `AURORA` (`body-18`), `JASON` (`body-24`), `SAPPHIRE` (`body-28`) (`3` landable) + `DIALIS` (`body-00`) guard | `group 0` only (`0` new workspaces) | Zero new geometry or runtime mechanics (same `group 0` pattern as `DAMOCLES` `#1111`). Add/verify explicit `offset === 0` (`DIALIS`) landing exclusion in `tourcraftFlight.ts` matching `$53F54`. |
| **Batch 2 — Gas giants & pressure auto-escape** | `TRITON` (`body-19`), `JUNO` (`body-22`) (`2` landable) | `group 0` only (`0` new workspaces) | Implement `$59CAC..$59CCA → $56ADC` atmospheric pressure check (`(envPressure * (256 - altHi)) >> 8 > 64` → system message `$08` + automatic launch swing) in `tourcraftSession.ts` / `tourcraftFlight.ts`, plus unit tests for both `TRITON` (`120`) and `JUNO` (`180`). |
| **Batch 3 — Small single-island inhabited Bodies** | `ICARUS` (`body-01`), `ATROPOS` (`body-05`), `CRONUS` (`body-09`), `SOLON` (`body-12`), `THEON` (`body-13`) (`5` landable) | `51, 55, 54, 4, 9` (`19` total cells, `4` lifts) | Pure content admission (`bodyAdmissions`, `BODY_GROUPS`, `CAPTURES`, `readSystem` draw lists, `ARRIVALS`). `ANTIGRAV` (`158` on `THEON`) and `MUSEUM GUIDE` (`112` on `CRONUS`) already work with existing runtime code. |
| **Batch 4 — Multi-island & large inhabited / terrain Bodies** | `ACHERON` (`body-03`), `LACHESIS` (`body-07`), `CYCLOPES` (`body-10`), `LUCAN` (`body-16`), `MENTOR` (`body-27`) (`5` landable) | `6, 52, 53, 29..34, 26` + bare `group 0` islands (`71` total cells, `4` lifts up to 7 floors) | Pure content admission exercising multi-island Bodies (`LACHESIS` 10 islands, `LUCAN` 6 empty-workspace islands, `CYCLOPES` 5 islands), `ACHERON`'s 7-floor tombs/sphynxes, and `CYCLOPES`'s `KARAOKE MACHINE` (`94`). |
| **Batch 5 — `MIDAS` uniform repeating field (`$70C0`)** | `MIDAS` (`body-02`) (`1` landable) | `56` (`1` base cell → `256` uniform field) | Wire Mercenary III's `$70C0` repeating-field rule (`$4F2BE`, `$55E92`, `$56274`, `$56378`, `$59E68`, paralleling Damocles's `web/src/damocles/world.ts` uniform field and `midas/group-56-uniform.ram`). Explicitly decide whether `AUTHORS COMPUTER` (`101`, mode `4`) stays excluded (`head.ts:354`) or ports the `$7124 == 1` gate + mode-`4` `$4CD10` handler. |

**Explicitly excluded from space-landing admission:**
- **`DIALIS` (`body-00`):** Star; ROM blocks landing at `$53F54`. Remains visible in space and sky draw lists only.
- **`VOID` (`body-30`, group `49`):** Off-world storage / death limbo above `[$72AA] = $74`; ROM never scans it for space landing and refuses Leave/Board (`$556BA`/`$5549C`). Remains an internal Residence sentinel (`VOID = 0x78`) only.
