# Mercenary III: the manual Body Landing on GAEA, its three islands and Explosives 5 and 6

Research for [#1152](https://github.com/odogono/mercenary/issues/1152), part of [#1151](https://github.com/odogono/mercenary/issues/1151), 2026-12-03. It answers:

- what the original does when the Eagle flies from ERIS to GAEA (Body offset 32, `body-08`, centre `[-360000, 0, 240000]`) under manual flight, clearing moons CRONUS (`[-358400, 0, 236800]`) and CYCLOPES (`[-364800, 0, 243200]`);
- how GAEA's spin rate (`690` a tick) interacts with [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence;
- what GAEA's Body Entry, sky draw list (`$78CF`), and all three island workspaces (`UR CITY` group 7, `VULCAN ISLAND` group 14, `CHALDEA METROPOLIS` group 15), their services and their Location Trigger tables need for the export to admit GAEA whole;
- what happens at `PYROTECH SUPPLIES 1` (`15:B3`, `03-11`, `structure-019610`) and `PYROTECH SUPPLIES 2` (`15:3B`, `11-03`, `structure-019610`) when entering their keyless ground doors and Taking `EXPLOSIVE` 78 (`$4E`) and `EXPLOSIVE` 79 (`$4F`).

It continues [#1065's ERIS landing](mercenary-iii-eris-body-landing.md), [#1084's VESTA landing](mercenary-iii-vesta-body-landing.md), [#1110's DAMOCLES landing](mercenary-iii-damocles-body-landing.md) and [#1134's CLOTHO landing](mercenary-iii-clotho-body-landing.md) with the same probe and method. Each fact is stated against Damocles's GAEA ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, notes and the probe stay Restricted Material under `restricted/mercenary-iii-1152/`. The tracked [ledger](../../research/mercenary-iii-st/gaea-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers. [Its observer](../../research/mercenary-iii-st/scripts/gaea-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **The route.** Continuing from #1065's ERIS landing (frame 1,043), 13 frame-keyed inputs (47 from a cold boot) leave ERIS, cross ~766k units and land the Eagle on GAEA at frame 1,765. One repeat replay matches the evidence run in every game byte of `$1000..$7FEFF` (bar two known scratch bytes); the other differs in a single IKBD clock byte (`$6F2B`) and lands on the exact same tick and cell ([below](#reproduction)).
- **The crossing clears CRONUS and CYCLOPES.** Leaving ERIS arms the 50-scan arrival hold (frames 1,066–1,115), no encounter is requested across the crossing, and the nearest-Body scanner locks onto GAEA (32) from frame 1,567 ([below](#on-the-crossing)).
- **The landing is ERIS's mechanism, with an expected `116`-cell cadence shift.** GAEA turns `690` a tick (`$02B2`, accumulator `$577A`), stepping `R` once every 94.98 ticks (4 cells of X a step). Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence, Dion is expected to reach `$5A15E` `2,796` ticks ahead of the original, moving the landing `116` cells west (`$6F4` against `$768`; Z unchanged) — to be verified in #1154 and #1155 once #1153 admits GAEA ([below](#the-spin-and-dions-cadence)).
- **Body Entry and sky.** Body Entry copies the 32-bit pointer `$000078CF` from `$782A + 32` (`$784A`) into `$6FAA`, naming `[0, 116, 36, 40]` — DIALIS, DAMOCLES, CRONUS and CYCLOPES — matching Damocles's `$00008141` (relocated by `$872`). Environment is `(255, 26, 26, 16)`, sea/body colour `$0030`, sky night/day `$0110`/`$0350` (`272`/`848`), island land colours `$0040` (`UR CITY`), `$0322` (`VULCAN ISLAND`) and `$0420` (`CHALDEA METROPOLIS`), terminator `$0160` (`352`, differing from Damocles's `$0246` / `582` because GAEA's centre moved), and Body Entry writes no encounter request ([below](#body-entry-and-sky)).
- **Three workspaces, services and Location Triggers.** `UR CITY` (group 7: 22 placements, 1 passenger row, 0 buses/taxis), `VULCAN ISLAND` (group 14: 1 placement, 0 services), and `CHALDEA METROPOLIS` (group 15: 112 placements, 4 passenger rows, 10 taxis, 0 buses) all match their built `$4CF0` census workspaces with zero mismatches. Together they carry 7 Location Trigger rows referencing 3 scripts: non-hostile scripts `132` (`$84`, `C ROOKE AGENCIES`) and `151` (`$97`, `BANK OF GAEA HQ`) introduce **no new VM opcodes** beyond #1131 (#1148) and export automatically by rule; script `137` (`$89`, present in all three groups) executes `$2A $D3` (hostile encounter programme `44` / `$FFD3`) and is gated out automatically by #1131's rule ([below](#three-workspaces-services-and-location-triggers)).
- **`PYROTECH SUPPLIES 1` (`15:B3`, `03-11`) & `2` (`15:3B`, `11-03`) and `EXPLOSIVE`s 78 & 79.** Both buildings use keyless `structure-019610` (`$19610`, 1,219 bytes identical to Damocles's `$1CAA4`, scales `[4, 3]` and `[-4, -3]`), and both `EXPLOSIVE` 78 (`$4E`) and `EXPLOSIVE` 79 (`$4F`) have `association: 1` (free Take, not a Trading Post Purchase), `state: $05`, and no match in `$555EE`. Walking north through `PYROTECH SUPPLIES 1`'s keyless ground door (attachment `$250` = 592) with no keys held and Taking `EXPLOSIVE` 78 live confirm free Take (`$85`, VOID, Carried Stack, cash `$72DE` unchanged, no pickup script) ([below](#pyrotech-supplies-1-and-2-and-explosives-78-and-79)).

## Baseline and method

As [#1084](mercenary-iii-vesta-body-landing.md#baseline-and-method), [#1110](mercenary-iii-damocles-body-landing.md#baseline-and-method) and [#1134](mercenary-iii-clotho-body-landing.md#baseline-and-method): the same program, TOS and Hatari 2.6.1 Homebrew build (the #835 deviation), and every route input written to the key mailbox `$56726` or stick copy `$7056` at the main-loop top `$5A41A` of a numbered game frame `$7180` via `m3lab.route`.

The route was planned in two steps, as #1084's and #1134's routes were:

1. **Planned in Dion.** Dion replays #1065's ERIS route frame for frame ([#1076](https://github.com/odogono/mercenary/issues/1076)), so the ERIS-to-GAEA leg was planned closed-loop in Dion's `TourcraftSession` up to GAEA's capture sphere (`nearest = 32`, range high word `<= 9`).
2. **Confirmed in the original.** The resulting 47-input route was run open-loop from a cold boot in the original under Hatari. The original reached the exact System landing entry `(-359756, 665, 240735)` at frame 1,765 on the first try with no correction.

The `EXPLOSIVE` 78 Take and `PYROTECH SUPPLIES 1` door walk-in use VBL-timed inputs, as #1084's, #1110's and #1134's surface runs did. The player is stood at `EXPLOSIVE` 78 through `m3lab.interior_scenes.destination_commands(78, 0)` and outside `PYROTECH SUPPLIES 1`'s south doorway through `m3lab.scene.pose_pokes(32, ...)`; Take (`$48`) and forward walk (`stick 1`) are ordinary inputs.

## The route

From #1065's landing on ERIS (frame 1,043, aboard and flying low), the [ledger's](../../research/mercenary-iii-st/gaea-body-landing-evidence.json) `route` continues with 13 inputs:

| Frames | Input | Effect |
| ---: | --- | --- |
| 1,044; 1,070 | Escape (`$01`); Space (`$39`) | Leaves ERIS for space at frame 1,066 (arrival hold 50); brakes to a stop at `(238082, 63, 718905)`, yaw 683 (same departure as #1084 and #1134) |
| 1,078–1,109 | stick right (`8`) | Turns onto GAEA's bearing (yaw 683 → 151 against ideal 146) |
| 1,164; 1,335 | throttle 0 (`$0B`); Space (`$39`) | Main crossing: reaches `(-348118, -2185, 281341)`, 43,070 units north-east of GAEA, with −2,185 units of height drift |
| 1,345–1,352 | stick left (`4`) | Re-aims onto GAEA (yaw 151 → 45 against ideal 46) |
| 1,407–1,437 | throttle 7 (`$08`) + stick back (`2`); release + Space (`$39`) | Climbs while closing to `(-350921, -51, 271560)`, recovering height drift |
| 1,447 | throttle 7 (`$08`) | Final approach (yaw 45) straight into GAEA's capture sphere; Body Landing at frame 1,765 |

Because GAEA `(-360000, 0, 240000)` is orbited by CRONUS `(-358400, 0, 236800)` to its south-east and CYCLOPES `(-364800, 0, 243200)` to its north-west, approaching from ERIS `(240000, 0, 720000)` comes in from the north-east perpendicular to the moon line and stays clear of both moons' capture spheres.

## The manual Body Landing

The evidence run (`runs/g-land-evidence`) replays the route with read-only breakpoints at #1065's six landing sites:

| Site | What the capture shows |
| --- | --- |
| `$5A15E` landing entry | Selector 2, Body `$FFFF`, nearest `32` (`$20`, GAEA); System `(-359756, 665, 240735)` (1,021.3 units from centre); range float `$00091FE4`; GAEA rotation `$577A = $005A5DDE`; playback 0; arrival hold 0; tick 8,583 |
| `$4EF3C` rotation guard | `d0 = 564`, the longitude `$5A178` stores; `$70A2 = 0`, so the subtraction runs |
| `$5A178` after the point | Longitude `564`, latitude `96` |
| `$5A246` after Body Entry | Body `32`, selector `0`, group `7` (`UR CITY`); space position reset to GAEA's centre `(-360000, 64, 240000)` |
| Frame 1,765 loop top | Aboard, Body `32`, eye X `$07680000`, Y `$01800000`, Z `$0B000000`; KEY181 still held (`$84`) |

**The range.** GAEA's size word is 17 (`$00111900`, nominal radius 204,800), so the arrival guard (`$53F3C..$53F70`) requires the range float's high word to be strictly below `17 - 7 = 10`, i.e. 9 or less (~1,024 units from centre). At frame 1,764 the range float is `$000A107C` (high word 10, refused); at frame 1,765 it reaches `$00091FE4` (high word 9) and arms arrival.

**The point.** `R` is the high word of GAEA's accumulator `$577A`, `$5A = 90`:

- `X cell = 4 · (564 - 90) mod 4096 = 1,896 = $768`;
- `Z cell = 8 · (96 - 256) mod 4096 = 2,816 = $B00`.

Both match the capture (`$07680000`, `$0B000000`), and `Y = $01800000`. This is ERIS's formula ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)). Body Entry binds `UR CITY` (group 7, origin `512, 1792`) as the initial workspace; `CHALDEA METROPOLIS` (group 15, origin `256, 768`) lies across GAEA's surface.

**The first frames.** The 50-scan arrival hold set on leaving ERIS has long expired (`0` throughout `1,725..1,764`). From frame 1,765 onward the Eagle flies on at yaw `1069` (`45 mod 1024`), speed rising from `$000318F0` to `$000F18FC`, descending slowly with `contact = 0` through frame 2,065 (300 frames after landing, ledger `landing.surfaceTrace`).

## On the crossing

The entire ERIS-to-GAEA crossing was traced at every main-loop top from frame 1,040 to 1,767 (`runs/g-cross`; ledger `crossing`), with full RAM captures every 100 frames (`f1100..f1700`):

- **The hold.** Leaving ERIS sets the arrival hold `$71A2` to 50 at frame 1,066. It counts down once per scan and is last non-zero at frame 1,115 (50 scans). No arrival is armed while it runs or after, until GAEA.
- **The scan.** The nearest Body moves from ERIS (44) through VESTA (56, frame 1,067), LUCAN (64, frame 1,181), GAEA (32, frame 1,286) and CYCLOPES (40, frames 1,328 through 1,566 — 239 of the 722 flown frames, clearing the moon throughout) while slowing north-east of the cluster, before locking onto GAEA (32) from frame 1,567 to the landing at frame 1,765. CRONUS (36) is never selected as nearest, and CYCLOPES stays well outside its capture radius.
- **No encounter.** Across all 7 full-RAM samples (`f1100..f1700`), encounter request `$6FF48 = $0000`, encounter bits `$7271 = $00`, and playback `$70A2 = 0`.

## The spin and Dion's cadence

GAEA's rotation rate at `$7B0A` (`$7AEA + 32`) is `690` (`$000002B2`) a tick — much slower than CLOTHO's `5,546` and VESTA's `12,662`, and faster than ERIS's `321` and DAMOCLES's `186`. Live captures confirm it: between `f1764` (tick 8,578, `$577A = $005A5064`) and `f1765` (tick 8,583, `$577A = $005A5DDE`), the accumulator advances by `3,450 = 5 × 690` exactly.

Because `R` is the high word of `$577A`, `R` increments once every `65,536 / 690 = 94.98` ticks, and each step moves the landing 4 cells of X — an average shift of **`0.0421` cells per tick** (~1 cell per 23.74 ticks).

**Expected shift in Dion (#1154, #1155).** At this head, `TourcraftSession` cancels arrivals for Bodies without promoted content, and GAEA is still waiting on #1153; the GAEA landing test and playthrough are follow-up work in #1154 and #1155. Assuming `TourcraftSession` replays the 47-input route frame for frame to GAEA's capture sphere — as it already does to ERIS, VESTA, DAMOCLES and CLOTHO — it will reach frame 1,765 at System position `(-359756, 665, 240735)` and range `$00091FE4`. Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence (11 ticks a frame on foot, 4 flown):

- From ERIS landing (frame 1,043, tick 6,012) to GAEA landing entry (frame 1,765, tick 8,583), the original ran `2,571` ticks across 722 flown frames (averaging `3.56` ticks/frame). Counting from source tick 29, the original has elapsed `8,554` ticks.
- Dion will reach frame 1,765 at tick `11,350` (`8,462` at ERIS landing + `722 × 4 = 2,888`), **`2,796` ticks ahead** of the original.
- Seeded from the original's opening GAEA phase (`$00004E2A` = `20,010` in `tourcraft-snapshot-owner-seeds.json`, body index 8), Dion's GAEA accumulator at tick `11,350` will be `$0077CDF6` (`R = $77 = 119`) against the original's `$005A5DDE` (`R = $5A = 90`) — a difference of `1,929,240 = 2,796 × 690` (`29` steps of `R`) coming entirely from ADR 0058's cadence.
- With the same longitude (`564`), Dion is expected to land at X cell `4 · (564 - 119) mod 4096 = 1,780 = $6F4` against the original's `1,896 = $768`: **`116` cells west** (`$740000`), with Z (`2,816 = $B00`) unchanged.

As on ERIS (`48` cells), VESTA (`1,676` cells), DAMOCLES (`64` cells) and CLOTHO (`1,036` cells), ADR 0058's fixed cadence stands: once #1153 promotes GAEA, #1154's landing test is expected to assert this `116`-cell (`$740000`) cadence shift against the recorded route, and #1155's playthrough will fly to `CHALDEA METROPOLIS` from wherever Dion lands.

## Body Entry and sky

From the `$5A246` capture, verified against Mercenary III's opening image (`restricted/mercenary-iii-708/presentation/exact2/start.ram`) and Damocles's first world (`restricted/mercenary-iii-1006/damocles-first-world.ram`) via `m3lab.body_records.compare_body_records` (ledger `bodyRecord`):

| Field | Mercenary III (live `$5A246` / table) | Damocles (`$5F60..` / `$80BC..`) | Diff |
| --- | --- | --- | --- |
| Centre | `(-360000, 0, 240000)` | `(180000, 0, 390000)` | **Differs.** GAEA's cluster sits in the north-west quadrant here vs north-east in Damocles |
| Extent (encoded radius) | `$00111900` (size 17, nominal 204,800) | `$00111900` | Same |
| Sea / Body colour (`$7326`) | `$0030` (48) | `$0030` | Same |
| Land colours (3 islands) | `$0040` (`UR CITY`, live `$70B0`), `$0322` (`VULCAN ISLAND`), `$0420` (`CHALDEA METROPOLIS`) | `$0040`, `$0322`, `$0420` | Same |
| Rotation rate (`$7B0A`) | `690` (`$000002B2`) | `690` (`$000002B2`) | Same (1,900 s day / 94,979.7 ticks a turn) |
| Sky draw-list pointer (`$6FAA` ← `$784A`) | `$000078CF` → `[0, 116, 36, 40]` (`$FF`-terminated) | `$00008141` → `[0, 116, 36, 40]` | **Relocated by `$872`.** Same 4-Body sky list: DIALIS (0), DAMOCLES (29), CRONUS (9), CYCLOPES (10) |
| Sky night (`$6FD8`) / day (`$6FD6`) | `$0110` (`272`) / `$0350` (`848`) | `$0110` / `$0350` | Same |
| Environment (`$6FDA..$6FDD`) | `(255, 26, 26, 16)` (breathable atmosphere) | `(255, 26, 26, 16)` | Same |
| Island list (`$70AC`) | `$63110`: three 10-byte records (groups `7`, `14`, `15`; combined SHA-256 `3ce5a61d…4f09f230`) | `$63212`: three 10-byte records with identical SHA-256 and decoded fields | Same |
| Terminator (`$7052` / Damocles `$79BE`) | `$0160` (`352`, live `$5A246`) | `$0246` (`582`, [`arrival-poses.json`](../../payload/damocles/arrival-poses.json) `gaea-ur-city-4-2` and `gaea-transporter`) | **Differs.** Both Titles compute the sub-stellar longitude from GAEA's own centre, which differs between Mercenary III and Damocles |

**No encounter on Body Entry.** `$6FF48 = $0000` and `$7271 = $00` at `$5A246`, and `pc-5a208-encounter.ram` is byte-identical to `pc-5a246-after.ram`: GAEA's offset `$20` is not one of the encounter block's four selectors (`$64`, `$68`, `$54`, `$50`).

## Three workspaces, services and Location Triggers

GAEA carries three islands, all pinned by census captures under `restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/` (ledger `workspaces`, full cell-by-cell diff in `restricted/mercenary-iii-1152/notes/gaea-cells-diff.json`, trigger tables in `restricted/mercenary-iii-1152/notes/gaea-location-triggers.json`):

| Island | Group | Origin | Land | Placements (M3 vs Damocles) | Services (`island_services`) | Trigger rows (M3 vs Damocles) |
| --- | ---: | --- | --- | --- | --- | --- |
| `UR CITY` | `7` | `512, 1792` | `$0040` | `22` vs `22` (`18` same, `4` changed) | list `$41AA6`: **1 passenger row**, 0 buses, 0 taxis | `1` (`$219D3..$219D8`) vs `0` (`$2446B`) |
| `VULCAN ISLAND` | `14` | `3072, 256` | `$0322` | `1` vs `1` (`1` same) | list `$41AA6`: **0 services** | `1` (`$21D69..$21D6E`) vs `0` (no table; stream ends at `$2479F`) |
| `CHALDEA METROPOLIS` | `15` | `256, 768` | `$0420` | `112` vs `100` (`45` same, `55` changed, `12` M3-only) | list `$42580`: **4 passenger rows, 10 taxis**, 0 buses | `5` (`$22182..$22197`) vs `1` (`$24B32`: `$86`/reg 3/Flr 1 → script `31`) |

All three static group streams (`$21892..$219D3`, `$21D42..$21D69`, `$21D6E..$22182`) rebuild their census `$4CF0..$50F0` workspaces with zero mismatches (`m3StaticEqualsBuilder: true`).

**Diff against Damocles's GAEA workspaces ([UR City](damocles-gaea-ur-city-workspace.md), [non-Eris workspaces](damocles-non-eris-workspaces.md)):**

- **`UR CITY` (group 7):** Identical area name, header, 15 extent runs and ground selectors; 18 of 22 placements match Damocles verbatim and 4 differ. Place labels differ completely: Mercenary III names 3 (`$10` `HERTZ AIRPORT`, `$39` `STELLAR FACTORS`, `$31` `B. QUEUE LOCKSMITHS`) vs Damocles's 4 (`$17` `HANTZENS NEW HOUSE`, `$25` `INDUSTRIAL CO-OP HSE2`, `$21` `INDUSTRIAL CO-OP HSE1`, `$31` `GUM STORE`).
- **`VULCAN ISLAND` (group 14):** Identical area name, header, 0 extent runs, ground selectors and sole placement (`$88`, slot 46); 0 place labels in both.
- **`CHALDEA METROPOLIS` (group 15):** Identical area name, header and ground selectors, but extent runs differ (`26` vs `34`) and Mercenary III adds 12 placements (`112` vs `100`; `45` identical, `55` changed, `12` M3-only). Mercenary III names 10 places (`$66` `BANK OF GAEA HQ`, `$88` `TRADE COMMISSION`, `$86` `C ROOKE AGENCIES`, `$68` `PEGASUS INSURANCE`, `$70` `VESTA LINK SPACEPORT`, `$07` `DION LINK SPACEPORT`, `$7E` `LOGOS LINK SPACEPORT`, `$E7` `UR INTER- CITY LINK`, `$B3` `PYROTECH SUPPLIES 1`, `$3B` `PYROTECH SUPPLIES 2`) vs Damocles's 5 (`$66` `BANK OF GAEA HQ`, `$14` `MARILLION APARTMENTS`, `$88` `TRADE COMMISSION`, `$65` `MEGA TRADING`, `$86` `ESTATE AGENTS`). Damocles has no taxi or passenger service tables.

**Location Trigger tables and VM opcode check (beyond #1131 / #1148):**

| Group | Table range | Row (`cell`, `region`, `floor`, `script`) | Place | Script summary & #1131 classification |
| ---: | --- | --- | --- | --- |
| `7` | `$219D3..$219D8` | `$39`, `255`, `0`, **`137` (`$89`)** | `STELLAR FACTORS` (exterior) | **Hostile (`$2A $D3`)** — gated by #1131 |
| `14` | `$21D69..$21D6E` | `$88`, `255`, `0`, **`137` (`$89`)** | `VULCAN ISLAND` `$88` (exterior) | **Hostile (`$2A $D3`)** — gated by #1131 |
| `15` | `$22182..$22197` | `$86`, `0`, `0`, **`132` (`$84`)** | `C ROOKE AGENCIES` (G, any indoor) | **Non-hostile** — exports by rule |
| `15` | `$22182..$22197` | `$66`, `7`, `0`, **`151` (`$97`)** | `BANK OF GAEA HQ` (G, region 7) | **Non-hostile** — exports by rule |
| `15` | `$22182..$22197` | `$95`, `$59`, `$77` (`255`, `0`) → **`137` (`$89`)** | Three exterior `CHALDEA` cells | **Hostile (`$2A $D3`)** — gated by #1131 |

Closing all three scripts with `m3lab.tourcraft_export.script_graph`:

- **Script `132` (`$84`, entry `$74429`, opening availability `$80`, 9 instructions):** prints `PLEASE GO TO RECEPTION ON THE NINTH FLOOR` and jumps to `$766BF`. Uses only opcodes `$03, $05, $10, $11, $14, $19, $25` — **no new VM opcodes**, no `$2A`.
- **Script `151` (`$97`, entry `$7417D`, opening availability `$A0`, 74 instructions):** the `BANK OF GAEA HQ` loan/collection dialogue (offers an 8M credit advance on first visit, calls in 5M overdraft / 15M B.I.C.C. debt on return, or schedules `$26 timed_script` `$756AC` `NEWSFLASH - ] GOES BROKE! / BARRED FROM ELECTION UNDER RULE 7` if short). Uses only opcodes `$02, $03, $04, $05, $07, $0B, $0D, $0E, $10, $11, $12, $14, $19, $23, $25, $26` — **all already implemented** in `tourcraftNarrative.ts` / `script.ts`, no new VM opcodes, no `$2A`.
- **Script `137` (`$89`, entry `$76170`, opening availability `$E0`, 16 instructions):** checks flag `$16` (22, Bil barred/fled), then executes **`$2A set_6FF48 $D3`** (writing `$FFD3` — hostile encounter programme `44`), and if flag `$24` is clear prints `NEWSFLASH - EXCEPTIONAL AIR ACTIVITY OVER GAEA`. Because programme `44` is outside `ADMITTED_ENCOUNTER_PROGRAMMES`, `location_trigger_scripts` (#1131 / #1148) gates script `137` out automatically.

## Residents

GAEA holds **22 residents** ([object locations](../dion-object-locations.md)) — 8 in `UR CITY` (group 7), 1 on `VULCAN ISLAND` (group 14) and 13 in `CHALDEA METROPOLIS` (group 15). Damocles places **33 residents** on GAEA (15 in group 7, 13 in group 15, 5 outdoors, [Damocles location ledger](damocles-gamma-system-location-ledger.md)). Readers were swept across all 192 Benson scripts, the Open table (`head.json`), and the pickup-response table (`$555EE`):

| Slot | Name | Place (`group:cell`, Floor) | State (`assoc`) | Readers beyond standard Take/Drop |
| ---: | --- | --- | --- | --- |
| 2 (`$02`) | `DODGE` | `HERTZ AIRPORT` (`7:10`, G, surface) | `$20` (`0`) | Heavy (`$20`); craft keyed by slot 180 |
| 4 (`$04`) | `DART III` | `STELLAR FACTORS` (`7:39`, G, surface) | `$20` (`0`) | Heavy (`$20`); craft keyed by slot 182 |
| 33 (`$21`) | `DOOR KEY A` | `B. QUEUE LOCKSMITHS` (`7:31`, G) | `$05` (`5`) | Door-key predicate |
| 35 (`$23`) | `DOOR KEY A` | `B. QUEUE LOCKSMITHS` (`7:31`, 1) | `$05` (`1`) | Door-key predicate |
| 36 (`$24`) | `DOOR KEY A` | `B. QUEUE LOCKSMITHS` (`7:31`, 1) | `$05` (`1`) | Door-key predicate |
| 38 (`$26`) | `DOOR KEY A` | `B. QUEUE LOCKSMITHS` (`7:31`, G) | `$05` (`1`) | Door-key predicate |
| 60 (`$3C`) | `CHAIR` | `TRADE COMMISSION` (`15:88`, 1) | `$04` (`5`) | generic |
| 70 (`$46`) | `TRANSPORTER a` | `TRADE COMMISSION` (`15:88`, 1) | `$20` (`4`) | **Heavy** (Take requires POWERGLOVE 157); Transporter Ring ([#1055](https://github.com/odogono/mercenary/issues/1055)) |
| 78 (`$4E`) | `EXPLOSIVE` | `PYROTECH SUPPLIES 1` (`15:B3`, G) | `$05` (`1`) | generic free Take ([below](#pyrotech-supplies-1-and-2-and-explosives-78-and-79)) |
| 79 (`$4F`) | `EXPLOSIVE` | `PYROTECH SUPPLIES 2` (`15:3B`, G) | `$05` (`1`) | generic free Take ([below](#pyrotech-supplies-1-and-2-and-explosives-78-and-79)) |
| 90 (`$5A`) | `LAND PROSPECTUS` | `C ROOKE AGENCIES` (`15:86`, 9) | `$05` (`3`) | Open row mode 2, document 16 (already in `head.json`) |
| 91 (`$5B`) | `DOCUMENT IN-TRAY` | `PEGASUS INSURANCE` (`15:68`, 9) | `$04` (`5`) | Open row mode 2, document 18 (already in `head.json`) |
| 92 (`$5C`) | `OPINION POLE` | `TRADE COMMISSION` (`15:88`, 1) | `$04` (`5`) | Open row mode 2, document 46 (already in `head.json`) |
| 121 (`$79`) | `SETTEE` | `C ROOKE AGENCIES` (`15:86`, 9) | `$04` (`4`) | generic |
| 156 (`$9C`) | Unnamed slot | `VULCAN ISLAND` (`14:88`, G, surface) | `$10` (`0`) | Fixed (`$10`) |
| 180 (`$B4`) | `KEY - DODGE` | `HERTZ AIRPORT` (`7:10`, G) | `$04` (`1`) | Craft key for `DODGE` (slot 2) |
| 182 (`$B6`) | `KEY - DART III` | `STELLAR FACTORS` (`7:39`, G) | `$04` (`9`) | Trading Post Purchase (`assoc 9`); craft key for `DART III` (slot 4) |
| 196 (`$C4`) | `EXECUTIVE DESK` | `BANK OF GAEA HQ` (`15:66`, G) | `$0F` (`7`) | generic |
| 212 (`$D4`) | `MAN SEATED` | `BANK OF GAEA HQ` (`15:66`, G) | `$10` (`7`) | Fixed (`$10`) |
| 226 (`$E2`) | `TABLE` | `PEGASUS INSURANCE` (`15:68`, 9) | `$0F` (`5`) | generic |
| 229 (`$E5`) | `CHAIR` | `PEGASUS INSURANCE` (`15:68`, 9) | `$08` (`5`) | generic |
| 232 (`$E8`) | `COFFEE TABLE` | `C ROOKE AGENCIES` (`15:86`, 9) | `$05` (`3`) | generic |

No Benson script carries an `if_object_held` (`$0C`) or `object_bit` (`$20`) operand for any GAEA resident, and no pickup-response row in `$555EE` matches any GAEA slot.

## PYROTECH SUPPLIES 1 and 2 and EXPLOSIVEs 78 and 79

**Keyless `structure-019610` ground doors (`runs/explosive/pyrotech-door-*`; ledger `explosives.buildings` & `explosives.door`).** Both `PYROTECH SUPPLIES 1` (`15:B3`, `03-11`, alias 138, `dx = 0, dz = 45`, `scale = [4, 3]`, world origin `[17006592, 51086662]`) and `PYROTECH SUPPLIES 2` (`15:3B`, `11-03`, alias 204, `dx = 0, dz = -45`, `scale = [-4, -3]`, world origin `[17530880, 50559674]`) resolve to the single-floor geometry slot `141` (`$19610`, `structure-019610`, `keyByte = 0`). All three of `structure-019610`'s door attachments — slots `596` (`$254`), `592` (`$250`, the exterior entrance) and `588` (`$24C`) — have `key: null` (keyless).

Witnessed live at `PYROTECH SUPPLIES 1` (`15:B3`): stood at exterior region 12 (`v6590`: `rflags = $C000`, `doorway = $000`, local `(0, -840)`) with no keys held (`DOOR KEY A` 31 = `$05`, key 32 = `$05`, Carried Stack `[104, 103, 135]`), walking north (`heading 512`, `stick 1` at VBLs 6,600–6,950) passes straight through exterior attachment `$250` (592) and throat region 2 (`v6700`: `rflags = $83F8`, `doorway = $250`, local `(0, -673)`) into indoor hall region 1 (`v6780`: `rflags = $8000`, `doorway = $250`, local `(0, -241)`) and on to back room region 6 (`v6960`: local `(0, 768)`).

**Damocles counterpart (doors — same geometry, inferred).** Damocles places the exact same aliases (`138` at `$B3` with `key = 0, dx = 0, dz = 45`, `scale = [4, 3]`; `204` at `$3B` with `key = 0, dx = 0, dz = -45`, `scale = [-4, -3]`) on unnamed cells in group 15, resolving to `$1CAA4` whose 1,219-byte structure record (including its 4-byte entry header) is byte-for-byte identical to Mercenary III's `$19610` (`sha256: caca022b…2a3a4e07`). Neither `gaea-ur-city-4-2.sav` (at UR CITY `$24`) nor `gaea-transporter.sav` (at CHALDEA `$88` Floor 1) stands at `$B3` or `$3B`, so the keyless door behavior in Damocles is **inferred from that matching geometry** rather than confirmed directly in a Damocles capture.

**Free Take of `EXPLOSIVE` 78 (`$4E`) and `EXPLOSIVE` 79 (`$4F`) (`runs/explosive/explosive-take-*`; ledger `explosives.take`).** Both explosives sit indoors on Floor 0 with `association: 1` (free Take, not a Trading Post Purchase) and opening state `$05` (fixed, heavy and held all clear):

- `EXPLOSIVE` 78 (`$4E`): residence `[32, 1, 0, 179]` (`GAEA`, `assoc 1`, G, `$B3`, `PYROTECH SUPPLIES 1`), world `[17006665, 0, 51086572]` (local `[73, 0, -90]`).
- `EXPLOSIVE` 79 (`$4F`): residence `[32, 1, 0, 59]` (`GAEA`, `assoc 1`, G, `$3B`, `PYROTECH SUPPLIES 2`), world `[17530907, 0, 50559829]` (local `[27, 0, 155]`).

The pickup-response table at `$555EE..$555F6` (including its zero-word terminator) holds only `(28, 216)`, `(115, 218)` and `(24, 127)`, so neither slot 78 nor slot 79 matches.

Witnessed live, stood at `EXPLOSIVE` 78 via `destination_commands(78, 0)` and pressing ordinary Take (`$48`) at VBL 6,700:

| Owner | Before Take (`v6650`, frame 166) | After Take (`v6800`, frame 186) | Late (`v8000`, frame 346) |
| --- | --- | --- | --- |
| State `$6556` (`$641E + 4·78`) | `$05` | `$85` (held) | `$85` (held) |
| Residence `$6954..$6957` | `[32, 1, 0, 179]` (`GAEA`, `assoc 1`, G, `$B3`) | `[120, 1, 0, 16]` (`VOID`) | `[120, 1, 0, 16]` (`VOID`) |
| Carried Stack (`$563E`) | `[104, 103, 135]` | `[78, 104, 103, 135]` | `[78, 104, 103, 135]` |
| Cash BCD (`$72DE..$72E4`) | `005100900000` | `005100900000` (unchanged) | `005100900000` (unchanged) |
| Pickup-response availability (24, 28, 115) | `160, 160, 160` (`$A0`) | `160, 160, 160` (`$A0`) | `160, 160, 160` (`$A0`) |

**Damocles counterpart (`15:B3` / `15:3B` residents and `EXPLOSIVE` — differs).** Damocles places no residents at `15:B3` or `15:3B` ([Damocles location ledger](damocles-gamma-system-location-ledger.md)), and places its sole `EXPLOSIVE` outdoors in slot 83 at GAEA `$88` ([Damocles resident objects](damocles-resident-objects.md)). Taking `EXPLOSIVE` 78 and `EXPLOSIVE` 79 follows the standard rule ([ADR 0075](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md)) with no special-case code.

## Reproduction

The route was replayed open-loop twice more from a cold boot (`runs/g-repro-a`, `runs/g-repro-b`; ledger `reproduction`), compared at frames 1,764 and 1,765:

- **Replay A (`g-repro-a`)** matches the evidence run with **0 differing game bytes** in `$1000..$7FEFF` (excluding `$3ADB` and `$4145`) at both frames 1,764 and 1,765, and agrees on logical tick (`8,578` / `8,583`).
- **Replay B (`g-repro-b`)** matches the evidence run on logical tick (`8,578` / `8,583`), GAEA rotation (`$005A5DDE`), pose and landing cell `($768, $B00)`, differing in **1 game byte** (`$6F2B`, an IKBD clock byte below `$8000`) at both frames 1,764 and 1,765.

Run `python3 research/mercenary-iii-st/scripts/gaea-body-landing-evidence.py --check` to confirm the ledger against the captures.

## Left open

1. **Flying across GAEA's surface from landing to `CHALDEA METROPOLIS`.** The route lands over GAEA and binds `UR CITY` (group 7); `PYROTECH SUPPLIES 1`'s door and `EXPLOSIVE` 78 were witnessed from object-destination / pose stands rather than after a surface flight and touchdown.
2. **Hostile Location Trigger script `137` (`$89`).** Stays gated out by #1131's rule until hostile encounter programme `44` (`$FFD3`) is ported.
3. **Chapter 7 Carried Stack room.** After Chapter 6 the player carries 10/10 objects, so #1155's playthrough will drop unneeded items before Taking `EXPLOSIVE` 78 and `EXPLOSIVE` 79.
