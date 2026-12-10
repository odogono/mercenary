# Mercenary III: every taxi and bus the original offers

Research for [#1259](https://github.com/odogono/mercenary/issues/1259), 2026-12-08. Before Dion ports the remaining services, this report checks every Taxi and Bus the original installs:

1. **Taxis on VESTA and GAEA.** From a natural on-foot state, do the call, destination selection, Start and L behave as on METIS and TOLOSA? What does each taxi group hold?
2. **Buses.** From a natural on-foot state, can the player board a bus with the BUS PASS and leave at a next stop? What does each bus route hold?
3. **The call.** Does a called taxi stop at the caller's cell because of the call or because the player is standing there?
4. **The port.** For every group with services, what differs from METIS?

Each claim is marked **observed**, meaning seen in a run of the original under Hatari, or **static**, meaning read from code or data in a captured RAM image. Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, machine states, decoded route tables, script text and the probe scripts are Restricted Material under `restricted/mercenary-iii-1259/` in the main checkout. Paths below are relative to that directory. The full per-record tables are in `notes/static-census.md` and `notes/summary-tables.md`.

## Outcome

- **The original installs 17 taxis and 32 buses (static).** The taxis are on METIS (group 3), VESTA (5), LOGOS (8), GAEA's CHALDEA METROPOLIS (15), TOLOSA (23) and BACCHUS (24). The buses are on DION (groups 2, 27, 28), ERIS (17, 18, 20, 21) and CLOTHO (50). No group has both. The counts match `islandServices` and `ambientTaxi`.
- **All three rides worked from natural states (observed).** New natural on-foot checkpoints were made on ERIS Capital City, VESTA Politburo City and GAEA CHALDEA METROPOLIS, by player inputs alone from a cold boot. A New Game already carries the TAXICARD and BUS PASS, so no item was granted and no position, clock or inventory was written.
- **VESTA's and GAEA's taxis work as METIS's and TOLOSA's do (observed).** The call is accepted at once, `+` steps the destination list, `*` Starts, and L at the destination sets the player down on foot. The routines are the same, and none tests the Body.
- **Fifteen of the 17 taxis charge a fare (static, observed on VESTA and GAEA).** The record's second long is a fare per tick, taken from cash from boarding until L, including the wait before Start and at the destination. Only METIS and TOLOSA are free, and their scripts say Mr Bil is paying. The VESTA ride cost 113,887.75 and the CHALDEA ride 1,423,250.79.
- **The ERIS bus works (observed).** B boarded a route-15 bus at Capital City's BUS STATION. The BUS PASS panel named the next stop, L asked to leave while the bus was moving, and the game set the player down on foot at the next stop. Cash did not change.
- **A called taxi stops for the call and the player's cell together (observed and static).** Neither alone stops it. The call records no place: the empty fleet halts when one of service slots 16–20 reaches a route point in the cell the player is standing in at that moment. The whole group's fleet halts together.
- **CHALDEA's ten taxis are of three kinds (static, partly observed).** Slots 16 and 17 are robot passenger taxis with destinations and a timed chatter script. Slots 18 and 19 can be boarded but offer no destination. Slot 20 stops for a call but refuses B. Slots 21–25 are traffic only.

## Baseline and method

| Item | Value |
| --- | --- |
| Program | `atarist/Mercenary III.STX`, pinned, as [#1250](mercenary-iii-tolosa-onward-services.md#baseline-and-method) |
| Emulator | Hatari 2.6.1 Homebrew build `47de9d76…2e52331`, the deviation recorded by [the lift report](mercenary-iii-lift.md). All runs were on almere |
| Inputs | Key mailbox `$56726` and stick copy `$7056`, written at the main-loop top `$5A41A` of a numbered game frame `$7180`; only the boot Enter is VBL-keyed |
| Runner | #1250's `seq.py`, copied as `probe/seq.py`, with per-Body drivers in `eris/probe/`, `vesta/probe/` and `gaea/probe/`. The GAEA copy widens the tracked service windows to slots 16–25 |
| Static image | The coherent first top `restricted/mercenary-iii-708/presentation/exact2/start.ram`, read by `probe/static_census.py` |

**Natural** here means that position and clock come only from player inputs. Each route replays an existing Body Landing ([ERIS](mercenary-iii-eris-body-landing.md), then [VESTA](mercenary-iii-vesta-body-landing.md) or [GAEA](mercenary-iii-gaea-body-landing.md)) from a cold boot, then extends it with new inputs. No pose pokes, destination commands or memory writes were used. The census workspace captures (`restricted/mercenary-iii-647/…/group-NN.ram`) hold the same service table and labels, but they are captured before slot 16 is rebound, so they add nothing to the static read.

## Natural on-foot checkpoints

Each checkpoint is a whole-machine statesave from a single cold-boot run. Whole RAM differs between two frame-keyed replays, as #1065 and #1250 found, because Hatari seeds the IKBD clock from the host. The pose, group, cell, Carried Stack and cash repeat.

| Body | Checkpoint | SHA-256 | Frame | State |
| --- | --- | --- | ---: | --- |
| ERIS | `eris/runs/stop-cold/end.sav` | `856850af…0ce4` | 2,540 | Group 18 Capital City, cell `$89` BUS STATION, on foot. Cash `005100900000`, clock 2,026 s |
| VESTA | `vesta/runs/ck/end.sav` | `a07d859f…38d8` | 2,400 | Group 5 Politburo City, cell `$47` (7,4), on foot; route point 0 of taxi slot 17. Carried Stack `0004 B5 68 67 87`, TAXICARD panel active. Clock 1,925 s |
| GAEA | `gaea/ckpt/chaldea-7-12.sav` | `f7374ac5…fc16` | 3,030 | Group 15 CHALDEA METROPOLIS, cell `$C7` (7,12), on foot. Carried Stack 181, 104, 103, 135, TAXICARD panel active. Cash `005100900000`, clock 3,511 s |

The input lists by frame are in `notes/eris.md`, `notes/vesta.md` and `notes/gaea.md`, and as data in each Body's `probe/` directory. In outline:

- **ERIS (observed).** After #1065's landing at frame 1,043, 18 inputs turn the Eagle, dive, brake to a hover, fly level at throttle 7 to cell `09-08` and point straight down. At frame 2,251 the hard-touchdown routine `$58DB6` calls ordinary Leave `$5569E`, so the player is on foot without pressing L. A short walk ends near the cell centre.
- **VESTA (observed).** After #1084's landing at frame 1,247, about 1,400 cells from the city, the Eagle flies across VESTA at throttle 9, levels off, slows, brakes over cell (7,4) at frame 1,878 and dives. The hard touchdown at frame 2,263 again leaves the player on foot.
- **GAEA (observed).** After #1152's landing at frame 1,765, with UR CITY (group 7) bound, the Eagle flies east. CHALDEA (group 15) is bound from frame 2,433. A slow, level descent at throttle 3 makes a gentle contact at frame 2,990, and Space then L at 3,005 leave the craft. A straight dive instead triggers the hard-touchdown exit, as on ERIS and VESTA.

## Question 1: taxis on VESTA and GAEA

### The VESTA ride (observed)

Run `vesta/runs/ride/`, inputs from the checkpoint by frame: `*` 2,402; stick left 2,403–2,433; stick forward 2,435–2,602; B 2,605; `+` 2,625 and 2,635; `*` 2,645; L 2,724.

| Frame | Observed state | Meaning |
| ---: | --- | --- |
| 2,402 → 2,403 | Call `$6EC0` 0 → 1 | Call accepted at once |
| 2,446 | All three taxis halt together, each at a route point; slot 17's point is the player's cell | The fleet stops as one |
| 2,605 | Passenger `$44`, descriptor `$0206`; boarding message "WHERE TO GUV ?" | Admitted to slot 17 |
| 2,625, 2,635 | The destination list holds all eight labels; `+` and `-` cycle it and wrap | Eight choices, against TOLOSA's one |
| 2,645 | Start; script `$6D` plays, "OK - WE'RE ON OUR WAY", and the driver turns his head | Repeatable any-trip record; nothing is consumed |
| 2,692, 2,709 | Points (6,4), (5,4) | En route |
| 2,717 | ELECTION REGISTRAR reached; message "OK - THIS IS IT" | Arrival |
| 2,724 | L: on foot at cell `$45`, region 8 | On-foot exit |

From B to L the clock ran 21 s and cash fell by 113,887.75, which is 1,025 ticks at 111.11.

**The arrival message came from another taxi (observed).** It was slot 16's `$27`, not slot 17's `$2F`. The code at `$51FAA..$51FD4` appears to take the message from whichever taxi steps first once the player's cell equals the destination (static, not tested separately).

### The CHALDEA ride (observed)

Run `gaea/runs/taxi-ride/`, from the checkpoint: `*` 3,035, a walk, B 3,741, `+` 3,760, `*` 3,780, L 4,440.

| Frame | Observed state | Meaning |
| ---: | --- | --- |
| 3,035 | Call set at once | — |
| — | Slot 16 reaches the player's cell and the fleet halts | Slot 16 answers |
| 3,742 | Passenger `$40`, descriptor `$021E`; "SELECT A DESTINATION NOW PLEASE" (`$2E`) | Admitted to slot 16 |
| 3,760 | `+` selects VESTA LINK SPACEPORT (`$70`) from a list of ten labels in route order | Destination chosen |
| 3,780 | Start; script `$59` plays ("… CONFIRMED - THERE SHORTLY"), then a looping six-line robot-driver chatter | Timed-script ring, below |
| — | (7,13), (7,14), back to (7,13), west along row 13, south along column 1, to (0,7) | The long way round |
| 4,389 | Arrival message "WE ARE AT YOUR DESTINATION" (`$1C`) | TOLOSA has no arrival message |
| 4,440 | L: on foot at VESTA LINK SPACEPORT | On-foot exit |

Cash fell from `005100900000` to `004958574921`, 1,423,250.79, which is 6,729 ticks at 211.51. The meter kept running at the destination until L. The clock ran 134 s.

**Boarding needs a slot below 20 (observed and static).** In an exploratory landing at (3,8) (`gaea/runs/c1`, `c6`, from the chained `gaea/ckpt/chaldea-foot.sav`), slot 20 answered the call. B, stood 86 units from it, ran the ten-pass countdown with no admission. For a negative-rate service the admission path accepts only resident indices below 20 ([taxi-journeys admission order](mercenary-iii-taxi-journeys.md)). To board, the player has to stand in a cell that only slots 16–19 visit.

### What the taxi groups hold (static)

Every taxi has rate −1024. The record holds a head, a metadata long (arrival message, boarding message, descriptor) and a second long, which is the fare. Then come its route points.

| Group | Body · settlement | Taxis | Destinations | Narrative key → scripts | Fare per tick |
| ---: | --- | --- | ---: | --- | ---: |
| 3 | METIS MOONBASE | 1 | 3 | `$0E` → `$33`, `$34` once; `$40`–`$42` | 0 |
| 5 | VESTA POLITBURO CITY | 3, each with its own head, messages and narrative key (`$0A`, `$06`, `$42`) | 8 | `$07`–`$0D` once; `$60`–`$6D` | 111.11 |
| 8 | LOGOS CITY | 1 | 7 | `$1A` → `$38`–`$3B` once; `$4D`–`$53` | 1,111.11 |
| 15 | GAEA CHALDEA METROPOLIS | 10 (below) | 10 on slots 16–17 | `$1E` → `$3C` once; `$54`–`$5F` | 211.51 |
| 23 | TOLOSA ENTERPRISE BASE | 1 | 2 | `$12` → `$35` once; `$43` | 0 |
| 24 | BACCHUS WAYSTATION | 1 | 6 | `$16` → `$36`, `$37` once; `$44`–`$4C` | 511.11 |

**CHALDEA's kinds (static).**

| Slots | Route | Metadata | Boarding | Stops for a call |
| --- | --- | --- | --- | --- |
| 16–17 | 96 points, all ten labels | Messages `$1C`/`$2E` | Yes (slot 16 observed) | Yes (observed) |
| 18–19 | One shared 48-point loop, no labelled cell | `$0000021E`: boarding message 0 "LOCKED" | Yes, but with no destination there is no Start, and the fare runs until L | Yes |
| 20 | As 18–19 | As 18–19 | No: index not below 20 (observed) | Yes (observed) |
| 21–25 | Perimeter ring, no labelled cell | As 18–19 | No | No: only slots 16–20 can trigger the stop (Question 3) |

**CHALDEA's robot chatter (static, observed in part).** Each of scripts `$55`–`$5E` ends with opcode `$26`, which schedules a continuation 1,000 ticks later. The six continuations at `$717FA..$718BF` form a ring, each 750–1,250 ticks after the last. Each runs only while the player is still a taxi passenger, says one line and sets a robot cabin sequence from `$0434..$0470`. The ride observed the chatter. With 96-point routes and a fare per tick, the robot taxi is written to take the long way round.

**VESTA's narrative reads campaign flag 10 (static).** With the flag clear, `$07` and `$08` play in full and `$0B`–`$0D` and `$6D` say nothing. Flag 10 is the election registration flag ([VESTA report](mercenary-iii-vesta-body-landing.md)). The ride's `$6D` spoke, so the observed run does not test the clear-flag branch.

**LOGOS and BACCHUS are TOLOSA's mechanism plus a fare (static).** They have one taxi each, labelled destinations, a once-only first-trip chain and repeatable driver lines, and no cash opcodes in their scripts. The fare path is the one observed on VESTA and GAEA, so neither was ridden.

**The fare (static, observed on VESTA and GAEA).**

- At admission `$51A26` copies the record's second long to `$6EC6`.
- The unpaused VBL handler calls `$5157E` every tick. While `$6EC6` is nonzero it BCD-subtracts it from cash `$72DE..$72E3`; the cash's last two digits are hundredths.
- Admission does not test cash. If cash runs short, `$5159E` sets it to zero, clears passenger, Start and fare, and puts the player down wherever the taxi is.
- L at the destination (`$55754`), ordinary Leave (`$556C4`) and `$5159E` clear the fare.

## Question 2: the ERIS bus

### The ride (observed)

Run `eris/runs/ride/`, from the checkpoint: cursor left at 2,542 and 2,545 and Enter at 2,548 to make the BUS PASS active; turn right 2,550–2,575; walk 2,576–2,621; B 2,760; L 2,950.

| Frame | Observed state | Meaning |
| ---: | --- | --- |
| 2,542–2,548 | BUS PASS at the head and active | Selected from the Carried Stack |
| 2,760 | B admitted on the same frame: bus counter 29, proximity 9 | The counter has to be 2–30 and the proximity 9 or less |
| 2,760 | Passenger `$40` on slot 16, route "15"; descriptor and fare 0 | Aboard |
| 2,760 | Admission runs the next-stop routine; the BUS PASS panel shows "WILMOT AD AGENCY / NEXT STOP" | The next-stop request needs no key |
| 2,950 | L sets `$717C` to 1 while the bus is moving | Unlike the taxi, there is no wait-at-stop test |
| 3,137 | After eight route segments, `$51D72` sets the player down on foot at `09-14` WILMOT AD AGENCY; `$717C` stays 1 | Exit at the next stop |

The lettering token `$9E` holds "15" while the bus is drawn, and "15" is visible on the bus in `eris/runs/ride/exited.png`. Cash did not change. The clock ran at the plain rate, 110 s over 376 frames.

**Two failed boarding attempts (observed).** Facing away from the bus, the selected candidate was a null resident, or the bus at proximity 10, so B admitted nothing (`eris/runs/r1`). Facing the bus at proximity 9, all ten passes ran while the bus counter stood at 31, just outside the window (`eris/runs/r2`).

**A Location Trigger fired during the ride (observed).** The route passes cells (9,10) and (9,12), two of the location-trigger cells [#1065](mercenary-iii-eris-body-landing.md) lists, and script `$88` ran: "NEWSFLASH - AIR TRAFFIC CONTROL ALERT!" and "P C BIL FORCES ON EXERCISE MANOUVRES". It wrote the encounter request word `$6FF48` and set flag `$23`, and dark craft were visible after the exit. The trigger answers the player's cell, so a ride sets it off as walking would. The run did not follow the encounter past frame 3,400. A taxi ride does the same: script `$89` started on a CHALDEA ride through `$77` ([#1265](mercenary-iii-taxi-location-triggers.md)).

**Repeat (observed).** Two rides from the same `.sav` ended in byte-identical RAM. A cold-boot replay through the ride matched the track in pose, passenger, leave flag, location, next stop and cash.

### Where a bus stops (observed and static)

At BUS STATION a bus stopped about every 200 frames and waited 65, at one of three points depending on direction, all in cell `09-08`. Statically, an empty bus stops at whatever route point is in the player's cell (`$51DD2`), with no call and no test of the stop marks. The stop marks (control 8 on groups 27 and 28, `$A`/`$B` elsewhere) matter only for setting a passenger down after L.

### What the bus routes hold (static)

Every bus has rate +512, a two-character lettering and a route. None has a fare, boarding message, narrative or script. They differ only in route data, lettering and the speed controls on their points.

| Group | Body · settlement | Buses (lettering) | Points | Stop labels |
| ---: | --- | --- | ---: | ---: |
| 2 | DION BIRMINGHAM ISLAND | 9: 11 ×2, 30, 34, 09 ×2, 47 ×2, 23 | 54; 108 for route 23 | 33 |
| 17 | ERIS VELOS CITY | 2: 17, 24 | 16 | 12 |
| 18 | ERIS CAPITAL CITY | 12: 15 ×4, 12 ×4, 29 ×4 | 38 | 22, 19 on a route |
| 20 | ERIS BARE ISLAND | 2: 07 ×2 | 20 | 6, 5 on a route |
| 21 | ERIS KEY WEST | 4: 25 ×2, 36 ×2 | 20 | 9 |
| 27 | DION NORTH | 1: 42 | 24 | 11 |
| 28 | DION EAST | 1: 43 | 24 | 13 |
| 50 | CLOTHO NEW TOWN | 1: 50 | 28 | 7 |

A few labelled cells are passed without a stop: CONNECTION 11 47 and CONNECTION 11 30 34 on group 2, MOORBY SCH OF FLYING and HICKSTOWN AREA on group 18, and DION EAST's four AQUIRED FOR CLIENT.

## Question 3: why a called taxi stops

**Answer: the call and the player's cell together (observed and static).** The call is a flag, not a place. The empty fleet halts at the first route point that a taxi in slots 16–20 reaches in the cell the player is standing in, and only while the call is set. The call stays set until admission or Start.

| Run | Call | Player | Result |
| --- | --- | --- | --- |
| `call-cell/runs/nocall` | None | In (1,0), route point 0 | The empty taxi reached (1,0) six times, every 116 frames, and never stopped |
| `call-cell/runs/scout-z` | None | In (1,1), route point 13 | Passed at 1,694 and 1,810 without stopping |
| `call-cell/runs/call-11` | `*` at 1,910 | In (1,1) | Stopped at point 13 at 1,926, dwell 2 at 1,948, and waited; never went on to (1,0) |
| `call-cell/runs/call-00-return` | `*` at 1,911 | In (0,0), off the route, then back in (1,0) at about 2,476 | Lapped about nine times without stopping; stopped at (1,0) on the next pass after the player returned |
| `vesta/runs/nocall` | None | In (7,4) as slot 17 passed through | No taxi stopped through frame 2,900 |
| `vesta/runs/call2470` | After slot 17 had left (7,4) | In (7,4) | All three taxis stopped together when slot 16 reached the caller's cell |

The TOLOSA runs start from #1250's on-foot checkpoint (`restricted/mercenary-iii-1250/runs/checkpoint/end.sav`). Run `call-cell/runs/call-00` under-turned on the way back, so only its no-stop laps before frame 2,400 count.

**The code (static, `call-cell/dis-call-stop.txt`).**

- The call leaf `$4DBCA` only writes `$6EC0` = 1.
- At each new route point `$51F40` sets the dwell `$6EB6` to 35. On the next pass the taxi branch keeps that dwell, and so descends and waits, only if the call is set (`$51ECE`) and `$71F6` is negative (`$51ED4`). Otherwise `$51EDA` resets the dwell and the taxi drives on.
- `$71F6` is cleared before each move (`$51F02`). After each move `$59E90` compares the service's cell with the player's location byte `$71F5`. A match sets `$71F6` to `$FFFF` for slots 16–20, and only bit 0 for higher slots.
- `$71F6` and the dwell are shared by the group, so in a group with several taxis any of slots 16–20 in the player's cell stops the whole fleet. VESTA's run showed this.

## Question 4: what each group needs for a port

What differs from METIS's taxi:

| Group | Kind | Differs from METIS | Evidence |
| ---: | --- | --- | --- |
| 3 METIS | Taxi | Reference | Observed ([#615](mercenary-iii-taxi-journeys.md)) |
| 23 TOLOSA | Taxi | Route, labels, scripts; no arrival message | Observed ([#1250](mercenary-iii-tolosa-onward-services.md)) |
| 5 VESTA | Taxi ×3 | Three records with their own heads, messages and narrative; eight destinations; fare 111.11; narrative reads flag 10 | Observed (slot 17), static (16, 18) |
| 8 LOGOS | Taxi | Route, labels, scripts; fare 1,111.11 | Static |
| 15 CHALDEA | Taxi ×10 | Three kinds; robot timed-script ring and cabin sequences; fare 211.51; only slots below 20 board | Observed (slots 16, 20), static (rest) |
| 24 BACCHUS | Taxi | Route, labels, scripts; fare 511.11 | Static |
| 18 ERIS Capital City | Bus ×12 | Not a taxi: no call, no destination, no fare or script; stops for the player's cell; L asks for the next stop | Observed (slot 16, route 15), static (rest) |
| 2, 17, 20, 21, 27, 28, 50 | Bus | As group 18, with their own routes and lettering | Static; 27 seen after a relocation in [services progression](mercenary-iii-services-progression.md) |

**Notes for the port:**

- **A called taxi** should stop at the first route point in the player's current cell reached by any service in slots 16–20, halt the group's whole fleet, and keep the call until admission or Start. With no call it should never stop for a player on foot. Dion's `stepTaxi` in `web/src/dion/service.ts` already tests the call and the taxi's own cell, which is right for a group with one service.
- **Fares** need the per-tick charge, the zero-cash ejection and the three exits that clear the fare.
- **Buses** need admission (B with the bus counter 2–30 and proximity 9 or less), the next-stop panel, L at any time and the set-down at the next marked stop. Empty buses stop for the player's cell. Location Triggers keep firing while the player rides a bus or, as [#1265](mercenary-iii-taxi-location-triggers.md) observed, a taxi.
- **CHALDEA** needs a per-slot rule for boarding and stopping, which `islandServices` does not carry.

## Port content and what is already exported

`programmes.json` is `payload/dion/tourcraft/presentation/programmes.json`; `head.json` is `payload/dion/tourcraft/presentation/head.json`.

| Group | Route table | Labels | Narrative and scripts | Fare | Exported now | Missing for a port |
| ---: | --- | --- | --- | --- | --- | --- |
| 3 METIS | `$41F18..$41F58` | 4, 3 on the route | Key `$0E`; `$33`, `$34`, `$40`–`$42` | 0 | `islandServices` (#1263), checked against `payload/dion/service.json`; every Driver Script (#1262); `head.json` labels | Nothing |
| 23 TOLOSA | `$42AC8..$42AF2` | 2 | Key `$12`; `$35`, `$43` | 0 | `ambientTaxi`; `head.json` labels | Narrative and scripts |
| 5 VESTA | `$41F5A..$4203E` | 8 | Keys `$0A`, `$06`, `$42`; blocks `$4187C..$41920`, `$41A00..$41A54`; scripts `$07`–`$0D`, `$60`–`$6D` | 111.11 | `islandServices` route, metadata and fare (`price`); `head.json` labels | Narrative, scripts, cabin sequences, fare charging |
| 8 LOGOS | `$42040..$4208C` | 7 | Key `$1A`; block `$41974..$419A0`; `$38`–`$3B`, `$4D`–`$53` | 1,111.11 | As VESTA | As VESTA |
| 15 CHALDEA | `$42580..$42A78` | 10 | Key `$1E`; block `$419A0..$41A00`; `$3C`, `$54`–`$5F`; continuations `$717FA..$718BF`; cabin `$0434..$0470` | 211.51 | As VESTA; all ten slots exported alike | As VESTA, plus the per-slot boarding and stopping rule and the timed-script ring |
| 24 BACCHUS | `$42AF2..$42B26` | 6 | Key `$16`; block `$4193C..$41974`; `$36`, `$37`, `$44`–`$4C` | 511.11 | As VESTA | As VESTA |
| 2 DION | `$41AA8..$41F16` | 33 | None | 0 | `islandServices` in full; `head.json` labels | Bus runtime |
| 17 ERIS | `$42A7A..$42AC6` | 12 | None | 0 | As group 2 | Bus runtime |
| 18 ERIS | `$4208E..$42466` | 22 | None | 0 | As group 2 | Bus runtime |
| 20 ERIS | `$42468..$424C4` | 6 | None | 0 | As group 2 | Bus runtime |
| 21 ERIS | `$424C6..$4257E` | 9 | None | 0 | As group 2 | Bus runtime |
| 27 DION | `$42B28..$42B5E` | 11 | None | 0 | As group 2 | Bus runtime |
| 28 DION | `$42B60..$42B96` | 13 | None | 0 | As group 2 | Bus runtime |
| 50 CLOTHO | `$42B98..$42BD6` | 7 | None | 0 | As group 2 | Bus runtime |

## Corrections to earlier reports

These reports keep their dated scope. Read them with these corrections:

- [Taxi journeys](mercenary-iii-taxi-journeys.md) puts the taxi metadata at `$6DA0`. It is at `$6D60`, and `$6DA0` holds the fare. [Dion object geometry](dion-object-geometry.md) calls the fare "a long `$6DA0`", and the exporter names it `price` with no unit; it is BCD hundredths of cash per tick.
- [Services progression](mercenary-iii-services-progression.md) says group 2 has "two vehicles for route 11, route 30 and route 47". It has 11 ×2, 30, 34, 09 ×2, 47 ×2 and 23.

## Not settled

- Routes 12 and 29 on ERIS, and the other bus groups, were not ridden. Their records differ only in data.
- VESTA slots 16 and 18, CHALDEA slots 17–19, LOGOS and BACCHUS were not ridden.
- CHALDEA's once-only first-trip script `$3C` and VESTA's clear-flag-10 branch were not observed.
- The zero-cash ejection was read, not observed.
- The encounter that script `$88` requests on ERIS was not followed past frame 3,400.
- The source of the arrival message in multi-taxi groups was read from code and seen once, not tested separately.
