# Targ Site Ledger verification

**Proceed to Phase 2 with conditions.** The [pilot](https://github.com/odogono/mercenary/issues/1342) preserved all 80 Targ steps and the existing Save continuations. Mean Step and snapshot times stayed within the 10% investigation threshold. The slowest combat Step rose more than 10% in all five pairs after the synthetic sweep, with a median increase of 25% (0.4 → 0.5 ms) and returned to 0.4 ms without the sweep. Bulk Site writes cost more and the live heap after replacement is about 0.9 MB larger. Keep the Step, replacement and browser checks for each Title, and benchmark bulk residence changes separately from ordinary Take and Drop before extending the approach.

## Scope and reproduction

This report records the 19 December 2026 pilot. The [original plan and acceptance criteria](#original-pilot-plan) follow the results. See the [migration roadmap](ecs-migration.md) for subsequent work.

Compare `eafa496d8875e9d2d10652da364273d458ccc561` (byte table) with its child `1ee1517348b330a7b198e45decd4843e7829f60f` (ECS). The latter is the merged [Site Ledger switch](https://github.com/odogono/mercenary/pull/1351). This verification changes tests and documentation only.

The benchmarks ran on almere (Apple M4 Pro, macOS 27.2.1) with Bun 1.4.5, Playwright Chromium 151.0.7922.34 and `@odgn/ecs` 0.4.0. Use the same settings, payload, assets and dependencies for both. In separate temporary exports of each revision, copy the following files from the measured harness revision `ffd3cd8f` using `git show ffd3cd8f:web/<path>` for each path relative to `web/`. Use the [benchmark driver](../../web/e2e/ecs-benchmark.bench.ts), [session workloads](../../web/e2e/ecs-benchmark.ts), [Targ workloads](../../web/e2e/targ-benchmark.ts) and [boundary test](../../web/test/site-counter-boundary.test.ts). For the parent only, omit the World import, put an undefined placeholder per ledger in the construction loop, call `new SiteLedger(rules)` and skip World cleanup. Use optional session close and wrap the expected synchronous restore failure in a Promise. Neither production tree needs edits.

From each export's `web/`, run `bun test test/site-counter-boundary.test.ts` once, then `PORT=<free> bun run bench:ecs` in a fresh process per revision per pair. Run parent first for pairs 1, 3 and 5, child first for 2 and 4. The two original benchmarks used different repetition counts and restore loops. Their raw numbers are incomparable.

Follow the [workload definitions](../../web/README.md#ecs-readiness). After five warm-ups, collect 30 batches per run. Each Targ combat batch starts two below the Gratitude Threshold, bombs Novabill and Walton, restores and re-strikes Novabill, then hits Sabins Cube. Check event order and completed dialogue. Time all 3,870 synchronous advances at 60 Hz including queue drainage, excluding input setup. The average includes quiet Steps, so also inspect the slowest Step. Check continuation after another second of input in all three Titles.

### Reproducing the follow-up measurements

Start each experiment from fresh copies of the harness at `ffd3cd8f`, with the parent adjustments above. Apply each experiment to both revisions and repeat the same five alternating pairs. Keep the warm-ups, batch count and driver statistics unchanged.

1. **Timer resolution.** In `targ-benchmark.ts`, change the sweep’s `const count = 16` to `128`. In `ecs-benchmark.ts`, change the snapshot loop’s first argument from `2048` to `location.search === '?dion' ? 131072 : 2048`. Run `PORT=<free> bun run bench:ecs --grep ' (targ|dion)$'`.
2. **Combat in isolation.** In `ecs-benchmark.ts`, remove only `...(await sweep(rules)),` from the Targ batch return. In `targ-benchmark.ts`, initialise `impactMax`, `otherMax` and `impacts` to zero alongside `steps` inside each combat batch. Insert the following immediately after `advanceMs += duration`, outside the timed interval. Before returning the batch, require `impacts === 7` and include `impactMax` and `otherMax` alongside `combatStepMs` and `slowestCombatStepMs`. Run `PORT=<free> bun run bench:ecs --grep ' targ$'`.

```ts
if (settled.events.some(e => typeof e === 'object' && 'impact' in e)) {
  impacts++;
  impactMax = Math.max(duration, impactMax);
} else {
  otherMax = Math.max(duration, otherMax);
}
```

## Behaviour and delivery

Run the following from `web/`, choosing free ports. Run the playthroughs and full check separately from the benchmarks.

```sh
../scripts/remote-run.sh --pull -- env PLAYTHROUGH_UNBROKEN=1 bun run test:playthrough --project=targ
PORT=5291 bun run test:e2e e2e/{ecs-delivery,walkabout,lift-detector,sequel-console}.e2e.ts --workers=1
PORT=5291 bun run test:e2e 'e2e/(damocles|dion)\.e2e.ts' --grep 'save|console|resume|load' --workers=1
bun run export:site && PORT=5291 bun run test:site
bun test --timeout=30000 --only-failures test/{damocles-console,damocles-save,dion-console,dion-tourcraft-save,site-ledger,site-ledger-comparison,site-destruction,site-persistence,site-counter-boundary,world-events,reactions-talk,session-replacement,session-resume,save-slots,shell-console,shell-save-chooser,hostile-craft}.test.ts
../scripts/remote-run.sh -- bun run check
bun tools/check-restricted-citations.ts
```

- The full check on almere passed (3,783 tests passed, six skipped, 14 further tool tests passed). The Blender round-trip suite requires Blender 5.2 LTS, unavailable on both hosts. Restricted citations passed locally. The focused and browser checks below ran locally.
- All 15 Targ runs passed on almere. Compare the set of JSON file stems under `web/playthrough-results/ledger/targ/` with the keys of the [unchanged Gap Ledger](../research/targ-solution-playthrough-ledger.json). Each file’s chapter matched its stem, its ordered (step ID, outcome) pairs matched the baseline exactly and its page error list was empty. Purchase passed 17 steps, Theft 16, the two Unbroken Runs another 17 and 16, and Evidence 14. No Step Regressions.
- All 261 focused tests passed with the old oracle and again with permanent checks. The [comparison suite](../../web/test/site-ledger-comparison.test.ts) keeps seven original snapshots and both pre-ECS Saves unchanged. Explicit intermediate bytes, cumulative counts and ordered events come from the byte-table oracle. Both allocation orders exercise all 256 cells, including away hits with and without restoration, spent reactions, inert hits and the 105/106 thresholds. Save and Session Resume cover dialogue, rewards, subsequent random draws, the World Port and Metal Detector.
- Development delivery, Targ walking and lift checks passed (26), as did the sequel selection (10), both direct console Save/Load checks and all 15 Published Site checks under `/mercenary/`. The sequel changes concern shared controls and console handling. Their persistence tests and browser checks showed no behaviour change requiring extended sequel runs.
- Both revisions accepted 114 Palyar or 115 Mechanoid destructions. After restoring and destroying a spent Site once more, the codec accepted the Save but session restoration rejected the counter. The test seeds the boundary and performs the final two hits in gameplay. Both revisions predate the [counter fix](#counter-validation-after-the-pilot).

## Results

All times are milliseconds. For batched measurements, each revision shows the median of five run medians and the median of their within-run p95s. For single observations per run, p95 is the largest of five, so treat it as a sample maximum. Differences are medians of the five paired differences, computed before rounding. Percentages use the parent in each pair. This can give a different sign from subtracting the two column medians. The investigation threshold is more than 10% in four or five pairs.

### Gameplay

| Work | Parent median / p95 | ECS median / p95 | Paired change | Pairs above 10% |
| --- | ---: | ---: | ---: | ---: |
| Targ walk and turn | 0.01333 / 0.02000 | 0.01333 / 0.01833 | 0 (0%) | 0 |
| Targ snapshot | 0.004102 / 0.004297 | 0.004102 / 0.004297 | +0.000024 (+0.6%) | 0 |
| Targ combat | 0.01245 / 0.01419 | 0.01261 / 0.01455 | +0.000155 (+1.2%) | 0 |
| Targ slowest combat Step per batch | 0.4 / 0.5 | 0.5 / 0.8 | +0.1 (+25%) | 5 |
| Damocles walk and turn | 0.2833 / 0.2950 | 0.2817 / 0.2967 | −0.00167 (−0.6%) | 0 |
| Damocles snapshot | 0.2763 / 0.2804 | 0.2737 / 0.2788 | −0.00261 (−0.9%) | 0 |
| Mercenary III walk and turn | 0.02917 / 0.04833 | 0.02833 / 0.04833 | 0 (0%) | 0 |
| Mercenary III cached snapshot | 0 / 0.000049 | 0 / 0.000049 | 0 | 0 |

Cached reads were below resolution at 2,048 repetitions. Five additional alternating pairs at 131,072 reads returned 0.0000042 / 0.0000053 and 0.0000046 / 0.0000046 respectively. The paired median difference was zero. The loop and timer dominate such small values.

The largest walk Steps observed were 0.6 → 0.5 for Targ, 1.3 → 1.3 for Damocles and 0.9 → 0.9 for Mercenary III. Combat reached 0.6 → 1.9. The consistent increase in batch maxima warranted a separate check.

In five more alternating pairs, remove the sweep from the Targ batch and time the maximum for advances emitting an impact separately from all other advances. Each batch had seven impact-bearing Steps, including effects outside the five shots. Impact maxima were 0.2 / 0.2 → 0.2 / 0.3. Other Step maxima and overall maxima were both 0.4 / 0.5 → 0.4 / 0.5. Mean combat cost rose by 0.000065 (+0.5% paired). The tail increase reproduced with the synthetic allocation and write burst immediately before combat and disappeared in isolation. This is consistent with allocation pressure, though the measurements cannot attribute a specific pause to GC. Even the combined workload remained inside the Step budget.

### Targ Site cost

| Per ledger, 16 per batch | Parent median / p95 | ECS median / p95 | Paired change |
| --- | ---: | ---: | ---: |
| World construction | — | 0.0125 / 0.0188 | +0.0125 |
| Site allocation | 0 / 0.00625 | 0.250 / 0.300 | +0.250 |
| Strike all 256 | 0.00313 / 0.0125 | 0.375 / 0.500 | +0.375 |
| Restore all 256 | 0 / 0.00625 | 0.269 / 0.325 | +0.269 |
| Sweep excluding World | 0.00625 / 0.0125 | 0.881 / 1.106 | +0.875 |

The sweep grew in all five pairs. Grouping 128 ledgers in the additional five pairs gave 0.00156 / 0.00703 → 0.923 / 1.029 (+0.9215 paired). The parent still takes about two 0.1 ms clock ticks per group at the median, so a percentage would be misleading. Independent medians need not add up. The ECS path creates 256 entities and counters, then performs 512 savepoint commits and flushes. A live hit targets one cell. Loading pays allocation once. Keep indexed lookups and measure again before adopting this pattern for high-frequency movement.

### Session lifecycle and browser

| Operation | Parent median / p95 | ECS median / p95 | Paired change |
| --- | ---: | ---: | ---: |
| Targ create | 41.0 / 41.5 | 43.4 / 44.0 | +2.5 (+6.0%) |
| Targ capture | 1.513 / 1.531 | 1.531 / 1.575 | +0.0125 (+0.8%) |
| Targ restore | 16.76 / 17.02 | 17.76 / 19.18 | +1.00 (+6.0%) |
| Damocles create | 25.5 / 26.6 | 25.4 / 25.6 | −0.2 (−0.8%) |
| Damocles capture | 1.112 / 1.119 | 1.112 / 1.156 | +0.00625 (+0.6%) |
| Damocles restore | 11.96 / 12.14 | 12.04 / 12.04 | +0.08 (+0.7%) |
| Mercenary III create | 72.2 / 72.7 | 71.3 / 73.5 | +0.2 (+0.3%) |
| Mercenary III capture | 1.631 / 1.656 | 1.600 / 1.644 | +0.0125 (+0.8%) |
| Mercenary III restore | 59.80 / 59.90 | 59.82 / 60.08 | +0.24 (+0.4%) |
| Targ cold opening | 172.4 / 173.8 | 179.9 / 183.5 | +7.5 (+4.4%) |
| Confirmed New Game | 19.5 / 20.1 | 20.3 / 21.8 | +1.5 (+7.7%) |
| Load to saved position and advancing clock | 33.5 / 39.7 | 28.7 / 34.7 | −5.6 (−16.3%) |
| Frame interval while walking after Load | 8.3 / 10.2 | 8.3 / 10.1 | 0 (0%) |

The cold page has a fresh browser context and a local server. Arrival time is excluded. Neither startup nor replacement showed a sustained slowdown. The maximum of 600 animation intervals per revision was 10.4 ms on both. These samples and the simulation timings showed no attributable 16.7 ms deadline miss. They cannot establish rendering performance on other devices.

### JavaScript heap

CDP collected garbage before sampling. Values are decimal MB. For the 30 measured batches the median initial heap and median change were 11.63 (+0.688) → 12.51 (+0.760) in Targ, 16.42 (−0.108) → 16.54 (−0.014) in Damocles and 26.40 (+0.544) → 26.62 (+0.544) in Mercenary III. Targ's paired growth increased by 0.073 MB (+10.6%, three pairs above 10%). Those batches include disposable combat sessions and sweep Worlds.

In a separate page, build a candidate Walkabout, pause while both are live, then install and await the old session's close. Alternate New Game and Load 25 times each. This isolates [replacement overlap](../adr/0105-replace-targ-gameplay-sessions-atomically.md) from the shell and keeps GC pauses out of loading measurements.

| Median MB | Initial | 10 | 20 | 30 | 40 | 50 | Highest overlap observed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Parent | 11.68 | 13.43 | 13.87 | 13.91 | 13.94 | 13.98 | 16.02 |
| ECS | 11.53 | 14.32 | 14.77 | 14.85 | 14.84 | 14.91 | 17.52 |

The paired median difference was +0.44 MB (+3.7%) initially, +0.91 MB (+6.5%) after 50 replacements and +1.13 MB (+7.1%) for each run's peak. The gap stayed within 0.89–0.94 MB from replacement 10 onward. Both grew primarily in the first 20 replacements. There is no sign of a whole World accumulating per swap. The sampled heap excludes browser process memory and transient peaks between samples.

## Effort and Phase 2

The repository records changes and merge dates, with no time sheets. The readiness check (`c7c97acf`, 8 files), behavioural capture (`a7e79e0f`, 5), browser pin (`aae464b5`, 14) and switch (`1ee15173`, 64) landed over 25 hours 28 minutes on 17–18 December. The switch alone added 2,250 lines and removed 1,606, including asynchronous session construction, atomic replacement, persistence and fixture conversions. The ledger has just 256 cells and two counters. Much of that integration work can be reused within Targ. The sequels still have their own session, restore and replacement paths.

The 15 serial playthroughs took about 80 minutes, of which 37 were the two Unbroken Runs. The paired benchmark took about five minutes. Those are machine times. The merge interval includes waits and overlapping work, excludes earlier development and upstream work, and cannot establish engineer-hours or an AI speedup.

The measured-effort requirement in [#1342](https://github.com/odogono/mercenary/issues/1342) is only partly met. No record of active engineering time exists for Phase 1. The Phase 2 estimate is a judgement based on the integration work above and expected reuse.

Budget **3 engineer-weeks expected, 2 optimistic, 5 conservative** for Phase 2 across the three Titles. These are planning estimates for one engineer familiar with the Titles using AI for repetitive fixture conversion, code searches and test scaffolding. Include human design, evidence review and regression triage. Keep existing codecs and simulation functions. Exclude release waits, new authoring tools and unrelated gameplay fixes.

| Work in engineer-days | Optimistic | Expected | Conservative |
| --- | ---: | ---: | ---: |
| Capture identities, residence transitions and compatible Saves | 2 | 3 | 5 |
| Targ ownership switch and Carried Stack ordering | 3 | 4 | 6 |
| Adapt both sequels, including construction and restoration | 3 | 5 | 9 |
| Compare continuations, browser delivery, routes and performance, then retire comparisons | 2 | 3 | 5 |
| Total | 10 | 15 | 25 |

The original 12–24 weeks for five feature phases implies 2.4–4.8 weeks per phase if divided evenly. Phase 2 can reuse this benchmark, allocation-order cases and Targ replacement lifecycle. The optimistic case also shares most identity and residence projection code across Titles. The expected case shares test patterns but budgets separate adapters. The conservative case includes per-Title identity and Save reconciliation, extra regression cycles and less useful automation. Verify Take, Drop, rotation, the BRIEFCASE split, cross-Body persistence and the VESTA held-key exception before extrapolating reuse to movement or campaign logic. Record actual human effort separately from unattended test time in Phase 2.

## Counter validation after the pilot

[#1353](https://github.com/odogono/mercenary/issues/1353) fixed restoration after repeated destruction. The Anti Time Bomb restores a Site without decrementing its faction counter. When restoration is available and the faction has a Site, [validation](../../web/src/session/index.ts) accepts every byte value. Without restoration the original faction count remains the limit. A faction with no Sites must have a zero counter. The [persistence tests](../../web/test/site-persistence.test.ts) check these limits. The [boundary tests](../../web/test/site-counter-boundary.test.ts) cover manual Save, Session Resume and wraparound.

## Original pilot plan

These were the requirements for Phases 0 and 1. The comparison oracle was retired in [#1342](https://github.com/odogono/mercenary/issues/1342). The [comparison cases](../../web/test/site-ledger-comparison.test.ts) remain as permanent tests.

### Original dependencies

| Work | odgn-ecs | Mercenary | Depends on |
| --- | --- | --- | --- |
| Readiness | Fix [query membership and ordering (#75)](https://github.com/odogono/odgn-ecs/issues/75) and [removal (#76)](https://github.com/odogono/odgn-ecs/issues/76). | Run consumer checks [#1334](https://github.com/odogono/mercenary/issues/1334) and browser benchmarks [#1335](https://github.com/odogono/mercenary/issues/1335) in parallel. | Browser delivery and release pin [#1336](https://github.com/odogono/mercenary/issues/1336) depend on both consumer tasks and both fixes. |
| Gameplay | Supply general ECS APIs. | Prepare comparison cases [#1337](https://github.com/odogono/mercenary/issues/1337) during phase 0. | The Site Ledger switch [#1340](https://github.com/odogono/mercenary/issues/1340) needs #1336 and #1337. Verify equivalence in [#1342](https://github.com/odogono/mercenary/issues/1342) before phase 2. |

### Phase 0 readiness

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

#### Why query consistency comes first

In probes of [0.3.0](https://github.com/odogono/odgn-ecs/tree/v0.3.0/impl/ts/ecs), the World API returned a new field value for a row selected by its old value. Re-reading a removed component before flushing could also bring it back. Capture both cases as regressions. An operation's callers must be able to rely on the same result regardless of whether another reader queried first.

Check the existing synchronous savepoint support before extending the library. A storage rollback covers only the state it owns. During migration, validate related changes to any remaining session fields before publishing the operation or its effects.

### Phase 1 Site Ledger

Replace the mutable [Site Ledger](../../web/src/session/sites.ts) behind [Targ's Gameplay Session](../../web/src/session/index.ts). Give each of the 256 cells a stable identity. A Faction Reaction spends its identifier, so that identifier cannot identify the Site. Keep both faction counters independently of current destruction. The Anti Time Bomb can restore a Site without reversing the count.

1. Populate each Site once from New Game data or validated Save data. Preserve the existing table order and counter fields when capturing a Save Snapshot.
2. Move the strike operation and its ordered World Events together. At the Gratitude Threshold, deliver destruction before gratitude. Check the World Port, the Metal Detector and diagnostic observations against the same state.
3. Replay a strike, restoration and second strike. A spent reaction stays spent. Repeat with a Save and Session Resume between operations and a different ECS allocation order on restore.
4. Compare queued dialogue, rewards and subsequent random draws with uninterrupted play. Start from the [ledger](../../web/test/site-ledger.test.ts), [persistence](../../web/test/site-persistence.test.ts), [World Event](../../web/test/world-events.test.ts) and [Talk Script](../../web/test/reactions-talk.test.ts) tests.

#### Targ implementation decisions for #1340

Use [asynchronous construction and atomic replacement](../adr/0105-replace-targ-gameplay-sessions-atomically.md) for New Game, Save restoration and Session Resume. Remove direct synchronous construction even for fixtures without Sites. Once the Gameplay Session is ready, commands, Steps, reactions and snapshot capture stay synchronous. Define the components in TypeScript for this phase. EDL authoring and inspector integration follow in phase 7.

Give each Site an immutable cell number and one mutable byte. The byte preserves the exact flags and remaining Faction Reaction from the initial table or Save. Keep both faction counters together on the session entity. A second counted destruction after restoration increments the counter again, even when the Site has spent its reaction.

Build a fixed index of entity references by cell during construction. Strikes, the Metal Detector and World Port look up Sites through this index. Read the byte from the entity each time. Project observations and the Save table in cell order.

Commit the Site byte and both counters in one ECS savepoint. Return the ordered World Events to the Gameplay Session, which removes the projectile and records the impact before publishing them. An unexpected ECS fault stops the session and blocks Save and Session Resume writes under [ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md).

Every qualifying strike records destruction followed by gratitude, leaving the Site's reaction unspent. The [Talk Script](../../web/src/talk/scripts/reactions.talk) limits thanks and rewards to once per Gameplay Session. Preserve repeated gratitude events in the [comparison cases](../../web/test/site-ledger-comparison.test.ts).

Use a test-only construction option to reverse entity allocation. Run the comparison cases in both orders and switch order across Save and Session Resume restoration. Compare targeting, Save fields, observations, ordered events, dialogue, rewards and subsequent random draws. Keep the former ledger only as a test oracle until [#1342](https://github.com/odogono/mercenary/issues/1342) verifies permanent coverage, browser performance and both Targ Solution Playthrough routes with their Unbroken Runs.

### Phase 1 verification for [#1342](https://github.com/odogono/mercenary/issues/1342)

Compare the parent of the Site Ledger switch (`eafa496d`) with the merged change (`1ee15173`) on almere using the same Chromium build, settings and workloads. Standardise the benchmark before comparing results. The original sweep averaged 256 repetitions and the merged version timed one. The restore workload also changed. Keep the whole-session measurements and isolate World construction, Site allocation, strikes and restoration. Investigate sustained increases above 10% in simulation or Session Snapshot time. Explain the absolute cost of the sweep. Apply the [frame, memory and loading criteria](ecs-migration.md#acceptance-for-each-feature).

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
