# Code review

## Judgement calls

| When reviewing | What to check |
| --- | --- |
| Domain names or behaviour | Look up the terms in the [glossary](CONTEXT.md) using the [domain guide](docs/agents/domain.md). Follow the [decision index](docs/adr/README.md) to the relevant ADR and any amendments. |
| Browser code | Use the [source map](web/src/README.md) to find the owner. Check which behaviour belongs to the Title and which is shared. When ownership moves, an entry point changes or another Title adopts shared code, check that the map names the right owner, entry point and affected Titles. The [browser guide](web/README.md#what-is-here) covers engine conventions such as arithmetic and pixel coordinates. |
| Save or Session Resume | Trace the change through the [Title's codec and persistence adapters](web/src/README.md#saves-and-session-resume). Check that compatible records preserve subsequent play and that refusal follows the [Session Resume contract](docs/session-resume.md#session-resume-contract). |
| Talk Scripts | Use the [authoring guide](docs/design/northtalk-authoring.md) for registration, dialogue and interruption tests. Check deliberate departures from the original against the [migration record](docs/design/northtalk-migration.md). |
| Data Payload | Find the reader in the [payload map](payload/README.md). For Mercenary III, check the [exporter, identity pins and focused tests](docs/agents/dion.md) together. |
| PR title and changelog | Use the [commit guide](docs/agents/commits.md) to decide whether players will notice the change and whether a fragment describes its impact. |

## Automated checks

[Browser checks](web/package.json) cover types, [lint rules](web/eslint.config.js), formatting, documentation, assets and tests. [Conventions CI](.github/workflows/conventions.yml) checks local Markdown links, the ADR index, PR titles and changelog fragments. A link can resolve even when the file's responsibility has changed.
