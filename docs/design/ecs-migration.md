# Migrating gameplay to odgn-ecs

[ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md) sets the direction for all three Titles. [ADR 0104](../adr/0104-author-gameplay-in-edl.md) covers content and tooling.

## Delivery order

Track the programme in Mercenary [#1329](https://github.com/odogono/mercenary/issues/1329) with milestones and explicit dependencies on upstream issues and releases. Each PR must leave the affected Title playable. Release library changes independently and pin Mercenary to the version that passed the consumer tests.

### Status on 2 January 2027

| Phase | Status | Where to look |
| --- | --- | --- |
| 0–1 | Complete. The Site Ledger pilot supported starting Phase 2 with conditions. | [Readiness and pilot criteria](ecs-site-ledger-verification.md#original-pilot-plan), [results](ecs-site-ledger-verification.md#results) and [subsequent counter fix](ecs-site-ledger-verification.md#counter-validation-after-the-pilot) |
| 2 | Complete. Proceed with conditions. | [Individual migrations](ecs-resident-verification.md) and [cross-title assessment](ecs-phase-2-assessment.md) for [#1360](https://github.com/odogono/mercenary/issues/1360). |
| 3 | In progress. Targ now has [Boarding and Leave](#targ-boarding-and-leave), [player pose and walking](#targ-player-pose-and-walking), [vehicle controls and flight](#targ-vehicle-controls-and-flight) and [landings and crashes](#targ-landings-and-crashes) in the World. Damocles has [Boarding and Occupancy](#damocles-boarding-and-occupancy), [player pose and walking](#damocles-player-pose-and-walking) and [vehicle controls and flight](#damocles-vehicle-controls-and-flight). | Next, [Damocles landings and crashes](ecs-phase-2-assessment.md#phase-3-sequence). |
| 4–9 | Planned. | Apply the [acceptance criteria](#acceptance-for-each-feature) to each feature. |

### Phase scope

| Phase | Scope | Evidence needed to move on |
| --- | --- | --- |
| 0 | Library readiness and browser benchmarks | The selected release passes the [readiness checks](ecs-site-ledger-verification.md#phase-0-readiness). Record baseline workloads for all three Titles. |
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

## Acceptance for each feature

- Run the previous implementation as a test oracle against identical starting data, input and elapsed simulation time. Compare ordered events, presentation, saved state and future behaviour. Switch production ownership once and remove the oracle when permanent tests cover the cases.
- Test [Save compatibility](../adr/0103-adopt-odgn-ecs-across-the-titles.md#content-scripts-and-saves) with existing Saves and Session Resume records. Compare the first restored frame and the rest of the input sequence.
- Exercise the feature through the development server and the [Published Site](../adr/0093-publish-the-app-to-github-pages-from-this-repository.md) under its exported base path. Check browser imports and asset requests in both.
- Run affected [Solution Playthroughs](../../web/playthrough/README.md) on almere and check for Step Regressions against the committed Gap Ledgers. Include the available Unbroken Runs for Targ and Damocles. Mercenary III currently uses chapter starts. Repeat across all Titles for shared changes.
- Compare repeat runs in the same browser on the same host. Investigate sustained increases above 10% in simulation or snapshot time. Block a change that causes missed frame deadlines, excessive memory growth or noticeably slower loading. Record the measurements and outcome with the PR.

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

The [Phase 1 verification](ecs-site-ledger-verification.md) supports proceeding with conditions. Within the five feature phases above, budget **3 engineer-weeks for Phase 2** (2 optimistic, 5 conservative) for Resident identity, Object Residence and the Carried Stack across all three Titles. Reuse Targ’s replacement lifecycle and benchmark, then measure the costs of bulk changes and each sequel’s persistence adapter. See the revised estimate below.

## Remaining estimate after Phase 2

Budget **29 engineer-weeks** for Phases 3–9, with 18 optimistic and 44 conservative. The [phase estimates](ecs-phase-2-assessment.md#remaining-effort) include integration, compatibility, review and regression triage. Reuse the shared transaction and replacement paths. Measure movement writes against the Step budget and recheck the previously intermittent Snow Island landing and Mercenary III fleet behaviour on affected changes.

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

## Phase 2 cross-title assessment

For [#1360](https://github.com/odogono/mercenary/issues/1360), compare the [Phase 2 baseline](#phase-2-baseline) at `84a357c9` with the merged result on `main`. Record the exact revisions in the report. Use the [individual migration measurements](ecs-resident-verification.md) to attribute changes. Keep all five original Save fixtures, reversed allocation tests, permanent behavioural coverage and reusable benchmarks. Retire temporary comparisons only once permanent checks cover their cases and pass.

Replay deterministic cases against both revisions with the same seeds, inputs and elapsed simulation time. Compare ordered effects, presentation, saved state and subsequent play. Turn new differences into permanent regression cases. Audit the mutable owner of each migrated fact across all three Titles. Trace how immutable projections are produced and consumed, and record remaining compromises and deferred improvements.

Run all 80 playthrough tests on almere, including the three Unbroken Runs and two steering tests outside the Gap Ledgers. The 78 recorded chapters cover 80 steps in Targ, 123 in Damocles and 48 in Mercenary III. Archive each run before the [harness](../../web/playthrough/README.md) clears its results. Add a separate, reusable command to verify complete chapter sets, ordered step identities, outcomes and page errors. Preserve the existing workflow for partial runs.

Investigate every failure and retain the first result alongside retries. An unexplained failure precludes an unconditional pass. A demonstrated harness fault may allow a conditional pass with a tracked follow-up. A confirmed gameplay regression blocks progression. Fix blockers within this assessment and track unrelated improvements and non-blocking optimisations separately.

### Performance decisions

Use the current [benchmark suite](../../web/README.md#ecs-readiness) on both revisions. Document the construction and cleanup adaptations needed in temporary baseline exports. Leave production code unchanged for measurement. Measure navigation to ready, New Game, Load, subsequent frame intervals and retained memory consistently for all three Titles. Report simulation costs separately from browser timings.

Follow the [Phase 1 verification](ecs-site-ledger-verification.md). Investigate increases above 10% in at least four of five paired runs. Justify each accepted regression.

- **Memory** — Measure retained JavaScript heap after garbage collection through 50 alternating New Game and Load replacements. Compare growth from replacement 20 to 50 on both revisions. Explain any stable increase before accepting it. Block reproducible accumulation caused by abandoned Worlds.
- **Loading** — For startup, New Game and Load individually, block a reproducible increase exceeding both 20% and 100 ms. Investigate visible stalls even below those thresholds.
- **Cadence** — Keep the 16.7 ms simulation Step budget. Compare browser frame intervals against the display cadence on the same host across both revisions. Report isolated scheduling spikes separately. Block reproducible deadline misses attributable to the migration.

### Report and remaining work

Publish the assessment in `docs/design/ecs-phase-2-assessment.md` and link it from this roadmap. Preserve the historical verification reports. Commit compact JSON measurements and verification summaries alongside the report. Include revision hashes, environment versions, workloads and reproduction commands. Keep bulky traces, screenshots and temporary exports outside Git.

Assess whether the migration made behaviour easier to share and maintain. Compare components, identity lookup, transactions, session lifecycles, persistence and gameplay rules. Identify duplication, remaining complexity and opportunities for reuse supported by examples from the Titles.

Estimate Phases 3–9 individually with optimistic, expected and conservative figures for one experienced engineer using AI assistance. Include integration, compatibility testing, review, regression triage and any new upstream gaps. Exclude completed upstream work. Account separately for active agent work, unattended execution and human engineering effort. Mark missing time records explicitly. Never convert agent minutes directly into engineer-weeks.

Update the roadmap with a recommendation to **proceed**, **proceed with conditions** or **hold**. Outline independently playable Phase 3 changes, dependencies, reusable infrastructure and the first recommended Targ change. Leave detailed design, issue creation and implementation to Phase 3.

## Targ Boarding and Leave

The first Phase 3 change gives the [session entity](../../web/src/session/targWorld.ts) an optional reference to the occupied Resident. Absence means on foot. Slot zero is a real craft. [Boarding](../../web/src/session/residents.ts) removes the craft's placement and sets the reference in one savepoint. Leave and crash ejection park the craft and clear the reference together. The [Gameplay Session](../../web/src/session/index.ts) resolves the selected pose before Boarding and projects the stable slot into the Mover's GameState. Movement calculations and the Save format stay unchanged.

The [Dart Save](../../web/test/fixtures/targ-occupancy.save.json) comes from `0ab8f93ef9a5a2274634c87dbb28b1488355fc05`, with seed 1 and no Talk Scripts. Board slot 1, set X to 555555 and heading to 1.25 radians, then capture. The [permanent tests](../../web/test/targ-resident.test.ts) compare uninterrupted play, Save and Session Resume under both allocation orders. They cover displaced reboarding, refusals, slot zero and failed flushes. The [browser check](../../web/e2e/ecs-delivery-check.ts) boards, leaves and reboards the Dart under both base paths.

A temporary comparison against the same revision matched all 21 checkpoints across slots 0, 1 and 5. For each slot, compare opening, Boarding, Leave after the pose change above, reboarding, a second Boarding attempt, a 1/60 s Step and a further 1/60 s after restore. Compare command results, ordered events, Session Snapshots and Save Snapshots.

On 23–24 December, 316 focused tests, three development delivery tests and 15 Published Site tests passed. The first run on almere completed 13 Targ chapters before we stopped it during the Purchase Unbroken Run. We retained those chapters and reran both Unbroken Runs from New Game. Purchase passed all 17 steps and Theft passed all 16. Together the 15 completed chapters matched all 80 ordered step IDs and outcomes in the [Targ Gap Ledger](../research/targ-solution-playthrough-ledger.json) with no page errors.

Run `PORT=5287 bun run bench:ecs --grep ' (targ|replacement|targ browser)$'` from each revision's `web/` on a free port. Five baseline-first pairs on Apple M5 with Chromium 151.0.7922.34 and Bun 1.4.5 gave the following medians. No simulation or snapshot median increased by more than 10% in four pairs. The slowest new Step took 1.4 ms against the 16.7 ms budget.

| Work | Before | With Occupancy |
| --- | ---: | ---: |
| Walk and turn Step, ms | 0.01833 | 0.02000 |
| Combat Step, ms | 0.01860 | 0.01907 |
| Snapshot read, ms | 0.00435 | 0.00439 |
| Browser ready, ms | 168.2 | 176.8 |
| New Game, ms | 20.1 | 19.5 |
| Load, ms | 22.5 | 22.9 |
| Frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 14.304 | 14.345 |

## Targ player pose and walking

The [player system](../../web/src/session/targPlayer.ts) commits the pose, Step Interlock, Room Transition cooldown and current and previous wall contact counts on the session entity. The pose includes speed and yaw velocity to continue movement. The existing [Mover](../../web/src/gameCore/index.ts) integrates input over elapsed seconds, using `referenceFrameRate` to set the pace (ADR 0083). The session retains Doorway Transitions and the temporary Free Look offset. The Mover, scripts, Saves and renderer use the same immutable projection. Boarding, Leave and crash ejection publish pose, Occupancy and craft placement together.

The [walking Save](../../web/test/fixtures/targ-walking.save.json) was captured at `21007559974feabf4ab7318b8d11d766f07a1e8a` after stepping from Room 1 into Room 88. The [player tests](../../web/test/targ-player.test.ts) replay the approach using seed 1 without Talk Scripts. They compare the first restored frame and 88 further Steps through manual Save and Session Resume. The transient wipe is absent from Saves, so this comparison disables the wipe on the live session. [Doorway tests](../../web/test/doorway-transition.test.ts) exercise the wipe and check that a failed arrival leaves the last walking pose in the source Room without starting a wipe.

A temporary replay with the wipe enabled matched the previous revision at 209 checkpoints. Compare settled events, snapshots and Saves after running, strafing, turning, Free Look, the doorway approach, subsequent walking both before and after restoration, and boarding and leaving the Dart. The [browser check](../../web/e2e/ecs-delivery-check.ts) verifies position and heading change on foot under both base paths.

On 25 December, 281 focused tests, 24 development browser tests and 15 Published Site tests passed. All 15 Targ playthroughs passed together on almere, including Purchase and Theft from New Game. All 80 ordered step IDs and outcomes matched the [Gap Ledger](../research/targ-solution-playthrough-ledger.json) with no page errors.

### Movement measurements

Repeat `PORT=5287 bun run bench:ecs --grep ' (targ|replacement|targ browser)$'` in five alternating pairs, baseline first, on Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34. Values are medians of run medians or individual measurements.

| Work | Before | With player motion |
| --- | ---: | ---: |
| Walk and turn Step, ms | 0.01833 | 0.02167 |
| Combat Step, ms | 0.01764 | 0.01774 |
| Snapshot read, ms | 0.00410 | 0.00410 |
| Save restoration, ms | 15.72 | 15.72 |
| Browser ready, ms | 171.3 | 165.4 |
| New Game, ms | 19.2 | 18.6 |
| Load, ms | 21.6 | 20.8 |
| Frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 14.365 | 14.384 |

Walking and combat initially rose by more than 10% in all five pairs. The Mover can return a fresh pose even while stationary. Comparing each field, including signed zeros, avoids rewriting identical poses. Combat went from 0.02146 ms in the first implementation to 0.01774 ms in the final series. No final combat median exceeded its paired baseline by 10%.

Walking still exceeded 10% in all five pairs. In a separate five-pair diagnostic, bypassing only the player savepoint while preserving writes and flush measured 0.02500 ms against 0.02667 ms with rollback. The savepoint explains part of the cost. Keep rollback and immutable snapshots for the measured extra 3.3 µs per walking Step. The slowest individual Step in the final acceptance runs took 1.3 ms against the 16.7 ms budget. The [flight measurements](#targ-vehicle-controls-and-flight) below cover continuous movement.

## Targ vehicle controls and flight

The [player system](../../web/src/session/targPlayer.ts) handles throttle commands and projects flight mode, throttle, the optional Mover override and the latest poweramp reading from the [flight state component](../../web/src/session/targWorld.ts). The Carried Stack still determines whether the poweramp applies. The Mover uses that reading immediately and commits it together with the resulting pose. A hostile hit installs the tumble and removes the attacker and shot in one savepoint. The [landing changes](#targ-landings-and-crashes) extend this component to touchdown and the Colony Craft deck.

The [flight Save](../../web/test/fixtures/targ-flight.save.json) comes from `e7f8f7f6`. With seed 1 and no Talk Scripts, board the Dart, select notch 9, pitch up for 40 Steps at 50 Hz and turn for ten at 60 Hz. The [player tests](../../web/test/targ-player.test.ts) compare the first restored frame and the next 23 Steps after manual Load and Session Resume, including halving, doubling and shutting the throttle. They also check restoration during a tumble and rollback after a failed throttle or movement write. The [hostile encounter test](../../web/test/hostile-craft.test.ts) interrupts a hit during the flush.

A temporary comparison against `e7f8f7f6` matched all 397 checkpoints for commands, ordered events, snapshots and Saves. It covered takeoff, steering, restoration, poweramp pickup and Drop, a crash and a fall on foot. All 323 focused tests, 24 development browser tests and 15 Published Site tests passed. The [delivery check](../../web/e2e/ecs-delivery-check.ts) takes off and shuts the throttle under both base paths. All 15 Targ playthroughs passed on almere, including the Purchase and Theft Unbroken Runs from New Game. All 80 ordered Step IDs and outcomes matched the [Gap Ledger](../research/targ-solution-playthrough-ledger.json) with no page errors.

### Flight measurements

Run `PORT=5287 bun run bench:ecs --grep ' (targ|replacement|targ browser)$'` with the same benchmark files on both revisions. The [flight workload](../../web/e2e/targ-benchmark.ts) warms up the turning Dart for 60 Steps, fires and measures the next 60 Steps. The [browser workload](../../web/e2e/ecs-benchmark.bench.ts) samples 120 frame intervals while turning after takeoff and firing. These are medians across five alternating pairs, baseline first, on Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34.

| Work | Before | With vehicle component |
| --- | ---: | ---: |
| Flight Step with fire, ms | 0.02167 | 0.02167 |
| Walk and turn Step, ms | 0.02167 | 0.02167 |
| Combat Step, ms | 0.01753 | 0.01761 |
| Snapshot read, ms | 0.00408 | 0.00408 |
| Save restoration, ms | 15.96 | 16.14 |
| Browser ready, ms | 164.7 | 164.4 |
| New Game, ms | 18.3 | 17.8 |
| Load, ms | 20.6 | 20.7 |
| Flight frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 14.419 | 14.378 |

The highest individual flight Step with the vehicle component took 0.5 ms. No paired median for flight, walking, combat or snapshot reads rose by more than 10%.

## Targ landings and crashes

The [Mover](../../web/src/gameCore/index.ts) still decides whether a touchdown is a landing or a crash and clears the verdict on its next Step. The [player system](../../web/src/session/targPlayer.ts) commits that verdict and the Colony Craft flag on the `flightState` component. A walker can reach the deck by lift or fall from it, so these fields also apply on foot. A landing keeps the pilot aboard. A crash parks the craft at its final pose, clears Occupancy and returns the player to walking height in one savepoint. Leave uses the same parking rule, including the deck's low altitude byte. A walker tumbling from the deck has no craft to park. The session emits the tone and verdict after the commit and preserves the control input held at impact.

The [Save before impact](../../web/test/fixtures/targ-touchdown.save.json) comes from `2c4b3526` with seed 1 and no Talk Scripts. Board the Dart, set altitude to 1024 and heading to zero, select notch 9 and dive for 12 Steps at 50 Hz. The [player tests](../../web/test/targ-player.test.ts) compare manual Load and Session Resume before and after impact. The next Step must report one crash and one Leave. Restoring after impact must let the player walk without repeating either event. Fault injection checks rollback to the airborne pose during [ejection](../../web/test/targ-resident.test.ts) and [deck entry](../../web/test/colony-craft.test.ts).

A temporary comparison against the same revision matched 240 of 243 checkpoints exactly. The only differences were the saved or restored pitch at three checkpoints where a tumble ended with Free Look held. The live view was already level, so subtracting the offset again used to save a tilt of −0.02094 radians. Manual Load and Session Resume now start level. Uninterrupted play still continues held Free Look. Command results and ordered events matched throughout. It covered gentle landings, crashes, slot zero landing on the deck and falls on foot with and without Free Look, including restoration on both sides of touchdown. All 328 focused tests, 24 development browser tests and 15 Published Site tests passed. The [browser check](../../web/e2e/ecs-delivery-check.ts) dives into the ground, reboards the parked Dart and takes off again under both base paths. All 15 Targ playthroughs passed on almere, including both Unbroken Runs. All 80 ordered Step IDs and outcomes matched the [Gap Ledger](../research/targ-solution-playthrough-ledger.json) with no page errors.

### Touchdown measurements

The [flight benchmark](#flight-measurements) ran in five alternating pairs against `2c4b3526` on the same Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34. These medians measure ongoing movement and combat with the extra flight fields.

| Work | Before | With touchdown |
| --- | ---: | ---: |
| Flight Step with fire, ms | 0.02333 | 0.02167 |
| Walk and turn Step, ms | 0.02333 | 0.02333 |
| Combat Step, ms | 0.01952 | 0.01855 |
| Snapshot read, ms | 0.00427 | 0.00415 |
| Save restoration, ms | 16.54 | 17.36 |
| Browser ready, ms | 181.5 | 181.7 |
| New Game, ms | 19.1 | 19.3 |
| Load, ms | 23.2 | 21.9 |
| Flight frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 14.418 | 14.396 |

The player system compares the fields declared by the flight state schema on every Step. Walking rose by 10.7% in one pair and by less than 4% in each of the other four, with the same overall median. The slowest measured Step with touchdown took 2.6 ms against the 16.7 ms budget.

## Damocles Boarding and Occupancy

[Damocles Residents](../../web/src/damocles/residents.ts) commit the session entity’s occupied Resident reference and the craft’s Object Residence in one savepoint. The [Gameplay Session](../../web/src/damocles/session.ts) still checks admission and controls the Mover. It reads the stable instance ID through the World for scripts, presentation and Saves. The component also remembers the departure to use if Leave cannot place the craft in a structure. Landing on a Body, Atlas Travel and Transporter travel clear that fallback. As before, a Save made aboard omits the departure, so the fallback after restoration is the Catalogue residence.

The [limo Save](../../web/test/fixtures/damocles-occupancy.save.json) comes from `256d7d4d`. Board slot 5 on ERIS with its Vehicle Key held and save before moving. The [Boarding tests](../../web/test/damocles-boarding.test.ts) restore it with reversed entity allocation and compare the first frame, movement, Leave and reboarding with uninterrupted play and Session Resume. An injected flush failure during either command stops the session without publishing the change or replacing the last good Resume.

A temporary comparison against the same revision matched all 158 checkpoints for the limo and EAGLE NINE S E. It compared command results, ordered effects, snapshots and comparable Save data across key refusal, repeated Boarding, throttle changes, takeoff, refused Leave in flight, landing, Leave and reboarding, including restoration with reversed allocation.

All 189 focused tests, 30 development browser tests and 15 Published Site tests passed. The [browser check](../../web/e2e/ecs-delivery-check.ts) loads the pre-migration Save, leaves the limo and reboards it under both base paths.

On almere, 46 of 47 Damocles playthroughs passed together, including both space steering tests. In the Unbroken Run, the [intermittent Snow Island failure](ecs-resident-verification.md) recurred at step 2.2. The player was on foot on Snow Island with no Sorting Office bound. Both revisions found the Sorting Office at the reported position when queried with all Models loaded. The cause remains open. Repeating the Unbroken Run alone from New Game without changes passed all 23 steps through destruction of ICARUS. With that retry, all 45 chapters matched the 123 ordered Step IDs and outcomes in the [Gap Ledger](../research/damocles-solution-playthrough-ledger.json) with no page errors.

### Damocles Occupancy measurements

Five alternating pairs ran against `256d7d4d` on the same Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34. The [command benchmark](../../web/e2e/damocles-benchmark.ts) alternates Leave and Boarding in the stationary limo. The table gives medians across runs.

| Work | Before | With Occupancy |
| --- | ---: | ---: |
| Board, ms | 0.175 | 0.175 |
| Leave, ms | 0.00625 | 0.00625 |
| Take, ms | 0.1625 | 0.1594 |
| Drop, ms | 0.1563 | 0.1625 |
| 16 placements, ms | 2.50 | 2.45 |
| Simulation Step, ms | 0.24333 | 0.24500 |
| Snapshot read, ms | 0.23525 | 0.23584 |
| Save restoration, ms | 10.72 | 10.76 |
| Browser ready, ms | 245.9 | 245.9 |
| New Game, ms | 12.0 | 11.8 |
| Load, ms | 16.8 | 16.4 |
| Frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 17.746 | 17.758 |

No paired simulation or snapshot median rose by more than 10%. The slowest measured Step with Occupancy took 1.1 ms.

## Damocles player pose and walking

The [Damocles player](../../web/src/damocles/player.ts) stores the immutable Pose on the session entity alongside the run toggle, on-foot pass phase, Free Look and the last step refusal. The [Gameplay Session](../../web/src/damocles/session.ts) still owns the shared VBL clock. In the central half of the cell it binds the proposed position and clamps it against the structure. At a cell boundary it changes the binding after the Pose commits. The player commits the accepted Pose, look offset and contact edge together. Doors measure the proposed position. The thud plays after the VBL work, once as contact starts.

Boarding and Leave commit the Pose with Occupancy and Object Residence. Atlas Travel, Transporter hops aboard and Body Landing commit the new Pose with the cleared departure. A lift arrival sets height and pitch together. The craft Mover still supplies the seated view. Save and Session Resume keep the run toggle, pass phase and the Pose without Free Look or bank. The craft words supply the bank on restoration. Wall contact starts afresh.

The [Spaceport Save](../../web/test/fixtures/damocles-walking.save.json) comes from `549b885c`. Start at local X 1400 and Z −820 with the door open 90 units, toggle running and apply forward walking input for 25 ms. The door is one unit short of fully open, one foot tick has elapsed and a quarter VBL remains. The [session tests](../../web/test/damocles-session.test.ts) compare uninterrupted play, Load with reversed entity allocation and Session Resume. At 60 Hz the player enters the doorway on Step 4 and reaches the interior on Step 8. A failed walking flush preserves the old view and last good Resume. The [Boarding tests](../../web/test/damocles-boarding.test.ts) interrupt Boarding with Free Look held and Atlas Travel with a departure to clear.

Temporary comparisons against the same revision matched 510 walking and 162 seated checkpoints. They compared snapshots excluding static surface data, ordered effects, comparable Save state and command results. The routes covered turning, facade and window contact, door approach and retreat, Free Look, restoration, Boarding refusals, driving, takeoff, landing, Leave, reboarding and a flight from DION to LACHESIS.

All 1,294 Damocles and Atlas unit tests, 38 development browser tests and 15 Published Site tests passed. The [browser check](../../web/e2e/ecs-delivery-check.ts) loads the Spaceport Save, walks through the doorway and turns under both base paths.

On almere, 46 of 47 playthroughs passed together. The Unbroken Run again reached Snow Island on foot with no Sorting Office bound at step 2.2. The browser trace shows successful responses for both `structure-01dab2` and `interior-02d47e` before the landing. Whether the session installed them remains unknown. The suite started before the final lift, cell-edge and read optimisations. The isolated Unbroken Run on the final code passed all 23 steps through destruction of ICARUS. With that retry, all 45 chapters matched the [Gap Ledger](../research/damocles-solution-playthrough-ledger.json) on all 123 ordered Step IDs and outcomes with no page errors.

### Damocles walking measurements

The first five pairs against `549b885c` showed a 25% increase in walking time and 19% in snapshot time. Selection and drawing read the same Pose from the World for every Resident. Reading the Body and eye position once per scan removed most of that cost without keeping a second copy of the Pose.

The table reports medians over five final alternating pairs on an Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34. The [simulation benchmark](../../web/e2e/ecs-benchmark.ts) walks and turns at 60 Hz.

| Work | Before | With player motion |
| --- | ---: | ---: |
| Walk and turn Step, ms | 0.24667 | 0.25833 |
| Snapshot read, ms | 0.23828 | 0.23591 |
| Board, ms | 0.18125 | 0.18125 |
| Leave, ms | 0.00625 | 0.00625 |
| Save restoration, ms | 10.78 | 10.68 |
| Browser ready, ms | 246.6 | 247.3 |
| New Game, ms | 12.0 | 12.1 |
| Load, ms | 16.6 | 16.6 |
| Frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 17.751 | 17.756 |

Walking rose by 4.7% overall. No paired median for walking or snapshot reads rose by more than 10%. The slowest measured Step took 0.5 ms. Heap growth over the 30 simulation batches rose from 149 KB to 169 KB. The replacement benchmark retained about 5 KB more after 50 replacements.

## Damocles vehicle controls and flight

The [flight system](../../web/src/damocles/flight.ts) stores the craft words, ticks and Enhanced pass count on the [session entity](../../web/src/damocles/sessionState.ts). Occupancy supplies the craft slot. It maps the stick, handles throttle keys, notches and scaling, and applies the launch gate. The [Gameplay Session](../../web/src/damocles/session.ts) still runs the main-loop join before reading the craft for a pass. This lets an emergency escape change the launch state before the [surface Mover](../../web/src/craft/pass.ts) runs. The last tick, resulting craft and seated Pose commit together before the pool runs. Space entry commits the pass and navigation together before binding the final surface cell. Throttle sounds follow successful writes.

In space the Pose holds the departure position on the Body while the [space pass](../../web/src/craft/space.ts) moves the craft and scans for the nearest Body. On Body Landing the flight system keeps just the range, pitch rate and nearest Body for the next launch. Boarding, Leave, Atlas Travel, Transporter hops and Body Landing commit the craft with the corresponding Pose and Resident changes. Landing and ejection rules remain in the session. A Save carries the partial pass. The Enhanced pass count spans seat changes but restarts on Load.

The [EAGLE Save](../../web/test/fixtures/damocles-flight.save.json) comes from `c9f5d656`. Board slot 3 on ERIS, press 4, fly straight for 30 passes, pitch up for 20 and launch. In space turn right for ten passes, pitch down for six and advance three ticks. The [Boarding tests](../../web/test/damocles-boarding.test.ts) compare the first frame and continued play across uninterrupted flight, Load with reversed allocation and Session Resume. They interrupt a launch, throttle change and space pass during flush and check rollback, effects and the last good Resume.

A temporary comparison against the same revision matched 371 checkpoints across the limo and EAGLE, including refusals, reboarding, takeoff, landing, launch, throttle changes, steering, a mid-pass Load and the DION to LACHESIS crossing. It compared command results, ordered effects, pass phase, snapshots excluding static surface data and Save state excluding NorthTalk's private group.

All 1,298 Damocles and Atlas unit tests, 38 development browser tests and 15 Published Site tests passed. The [delivery check](../../web/e2e/ecs-delivery-check.ts) loads the EAGLE under both base paths, verifies movement in space and checks that Leave keeps the player aboard.

All 47 Damocles playthroughs passed together on almere, including both space steering routes and the Unbroken Run from New Game to the destruction of ICARUS. All 45 chapters matched the [Gap Ledger](../research/damocles-solution-playthrough-ledger.json) on all 123 ordered Step IDs and outcomes, with no page errors.

### Damocles flight measurements

Run `PORT=5287 bun run bench:ecs --grep ' (damocles|damocles-replacement|damocles browser|damocles-residents|damocles-occupancy|damocles-flight)$'` with the same benchmarks and fixture on both revisions. The [simulation benchmark](../../web/e2e/ecs-benchmark.ts) turns in space at 60 Hz and compares continued play after restoration. The [browser benchmark](../../web/e2e/ecs-benchmark.bench.ts) samples 120 frame intervals during the turn. The table gives medians over five alternating pairs against `c9f5d656` on Apple M5 with Bun 1.4.5 and Chromium 151.0.7922.34.

| Work | Before | With flight state |
| --- | ---: | ---: |
| Flight Step, ms | 0.31500 | 0.30500 |
| Flight snapshot, ms | 0.29751 | 0.27847 |
| Flight Save restoration, ms | 10.42 | 10.40 |
| Walk and turn Step, ms | 0.25667 | 0.25583 |
| Walking snapshot, ms | 0.23206 | 0.23318 |
| Board, ms | 0.17500 | 0.18125 |
| Leave, ms | 0.00625 | 0.01250 |
| Browser ready, ms | 244.9 | 244.9 |
| New Game, ms | 11.9 | 11.9 |
| Load, ms | 16.6 | 16.5 |
| Frame interval, ms | 8.3 | 8.3 |
| Retained JS heap after 50 replacements, MB | 17.779 | 17.807 |

No paired median for simulation or snapshot time increased by more than 10%. The slowest flight Step took 1.1 ms. The longest browser frame interval was 10.4 ms on both revisions. Leave now clears the flight component in the same transaction as Occupancy and Pose. Its median increased by 6.25 µs, one timer increment per 16-command batch. Retained heap growth from replacement 20 to 50 rose from 89 KB to 109 KB.

## NorthTalk adapter work

Keep the [shared host](../../web/src/talk/host.ts) in production during the initial gameplay changes. Develop and verify the adapter separately against [ADR 0101](../adr/0101-share-northtalk-across-the-titles.md) and the [NorthTalk migration scenarios](northtalk-migration.md).

- Before switching, check the [pinned packages](../../web/package.json) against the selected adapter’s peer dependencies. Verify the selected pair against saved continuations and both browser delivery paths.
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
| NorthTalk | Provide host integration, limits and continuation support [#77](https://github.com/odogono/odgn-ecs/issues/77). | Bind the World Port, dialogue, input and reactions. | Switch only after the current host's scenarios pass. |
| EDL | Provide reusable composition and conflict diagnostics [#78](https://github.com/odogono/odgn-ecs/issues/78). | Generate and validate Title content, author overrides and update asset tooling. | Stable keys and component definitions for each migrated feature. |
| Inspection | Expose query, system and change information [#79](https://github.com/odogono/odgn-ecs/issues/79). | Connect the game view, provenance, scripts and World Events to the inspector. | Start with the Site Ledger and extend as features move. |
| Reload | Support safe reconciliation of definitions and script state [#80](https://github.com/odogono/odgn-ecs/issues/80). | Decide whether a running Title can continue and explain refusals. | EDL composition and NorthTalk continuation checks. |

## Developer tools

Verify [inspection and live reload](../adr/0104-author-gameplay-in-edl.md#development-tools) against a control session. Select the same Resident on screen and by component and check that both paths reach the same source. Compare simulation time, random draws and event delivery with the inspector open and closed.

For live reload, validate a candidate between settled Steps. Test a placement change after the player has carried the object away and a script edit while a prompt has a buffered answer. Check that a compatible edit leaves the object carried and consumes the answer once. For an incompatible edit, verify that the original session still works after refusal. Verify that the published app works without a development reload service and that production restoration still enforces the same compatibility checks.
