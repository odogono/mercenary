# Adopt the Atari ST edition as Targ's Reference Build

Accepted, 2026-12-01. The pinned Atari ST release of _Mercenary: Escape from Targ_ (`research/targ-st/config/baseline.json`, Hatari 2.6.1 / EmuTOS 2.06) is now Targ's **Reference Build** and source of **Authoritative Evidence** for all new research, playthrough triage, presentation, and Game Semantics decisions. The Commodore 64 edition is deprecated; its earlier restriction of `research/targ-st/` to presentation only ([ADR 0063](0063-one-settings-page-across-titles-with-recovered-title-logos.md), [ADR 0072](0072-render-targs-panel-from-recovered-st-presentation.md), [ADR 0091](0091-freeze-play-for-targs-st-doorway-transition.md)) is superseded.

This change is forward-looking. Existing C64-extracted `payload/` records, `traces/` Golden Traces, and historical C64 research notes remain in place as regression baselines until new Atari ST evidence supersedes specific parts on demand, rather than blocking ongoing work on a full ST payload re-extraction.

## Considered Options

- **Keep C64 as Targ's Reference Build and restrict ST to presentation.** Rejected: Targ already adopts the ST Title Logo, Benson G9-ST panel, and ST doorway transitions (ADRs 0063, 0072, 0091), and Damocles and Mercenary III already run on Atari ST Hatari labs. Unifying all three Titles on Atari ST simplifies research, triage, and target fidelity.
- **Block ongoing work (including Targ Solution Playthroughs) until the entire Targ Data Payload is re-extracted from the Atari ST disk.** Rejected: existing C64-derived geometry and scripts are already playable and tested; re-extracting on demand as Solution Playthrough gaps and research questions arise avoids an unnecessary big-bang rewrite.
- **Keep Reference Build defined as C64 and introduce a separate ST-authority glossary term for Targ.** Rejected: leaving a deprecated edition as the canonical "Reference Build" creates permanent vocabulary confusion alongside Damocles's Working Authority.

## Consequences

- `CONTEXT.md` redefines **Reference Build** to the pinned Atari ST edition and notes the C64 edition as deprecated historical provenance.
- `research/targ-st/` graduates from a presentation-only tool to Targ's Reference Build laboratory; its `README.md` and `config/baseline.json` qualification should be updated when next touched/re-exported.
- Targ Solution Playthrough failures are triaged against **Authoritative Evidence** from the Atari ST Reference Build, not against the deprecated C64 build.
- Historical C64-derived ADRs (including ADRs 0003, 0014–0021, 0029, 0031–0038, 0043, 0059, 0072, 0083, and 0091) retain their dated historical rationale; where a later Atari ST investigation disagrees with C64 behaviour, the Atari ST Reference Build wins.
