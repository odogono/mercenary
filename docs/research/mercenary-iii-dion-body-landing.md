# Mercenary III: the manual Body Landing on DION, its three islands, Explosives 1 and 2 and the Jules Trophy

Research for [#1161](https://github.com/odogono/mercenary/issues/1161), part of [#1160](https://github.com/odogono/mercenary/issues/1160), 2026-12-03. It answers:

- what the original does when the Eagle flies from ERIS to DION (Body offset 16, `body-04`, centre `[72000, 0, -300000]`) under manual flight, clearing moons ATROPOS (`[72000, 0, -302560]`), CLOTHO (`[65600, 0, -288800]`) and LACHESIS (`[83200, 0, -296800]`);
- how DION's spin rate (`2,302` a tick) interacts with [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence;
- what DION's Body Entry, sky draw list (`$78B7`), and all three island workspaces (`BIRMINGHAM ISLAND` group 2, `DION NORTH` group 27, `DION EAST` group 28), their services and their Location Trigger tables need for the export to admit DION whole;
- what happens at the three Chapter 8 Trading Posts — `BIL'S FARM MACHINERY` (`2:E9`, `09-14`, `EXPLOSIVE` 81), `COMPANY STORE` (`27:25`, `05-02`, `EXPLOSIVE` 75) and `COMPANY STORE` (`27:52`, `02-05`, `JULES TROPHY` 129) — including their keyless `structure-013D42` doors, per-cell Trading Post Buy/Sell rates from `$20C84..$20CB8`, exact purchase prices, and `VERDANT PARTY HQ` (`2:E3`, `TRANSPORTER a` 72 Floor 2), plus `DION NORTH`'s six mine sites for Chapters 9–10.

It continues [#1065's ERIS landing](mercenary-iii-eris-body-landing.md), [#1084's VESTA landing](mercenary-iii-vesta-body-landing.md), [#1110's DAMOCLES landing](mercenary-iii-damocles-body-landing.md), [#1134's CLOTHO landing](mercenary-iii-clotho-body-landing.md) and [#1152's GAEA landing](mercenary-iii-gaea-body-landing.md) with the same probe and method. Each fact is stated against Damocles's DION ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, notes and the probe stay Restricted Material under `restricted/mercenary-iii-1161/`. The tracked [ledger](../../research/mercenary-iii-st/dion-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers. [Its observer](../../research/mercenary-iii-st/scripts/dion-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **The route.** Continuing from #1065's ERIS landing (frame 1,043), 13 frame-keyed inputs (47 from a cold boot) leave ERIS, cross ~1,032k units and land the Eagle on DION at frame 1,951. Both open-loop repeat replays land on the exact same cell (`$584, $EF8`): Replay A (`d-repro-a`) drifts by 1 VBL tick on the host IKBD clock (`9,108` vs `9,107`, same landing cell); Replay B (`d-repro-b`) matches on the exact same tick (`9,107`) and DION rotation (`$013FE3DA`) ([below](#reproduction)).
- **The crossing clears ATROPOS, CLOTHO and LACHESIS.** Leaving ERIS arms the 50-scan arrival hold (frames 1,066–1,115), no encounter is requested across the crossing, and after scanning through ERIS, VESTA, LUCAN, ACHERON, MIDAS, DIALIS, CLOTHO (frames 1,394–1,405) and LACHESIS (frames 1,406–1,789), the nearest-Body scanner locks onto DION (16) from frame 1,790 to the landing at frame 1,951 ([below](#on-the-crossing)).
- **The landing is ERIS's mechanism, with an expected `424`-cell cadence shift.** DION turns `2,302` a tick (`$08FE`, accumulator `$576A`), stepping `R` once every `28.47` ticks (4 cells of X a step). Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence, Dion is expected to reach `$5A15E` `3,018` ticks ahead of the original, moving the landing `424` cells west (`$3DC` against `$584`; Z `$EF8` unchanged) ([below](#the-spin-and-dions-cadence)).
- **Body Entry and sky.** Body Entry copies the 32-bit pointer `$000078B7` from `$782A + 16` (`$783A`) into `$6FAA`, naming `[0, 116, 28, 24, 20]` — DIALIS, DAMOCLES, LACHESIS, CLOTHO and ATROPOS — matching Damocles's `$00008129` (relocated by `$872`). Environment is `(255, 26, 25, 24)`, sea/body colour `$0055`, sky night/day `$0110`/`$0550` (`272`/`1,360`), island land colours `$0030` (`BIRMINGHAM ISLAND`), `$0040` (`DION NORTH`) and `$0040` (`DION EAST`), terminator `$03DA` (`986`, differing by 768 / −90° from Damocles's `$00DA` / `218` because DION's centre moved), and Body Entry writes no encounter request ([below](#body-entry-and-sky)).
- **Three workspaces, services and Location Triggers.** `BIRMINGHAM ISLAND` (group 2: 142 placements, 2 passenger rows, 9 buses, 0 taxis), `DION NORTH` (group 27: 25 placements, 1 passenger row, 1 bus, 0 taxis), and `DION EAST` (group 28: 25 placements, 1 passenger row, 1 bus, 0 taxis) all match their built `$4CF0` census workspaces with zero mismatches. Together they carry 7 Location Trigger rows referencing 6 scripts: non-hostile scripts `114` (`$72`), `151` (`$97`), `152` (`$98`) and `156` (`$9C`) introduce **no new VM opcodes** beyond #1131 and export automatically by rule; hostile scripts `142` (`$8E`, `$2A $E7` → programme `24`) and `143` (`$8F`, `$2A $EB` → programme `20`) are gated out automatically by #1131's rule ([below](#three-workspaces-services-and-location-triggers)).
- **Chapter 8 Trading Posts, per-cell Buy/Sell rates, and `VERDANT PARTY HQ`.** All three Chapter 8 buildings (`2:E9` `BIL'S FARM MACHINERY`, `27:25` `COMPANY STORE`, `27:52` `COMPANY STORE`) use keyless `structure-013D42` (`alias 182 → slot 82`, 1,953 bytes; `2:E9` matches Damocles's `$15EEA`, while `27:25` and `27:52` replace Damocles's `alias 208` / `$1D9E0`). **Critical implementation finding:** just like [Damocles's Trading Post rate table](damocles-trading-post-prices.md#the-rates-belong-to-the-cell), Mercenary III carries an identical 26-pair `(sell, buy)` rate table at `$20C84..$20CB8` (`sha256: f7c9cdcf…bfdfff5`), indexed by each Trading Post cell's `keyByte` (`byte 0 & $FE`):
  - `2:E9` (`keyByte = 72 = $48`): Buy Rate `25`, Sell Rate `15` → `EXPLOSIVE` 81 (`base 225.00`) bought live for **`5,625.00`** credits (`005100900000 → 005100337500`);
  - `27:25` (`keyByte = 36 = $24`): Buy Rate `12`, Sell Rate `3` → `EXPLOSIVE` 75 (`base 225.00`) bought live for **`2,700.00`** credits (`005100900000 → 005100630000`);
  - `27:52` (`keyByte = 38 = $26`): Buy Rate `15`, Sell Rate `3` → `JULES TROPHY` 129 (`base 2,500.00`) bought live for **`37,500.00`** credits (`005100900000 → 005097150000`).
  All three purchases leave `$555EE` pickup-response availability unchanged (`$A0`), and walking north into `2:E9` with no keys held confirms `keyByte = 72` does not lock its keyless door (`$254` = 596). `VERDANT PARTY HQ` (`2:E3`, keyless `structure-011504`, 10 floors, identical to Damocles `$12B7A`) holds Heavy `TRANSPORTER a` (slot 72, `state $20`) on Floor 2 ([below](#chapter-8-trading-posts-and-verdant-party-hq)).

## Baseline and method

As [#1084](mercenary-iii-vesta-body-landing.md#baseline-and-method), [#1110](mercenary-iii-damocles-body-landing.md#baseline-and-method), [#1134](mercenary-iii-clotho-body-landing.md#baseline-and-method) and [#1152](mercenary-iii-gaea-body-landing.md#baseline-and-method): the same program, TOS and Hatari 2.6.1 Homebrew build (the #835 deviation), and every route input written to the key mailbox `$56726` or stick copy `$7056` at the main-loop top `$5A41A` of a numbered game frame `$7180` via `m3lab.route`.

The route was planned in two steps:

1. **Planned in Dion.** Dion replays #1065's ERIS route frame for frame ([#1076](https://github.com/odogono/mercenary/issues/1076)), so the ERIS-to-DION leg was planned closed-loop in Dion's `TourcraftSession` up to DION's capture sphere (`nearest = 16`, range high word `<= 9`).
2. **Confirmed in the original.** The resulting 47-input route was run open-loop from a cold boot in the original under Hatari. The original reached the exact System landing entry `(72832, 198, -299445)` at frame 1,951 on the first try with no correction.

The three Trading Post purchases and `2:E9` door walk-in use VBL-timed inputs, standing the player at slots 81, 75 and 129 through `m3lab.interior_scenes.destination_commands(slot, 0)` and outside `2:E9`'s south doorway through `m3lab.scene.pose_pokes(16, ...)`; Take (`$48`) and forward walk (`stick 1`) are ordinary inputs.

## The route

From #1065's landing on ERIS (frame 1,043, aboard and flying low), the [ledger's](../../research/mercenary-iii-st/dion-body-landing-evidence.json) `route` continues with 13 inputs:

| Frames | Input | Effect |
| ---: | --- | --- |
| 1,044; 1,070 | Escape (`$01`); Space (`$39`) | Leaves ERIS for space at frame 1,066 (arrival hold 50); brakes to a stop at `(238082, 63, 718905)`, yaw 683 |
| 1,078–1,101 | stick right (`8`) | Turns onto DION's bearing (yaw 683 → 21 against ideal 26) |
| 1,164; 1,417 | throttle 0 (`$0B`); Space (`$39`) | Main crossing: reaches `(108609, -2959, -256670)`, 56,829 units north-east of DION, with −2,959 units of height drift |
| 1,427–1,433 | stick right (`8`) | Re-aims onto DION (yaw 21 → 113 against ideal 114) |
| 1,490–1,520 | throttle 7 (`$08`) + stick back (`2`); release + Space (`$39`) | Climbs while closing to `(101360, -582, -265337)`, recovering height drift |
| 1,530 | throttle 7 (`$08`) | Final approach (yaw 113) straight into DION's capture sphere; Body Landing at frame 1,951 |

Approaching DION `(72000, 0, -300000)` from the north-east `(108609, -256670)` passes cleanly between CLOTHO `(65600, 0, -288800)` to the north-west and LACHESIS `(83200, 0, -296800)` to the east-north-east, while ATROPOS `(72000, 0, -302560)` sits behind DION to the south.

## The manual Body Landing

The evidence run (`runs/d-land-evidence`) replays the route with read-only breakpoints at #1065's six landing sites:

| Site | What the capture shows |
| --- | --- |
| `$5A15E` landing entry | Selector 2, Body `$FFFF`, nearest `16` (`$10`, DION); System `(72832, 198, -299445)` (1,019.5 units from centre); range float `$00091FDC`; DION rotation `$576A = $013FD1DE`; playback 0; arrival hold 0; tick 9,105 |
| `$4EF3C` rotation guard | `d0 = 672`, the longitude `$5A178` stores; `$70A2 = 0`, so the subtraction runs |
| `$5A178` after the point | Longitude `672`, latitude `223` |
| `$5A246` after Body Entry | Body `16`, selector `0`, group `2` (`BIRMINGHAM ISLAND`); space position reset to DION's centre `(72000, 64, -300000)` |
| Frame 1,951 loop top | Aboard, Body `16`, eye X `$05840000`, Y `$01800000`, Z `$0EF80000`; KEY181 still held (`$84`) |

**The range.** DION's size word is 17 (`$00111F40`), so the arrival guard (`$53F3C..$53F70`) requires the range float's high word to be strictly below `17 - 7 = 10`, i.e. 9 or less (~1,024 units from centre). At frame 1,950 the range float is `$000A101E` (high word 10, refused); at frame 1,951 it reaches `$00091FDC` (high word 9) and arms arrival.

**The point.** `R` is the high word of DION's accumulator `$576A`, `$013F = 319`:

- `X cell = 4 · (672 - 319) mod 4096 = 1,412 = $584`;
- `Z cell = 8 · (223 - 256) mod 4096 = 3,832 = $EF8`.

Both match the capture (`$05840000`, `$0EF80000`), and `Y = $01800000`. This is ERIS's formula ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)). Body Entry binds `BIRMINGHAM ISLAND` (group 2, origin `3252, 1314`) as the initial workspace.

**The first frames.** The 50-scan arrival hold set on leaving ERIS has long expired (`0` throughout `1,911..1,950`). From frame 1,951 onward the Eagle flies on at yaw `1137` (`113 mod 1024`), speed rising from `$000318F6` to `$000F18FC`, descending slowly with `contact = 0` through frame 2,251 (300 frames after landing, ledger `landing.surfaceTrace`).

## On the crossing

The entire ERIS-to-DION crossing was traced at every main-loop top from frame 1,040 to 1,953 (`runs/d-cross`; ledger `crossing`), with full RAM captures every 100 frames (`f1100..f1900`):

- **The hold.** Leaving ERIS sets the arrival hold `$71A2` to 50 at frame 1,066. It counts down once per scan and is last non-zero at frame 1,115 (50 scans). No arrival is armed while it runs or after, until DION.
- **The scan.** Exact nearest-Body frame intervals across the crossing:
  - ERIS (`44`): frame `1,066` (leaving ERIS, hold 50);
  - VESTA (`56`): frames `1,067–1,178`;
  - LUCAN (`64`): frames `1,179–1,266`;
  - ACHERON (`12`): frames `1,267–1,342`;
  - MIDAS (`8`): frames `1,343–1,377`;
  - DIALIS (`0`): frames `1,378–1,393`;
  - CLOTHO (`24`): frames `1,394–1,405` (12 frames, clearing the moon);
  - LACHESIS (`28`): frames `1,406–1,789` (384 frames, while braking, re-aiming and climbing north-east of the cluster, clearing the moon throughout);
  - DION (`16`): frames `1,790–1,951` (locked onto DION for the final 162 frames to Body Landing at frame 1,951).
  ATROPOS (`20`) is never selected as nearest.
- **No encounter.** Across all 9 full-RAM samples (`f1100..f1900`), encounter request `$6FF48 = $0000`, encounter bits `$7271 = $00`, and playback `$70A2 = 0`.

## The spin and Dion's cadence

DION's rotation rate at `$7AFA` (`$7AEA + 16`) is `2,302` (`$000008FE`) a tick — faster than GAEA (`690`), ERIS (`321`) and DAMOCLES (`186`), and slower than CLOTHO (`5,546`) and VESTA (`12,662`). Live captures confirm it: between `f1950` (tick 9,100, `$576A = $013FA4E8`) and `f1951` (tick 9,107, `$576A = $013FE3DA`), the accumulator advances by `16,114 = 7 × 2,302` exactly.

Because `R` is the high word of `$576A`, `R` increments once every `65,536 / 2,302 = 28.47` ticks, and each step moves the landing 4 cells of X — an average shift of **`0.1405` cells per tick** (~1 cell per 7.12 ticks).

**Expected shift in Dion.** Assuming `TourcraftSession` replays the 47-input route frame for frame to DION's capture sphere, it reaches frame 1,951 at System position `(72832, 198, -299445)` and range `$00091FDC`. Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence (11 ticks a frame on foot, 4 flown):

- From ERIS landing (frame 1,043, tick 6,012) to DION landing entry (frame 1,951, tick 9,105), the original ran `3,093` ticks across 908 flown frames (averaging `3.41` ticks/frame). Counting from source tick 29, the original has elapsed `9,076` ticks.
- Dion reaches frame 1,951 at tick `12,094` (`8,462` at ERIS landing + `908 × 4 = 3,632`), **`3,018` ticks ahead** of the original.
- Seeded from the original's opening DION phase (`$000104C6` = `66,758` in `tourcraft-snapshot-owner-seeds.json`, body index 4), Dion's DION accumulator at tick `12,094` will be `$01A9D44A` (`R = $01A9 = 425`) against the original's `$013FD1DE` (`R = $013F = 319`) — a difference of `6,947,436 = 3,018 × 2,302` (`106` steps of `R`) coming entirely from ADR 0058's cadence.
- With the same longitude (`672`), Dion is expected to land at X cell `4 · (672 - 425) mod 4096 = 988 = $3DC` against the original's `1,412 = $584`: **`424` cells west** (`$1A80000`), with Z (`3,832 = $EF8`) unchanged.

## Body Entry and sky

From the `$5A246` capture, verified against Mercenary III's opening image (`restricted/mercenary-iii-708/presentation/exact2/start.ram`) and Damocles's first world (`restricted/mercenary-iii-1006/damocles-first-world.ram`) via `m3lab.body_records.compare_body_records` (ledger `bodyRecord`):

| Field | Mercenary III (live `$5A246` / table) | Damocles (`$5F50..` / `$80AC..`) | Diff |
| --- | --- | --- | --- |
| Centre | `(72000, 0, -300000)` | `(-300000, 0, -72000)` | **Differs.** DION's cluster sits south-south-east of DIALIS here vs west-south-west in Damocles |
| Extent (encoded radius) | `$00111F40` (size 17) | `$00111F40` | Same |
| Sea / Body colour (`$7326`) | `$0055` (85) | `$0055` | Same |
| Land colours (3 islands) | `$0030` (`BIRMINGHAM ISLAND`, live `$70B0`), `$0040` (`DION NORTH`), `$0040` (`DION EAST`) | `$0030`, `$0040`, `$0040` | Same |
| Rotation rate (`$7AFA`) | `2,302` (`$000008FE`) | `2,302` (`$000008FE`) | Same |
| Sky draw-list pointer (`$6FAA` ← `$783A`) | `$000078B7` → `[0, 116, 28, 24, 20]` (`$FF`-terminated) | `$00008129` → `[0, 116, 28, 24, 20]` | **Relocated by `$872`.** Same 5-Body sky list: DIALIS (0), DAMOCLES (29), LACHESIS (7), CLOTHO (6), ATROPOS (5) |
| Sky night (`$6FD8`) / day (`$6FD6`) | `$0110` (`272`) / `$0550` (`1,360`) | `$0110` / `$0550` | Same |
| Environment (`$6FDA..$6FDD`) | `(255, 26, 25, 24)` (breathable atmosphere) | `(255, 26, 25, 24)` | Same |
| Island list (`$70AC`) | `$63072`: three 10-byte records (groups `2`, `27`, `28`; combined SHA-256 `a70122ee…7c0be2e5`) | `$63174`: three 10-byte records with identical SHA-256 and decoded fields | Same |
| Terminator (`$7052` / Damocles `$79BE`) | `$03DA` (`986`, live `$5A246`) | `$00DA` (`218`, [`arrival-poses.json`](../../payload/damocles/arrival-poses.json) `dion-2-3` and `dion-transporter`) | **Differs by 768 (−90°).** Both Titles compute sub-stellar longitude from DION's own centre |

**No encounter on Body Entry.** `$6FF48 = $0000` and `$7271 = $00` at `$5A246`, and `pc-5a208-encounter.ram` is byte-identical to `pc-5a246-after.ram`: DION's offset `$10` is not one of the encounter block's four selectors (`$64`, `$68`, `$54`, `$50`).

## Three workspaces, services and Location Triggers

DION carries three islands, all pinned by census captures under `restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/` (ledger `workspaces`, full cell-by-cell diff in `restricted/mercenary-iii-1161/notes/dion-cells-diff.json`, trigger tables in `restricted/mercenary-iii-1161/notes/dion-location-triggers.json`):

| Island | Group | Origin | Land | Placements (M3 vs Damocles) | Services (`island_services`) | Trigger rows (M3 vs Damocles) |
| --- | ---: | --- | --- | --- | --- | --- |
| `BIRMINGHAM ISLAND` | `2` | `3252, 1314` | `$0030` | `142` vs `140` (`126` same, `12` changed, `4` M3-only, `2` D-only) | list `$41AA8`: **2 passenger rows, 9 buses** (slots 16–24), 0 taxis | `6` (`$213F7..$21410`) vs `3` (`$23EFF`) |
| `DION NORTH` | `27` | `3316, 1378` | `$0040` | `25` vs `25` (`4` same, `9` changed, `12` M3-only, `12` D-only) | list `$42B28`: **1 passenger row, 1 bus** (slot 16), 0 taxis | `0` (`$232E8..$232E9`) vs `0` (`$25803`) |
| `DION EAST` | `28` | `3316, 1298` | `$0040` | `25` vs `25` (`6` same, `8` changed, `11` M3-only, `11` D-only) | list `$42B60`: **1 passenger row, 1 bus** (slot 16), 0 taxis | `1` (`$234DB..$234E0`) vs `0` (`$258FA`) |

All three static group streams (`$20F17..$213F7`, `$23121..$232E8`, `$232E9..$234DB`) rebuild their census `$4CF0..$50F0` workspaces with zero mismatches (`m3StaticEqualsBuilder: true`).

**Diff against Damocles's DION workspaces ([Dion and Vesta structure groups](damocles-dion-vesta-structure-groups.md)):**

- **`BIRMINGHAM ISLAND` (group 2):** Identical area name, header, 31 extent runs and ground selectors; 126 of 142 placements match Damocles verbatim, 12 differ, 4 are M3-only and 2 are Damocles-only. Mercenary III expands place labels from 7 to 33 (adding `DION SPACEPORT`, `LAWSON BANK`, `GAEA BANK`, `VERDANT PARTY HQ`, `BIL'S FARM MACHINERY`, `LAND REGISTRY`, `LICENCE CENTRE`, `COMPANIES HOUSE`, `BIL'S DRAPERY`, `ISLE LINK AIRSTRIP`, `PRIVATE AIRSTRIP`, `VILLAGE SCHOOL`, farms, and 9 `CONNECTION` bus-stop labels).
- **`DION NORTH` (group 27):** Identical area name and ground selectors, but header and 13 extent runs differ; only 4 of 25 placements match Damocles verbatim (`9` changed, `12` M3-only, `12` Damocles-only). Mercenary III names 11 places (`DION NORTH AIRSTRIP`, `BIL'S BAR`, `OLD JOAN'S COTTAGE`, two `COMPANY STORE` Trading Posts at `$25` and `$52`, and `BIL'S MINE SITE NO 1..6`) vs Damocles's 1.
- **`DION EAST` (group 28):** Identical area name, header and ground selectors, with differing 13 extent runs; 6 of 25 placements match Damocles (`8` changed, `11` M3-only, `11` Damocles-only). Mercenary III names 13 places (including `DION EAST AIRSTRIP`, `ANNIES BAR`, `ARTHUR'S COTTAGE`, `BIL'S MOTHERS`, and four `AQUIRED FOR CLIENT` plots) vs Damocles's 1.

**Location Trigger tables and VM opcode check (beyond #1131):**

| Group | Table range | Row (`cell`, `region`, `floor`, `script`) | Place | Script summary & #1131 classification |
| ---: | --- | --- | --- | --- |
| `2` | `$213F7..$21410` | `$EF`, `0`, `1`, **`156` (`$9C`)** | `LAND REGISTRY` (Flr 1, any indoor) | **Non-hostile** — ballot / voting dialogue — exports by rule |
| `2` | `$213F7..$21410` | `$EF`, `0`, `9`, **`114` (`$72`)** | `LAND REGISTRY` (Flr 9, any indoor) | **Non-hostile** — land title registration (`LOGOS 02:03`) — exports by rule |
| `2` | `$213F7..$21410` | `$70`, `0`, `0`, **`152` (`$98`)** | `LAWSON BANK` (G, any indoor) | **Non-hostile** — B.I.C.C. 15M debt collection — exports by rule |
| `2` | `$213F7..$21410` | `$B1`, `7`, `0`, **`151` (`$97`)** | `GAEA BANK` (G, region 7) | **Non-hostile** — Bank of Gaea loan/collection (same as GAEA `15:66`) — exports by rule |
| `2` | `$213F7..$21410` | `$AB`, `$9D` (`255`, `0`) → **`142` (`$8E`)** | `BIL'S COTTAGE`, `BIL'S FARM` (exterior) | **Hostile (`$2A $E7` → programme `24`)** — gated by #1131 |
| `28` | `$234DB..$234E0` | `$44`, `255`, `0`, **`143` (`$8F`)** | `BIL'S MOTHERS` (exterior) | **Hostile (`$2A $EB` → programme `20`)** — gated by #1131 |

Group 27 (`DION NORTH`) has 0 Location Trigger rows (`$232E8..$232E9`). Closing all 6 scripts with `m3lab.tourcraft_export.script_graph`:

- **Non-hostile scripts `114`, `151`, `152`, `156`** use only opcodes `$02, $03, $04, $05, $07, $0B, $0C, $0D, $0E, $10, $11, $12, $14, $19, $23, $25, $26` — **all already implemented** in `tourcraftNarrative.ts` / `script.ts`, with **no new VM opcodes** and no `$2A`.
- **Hostile scripts `142` (`$8E`, entry `$761DA`, 12 instructions)** and **`143` (`$8F`, entry `$761E3`, 12 instructions)** execute `$2A $E7` (programme `24` / `$FFE7`) and `$2A $EB` (programme `20` / `$FFEB`), respectively. Both programmes are outside `ADMITTED_ENCOUNTER_PROGRAMMES`, so #1131's rule gates them out automatically.

## Residents

DION holds **45 residents** ([object locations](../dion-object-locations.md)) — 31 on `BIRMINGHAM ISLAND` (group 2), 10 on `DION NORTH` (group 27) and 4 on `DION EAST` (group 28) — against Damocles's **30 residents** (19 in group 2, 5 in group 27, 5 in group 28, 1 outdoors, [Damocles location ledger](damocles-gamma-system-location-ledger.md)). Readers were swept across all 192 Benson scripts, the Open table (`head.json`), and the pickup-response table (`$555EE`):

| Slot | Name | Place (`group:cell`, Floor) | State (`assoc`) | Readers beyond standard Take/Drop |
| ---: | --- | --- | --- | --- |
| 1 (`$01`) | `SUPERPERSON SUIT` | `BIL'S DRAPERY` (`2:09`, 1) | `$04` (`6`) | generic |
| 6 (`$06`) | `CONCORD III` | `BIRMINGHAM` surface (`2:47`, —) | `$20` (`0`) | Heavy (`$20`); craft keyed by slot 184 |
| 8 (`$08`) | `ZIMMER-WALKER` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$08` (`2`) | generic |
| 12 (`$0C`) | `INTERCITY` | `BIRMINGHAM` surface (`2:A7`, —) | `$10` (`0`) | Fixed (`$10`); passenger row |
| 15 (`$0F`) | `TOURCRAFT` | `BIRMINGHAM` surface (`2:40`, —) | `$10` (`0`) | Fixed (`$10`); passenger row |
| 30 (`$1E`) | `DOOR KEY A` | `COMPANIES HOUSE` (`2:03`, 4) | `$05` (`3`) | Door-key predicate |
| 32 (`$20`) | `DOOR KEY A` | `BIL'S MOTHERS` (`28:44`, G) | `$05` (`7`) | Door-key predicate; script `117` `$0C` at `$74645` |
| 39 (`$27`) | `DOOR KEY A` | `AUTHORS HOUSE` (`2:DE`, G) | `$05` (`17`) | Door-key predicate |
| 48 (`$30`) | `POT PLANT` | `OLEARY'S FARM` (`2:25`, G) | `$04` (`1`) | generic |
| 61 (`$3D`) | `TABLE` | `OLEARY'S FARM` (`2:25`, G) | `$05` (`1`) | generic |
| 72 (`$48`) | `TRANSPORTER a` | `VERDANT PARTY HQ` (`2:E3`, 2) | `$20` (`4`) | **Heavy** (Take requires POWERGLOVE 157); Transporter Ring |
| 75 (`$4B`) | `EXPLOSIVE` | `COMPANY STORE` (`27:25`, G) | `$05` (`9`) | **Trading Post Purchase** (`2,700.00` credits, rate 12) |
| 80 (`$50`) | `EXPLOSIVE` | `BIL'S BAR` (`27:17`, 10) | `$05` (`5`) | generic free Take (Chapters 9–10) |
| 81 (`$51`) | `EXPLOSIVE` | `BIL'S FARM MACHINERY` (`2:E9`, G) | `$05` (`9`) | **Trading Post Purchase** (`5,625.00` credits, rate 25) |
| 85 (`$55`) | `WELSH DRESSER` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$05` (`7`) | generic |
| 86 (`$56`) | `WARDROBE` | `BRUCE'S PLACE` (`2:55`, G) | `$05` (`1`) | generic |
| 102 (`$66`) | `NOVAGEN SAFE` | `NOVAGEN OFFICE` (`2:B2`, G) | `$05` (`6`) | Open row mode 2 (already in `head.json`) |
| 108 (`$6C`) | `BRIEFCASE` | `VERDANT PARTY HQ` (`2:E3`, 8) | `$04` (`5`) | generic |
| 109 (`$6D`) | `RUBBISH BIN` | `NOVAGEN OFFICE` (`2:B2`, 1) | `$05` (`5`) | Open row mode 2 (already in `head.json`) |
| 111 (`$6F`) | `NOVAGEN CABINET` | `NOVAGEN OFFICE` (`2:B2`, 1) | `$05` (`16`) | Open row mode 2 (already in `head.json`) |
| 113 (`$71`) | `TABLE LAMP` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$05` (`7`) | generic |
| 114 (`$72`) | `NULL` | `DION NORTH` surface (`27:22`, —) | `$1F` (`0`) | Fixed (`$10`) |
| 120 (`$78`) | `SALES FORECAST` | `NOVAGEN OFFICE` (`2:B2`, 1) | `$04` (`7`) | generic |
| 129 (`$81`) | `JULES TROPHY` | `COMPANY STORE` (`27:52`, G) | `$05` (`9`) | **Trading Post Purchase** (`37,500.00` credits, rate 15) |
| 132 (`$84`) | `SCREEN` | `VILLAGE SCHOOL` (`2:95`, G) | `$0C` (`2`) | generic |
| 142 (`$8E`) | `PHOTOCOPIER` | `LAND REGISTRY` (`2:EF`, 9) | `$05` (`4`) | Open row mode 2 (already in `head.json`) |
| 150 (`$96`) | `CHERISHED NUMBER` | `AUTHORS HOUSE` (`2:DE`, G) | `$0C` (`14`) | generic |
| 151 (`$97`) | `BED` | `BRUCE'S PLACE` (`2:55`, G) | `$04` (`1`) | generic |
| 159 (`$9F`) | `HAVERSACK` | `VILLAGE SCHOOL` (`2:95`, G) | `$04` (`5`) | generic |
| 160 (`$A0`) | `SCHOOL DESK` | `VILLAGE SCHOOL` (`2:95`, G) | `$0C` (`1`) | generic |
| 178 (`$B2`) | `RED BEACON` | `BIRMINGHAM` surface (`2:09`, —) | `$04` (`0`) | generic |
| 184 (`$B8`) | `KEY- CONCORD III` | `BRUCE'S PLACE` (`2:55`, G) | `$04` (`5`) | Craft key for `CONCORD III` (slot 6) |
| 186 (`$BA`) | `CAPTAIN'S LOG` | `DION SPACEPORT` (`2:40`, G) | `$04` (`1`) | generic |
| 188 (`$BC`) | `P C BIL REPORT` | `ARTHUR'S COTTAGE` (`28:15`, G) | `$05` (`2`) | Open row mode 2; script `159` `$0C` at `$7553B` |
| 189 (`$BD`) | `BALLOT BOX` | `LAND REGISTRY` (`2:EF`, 1) | `$0E` (`3`) | generic |
| 190 (`$BE`) | `BALLOT PAPER` | `LAND REGISTRY` (`2:EF`, 1) | `$08` (`3`) | Open row mode 2 (already in `head.json`) |
| 192 (`$C0`) | `LUCKY CHARM` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$05` (`7`) | generic |
| 197 (`$C5`) | `WOMAN RECEPTION` | `LAWSON BANK` (`2:70`, G) | `$10` (`3`) | Fixed (`$10`) |
| 207 (`$CF`) | `WOMAN RECEPTION` | `GAEA BANK` (`2:B1`, G) | `$10` (`7`) | Fixed (`$10`) |
| 208 (`$D0`) | `MAN RECEPTION` | `LAND REGISTRY` (`2:EF`, 9) | `$10` (`3`) | Fixed (`$10`) |
| 209 (`$D1`) | `POLLING CLERK 1` | `LAND REGISTRY` (`2:EF`, 1) | `$10` (`3`) | Fixed (`$10`) |
| 222 (`$DE`) | `TABLE` | `ARTHUR'S COTTAGE` (`28:15`, G) | `$0F` (`2`) | generic |
| 237 (`$ED`) | `PROCESSORS CHAIR` | `ARTHUR'S COTTAGE` (`28:15`, G) | `$04` (`2`) | generic |
| 245 (`$F5`) | `CHAIR` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$04` (`7`) | generic |
| 246 (`$F6`) | `TABLE` | `OLD JOAN'S COTTAGE` (`27:15`, G) | `$05` (`7`) | generic |

No pickup-response row in `$555EE..$555F6` (including both zero terminator bytes) matches any DION slot: the table holds only `(28, 216)`, `(115, 218)` and `(24, 127)`.

## Chapter 8 Trading Posts and VERDANT PARTY HQ

**Per-cell Trading Post Buy/Sell rate table (`$20C84..$20CB8`).** Just like [Damocles's Trading Post rate table](damocles-trading-post-prices.md#the-rates-belong-to-the-cell) (`$239C0..$239F4`, 52 bytes, 26 authored `(sell, buy)` pairs for selectors `$20..$52`), Mercenary III carries the **byte-for-byte identical** 52-byte table at `$20C84..$20CB8` (`sha256: f7c9cdcf…bfdfff5`). On binding a cell, Mercenary III's reader at `$5603A..$56060` guards a wider selector range (`$20..$9E`, permitting offsets past the 52-byte authored table as in Damocles), subtracts `$20`, resolves `$01AAC0 + long[$01B10C] + sword[-2(a2)] = $20C84`, and writes `0(a2, d1.w)` to `$6FF3` (Sell Rate low byte) and `1(a2, d1.w)` to `$6FF1` (Buy Rate low byte). Because Dion's current `pawn.ts` holds only the opening multipliers (`buy 15`, `sell 5`, established by [the pawn report](mercenary-iii-pawn.md)), admitting DION needs the exporter and `pawn.ts` to bind each Trading Post's rates from `$20C84..$20CB8` by `cell.key` (where `tourcraftFrame.ts` preserves the masked selector, whereas `cell.keyBase` is zeroed above `$1E`).

**Three keyless `structure-013D42` Trading Posts (ledger `trading.buildings`).** All three Chapter 8 shops resolve `alias 182 → slot 82 ($52)`, single-floor `structure-013D42` (`$13D3A..$144DB`, 1,953 bytes, `scale = [2, 3]`, floor pitch `180`), whose two door attachments (`596 = $254` and `592 = $250`) both have `key: null` (keyless):

| Building | Cell | `keyByte` | Rates (Buy / Sell) | Offered resident (Base → Price) | Damocles counterpart (cell-by-cell) |
| --- | --- | --- | --- | --- | --- |
| `BIL'S FARM MACHINERY` | `2:E9` (`09-14`) | `72` (`$48`) | `25` / `15` | `EXPLOSIVE` 81 (`225.00` → **`5,625.00`**) | **Identical**: `alias 182`, `keyByte 72`, `scale [2, 3]`, `$15EEA` (1,953 bytes, same SHA-256) |
| `COMPANY STORE` | `27:25` (`05-02`) | `36` (`$24`) | `12` / `3` | `EXPLOSIVE` 75 (`225.00` → **`2,700.00`**) | **Differs**: Damocles places `alias 208` (`$1D9E0`, 73 bytes, `scale [2, -2]`) |
| `COMPANY STORE` | `27:52` (`02-05`) | `38` (`$26`) | `15` / `3` | `JULES TROPHY` 129 (`2,500.00` → **`37,500.00`**) | **Differs**: Damocles places `alias 208` (`$1D9E0`, 73 bytes, `scale [2, -2]`) |

**Keyless door witness at `2:E9` (`runs/trading/trading-post-door-*`; ledger `trading.door`).** Stood outside `BIL'S FARM MACHINERY` (`2:E9`, `keyByte = 72`) at exterior region 17 (`v6590`: `rflags = $C000`, `doorway = $000`, local `(2100, 800)`) with no keys held (`DOOR KEY A` 31 = `$05`, key 32 = `$05`, Carried Stack `[104, 103, 135]`), walking north (`heading 512`, `stick 1` at VBLs 6,600–6,950) passes straight through exterior attachment `$254` (596) into indoor hall region 2 (`v6700`: `rflags = $8000`, `doorway = $254`, `structure = 82`, local `(2100, 1325)`), confirming that `keyByte` sets Trading Post rates and does not lock keyless attachments.

**Live Trading Post Purchase witnesses (`runs/trading/buy-*`; ledger `trading.purchases`).** Stood at each offered item via `destination_commands(slot, 0)` and pressing ordinary Take (`$48`) at VBL 6,700:

| Witness | Rates `$6FF0`/`$6FF2` | Cash before (`v6650`) | Cash after (`v6800`..`v8000`) | Debit (credits) | State / Residence / Stack after |
| --- | --- | --- | --- | --- | --- |
| `EXPLOSIVE` 81 (`2:E9`) | `25` / `15` | `005100900000` | `005100337500` | **`5,625.00`** (`000000562500`) | `$85` / VOID `[120, 1, 0, 16]` / `[81, 104, 103, 135]` |
| `EXPLOSIVE` 75 (`27:25`) | `12` / `3` | `005100900000` | `005100630000` | **`2,700.00`** (`000000270000`) | `$85` / VOID `[120, 1, 0, 16]` / `[75, 104, 103, 135]` |
| `JULES TROPHY` 129 (`27:52`) | `15` / `3` | `005100900000` | `005097150000` | **`37,500.00`** (`000003750000`) | `$85` / VOID `[120, 1, 0, 16]` / `[129, 104, 103, 135]` |

In all three runs, pickup-response availability for `(24, 28, 115)` stays `160` (`$A0`) through `v8000`, following [ADR 0075](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md) with no special-case code beyond per-cell Trading Post rates.

**`VERDANT PARTY HQ` (`2:E3`) and `TRANSPORTER a` (slot 72).** `2:E3` (`03-14`, `alias 56`, `keyByte = 0`, `dx = -20, dz = -15`, `scale = [2, 2]`) resolves to 10-floor `structure-011504` (G: slot `57`, Floors 1–9: slot `58`, pitch `150`, ground record `$114FC..$116AF`, 435 bytes, identical to Damocles's `$12B7A`, keyless two-leaf ground door `596 = $254`). It holds Heavy `TRANSPORTER a` (`slot 72 = $48`, `state $20`, `assoc 4`, Floor 2, `[213351331, 300, 87065200]`) and `BRIEFCASE` (`slot 108`, Floor 8).

## DION NORTH mine sites preview (Chapters 9–10)

During the group 27 (`DION NORTH`) census, six named mine-site cells were observed (ledger `trading.group27MineSites`):

| Site | Cell (`coord`) | Alias | Scale | Structure record |
| ---: | --- | ---: | --- | --- |
| `BIL'S MINE SITE NO 1` | `27:34` (`04-03`) | `122` | `[-3, -3]` | `$1A3B0` (single-floor) |
| `BIL'S MINE SITE NO 2` | `27:53` (`03-05`) | `205` | `[3, 3]` | `$1A3B0` (single-floor) |
| `BIL'S MINE SITE NO 3` | `27:62` (`02-06`) | `205` | `[3, 3]` | `$1A3B0` (single-floor) |
| `BIL'S MINE SITE NO 4` | `27:45` (`05-04`) | `205` | `[3, 3]` | `$1A3B0` (single-floor) |
| `BIL'S MINE SITE NO 5` | `27:46` (`06-04`) | `205` | `[3, 3]` | `$1A3B0` (single-floor) |
| `BIL'S MINE SITE NO 6` | `27:26` (`06-02`) | `122` | `[-3, -3]` | `$1A3B0` (single-floor) |

All six sites share single-floor geometry `$1A3B0` (two opposite orientations via aliases `122` and `205`), and `DION NORTH` also holds `BIL'S BAR` (`27:17`, with `EXPLOSIVE` slot 80 on Floor 10, `assoc 5`), `OLD JOAN'S COTTAGE` (`27:15`), `DION NORTH AIRSTRIP` (`27:27`, bus slot 16), and a fixed surface `NULL` slot (`114` at `27:22`, `state $1F`).

## Reproduction

The route was replayed open-loop twice more from a cold boot (`runs/d-repro-a`, `runs/d-repro-b`; ledger `reproduction`), compared at frames 1,950 and 1,951:

- **Replay A (`d-repro-a`)** lands on the exact same cell (`$584, $EF8`) at frame 1,951, 1 VBL tick ahead on the host-seeded IKBD clock (`9,101` / `9,108` vs `9,100` / `9,107`), differing in 74 / 70 game bytes (exclusively the tick word `$53094`, the 32 Body rotation accumulators `$575A..$57D9`, and low-RAM clock/scratch bytes; 0 bytes at `$8000` and above).
- **Replay B (`d-repro-b`)** matches the evidence run on logical tick (`9,100` / `9,107`), DION rotation (`$013FA4E8` / `$013FE3DA`), pose and landing cell (`$584, $EF8`), differing in 374 game bytes (365 below `$8000` and 9 transient scratch/driver bytes above `$8000`).

Run `python3 research/mercenary-iii-st/scripts/dion-body-landing-evidence.py --check` to confirm the ledger against the captures.

## Left open

1. **Per-cell Trading Post Buy/Sell rates in Dion.** `m3lab.head` and `web/src/dion/pawn.ts` currently hold only the opening multipliers (`15` / `5`, [the pawn report](mercenary-iii-pawn.md)). Admitting DION (#1162 / #1163) must export `$20C84..$20CB8` and update the post's Buy/Sell rates from `cell.key` (not `cell.keyBase`, which `tourcraftFrame.ts` zeroes above `$1E`) on binding a Trading Post cell so `EXPLOSIVE` 81 (`5,625.00`), `EXPLOSIVE` 75 (`2,700.00`) and `JULES TROPHY` 129 (`37,500.00`) charge the original's exact prices.
2. **Flying across DION's surface between landing, `BIRMINGHAM ISLAND` and `DION NORTH`.** The route lands over DION and binds `BIRMINGHAM ISLAND` (group 2); the Trading Post purchases and `2:E9` door were witnessed from object-destination / pose stands rather than after a surface flight and touchdown.
3. **Hostile Location Trigger scripts `142` (`$8E`) and `143` (`$8F`).** Stay gated out by #1131's rule until hostile encounter programmes `24` (`$FFE7`) and `20` (`$FFEB`) are ported.
