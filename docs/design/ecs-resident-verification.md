# Phase 2 implementation and verification, 20–21 December 2026

This record covers the Resident migrations across all three Titles. Each section preserves the original requirements followed by the measurements and effort estimates for [#1360](https://github.com/odogono/mercenary/issues/1360). The [migration plan](ecs-migration.md#phase-2-baseline) holds the shared fixtures and remaining work.

## Targ Resident migration

Keep the Targ change independently mergeable. Revisit shared mechanisms when [Damocles #1358](https://github.com/odogono/mercenary/issues/1358) demonstrates which operations the Titles have in common.

For [#1357](https://github.com/odogono/mercenary/issues/1357), give each distinct object slot one persistent Resident in the existing Gameplay Session World. Include sparse slots, Authored objects and reusable projectile slots. The first placement for a slot supplies its initial state. Reach considers every placement in content order. Shrine observations visit each slot once in first-placement order and exclude the boarded craft.

Move Object Residence, object flags and the Carried Stack together. This includes placements for projectiles, attackers and scripted ships. Keep combat timers, velocity, flight, Occupancy and rendering with their current owners. Commit compound changes across owners atomically.

### Ownership and atomic changes

Store stable slot identity, Object Residence and independently meaningful flags on each Resident. Use the slot lookup only to find entities. On the session entity, keep the Carried Stack as ordered entity references. In Targ, membership alone determines whether a Resident is carried. Project carried Residence and the carried bit from membership wherever the Title defines that bit. Preserve every unrelated flag. Remove the session’s mutable residence and flag maps and slot stack.

Keep existing read fallbacks and gameplay refusals for unknown slots. An internal write outside the initial slot census is a programming error. Test that it cannot silently create a Resident.

Let the outermost compound operation own one World savepoint. Nested Site and Resident writes join it. A projectile hit must commit the Site strike and the projectile’s removal together. Capture any required values before mutation, including a displaced craft’s pose for Boarding. Stage changes to player and combat state and hold success effects until commit, then publish them in gameplay order. A later operation in the same Step sees the completed change synchronously. A refusal may still produce its usual feedback.

### Compatibility and reactions

Validate a Save before constructing the World, including agreement between stack membership, carried Residence and any defined carried bit. Preserve the existing format, slot ordering and saved stack order. Resolve stable slots to new entity references. An older Save may omit an entire Authored object, which starts at its initial placement. Restore without replaying World Events.

Read live state through the typed World API. Project detached, slot-keyed collections and an ordered list of slots for Session Snapshots. Keep ECS entity IDs private.

Preserve the existing observation boundaries and reaction batches under [ADR 0085](../adr/0085-record-completed-world-changes-and-settle-their-reactions.md). In the [Shrine regression](../../web/test/world-reactions.test.ts), moving the crystal away and back within one Step records lost then received. The first handler already sees the returned crystal. Assert both the event sequence and the state seen by handlers.

### Verification for #1357

Inject failures between writes in tests for Take, Drop, Boarding and projectile impacts. Verify that the failed operation rolls back, publishes no success effects and leaves earlier completed operations intact. An unexpected ECS fault stops play and blocks Save and Session Resume writes, preserving the last good checkpoint under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

Use the unchanged Phase 2 fixtures with both allocation orders. Compare uninterrupted play, manual Save and Session Resume through subsequent actions and ordered effects. Check affected routes in development and published delivery. Reuse the [Phase 1 measurements and thresholds](ecs-site-ledger-verification.md), timing normal Take and Drop individually, bulk placement and restoration separately. Report active engineering effort apart from unattended runs.

The original session and #1357 produced identical serialized command results, ordered effects, Session Snapshots and Save Snapshots in a seeded comparison. Take 25, 46 and 20, Drop 46, re-Take it, Drop twice, fetch each slot in content order, board craft 1 and fire over cell 0x23. Advance 120 frames at 60 Hz, restoring after frame 61. Use seed 1 with no Talk Scripts. The permanent [Resident tests](../../web/test/targ-resident.test.ts) retain the pre-migration Save and exercise both allocation orders.

On 20 December 2026, 261 focused tests, 28 development browser tests and 15 Published Site tests passed. The [delivery check](../../web/e2e/ecs-delivery-check.ts) also exercised Take and selected Drop through the Shell Console in both builds. All 15 Targ playthroughs on almere, including both Unbroken Runs, matched the [Gap Ledger](../research/targ-solution-playthrough-ledger.json) across 80 ordered steps with no page errors. The full check on almere passed 3,800 tests and 14 tool tests. Six tests skipped without Blender 5.2 LTS. Restricted citations passed locally. The parallel local run timed out in 17 sequel files, all of which passed serially.

For [#1360](https://github.com/odogono/mercenary/issues/1360), allow approximately 17 minutes of active agent work for this implementation, tests, benchmark investigation and notes. This excludes design discussion and human review. The remote playthroughs took about 80 minutes unattended and the full check took another four. Local tests and benchmark runs overlapped the playthroughs.

### Targ measurements, 20 December 2026

Compare `d3c51e4b` with #1357 using the same [browser workloads](../../web/README.md#ecs-readiness) on an Apple M5, macOS 27.2.1, Bun 1.4.5, Chromium 151.0.7922.34 and `@odgn/ecs` 0.4.0. Copy the two changed benchmark modules from #1357 into a temporary export of the baseline. From each revision’s `web/`, run `PORT=<free> bun run bench:ecs --grep ' (targ|replacement|interactive Targ loading)$'` in five alternating pairs, starting with the baseline. Each column gives the median of five run medians or five single observations in milliseconds. The last column counts pairs where the increase exceeded 10%.

| Work | Baseline | #1357 | Pairs above 10% |
| --- | ---: | ---: | ---: |
| Walk and turn Step | 0.01333 | 0.02000 | 5 |
| Combat Step | 0.01274 | 0.01985 | 5 |
| Session Snapshot | 0.00415 | 0.00459 | 2 |
| Take by proximity | 0.01016 | 0.01914 | 5 |
| Default Drop | 0.00820 | 0.01406 | 5 |
| Place 43 objects | 0.3875 | 0.6375 | 5 |
| Save capture | 1.54 | 1.55 | 0 |
| Save restoration | 17.94 | 18.56 | 0 |
| Cold opening | 199.2 | 189.2 | 1 |
| Interactive New Game | 20.4 | 21.1 | 1 |
| Interactive Load | 30.9 | 33.0 | 2 |

Investigate the Step increase by repeating the five pairs with only `surfaceFlyby: bundle.endgame.surfaceFlyby` omitted from both temporary copies of [session content](../../web/src/session/index.ts). The walking gap fell from 0.00667 to 0.00333 ms and the combat gap from 0.00711 to 0.00289 ms. The permanent flyby commits a placement every outdoor substep. The remaining cost includes reading live components for Shrine observations and projecting detached maps. Keep live component references in the index and measure again before expanding per-frame writes.

The slowest simulation Step across all five runs took 3.7 ms on the baseline and 1.8 ms on #1357. Both stayed within 16.7 ms. The median animation frame interval was 8.3 ms on both revisions. Both had occasional longer intervals, up to 41.7 and 34.3 ms respectively. Median live heap after 50 replacements rose from 14.88 to 14.97 MB. These measurements support proceeding with the per-frame cost under observation.

## Damocles Resident migration

Split [#1358](https://github.com/odogono/mercenary/issues/1358) into two independently verifiable changes. First deliver [#1363](https://github.com/odogono/mercenary/issues/1363) under [ADR 0106](../adr/0106-replace-damocles-gameplay-sessions-atomically.md). Replace direct construction throughout play, tests, tools and benchmarks with asynchronous factories. Open the World asynchronously and keep play synchronous once ready. Preserve [Atlas Travel](../adr/0050-travel-from-a-sessionless-atlas.md), including the durable Session Resume write before the Atlas moves its marker. Verify the lifecycle before moving Resident state.

Reuse the [replacement coordinator](../../web/src/shell/replacement.ts) and move its cleanup reporting out of Targ. Allow the shared Title interface to accept synchronous or asynchronous creation. Mercenary III adopts asynchronous creation in [#1366](https://github.com/odogono/mercenary/issues/1366). Report Load success to the menu and Shell Console only after installation.

In #1358 create one persistent Resident per Catalogue instance with handling data (241 in the current payload). Key each by instance ID, including unplaced objects and reusable pool slots. Keep fixed scenery in the Catalogue and preserve its removal records when a Body is destroyed. Move Object Residence, removal, the Carried Stack, the BRIEFCASE Store and Pending BRIEFCASE Drop into the World. Keep Occupancy, trading, hazards, explosives, Transporters and campaign progression with their existing owners and coordinate compound operations across them.

Share transaction handling, stable identity lookup and ordered entity references where Targ and Damocles agree. Preserve Title-specific placement, stack history and effects, and the [shared sequel interaction rules](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md).

### Damocles state ownership

Keep Catalogue defaults immutable. Store subsequent placements, placement classes and removal in the World. Preserve occupied status, island-relative surface positions, structure offsets, Floors and Insertion Groups. Project sparse departures and removals into Saves in their original order. Destroying a Body can suppress an existing departure without erasing it. A script can return the same Resident later. Keep pool positions and counters with the encounter system.

Resolve the carried flag independently of stack membership. A script override takes precedence until a Take or Drop clears it. Otherwise consult the explicit departure, then the BRIEFCASE Store, then the Catalogue default. A stored Resident counts as carried for flag checks while remaining outside the active stack.

Ordered entity references determine membership of the Carried Stack and BRIEFCASE Store. Keep the historical bytes outside their live ranges. Reconstruct the 21-byte buffer with carried slots from offset zero and stored slots from offset ten. Run the existing byte shifts against the previous buffer so a final Drop retains its Stale Head and a scripted removal can shift a different slot into the head.

A Sale commits the credit and Offered Object before the placement attempt. A subsequent refusal or warning preserves that Sale. Retrying must not credit it twice. A Purchase commits the debit and acquisition together.

Correct the Save decoder as part of #1358. Rotation can move the BRIEFCASE away from the head while its warning remains pending. Accept this state when the case remains in the eligible stack, preserve the warning without replaying it and require the case at the head for completion. Cancel the continuation when the case leaves the stack or the carried count falls to ten or fewer. Recheck trading and placement at the current location before completing it. Test manual Save and Session Resume between rotations.

### Damocles verification gates

Verify each PR independently against its parent. Check compatible Saves, Session Resume and browser delivery in development and under the Published Site base path. Record active engineering effort separately from unattended runs for each PR.

- **#1363** — Exercise boot, replacement failures, overlapping requests, loss and reacquisition of ownership, and cleanup of abandoned, temporary and retired Worlds. Check both Atlas Travel and marker moves under refusal and failed writes. Measure startup, replacement latency and retained memory.
- **#1358** — Compare both allocation orders against the unchanged Phase 2 fixtures. Check cross-Body placements, stack history, refused actions, BRIEFCASE continuations, trading, removal and script returns. Inject failures between writes and verify rollback, ordered effects, synchronous reads and protection of the last good checkpoint. Run the affected Solution Playthroughs including Unbroken Runs. Apply the [Phase 1 performance criteria](ecs-site-ledger-verification.md) and measure ordinary Take and Drop separately from bulk placement and restoration.

### Damocles lifecycle measurements, 20 December 2026

Compare `e460d7f2` and #1363 in five alternating pairs, baseline first, on the same host and browser as the Targ measurements above. Copy [the benchmark](../../web/e2e/ecs-benchmark.ts), [its driver](../../web/e2e/ecs-benchmark.bench.ts) and [the Targ workloads](../../web/e2e/targ-benchmark.ts) into a temporary export of the baseline, using its synchronous Damocles constructor. Run `PORT=<free> bun run bench:ecs --grep ' (damocles|damocles-replacement|Damocles startup)$'` in each revision’s `web/`. Each value is the median of five observations or five run medians in milliseconds. No pair showed an increase above 10% for these metrics.

| Work | Baseline | #1363 |
| --- | ---: | ---: |
| Navigation to ready frame | 244.6 | 248.3 |
| Initial construction after content load | 24.6 | 24.3 |
| New Game candidate | 9.9 | 9.9 |
| Load candidate | 11.8 | 11.9 |
| Walk and turn Step | 0.25167 | 0.25667 |
| Session Snapshot | 0.24836 | 0.25149 |
| Save capture | 1.025 | 1.031 |
| Save restoration | 10.26 | 10.34 |

The slowest Step took 0.5 ms on both revisions. Each replacement run alternated 25 fresh and 25 restored sessions with content already loaded. Candidate timings exclude garbage collection, presentation and storage. The median live JavaScript heap after 50 replacements rose from 17.19 to 17.29 MB. From replacement 20 to 50 both grew by about 0.07 MB. The largest overlap sample with both sessions live was 18.12 MB on the baseline and 18.05 MB on #1363. These samples exclude browser process memory.

The [replacement tests](../../web/e2e/damocles-replacement.e2e.ts) cover overlap, failed construction and a delayed Load across two ownership transfers. The [Atlas tests](../../web/e2e/atlas-travel.e2e.ts) check that a failed write or stolen lock leaves the marker and checkpoint intact and closes the temporary World. Save and Load passed in both development and published delivery. All 15 Published Site tests passed. The full check on almere passed 3,800 unit tests and 14 tool tests, with six Blender tests skipped because Blender 5.2 LTS was unavailable. Restricted citations passed locally.

For [#1360](https://github.com/odogono/mercenary/issues/1360), estimate 15 minutes of active agent work on the lifecycle implementation, tests and verification notes, excluding design discussion and review. The full check and five paired benchmark runs each took about four minutes unattended, overlapping other work.

### Damocles Resident measurements, 20 December 2026

Compare `4637e1fb` and #1358 in five alternating pairs on the lifecycle test host, parent first. Copy [the benchmark](../../web/e2e/ecs-benchmark.ts), [its driver](../../web/e2e/ecs-benchmark.bench.ts) and [the Damocles workload](../../web/e2e/damocles-benchmark.ts) into a temporary parent export. Run `PORT=<free> bun run bench:ecs --grep ' (damocles|damocles-replacement|Damocles startup|damocles-residents)$'` in each revision’s `web/`. Follow the [Phase 1 criteria](ecs-site-ledger-verification.md). Times are milliseconds, reporting the median of run medians and of within-run p95s. For a single measurement per run, report the median and maximum. Count pairs where the median or single measurement increased by more than 10%.

| Work | Parent median / p95 | #1358 median / p95 | Pairs above 10% |
| --- | ---: | ---: | ---: |
| Navigation to ready frame | 257 / 294.7 | 266.8 / 363.1 | 2 |
| Initial construction after content load | 25 / 26.6 | 27 / 28.4 | 1 |
| New Game candidate | 10.4 / 11.8 | 10.9 / 11.8 | 2 |
| Load candidate | 12 / 13.6 | 12.7 / 13.4 | 2 |
| Walk and turn Step | 0.25833 / 0.27333 | 0.25833 / 0.28000 | 0 |
| Slowest Step per batch | 0.4 / 0.5 | 0.4 / 0.5 | 0 |
| Session Snapshot | 0.25115 / 0.25894 | 0.25547 / 0.26860 | 1 |
| Save capture | 1.050 / 1.144 | 1.019 / 1.175 | 0 |
| Save restoration | 10.80 / 11.86 | 11.36 / 12.84 | 2 |
| Take | 0.15313 / 0.17500 | 0.18125 / 0.20000 | 3 |
| Drop | 0.15000 / 0.18125 | 0.18125 / 0.20625 | 4 |
| 16 placements | 2.4 / 2.6 | 2.7 / 3.0 | 3 |

The largest individual Step on #1358 took 1.2 ms against a 16.7 ms budget. An early implementation read World components repeatedly during each Catalogue scan and took about 0.39 ms per Step. Indexing membership until the next write brought the median back to the parent value. Placement values still come from the live components.

Drop crossed the investigation threshold. Take and Drop p95 increased by more than 10% in five and four pairs respectively. To isolate savepoint cost, repeat the command workload in five pairs, first bypassing only the outer `inSavepoint` in a temporary export while retaining writes and flush, then running #1358 unchanged. Take measured 0.175 ms in both, Drop 0.172 and 0.169 ms, and 16 placements 2.60 and 2.65 ms. The source of the extra Drop time remains unknown. Bypassing the outer savepoint did not reduce it. Keep the protected writes given the measured cost of about 0.03 ms extra per ordinary command. These timings exclude label scrolling and movement between cells.

Median initial JavaScript heap rose from 16.49 to 16.74 MB. After 50 replacements the median retained heap rose from 17.29 to 17.67 MB. On #1358 it grew by 0.08 MB between replacements 20 and 50. The largest two-session sample was 18.66 MB. These measurements exclude browser process memory.

The [Resident tests](../../web/test/damocles-take-drop.test.ts) exercise both allocation orders against existing Saves, including a rotated warning through Save and Session Resume. Fault injection covers partial unpacking, the BOOK exchange, NOVABOMB and Body removal, Purchase, Boarding, Leave, stack operations and [browser recovery](../../web/e2e/damocles-replacement.e2e.ts). All 128 development browser tests selected for Damocles, Atlas Travel and ECS delivery passed after two test corrections. Check the key’s own drawing and saved Residence across a Body switch, and wait for the door sound to finish before checking that a refused Drop is silent. All 15 Published Site tests passed. The full check on almere passed 3,814 unit and 14 tool tests. Six Blender tests were skipped because Blender 5.2 LTS was unavailable. Restricted citations passed locally.

On 20–21 December, 46 of 47 Damocles playthroughs passed together. The Unbroken Run landed on Snow Island without binding the Sorting Office at step 2.2. Repeating it alone from New Game with unchanged code and checks passed all 23 steps through destruction of ICARUS. The combined 45 recorded chapters matched all 123 [ledger outcomes](../research/damocles-solution-playthrough-ledger.json) with no page errors. The two space steering tests passed separately within the same suite. The first landing failure remains unexplained.

For [#1360](https://github.com/odogono/mercenary/issues/1360), estimate 27 minutes of active agent work for implementation, testing and verification notes, excluding design discussion and review. Unattended runs overlapped other work. Allow about four minutes per full check, four minutes for five benchmark pairs, 17 minutes per development browser pass, 2.8 hours for the playthrough suite and 37 minutes for the Unbroken Run retry. An earlier playthrough run stopped after ten minutes to include the compound destruction changes.

## Mercenary III Resident migration

Split [#1359](https://github.com/odogono/mercenary/issues/1359) into two independently playable changes. Deliver asynchronous session construction and atomic replacement in a separate PR for [#1366](https://github.com/odogono/mercenary/issues/1366) under [ADR 0107](../adr/0107-replace-mercenary-iii-gameplay-sessions-atomically.md). Then migrate Resident state. Preserve the [frame cadence](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md) at 50 ticks per second, with eleven ticks per frame except for the four-tick EAGLE frames.

Give each of the 232 persistent Residents in the current playable export one entity for the Gameplay Session. Follow [the opening records](../../web/src/dion/tourcraftState.ts) in slot order, excluding slots 50–63. Keep each slot across model replacement, a missing model, temporary removal and Body changes. Leave transient Encounter actors and Effect Slots for Phase 5.

Keep Object Residence, the Held Bit, Carried Stack order and BRIEFCASE Store order independently readable. A Body offset of `0x78` alone cannot establish possession. An occupied EAGLE and unplaced objects can also have that value. DOOR KEY A can be held outside both lists after the VESTA election. Retain the [shared sequel rules](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md) and Mercenary III’s own staging and effects. Dropping the BRIEFCASE with more than ten Residents splits the stack immediately in Mercenary III. Pending BRIEFCASE Drop belongs to Damocles.

Route every Resident write through the World, including those initiated by scripts, explosives, pawn transactions, craft and passenger services. Keep movement, Occupancy, economics, combat, service scheduling and campaign decisions with their current owners. Coordinate compound operations across those boundaries under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

### Mercenary III state ownership

For Phase 2, the World owns the mutable Resident records and ordered references. The session caches a frozen projection in opening order for drawing, Saves and rule inputs. Take, Drop and rotation read that projection with the live ordered references. Scripts and services can also propose new rows. The [Resident system](../../web/src/dion/residents.ts) uses row identity to skip unchanged rows, writes the differences to components and projects each changed row back from its component. Only that result becomes session state. A failed compound operation rolls back the World and discards the proposed snapshot. This boundary lets pure rules work with stable slots without exposing entity references or maintaining a second mutable collection.

Preserve the exact saved placements of carried and stored Residents. Take, Drop and rotation stage objects in VOID according to [the existing rules](../../web/src/dion/carry.ts). Detonating a carried explosive can remove it without restaging the remaining objects. Restoring a Save must preserve those positions until an operation stages them again. Derive capacity and the inventory gauge from the active stack. Preserve the displayed label, incoming label and signed scroll independently.

Movement systems continue to decide the positions of buses, taxis and craft. Commit the resulting Resident placements in the same operation and read placement from the World. Keep service and flight state needed to advance movement. Project any repeated fields required by the current Save format and retain its consistency checks.

A pawn Sale credits the player and registers the offered slot before attempting placement. A refused placement preserves the completed Sale and cannot pay twice. Commit a Purchase debit and acquisition together. Preserve the order of messages, gauge changes, pickup scripts, panel closure and sound in [the session](../../web/src/dion/tourcraftSession.ts).

### Mercenary III compatibility and selection

Use ordered World-local entity references for the Carried Stack and BRIEFCASE Store. Project stable slot numbers in list order into snapshots and keep the Resident records in opening order. Keep the current Save schema. In [the decoder](../../web/src/dion/tourcraftRestore.ts), require each slot in either list to identify a persistent Resident. For the current export, slots 50–63 have no such Resident. Refuse the whole record with an explanation identifying the list and slot. Preserve the active session and the stored record.

Keep the existing checks for duplicate references, capacity, gauge and Held Bits, including the VESTA exception. Preserve otherwise accepted states that can be represented, including oversized lists and a BRIEFCASE stored inside itself. Take tests capacity by equality. Leave broader validation changes to a separate investigation.

Later reads in the same Step see committed changes immediately. Keyboard and pointer Take still use the preceding frame’s candidate. Preserve it on restoration and refresh it only at the existing selection points. Keep the current Floor filter for interiors and slot zero followed by descending exterior slots for drawing. Allocation order must affect neither selection nor drawing.

### Mercenary III verification gates

Verify each PR against its parent. Check manual Saves, Session Resume and browser delivery in development and under the Published Site base path. Record active engineering effort separately from unattended runs.

- **Lifecycle prerequisite (#1366)** — Exercise boot, Load, New Game, failed preparation, overlapping requests, ownership loss and reacquisition, protected records and audio recovery. Verify cleanup of abandoned and retired Worlds. Measure startup, replacement latency and retained memory.
- **#1359** — Run the unchanged [METIS and VESTA fixtures](ecs-migration.md#phase-2-baseline) with both allocation orders. Compare the first restored frame and subsequent play, including the label, gauge, sound writes and NorthTalk continuation. Test model replacement, cross-Body placement, pawn transactions, malformed references and preservation of unusual accepted records. Inject failures between writes and verify rollback, effect order and protection of the last good checkpoint.

Run all 18 Mercenary III playthroughs together on almere and compare all 48 recorded step identities and outcomes. Mercenary III currently has no Unbroken Run. Measure ordinary Take and Drop separately from bulk placement and restoration. Apply the [Phase 1 performance criteria](ecs-site-ledger-verification.md), including investigation of sustained increases above 10%. Reserve the cross-title comparison and revised estimate for [#1360](https://github.com/odogono/mercenary/issues/1360).

### Mercenary III lifecycle measurements, 21 December 2026

Compare `46e791aa` and #1366 in five alternating pairs, baseline first, on the same Apple M5 and Chromium build as the Targ measurements. Copy [the benchmark](../../web/e2e/ecs-benchmark.ts) and [its driver](../../web/e2e/ecs-benchmark.bench.ts) into a temporary export of the baseline. Run `PORT=<free> bun run bench:ecs --grep ' (dion|dion-replacement|Dion startup)$'` from each revision’s `web/`. Values are milliseconds, taking the median of five single observations or five run medians. No pair increased by more than 10% for the measures below.

| Work | Baseline | #1366 |
| --- | ---: | ---: |
| Navigation to ready frame | 590.5 | 598.1 |
| Initial construction after content load | 67.7 | 68.5 |
| New Game candidate | 49.5 | 49.8 |
| Load candidate | 66.3 | 66.6 |
| Walk and turn Step | 0.025 | 0.025 |
| Save capture | 1.550 | 1.588 |
| Save restoration | 57.94 | 58.50 |

The cached Session Snapshot read was below timer resolution at the median. The slowest individual Step on #1366 took 0.8 ms. The median within-run p95 for New Game went from 51.8 to 54.4 ms and for Load from 70.4 to 72.0 ms. Each run alternated 25 fresh and 25 restored sessions after loading content. Candidate times exclude storage, presentation and garbage collection.

To include the Browser Shell, run `PORT=<free> bun run bench:ecs --grep ' Dion menu replacement$'` in five more alternating pairs with the same driver. Time the confirming New Game click and the slot Load click until the menu closes and the prepared frame has been drawn. The observer runs after the installation task, before browser paint. These intervals include storage, frame preparation and installation. Median New Game time went from 51.2 to 50.9 ms and median Load time from 87.6 to 80.6 ms. No pair increased by more than 10%. The candidate-only timings above use a separate workload.

The median live JavaScript heap after 50 replacements rose from 29.37 to 29.46 MB. From replacement 20 to 50 it grew by about 0.20 MB on both revisions. The largest sample with both sessions live rose from 35.20 to 35.29 MB. These measurements exclude browser process memory.

The six [replacement tests](../../web/e2e/dion-replacement.e2e.ts) cover delayed and overlapping requests, ownership loss and reacquisition, takeover recovery, first-frame failure, audio reset and page exit. All 44 development browser tests selected for Mercenary III and ECS delivery passed, including the six [recorded flights](../../web/e2e/dion-eris-route.e2e.ts) on almere and all 33 Save and Session Resume checkpoints. All 15 Published Site tests passed. The full check on almere passed 3,816 unit tests and 14 tool tests. Six Blender tests were skipped because Blender 5.2 LTS was unavailable. Restricted citations passed locally.

For [#1360](https://github.com/odogono/mercenary/issues/1360), estimate 13 minutes of active agent work on implementation, tests and verification notes, excluding design discussion and review. Each full check took about four minutes unattended, the five benchmark pairs took about 90 seconds and the recorded flights took 3.4 minutes. Some runs overlapped other work.

### Mercenary III Resident measurements, 21 December 2026

Compare `e39b997c` with #1359 in five alternating pairs, parent first. Use the same Apple M5, Bun 1.4.5 and Chromium 151.0.7922.34 with @odgn/ecs 0.4.0. Copy [the command workload](../../web/e2e/dion-benchmark.ts), [benchmark](../../web/e2e/ecs-benchmark.ts) and [driver](../../web/e2e/ecs-benchmark.bench.ts) to a temporary export of the parent. Run `PORT=<free> bun run bench:ecs --grep ' (dion|dion-replacement|Dion startup|Dion menu replacement|dion-residents)$'` from each revision's `web/`. Times are milliseconds. Each entry is the median of five observations or five run medians. The last column counts pairs where the run median or single observation increased by more than 10%.

| Work | Parent | #1359 | Pairs above 10% |
| --- | ---: | ---: | ---: |
| Walk and turn Step | 0.02333 | 0.02833 | 5 |
| Take TAXICARD | 0.02188 | 0.02344 | 1 |
| Drop TAXICARD | 0.02500 | 0.02344 | 1 |
| 16 Fetch placements | 2.00 | 2.15 | 2 |
| Save capture | 1.506 | 1.519 | 0 |
| Save restoration | 56.44 | 56.30 | 0 |
| Initial construction | 66.9 | 67.9 | 0 |
| Navigation to ready frame | 590.9 | 588.6 | 0 |
| New Game candidate | 48.1 | 48.1 | 0 |
| Load candidate | 64.2 | 64.4 | 0 |
| New Game through menu | 52.4 | 50.7 | 1 |
| Load through menu | 79.0 | 71.5 | 0 |

Step crossed the investigation threshold in all five pairs. The difference between medians was about 5 µs per Step. The median within-run p95 rose from 0.04333 to 0.04833 ms. The slowest individual Step took 0.8 ms on both revisions. Median cached snapshot reads remained below timer resolution.

The initial implementation took 0.03438 ms for both Take and Drop against 0.02500 ms on the parent. Looking up only the requested label and indexing bus placements by opening order reduced both commands to 0.02500 ms in an intermediate run. Take still exceeded the threshold in four pairs there. In the final run above, only one pair exceeded it for each command. The median within-run p95 went from 0.05625 to 0.04063 ms for Take and 0.05313 to 0.04062 ms for Drop. The p95 for 16 placements stayed at 3.3 ms. Interpret these small differences with care. The timer resolution was 0.1 ms and each batch averaged 32 commands of each kind after the METIS walk, excluding candidate setup and label scrolling.

To investigate the remaining costs, alternate the intermediate build, a temporary copy bypassing the outer savepoint and a copy skipping the freeze on the projected Resident array. Retain component writes, flushes and immutable rows throughout. Across five runs per variant, Step medians were 0.02917, 0.03000 and 0.02750 ms respectively. Take medians were 0.02500, 0.02500 and 0.02344 ms. Neither change explained the full difference. Keep rollback and snapshot protection. Accept the measured 21% median Step increase for Phase 2. The additional 5 µs per Step leaves ample time within even the shortest EAGLE frame (four 50 Hz ticks, 80 ms), and the worst observed Step stayed at 0.8 ms. These timings cover simulation only. Recheck Step cost as more systems move into the World.

Median initial live JavaScript heap grew from 26.74 to 27.06 MB. After 50 replacements it grew from 29.48 to 29.87 MB, with about 0.22 MB growth between replacements 20 and 50 on #1359. The largest sample with both sessions live was 35.83 MB.

The full check on almere passed 3,826 unit tests and 14 tool tests. Six Blender tests were skipped because Blender 5.2 LTS was unavailable. Restricted citations passed locally. All 46 development browser tests selected for Mercenary III and ECS delivery passed, including six recorded flights, 33 Save and Session Resume checkpoints, interrupted Resident updates and invalid Load recovery. All 15 Published Site tests passed.

All 48 step identities and outcomes matched the [committed ledger](../research/dion-solution-playthrough-ledger.json) with no page errors across the 18-chapter run and a Chapter 10 rerun. The committed ledger and gameplay expectations are unchanged. Two steering failures surfaced in step 10.3.

- On a return to DION, the EAGLE stalled near ATROPOS at (72084, −27, −302698). Replaying heading 508 at throttle 5 produced no displacement over 40 frames. The [flight harness](../../web/playthrough/dion/flight.ts) now checks the clearance of both approach legs from the turn after leaving the Body. The launch point was 13,500 units or more behind that turn.
- The next run passed 17 chapters. At mine site four the EAGLE returned to foot mode on its second takeoff frame. Replaying the parked pose at heading 620 reproduced the touchdown at full throttle. Setting 4 reached altitude 1,609 in 20 frames. [Chapter 10](../../web/playthrough/dion/chapter-10.playthrough.ts) now uses that setting for the climb away from each mine. All five steps passed on rerun, including the ending.

For [#1360](https://github.com/odogono/mercenary/issues/1360), estimate 22 minutes of active agent work for implementation, verification and investigation, excluding design discussion and review. The complete serial run took two hours unattended and the Chapter 10 rerun took 36 minutes. Earlier runs stopped after about 10 and 61 minutes for the flight transaction and steering changes. The full check took about four minutes, the recorded flights 3.4 minutes and the other browser checks about four minutes. Some runs overlapped.
