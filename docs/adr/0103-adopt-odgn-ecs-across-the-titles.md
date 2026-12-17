# Adopt odgn-ecs across the Titles

Accepted, 2026-12-17. Migrate Targ, Damocles and Mercenary III incrementally to [odgn-ecs](https://github.com/odogono/odgn-ecs). Use entities, components and ECS systems as the foundation of gameplay so that adding a behaviour requires fewer changes across the three Gameplay Sessions. Each Title keeps its own rules, timing and order of execution.

The Titles already share individual mechanisms such as the [craft passes](0074-share-evidenced-craft-passes-with-title-owned-orchestration.md) and the [Carried Stack](0075-port-dion-object-interaction-by-rule-not-by-admitted-object.md). Extracting more functions would let us keep the current representations, but each session would still have to find the affected objects and coordinate changes to them. We accept the cost of moving that work into components and systems to make behaviour easier to compose and reuse. Where a limitation applies to other consumers too, we can develop the library alongside Mercenary.

## One ECS World per Gameplay Session

Each [Gameplay Session](0018-make-one-gameplay-session-the-authority.md) owns one ECS World for its lifetime, initially in memory. The ECS World includes all of Targ’s Rooms or, in the sequels, all Bodies and their structures. Drop an object on Vesta, take the limo key on Eris, save and return to Vesta. The object must still be where it was left and the key must still be carried ([ADR 0046](0046-switch-damocles-bodies-within-one-gameplay-session.md)).

Keep stable Title identities in components. Targ and Mercenary III use object slots and Damocles uses instance identifiers. ECS entity IDs are internal references. Allocation order must never decide which object a player reaches or the order in which a Title processes its Residents.

Share components and systems where the meaning and rules agree. Keep Title-specific representations where they differ, as with the [island-relative coordinates in Damocles](0095-keep-the-damocles-pose-in-its-nearest-islands-frame.md). The [sibling Gameplay Sessions](0043-admit-damocles-play-alongside-the-second-city.md) each invoke systems explicitly in the order and at the cadence their Title requires. The library's default scheduler can combine missed intervals into a single invocation, which would change play.

## What gets an entity

Give each Resident a persistent entity. Moving it, changing its model or taking it out of play changes its components. A Damocles script can give back a removed object, and Mercenary III can replace a Resident's model without changing its slot. Delete an entity only when its identity ends.

Keep the player separate from the Resident they occupy. Occupancy links them, and the Resident's capabilities determine how the player can move. A craft and the AUTHOR'S CHAIR can both admit the player. Only the craft needs flight controls.

Represent individually meaningful places and mechanisms, including Bodies, Rooms, Sites, doors and lifts, as ECS entities. For example, [the Shrine](0084-place-authored-content-on-the-surface-and-react-to-it-through-surface-regions.md) has a Surface Region and a Talk Script. Its geometry can remain a shared resource, as can textures and arithmetic tables.

Use reusable entities for fixed Effect Slots. Mercenary III assigns a Player Projectile the first free slot from 50 to 52 and resolves hits from 52 down to 50. Preserve both orders and the three-shot limit. New behaviours without such constraints can create and retire entities dynamically.

## Components and systems

Group values that must change together. Separate capabilities that vary independently, such as admitting the player and allowing them to pilot a craft. Keep the Carried Stack as ordered entity references and represent Object Residence explicitly. Preserve any independent meaning of a Title's flags. After the player wins the election on VESTA in Mercenary III, DOOR KEY A can have its held bit set without a place in the Carried Stack.

Give independently meaningful subjects such as the Damocles comet their own entities. Put genuinely session-wide simulation values, such as Targ's shared random stream, on a session entity in cohesive components.

Move gameplay rules into ECS systems and reuse pure simulation functions within them. Each Gameplay Session becomes a thin layer that owns its World, accepts commands, orders systems, settles reactions and produces snapshots. As each fact moves, remove its previous mutable representation so [one owner remains](0018-make-one-gameplay-session-the-authority.md).

## Execution and failure

Loading, World construction and persistence may be asynchronous. After loading, run each Step synchronously, including commands, simulation and all script reactions. Capture snapshots synchronously from settled state.

Systems write components directly through a typed ECS API. After a completed operation, a later read in the same Step must see the change, including in query membership, filters and ordering. Defer a command only when the rules of play call for a delay. Share rules through explicit function calls and let systems communicate through components and ordered World Events.

Make each compound gameplay operation atomic with a transaction or savepoint. A purchase charges the player and grants the object together. A refused Drop can show a message while leaving the Carried Stack and Object Residence intact. Keep any effects of a successful operation private until the operation succeeds.

Record World Events at the point each operation completes, following [ADR 0085](0085-record-completed-world-changes-and-settle-their-reactions.md). Moving the energy crystal away from the Shrine and back in one Step produces both events, even though the final placement is unchanged. ECS change sets can support diagnostics, cache invalidation and incremental rendering. They cannot reconstruct that sequence.

Under [ADR 0085](0085-record-completed-world-changes-and-settle-their-reactions.md) and [ADR 0101](0101-share-northtalk-across-the-titles.md), a script fault or exhausted Reaction Budget stops the Gameplay Session and blocks Saves and Session Resume writes, preserving the last good checkpoint. Apply the same recovery rule to unexpected ECS faults. Rolling back an entire Step would also require rewinding script execution, random draws and presentation effects. Recovery continues to use a settled Save or New Game.

## Content, scripts and Saves

Build each World from generated and authored EDL under [ADR 0104](0104-author-gameplay-in-edl.md). The [Data Payload](0029-track-the-data-payload-in-the-private-repository.md) remains extractor output. Keep general ECS capabilities in odgn-ecs and Title-specific components, systems and validation in Mercenary.

Keep the shared NorthTalk host during migration. Develop the support for saved continuations, dialogue and input ownership, Reaction Budgets and fault handling in `@odgn/ecs-talk` before adopting it as the foundation of that host. The [NorthTalk contract](0101-share-northtalk-across-the-titles.md) still applies. For example, restoring after a player has pressed Y during an offer must accept the answer exactly once.

Keep the [explicit, versioned Save Snapshots](0026-store-explicit-save-snapshots-as-bounded-json.md) for Saves and Session Resume initially. Preserve compatible records when gameplay meaning is unchanged. Changing how a value lives in memory is insufficient reason to break a Save. Any schema break requires a separate decision under [ADR 0073](0073-drop-pre-release-prototype-save-migration.md). Use ECS snapshot support to simplify a Title's codec once it can validate and restore the same state and reproduce the same future behaviour.

## Acceptance

Complete the [odgn-ecs readiness milestone](../design/ecs-migration.md) before migrating production gameplay. Test the library from Mercenary and fix general defects upstream. Move one complete feature at a time, starting with Targ's Site Ledger. Keep the former implementation only in comparison tests until permanent behavioural coverage can replace it. Migrate each subsequent feature across the applicable Titles before tackling the next one.

Preserve player-visible behaviour, including puzzle outcomes, simulation timing, [World Event order](0085-record-completed-world-changes-and-settle-their-reactions.md) and [NorthTalk continuations](0101-share-northtalk-across-the-titles.md). Play after a Save or Session Resume must agree with uninterrupted play. Measure performance against the existing implementation as each area moves. The reason to adopt the ECS is maintainability, and any performance benefit needs evidence.
