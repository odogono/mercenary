# Mercenary III: Exchequer deputisation, `LOGOS` Instant Prison, and the *Discredit / Tax Swindle* ending (Script `$78`)

Research for [#1189](https://github.com/odogono/mercenary/issues/1189), part of [#1184](https://github.com/odogono/mercenary/issues/1184), 2026-12-06. It recovers from the Mercenary III Atari ST ROM (`restricted/mercenary-iii-708/presentation/exact2/start.ram`, SHA-256 `71b957b3b7124959b01bd40b896c921d37902c18cfca042bef1906b155ef0170`), the full 57-group location census (`restricted/mercenary-iii-647/runs/full-location-census-bzjd9ifm`), the constructed `LOGOS` workspace capture (`restricted/mercenary-iii-682/runs/logos-construction-98n5a732/logos/group-08-constructed.ram`), and live Hatari runs on `almere` the exact mechanics needed to play the *Discredit / Tax Swindle* ending end-to-end in `/dion`:

1. **Evidence, prison construction, and trigger for Script `$78` (`120`):** `P C BIL REPORT` (slot `188` / `$BC`), `LAND DEED` (`138` / `$8A`), `RED TAPE` (`126` / `$7E`), `INSTANT PRISON` (`213` / `$D5`) + its `DOOR KEY H` (`37` / `$25`), `PCB SEATED` (`218` / `$DA`) + `P C BIL HQ` keys (`DOOR KEY B` `31`, `DOOR KEY C` `32`), the `$6EDE` Instant Prison builder (`$515DC..$516AC`), opcode `$29` (`if_6B84` at `$52FE0`), and Location Trigger `8:$32` Floor `0` Region `3` (`$21B3E`).
2. **Authority check (`flag $18`, Exchequer deputisation vs `LAWYERS FREE BIL`):** Script `$9F` (`159`, `avail = $A0` one-shot) at `ERIS · CAPITAL CITY · EXCHEQUER DISTRICT A` (`18:$11`, Floor `4`), both branches of Script `$78` (`$75FA1..$76024`), and the original ST ROM quirk where `$75FA4` sets universal win `flag $16` *before* checking `flag $18`.
3. **Unoffered Body `LOGOS` (`body-17`, offset `$44`, group `8`):** full Body-landing parameters, island descriptor, sky draw list (`$790E`), key structures, `TRANSPORTER a` (`69`), taxi/passenger service, and Script `$8A` (`138`, Bil's forces encounter `$CF` at `$6E80`).
4. **Gap analysis & actionable export/runtime checklist for `#1190`.**

Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), the Hatari probe script (`restricted/mercenary-iii-1189/tax-swindle-probe.py`) and raw RAM captures (`restricted/mercenary-iii-1189/runs/`, synced from `almere`) stay ignored under `restricted/` in the main checkout per [`research/mercenary-iii-st/README.md`](../../research/mercenary-iii-st/README.md). Throughout this report, **live Hatari observations** (§5) are explicitly distinguished from **static 68000 ROM disassembly** where a branch was not exercised live.

## Outcome

- **How Script `$78` (`120`, `$75FA1`, `avail = $E0`) is triggered.**
  - There is **one** caller of Script `$78` in the entire game: the Location Trigger at `$21B3E` in **group `8` (`LOGOS · LOGOS CITY`), cell `$32` (`02-03`, constructed `INSTANT PRISON`), Floor `0`, 1-based region `3`** (the exterior frontage `x ∈ [-1200, +1200], z ∈ [+900, +4500]` directly outside the prison cell door).
  - Its first instruction (`$75FA1`) is inverted opcode **`$A9` (`$29 if_6B84`, `$52FE0`)**, which executes **`cmpi.l #$44010032, $6b84.l`**:
    - `$6B84 = $681C + 4 * $DA` is the 32-bit `assocB` longword of **`PCB SEATED` (slot `218` / `$DA`, P C Bil)**.
    - `$44010032` requires **`body = $44` (`LOGOS`)**, **1-based `region = $01`** (the prison cell interior inside `8:$32`), **`floor = $00`**, and **`cell = $32`**.
    - If Bil has not been dropped inside Region `1` of the constructed `LOGOS` Instant Prison, Script `$78` silently returns to `$701DD`.
- **The authority check is `flag $18` (Exchequer deputisation), NOT President `flag $12`.**
  - At `$75FA8`, inverted opcode `$92` (`if_flag $18`) tests **`flag $18`** (`$7270` bit 0, flag `24`).
  - The **only** writer of `flag $18` in the entire game (static ROM) is **Script `$9F` (`159`, `avail = $A0`, one-shot)** at **`ERIS · CAPITAL CITY · EXCHEQUER DISTRICT A` (`18:$11`, Floor `4`, any region)**. When the player enters carrying **`P C BIL REPORT` (slot `188` / `$BC`, "Mr Hoover's portfolio"**, free Take from `DION · DION EAST · ARTHUR'S COTTAGE` `28:$15`, Floor `0`), Script `$9F` prints `WE KNOW THAT YOU HAVE MR HOOVERS PORTFOLIO` / `GIVEN YOUR REPUTATION - I HEREBY DEPUTISE YOU: / TO ACT FOR US IN ANY WAY YOU CHOOSE!` and executes **`set_flag $18`** at `$7566E` (confirmed live in `exchequer-deputise-rx6ilp3y`).
  - **One-shot soft-lock warning (static ROM):** Script `$9F` has `avail = $A0` and no script ever re-enables it. Visiting `EXCHEQUER DISTRICT A` Floor `4` *without* carrying `P C BIL REPORT` (`$BC`) consumes Script `$9F` permanently (taking only the `6M` back-tax payment) and locks out `flag $18` for the rest of the game (not probed live).
  - **Win branch (`flag $18 == 1`, `$75FAC..$75FDB → $75F32`, confirmed live in `tax-swindle-win-3vto1uu1`):** prints `NEWSFLASH - P C BIL DISCREDITED` / `IMPRISONED FOR MASSIVE TAX SWINDLE`, sets **`flag $13`** (`$7271` bit 3, flag `19`), executes **`$20 object_bit $DA $84`** (setting fixed bit 4 on slot `218`, `$04 → $14`, so Bil can no longer be taken back out), and jumps to `$75F32` (`NEWSFLASH CONTINUES:`, then Hero branch `MERCENARY DECLARED STATE HERO` / `MERCENARY WINS FREEDOM OF GAMMA SYSTEM` or candidate-default branch `] WINS ELECTION ON BIL'S DEFAULT` + Margaret's message).
  - **Failure branch (`flag $18 == 0`, `$75FDE..$76024`, confirmed live in `tax-swindle-no-authority-belpvjtp`):** schedules a `3,000`-tick (`$0BB8`) timed continuation at `$75FE6` (`$62A2`) that prints `NEWSFLASH - LAWYERS FREE BIL` / `MERCENARY CONDEMNED FOR HAVING NO AUTHORITY`, penalises the player's poll by **`-12%`** (`adjust_6EAA $88`), runs **`$28 model_swap_b`** (vacating Bil's model to `NULL` `$0308` and swapping slot `97` to `BIL'S CHAIR` `$3D6A`), and if `flag $0A` is set prints `POLL UPDATE`.
  - **Original ST ROM quirk (confirmed live):** `$75FA4` executes **`set_flag $16`** (universal Game Won) **before** the `if_flag $18` branch at `$75FA8`, and nothing in `$75FDE..$76024` clears `flag $16`. In the original Atari ST game, triggering the `LAWYERS FREE BIL` branch therefore leaves `flag $16 = 1` (suppressing encounters via `$523E8` and `DION MINING COMMENCED` via `$75A75`, static ROM) while leaving `flag $13 = 0`!
- **Constructing the `LOGOS` Instant Prison (`$5591E..$55928`, `$515DC..$516AC`).**
  - `LOGOS` `8:$32` (`BUILDING SITE`) starts absent because `$57DA` entry 0 is pre-populated with `08 32 00 00 00 00`.
  - Dropping **`INSTANT PRISON` (slot `213` / `$D5`)** outdoors (`Y = 0`) on `LOGOS` `8:$32` within **`$757E < X_lo <= $77FE`** and **`$7B28 < Z_lo <= $7DA8`** arms `$6EDE = 1` (`$5591E..$55928`).
  - Construction requires **either**:
    1. **Legal route:** **`flag $0B`** (register `LAND DEED` slot `138` from `LOGOS · C ROOKE ESTATES` `8:$38` at `DION · LAND REGISTRY` `2:$EF` Floor `9`, Script `$72`) **and** **`flag $0C`** (pay `10M IGC` at `ERIS · INSTANT ARCHITECTS` `18:$BE` Floor `9`, Script `$71`), **or**
    2. **Shortcut (`$51640`):** carrying **`RED TAPE` (slot `126` / `$7E`)**, free Take from `ERIS · BARE ISLAND · GUM STORE DRAPERY` (`20:$66`, Floor `0`), which **bypasses both `flag $0B` and `flag $0C`** (confirmed live in `instant-prison-construct-w__20uv6`).
  - On pass, `$51658` displays system message `$19` (`DANGER!   BUILDERS AT WORK   STAND WELL BACK`), counts `50` passes (`$6EDE = $FFCE → 0`), removes `$57DA` entry 0, consumes slot `213`, flashes `$AAAA`, and rebuilds the workspace (`ws[$32]: $0000 → $1088`, `slot 136 → structure-018dda`, `key = 16` → **`DOOR KEY H` slot `37`** from `INSTANT ARCHITECTS` Floor `8`).
- **One unoffered Body is required for `#1190`: `LOGOS` (`body-17`, offset `$44`, group `8`).**
  - Every other Body in the chain (`ERIS`, `DION`, `TOLOSA`, `CLOTHO`) is already admitted in `/dion`. Admitting `LOGOS` whole (plus `$6EDE` construction, opcode `$29 if_6B84`, Scripts `$78`/`$8A`/`$96`, and encounter `$CF`) is expected to make the *Discredit / Tax Swindle* ending playable end-to-end (the HQ carry-out with keys `31`/`32` and Script `$73`, door key `37`, the legal Deed + Permission route with its `$18` refusal, and live game-recorded drop of Bil into Region `1` are verified from static ROM only; see §5).

---

## 1. Complete object, key, and acquisition inventory

Every object required across the *Discredit / Tax Swindle* route (verified from `start.ram`, `full-location-census-bzjd9ifm`, and `payload/dion/tourcraft/promotion.json`):

| Slot | Hex | Name | Body · Island · Building (Group:Cell) | Floor | State (`$641E`) | Acquisition & door keys |
| ---: | :---: | --- | --- | :---: | :---: | --- |
| `188` | `$BC` | `P C BIL REPORT` | `DION` · `DION EAST` · `ARTHUR'S COTTAGE` (`28:$15`) | `0` | `$05` | **Free Take**; keyless building (`key = 0`). `openTable` mode `2`, doc `50` (`APPENDIX: 20 SHEETS OF FIRM EVIDENCE OF BIL EVADING TAXES`). Known as "Mr Hoover's portfolio" in Script `$9F`. |
| `213` | `$D5` | `INSTANT PRISON` | `ERIS` · `CAPITAL CITY` · `INSTANT ARCHITECTS` (`18:$BE`) | `9` | `$04` | **Free Take**; keyless building (`key = 0`). Script `$71` (`113`, Floor `9`) charges `10M IGC` for Planning Permission (`flag $0C`) unless bypassed with `RED TAPE` (`$7E`). |
| `37` | `$25` | `DOOR KEY H` | `ERIS` · `CAPITAL CITY` · `INSTANT ARCHITECTS` (`18:$BE`) | `8` | `$05` | **Free Take**; keyless building. Unlocks the constructed `LOGOS` Instant Prison (`8:$32` placement `key = 16` → `16 / 2 + $1D = 37`; `$4E328` formats slots `30..39` as `DOOR KEY A..J`). |
| `126` | `$7E` | `RED TAPE` | `ERIS` · `BARE ISLAND` · `GUM STORE DRAPERY` (`20:$66`) | `0` | `$05` | **Free Take**; keyless building (`key = 0`). Optional shortcut: carrying `$7E` bypasses both `flag $0B` (`LAND DEED`) and `flag $0C` (`10M` Planning Permission) at `$51640`, and silences Script `$71`'s warning at `$744DD`. |
| `138` | `$8A` | `LAND DEED` | `LOGOS` · `LOGOS CITY` · `C ROOKE ESTATES` (`8:$38`) | `0` | `$05` | **Free Take**; `structure-013d42` has only keyless doors (`att[0..1]` `key = None`). `openTable` mode `2`, doc `6` (`LAND AT LOGOS 02:03 VESTED IN OWNER OF THIS DEED`). Only needed if not using `RED TAPE`. |
| `31` | `$1F` | `DOOR KEY B` | `CLOTHO` · `CLOTHO NEW TOWN` · `BIL INDUSTRIES` (`50:$01`) | `0` | `$05` | **Free Take**; keyless entrance. Unlocks `P C BIL HQ` (`23:$12`) Floor `10` outer security door `att[1]` (`key = $F0`, placement `key = 4` → `4 / 2 + $1D = 31`). |
| `32` | `$20` | `DOOR KEY C` | `DION` · `DION EAST` · `BIL'S MOTHERS` (`28:$44`) | `0` | `$05` | **Free Take**; keyless entrance. Unlocks `P C BIL HQ` (`23:$12`) Floor `10` inner office door `att[2]` (`key = $F1` → `keyBase + 1 = 32`). |
| `218` | `$DA` | `PCB SEATED` | `TOLOSA` · `ENTERPRISE BASE` · `P C BIL HQ BUILDING` (`23:$12`) | `10` | `$04` | **Free Take** inside Floor `10`, Region `15` (behind `att[1]` key `31` and `att[2]` key `32`; Ground Floor `0` and Lift to Floor `10` / `TRANSPORTER a` slot `64` in Region `7` are keyless). Picking up slot `218` fires **Script `$73` (`115`)** (`PUT ME DOWN - THIS INSTANT` → `I'M P C BIL - YOU'VE NO RIGHT TO DO THIS` → `I DEMAND TO SEE MY LAWYER IMMEDIATELY` → `- - - - - - HELP! - - - - - -`). |

*(Note: `P C BIL PROFILE` slot `187` / `$BB` in `P C BIL HQ` Floor `0` is only public PR background — doc `48` — and is never checked by any script. Only `P C BIL REPORT` slot `188` / `$BC` from `ARTHUR'S COTTAGE` triggers Exchequer deputisation.)*

### Supporting Location Triggers along the chain (static ROM disassembly)

| Building (Group:Cell) | Floor / Region | Script (`avail`) | Effect / exact ROM text |
| --- | :---: | :---: | --- |
| `ERIS` · `EXCHEQUER DISTRICT A` (`18:$11`) | `4` / `0` (any) | `$9F` (`159`, `$A0` one-shot) | If carrying **`P C BIL REPORT` (`$BC`)**: deputises player and executes **`set_flag $18`** (`$7566E`), then falls through to `$7553F` (`6M` back-tax check, `set_flag $20`, `+6%` poll after `2,500` ticks). **Confirmed live** (`exchequer-deputise-rx6ilp3y`). |
| `ERIS` · `EXCHEQUER DISTRICT B` (`18:$31`) | `0` / `0` (any) | `$9E` (`158`, `$A0`) | Signpost: `YOUR TAX AFFAIRS ARE AT DISTRICT A OFFICE / NEXT BUS-STOP ALONG AT 01:01`. |
| `DION` · `LAND REGISTRY` (`2:$EF`) | `9` / `0` (any) | `$72` (`114`, `$E0`) | If carrying **`LAND DEED` (`$8A`)**: `YOU HAVE TITLE DEEDS TO LAND AT LOGOS 02:03 / WE HAVE NOW REGISTERED YOUR TITLE TO THIS PLOT` and **`set_flag $0B`** (`$744B3`). Otherwise: `WE REQUIRE SIGHT OF DEEDS TO REGISTER TITLE`. |
| `ERIS` · `INSTANT ARCHITECTS` (`18:$BE`) | `9` / `0` (any) | `$71` (`113`, `$E0`) | If carrying `INSTANT PRISON` (`$D5`) and `RED TAPE` (`$7E`): silent return (`$744DD`). If carrying `$D5` without `$7E`: warns `NO GOOD TO YOU WITHOUT PLANNING PERMISSION` and prompts `THE COST TO YOU - JUST 10 MILLION IGC / IS THIS WHAT YOU WANT? - (OK?)`. Pressing `Y` (`$15`) or `O` (`$18`) with `>= 10M` deducts `10M` and executes **`set_flag $0C`** (`$74640`). |
| `LOGOS` · `BUILDING SITE` (`8:$32`) | `0` / `$FF` (surface) | `$8A` (`138`, `$E0`) | If `flag $16 == 0`: executes **`$2A $CF`** (`$6FF48 ← $FFCF`, encounter programme `48` at `$6E80`: passive `2 × $01`, hostile `3 × $FE`). If `flag $25 == 0`: prints `NEWSFLASH - BIL'S FORCES SEEN OVER LOGOS` and sets `flag $25`. |
| `LOGOS` · `INSTANT PRISON` (`8:$32`) | `0` / `3` (exterior front) | `$78` (`120`, `$E0`) | Checks `$29 if_6B84` (`$6B84 == $44010032`), then branches on `flag $18` (§3). **Confirmed live** (`tax-swindle-win-3vto1uu1`, `tax-swindle-no-authority-belpvjtp`). |

---

## 2. Constructing the `LOGOS` Instant Prison (`$5591E..$55928`, `$515DC..$516AC`)

At game start, `$57DA` entry 0 holds `08 32 00 00 00 00`, so the workspace builder `$4F0F2` (`$4F2DC..$4F302`) zeroes `8:$32` (`ws[$32] = $0000`) and the building is absent.

1. **Drop hook (`$5591E..$55928`):** dropping `INSTANT PRISON` (slot `213` / `$D5`) writes **`$6EDE ← 1`**.
2. **Validation (`$515DC..$51656`, main-loop pass while `$6EDE > 0`):**
   - `$515FC`: `group ($6FDE) == 8` (`LOGOS · LOGOS CITY`), else `$515F0`.
   - `$51606`: `cell ($71F5) == $32` (`02-03`), else `$515F0`.
   - `$51610`: slot `213` `Y ($5F70) == 0` (on ground), else `$515F0`.
   - `$51618..$5163E`: slot `213` low-16-bit local coordinates (`$5B72`, `$6372`) must lie inside **`$757E < X_lo <= $77FE`** (`30,078 < X_lo <= 30,718`, offsets `(-440, +200]` from `8:$32`'s authored origin X `30,518` / `$7736`) and **`$7B28 < Z_lo <= $7DA8`** (`31,528 < Z_lo <= 32,168`, offsets `(-40, +600]` from origin Z `31,568` / `$7B50`), else `$515F0`.
   - **Permission check (`$51640..$51656`):**
     - **`$51640`**: `tst.b $6616.l; bmi $51658` — if **`RED TAPE` (slot `126` / `$7E`)** is held (`$641E + 4 * $7E = $6616` bit 7 set), **bypasses both `flag $0B` and `flag $0C`** and jumps straight to construction (`$51658`).
     - **`$51648`**: `btst.b #3, $7272.w; beq $515F0` — requires **`flag $0B`** (registered `LAND DEED`), else `$515F0` clears `$6EDE` and displays system message **`$17`** (`YOU DON'T HAVE REGISTERED TITLE TO THIS SITE`).
     - **`$51650`**: `btst.b #4, $7272.w; beq $515E6` — requires **`flag $0C`** (`10M` Planning Permission), else `$515E6` clears `$6EDE` and displays system message **`$18`** (`YOU DON'T HAVE PLANNING PERMISSION`).
3. **50-pass build & workspace rebuild (`$51658..$516AC`):**
   - Sets **`$6EDE ← $FFCE` (`-50`)** and displays system message **`$19`** (`DANGER!   BUILDERS AT WORK   STAND WELL BACK`).
   - Each main-loop pass increments `$6EDE` (`$51664`). When `$6EDE` reaches `0`:
     1. Shifts `$57DA` left by `6` bytes (`30` words = `60` bytes, `$5166A..$5167A`), deleting entry 0 (`08 32 00 00 00 00`) while preserving any later damage entries (such as blown-up `DION NORTH` mine sites).
     2. Clears slot `213`'s `assocB` (`$6B70 ← 0`) and `assocA` group byte (`$6771 ← 0`), consuming `INSTANT PRISON`.
     3. Writes screen flash `$AAAA` to `$53020`.
     4. Calls `$4F0F2` (workspace builder → `ws[$32] = $1088`: key `16` = `DOOR KEY H` slot `37`, structure `slot 136 → 132`, `structure-018dda`, `scale = [6, 3]`), `$55E48`, `$53C2A`, and if `$7122 == 1` calls `$5B2D2`.

**Constructed `8:$32` layout (`slot 136 → 132`, `structure-018dda`, `scale = [6, 3]`, `origin = [84965174, 173767504]`):**
- **Region `1`** (`0-based reg[0]`, `flags = $8000` indoor): `x ∈ [-1080, +1080], z ∈ [-840, +840]` — **the prison cell** where the player drops `PCB SEATED` (`$DA`).
- **Region `2`** (`0-based reg[1]`, `flags = $83FC`): doorway with `att[0]` (`key = $F0` → placement `key = 16` → **`DOOR KEY H` slot `37`**).
- **Region `3`** (`0-based reg[2]`, `flags = $D000` exterior): `x ∈ [-1200, +1200], z ∈ [+900, +4500]` — exterior frontage firing Location Trigger **Script `$78`**.

---

## 3. Script `$78` (`120`, `$75FA1`) and the authority check (`flag $18`)

### Opcode `$29` (`if_6B84`, `$52FE0..$52FF1`)

```m68k
$52FE0: cmpi.l #$44010032, $6b84.l  ; slot $DA (218, PCB SEATED) assocB: body=$44 (LOGOS), reg=$01, flr=$00, cell=$32
$52FEA: beq.w  $52b9a               ; condition true
$52FEE: bne.w  $52b96               ; condition false (toggles invert bit 7)
```

### Complete decoded flow of Script `$78` (`$75FA1..$76024`, `avail = $E0`)

| Address | Opcode / Action | Exact ROM text / effect | Verification |
| --- | --- | --- | --- |
| `$75FA1` | `$A9` (`if_6B84` inverted) → `$701DD` | If `$6B84 != $44010032` (Bil not dropped inside `LOGOS 8:$32` Floor `0` Region `1`): silent return (`clear_flag $06; return`). | Static ROM |
| `$75FA4..$75FA6` | **`set_flag $16`**; `clear_flag $0D` | **Sets Universal Game Won (`flag $16`) BEFORE testing `flag $18`!** (Original ST ROM quirk: stays `1` even on the `LAWYERS FREE BIL` branch.) | **Live Hatari** (both runs) |
| `$75FA8` | `$92` (`if_flag $18` inverted) → `$75FDE` | Tests **`flag $18`** (Exchequer deputisation from Script `$9F`). If `0`, branches to `$75FDE` (`LAWYERS FREE BIL`). | **Live Hatari** (both runs) |
| `$75FAC..$75FD5` | **Win branch (`flag $18 == 1`)**: `packed_text` × 2 | `NEWSFLASH - P C BIL DISCREDITED` / `IMPRISONED FOR MASSIVE TAX SWINDLE`. | **Live Hatari** (`tax-swindle-win-3vto1uu1`) |
| `$75FD6..$75FDB` | **`set_flag $13`**; **`$20 object_bit $DA $84`**; `jump $75F32` | Sets *Tax Swindle* win flag `flag $13`, sets fixed bit 4 (`$10`) on `PCB SEATED` slot `218` (`$04 → $14`, un-takeable), and enters the shared newsflash continuation at `$75F32` (skipping `$75F0A`'s `P C BIL FLEES` line because Bil is imprisoned!). | **Live Hatari** (`tax-swindle-win-3vto1uu1`) |
| `$75F32..$75F9E` | **Shared epilogue (`$75F32`)** | Disables scripts `$05`/`$06`, prints `NEWSFLASH CONTINUES:`, then branches on `flag $0A`: Hero branch (`flag $0A == 0`: `MERCENARY DECLARED STATE HERO` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`, confirmed live) or Candidate-default branch (`flag $0A == 1`: `] WINS ELECTION ON BIL'S DEFAULT`, `clear_flag $0A`, `set_flag $09`, Margaret's congratulations at `$75C53`, static ROM). Normal play continues (`dead = 0`). | **Live Hatari** (Hero branch) / Static ROM (Candidate branch) |
| `$75FDE..$75FE5` | **Failure branch (`flag $18 == 0`)**: `timed_script $0BB8 $62A2`; `jump $766BF` | Returns immediately with no text, leaving **`flag $16 = 1`** and `flag $13 = 0`, and schedules `$6FD44 + $62A2 = $75FE6` after **`3,000` VBL ticks** (`$0BB8`). | **Live Hatari** (`tax-swindle-no-authority-belpvjtp`) |
| `$75FE6..$76024` | **Failure continuation (`$75FE6`)** | Disables `$05`/`$06`, prints `NEWSFLASH - LAWYERS FREE BIL` / `MERCENARY CONDEMNED FOR HAVING NO AUTHORITY`, applies **`adjust_6EAA $88` (`-12%`)**, runs **`$28 model_swap_b`** (slot `97` → `$3D6A` `BIL'S CHAIR`, slot `218` → `$0308` `NULL`), and if `flag $0A == 1` jumps to `$754C9` (`POLL UPDATE: P C BIL ^0% - ] [%`). **`flag $16` remains `1`**, `flag $13` remains `0`, and `$6B84` remains `$44010032`. | **Live Hatari** (`tax-swindle-no-authority-belpvjtp`) |

---

## 4. Unoffered Body required: `LOGOS` (`body-17`, offset `$44`, group `8`)

Exhaustive audit of `research/mercenary-iii-st/tourcraft-promotion-manifest.json` confirms every Body in the *Discredit / Tax Swindle* chain **except `LOGOS`** is already admitted (`ERIS`, `DION`, `TOLOSA`, `CLOTHO`). `LOGOS` is a single-island Body (`LOGOS CITY`, group `8`):

### `LOGOS` Body-landing parameters (from `m3lab.body_records.compare_body_records(0x44, start.ram, damocles-first-world.ram)`)

| Field | Mercenary III ROM address | Mercenary III value | Same as Damocles? |
| --- | :---: | :---: | :---: |
| `centreX` | `$05394` | `$FFF41920` (`-780,000`) | No (`$FFF6D840`) |
| `centreY` | `$0571E` | `$00000000` (`0`) | Yes |
| `centreZ` | `$05414` | `$000B71B0` (`+750,000`) | No (`$000DBBA0`) |
| `extent` | `$05494` | `$00121388` (`1,184,648`) | Yes |
| `colour` | `$05516` | `$00000444` | Yes |
| `rotationRate` | `$07B2E` | `$000000B3` (`179`) | Yes |
| `selectedLong` (sky draw list) | `$0786E` | `$0000790E` (260 bytes via `sky_list_bytes(ram, 0x44)`) | Offset differs |
| `skyNight` / `skyDay` | `$07BAE` / `$07BB0` | `$0001` / `$0567` | Yes |
| `environment` | `$07C2E` | `$0017140B` | Yes |
| Island list (`1` island) | `$6324E` | `LOGOS CITY`: `group = 8`, `origin = [1294, 2648]`, `outline = $00BC`, `landColour = $0444` | Yes |

### `LOGOS` key structures, services, and encounters (group `8`)

- **Key structures (`group-08.ram` & `group-08-constructed.ram`):**
  - `8:$06` (`06-00`): `LOGOS SPACEPORT` (`slot 224 → 74`, `$131D8`, `key = 0`, Floor `0`), `BLACK BEACON` (`slot 164`) on surface.
  - `8:$24` (`04-02`): `D.H.S.S. HOUSE` (`slot 267 → 65`, `$11F60`, `key = 0`, Floors `0..4`), **`TRANSPORTER a` (`slot 69` / `$45`)** on Floor `4` (allows instant travel to/from `LOGOS` once discovered, as well as manual Body landing).
  - `8:$32` (`02-03`): `BUILDING SITE` → constructed **`INSTANT PRISON`** (`slot 136 → 132`, `$18DDA`, `scale = [6, 3]`, `origin = [30518, 31568]`, `key = 16` → `DOOR KEY H` slot `37`, Floor `0`).
  - `8:$38` (`08-03`): `C ROOKE ESTATES` (`slot 230 → 82`, `$13D42`, keyless doors, Floor `0`), **`LAND DEED` (`slot 138` / `$8A`)**.
  - `8:$52` (`02-05`): `B.I.C.C. OF GAEA` (`slot 200 → 28`, `$0E542`, `key = 0`, Floors `0..2`), Floor `2` Location Trigger **Script `$96` (`150`, `$A0`)** (`10M` loan / `15M` debt collection, `flag $1E`/`$07`).
- **Island services (`m3lab.tourcraft_export.island_services`):** `0` buses, `1` taxi (`slot 16`, `$42040`, 32-point loop covering `06-00`, `08-03`, `02-03`, `02-05`, `04-02`), `1` passenger (`slot 13` at `8:$06` `LOGOS SPACEPORT`, `$51B4E`).
- **Surface encounter (`Script $8A`, `8:$32` `region = $FF`):** requests `$6FF48 ← $FFCF` (`not.w = $30 = 48` → `$6E50 + 48 = $6E80`): passive pair `(count = 2, type = $01)` followed by hostile pair `(count = 3, type = $FE)` (`ATTACK SHIP` slots `56..57`).

---

## 5. Live Hatari probe results (`almere`)

Five live runs were executed on `almere` via `restricted/mercenary-iii-1189/tax-swindle-probe.py` and synced to `restricted/mercenary-iii-1189/runs/` in the main checkout:

| Run directory | Setup | Key live observations |
| --- | --- | --- |
| `exchequer-deputise-rx6ilp3y` | `ERIS` · `EXCHEQUER DISTRICT A` (`18:$11`), Floor `4`, Region `1`, carrying `P C BIL REPORT` (`$BC`), `cash = 10M`, `flag $18 = 0`, `flag $20 = 0` | `v6900..v8600`: Script `$9F` prints `WELCOME MERCENARY - DO COME IN` → `WE KNOW THAT YOU HAVE MR HOOVERS PORTFOLIO` → `AND WE KNOW OF THE CONTENTS ON P C BIL` → `WHILST WE HAVE ALL POWER UNDER THE LAW` → `WE HAVE NO ONE COMPETENT TO ENFORCE IT` → `GIVEN YOUR REPUTATION - I HEREBY DEPUTISE YOU:` → `TO ACT FOR US IN ANY WAY YOU CHOOSE!`. `v9000`: **`f18_deputy: false → true`**. `v9400`: falls through to `JUST THE 6 MILLION ISN'T IT`. |
| `instant-prison-construct-94vh68fs` | `LOGOS` `8:$32` surface, carrying `INSTANT PRISON` (`$D5`) + `RED TAPE` (`$7E`), `flag $0B = $0C = 0`; dropped outside `Z_lo` window (`> $7DA8`) | `v6660`: `prison213AssocB: $78010010 → $44000032`, `prisonTimer = 0`, `damage0` stays `083200000000`, **`YOU DON'T HAVE REGISTERED TITLE TO THIS SITE`** (confirming coordinate-window failure branches to `$515F0` message `$17`). |
| `instant-prison-construct-w__20uv6` | `LOGOS` `8:$32` surface, carrying `INSTANT PRISON` (`$D5`) + `RED TAPE` (`$7E`), `flag $0B = $0C = 0`; walked `-Z` into `($757E..$77FE, $7B28..$7DA8)` and pressed Drop (`$50`) | `v6560`: `damage0 = 083200000000`, `ws32Slot = $0000`, `f0B = false`, `f0C = false`. `v6660..v6800`: **`prisonTimer: -43 → -33 → -21`**, `prison213AssocB = $44000032`, **`DANGER!   BUILDERS AT WORK   STAND WELL BACK`** (confirming `RED TAPE` bypasses both `flag $0B` and `flag $0C`). `v7000`: **`prisonTimer = 0`**, **`damage0: 083200000000 → 000000000000`**, **`ws32Slot: $0000 → $1088`** (`slot 136`, `key = 16`), **`prison213AssocB: $44000032 → $00000000`** (`INSTANT PRISON` consumed). |
| `tax-swindle-win-3vto1uu1` | Poked setup: `clear_logos_damage_pokes` zeroes `$57DA` entry 0 (`ws32Slot = $1088`), `place_bil_in_prison_pokes` writes `$6B84 = $44010032` and Bil's (`218`) position directly (`state = $04`), `idle_script_pokes` sets `flag $0D` (`$7270` bit 13), **`flag $18 = 1`**, `flag $13 = 0`, `flag $16 = 0`, `flag $0A = 0`; player at Region `3` | `v6560`: Script `$78` fires immediately, **`f16_won: false → true`**, `scriptPC = $75FAC`. `v6680..v6850`: `NEWSFLASH - P C BIL DISCREDITED` → `IMPRISONED FOR MASSIVE TAX SWINDLE`. `v7050`: **`f13_swindle: false → true`**, **`bil218State: $04 → $14`** (`object_bit $DA $84`), jumps to `$75F32`. `v7300..v7900`: `MERCENARY DECLARED STATE HERO` → `MERCENARY WINS FREEDOM OF GAMMA SYSTEM`. `v8600`: idle, `dead = 0`. |
| `tax-swindle-no-authority-belpvjtp` | Same poked setup as above (`clear_logos_damage_pokes`, `place_bil_in_prison_pokes`, `idle_script_pokes`) with **`flag $18 = 0`** (not deputised), `flag $0A = 1`, `poll = $50/$50` | `v6560`: Script `$78` fires, **`f16_won: false → true`** (confirming ROM quirk at `$75FA4`), `f13_swindle = false`, `scriptPC = $75FDE`. `v6700..v9500`: timed continuation `$62A2` (`$75FE6`) counts down `2863 → 65`. `v9750..v10300`: `NEWSFLASH - LAWYERS FREE BIL` → `MERCENARY CONDEMNED FOR HAVING NO AUTHORITY`, **`poll: $50/$50 → $38/$62`** (`-12%`), **`models[97]: $0308 → $3D6A`**, **`models[218]: $8514 → $0308`**, `POLL UPDATE: P C BIL 62% - MERCENARY 38%`. `v10600..v10900`: **`f16_won` remains `true`**, `f13_swindle = false`, `bil218State = $04`. |

*Probe scope note:* `idle_script_pokes` forces `flag $0D` (`$7270` bit 13, the normal-play/not-in-newsflash flag that Script `$78` clears at `$75FA6` and `$766BF` restores) so the script machine starts idle after teleporting. Because `tax-swindle-win-3vto1uu1` and `tax-swindle-no-authority-belpvjtp` poke `$6B84 = $44010032` and `$57DA` entry 0 directly, those two runs confirm Script `$78`'s branch logic, flags, continuations, and model swaps; the following links in the chain are verified from **static ROM disassembly only**: the game recording Region `1` when `PCB SEATED` (`218`) is dropped inside `8:$32`, the `P C BIL HQ` carry-out (keys `31`/`32` and Script `$73`), `DOOR KEY H` (`37`) unlocking `8:$32`, and the legal Deed (`flag $0B`) + Permission (`flag $0C`) build route with its `$18` refusal.

---

## 6. Gap analysis & implementation checklist for `#1190`

### What `/dion` already implements

- **Bodies & buildings already admitted:** `ERIS` (`18:$11` `EXCHEQUER DISTRICT A`, `18:$BE` `INSTANT ARCHITECTS`, `20:$66` `GUM STORE DRAPERY`), `DION` (`2:$EF` `LAND REGISTRY`, `28:$15` `ARTHUR'S COTTAGE`, `28:$44` `BIL'S MOTHERS`), `TOLOSA` (`23:$12` `P C BIL HQ BUILDING`), `CLOTHO` (`50:$01` `BIL INDUSTRIES`).
- **Scripts already exported in `payload/dion/tourcraft/presentation/programmes.json`:** `$71` (`113`), `$72` (`114`), `$73` (`115`), `$9E` (`158`), `$9F` (`159`), and shared epilogue `$75F32..$75F9E`.
- **Runtime mechanics already wired:** `dionDoorKey` (`frame.ts:397`, `tourcraftFrame.ts:226`) already resolves `keyBase + (low & 0x0F)` for `P C BIL HQ` Floor `10` (`att[1]` → key `31`, `att[2]` → key `32`) and `LOGOS` `8:$32` (`att[0]` → key `37`); `tourcraftNarrative.ts:407-419` and `tourcraftSession.ts:2757,3424` already implement `$20 object_bit` (including setting fixed bit 4 on slot `218`) and `$28 model_swap_b`; `tourcraftSession.ts` already carries `structureDamage` seeded with entry 0 (`group: 8, cell: 0x32`).

### Export checklist for `#1190` (`m3lab/tourcraft_export.py` → `payload/dion/tourcraft/`)

- [ ] **Admit `LOGOS` (`body-17`, offset `$44`, group `8`) whole** per [`docs/agents/dion.md`](../agents/dion.md#admit-a-body):
  - Add `body-17` (`LOGOS`, group `8`, census pin `group-08.ram` + constructed `8:$32` placement from `group-08-constructed.ram` so `8:$32` builds cleanly when entry 0 is removed from `structureDamage`) to `research/mercenary-iii-st/tourcraft-promotion-manifest.json` `bodyAdmissions`.
  - Ensure `structure-018dda` variant **`scale=6,3`** (for `8:$32` `slot 136 → 132`) and `detail-02...` (detail `5`) are exported alongside `LOGOS`'s other group-8 structures, `island_services` (`slot 16` taxi, `slot 13` passenger), and `LOGOS` sky draw list (`$790E`).
  - Exporting group `8`'s Location Triggers automatically admits **Scripts `$78` (`120`), `$8A` (`138`), and `$96` (`150`)** into `presentation/programmes.json` (`entries`, `scripts`, `availability`, `locationTriggers`).
- [ ] **Export encounter programme `$CF` (`$6E80/$6E82`):** add programme `48` (`$CF`, passive `count=2, type=$01`, hostile `count=3, type=$FE`) to `ADMITTED_ENCOUNTER_PROGRAMMES` in `m3lab/tourcraft_export.py` so `Script $8A` on `LOGOS` `8:$32` spawns Bil's forces authentically.
- [ ] **Update `tourcraftContent.ts` & repin identity:** add `body-17` (`LOGOS`) to `BODY_GROUPS`, `CAPTURES`, `readSystem` sky draw-list names (`$790E`), and `ARRIVALS` in `tourcraftSession.ts`; update `test_tourcraft_export.py` and `dion-tourcraft-content.test.ts` counts; run `bun run dion:identity --ref HEAD --write` and review affected taxi audits.

### Runtime & test checklist for `#1190` (`web/src/dion/`, `web/test/`)

- [ ] **Implement `INSTANT PRISON` (`$D5` / slot `213`) construction (`$515DC..$516AC`):**
  - Replace the stub at `web/src/dion/carry.ts:371` (`slot 213 drop flag $6EDE`) with a mutable `instantPrisonTimer` (`$6EDE`, persisted in `tourcraftState.ts` / `tourcraftSave.ts` / `tourcraftRestore.ts`).
  - Inspect and bump `TOURCRAFT_SAVE_SCHEMA_VERSION` per [`docs/agents/dion.md`](../agents/dion.md) when adding `instantPrisonTimer` to the Save/Resume snapshot.
  - On main-loop pass while `instantPrisonTimer > 0`: validate `group === 8`, `cell === 0x32`, `slot 213 Y === 0`, `(X & 0xFFFF) ∈ (0x757E, 0x77FE]`, `(Z & 0xFFFF) ∈ (0x7B28, 0x7DA8]`, and either `held(126)` (`RED TAPE`) or (`flags[0x0B]` and `flags[0x0C]`). On failure show system message `$17` or `$18` and clear timer; on pass set `instantPrisonTimer = -50` and show system message `$19`.
  - When `instantPrisonTimer` increments from `-50` to `0`: remove entry 0 (`8:$32`) from `structureDamage` (shifting remaining entries left), remove slot `213` from the world, trigger `$AAAA` flash, and rebuild the current workspace so `8:$32` appears immediately.
- [ ] **Implement script opcode `$29` (`if_6B84`, `$52FE0`) in `web/src/dion/tourcraftNarrative.ts`:**
  - Evaluate `slot 218`'s `(bodyOffset === 0x44 && association === 1 && floor === 0 && cell === 0x32)` (with standard bit-7 inversion for `$A9`) and wire it through `tourcraftSession.ts`.
  - Note on the `$75FA4` `set_flag $16` ROM quirk: running authentic ROM bytecode reproduces `flag $16 = 1` on both branches of Script `$78`; expose **`taxSwindle` (`flags[19]` / `flag $13`)** and **`deputised` (`flags[24]` / `flag $18`)** (plus `landTitle` `flags[11]`, `planningPermission` `flags[12]`) in `web/src/dion/boot.ts` `canvas.dataset` so harnesses can distinguish a genuine *Tax Swindle* win (`flag $13 = 1, flag $16 = 1`) from `LAWYERS FREE BIL` (`flag $13 = 0, flag $16 = 1`).
- [ ] **Wire encounter programme `$CF` (`$6E80`) in `tourcraftEncounter.ts`:** ensure passive-then-hostile transitions work for `$6E80` (`2` passive `$01` → `3` hostile `$FE`).
- [ ] **Unit & Save/Resume tests (`web/test/`):**
  1. `LOGOS` Body landing, `LOGOS CITY` (`group 8`), `D.H.S.S. HOUSE` (`8:$24`) `TRANSPORTER a` (`69`), `C ROOKE ESTATES` (`8:$38`) `LAND DEED` (`138`), and `Script $8A` encounter `$CF`.
  2. Instant Prison construction (`$6EDE`): refusal without title (`$17`) and without planning permission (`$18`), legal build (`flag $0B` + `flag $0C` via Scripts `$72` + `$71`), `RED TAPE` (`126`) bypass, 50-pass countdown (including Save/Resume mid-countdown), `$57DA` entry 0 removal, and `DOOR KEY H` (`37`) opening `8:$32`.
  3. Exchequer deputisation (`Script $9F` with `P C BIL REPORT` `188` → `flag $18 = 1`) and `P C BIL HQ` (`23:$12` Floor `10`) keys `31` + `32` → Take `PCB SEATED` (`218`, Script `$73`).
  4. Script `$78` end-to-end: silent return when Bil is not in `8:$32` Region `1`; `flag $18 = 0` (`LAWYERS FREE BIL` after `3,000` ticks, `-12%` poll, `model_swap_b`); `flag $18 = 1` (`P C BIL DISCREDITED / IMPRISONED FOR MASSIVE TAX SWINDLE`, `flag $13 = 1`, `flag $16 = 1`, slot `218` fixed bit 4 set, Hero & Candidate-default branches).
- [ ] **Browser e2e / Ending Playthrough (`#1191`):** add `web/playthrough/dion/ending-tax-swindle.playthrough.ts` (and its CI job in `.github/workflows/playthrough.yml`, matching `#1179`'s precedent) verifying the *Discredit / Tax Swindle* ending end-to-end in the browser.
