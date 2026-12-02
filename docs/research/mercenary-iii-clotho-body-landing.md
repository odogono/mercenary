# Mercenary III: the manual Body Landing on CLOTHO, CLOTHO NEW TOWN and Explosive 4

Research for [#1134](https://github.com/odogono/mercenary/issues/1134), part of [#1133](https://github.com/odogono/mercenary/issues/1133), 2026-12-02. It answers:

- what the original does when the Eagle flies from ERIS to CLOTHO (Body offset 24, `body-06`, centre `[65600, 0, -288800]`) under manual flight, clearing neighbours DION, ATROPOS and LACHESIS;
- how CLOTHO's spin rate (`5,546` a tick) interacts with [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence;
- what CLOTHO's Body Entry, sky draw list, `CLOTHO NEW TOWN` (group 50) workspace, bus 16 and Location Trigger table need for the export to admit CLOTHO whole;
- what happens at `PCB POWERGEN` (`50:11`, `01-01`, `structure-013464`) when entering its ground door and Taking `EXPLOSIVE` slot 76 (`$4C`).

It continues [#1065's ERIS landing](mercenary-iii-eris-body-landing.md), [#1084's VESTA landing](mercenary-iii-vesta-body-landing.md) and [#1110's DAMOCLES landing](mercenary-iii-damocles-body-landing.md) with the same probe and method. Each fact is stated against Damocles's CLOTHO ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, notes and the probe stay Restricted Material under `restricted/mercenary-iii-1134/`. The tracked [ledger](../../research/mercenary-iii-st/clotho-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers. [Its observer](../../research/mercenary-iii-st/scripts/clotho-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **The route.** Continuing from #1065's ERIS landing (frame 1,043), 19 frame-keyed inputs (53 from a cold boot) leave ERIS, cross 1.02 million units and land the Eagle on CLOTHO at frame 2,012. One repeat replay matches the evidence run in every game byte of `$1000..$7FEFF` (bar two known scratch bytes); the other runs one logical tick short and lands on the exact same cell ([below](#reproduction)).
- **The crossing clears DION, ATROPOS and LACHESIS.** Leaving ERIS arms the 50-scan arrival hold (frames 1,066–1,115), no encounter is requested across the crossing, and the nearest-Body scanner locks onto CLOTHO (24) from frame 1,470 ([below](#on-the-crossing)).
- **The landing is ERIS's mechanism, with an expected `1,036`-cell cadence shift.** CLOTHO turns `5,546` a tick (`$15AA`, accumulator `$5772`), stepping `R` once every 11.82 ticks (4 cells of X a step). Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence, Dion is expected to reach `$5A15E` `3,057` ticks ahead of the original, moving the landing `1,036` cells west (`$8D0` against `$CDC`; Z unchanged) — smaller than VESTA's `1,676` cells, to be verified in #1136 and #1137 once #1135 admits CLOTHO ([below](#the-spin-and-dions-cadence)).
- **Sky draw list is a 5-Body list, not empty.** Body Entry copies the 32-bit pointer `$000078C3` from `$782A + 24` (`$7842`) into `$6FAA` (only the high 16-bit word at `$7842` is `0x0000`). That list names `[0, 116, 28, 20, 16]` — DIALIS, DAMOCLES, LACHESIS, ATROPOS and DION — matching Damocles's `$00008135` (relocated by `$872`). Environment is `(0, 31, 27, 0)`, sea/body colour `$322`, land colour `$0555`, sky night/day `$0001`/`$0001`, and Body Entry writes no encounter request ([below](#body-entry-and-sky)).
- **`CLOTHO NEW TOWN` (group 50), bus 16 and trigger `140`.** Group 50 (origin `2421, 300`) holds 22 placements and 13 residents; 20 of 22 cells match Damocles's group 50 verbatim. Bus 16 (`$42B98`, route `13616`, 28 waypoints, 0 taxis, 0 passenger rows) circulates across the town and is witnessed live across 18 captures (`busTrace`). Group 50's sole Location Trigger (`$238B7`: `BIL INDUSTRIES` `50:01` Floor 0 → script `140` / `$8C`) launches hostile ATTACK SHIP programme 28 (`$FFE3`) while flag 22 is clear and stays unexported under #1133 ([below](#workspace-clotho-new-town-and-bus-16)).
- **`PCB POWERGEN` (`50:11`) and `EXPLOSIVE` 76 (`$4C`), witnessed.** `PCB POWERGEN` (`structure-013464`, matching Damocles's slot 242) has one keyless ground-floor door (`slot 596` / `$254`, `key: null`); walking south through it with no keys held enters indoor region 22. Resident placement differs from Damocles (which places slots 96, 116 and 245 at `50:11` Floor 0 and its `EXPLOSIVE` on GAEA in slot 83). `EXPLOSIVE` 76 has `association: 1` (free Take, not a Trading Post Purchase), `state: $05`, and no match in the pickup-response table `$555EE`. Ordinary Take sets state `$85`, moves it to VOID, pushes it onto the Carried Stack, leaves cash `$72DE` unchanged and triggers no script ([below](#pcb-powergen-and-explosive-76)).
- **Supersedes the historical R3 CLOTHO arrival captures.** Replaces the deleted R3 checkpoint-chained arrival evidence (`mercenary-iii-clotho-key31-source.md`, `mercenary-iii-clotho-key31-route.md`) with a reproducible cold-boot route, live Body-Entry/sky/cadence measurements, Damocles diff and Chapter 6 (`PCB POWERGEN` / `EXPLOSIVE` 76) witnesses ([below](#relation-to-historical-r3-clotho-reports)).

## Baseline and method

As [#1084](mercenary-iii-vesta-body-landing.md#baseline-and-method) and [#1110](mercenary-iii-damocles-body-landing.md#baseline-and-method): the same program, TOS and Hatari 2.6.1 Homebrew build (the #835 deviation), and every route input written to the key mailbox `$56726` or stick copy `$7056` at the main-loop top `$5A41A` of a numbered game frame `$7180` via `m3lab.route`.

The route was planned in two steps, as #1084's VESTA route was:

1. **Planned in Dion.** Dion replays #1065's ERIS route frame for frame ([#1076](https://github.com/odogono/mercenary/issues/1076)), so the ERIS-to-CLOTHO leg was planned closed-loop in Dion's `TourcraftSession`.
2. **Confirmed in the original.** The resulting 53-input route was run open-loop from a cold boot in the original under Hatari. The original reached the exact System landing entry `(65810, -159, -288365)` at frame 2,012 on the first try with no correction.

The `EXPLOSIVE` 76 Take / bus 16 trace and `PCB POWERGEN` door walk-in use VBL-timed inputs, as #1084's registration and #1110's ore runs did. The player is stood at `EXPLOSIVE` 76 through `m3lab.interior_scenes.destination_commands(76, 0)` and outside `PCB POWERGEN`'s north doorway through `m3lab.scene.pose_pokes(24, ...)`; Take (`$48`) and forward walk (`stick 1`) are ordinary inputs.

## The route

From #1065's landing on ERIS (frame 1,043, aboard and flying low), the [ledger's](../../research/mercenary-iii-st/clotho-body-landing-evidence.json) `route` continues with 19 inputs:

| Frames | Input | Effect |
| ---: | --- | --- |
| 1,044; 1,070 | Escape (`$01`); Space (`$39`) | Leaves ERIS for space at frame 1,066 (arrival hold 50); brakes to a stop at `(238082, 63, 718905)`, yaw 683 (same departure as #1084) |
| 1,078–1,101 | stick right (`8`) | Turns onto CLOTHO's bearing (yaw 683 → 21 against ideal 28) |
| 1,154; 1,396 | throttle 0 (`$0B`); Space (`$39`) | Main crossing: reaches `(115063, -2808, -208044)`, 94,700 units from CLOTHO, with −2,808 units of height drift |
| 1,407–1,412 | stick right (`8`) | Re-aims onto CLOTHO (yaw 95) |
| 1,449–1,470 | throttle 7 (`$08`) + stick back (`2`); release + Space (`$39`) | Climbs while closing to `(107743, -523, -219073)`, recovering height drift |
| 1,479–1,480; 1,493; 1,771 | stick left (`4`); throttle 7 (`$08`); Space (`$39`) | Fine-aims (yaw 85) and closes to `(69316, -159, -285472)`, 4,988 units from CLOTHO |
| 1,779–1,783; 1,817 | stick right (`8`); throttle 7 (`$08`) | Final aim (yaw 143) straight into CLOTHO's capture sphere; Body Landing at frame 2,012 |

Because CLOTHO `(65600, 0, -288800)` sits north-west of DION `(72000, 0, -300000)`, ATROPOS `(72000, 0, -302560)` and LACHESIS `(83200, 0, -296800)`, approaching from ERIS `(240000, 0, 720000)` comes in from the north-east and keeps clear of all three neighbours.

## The manual Body Landing

The evidence run (`runs/c-land-evidence`) replays the route with read-only breakpoints at #1065's six landing sites:

| Site | What the capture shows |
| --- | --- |
| `$5A15E` landing entry | Selector 2, Body `$FFFF`, nearest `24` (`$18`, CLOTHO); System `(65810, -159, -288365)` (508.5 units from centre); range float `$00081FC8`; CLOTHO rotation `$5772 = $0313DC6C`; playback 0; arrival hold 0; tick 9,310 |
| `$4EF3C` rotation guard | `d0 = 586`, the longitude `$5A178` stores; `$70A2 = 0`, so the subtraction runs |
| `$5A178` after the point | Longitude `586`, latitude `331` |
| `$5A246` after Body Entry | Body `24`, selector `0`, group `50` (`CLOTHO NEW TOWN`); space position reset to CLOTHO's centre `(65600, 64, -288800)` |
| Frame 2,012 loop top | Aboard, Body `24`, eye X `$0CDC0000`, Y `$01800000`, Z `$02580000`; KEY181 still held (`$84`) |

**The range.** CLOTHO's size word is 16 (`$00101680`, the same as VESTA), so the arrival guard (`$53F3C..$53F70`) requires the range float's high word to be strictly below `16 - 7 = 9`, i.e. 8 or less (~512 units from centre). At frame 2,011 the range float is `$00091010` (high word 9, refused); at frame 2,012 it reaches `$00081FC8` (high word 8) and arms arrival.

**The point.** `R` is the high word of CLOTHO's accumulator `$5772`, `$313 = 787`:

- `X cell = 4 · (586 - 787) mod 4096 = 3,292 = $CDC`;
- `Z cell = 8 · (331 - 256) mod 4096 = 600 = $258`.

Both match the capture (`$0CDC0000`, `$02580000`), and `Y = $01800000`. This is ERIS's formula ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)). `CLOTHO NEW TOWN` sits at `(2421, 300)`, about 919 cells south-west of the landing, so a player flies the Eagle across CLOTHO's surface to reach it.

**The first frames.** The 50-scan arrival hold set on leaving ERIS has long expired (`0` throughout `1,972..2,011`). From frame 2,012 onward the Eagle flies on at yaw `1167` (`143 mod 1024`), speed rising from `$000218FA` to `$000F18FC`, descending slowly with `contact = 0` through frame 2,312 (300 frames after landing, ledger `landing.surfaceTrace`).

## On the crossing

The entire ERIS-to-CLOTHO crossing was traced at every main-loop top from frame 1,040 to 2,014 (`runs/c-cross`; ledger `crossing`), with full RAM captures every 100 frames (`f1100..f2000`):

- **The hold.** Leaving ERIS sets the arrival hold `$71A2` to 50 at frame 1,066. It counts down once per scan and is last non-zero at frame 1,115 (50 scans). No arrival is armed while it runs or after, until CLOTHO.
- **The scan.** The nearest Body moves from ERIS (44) through VESTA (56, frame 1,067), LUCAN (64, frame 1,169), ACHERON (12, frame 1,257), MIDAS (8, frame 1,333), DIALIS (0, frame 1,368), CLOTHO (24, frame 1,384) and briefly LACHESIS (28, frame 1,396) before locking onto CLOTHO (24) from frame 1,470 to the landing at frame 2,012. Neither DION (16) nor ATROPOS (20) is ever selected as nearest, and LACHESIS stays well outside its capture radius.
- **No encounter.** Across all 10 full-RAM samples (`f1100..f2000`), encounter request `$6FF48 = $0000`, encounter bits `$7271 = $00`, and playback `$70A2 = 0`.

## The spin and Dion's cadence

CLOTHO's rotation rate at `$7B02` (`$7AEA + 24`) is `5,546` (`$000015AA`) a tick — about 44% of VESTA's `12,662`, vs ERIS's `321` and DAMOCLES's `186`. Live captures confirm it: between `f2011` (tick 9,305, `$5772 = $0313701A`) and `f2012` (tick 9,311, `$5772 = $0313F216`), the accumulator advances by `33,276 = 6 × 5,546` exactly.

Because `R` is the high word of `$5772`, `R` increments once every `65,536 / 5,546 = 11.82` ticks, and each step moves the landing 4 cells of X — an average shift of **`0.3385` cells per tick** (~1 cell per 2.95 ticks).

**Expected shift in Dion (#1136, #1137).** At this head, `TourcraftSession` cancels arrivals for Bodies without promoted content, and CLOTHO is still waiting on #1135; the CLOTHO landing test and playthrough are follow-up work in #1136 and #1137. Assuming `TourcraftSession` replays the 53-input route frame for frame to CLOTHO's capture sphere — as it already does to ERIS, VESTA and DAMOCLES — it will reach frame 2,012 at System position `(65810, -159, -288365)` and range `$00081FC8`. Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md)'s fixed cadence (11 ticks a frame on foot, 4 flown):

- From ERIS landing (frame 1,043, tick 6,012) to CLOTHO landing entry (frame 2,012, tick 9,310), the original ran `3,298` ticks across 969 flown frames (averaging `3.40` ticks/frame). Counting from source tick 29, the original has elapsed `9,281` ticks.
- Dion will reach frame 2,012 at tick `12,338` (`8,462` at ERIS landing + `969 × 4 = 3,876`), **`3,057` ticks ahead** of the original.
- Seeded from the original's opening CLOTHO phase (`$00027442` in `tourcraft-snapshot-owner-seeds.json`, body index 6), Dion's CLOTHO accumulator at tick `12,338` will be `$04168F76` (`R = $416 = 1,046`) against the original's `$0313DC6C` (`R = $313 = 787`) — a difference of `16,954,122 = 3,057 × 5,546` coming entirely from ADR 0058's cadence.
- With the same longitude (`586`), Dion is expected to land at X cell `4 · (586 - 1,046) mod 4096 = 2,256 = $8D0` against the original's `3,292 = $CDC`: **`1,036` cells west** (`$40C0000`), about a quarter of the way round CLOTHO, with Z (`600 = $258`) unchanged.

As on ERIS (`48` cells), VESTA (`1,676` cells) and DAMOCLES (`64` cells), ADR 0058's fixed cadence stands: once #1135 promotes CLOTHO, #1136's landing test is expected to assert this `1,036`-cell (`$40C0000`) cadence shift against the recorded route, and #1137's playthrough will steer to `CLOTHO NEW TOWN` from wherever Dion lands.

## Body Entry and sky

From the `$5A246` capture, verified against Mercenary III's opening image (`restricted/mercenary-iii-708/presentation/exact2/start.ram`) and Damocles's first world (`restricted/mercenary-iii-1006/damocles-first-world.ram`; ledger `bodyRecord`):

| Field | Mercenary III (live `$5A246` / table) | Damocles (`$5F40..` / `$809C..`) | Diff |
| --- | --- | --- | --- |
| Centre | `(65600, 0, -288800)` | `(-293600, 0, -83200)` | **Differs.** DION's cluster is rotated 90° and its moons flipped relative to DION (`CLOTHO − DION` is `(-6400, +11200)` here vs `(+6400, -11200)` in Damocles; same 12,900-unit separation) |
| Extent (encoded radius) | `$00101680` (size 16, nominal 92,160) | `$00101680` | Same |
| Sea / Body colour (`$7326`) | `$322` (802) | `$322` | Same |
| Land colour (`$70B0`) | `$0555` (from island `$6309E`) | `$0555` (from island `$631A0`) | Same |
| Rotation rate (`$7B02`) | `5,546` (`$000015AA`) | `5,546` (`$000015AA`) | Same (242 s day / 12,100.4 ticks a turn) |
| Sky draw-list pointer (`$6FAA` ← `$7842`) | `$000078C3` → `[0, 116, 28, 20, 16]` (`$FF`-terminated) | `$00008135` → `[0, 116, 28, 20, 16]` | **Relocated by `$872`.** Same 5-Body sky list: DIALIS (0), DAMOCLES (29), LACHESIS (7), ATROPOS (5), DION (4) |
| Sky night (`$6FD8`) / day (`$6FD6`) | `$0001` / `$0001` | `$0001` / `$0001` | Same |
| Environment (`$6FDA..$6FDD`) | `(0, 31, 27, 0)` | `(0, 31, 27, 0)` | Same |
| Island list (`$70AC`) | `$6309E`: one 10-byte record (origin `(2421, 300)`, outline `$060E`, group `50`, land `$0555`; SHA-256 `267f8e75…cfde382f`) | `$631A0`: one 10-byte record with identical SHA-256 and decoded fields | Same |
| Terminator (`$7052` / Damocles `$79BE`) | `$03DC` (`988`, live `$5A246`) | `$00D3` (`211`, [`arrival-poses.json`](../../payload/damocles/arrival-poses.json) `clotho` / `clotho.sav`) | **Differs.** Both Titles compute the sub-stellar longitude from CLOTHO's own centre, which differs between Mercenary III and Damocles |

**Sky draw list clarification.** Issue #1134 noted `$782A + 24` as `0x0`, which reflects reading only the 16-bit high word at `$7842` (`00 00`). Body Entry reads the full 32-bit longword `$000078C3` into `$6FAA` (confirmed live at `$5A246`), matching `m3lab.tourcraft_export.sky_draw_list` and yielding the 5-Body sky list `[0, 29, 7, 5, 4]`.

**No encounter on Body Entry.** `$6FF48 = $0000` and `$7271 = $00` at `$5A246`, and `pc-5a208-encounter.ram` is byte-identical to `pc-5a246-after.ram`: CLOTHO's offset `$18` is not one of the encounter block's four selectors (`$64`, `$68`, `$54`, `$50`).

**Atmosphere note against Damocles.** In Damocles's `damocles.clotho.sav` ([non-Eris workspaces](damocles-non-eris-workspaces.md)), restoring under environment `(0, 31, 27, 0)` presents `NO AIR! YOU CAN SURVIVE FOR TEN SECONDS` and kills the player within ~200 frames. In Mercenary III's live witnesses (`explosive-take`, spanning 2,700 VBLs / 821 frames, and `pcb-door`, 600 VBLs), the player stands and walks on CLOTHO throughout with no suffocation or death trigger.

## Workspace: CLOTHO NEW TOWN and bus 16

CLOTHO has one island: `CLOTHO NEW TOWN`, group 50, origin `(2421, 300)`. Its builder result is the census capture `restricted/mercenary-iii-647/runs/location-census-334983y7/all-groups/group-50.ram` (SHA-256 `88d8e905…aebd578a`, `$4CF0..$50F0` workspace SHA-256 pinned in ledger `workspace`). Its group stream is at `$23767..$238B7` and rebuilds the builder's `$4CF0` workspace with zero mismatches.

**Diff against Damocles's group 50 (`$25B82..$25C69`).** Decoded with #1065's parser (full cell table in `restricted/mercenary-iii-1134/notes/clotho-cells-diff.json`):

- **Identical frame.** Area name (`CLOTHO NEW TOWN`), 2-byte header, all 8 extent runs, and the 9-byte tail are byte-for-byte identical (raw streams retained under `restricted/mercenary-iii-1134/notes/clotho-cells-diff.json`).
- **22 placements on the exact same cells and structure slots:**
  - **20 cells identical** (same structure geometry hash, key byte and `(dx, dz)`), including `PCB POWERGEN` at `01-01` (`$11`, slot 242, byte-for-byte identical to Damocles's slot 242).
  - **`01-00` (`$01`, `BIL INDUSTRIES` vs Damocles's `LLOYDS GP4 INVESTMENT`):** slot 244 (identical alias header, Floors 0–8 using slots `51` and `52×8` in both), but `dx` shifted from `-2` to `-5` and floor geometries 51/52 differ.
  - **`03-07` (`$73`, `CLOTHO SPACEPORT`):** slot 239 (same placement `key=0, dx=63, dz=5`, Floor 0 slot `74`), floor geometry 74 differs.
- **Place labels differ.** Damocles names only two cells (`01-00` `LLOYDS GP4 INVESTMENT`, `02-01` `ACTIVE MARKETING`). Mercenary III names seven: `01-00` `BIL INDUSTRIES`, `01-01` `PCB POWERGEN`, `02-01` `ACTIVE MARKETING`, `03-03` `BUSINESS PARK WEST`, `06-05` `AMPLIN ELECTONICS`, `07-06` `BUSINESS PARK EAST` and `03-07` `CLOTHO SPACEPORT`.

**Bus 16 (`$42B98`).** `m3lab.tourcraft_export.island_services` decodes group 50's pointer `$41866..$41868` to list `$42B98..$42BD8`:

- **One bus:** slot 16 (`rate = 512`, `routeNumber = 13616`, source `$42B98..$42BD6`), **28 waypoints** looping `03-07` (`CLOTHO SPACEPORT`) → `07-06` (`BUSINESS PARK EAST`) → `06-05` (`AMPLIN ELECTONICS`) → `03-03` (`BUSINESS PARK WEST`) → `02-01` (`ACTIVE MARKETING`) → `01-01` (`PCB POWERGEN`) → `01-00` (`BIL INDUSTRIES`) and back to `03-07`.
- **0 taxis, 0 passenger rows.**
- **Witnessed live.** All 18 captures of `explosive-take` (`v6650..v9200`, ledger `explosive.take.busTrace`) record bus 16 circulating across `CLOTHO NEW TOWN`, arriving at `PCB POWERGEN` (`$11`), descending `Y: 25 → 0`, dwelling, rising `Y: 0 → 10 → 25`, visiting `BIL INDUSTRIES` (`$01`), returning to `$11` (`Y: 25 → 20 → 0 → 25`), and continuing north through `$33`, `$63`, `$67` and `$46`. Damocles has no bus service table.

**Location Trigger table (`$238B7..$238BC`).** Read from `[$70FC]` in `group-50.ram` (saved in `restricted/mercenary-iii-1134/notes/clotho-location-triggers.json`, pinned in ledger `workspace.triggers`):

- **One row:** `[cell $01, region 0, floor 0, script 140 ($8C)]` — `BIL INDUSTRIES` (`50:01`, `01-00`), any indoor region, Floor 0. Damocles's group 50 ends immediately with `00` at `$25C69` (0 rows).
- **Script `140` (`$8C`, entry `$761C8`, opening availability `$E0`):** tests flag `$16` (22, Bil barred/fled after Chapter 4) and returns via `$701DD` when set. When flag 22 is clear, `$761CC` executes `set_6FF48 $E3`, writing `$FFE3` into `$6FF48` (launching hostile ATTACK SHIP encounter programme 28), then jumps to the shared epilogue `$766BF`.
- **Deferred under #1133.** Because `tourcraftEncounter.ts` currently rejects hostile encounter programmes outside passive programmes `0` and `36`, script `140` stays unexported under #1133 (tracked in [#1131](https://github.com/odogono/mercenary/issues/1131)).

## Residents

CLOTHO holds 13 residents ([object locations](../dion-object-locations.md)), all indoors in `CLOTHO NEW TOWN`. Damocles places 17 residents on CLOTHO in other slots ([Damocles location ledger](damocles-gamma-system-location-ledger.md)). Readers were swept across all 192 Benson scripts, the Open table (`head.json`), the pickup-response table (`$555EE`), all `abs.w` code operands in `$4BD00..$5C000` into the resident arrays `$581C..$6C1B`, and the world-frontier predicate readers:

| Slot | Name | Place (`group:cell`, Floor) | State (`assoc`) | Readers beyond standard Take/Drop |
| ---: | --- | --- | --- | --- |
| 31 (`$1F`) | `DOOR KEY A` | `BIL INDUSTRIES` (`50:01`, G) | `$05` (`4`) | Door-key predicate `$F0` (e.g. TOLOSA HQ first basement throat) |
| 40 (`$28`) | `BLUE BEACON LOCR` | `BIL INDUSTRIES` (`50:01`, 4) | `$04` (`3`) | Lamp reader `$543F0` (`tst.b $64BE.w`) gates colour-5 BLUE beacons ([#1124](https://github.com/odogono/mercenary/issues/1124) / #1136) — the sole direct `abs.w` resident-array reference to any CLOTHO slot in `$4BD00..$5C000` |
| 42 (`$2A`) | `PROCESSORS DESK` | `ACTIVE MARKETING` (`50:12`, 4) | `$0E` (`10`) | generic |
| 43 (`$2B`) | `PROCESSORS CHAIR` | `ACTIVE MARKETING` (`50:12`, 4) | `$04` (`10`) | generic |
| 71 (`$47`) | `TRANSPORTER a` | `BIL INDUSTRIES` (`50:01`, 1) | `$20` (`5`) | **Heavy** (Take requires POWERGLOVE 157); Transporter rule ([#1055](https://github.com/odogono/mercenary/issues/1055)) |
| 76 (`$4C`) | `EXPLOSIVE` | `PCB POWERGEN` (`50:11`, G) | `$05` (`1`) | generic free Take ([below](#pcb-powergen-and-explosive-76)) |
| 83 (`$53`) | `CUPBOARD` | `ACTIVE MARKETING` (`50:12`, 3) | `$05` (`4`) | generic |
| 87 (`$57`) | `INFO DROID` | `CLOTHO SPACEPORT` (`50:73`, G) | `$04` (`1`) | generic |
| 105 (`$69`) | `PERSONAL HI-FI` | `ACTIVE MARKETING` (`50:12`, 4) | `$04` (`10`) | generic |
| 106 (`$6A`) | `WALL PHONE` | `ACTIVE MARKETING` (`50:12`, G) | `$05` (`4`) | Open row mode 2, document 34 (already in `head.json`) |
| 131 (`$83`) | `ELECTROMAGNET` | `AMPLIN ELECTONICS` (`50:56`, 1) | `$0D` (`5`) | Open row mode 6, index 0 (already in `head.json`) |
| 217 (`$D9`) | `TABLE` | `CLOTHO SPACEPORT` (`50:73`, G) | `$0F` (`1`) | generic |
| 244 (`$F4`) | `CHAIR` | `PCB POWERGEN` (`50:11`, G) | `$04` (`1`) | generic |

No Benson script in the 192-script bank carries an `if_object_held` (`$0C`) or `object_bit` (`$20`) operand for any CLOTHO resident. None is fixed (`$10`), only slot 71 is heavy (`$20`), and none has `association: 9` (Trading Post Purchase).

## PCB POWERGEN and EXPLOSIVE 76

**Keyless ground-floor door (`runs/explosive/pcb-door-*`; ledger `explosive.door`).** `PCB POWERGEN` (`50:11`, `01-01`, structure alias 242 → Floor 0 geometry 77, `$13464`, `structure-013464`, `scale = [-3, -3]`) is a single-floor structure (`G`, building origin `[158764200, 19757364]`) with one attachment: a double-leaf sliding door at slot `596` (`$254`, box `x: [-2700, -2100], z: [300, 1050]`, throat region 6 `x: [-2389, -2201], z: [540, 600]`) whose key field is `null` (keyless).

Witnessed live: stood at exterior region 7 (`v6590`: `rflags = $D000`, `doorway = $000`, local `(-2295, 750)`) with no keys held (`DOOR KEY A` 31 = `$05`, key 32 = `$05`, Carried Stack `[104, 103, 135]`), walking south (`heading 0`, `stick 1` at VBLs 6,600–6,950) passes straight through attachment `$254` into indoor region 22 (`v6700`: `rflags = $8000`, `doorway = $254`, local `(-2295, 120)`, settling at `(-2295, 11)` by `v6780`).

**Damocles counterpart (door — same geometry, inferred).** Damocles places the same structure alias 242 (`structure-013464`, identical geometry hash `7ca322c25421` and placement `key = 0`, `dx = 108`, `dz = -58`) at cell `$11` (`01-01`). The keyless door behavior in Damocles is therefore inferred from that matching geometry (`structure-013464`), not confirmed directly in `clotho.sav` (which stands outdoors at cell `$01` under the 10-second `NO AIR` countdown).

**Free Take of `EXPLOSIVE` 76 (`runs/explosive/explosive-take-*`; ledger `explosive.take`).** `EXPLOSIVE` 76 (`$4C`) resides at `[24, 1, 0, 17]` (`CLOTHO`, `association: 1`, Floor 0, cell `$11`, local `[-1639, 0, 163]`, model `$3180C`) with opening state `$05` (fixed, heavy and held all clear). Because its association is `1` (not `9`), Take does not invoke Trading Post Purchase. The pickup-response table at `$555EE..$555F4` holds only three `(script, slot)` pairs — `(28, 216)`, `(115, 218)`, `(24, 127)` — so slot 76 matches none.

Witnessed live, stood at slot 76 via `destination_commands(76, 0)` and pressing ordinary Take (`$48`) at VBL 6,700:

| Owner | Before Take (`v6650`, frame 186) | After Take (`v6800`, frame 221) | Late (`v9200`, frame 821) |
| --- | --- | --- | --- |
| State `$654E` (`$641E + 4·76`) | `$05` | `$85` (held) | `$85` (held) |
| Residence `$694C..$694F` | `[24, 1, 0, 17]` (`CLOTHO`, `assoc 1`, G, `$11`) | `[120, 1, 0, 16]` (`VOID`) | `[120, 1, 0, 16]` (`VOID`) |
| Carried Stack (`$563E`) | `[104, 103, 135]` | `[76, 104, 103, 135]` | `[76, 104, 103, 135]` |
| Cash BCD (`$72DE..$72E4`) | `005100900000` | `005100900000` (unchanged) | `005100900000` (unchanged) |
| Pickup-response availability (24, 28, 115) | `160, 160, 160` (`$A0`) | `160, 160, 160` (`$A0`) | `160, 160, 160` (`$A0`) |

**Damocles counterpart (`50:11` residents and `EXPLOSIVE` — differs).** Resident placement differs from Damocles: Mercenary III places `EXPLOSIVE` (slot 76) and `CHAIR` (slot 244) at `50:11` Floor 0, whereas the [Damocles location ledger](damocles-gamma-system-location-ledger.md) lists slots 96 (`FIREPLACE`), 116 (`CHAIR`) and 245 (`TABLE`) at `50:11` (`$32:$11`) Floor 0, and [Damocles resident objects](damocles-resident-objects.md) places Damocles's `EXPLOSIVE` on `GAEA` in slot 83 instead.

Taking `EXPLOSIVE` 76 therefore follows the standard rule ([ADR 0075](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md)) with no special-case code.

## Relation to historical R3 CLOTHO reports

The earlier R3 reports ([CLOTHO key31 source](mercenary-iii-clotho-key31-source.md) and [CLOTHO key31 route](mercenary-iii-clotho-key31-route.md), 2026-10-05) investigated #756/#772 (`DOOR KEY A` 31 at `BIL INDUSTRIES` and its return to TOLOSA HQ); their raw captures (`restricted/mercenary-iii-772/clotho-key31/`) were deleted and their tracked ledgers remain only in git history at `ab0d6ddf`.

This report supersedes them for active CLOTHO admission under #1133:

- **Manual arrival and crossing provenance:** replaces the deleted checkpoint-chained `clotho-entry2` branch with a reproducible 53-input cold-boot route (`clotho-body-landing-evidence.json`), live `$5A15E..$5A246` captures, two repeat replays and a full crossing trace retained in `restricted/mercenary-iii-1134/`.
- **Body Entry, sky, cadence and Damocles diff:** establishes the live `$6FAA = $000078C3` 5-Body sky draw list, the expected ADR 0058 phase shift (`3,057` ticks / `1,036` cells west) for #1136/#1137, and the complete ADR 0097 Body-record and group-50 diff against Damocles.
- **Whole-island content and Chapter 6 target:** adds the full 13-resident reader audit, bus 16's decoded route and live `busTrace`, and the live `PCB POWERGEN` keyless-door and `EXPLOSIVE` 76 free-Take witnesses (none of which the R3 reports covered).

What remains documented only in the historical R3 route report (not re-witnessed here, and out of scope for #1133) is live execution of `BIL INDUSTRIES` Location Trigger script `140` spawning ATTACK SHIP actors 56/57, taking `DOOR KEY A` 31 from inside and outside `BIL INDUSTRIES`, and opening the first TOLOSA HQ basement throat with key 31.

## Reproduction

The route was replayed open-loop twice more from a cold boot (`runs/c-repro-a`, `runs/c-repro-b`; ledger `reproduction`), compared at frames 2,011 and 2,012:

- **Replay B (`c-repro-b`)** matches the evidence run with **0 differing game bytes** in `$1000..$7FEFF` (excluding `$3ADB` and `$4145`) at both frames 2,011 and 2,012, and agrees on logical tick (`9,305` / `9,311`).
- **Replay A (`c-repro-a`)** ran one logical tick short (`9,304` / `9,310` against `9,305` / `9,311`, Hatari's host-seeded IKBD jitter seen in #1084 and #1110). Of its 70 differing game bytes at frame 2,012, 1 is the tick (`$53094`), 64 are the Body rotation accumulators (`$575A..$57D9`), 4 are other bytes below `$8000` (`$6F2B`, `$6F36`, `$6F38`, `$727F`) and 1 is above `$8000` (`$5301D`). Its frame word, pose and landing cell `($CDC, $258)` are identical to the evidence run's.

Run `python3 research/mercenary-iii-st/scripts/clotho-body-landing-evidence.py --check` to confirm the ledger against the captures.

## Left open

1. **Flying across CLOTHO's surface to `CLOTHO NEW TOWN`.** The route lands about 919 cells north-east of the town; `PCB POWERGEN`'s door and `EXPLOSIVE` 76 were witnessed from object-destination / pose stands rather than after a surface flight and touchdown.
2. **`BIL INDUSTRIES` Location Trigger script `140` (`$8C`).** Stays unexported under #1133 until hostile ATTACK SHIP encounters (`$FFE3`, programme 28) are ported ([#1131](https://github.com/odogono/mercenary/issues/1131)).
3. **Other CLOTHO residents' mechanics.** `TRANSPORTER a` (71) stays with [#1055](https://github.com/odogono/mercenary/issues/1055); `BLUE BEACON LOCR` (40) is folded into #1136 via [#1124](https://github.com/odogono/mercenary/issues/1124).
