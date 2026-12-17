# Migrating gameplay to odgn-ecs

[ADR 0103](../adr/0103-adopt-odgn-ecs-across-the-titles.md) sets the direction for all three Titles. [ADR 0104](../adr/0104-author-gameplay-in-edl.md) covers content and tooling. The first production change depends on a tested release of odgn-ecs. The phases below describe planned work.

## Delivery order

Track the programme in one Mercenary issue with milestones and explicit dependencies on upstream issues and releases. Each PR must leave the affected Title playable. Release library changes independently and pin Mercenary to the version that passed the consumer tests.

| Phase | Scope | Evidence needed to move on |
| --- | --- | --- |
| 0 | Library readiness and browser benchmarks | The selected release passes the checks below. Record baseline workloads for all three Titles. |
| 1 | Targ Site Ledger | Compare strikes, reactions, display and restoration through the existing Save format. |
| 2 | Resident identity, Object Residence and inventory | Check Take, Drop, rotation, the BRIEFCASE split, cross-Body persistence and the election's DOOR KEY A exception where applicable. |
| 3 | Player, Occupancy, movement and vehicles | Verify boarding, leaving, crashes, control changes and each Title's movement cadence. |
| 4 | Places, doors, lifts and Transporters | Check arrival, departure, Floor changes and restoration during travel. |
| 5 | Combat, transient effects and encounters | Preserve Effect Slot limits, hit order, random draws and the remaining lifetime of each effect across restoration. |
| 6 | Economics, campaign progress and global simulation | Check balances, one-time rewards, deadlines, destruction and endings. |
| 7 | NorthTalk adapter adoption, EDL authoring and inspection | Pass the adapter scenarios below. Check authored content against recovered identities and verify the published browser build. Trace a selected Resident back to its source. |
| 8 | Retire superseded infrastructure and simplify persistence | Remove remaining comparison code once permanent tests cover it. Prove equivalent validation and continuation before simplifying a codec. |
| 9 | Live reload for development | Safely apply compatible changes and refuse unsafe continuations without altering the current session. |

Within each phase, start with Targ, then Damocles, then Mercenary III, skipping Titles where the feature is absent. Move the state, rules, script access, presentation inputs and persistence of one feature together. Extract common behaviour when a second Title demonstrates the same rule. Start adapter development alongside the early phases so the gameplay work can continue with the current host.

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

Re-estimate after the Site Ledger lands and again after two Titles share inventory rules. The first measures the cost of moving a complete feature. The second measures how much of that work a subsequent Title can reuse.

## First production change

Replace the mutable [Site Ledger](../../web/src/session/sites.ts) behind [Targ's Gameplay Session](../../web/src/session/index.ts). Give each of the 256 cells a stable identity. A Faction Reaction spends its identifier, so that identifier cannot identify the Site. Keep both faction counters independently of current destruction. The Anti Time Bomb can restore a Site without reversing the count.

1. Populate each Site once from New Game data or validated Save data. Preserve the existing table order and counter fields when capturing a Save Snapshot.
2. Move the strike operation and its ordered World Events together. At the Gratitude Threshold, deliver destruction before gratitude. Check the World Port, the Metal Detector and diagnostic observations against the same state.
3. Replay a strike, restoration and second strike. A spent reaction stays spent. Repeat with a Save and Session Resume between operations and a different ECS allocation order on restore.
4. Compare queued dialogue, rewards and subsequent random draws with uninterrupted play. Start from the [ledger](../../web/test/site-ledger.test.ts), [persistence](../../web/test/site-persistence.test.ts), [World Event](../../web/test/world-events.test.ts) and [Talk Script](../../web/test/reactions-talk.test.ts) tests.

## Acceptance for each feature

- Run the previous implementation as a test oracle against identical starting data, input and elapsed simulation time. Compare ordered events, presentation, saved state and future behaviour. Switch production ownership once and remove the oracle when permanent tests cover the cases.
- Load existing compatible Saves and Session Resume records. Keep their schema when only internal representation changes. Compare the first restored frame and the rest of the input sequence. Any incompatible change needs a separate decision.
- Run affected [Solution Playthroughs](../../web/playthrough/README.md) on almere and check for Step Regressions against the committed Gap Ledgers. Include the available Unbroken Runs for Targ and Damocles. Mercenary III currently uses chapter starts. Repeat across all Titles for shared changes.
- Compare repeat runs in the same browser on the same host. Investigate sustained increases above 10% in simulation or snapshot time. Block a change that causes missed frame deadlines, excessive memory growth or noticeably slower loading. Record the measurements and outcome with the PR.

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
| Readiness | Fix query membership, ordering and removal. Verify transactions and rollback. | Capture baseline workloads, run consumer tests and verify browser imports. | Start both together. Pin the passing release before phase 1. |
| Gameplay | Supply general ECS APIs. | Own all Title components, systems, order, validation and Save projections. | Phase 1 proves the integration before phase 2 expands it. |
| NorthTalk | Provide host integration, limits and continuation support. | Bind the World Port, dialogue, input and reactions. | Switch only after the current host's scenarios pass. |
| EDL | Provide reusable composition and conflict diagnostics. | Generate and validate Title content, author overrides and update asset tooling. | Stable keys and component definitions for each migrated feature. |
| Inspection | Expose query, system and change information. | Connect the game view, provenance, scripts and World Events to the inspector. | Start with the Site Ledger and extend as features move. |
| Reload | Support safe reconciliation of definitions and script state. | Decide whether a running Title can continue and explain refusals. | EDL composition and NorthTalk continuation checks. |

## Developer tools

Select a visible object or query by component. Follow its stable key to its source, inspect relationships and active Runs, and compare system execution with component changes and ordered World Events. Reading the inspector must leave simulation time, random streams and event delivery untouched. Send development edits through [Shell Console](../adr/0028-admit-one-development-console-that-writes-play.md) actions on the Gameplay Session.

For live reload, validate a candidate between settled Steps. Test a placement change after the player has carried the object away and a script edit while a prompt has a buffered answer. Preserve play and the answer exactly once when safe. Otherwise keep the running version and require an explicit restart to adopt the edit. Verify that the published app works without a development reload service and that production restoration still enforces the same compatibility checks.
