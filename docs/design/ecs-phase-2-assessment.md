# Phase 2 cross-title assessment, 22 December 2026

[Issue #1360](https://github.com/odogono/mercenary/issues/1360) closes the verification loop for [Resident identity, Object Residence and the Carried Stack](ecs-migration.md#phase-2-baseline). The [paired measurements and verification summaries](ecs-phase-2-evidence.json) accompany this report. The [pilot](ecs-site-ledger-verification.md) and [individual migrations](ecs-resident-verification.md) retain their original results, including unsuccessful runs.

**Proceed with conditions.** Start Phase 3 with Targ Boarding and Leave. All five original Saves and the complete route suite agree with the baseline. No loading, retention or simulation result blocks progression. Keep measuring per-Step writes as movement moves into the World, and repeat the Snow Island landing and Mercenary III fleet checks on affected changes. The earlier landing failure remains unexplained despite clean subsequent runs.

## Behaviour and coverage

Compare `84a357c93dd27df5d16614c9f9115c9f89aee430` with merged `5b71c0470a6f4f618370861253913ba7b5404493`. Overlay only `web/test` from `d3c51e4bfe2a8cbc8485e52b06f1ba6243bcd37e` (#1356) on the baseline. That commit changed tests and documentation only. The [ten-file command](ecs-migration.md#phase-2-baseline) passed 133 tests there and 153 on the merged code, including reversed allocation. The five original Save files remain unchanged.

A temporary Bun replay compared **27 identical checkpoints**. Decode the same fixture on each revision, retaining its random state and clock. Capture once on restoration, then at the points below. Use the existing test content loaders, the original sequel constructors or their asynchronous factories, and close sessions where supported.

| Fixture | Subsequent inputs and captures | Checks including restoration |
| --- | --- | ---: |
| [Targ](../../web/test/targ-resident.test.ts) | No Talk Scripts. Reach Take 46, attempt Drop in flying mode, ground and Drop twice, advance 1/60 s. Capture each result. | 6 |
| [Damocles BRIEFCASE](../../web/test/damocles-take-drop.test.ts) | Walk forward for 200/50 s and stop. Rotate forward, rotate backward, Drop and Take. Capture after walking and before and after advancing 16/50 s following each command. | 10 |
| [Damocles cross-Body](../../web/test/damocles-body-switch.test.ts) | Switch to `vesta-parliament-4-6`, then advance one second. | 3 |
| [METIS](../../web/test/dion-carry-session.test.ts) | Press Take, backward and Take on frames 281, 311 and 341. Drain sound on intervening frames. Capture each input frame and again four frames later. | 5 |
| [VESTA](../../web/test/dion-vesta-election.test.ts) | Rotate forward on the next frame, then run four more frames. | 3 |

Compare the Session Snapshot and Save Snapshot or resume capture at each point. Include command results and drained effects for Targ and Damocles, panel view, notes and sound for Mercenary III. For the replay digests, concatenate compact UTF-8 JSON in checkpoint order with sorted object keys, ordered entries for maps, arrays for sets and typed arrays, and decimal strings ending in `n` for bigints. Replace encoded NorthTalk groups with their state fingerprint bytes to exclude private Save numbering. The digests record this comparison. The permanent tests above cover continuation after Save and Session Resume. No new behavioural difference required a fixture.

### Serial playthroughs

Run from the repository root on almere (Apple M4 Pro, macOS 27.2.1, Bun 1.5.0, Chromium 151.0.7922.34). Preserve the runner log for the two Damocles steering tests that produce no ledger. Use a fresh archive for every attempt.

```sh
scripts/remote-run.sh --pull -- env PLAYTHROUGH_UNBROKEN=1 bun run test:playthrough
archive=$(mktemp -d)
cp -R web/playthrough-results/ledger "$archive/ledger"
(cd web && bun run playthrough:verify "$archive/ledger")
```

The [complete-run check](../../web/tools/verify-playthrough.ts) requires exact chapter sets, ordered step IDs and outcomes, and zero page errors. It never merges results. The command prints each Title’s SHA-256 digest over compact UTF-8 JSON of `[chapter, [[id, outcome], …]]` entries ordered by full filename using JavaScript’s default `sort()` (UTF-16 code units, so chapter-10 precedes chapter-2), retaining step order.

All **80 tests passed on the first attempt** with one worker in 6.8 hours. The archived run matched all 78 chapters and 251 steps with zero page errors. No retries or baseline changes were needed.

| Title | Chapters | Steps passed | Additional coverage |
| --- | ---: | ---: | --- |
| Damocles | 45 | 123 | All 23 Unbroken steps, including the Snow Island Sorting Office. Both separate [space steering tests](../../web/playthrough/damocles/space.playthrough.ts) passed. |
| Mercenary III | 18 | 48 | Chapter 10 passed all five steps, including the return flight, mine takeoffs and ending. |
| Targ | 15 | 80 | Both Unbroken Runs passed, 17 Purchase and 16 Theft steps. |

### Browser delivery

From `web/`, run `PORT=5287 bun run test:e2e e2e/{damocles-replacement,dion-replacement,ecs-delivery}.e2e.ts --workers=1` on a free port, then `bun run export:site` and `bun run test:site`. All 17 development and 15 Published Site checks passed. They exercise package delivery and World operations under both base paths and include failed and interrupted replacements in development.

## Performance

Use separate exports of the two revisions with identical content, settings and dependencies. On the Apple M5 host use macOS 27.2.1, Bun 1.4.5, Chromium 151.0.7922.34, `@odgn/ecs` 0.4.0 and NorthTalk 0.15.0. Overlay the assessment's [driver](../../web/e2e/ecs-benchmark.bench.ts), `ecs-benchmark.ts` and the three Title benchmark modules in `web/e2e/`. On the baseline, use `new InputSession(content)` for Mercenary III and optional `await session.close?.()` in the two sequel command workloads. Leave production code intact for all acceptance runs.

Run `PORT=5287 bun run bench:ecs` from each `web/` in five baseline-first pairs. All 120 tests passed. The [workloads](../../web/README.md#ecs-readiness) use five warm-up and 30 measured batches for simulation and commands. The JSON alternates baseline and merged values within each row. Times below are medians of five run medians or five single measurements in ms. Parentheses count paired increases above 10%, allowing for floating-point noise at the boundary. Four pairs trigger investigation.

| Work | Targ | Damocles | Mercenary III |
| --- | ---: | ---: | ---: |
| Create after content load | 41.1 → 41.4 (0) | 24.6 → 27.1 (3) | 68.6 → 73.7 (1) |
| Walk and turn Step | 0.01333 → 0.02000 (5) | 0.27250 → 0.27333 (0) | 0.02500 → 0.03000 (5) |
| Snapshot read | 0.00415 → 0.00449 (2) | 0.26270 → 0.26531 (0) | below resolution (0) |
| Take | 0.01016 → 0.01836 (5) | 0.150 → 0.18125 (5) | 0.02188 → 0.02500 (4) |
| Drop | 0.00742 → 0.01426 (5) | 0.150 → 0.18125 (5) | 0.02500 → 0.02500 (1) |
| Place 43 / 16 / 16 objects | 0.38125 → 0.62813 (5) | 2.30 → 2.80 (5) | 2.25 → 2.30 (3) |
| Capture | 1.4875 → 1.5000 (0) | 1.04375 → 1.06250 (0) | 1.550 → 1.625 (0) |
| Restore | 17.10 → 17.80 (0) | 10.68 → 11.66 (3) | 58.88 → 59.64 (0) |

### Browser timings and retention

| Work | Targ | Damocles | Mercenary III |
| --- | ---: | ---: | ---: |
| Navigation to ready | 180.9 → 179.0 (1) | 258.0 → 268.2 (1) | 610.2 → 638.0 (0) |
| Confirm New Game | 20.1 → 20.7 (1) | 12.3 → 13.3 (1) | 51.2 → 54.4 (2) |
| Load | 23.7 → 22.6 (0) | 19.4 → 17.8 (1) | 88.9 → 86.1 (0) |
| Frame interval | 8.3 → 8.3 (0) | 8.3 → 8.3 (0) | 25.0 → 25.1 (2) |
| Frame interval p95 | 10.1 → 10.2 (1) | 10.0 → 9.9 (0) | 33.4 → 35.0 (3) |
| Live JS heap after 50 replacements, MB | 14.162 → 14.313 | 17.170 → 17.684 | 29.303 → 29.883 |
| Growth from 20 to 50, bytes | 101,972 → 112,840 (3) | 92,368 → 74,820 (0) | 205,856 → 224,100 (2) |

The shared browser workload retires `interactive Targ loading` and `Dion menu replacement` after the replacement and delivery checks passed. The former timed Load through restored position and advancing play. The latter observed menu closure with a mutation observer. Compare only runs using the same driver. In particular, the earlier Targ Interactive Load figures in the [migration record](ecs-resident-verification.md) use a different endpoint.

New Game and Load end at the first animation callback observing the menu closed, before paint. No loading path repeatedly exceeded both 20% and 100 ms. Measure 120 animation intervals while walking after Load. Targ and Damocles usually keep up with the host's 8.3 ms cadence. Mercenary III already takes about three display intervals per frame. Its 100 ms peak and Targ's 33.6 ms peak warranted a repeat because other local work overlapped part of the first series.

Repeat five pairs with `--grep ' browser$'` and no other local test workloads. Frame interval medians were 8.3 → 8.3, 8.3 → 8.3 and 25.0 → 24.9 ms respectively. Mercenary III peaked at 43.1 → 41.8 ms, with p95 at 33.3 → 33.1 ms. No repeatable migration-related stall emerged. The cause of the isolated spikes remains uncertain. Keep browser cadence separate from simulation deadlines.

The original browser series verified restored position only on Targ. After review, repeat the browser command for five pairs with explicit position checks on every Title (`verifiedBrowser`). All 30 tests confirmed that walking changed Z, New Game returned to the opening Z and Load restored the distinct saved Z before play advanced. Assertions run outside the timers. Load medians were 24.8 → 23.7 ms on Targ, 17.8 → 17.7 ms on Damocles and 90.7 → 85.4 ms on Mercenary III. Mercenary III again showed occasional long intervals, peaking at 58.0 → 82.4 ms. Median cadence remained 25 ms on both revisions and only one pair exceeded a 10% increase in p95.

The replacement workload alternates New Game and Load, sampling after collection every ten installations. The additional retained state after 50 replacements is under 0.6 decimal MB per Title. A live World now includes component storage, lookup indexes and projections. The initial heap also increased on each Title. Growth after replacement 20 is small on both revisions and never crossed the four-pair threshold. This supports accepting the extra live state. The samples cannot rule out smaller leaks or measure native browser memory.

### Investigation of sustained increases

The slowest individual Steps across the five merged runs were 0.5 ms walking on Targ, 1.6 ms in Targ combat, 1.1 ms in Damocles and 0.8 ms in Mercenary III. All are within the 16.7 ms simulation budget. The following five-pair experiments changed temporary exports only. Diagnostic variants cannot establish gameplay correctness.

- **Targ movement and projection.** Combat Step medians rose from 0.01235 to 0.01950 ms in five pairs. Omitting `surfaceFlyby` from both [session content builders](../../web/src/session/index.ts) reduced the walking gap from 6.67 to 1.67 µs and the combat gap from 7.15 to 3.33 µs. This isolates part of the cost to repeated placement updates. Shrine reads and detached maps still traverse live rows. The median maximum batch cost per snapshot read rose from 0.00454 to 0.00557 ms in five pairs. Keep snapshot isolation for that roughly 1 µs increase.
- **Targ construction.** Opening a World rose from 0.01250 to 0.01875 ms (five pairs), allocating the Site Ledger from 0.24375 to 0.28125 ms (four). In a merged sweep with only the original three Site components and no empty stack, World creation fell from 0.01875 to 0.01250 ms and allocation from 0.26250 to 0.25313 ms. The first difference is one 0.1 ms timer increment over 16 Worlds. The smaller allocation difference leaves part of that cost unexplained. Accept these one-off costs given the measured startup and restore times.
- **Command writes.** Compare merged with a copy bypassing only the outer `inSavepoint`, retaining writes and flush. Targ Take, Drop and bulk placement changed from 0.01797, 0.01406 and 0.60625 to 0.01719, 0.01367 and 0.58125 ms. Damocles changed from 0.18125, 0.17500 and 2.75 to 0.16875, 0.16875 and 2.60 ms. Rollback overhead accounts for only part of the increase. Targ also copies placement and stack values. Damocles invalidates membership after writes and refreshes presentation from live state. The [earlier investigation](ecs-resident-verification.md) reduced repeated Catalogue lookups. Attribution within the remaining work is uncertain. Keep atomicity for an extra 0.0082 ms or less per ordinary Targ command and about 0.031 ms in Damocles. A batch of placements costs an additional 0.25 or 0.50 ms respectively.
- **Mercenary III.** Step p95 rose from 0.04333 to 0.05167 ms. Skipping fleet publication during movement caused the baseline restore to reject stale placement with `Wrong bus residence`. Repeating with publication immediately before capture on both revisions gave 0.02417 → 0.02833 ms per Step. Bypassing the savepoint alone on merged gave 0.03000 → 0.02833 ms and left Take at 0.02500 ms. Neither explains the full increase. The [earlier label, fleet and projection experiments](ecs-resident-verification.md) also found no single cause. Accept 5 µs per Step and one timer increment across 32 Takes for accurate live placements and protected snapshots.

Track three costs on the next affected changes. Measure repeated Targ placement writes before adding movement writes, profile Damocles membership rebuilds before introducing more scans, and measure Mercenary III proposal traversal and rendering separately before changing fleet updates. Keep rollback and detached reads in each control.

## What the Titles share

The migration reduced duplicated coordination work. A new Title can reuse one key lookup, transaction boundary and replacement protocol. The cost is an additional translation between live components and each Title's persistence and presentation formats. The clearest benefit is that a partial operation can be tested at a single boundary, even across the Site Ledger and Residents. The gameplay rules still differ substantially.

- [ResidentIndex and GameplayState](../../web/src/session/gameplayWorld.ts) map stable keys to live rows and resolve ordered World-local references. Each World has its own index. The shared Carried Stack component stores entity references. None escape into Saves. Nested writes join the outer savepoint, flush once and report unexpected faults to the session. Non-World state and ordered effects still need staging at each call site. An operation can roll back without undoing earlier successful operations in that Step.
- [SessionReplacement](../../web/src/shell/replacement.ts) protects all three shells against overlapping requests and ownership loss during asynchronous construction. Preparation failure closes the candidate. The shells retain responsibility for installation, closing displaced sessions and handling presentation errors. Keep the [ownership tests](../../web/test/session-replacement.test.ts) and browser interruption cases when adding more resources.
- All three codecs validate their own stable identities and continuation rules before restoring live references. Reversing entity allocation tests this separation. Retain the codecs while they carry information beyond current appearance. A general World dump would expose allocation order and lose compatibility checks.

| Title | Mutable owner and derived reads | Remaining work specific to the Title |
| --- | --- | --- |
| [Targ](../../web/src/session/residents.ts) | One row per slot holds placement and independent flags. Stack membership supplies carried Residence and the carried flag. Snapshot readers get detached maps and an oldest-first slot array. | Reach still follows content placements. Shrine observations visit distinct slots. Site strikes and projectile removal share a transaction. Player pose, velocity and combat timers still require coordination. |
| [Damocles](../../web/src/damocles/residents.ts) | Catalogue instance rows hold Residence. Ordered departures, removal markers, carried and stored lists, the pending BRIEFCASE warning and historical bytes live in components. Derived membership is cached until writes. | Save projects stable keys in departure order and rebuilds live stack ranges over historical bytes. Removal and departure can coexist. Keep the warning and nine/five split independent of presentation and Body changes. |
| [Mercenary III](../../web/src/dion/residents.ts) | Slot rows own bits, model and placement. Inventory components own both lists and label state. Rules propose immutable changes. Publication writes differences and projects frozen rows, reusing unchanged rows for snapshots, gauges and Saves. | Comparing proposals and rebuilding arrays duplicates traversal. The election sets the Held Bit on slot 34 without adding it to either list. Fleet movement must publish consistent placements. |

Share further code where two Titles exhibit the same behaviour. The sequel rotation helpers are a better precedent than enforcing Targ's carried-bit invariant globally. Keep duplicated rule proposals and validation visible until profiling and compatible Saves justify simplifying them. Cache only derived reads with a tested invalidation boundary.

## Remaining effort

Plan for one experienced engineer familiar with the Titles, using AI for searches, fixtures, test scaffolding and mechanical changes. Each estimate includes human design and review, implementation, integration, Save and Session Resume compatibility, browser delivery, regression investigation and a share of any newly discovered library gaps. Assume existing simulation functions, recovered content and codecs stay usable. Calendar time also depends on machine availability, release waits and unrelated fixes.

| Phase | Optimistic | Expected | Conservative | Main driver of engineer-weeks |
| --- | ---: | ---: | ---: | --- |
| 3. Player, Occupancy and vehicles | 3 | 5 | 7 | Reuse Resident transactions. Each Title has different controls, movement clocks and crash transitions. |
| 4. Places and travel | 2 | 3 | 5 | Reuse pose and Occupancy checks. Exercise mid-journey Saves, doors, Floors and arrival effects. |
| 5. Combat and encounters | 2 | 4 | 6 | Reuse Site and projectile identity. Preserve random draws, Effect Slot reuse and expiry order. |
| 6. Economics and campaign | 3 | 4 | 6 | Rewards, deadlines and endings couple several owners and require long route checks. |
| 7. NorthTalk, EDL and inspection | 5 | 8 | 12 | Expected split of 2 for continuation and input, 4 for validated content and Blender, 2 for inspection and provenance. |
| 8. Retirement and persistence | 1 | 2 | 3 | Remove redundant adapters only after proving equivalent validation and continuation. |
| 9. Live reload | 2 | 3 | 5 | Depends on Phase 7 definitions, continuation compatibility and safe refusal with live state. |
| **Remaining** | **18** | **29** | **44** | **Engineer-weeks, summed by scenario** |

The [original forecast](ecs-migration.md#initial-effort-estimate) included readiness and Phase 2. For Phases 3–6 alone, allow 10–24 weeks. Shared infrastructure reduces setup cost, but the three different ownership models and steering investigations argue against budgeting one identical conversion per feature. Phases 7–9 now account for 8–20 weeks. Exclude completed [upstream work](ecs-migration.md#repositories-and-dependencies) on issues 77–80. Verify the released packages against the consumer. For example, `npm view @odgn/ecs-talk@0.4.0 dependencies` requires NorthTalk 0.19.0 while the application resolves 0.15.0. Keep the current host until the [adapter scenarios](ecs-migration.md#northtalk-adapter-work) pass. The low case assumes direct adoption and stable codecs. The high case allows for new upstream fixes, failed restores and repeated route investigations.

### Effort evidence

The [implementation record](ecs-resident-verification.md) estimates 17 minutes for Targ, 15 and 27 for Damocles lifecycle and Residents, and 13 and 22 for the equivalent Mercenary III changes. That totals about 94 active agent minutes, excluding design discussions and human review. No separate active record exists for #1356. The earlier three route suites took about 80, 168 and 120 minutes unattended, plus 37 and 36 minutes for two retries. Checks and browser runs overlapped. Human hours were unrecorded, so the prior 2/3/5 engineer-week estimate for Phase 2 cannot be scored against actual labour. Agent time does not establish an engineer-week conversion.

For #1360, tooling, investigation, analysis and writing took an estimated 20–25 active agent minutes before review, excluding design discussion. Exact active time and human engineering time were unrecorded. The 6.8-hour serial run overlapped the five full benchmark pairs (about eight minutes of reported test time), development and Published Site tests (44 and 12 seconds) and diagnostic variants. No separate total was recorded for the diagnostics. The separate full check on almere (`scripts/remote-run.sh -- bun run check`) passed 3,834 unit tests and 14 tool tests in about four minutes overall. Restricted citations passed locally with `bun run check:docs` from `web/`.

## Phase 3 sequence

1. Start with Targ Boarding and Leave for one Occupancy transition at a time. Establish the occupied slot or absence on the session entity. Capture the craft pose before displacement. Commit Occupancy and Resident placement together and preserve command refusals, ordered effects, Save and Resume. Keep current movement calculations. Verify on foot, aboard, after restoration and after injected failure.
2. With that boundary established, move player pose and walking updates. Compare collision, facing and door approach on the original clock. Measure the added per-Step writes before expanding them.
3. Move vehicle controls and flight, then landings and crashes in playable increments. Exercise craft loss, ejection and control handover. Recheck simulation and browser cadence under movement and combat together.
4. Repeat the proven boundaries on Damocles and then Mercenary III. Cover Body changes, fleet rides and each Title's clock. Reuse lookup, transaction, replacement and verification tools. Extract movement rules only after a second implementation demonstrates equivalence.

Each increment keeps the existing Save boundary, compares identical input on both revisions and runs the [feature checks](ecs-migration.md#acceptance-for-each-feature). Detailed design and issue creation belong to Phase 3.
