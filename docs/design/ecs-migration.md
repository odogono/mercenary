# Migrating gameplay to odgn-ecs

[ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md) sets the direction for all three Titles. [ADR 0104](../adr/0104-author-gameplay-in-edl.md) covers content and tooling. The first production change depends on a tested release of odgn-ecs. The phases below describe planned work.

## Delivery order

Track the programme in Mercenary [#1329](https://github.com/odogono/mercenary/issues/1329) with milestones and explicit dependencies on upstream issues and releases. Each PR must leave the affected Title playable. Release library changes independently and pin Mercenary to the version that passed the consumer tests.

| Phase | Scope | Evidence needed to move on |
| --- | --- | --- |
| 0 | Library readiness and browser benchmarks | The selected release passes the checks below. Record baseline workloads for all three Titles. |
| 1 | Targ Site Ledger | Check strikes, reactions, the Metal Detector and restoration through the existing Save format. |
| 2 | Resident identity, Object Residence and the Carried Stack | Check Take, Drop, rotation, the BRIEFCASE split and cross-Body persistence. After [winning the election on VESTA](../../web/test/dion-vesta-election.test.ts) in Mercenary III, DOOR KEY A has its held bit set without joining the Carried Stack. |
| 3 | Player, Occupancy, movement and vehicles | Verify boarding, leaving, crashes, control changes and each Title's movement cadence. |
| 4 | Places, doors, lifts and Transporters | Check arrival, departure, Floor changes and restoration during travel. |
| 5 | Combat, transient effects and encounters | Preserve Effect Slot limits, hit order, random draws and the remaining lifetime of each effect across restoration. |
| 6 | Economics, campaign progress and global simulation | Check balances, one-time rewards, deadlines, destruction and endings. |
| 7 | NorthTalk adapter adoption, EDL authoring and inspection | Pass the adapter scenarios below. Check authored content against recovered identities and verify the published browser build. Trace a selected Resident back to its source. |
| 8 | Retire superseded infrastructure and simplify persistence | Remove remaining comparison code once permanent tests cover it. Prove equivalent validation and continuation before simplifying a codec. |
| 9 | Live reload for development | Safely apply compatible changes and refuse unsafe continuations without altering the current session. |

Within each phase, start with Targ, then Damocles, then Mercenary III, skipping Titles where the feature is absent. For each [feature migration](../adr/0103-adopt-odgn-ecs-across-the-titles.md#acceptance), include state, rules, script access, presentation inputs and persistence. Extract common behaviour when a second Title demonstrates the same rule. Start adapter development alongside the early phases so the gameplay work can continue with the current host.

## Initial effort estimate

Allow roughly **26–52 engineer-weeks** across both repositories, including integration and regression testing. The first 3–6 weeks cover readiness and one playable feature. This estimate assumes an engineer familiar with the Titles, reuse of the existing simulation functions and codecs, and targeted changes to the Blender workflow. Release waits and unrelated gameplay fixes can extend calendar time.

| Work | Engineer-weeks | Main uncertainty |
| --- | ---: | --- |
| Readiness and first production change | 3–6 | Query consistency, browser performance and the cost of fitting World construction into session startup and restore |
| Five feature phases across the Titles | 12–24 | How many of the roughly fifteen Title and feature combinations can reuse a preceding implementation, particularly for movement and campaign logic |
| NorthTalk adapter | 3–6 | Continuation restore, dialogue ownership and fault handling |
| EDL and authoring pipeline | 3–6 | Validating overrides and switching existing placements, Blender and browser loaders together |
| Inspector | 2–4 | Connecting visible objects, provenance, active Runs and system execution |
| Retiring old code and simplifying persistence | 1–2 | Demonstrating Save compatibility once comparison code is removed |
| Live reload | 2–4 | Preserving changes made during play and detecting incompatible active Runs |

The [Phase 1 verification](ecs-site-ledger-verification.md) supports proceeding with conditions. Within the five feature phases above, budget **3 engineer-weeks for Phase 2** (2 optimistic, 5 conservative) for Resident identity, Object Residence and the Carried Stack across all three Titles. Reuse Targ’s replacement lifecycle and benchmark, then measure the costs of bulk changes and each sequel’s persistence adapter. Re-estimate the remaining phases using observed reuse after Phase 2.

## Phase 2 baseline

[Phase 2](https://github.com/odogono/mercenary/milestone/3) starts at `84a357c93dd27df5d16614c9f9115c9f89aee430`, after the Site counter fix. [#1356](https://github.com/odogono/mercenary/issues/1356) captures the existing behaviour before moving Resident identity, Object Residence and the Carried Stack. The tests compare uninterrupted play with manual Save and Session Resume. The checked-in records are formatted JSON from the original codecs, dated 19–20 December 2026 UTC. Keep these inputs fixed when switching each Title. A new round trip alone can hide a matching change in both encoder and decoder.

| Title and migration | Capture point | What must survive |
| --- | --- | --- |
| [Targ #1357](https://github.com/odogono/mercenary/issues/1357) | [Take slots 25, 46 and 20](../../web/test/targ-resident.test.ts) with seed 1 and no Talk Scripts, then [save after dropping 46](../../web/test/fixtures/targ-resident.save.json). | The persisted order is oldest first. Reaching 46 restores its carried flag and appends it. Refusing an airborne Drop changes nothing. Default Drops remove 46 then 20. Each success raises exactly one corresponding World Event. |
| [Damocles #1358](https://github.com/odogono/mercenary/issues/1358) | In the [BRIEFCASE overflow case](../../web/test/damocles-take-drop.test.ts), [save after the first refused Drop](../../web/test/fixtures/damocles-resident.save.json) with 15 carried instances on ERIS. In the [cross-Body case](../../web/test/damocles-body-switch.test.ts), [save after taking the ERIS limo key](../../web/test/fixtures/damocles-cross-body.save.json) with slot 92 left on VESTA. | The refusal message does not repeat. Forward rotation brings the SUNSHADE to the head and backward rotation restores the BRIEFCASE and the full order. Moving changes the eventual placement. The next Drop splits the remaining 14 into nine carried and five stored. Take rejoins them in order. Returning to VESTA preserves the placement and the carried key. |
| [Mercenary III #1359](https://github.com/odogono/mercenary/issues/1359) | Follow the [METIS opening route](../../web/test/dion-carry-session.test.ts) to frame 251 and [save four frames later](../../web/test/fixtures/dion-resident.save.json). Also [save after winning the election](../../web/test/fixtures/dion-vesta-election.save.json) on VESTA. | Re-Take, backward rotation and Take at frames 281, 311 and 341 preserve slot order, the scrolling label, sound writes and NorthTalk continuation. The [VESTA election](../../web/test/dion-vesta-election.test.ts) sets slot 34’s held bit without adding it to the stack, including after restoration and rotation. |

Run the focused checks from `web/` before and after each switch.

```sh
bun test --timeout=30000 --only-failures test/{targ-resident,object-state,world-events,damocles-body-switch,damocles-take-drop,damocles-save-residence,damocles-stack-bytes,dion-carry-session,dion-carry,dion-vesta-election}.test.ts
```

For each migration, repeat with reversed entity allocation and verify ordered effects and future behaviour. Keep identifiers in the fixtures independent of ECS entity IDs. Measure single Take and Drop costs separately from bulk placement and restoration. Record active engineering time separately from unattended checks for [#1360](https://github.com/odogono/mercenary/issues/1360).

### Targ Resident migration

Keep the Targ change independently mergeable. Revisit shared mechanisms when [Damocles #1358](https://github.com/odogono/mercenary/issues/1358) demonstrates which operations the Titles have in common.

For [#1357](https://github.com/odogono/mercenary/issues/1357), give each distinct object slot one persistent Resident in the existing Gameplay Session World. Include sparse slots, Authored objects and reusable projectile slots. The first placement for a slot supplies its initial state. Reach considers every placement in content order. Shrine observations visit each slot once in first-placement order and exclude the boarded craft.

Move Object Residence, object flags and the Carried Stack together. This includes placements for projectiles, attackers and scripted ships. Keep combat timers, velocity, flight, Occupancy and rendering with their current owners. Commit compound changes across owners atomically.

#### Ownership and atomic changes

Store stable slot identity, Object Residence and independently meaningful flags on each Resident. Use the slot lookup only to find entities. On the session entity, keep the Carried Stack as ordered entity references. In Targ, membership alone determines whether a Resident is carried. Project carried Residence and the carried bit from membership wherever the Title defines that bit. Preserve every unrelated flag. Remove the session’s mutable residence and flag maps and slot stack.

Keep existing read fallbacks and gameplay refusals for unknown slots. An internal write outside the initial slot census is a programming error. Test that it cannot silently create a Resident.

Let the outermost compound operation own one World savepoint. Nested Site and Resident writes join it. A projectile hit must commit the Site strike and the projectile’s removal together. Capture any required values before mutation, including a displaced craft’s pose for Boarding. Stage changes to player and combat state and hold success effects until commit, then publish them in gameplay order. A later operation in the same Step sees the completed change synchronously. A refusal may still produce its usual feedback.

#### Compatibility and reactions

Validate a Save before constructing the World, including agreement between stack membership, carried Residence and any defined carried bit. Preserve the existing format, slot ordering and saved stack order. Resolve stable slots to new entity references. An older Save may omit an entire Authored object, which starts at its initial placement. Restore without replaying World Events.

Read live state through the typed World API. Project detached, slot-keyed collections and an ordered list of slots for Session Snapshots. Keep ECS entity IDs private.

Preserve the existing observation boundaries and reaction batches under [ADR 0085](../adr/0085-record-completed-world-changes-and-settle-their-reactions.md). In the [Shrine regression](../../web/test/world-reactions.test.ts), moving the crystal away and back within one Step records lost then received. The first handler already sees the returned crystal. Assert both the event sequence and the state seen by handlers.

#### Verification for #1357

Inject failures between writes in tests for Take, Drop, Boarding and projectile impacts. Verify that the failed operation rolls back, publishes no success effects and leaves earlier completed operations intact. An unexpected ECS fault stops play and blocks Save and Session Resume writes, preserving the last good checkpoint under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

Use the unchanged Phase 2 fixtures with both allocation orders. Compare uninterrupted play, manual Save and Session Resume through subsequent actions and ordered effects. Check affected routes in development and published delivery. Reuse the [Phase 1 measurements and thresholds](ecs-site-ledger-verification.md), timing normal Take and Drop individually, bulk placement and restoration separately. Report active engineering effort apart from unattended runs.

The original session and #1357 produced identical serialized command results, ordered effects, Session Snapshots and Save Snapshots in a seeded comparison. Take 25, 46 and 20, Drop 46, re-Take it, Drop twice, fetch each slot in content order, board craft 1 and fire over cell 0x23. Advance 120 frames at 60 Hz, restoring after frame 61. Use seed 1 with no Talk Scripts. The permanent [Resident tests](../../web/test/targ-resident.test.ts) retain the pre-migration Save and exercise both allocation orders.

On 20 December 2026, 261 focused tests, 28 development browser tests and 15 Published Site tests passed. The [delivery check](../../web/e2e/ecs-delivery-check.ts) also exercised Take and selected Drop through the Shell Console in both builds. All 15 Targ playthroughs on almere, including both Unbroken Runs, matched the [Gap Ledger](../research/targ-solution-playthrough-ledger.json) across 80 ordered steps with no page errors. The full check on almere passed 3,800 tests and 14 tool tests. Six tests skipped without Blender 5.2 LTS. Restricted citations passed locally. The parallel local run timed out in 17 sequel files, all of which passed serially.

For [#1360](https://github.com/odogono/mercenary/issues/1360), allow approximately 17 minutes of active agent work for this implementation, tests, benchmark investigation and notes. This excludes design discussion and human review. The remote playthroughs took about 80 minutes unattended and the full check took another four. Local tests and benchmark runs overlapped the playthroughs.

#### Targ measurements, 20 December 2026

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

### Damocles Resident migration

Split [#1358](https://github.com/odogono/mercenary/issues/1358) into two independently verifiable changes. First deliver [#1363](https://github.com/odogono/mercenary/issues/1363) under [ADR 0106](../adr/0106-replace-damocles-gameplay-sessions-atomically.md). Replace direct construction throughout play, tests, tools and benchmarks with asynchronous factories. Open the World asynchronously and keep play synchronous once ready. Preserve [Atlas Travel](../adr/0050-travel-from-a-sessionless-atlas.md), including the durable Session Resume write before the Atlas moves its marker. Verify the lifecycle before moving Resident state.

Reuse the [replacement coordinator](../../web/src/shell/replacement.ts) and move its cleanup reporting out of Targ. Allow the shared Title interface to accept synchronous or asynchronous creation. Mercenary III adopts asynchronous creation in [#1366](https://github.com/odogono/mercenary/issues/1366). Report Load success to the menu and Shell Console only after installation.

In #1358 create one persistent Resident per Catalogue instance with handling data (241 in the current payload). Key each by instance ID, including unplaced objects and reusable pool slots. Keep fixed scenery in the Catalogue and preserve its removal records when a Body is destroyed. Move Object Residence, removal, the Carried Stack, the BRIEFCASE Store and Pending BRIEFCASE Drop into the World. Keep Occupancy, trading, hazards, explosives, Transporters and campaign progression with their existing owners and coordinate compound operations across them.

Share transaction handling, stable identity lookup and ordered entity references where Targ and Damocles agree. Preserve Title-specific placement, stack history and effects, and the [shared sequel interaction rules](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md).

#### Damocles state ownership

Keep Catalogue defaults immutable. Store subsequent placements, placement classes and removal in the World. Preserve occupied status, island-relative surface positions, structure offsets, Floors and Insertion Groups. Project sparse departures and removals into Saves in their original order. Destroying a Body can suppress an existing departure without erasing it. A script can return the same Resident later. Keep pool positions and counters with the encounter system.

Resolve the carried flag independently of stack membership. A script override takes precedence until a Take or Drop clears it. Otherwise consult the explicit departure, then the BRIEFCASE Store, then the Catalogue default. A stored Resident counts as carried for flag checks while remaining outside the active stack.

Ordered entity references determine membership of the Carried Stack and BRIEFCASE Store. Keep the historical bytes outside their live ranges. Reconstruct the 21-byte buffer with carried slots from offset zero and stored slots from offset ten. Run the existing byte shifts against the previous buffer so a final Drop retains its Stale Head and a scripted removal can shift a different slot into the head.

A Sale commits the credit and Offered Object before the placement attempt. A subsequent refusal or warning preserves that Sale. Retrying must not credit it twice. A Purchase commits the debit and acquisition together.

Correct the Save decoder as part of #1358. Rotation can move the BRIEFCASE away from the head while its warning remains pending. Accept this state when the case remains in the eligible stack, preserve the warning without replaying it and require the case at the head for completion. Cancel the continuation when the case leaves the stack or the carried count falls to ten or fewer. Recheck trading and placement at the current location before completing it. Test manual Save and Session Resume between rotations.

#### Damocles verification gates

Verify each PR independently against its parent. Check compatible Saves, Session Resume and browser delivery in development and under the Published Site base path. Record active engineering effort separately from unattended runs for each PR.

- **#1363** — Exercise boot, replacement failures, overlapping requests, loss and reacquisition of ownership, and cleanup of abandoned, temporary and retired Worlds. Check both Atlas Travel and marker moves under refusal and failed writes. Measure startup, replacement latency and retained memory.
- **#1358** — Compare both allocation orders against the unchanged Phase 2 fixtures. Check cross-Body placements, stack history, refused actions, BRIEFCASE continuations, trading, removal and script returns. Inject failures between writes and verify rollback, ordered effects, synchronous reads and protection of the last good checkpoint. Run the affected Solution Playthroughs including Unbroken Runs. Apply the [Phase 1 performance criteria](ecs-site-ledger-verification.md) and measure ordinary Take and Drop separately from bulk placement and restoration.

#### Damocles lifecycle measurements, 20 December 2026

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

#### Damocles Resident measurements, 20 December 2026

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

### Mercenary III Resident migration

Split [#1359](https://github.com/odogono/mercenary/issues/1359) into two independently playable changes. Deliver asynchronous session construction and atomic replacement in a separate PR for [#1366](https://github.com/odogono/mercenary/issues/1366) under [ADR 0107](../adr/0107-replace-mercenary-iii-gameplay-sessions-atomically.md). Then migrate Resident state. Preserve the [frame cadence](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md) at 50 ticks per second, with eleven ticks per frame except for the four-tick EAGLE frames.

Give each of the 232 persistent Residents in the current playable export one entity for the Gameplay Session. Follow [the opening records](../../web/src/dion/tourcraftState.ts) in slot order, excluding slots 50–63. Keep each slot across model replacement, a missing model, temporary removal and Body changes. Leave transient Encounter actors and Effect Slots for Phase 5.

Keep Object Residence, the Held Bit, Carried Stack order and BRIEFCASE Store order independently readable. A Body offset of `0x78` alone cannot establish possession. An occupied EAGLE and unplaced objects can also have that value. DOOR KEY A can be held outside both lists after the VESTA election. Retain the [shared sequel rules](../adr/0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md) and Mercenary III’s own staging and effects. Dropping the BRIEFCASE with more than ten Residents splits the stack immediately in Mercenary III. Pending BRIEFCASE Drop belongs to Damocles.

Route every Resident write through the World, including those initiated by scripts, explosives, pawn transactions, craft and passenger services. Keep movement, Occupancy, economics, combat, service scheduling and campaign decisions with their current owners. Coordinate compound operations across those boundaries under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

#### Mercenary III state ownership

For Phase 2, the World owns the mutable Resident records and ordered references. The session caches a frozen projection in opening order for drawing, Saves and rule inputs. Take, Drop and rotation read that projection with the live ordered references. Scripts and services can also propose new rows. The [Resident system](../../web/src/dion/residents.ts) uses row identity to skip unchanged rows, writes the differences to components and projects each changed row back from its component. Only that result becomes session state. A failed compound operation rolls back the World and discards the proposed snapshot. This boundary lets pure rules work with stable slots without exposing entity references or maintaining a second mutable collection.

Preserve the exact saved placements of carried and stored Residents. Take, Drop and rotation stage objects in VOID according to [the existing rules](../../web/src/dion/carry.ts). Detonating a carried explosive can remove it without restaging the remaining objects. Restoring a Save must preserve those positions until an operation stages them again. Derive capacity and the inventory gauge from the active stack. Preserve the displayed label, incoming label and signed scroll independently.

Movement systems continue to decide the positions of buses, taxis and craft. Commit the resulting Resident placements in the same operation and read placement from the World. Keep service and flight state needed to advance movement. Project any repeated fields required by the current Save format and retain its consistency checks.

A pawn Sale credits the player and registers the offered slot before attempting placement. A refused placement preserves the completed Sale and cannot pay twice. Commit a Purchase debit and acquisition together. Preserve the order of messages, gauge changes, pickup scripts, panel closure and sound in [the session](../../web/src/dion/tourcraftSession.ts).

#### Mercenary III compatibility and selection

Use ordered World-local entity references for the Carried Stack and BRIEFCASE Store. Project stable slot numbers in list order into snapshots and keep the Resident records in opening order. Keep the current Save schema. In [the decoder](../../web/src/dion/tourcraftRestore.ts), require each slot in either list to identify a persistent Resident. For the current export, slots 50–63 have no such Resident. Refuse the whole record with an explanation identifying the list and slot. Preserve the active session and the stored record.

Keep the existing checks for duplicate references, capacity, gauge and Held Bits, including the VESTA exception. Preserve otherwise accepted states that can be represented, including oversized lists and a BRIEFCASE stored inside itself. Take tests capacity by equality. Leave broader validation changes to a separate investigation.

Later reads in the same Step see committed changes immediately. Keyboard and pointer Take still use the preceding frame’s candidate. Preserve it on restoration and refresh it only at the existing selection points. Keep the current Floor filter for interiors and slot zero followed by descending exterior slots for drawing. Allocation order must affect neither selection nor drawing.

#### Mercenary III verification gates

Verify each PR against its parent. Check manual Saves, Session Resume and browser delivery in development and under the Published Site base path. Record active engineering effort separately from unattended runs.

- **Lifecycle prerequisite (#1366)** — Exercise boot, Load, New Game, failed preparation, overlapping requests, ownership loss and reacquisition, protected records and audio recovery. Verify cleanup of abandoned and retired Worlds. Measure startup, replacement latency and retained memory.
- **#1359** — Run the unchanged [METIS and VESTA fixtures](#phase-2-baseline) with both allocation orders. Compare the first restored frame and subsequent play, including the label, gauge, sound writes and NorthTalk continuation. Test model replacement, cross-Body placement, pawn transactions, malformed references and preservation of unusual accepted records. Inject failures between writes and verify rollback, effect order and protection of the last good checkpoint.

Run all 18 Mercenary III playthroughs together on almere and compare all 48 recorded step identities and outcomes. Mercenary III currently has no Unbroken Run. Measure ordinary Take and Drop separately from bulk placement and restoration. Apply the [Phase 1 performance criteria](ecs-site-ledger-verification.md), including investigation of sustained increases above 10%. Reserve the cross-title comparison and revised estimate for [#1360](https://github.com/odogono/mercenary/issues/1360).

#### Mercenary III lifecycle measurements, 21 December 2026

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

#### Mercenary III Resident measurements, 21 December 2026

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

## First production change

Replace the mutable [Site Ledger](../../web/src/session/sites.ts) behind [Targ's Gameplay Session](../../web/src/session/index.ts). Give each of the 256 cells a stable identity. A Faction Reaction spends its identifier, so that identifier cannot identify the Site. Keep both faction counters independently of current destruction. The Anti Time Bomb can restore a Site without reversing the count.

1. Populate each Site once from New Game data or validated Save data. Preserve the existing table order and counter fields when capturing a Save Snapshot.
2. Move the strike operation and its ordered World Events together. At the Gratitude Threshold, deliver destruction before gratitude. Check the World Port, the Metal Detector and diagnostic observations against the same state.
3. Replay a strike, restoration and second strike. A spent reaction stays spent. Repeat with a Save and Session Resume between operations and a different ECS allocation order on restore.
4. Compare queued dialogue, rewards and subsequent random draws with uninterrupted play. Start from the [ledger](../../web/test/site-ledger.test.ts), [persistence](../../web/test/site-persistence.test.ts), [World Event](../../web/test/world-events.test.ts) and [Talk Script](../../web/test/reactions-talk.test.ts) tests.

### Targ implementation decisions for #1340

Use [asynchronous construction and atomic replacement](../adr/0105-replace-targ-gameplay-sessions-atomically.md) for New Game, Save restoration and Session Resume. Remove direct synchronous construction even for fixtures without Sites. Once the Gameplay Session is ready, commands, Steps, reactions and snapshot capture stay synchronous. Define the components in TypeScript for this phase. EDL authoring and inspector integration follow in phase 7.

Give each Site an immutable cell number and one mutable byte. The byte preserves the exact flags and remaining Faction Reaction from the initial table or Save. Keep both faction counters together on the session entity. A second counted destruction after restoration increments the counter again, even when the Site has spent its reaction.

Build a fixed index of entity references by cell during construction. Strikes, the Metal Detector and World Port look up Sites through this index. Read the byte from the entity each time. Project observations and the Save table in cell order.

Commit the Site byte and both counters in one ECS savepoint. Return the ordered World Events to the Gameplay Session, which removes the projectile and records the impact before publishing them. An unexpected ECS fault stops the session and blocks Save and Session Resume writes under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

Every qualifying strike records destruction followed by gratitude, leaving the Site's reaction unspent. The [Talk Script](../../web/src/talk/scripts/reactions.talk) limits thanks and rewards to once per Gameplay Session. Preserve repeated gratitude events in the [comparison cases](../../web/test/site-ledger-comparison.test.ts).

Use a test-only construction option to reverse entity allocation. Run the comparison cases in both orders and switch order across Save and Session Resume restoration. Compare targeting, Save fields, observations, ordered events, dialogue, rewards and subsequent random draws. Keep the former ledger only as a test oracle until [#1342](https://github.com/odogono/mercenary/issues/1342) verifies permanent coverage, browser performance and both Targ Solution Playthrough routes with their Unbroken Runs.

**Separate Save validation question.** Repeated restoration and destruction can push a counter above the number of Sites its faction originally owned. The [current validator](../../web/src/session/index.ts) rejects such a Save. Keep that check for #1340 and investigate the limit separately from the storage change.

## Acceptance for each feature

- Run the previous implementation as a test oracle against identical starting data, input and elapsed simulation time. Compare ordered events, presentation, saved state and future behaviour. Switch production ownership once and remove the oracle when permanent tests cover the cases.
- Test [Save compatibility](../adr/0103-adopt-odgn-ecs-across-the-titles.md#content-scripts-and-saves) with existing Saves and Session Resume records. Compare the first restored frame and the rest of the input sequence.
- Exercise the feature through the development server and the [Published Site](../adr/0093-publish-the-app-to-github-pages-from-this-repository.md) under its exported base path. Check browser imports and asset requests in both.
- Run affected [Solution Playthroughs](../../web/playthrough/README.md) on almere and check for Step Regressions against the committed Gap Ledgers. Include the available Unbroken Runs for Targ and Damocles. Mercenary III currently uses chapter starts. Repeat across all Titles for shared changes.
- Compare repeat runs in the same browser on the same host. Investigate sustained increases above 10% in simulation or snapshot time. Block a change that causes missed frame deadlines, excessive memory growth or noticeably slower loading. Record the measurements and outcome with the PR.

### Phase 1 verification for [#1342](https://github.com/odogono/mercenary/issues/1342)

Compare the parent of the Site Ledger switch (`eafa496d`) with the merged change (`1ee15173`) on almere using the same Chromium build, settings and workloads. Standardise the benchmark before comparing results. The original sweep averaged 256 repetitions and the merged version timed one. The restore workload also changed. Keep the whole-session measurements and isolate World construction, Site allocation, strikes and restoration. Investigate sustained increases above 10% in simulation or Session Snapshot time. Explain the absolute cost of the sweep. Apply the frame, memory and loading criteria above.

Run five pairs, alternating which revision runs first. Report medians, 95th percentiles and paired differences in milliseconds and percentages. Treat an increase above 10% in at least four of five pairs as sustained. Alongside walk and turn, measure complete Steps in deterministic Targ combat, including destruction, Anti Time Bomb restoration, repeated strikes, gratitude and queued dialogue.

Increase repetitions when a measurement approaches the browser timer's resolution. Report absolute times and omit ratios where the timer cannot distinguish the difference reliably, particularly for cached Session Snapshot reads.

Separate page-to-playable time from Gameplay Session creation. Time cold startup to interactive presentation, New Game to its interactive opening and Load to the restored position with simulation advancing. Use a Save whose position differs from the current one. The Browser Shell can remain ready throughout Load. Exclude the intentional duration of the Arrival.

Measure initial retained memory and retention after 50 alternating New Game and Load operations, allowing cleanup to finish before collecting garbage. In a separate benchmark run, pause immediately before installation with both sessions live and sample the JavaScript heap. Report the highest observed overlap sample and make clear that total browser process memory is outside this measurement. Keep the pause out of latency measurements.

Run both Targ Solution Playthroughs, their Unbroken Runs and the Evidence Playthroughs. Require all 80 previously passing steps in the [committed Gap Ledger](../research/targ-solution-playthrough-ledger.md), checking chapter and step identities against the unchanged baseline. Purchase accounts for 17 steps and Theft for 16, repeated in the Unbroken Runs, with 14 more from the Evidence Playthroughs.

For this pilot, benchmark and check browser delivery for all three Titles. The shared changes concern Save controls and console handling. Exercise those paths directly in Damocles and Mercenary III and extend Solution Playthroughs to an affected sequel if its behaviour changes.

Keep the pre-ECS encoded Saves, existing snapshot keys and independently recorded outcomes. Preserve both allocation orders, Save and Session Resume continuations, ordered World Events, dialogue, rewards, subsequent random draws, Metal Detector readings and World Port checks. Retain both 256-cell sweeps and the asymmetric gratitude thresholds as permanent behavioural invariants. Derive expectations from the original fixtures and recorded outcomes independently of the implementation under test. Compare the faction counter validation boundary on both revisions, retain a regression case and track the existing limitation separately.

Keep #1342 open and retain the oracle while a blocking regression remains or permanent coverage is incomplete. Fix Title-specific regressions here and track general ECS defects upstream. A conditional go can cover understood, non-blocking costs only. A gameplay regression or attributable missed frame deadline blocks Phase 2.

Publish a report under `docs/design/` with the revisions, environment, commands, measurements, regressions and their disposition. Keep raw output out of version control unless it adds lasting diagnostic value. Distinguish measured work from elapsed time and estimates. Give optimistic, expected and conservative Phase 2 estimates with explicit assumptions about AI assistance, migration overhead and reuse across Titles. Recommend whether to proceed, proceed with conditions or stop.

Deliver one PR with independently reviewable commits. First standardise and extend the benchmark, then collect equivalence and performance evidence. Once acceptance passes, establish permanent coverage before retiring the oracle. Finish with the report and revised Phase 2 estimate. Retain the reusable benchmark and deterministic combat workload for subsequent phases. Keep historical compatibility adapters outside production and remove them after comparison. File the faction counter validation issue separately.

## Readiness before the first production change

Test the public TypeScript API from a consumer using the in-memory backend. Run the same checks against an upstream candidate and the package Mercenary would install. Keep a minimal reproduction of each library defect upstream.

| Check | Required result |
| --- | --- |
| Query after a write | Start with values 1 and 2. Change 1 to 3. A later query in the same Step finds 3, excludes the old value and returns 2 then 3 when sorted ascending. |
| Component membership | Add and remove a component. Query between removal and flush, then flush and query again. Both reads agree that the component is absent. Check rollback restores the previous membership and values. |
| Atomic operations | Change two related components, fail the operation after the first write and verify that neither has changed. Repeat with an intermediate flush. Earlier completed operations survive. |
| Synchronous execution | After World construction, complete a command, its dependent queries, a chain of reactions and snapshot capture without yielding. Repeat outside a frame without advancing time. |
| Deterministic order | Create equivalent Worlds in different allocation orders and restore one from a Save. Supply explicit Title keys for ties and compare target selection, event order and results. |
| Browser modules | Load the selected entry points through the development import maps and the [static export](../adr/0093-publish-the-app-to-github-pages-from-this-repository.md) under the published base path. Exercise the same operations in both. |
| Cost | Replay identical workloads against the current code and the ECS candidate. Include queries, writes, reaction settlement, flushes and snapshot construction. Report startup, steady-state Step time, slow frames, memory growth and Save and restore time separately. |

### Why query consistency comes first

In probes of [0.3.0](https://github.com/odogono/odgn-ecs/tree/v0.3.0/impl/ts/ecs), the World API returned a new field value for a row selected by its old value. Re-reading a removed component before flushing could also bring it back. Capture both cases as regressions. An operation's callers must be able to rely on the same result regardless of whether another reader queried first.

Check the existing synchronous savepoint support before extending the library. A storage rollback covers only the state it owns. During migration, validate related changes to any remaining session fields before publishing the operation or its effects.

## NorthTalk adapter work

Keep the [shared host](../../web/src/talk/host.ts) in production during the initial gameplay changes. Develop and verify the adapter separately against [ADR 0101](../adr/0101-share-northtalk-across-the-titles.md) and the [NorthTalk migration scenarios](northtalk-migration.md).

- Check the dependency pairing before switching. Mercenary currently uses `@northtalk/ts` 0.15.0, while `@odgn/ecs-talk` 0.3.0 requires 0.17.0. Verify the selected pair against saved continuations and both browser delivery paths.
- Route script operations through the Title's World Port. In the [Shrine round trip](../../web/test/world-reactions.test.ts), deliver lost then received, let both handlers see the current placement and pay 11 credits in total.
- Preserve the dialogue queue, input ownership, remaining waits and buffered answers across Save and Session Resume. In the Damocles offer, an early Y survives restoration and is consumed once.
- Share one Reaction Budget across the Step. On a fault, stop the session, report the responsible script and event and preserve the last good checkpoint. Check that restoring it replays no historical World Events.

## Content and authoring

1. Generate EDL from each Title's validated Data Payload. Run generation twice on identical input and compare the output. Preserve the stable key and provenance of each recovered subject. Recovered-only comparisons must work with authored inputs omitted.
2. Compose generated and authored definitions before building a World. The [0.3.0 EDL specification](https://github.com/odogono/odgn-ecs/blob/v0.3.0/spec/edl.md) supports extending atoms. Duplicate entity declarations are unsafe as overrides. Require one resolved definition per identity, with diagnostics for ambiguous changes, missing subjects, duplicate slots and invalid script or geometry references.
3. Move the [Shrine](../../assets/targ/objects/authored-shrine.json), [transit gate and landing depot](../../assets/targ/README.md) together. Preserve slots 64, 65 and 66, positions and geometry references. Preserve the Shrine's approach, region and Talk Script. Check the [Save from before the Shrine was added](../../web/test/shrine-talk.test.ts) and [both presentation presets](../../web/e2e/authored-buildings.e2e.ts).
4. Switch the [asset loader](../../web/src/geometry/targAssets.ts), [Blender workflow](../../tools/blender/README.md) and validation together. Cover both object placements and structure cell assignments. Recompute Sidecar hashes and verify a geometry round trip cannot duplicate or lose a placement. Share the resolved placements with the [Targ Asset Browser](../../web/src/targAssetBrowser/entries.ts) without starting play.
5. Load the same validated definitions in development and in the [Published Site](../adr/0093-publish-the-app-to-github-pages-from-this-repository.md). Check includes and script references under the exported base path.

## Repositories and dependencies

| Work | odgn-ecs | Mercenary | Depends on |
| --- | --- | --- | --- |
| Readiness | Fix [query membership and ordering (#75)](https://github.com/odogono/odgn-ecs/issues/75) and [removal (#76)](https://github.com/odogono/odgn-ecs/issues/76). | Run consumer checks [#1334](https://github.com/odogono/mercenary/issues/1334) and browser benchmarks [#1335](https://github.com/odogono/mercenary/issues/1335) in parallel. | Browser delivery and release pin [#1336](https://github.com/odogono/mercenary/issues/1336) depend on both consumer tasks and both fixes. |
| Gameplay | Supply general ECS APIs. | Prepare comparison cases [#1337](https://github.com/odogono/mercenary/issues/1337) during phase 0. | The Site Ledger switch [#1340](https://github.com/odogono/mercenary/issues/1340) needs #1336 and #1337. Verify equivalence in [#1342](https://github.com/odogono/mercenary/issues/1342) before phase 2. |
| NorthTalk | Provide host integration, limits and continuation support [#77](https://github.com/odogono/odgn-ecs/issues/77). | Bind the World Port, dialogue, input and reactions. | Switch only after the current host's scenarios pass. |
| EDL | Provide reusable composition and conflict diagnostics [#78](https://github.com/odogono/odgn-ecs/issues/78). | Generate and validate Title content, author overrides and update asset tooling. | Stable keys and component definitions for each migrated feature. |
| Inspection | Expose query, system and change information [#79](https://github.com/odogono/odgn-ecs/issues/79). | Connect the game view, provenance, scripts and World Events to the inspector. | Start with the Site Ledger and extend as features move. |
| Reload | Support safe reconciliation of definitions and script state [#80](https://github.com/odogono/odgn-ecs/issues/80). | Decide whether a running Title can continue and explain refusals. | EDL composition and NorthTalk continuation checks. |

## Developer tools

Verify [inspection and live reload](../adr/0104-author-gameplay-in-edl.md#development-tools) against a control session. Select the same Resident on screen and by component and check that both paths reach the same source. Compare simulation time, random draws and event delivery with the inspector open and closed.

For live reload, validate a candidate between settled Steps. Test a placement change after the player has carried the object away and a script edit while a prompt has a buffered answer. Check that a compatible edit leaves the object carried and consumes the answer once. For an incompatible edit, verify that the original session still works after refusal. Verify that the published app works without a development reload service and that production restoration still enforces the same compatibility checks.
