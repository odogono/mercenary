# Author gameplay in EDL

Accepted, 2026-12-17. As part of [ADR 0103](0103-adopt-odgn-ecs-across-the-titles.md), build each Title's ECS World from generated and hand-authored [EDL](https://github.com/odogono/odgn-ecs/blob/v0.3.0/spec/edl.md). Asset Sidecars remain authoritative for authored placements and script bindings under [ADR 0084](0084-place-authored-content-on-the-surface-and-react-to-it-through-surface-regions.md) until [phase 7 of the migration](../design/ecs-migration.md#delivery-order). At that point the loader, authoring tools and existing placements switch together to EDL.

## One source for each fact

| Source | Responsibility |
| --- | --- |
| Data Payload | Recovered records and their provenance. Generate EDL deterministically from these records and validate the result. Regeneration must never depend on hand edits to generated files. |
| Geometry Asset and Asset Sidecar | Editable geometry, bounds, geometry bindings and evidence under [ADR 0081](0081-share-one-geometry-asset-format-and-edit-it-in-blender.md). |
| Authored EDL | Gameplay placements, components, relationships, script bindings and explicit overrides of recovered entities. |
| Talk Scripts | Behaviour written in NorthTalk. Entities and reusable definitions can name scripts. Scripts change play through the Title's World Port. |

Keeping placements beside the geometry made the original Shrine easy to review in one file. Keeping that information in both the Sidecar and EDL would give the Shrine two places to declare its slot, position, Surface Region or script. Move those facts together to EDL. Keep the Shrine at slot 64, retain its script identity and let a compatible Save made before its addition discover it at its authored placement. The existing rule that each Surface Region has its own answering script still applies.

An override identifies the recovered subject by its stable Title key and records its source and intended changes. Preserve the recovered values for comparison. Reject ambiguous overrides, duplicate identities and unresolved references before starting play. Comparisons with the original continue to exclude authored additions and overrides.

## Development tools

Keep general composition, validation primitives, inspection, transactions and scripting support in odgn-ecs. Mercenary owns its components, rules, validators, authoring conventions and inspector interface. The inspector connects a visible object to its identity, provenance, components, relationships and active scripts. Show system execution, component changes and ordered World Events separately. Route edits through Gameplay Session operations under [ADR 0028](0028-admit-one-development-console-that-writes-play.md).

Support live EDL and Talk Script reload later in development. Apply a change only when current play and active Runs can continue safely. Otherwise retain the running version and explain why a restart is required. Production Save and Session Resume compatibility remains governed by [ADR 0103](0103-adopt-odgn-ecs-across-the-titles.md).
