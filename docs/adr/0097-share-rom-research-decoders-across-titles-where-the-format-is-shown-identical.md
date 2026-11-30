# Share ROM-research decoders across Titles where the format is shown identical

Accepted, 2026-11-30, for [#1065](https://github.com/odogono/mercenary/issues/1065), part of [#1064](https://github.com/odogono/mercenary/issues/1064). Since #647 the Mercenary III laboratory (`research/mercenary-iii-st/`) has borrowed nothing from the Damocles laboratory (`research/damocles-st/`): it read every format from Mercenary III's own reader with its own decoder. ERIS in Mercenary III is very likely Damocles's ERIS. The Transporter ([ADR 0096](0096-share-the-transporter-across-damocles-and-mercenary-iii.md)) and the Lift ([ADR 0079](0079-share-the-lift-across-damocles-and-mercenary-iii.md)) both turned out to be Damocles code at other addresses. Writing a second decoder for each Eris format would repeat work and could drift from the first.

## Decision

- **A Mercenary III probe may import a Damocles laboratory decoder**, such as the island, coastline, ground, workspace or resident-record decoders, once a counterpart comparison shows the format is identical. That comparison is either of the Mercenary III reader against its Damocles counterpart, or of the decoded bytes. It is cited where the decoder is used.
- **Where the format differs, the Mercenary III lab keeps its own decoder.** It does not fork the Damocles decoder with Title switches.
- **Provenance is not shared.** A shared decoder run on Mercenary III RAM produces facts on the Mercenary III research baseline, pinned to Mercenary III's program and RAM hashes. Damocles facts stay Working-Authority Evidence. Neither becomes Authoritative Evidence, and a Mercenary III report cites Damocles evidence only for facts it shows to be the same.
- [ADR 0002](0002-separate-rom-research-from-implementation.md) is unchanged. Decoders still emit data with Research Provenance and translate no code.

## Considered Options

- **Keep the labs separate, as #647 set out.** Rejected: every shared format would get a second decoder, and the cross-Title comparisons ADR 0079 and ADR 0096 rest on would have to be redone by hand for each one.
- **Merge the two labs into one package.** Rejected: their harnesses, baselines and provenance differ, and only the formats are shared.

## Consequences

- `research/mercenary-iii-st/README.md` drops its no-borrow rule and points here.
- Reports on Mercenary III content shared with Damocles take the form of a diff against Damocles. Each fact is either the same as Damocles, with the counterpart and the comparison cited, or differs, with the difference stated.
