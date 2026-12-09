# Mercenary III: the TOLOSA taxi and the TOURCRAFT return flight

Research for [#1250](https://github.com/odogono/mercenary/issues/1250), 2026-12-08. A New Game player whom the TOURCRAFT has set down on foot at TOLOSA `01-00` has no way on in Dion. This report asks what the original offers at that point:

1. **TOLOSA taxi.** Can the player select the TAXICARD, Call (`*`), board the taxi that comes and ride it to a destination?
2. **TOURCRAFT return.** Can the player board resident 13 again on TOLOSA with B, and does service row `$51AEE` play control stream `$66E4E` back to METIS?

Each claim is marked **observed**, meaning seen in a run of the original under Hatari, or **static**, meaning read from code or data in a captured RAM image. Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots, machine states and the probe scripts are Restricted Material under `restricted/mercenary-iii-1250/` in the main checkout. Paths below are relative to that directory. No runtime, payload or glossary change accompanies this report.

## Outcome

- **The TOLOSA taxi works (observed).** From the on-foot checkpoint, `*` sets the call flag at once. The empty taxi runs its loop and stops at route point `(1,0)`, the spaceport cell, 82 frames later. Walking to it and pressing B admits the player as passenger `$40`. `+` selects P C BIL HQ BUILDING, the only destination on offer. `*` starts the ride, which follows six route segments to `02-01`. L at dwell 2 sets the player down on foot there. Cash does not change. The ride plays first-trip script `$35`, and then consumes it.
- **TOLOSA's route has 14 points and two labelled stops (static).** The stops are TOLOSA SPACEPORT (`$01`) and P C BIL HQ BUILDING (`$12`). From either one, the other is the only choice. In the evidence run all 14 points are traversed: the occupied ride covers points 0–6 and the empty taxi covers the rest.
- **The TOURCRAFT return works (observed).** At the checkpoint, resident 13 is already the selected candidate. Proximity exponent 5 needs no walking, so one B admits the player through `$51AEE`. Pilot script `$2A` starts, and `$52742` sets playback `$70A2` to 1 with the stream origin at `$66E4E`. The craft leaves TOLOSA for space at post-launch frame 100. Its Body Landing on METIS comes at frame 351 and is followed by Body Entry into group 3. It touches down at the spaceport at frame 820. The recorded L at stream frame 856 makes the automatic exit to foot at frame 857, at METIS SPACEPORT `02-00`.
- **Effects (observed).** Cash stays at `005100900000`. Elapsed time goes from 14,877 to 27,639 seconds, which is 3 h 32 min 42 s against the pilot's advertised "3 HOURS 10 MINUTES". The script-flag long is the same before and after. Resident 13's Object Residence moves from TOLOSA to METIS cell `02`. Script `$2A` stays available (`$C0`).
- **No refusal was met and no synthetic control was run.** Every input was an original key or stick write.
- **The rebuilt checkpoint hash differs from the recorded one, as expected.** It reaches the documented on-foot TOLOSA group 23 `01-00` state: the same eye, yaw, Body, cell, Carried Stack and cash. Its RAM SHA-256 is not the hash `mercenary-iii-tolosa-hq-route.md` records for `transport-34000`. That checkpoint came from a different Hatari build and an eleven-tick instrumented cadence, and two frame-keyed replays here also differ from each other in whole RAM ([below](#the-rebuilt-checkpoint)).

## Baseline and method

| Item | Value |
| --- | --- |
| Program | `atarist/Mercenary III.STX`, SHA-256 `4e8b7412…b18b62c` (pinned, verified on almere) |
| TOS | `emutos206.img`, SHA-256 `154803e3…78939d5` (pinned, verified on almere) |
| Emulator | Hatari 2.6.1 Homebrew build `47de9d76c6d40520d0cbe26e31d14809a8768875c18632410e4c503532e52331`, not the pinned `05723606…`. This is the deviation recorded by [the lift report](mercenary-iii-lift.md) and used by [ERIS](mercenary-iii-eris-body-landing.md#baseline-and-method) and VESTA. All runs were on almere |
| Machine flags | `m3lab.route.hatari_args`, unchanged |
| Inputs | Key mailbox `$56726` and stick copy `$7056` only. Each in-game input is written at the main-loop top `$5A41A` of a numbered game frame `$7180` (see [Live runs](../../research/mercenary-iii-st/README.md#live-runs)) |
| Disassembly | Capstone 5.0.7 via `research/mercenary-iii-st/scripts/m68dis.py`; scripts and texts are decoded by `m3lab.scripts` and `m3lab.text` |
| Probe | `probe/seq.py` (SHA-256 `67385b66…a2e`) extends `m3lab.route` in three ways. Its steps run in the order given, because `$52742` restarts the frame counter at each TOURCRAFT launch. A persistent loop-top dump adds the service, panel, cash, clock and resident windows. The end can `statesave` a whole-machine checkpoint. `probe/cont.py` (`b4452184…f8`) and `probe/tour.py` (`ed108b73…e9a2e`) continue from that checkpoint |

`*`, B, `+` and L are scancodes `$66`, `$30`, `$4E` and `$26`. Positions are raw eye longs `$7146/$714A/$714E`. Headings are `$7136`. Cell codes are `Z<<4|X`, as in `$71F5`.

## The rebuilt checkpoint

`restricted/mercenary-iii-772/transport-34000` is missing from both machines, so the checkpoint was rebuilt from the 14-input New Game route in [services progression](mercenary-iii-services-progression.md#natural-metis-spaceport--tolosa).

1. **VBL reference (observed).** `probe/ref_vbl.py` replays the documented VBL schedule through `m3lab.boot.Plan` on almere. By VBL 35000 it is on foot at TOLOSA `[179475394,63,102992879]`, yaw 64889, cash `005100900000`: the documented endpoint (`runs/ref-vbl-dv_mtqbm/`).
2. **Frame map (observed).** `probe/map_vbl.py` repeats that schedule while dumping every loop top, and records the game frame that read each input (`runs/map-vbl/`).
3. **Frame-keyed rebuild (observed).** `probe/checkpoint.py` (`ffab3e97…3ac`) keeps the first Enter VBL-keyed at 6000, because it lands before the gameplay inputs and activates the TAXICARD. The other thirteen inputs are keyed by frame: `*` 217, stick forward 442–504, B 510, `+` 585 and 610, `*` 635, L 1622, stick left 1719–1761, stick forward 1764–1799, B 1804. The launch restarts the frame counter. The automatic exit to foot at TOLOSA comes at post-launch frame 928, after the stream's recorded L. The checkpoint is the loop top of post-launch frame 950, about VBL 34030, near `transport-34000`'s VBL.

| Artifact | SHA-256 | State |
| --- | --- | --- |
| `runs/checkpoint/end.ram` | `5735724125edb68a5eef52c45dc3220749cba1f33929bc5c4089ebde01fbff5e` | Frame 950: TOLOSA Body `$64`, group 23, cell `$01`, region 6, on foot (selector 1, slot `$FFFF`), eye `[179475394,63,102992879]`, yaw 64889 (`$FD79`), Carried Stack count 3 with head `$68` (TAXICARD), TAXICARD panel `$68050400`, cash `005100900000`, 14,876 s |
| `runs/checkpoint/end.sav` | `4f7625fad0441726d60160c463f2333caef19b5443f67dca1d5924a7e0e1295d` | The whole machine that every probe below restores |
| `runs/checkpoint-repeat/end.ram` | `47321feb96e129360ea3105690fc22ef0a6bbb0bf3ae29e46fd7c458438f467e` | Second frame-keyed replay: same pose, cash, clock and fields as above, different whole RAM |
| `transport-34000` RAM (recorded, missing) | `b5dbaaf62840925bfa6b94393334157e50baa80dc932f6419d7eb482f8388db6` | [TOLOSA HQ route](mercenary-iii-tolosa-hq-route.md#ordinary-prefix-and-instrumentation): same eye and raw yaw, at its own frame 1201 |

**Hash outcome.** The hashes differ. The settled plan accepts that, because the state is the natural on-foot TOLOSA group 23 `01-00` state: eye, raw yaw, Body, group, cell, Carried Stack, TAXICARD descriptor and cash all match the recorded checkpoint. Two causes are visible:

- `transport-34000` was cut under R3's instrumented eleven-tick cadence with the pinned Hatari, so its frame number (1201) differs.
- Hatari seeds the IKBD clock from the host, which leaves whole RAM unequal across two frame-keyed replays even here.

Both probes below restore the same `runs/checkpoint/end.sav`.

## Question 1: the TOLOSA taxi

### Observed ride

Run `runs/taxi-ride/`, inputs from the checkpoint by frame: `*` 952; stick left 1040–1053, which turns the 10-bit yaw `$7136 & $3FF` from 377 to 169; stick forward 1054–1178; B 1180; `+` 1200; `*` 1210; L 1520. The text track is `runs/taxi-ride.txt`.

| Frame | Observed state | Meaning |
| ---: | --- | --- |
| 952 → 953 | Call `$6EC0` 0 → 1; TAXICARD panel already active, reveal countdown `$53950` 0 | Call accepted at once. The card stays activated from METIS |
| 953 → 1012 | Empty taxi (resident 16, rate −1024) runs route points 7…13 and 0, one segment about every four frames | The far-away empty taxi moves in batches, as on METIS |
| 1012 → 1034 | Stops at point 0, `(1,0)`, at `[$0AB28000,0,$06238080]`; counter `$6EB6` 35 → 2; call still 1 | Waiting at dwell 2, about 5,800 units from the player |
| 1180 → 1181 | B: retry countdown 10 → 9, then passenger `$6EB0` = `$40`; call cleared. The candidate before B was resident `$40` with packed proximity `$00061F98` | Passenger admission through the deferred B path `$5546C`/`$519A2` |
| 1182 | Eye snaps to the taxi `[$0AB28000,$3F,$06238080]`, yaw `$0300`; descriptor `$6ECE` = `$0212` | Aboard |
| 1200 → 1201 | `+`: destination list `$7522` = `01 12 00`, cursor `$7523`, selected `$12`, label pointer `$22EF7` (P C BIL HQ BUILDING) | The only selectable destination |
| 1210 → 1211 | `*`: Start `$6EBE` = 1. Script `$35` availability `$80` → `$00` by frame 1215 | Start commits, and first-trip script `$35` plays once |
| 1257…1443 | Location `$71F5`: `$02` 1257, `$03` 1282, `$04` 1314, `$14` 1377, `$13` 1426, `$12` 1443 | Route points 1–6 in order |
| 1473 | Destination and Start cleared at `[$0AB37F80,…,$06248000]`, yaw `$0200` | Destination point reached |
| 1495 | Height descent done; counter 2 | Settled dwell |
| 1520 → 1521 | L: passenger 0, on foot (selector 1) at `[$0AB37F80,$3F,$06248000]`, yaw `$0200`, cell `$12`, region 23 | On-foot exit at P C BIL HQ BUILDING |
| 1521 → 1598 | The empty taxi leaves and circulates again: points 8…13, 0…5, passing `(1,0)` without stopping (call 0) | Loop resumes |

Cash stays at `005100900000` in every capture. Elapsed time goes from 14,877 s to 14,997 s, a plain-rate 120 s. No message requests the destination when it is reached, which agrees with the zero first metadata byte below. During the ride the message gate `$723A` toggles as script `$35` writes its lines.

Whether the empty taxi stops at `(1,0)` because of the call, or because the player stands in that cell, is **not settled**. After the exit it passed `(1,0)` without stopping, with call 0 and the player elsewhere. Both conditions changed at once, so that does not separate them.

### Code paths (static, matching METIS)

The four routines below have the hashes the [METIS taxi report](mercenary-iii-taxi-journeys.md#reproduction-details-and-evidence-ledger) and [services progression](mercenary-iii-services-progression.md#provenance-and-validation) record; the B routine `$55474..$5554E` is recorded in the [TOURCRAFT playback report](mercenary-iii-tourcraft-playback.md). They are the same routines that served METIS. None of them tests the Body.

| Range | Role | SHA-256 |
| --- | --- | --- |
| `$4D830..$4D888` | Active-input dispatcher: TAXICARD `$68` goes to `$4DB7C` | `89352d44…ba628` |
| `$4DB7C..$4DD3A` | Call (`$4DBCA`), select (`$4DCD6`/`$4DD08`), Start (`$4DBE2`), destination list (`$4DC9C`), label (`$4DD24`) | `5ac18a5a…aa70` |
| `$51BEE..$51CA2` | Group service setup from `$41800`, slot 16 onwards | `6a0d07f0…d26a` |
| `$55474..$5554E` | Ordinary B; service indices 16–27 fall back to `$5546C` | `332a809e…dbca` |

The call leaf needs only negative rate `$6CBC` and on-foot selector `$7122` = 1.

### TOLOSA's route table (static, with observed traversal)

Group 23's entry in `$41800` is at `$42AC8` (`$42AC8..$42AF2`, SHA-256 `ebb757cb…5f82`, the same bytes as Dion's exported `ambientTaxi`). It holds one record, slot 16:

- rate −1024, a taxi;
- metadata long `$00280212`: no destination message (byte 0 is 0), boarding message `$28` "WELCOME - PLEASE SELECT YOUR DESTINATION", descriptor `$0212`;
- second long 0;
- 14 route points, then the negative terminator.

There are no other taxi or bus records in group 23.

| # | Cell (X,Z) | Label | Observed |
| ---: | --- | --- | --- |
| 0 | (1,0) | TOLOSA SPACEPORT | Waiting point, boarding |
| 1 | (2,0) | — | Occupied, frame 1257 |
| 2 | (3,0) | — | Occupied, frame 1282 |
| 3 | (4,0) | — | Occupied, frame 1314 |
| 4 | (4,1) | — | Occupied, frame 1377 |
| 5 | (3,1) | — | Occupied, frame 1426 |
| 6 | (2,1) | P C BIL HQ BUILDING | Occupied, frame 1443; destination and exit |
| 7 | (2,2) | — | Empty only |
| 8 | (2,3) | — | Empty only |
| 9 | (2,4) | — | Empty only |
| 10 | (1,4) | — | Empty only |
| 11 | (1,3) | — | Empty only |
| 12 | (1,2) | — | Empty only |
| 13 | (1,1) | — | Empty only, then wraps to 0 |

The full decoded record, with each point's cell code and control nibble, is kept in `restricted/mercenary-iii-1250/notes/tolosa-route-table.md` (SHA-256 `5740ca7b…fad1`).

TOLOSA's label table is at `$7100` → `$22ECD` (`$22ECD..$22F0C`, SHA-256 `dbe11c16…da70`). Its header is "ENTERPRISEBASE" and it has two records: `$01` TOLOSA SPACEPORT and `$12` P C BIL HQ BUILDING. Selection skips the current location, so:

| From | Offered | Route used | Script | Status |
| --- | --- | --- | --- | --- |
| TOLOSA SPACEPORT `$01` | P C BIL HQ BUILDING only | Points 1–6, six segments | First trip `$35`, then `$43` | **Observed** (first trip) |
| P C BIL HQ BUILDING `$12` | TOLOSA SPACEPORT only | Points 7–13 then 0, eight segments | `$43` (`$35` names only spaceport → HQ) | **Static** |
| Any other cell | Both labels | Onward along the loop | `$43` | **Static** |

### Taxi narrative (static; the first record observed)

Narrative records for descriptor `$12` sit at `$41934..$4193C` (SHA-256 `048ef0bb…d0e`). Origin and destination are stored nibble-swapped:

- `$12 $10 $21 $35`: spaceport → HQ, script `$35`;
- `$12 $00 $00 $43`: any trip, script `$43`.

Script `$35` (`$70A1E..$70B10`, SHA-256 `77bfee36…553d`) has availability `$80`, so it runs once. It was observed to run and be consumed. It greets the player as Mr Bil's guest on the short drive to his headquarters and ends "DO PLEASE GO STRAIGHT INTO RECEPTION".

Script `$43` (`$70B10..$70B9D`, SHA-256 `820560dc…75c8`) has availability `$C0`, so it repeats. It opens "HELLO AGAIN MERCENARY" and treats the player as still Mr Bil's guest. Both full transcripts, with `$2A`'s below, are in `restricted/mercenary-iii-1250/notes/scripts-2A-29-35-43.txt`.

Neither script contains an account, cash or flag opcode beyond the shared message and epilogue routines `$766BF..$76721`. The outward pilot script `$29`, which Dion already plays, ends with "ON LEAVING - PLEASE CALL MR BIL'S TAXI SERVICE". This taxi is the onward service that line points to.

## Question 2: the TOURCRAFT return

> **Strict timing:** [the strict atomic measurement](mercenary-iii-tourcraft-return-timing.md) (#1254) confirms this run's frames and exit pose. It measures the clock gain as +12,563 s, not +12,762 s, and gives the pilot `$2A` request frames that Dion is tested against.

### Observed flight

Run `runs/tourcraft-return/`, text track `runs/tourcraft-return.txt`. The one input is B at frame 952, with read-only PC captures. `runs/t6-tour/` is an earlier identical replay. Its `admit`, `launch` and `before-b` RAM hashes are identical, and its endpoint is the same.

| Point | Observed state |
| --- | --- |
| Before B (frame 951) | On foot; candidate `$71DE` = `$34` (resident 13), packed proximity `$00051F7E` (exponent 5); resident 13 at `[179475394,0,102992879]` |
| Admission `$55522` (`admit.ram`) | Reached after the index 12–15 branch's nonzero-cash test. `refuse-cash` (`$5544C`) never fired |
| Script start `$55A1A` | Exactly one start in the whole flight, with `d1 = $2A` |
| Launch `$52742` (`launch.ram`) | Playback `$70A2` ← 1; frame `$7180` ← 0; origin `$709E` = `$66E4E`; passenger `$6EB2` = `$34`; selector/slot `0/1` |
| Post-launch frame 2 (`p2.ram`) | Eye `[179475797,63,102992363]`, yaw 64890, from the stream header; System `[1666000,64,1817600]`; stream cursor `$66E64` |
| Frames 21–99 | Climb out over TOLOSA, Body `$64`, group 23 |
| Frame 100, space entry `$56B28` | Selector 2, Body `$FFFFFFFF`, landing hold 50; System eye `[1665932,64,1817664]` by frame 101 |
| Frames 101–350 | Space flight. Elapsed seconds jump with the space-pass clock rate (`$6F26` up to 21,760): 14,895 → 27,542 |
| Frame 351, Body Landing (`landing-entry.ram`, `rotation-guard.ram`) | `$5A15E` entered with nearest Body `$3C` (METIS). The guard `$4EF3C` reads `$70A2` = 1 with longitude 753 (`$2F1`) in `d0`, so the Body Rotation subtraction is skipped. The craft is put over METIS at `[$0BC40000,$01800000,$0E080000]`. X `$BC4` = 753 × 4 |
| Frame 351, Body Entry | Body selector `$3C`, group 3 bound, System position METIS centre `[240000,64,727200]`; still aboard, playback still 1 |
| Frames 352–819 | Playback flies down over METIS to cell `$02` |
| Frame 820 (`p821.ram`) | Contact 63 at `[165771693,63,69891632]` |
| Frame 856, `$55970` (`residence-writer.ram`) | Resident 13's residence words become Body `$3C`, cell `$02` (was `$64`, cell `$01`); its position is the exit point with Y 0 |
| Frame 857 (`p857.ram`) | Automatic exit: passenger 0, playback 0, selector 1, slot `$FFFF`; on foot at `[$09E17998,$3F,$042A7C0B]`, yaw `$FDF5`, METIS Body `$3C`, group 3, cell `$02` (METIS SPACEPORT `02-00`), region 5. Stream cursor `$66F46` |
| To frame 1145 | Stays on foot there; no further script start |

So `$51AEE` does play `$66E4E` back to METIS (**observed**). The trip is a Body Landing on METIS followed by its Body Entry, and then the recorded descent and the automatic exit.

The exit pose is 52 X and 857 Z units from where the outward journey was admitted. That admission point `[165771620,63,69892274]` is exactly METIS's outward stream header `[$09E17964,…,$042A78B2]`. So the return sets the player down on the same spaceport street the outward journey left from.

### Service row and stream (static)

The craft table `$51A3E` holds 16-byte records (`$51A3E..$51B6E`, SHA-256 `c12b82a4…764e`): group, resident offset, two residence bytes, stream offset from `$663B2`, script, price long and descriptor. Binder `$51B82..$51BEE` (`7da0f800…c5f8`) installs the record of the group being entered:

| Row | Group | Resident | Stream | Script | Price | Descriptor | SHA-256 |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| `$51ADE` | 3 | `$34` (13) | `$66D2A` | `$29` | 0 | `$022E` | `6009369e…fdf0` |
| `$51AEE` | 23 | `$34` (13) | `$66E4E` | `$2A` | 0 | `$022E` | `595bae2a…dbaf` |

The admission path (`$55474..$5554E`) and the launch (`$52742..$5281C`, SHA-256 `ac48f875…e210`) are the outward journey's. As [R6](mercenary-iii-tourcraft-playback.md#admission-start-and-ownership) records, the admission tests are proximity, eligibility, index, slot, context, model header, and for indices 12–15 a nonzero first cash long. None of them tests the Body. The price is 0, as outward.

Stream `$66E4E` uses [R6's format](mercenary-iii-tourcraft-playback.md#complete-used-playback-format-and-phase-writers): a 22-byte header, then two-byte actions. Decoded by `probe/stream.py`:

- **Header:** X `$0AB29555`, Z `$062389EB`, yaw `$FD7A`, System `[1666000,64,1817600]`.
- **Actions:** 114 between `$66E64` and the next row's stream `$66F48`, 29 keyboard and 85 held-control. Playback consumed **113**, through recorded L `$26` at `$66F44`. Its low frame byte 88 is frame 856 on the fourth page. Spacebar `$39` at frame 846 comes just before it.
- **Unused:** the last record, Enter `$72` at `$66F46` (frame 864), is never consumed, as the outward flight's Enter at 934 is not. The cursor stops at `$66F46`.
- **Hashes:** used closure `$66E4E..$66F46` is `d69b45ed426e6f3f3c1d4f5b928f3c2ddeb725d4cd92063c9f8e7e2b9e936592`. The whole row span `$66E4E..$66F48` is `a09fb0f2…1a2c7a`. The outward `$66D2A..$66E4E` hashes to the recorded `aba500df…f48a89`.

The landing-point routine `$4EF02..$4F0D6` (`30760ce5…6873`) and Body Entry `$5A15E..$5A27C` (`47b7defe…54c1`) match their published hashes. While playback is active, `$4EF3C` skips the rotation subtraction, as [CLOTHO's source report](mercenary-iii-clotho-key31-source.md) reads it. So the METIS landing point here depends on the stream, not on how far METIS has turned. This run observed the skip.

### Pilot script `$2A` (static text; start observed)

Script `$2A` starts at `$708BF` (`$708BF..$70A1E`, SHA-256 `0b187fde…d1ee`) and has availability `$C0`. It is repeatable and stays `$C0` after the flight (**observed**). Between shared waits and cabin-animation selections (`$0407`/`$040A`), it opens "WELCOME ABOARD MR P C BIL'S PRIVATE SPACECRAFT", says the craft is offered "AS A MATTER OF COURTESY - FOR THE RETURN FLIGHT", gives the flight time as "3 HOURS 10 MINUTES", and closes with Mr Bil's compliments.

It ends through the shared epilogue `$766BF`, which clears flag 6. It has no account or cash opcode.

### Cash, clock and campaign

| Field | Before B | Body Landing (frame 351) | Exit (frame 857) | Status |
| --- | --- | --- | --- | --- |
| Cash `$72DE` | `005100900000` | Same | Same | Observed |
| Elapsed `$6FCE` | 14,877 s | 27,543 s | 27,639 s | Observed: +12,762 s, against an advertised 3 h 10 min (11,400 s). Day `$6FD2` stays 0 |
| Clock rates `$6F26/$6F28` | 32/1600 | Space values up to 21,760 | 32/1600 | Observed |
| Script flags `$7270` | `0000A000` | `0000A040` (flag 6, script active) | `0000A000` | Observed |
| Availability `$29`/`$2A` | `$C0`/`$C0` | — | `$C0`/`$C0` | Observed |
| Resident 13 residence | TOLOSA `$64`, cell `$01` | — | METIS `$3C`, cell `$02` | Observed (`$55970`) |

The outward journey took 14,495 s (377 → 14,872), so a round trip from New Game puts the player back on METIS at about 7 h 41 min.

[Services progression](mercenary-iii-services-progression.md#coarse-campaign-state) reads the time trigger `$5A3D0` statically: it tries election result `$77` at 32,400 s while flag 9 is clear. The return therefore leaves the player on METIS 4,761 s before that threshold. The run ended at 27,705 s, so the trigger was **not observed** firing. [R6's campaign closure](mercenary-iii-tourcraft-campaign.md) argued over the outward journey ending on TOLOSA. After a return, the same timed scripts would first run with the player on METIS, a combination that has not been checked. [#1255](mercenary-iii-campaign-after-return.md) has since checked it: both chains run on METIS exactly as R6 recorded, and the closure does not grow.

## Dion today

`TourcraftSession.handleInput` (`web/src/dion/tourcraftSession.ts`) drops `star` and `board` without a message unless `location` is 60 (METIS) or 65535 (space). The comment says the TOLOSA taxi is admitted only as an ambient resident. A second branch admits resident-13 boarding only when `location === 60`, and it always starts script `$29`. Against the original:

- **TAXICARD on TOLOSA.** The original calls, admits, selects, starts and sets the player down (**observed**). Dion drops `*` and B. The ambient taxi's route and metadata are already exported (`programmes.json` `ambientTaxi`, `$42AC8..$42AF2`, same hash), and the TOLOSA labels are in `presentation/head.json`.
- **B at resident 13 on TOLOSA.** The original boards and flies the `$66E4E` return (**observed**). Dion drops B. Dion exports only the first ten header bytes of `$66E4E` (`arrivalResidence`, `$66E4E..$66E58`) to place resident 13. `tourcraftContent.ts` pins `services` to the single row `[[3, 13, 279, '$66D2A']]` and the playback to 134 actions.
- **Dead end.** The outward pilot tells the player to "CALL MR BIL'S TAXI SERVICE", and the return pilot says the craft is "AVAILABLE TO YOU … FOR THE RETURN FLIGHT". Dion plays the first and then refuses both offers.

## What porting each service needs

The original refuses neither service.

### TOLOSA taxi

| Content | Source | Status in Dion | Owner (per [the Dion map](../agents/dion.md#find-the-owner)) |
| --- | --- | --- | --- |
| Route, rate, metadata `$00280212` | `$42AC8..$42AF2` | Exported as `ambientTaxi`; needs to become a passenger service, not only ambient | `m3lab/tourcraft_export.py`, `presentation/programmes.json`; runtime `dion/session.ts` taxi step |
| Destination labels `$01`/`$12` | `$22ECD..$22F0C` | In `presentation/head.json` | `m3lab/head.py` |
| Narrative records for descriptor `$12` | `$41934..$4193C` | Not exported | `m3lab/tourcraft_export.py` → `programmes.json` |
| Scripts `$35`, `$43` and their availability bytes `$7352+$35/$43` | `$70A1E..$70B9D`, opening RAM | Not exported; the shared waits/epilogue already are | `m3lab/tourcraft_export.py`, `dion/tourcraftNarrative.ts` |
| Boarding message `$28` | ID messages | Exported (the ID message table is whole) | — |
| Input gate | — | `handleInput` drops `star`/`board` off METIS | `dion/tourcraftSession.ts` |
| Passenger state per group (call, cursor, destination list, Start, counter, passenger) | `$6EB0..$6EC0`, `$7522`, resident 16 arrays | The METIS taxi owns these today. Rebinding slot 16 per group (`$51BEE`) must carry the same fields | `dion/tourcraftState.ts`, `tourcraftSave.ts`, `tourcraftRestore.ts` |

### TOURCRAFT return

| Content | Source | Status in Dion | Owner |
| --- | --- | --- | --- |
| Service row `$51AEE` (resident 13, script `$2A`, price 0) | `$51A3E` table | In the research manifest as a context binding only; `services` pins one row | `m3lab/tourcraft_export.py` (`services`), `tourcraftContent.ts` pins |
| Stream `$66E4E..$66F46` (header + 113 used actions) | `$66E4E` | Only `$66E4E..$66E58` exported | `presentation/programmes.json` `playback` (becomes one stream per row), `dion/tourcraftFlight.ts` |
| Script `$2A` | `$708BF..$70A1E` | Not exported; `handleInput` hard-codes `$29` | `m3lab/tourcraft_export.py`, `dion/tourcraftSession.ts` |
| METIS Body Landing with playback and Body Entry into group 3 | `$5A15E`, `$4EF02` guard | Dion lands on TOLOSA outward. The METIS direction needs the same playback-guarded landing | `dion/tourcraftFlight.ts`, `dion/tourcraftIslands.ts` |
| Resident 13 residence transfer to METIS `$02` | `$55970` | Done for the outward direction | `dion/tourcraftSession.ts` |
| Save of an in-flight return (which stream, cursor, phase) | `$709A`, `$709E`, `$70A2` | Save assumes the one outward stream | `dion/tourcraftSave.ts`, `tourcraftRestore.ts` |
| Campaign timing after a return | `$5A3D0` thresholds | Checked on METIS by [#1255](mercenary-iii-campaign-after-return.md): no change | None |

## Port candidates for follow-up issues (not filed)

1. **Call and ride the TOLOSA taxi.** Generalise the METIS taxi's passenger programme to the group-23 slot-16 taxi. Export `$41934..$4193C` and scripts `$35`/`$43`, and lift the `star`/`board` gate on TOLOSA. Acceptance: this report's observed ride, from Call to the on-foot exit at `02-01`, with unchanged cash and `$35` consumed once.
2. **Fly the TOURCRAFT back to METIS.** Admit row `$51AEE`, stream `$66E4E..$66F46` and script `$2A`. Choose the stream and script from the row, not from `location === 60`. Acceptance: Body Landing on METIS at frame 351 with the rotation subtraction skipped; automatic exit at frame 857 to `[$09E17998,$3F,$042A7C0B]`, yaw `$FDF5`; +12,762 s; resident 13 left at METIS `$02`.
3. **Save across both new services.** Save and Resume mid-ride, waiting at dwell 2, and mid-return in each phase: surface, space, after the METIS Body Landing, and descent.
4. **Research: campaign after a return.** Check election `$77` and mining `$13` timing when the player is back on METIS before 32,400 s. Then decide whether the campaign closure needs widening. Done in [#1255](mercenary-iii-campaign-after-return.md): it does not.
5. **Research (small): why the taxi stops at `(1,0)`.** Separate the call from the player's cell with a no-call control at the checkpoint, plus a call from another cell.

## Gaps

- The rebuilt checkpoint's hashes differ from the missing `transport-34000`, and whole RAM differs between two replays here. The state fields this report relies on match.
- Only the spaceport → HQ taxi trip was ridden. The HQ → spaceport trip, script `$43`, and calling from other cells are static.
- The taxi's stop point under Call is observed but not explained (candidate 5).
- One return flight was observed, from the checkpoint. Late boarding, a busy message bar, zero cash and repeated return trips were not tested. `$2A`'s `$C0` availability suggests repeats are allowed (static).
- Sound was off. Screenshots (`*.png` beside each capture) were not compared with Dion frames.
- The Homebrew Hatari deviation applies throughout.

## Reproduction and artifacts

On almere, with `restricted/mercenary-iii-1250/env.sh` (Homebrew Hatari and its hash, `M3_ROM_ROOT`, `PYTHONPATH` = `lab:probe`, where `lab/` is a copy of `research/mercenary-iii-st/{m3lab,config}`):

```sh
source ~/work/odgn/mercenary/restricted/mercenary-iii-1250/env.sh && cd $R/probe
$PY ref_vbl.py $R/runs                      # documented VBL route, reference only
$PY map_vbl.py $R/runs/map-vbl              # VBL -> frame map
$PY checkpoint.py $R/runs/checkpoint        # frame-keyed rebuild, saves end.sav
$PY cont.py taxi-ride '[[952,"key",102],[1040,"stick",4],[1053,"stick",0],[1054,"stick",1],[1178,"stick",0],[1180,"key",48],[1200,"key",78],[1210,"key",102],[1520,"key",38]]' 1600
$PY tour.py tourcraft-return 46000 2,101,352,821,857,870
```

The evidence runs add `cap` entries at the frames named above. Each run's `steps.json` records its exact steps. Static readers: `probe/svc_table.py` (service table), `probe/stream.py` (control stream), `probe/scripts_dump.py` (scripts, output in `notes/scripts-2A-29-35-43.txt`), and `notes/dis-services.txt` and `notes/dis-craft.txt` (disassembly).

| Artifact | SHA-256 |
| --- | --- |
| `runs/taxi-ride/called.ram` | `3d4c998cc7db30882e7211c3ff3871bb910bcb259e9e3f9a735d20a4c4271be1` |
| `runs/taxi-ride/waiting.ram` | `7e70580a1f9e1fa03481a1a8b3d54eda9f731c1e20c70927d892164adcedc3c8` |
| `runs/taxi-ride/before-b.ram` | `a6759b6b66961f58a66e025511cafd689f014ba2931c1c55251aa1cf470f41f3` |
| `runs/taxi-ride/boarded.ram` | `bcd851cd0b24a9f64fb8a3b0ac6f1021f19e206311a04c6a43902729afe2026e` |
| `runs/taxi-ride/selected.ram` | `a146fa55284329a24edbfc718b5ce78f08480848b201e28ea8ea909f1d8510fe` |
| `runs/taxi-ride/started.ram` | `51a1fca15f714b02475ff59c491c0cacab07427e5903f48e4f73ef96688dba81` |
| `runs/taxi-ride/arrived.ram` | `49557a30f0bb6b7f140ce75546db6d7b49b9de6c9983cff12c61ddaeb4c48e70` |
| `runs/taxi-ride/left.ram` | `98a0ca877e3b44e9fb05df477ae1e7cd213905cdc36e5b8064a91ff49baf780e` |
| `runs/taxi-ride/track.json` | `c92a2b71bb21447f4e0616bd33a3938239a4fb93e49d7c473283a157baa6d275` |
| `runs/tourcraft-return/before-b.ram` | `80fbc9960a9ad6f88a09915b3c939b1da37918dfaa1e7d596086c4b89e6aceba` |
| `runs/tourcraft-return/admit.ram` | `e405803c260782499b15b34b63d2a66adf8093052e24d96ed90f5a29fa067612` |
| `runs/tourcraft-return/launch.ram` | `1214adae72bb7bcf6acbf24e3d14b592545a6df5c9393cd5780e79094a1a8097` |
| `runs/tourcraft-return/space-entry.ram` | `8e56a05c10b4bedcf01dcd369cabf1b7e29de4d24c10c1ae42441d1688d9200d` |
| `runs/tourcraft-return/landing-entry.ram` | `dd9b9da8846e46afbfb648e75d25510da82037bd9d08a590a89a712d97982be3` |
| `runs/tourcraft-return/rotation-guard.ram` | `c1642b78fc8eee82a295516d774e833c55f17d3221f5eb9d9429d4ad726c5b0c` |
| `runs/tourcraft-return/p821.ram` | `127c1a2e20cb96e459710c665681f2cd3d181632aceb84b97c88244f2ff6f242` |
| `runs/tourcraft-return/residence-writer.ram` | `2de566115dac41bdf669b2b4d66611014c3c9ad2f1e9d1220f11519e6ffbedca` |
| `runs/tourcraft-return/p857.ram` | `649ffe7b38bf78f3d25717d7e0cba656029b3d4e69d3b63ef69f5639d0db2c85` |
| `runs/tourcraft-return/end.ram` | `d925d13408a2919b860c3432a0101945b9ff76faa928fc03a7d18db30511732f` |
| `runs/tourcraft-return/track.json` | `9d69f718dded94f1923f1c1bfa7e22c2c63b33b7b96336a9f985a35b50a1ceb2` |
| `runs/t6-tour/end.ram` (earlier replay) | `95a62ad88d950f62c87b054e2b58f2a85b925b22853758e2a61d2a3668e825ea` |
| `runs/ref-vbl-dv_mtqbm/v35000.ram` | `e71d4479c871881cabc3ccfa222165dbec5deb0c700a0cd147cd61d12625d416` |

Runs `t1-call` through `t5-tour` are the exploratory probes that found the turn, the walk and the B frames. No claim rests on them alone.
