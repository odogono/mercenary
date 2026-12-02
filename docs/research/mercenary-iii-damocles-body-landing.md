# Mercenary III: the manual Body Landing on DAMOCLES, the RED BEACON and the Pulvin ore

Research for [#1110](https://github.com/odogono/mercenary/issues/1110), part of [#1109](https://github.com/odogono/mercenary/issues/1109), 2026-12-02. It answers:

- what the original does when the Eagle flies from VESTA to DAMOCLES (Body offset 116, `body-29`) under manual flight;
- what DAMOCLES's content needs for the export to admit it;
- what the flashing light is, and what taking the Pulvin ore does.

It continues [#1084's VESTA landing](mercenary-iii-vesta-body-landing.md) with the same probe and method. Each fact is stated against Damocles's DAMOCLES ([ADR 0097](../adr/0097-share-rom-research-decoders-across-titles-where-the-format-is-shown-identical.md)). Under [ADR 0002](../adr/0002-separate-rom-research-from-implementation.md), RAM, logs, screenshots and the probe stay Restricted Material under `restricted/mercenary-iii-1110/`. The tracked [ledger](../../research/mercenary-iii-st/damocles-body-landing-evidence.json) holds the route's inputs, the capture hashes and the decoded numbers. [Its observer](../../research/mercenary-iii-st/scripts/damocles-body-landing-evidence.py) regenerates and checks it from those captures without running Hatari.

## Outcome

- **The route.** From #1084's landing on VESTA (frame 1,247), the Eagle leaves for space, crosses 4.6 million units and lands on DAMOCLES at frame 7,294. The whole route is 86 frame-keyed inputs from a cold boot. One repeat replay matches the evidence run byte for byte; the other runs one tick short and lands on the same cell.
- **The landing is ERIS's mechanism.** The same landing entry, rotation subtraction and point formula apply, with DAMOCLES's accumulator at `$57CE`. DAMOCLES turns 186 a tick, so Dion's fixed cadence moves its landing little ([below](#the-spin-and-dions-cadence)).
- **The approach is the hard part, not the distance.** The crossing itself is fast. But the arrival scan wants the craft within about 256 units of the centre in three dimensions, and the craft drifts 14,000 units in height on the way. Space pitch only holds while the stick is held, and near the Body the speed falls so low that a slow craft moves on one axis at a time ([below](#the-approach)).
- **DAMOCLES has no workspace.** Body Entry binds group 0, the empty group, with one island record. The ground is black, the sky is plain, and Body Entry raises no encounter. Everything except the centre is the same as Damocles's DAMOCLES.
- **The flashing light is RED BEACON 179.** It stands 207 units west of the PULVIN ORE, and flashes only while the RED BEACON LOCATOR (41) is carried. Witnessed both ways.
- **Taking the Pulvin ore, witnessed.** Script `$18` runs. An unregistered player is declared state hero. A registered candidate wins the election on Bil's default: flag 10 is cleared, flag 9 set, and ex-president Margaret sends a message.

## Baseline and method

As [#1084](mercenary-iii-vesta-body-landing.md#baseline-and-method): the same program, TOS and Hatari 2.6.1 Homebrew build (the #835 deviation), and every route input written to the key mailbox `$56726` or stick copy `$7056` at the main-loop top `$5A41A` of a numbered game frame `$7180`. The route was planned closed-loop by cold-boot replay, as #1084's was. Each probe replays the whole input list from a cold boot, and only reads state between replays.

The beacon and ore runs use VBL-timed inputs, as #1084's registration did. The player is stood at the RED BEACON LOCATOR, the CANDIDATE'S LOG and the PULVIN ORE through the game's own object-destination path (`m3lab.interior_scenes.destination_commands`), which binds the object's Body, group, cell and Floor. Take, Open, the name and Return are ordinary keys.

## The route

From #1084's landing on VESTA (frame 1,247, aboard and flying low), the [ledger's](../../research/mercenary-iii-st/damocles-body-landing-evidence.json) `route` continues:

1. **Leave VESTA.** Escape at frame 1,250 takes the Eagle to space at frame 1,272. It leaves with the surface flight's speed, about 24,500 units a frame. Space at frame 1,297 stops it 22,000 units from VESTA.
2. **Cross.** The Eagle turns onto DAMOCLES's bearing (yaw 376, the nearest a stick tap reaches to the ideal 368) and throttles at 0. 515 frames later it is 396,000 units short. Three more stages, each braked and re-aimed, at throttles 7, 5 and 4, bring it to 2,000 units at frame 3,056.
3. **Climb.** The crossing has left it 14,051 units below the centre. It flies out to 34,000 units, turns back, and climbs with the stick held until it is level with the centre (frame 6,387).
4. **Close.** From 1,100 units, one re-aimed stage at throttle 4 brings it to 600. Two straight legs at throttle 6 close the rest: one lining X up with the centre, then one along Z. The arrival scan takes DAMOCLES at frame 7,294.

## The manual Body Landing

The evidence run replays the route with read-only breakpoints at the landing's sites, as #1084's did.

| Site | DAMOCLES |
| --- | --- |
| `$5A15E` landing entry | Selector 2, Body `$FFFF`, nearest `$74` (DAMOCLES); System position (−3,300,018, −60, 3,600,248); range float `$00071FF8`; DAMOCLES rotation `$57CE` = `$004FC350`; playback 0; arrival hold 0 |
| `$4EF3C` rotation guard | d0 = 500, the longitude `$5A178` stores; `$70A2` = 0, so the subtraction runs |
| `$5A178` the point | Longitude 500, latitude 295 |
| `$5A246` after Body Entry | Body 116, selector 0, group 0; space position reset to DAMOCLES's centre (−3,300,000, 64, 3,600,000) |

**The point.** R is the high word of DAMOCLES's accumulator, `$4F` = 79. X cell = 4·(500 − 79) mod 4096 = 1,684 = `$694`; Z cell = 8·(295 − 256) = 312 = `$138`. Both match the capture. This is ERIS's formula ([ADR 0052](../adr/0052-land-a-damocles-craft-at-the-recovered-landing-point.md)). Y is `$1800000`.

**The range.** The arrival scan takes the nearest Body once its range float's high word is 8 below the Body's size word. DAMOCLES's size word is 15, so the high word must be 7 or less: within about 256 units of the centre, counting height. VESTA's limit (size 16) is about 512. The landing entry's range float is `$00071FF8`, high word 7.

**The first frames.** The Eagle flies on at yaw 4, with no ground contact through frame 7,594, the end of the trace. This is the pattern ERIS and VESTA showed.

**Body Entry.** No encounter request (`$6FF48` and `$7271` are 0, and the encounter block writes nothing). Ground colour `$0000`, colour `$000`, sky night and day `$0001`, environment (0, 22, 22, 0), terminator `$0187`. The island list `$632DE` holds one ten-byte record: centre (3991, 2101), group 0. That is the empty group-0 placement the [structure locations](../dion-structure-locations.md) list for DAMOCLES. There is no workspace and no location-trigger table.

**Reproduction.** The route was replayed open-loop twice more (`runs/d-repro-a`, `d-repro-b`; ledger `reproduction`). Replay A matches the evidence run with no differing game byte at frames 7,293 and 7,294. Replay B ran one logical tick short (28,103 against 28,104): ERIS's and DAMOCLES's accumulators differ by one tick of their rates, and the rest of its 444 differing bytes are drawing buffers. Its pose and landing cell are the evidence run's. #1084 saw the same one-tick jitter (Hatari seeds the IKBD clock from the host).

## The approach

Three things made the approach slow, all from the space pass that [`craft/space.ts`](../../web/src/craft/space.ts) `spacePass` ports:

- **Height drifts.** Level flight in space is not exactly level. Over the 4.2-million-unit first stage the craft lost 12,953 units of height, and 1,100 more in the second.
- **Space pitch is a rate.** Pitch is the level pitch plus four times the pitch rate, and the rate damps when the stick is released. Holding the stick gives at most 448, 22.5° up. So a climb is the stick held while under throttle. Pitching up, releasing and then throttling climbs almost nothing: 248 units over 34,000.
- **Near the Body the craft crawls along one axis.** Speed is scaled by range / (range + 65,536), and each axis's step is rounded to a whole word. At 600 units, throttle 4 barely moved the craft, and a slow craft moved only along its major axis. The last 600 units were closed in two straight legs, X and then Z, at throttle 6.

Stick taps could not always reach the exact bearing: each aim was left 1 to 8 yaw units off. One yaw unit is 0.35°, so 5 units over 34,000 units misses by about 1,000. The run that climbed in from 34,000 passed 1,079 units from the centre, which is why the climb and the final aim are separate.

## The spin and Dion's cadence

DAMOCLES turns 186 a tick (`$7B5E`), against ERIS's 321 and VESTA's 12,662. R, the accumulator's high word, steps once every 352 ticks, and each step moves the landing 4 cells of X. #1084 found Dion reaching VESTA's landing 2,168 ticks after the original. A difference of that size would move DAMOCLES's landing about 25 cells; 10,000 ticks would move it about 114. The runtime (#1113) can measure Dion's own difference on this route. Either way the playthrough flies across the surface to the ore, as Chapter 3 flies to Politburo City.

## DAMOCLES against Damocles's

Decoded with #1084's body-record reader from both images:

| Field | Mercenary III | Damocles |
| --- | --- | --- |
| Centre | (−3,300,000, 0, 3,600,000) | (1,879, 0, 306,253) |
| Extent (encoded radius) | `$000F1F40` | Same |
| Colour | `$000` | Same |
| Rotation rate | 186 | Same |
| Sky night / day | `$0001` / `$0001` | Same |
| Environment | (0, 22, 22, 0) | Same |
| Island list | One record: (3991, 2101), group 0 | Same bytes |

Only the centre differs. The landing path's routines are the ones #1065 compared ([same as Damocles on the landing path](mercenary-iii-eris-body-landing.md#same-as-damocles-on-the-landing-path)).

## Residents

The [object locations](../dion-object-locations.md) place two residents on DAMOCLES, both on the open surface at Body cell (3485, 3236). Damocles has neither there: its slot 179 is a RED BEACON on LUCAN, and it has no PULVIN ORE.

| Slot | Name | Exact X, Z | Opening state | Readers |
| ---: | --- | --- | --- | --- |
| 127 | PULVIN ORE | 228,405,810, 212,133,042 | `$04` | Take; pickup script `$18` ([below](#taking-the-pulvin-ore)) |
| 179 | RED BEACON | 228,405,606, 212,133,008 | `$04` | The `$8003` lamp, colour 4 ([below](#the-flashing-light)) |

Neither is fixed (bit 4) or heavy (bit 5). Take sets the ore's held bit: `$04` becomes `$84`.

The landing at (1684, 312) is 1,801 cells of X and 2,924 of Z from the ore. A player has to fly the Eagle there across the surface.

## The flashing light

The light is RED BEACON 179, 207 units west of the ore. Its model is the `$8003` beacon flasher at `$35438`, which RED BEACONs 176 to 179 share. The lamp reader at `$543DE..$5442A` tests the signed state byte of RED BEACON LOCATOR 41 at `$64C2` for colour 4. Unless the locator is held, the beacon draws its dark form. Held, it alternates between lit and dark on the frame counter plus the slot's phase word at `$54400 + 4·slot` ([R2 owners](mercenary-iii-object-interaction-r2-owners.md); [Eris landing](mercenary-iii-eris-body-landing.md)).

Witnessed from the ore, facing the beacon (heading 256), every 5 VBLs over 200 (`runs/beacon`; ledger `beacon`):

- **Without the locator** (state `$04`), the beacon's box on the screen is one form in all 40 frames, the dark one.
- **With the locator** (state `$84`), the box alternates between that form and a lit one: 3 lit, 3 dark, 2 lit, 4 dark in the first twelve captures.

Dion already gates beacons on their locator (`frame.ts`, `beaconGates`).

## Taking the Pulvin ore

PULVIN ORE's pickup response is script `$18` (entry `$76243`). It is in Dion's admitted `pickup-responses` closure already ([R2 effects](mercenary-iii-object-interaction-r2-effects.md)). Decoded with `script_graph`:

1. A newsflash: a massive Pulvin find, the Mercenary's prospecting pays off, and Bil's Dion North plans are now uneconomical. Flag `$15` is set.
2. At `$75F0A`: availability of scripts 5 and 6 is set to 0, and flag `$16` is set. With flag `$17` set (Bil beat the challenge at the 9-hour result), PRESIDENT BIL flees as creditors move in; otherwise P C BIL flees. Both swap models (`model_swap_b`).
3. At `$75F4B`, "newsflash continues", on flag 10:
   - **Not registered:** the Mercenary is declared state hero and wins the freedom of the Gamma system (`$75F4F`).
   - **Registered:** "] wins election on Bil's default" (`$75F84`). Flag 10 is cleared, flag 9 set, and the script continues at `$75C53`. There ex-president Margaret congratulates the Mercenary. With flag `$16` set, as it now is, she adds that they will be keenly interested in everything the Mercenary does; with it clear, she would first ask them to foil P C Bil's plans.

Both branches were witnessed (`runs/ore`; ledger `ore`). The player took the RED BEACON LOCATOR on ERIS, was stood at the ore, and pressed Take:

- **Not registered:** the ore goes from `$04` to `$84`. Flags `$15` and `$16` are set, availability 5 and 6 become 0, and the script passes `$75F4F`. Flag 10 stays clear.
- **Registered** (#1084's registration first): flag 10 is set before the Take. After the newsflash, the script passes `$75F84`, flag 10 is cleared and flag 9 set, and it continues through `$75C53`.

"PC Bil leaves the election" (ACAR step 4.2) is this script. For a registered candidate it ends the election: flag 10 is cleared and flag 9 set, which stops the 9-hour election result `$77` from starting (`$5A3D0`).

## Reproduction

Run `python3 research/mercenary-iii-st/scripts/damocles-body-landing-evidence.py --check` to confirm the ledger against the captures.

## Left open

1. **The approach is one route, not a rule.** The climb and the two-leg close worked here; other approaches may need other moves. Dion's runtime should reproduce the same physics, so the playthrough can plan its own approach in Dion.
2. **The flight across DAMOCLES's surface.** The ore was reached by the object-destination stand, not by flying from the landing. The surface is open with no structures, so nothing is expected to block the flight.
3. **What follows the election's end.** Flag 9's later readers (Chapter 5 onwards) are not traced here.
