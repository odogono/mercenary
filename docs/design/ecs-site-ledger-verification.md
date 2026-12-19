# Targ Site Ledger verification

**Proceed to Phase 2 with conditions.** The [pilot](https://github.com/odogono/mercenary/issues/1342) preserved all 80 Targ steps and the existing Save continuations. Mean Step and snapshot times stayed within the 10% investigation threshold. The slowest combat Step rose more than 10% in all five pairs after the synthetic sweep, with a median increase of 25% (0.4 → 0.5 ms) and returned to 0.4 ms without the sweep. Bulk Site writes cost more and the live heap after replacement is about 0.9 MB larger. Keep the Step, replacement and browser checks for each Title, and benchmark bulk residence changes separately from ordinary Take and Drop before extending the approach.

## Scope and reproduction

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
- Both revisions accepted 114 Palyar or 115 Mechanoid destructions. After restoring and destroying a spent Site once more, the codec accepted the Save but session restoration rejected the counter. The test seeds the boundary and performs the final two hits in gameplay. [#1353](https://github.com/odogono/mercenary/issues/1353) tracks this existing limitation. No Save validation changed here.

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
