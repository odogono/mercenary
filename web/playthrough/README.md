# Solution Playthrough harness

Plays each Title's published solutions in Chromium by the player's own keys, and records where the session cannot follow them in a Gap Ledger (`docs/research/<title>-solution-playthrough-ledger.md`). Commands are in [`web/README.md`](../README.md). Run playthroughs on almere, never this machine: `scripts/remote-run.sh` at the repository root.

Each module opens with a `///` comment; the lines below say which to open.

## Layout

`core/` is Title-agnostic; each `<title>/` holds one Title's steps and steering. A Title registers in `titles.ts`, which makes it a Playwright project of the same name (`playwright.playthrough.config.ts`).

- `core/title.ts`: the `PlaythroughTitle` interface: the solutions a step cites, how a step's evidence is read from the page, the note's wording.
- `core/ledger.ts`: `Chapter`, which runs steps, classes each failure (harness gap, unconfirmed lead, `KnownGapError`) and writes `playthrough-results/ledger/<title>/<chapter>.json`.
- `core/baseline.ts`: the committed outcomes a run is held to (Step Regressions), and the per-chapter summary line.
- `core/planner.ts`: routes on foot through a structure's region boxes.
- `global-setup.ts`: empties the ledger directory, so one run is one ledger.

Damocles (`damocles/`):

- `route.ts`: the main route's step table, paraphrased and cited. `title.ts`: the solutions and evidence capture.
- `chapter-<n>.ts` plays a chapter's steps; `chapter-<n>.playthrough.ts` is its test. Evidence Playthroughs (endings, BOOK, AUTHORS COMPUTER, unravelling) follow the same pair pattern and cite `docs/research/`.
- `starts.ts`: built starts, a session snapshot edited to what earlier chapters leave, restored through Session Resume.
- `run.ts`: what a chapter's steps play with; shared with the Unbroken Run (`unbroken.playthrough.ts`).
- `session.ts`: reading the frame and panel and pressing keys. `steering.ts`: walking by keys. `travel.ts`: entering buildings and riding lifts. `flight.ts`: flying to a point on a Body and landing. `space.ts`: crossing between Bodies. `objects.ts`: residents and the Carried Stack. `novabomb.ts`: the NOVABOMB legs. `catalogue.ts`: the Catalogue parts the harness reads, fetched once per page.

Dion (`dion/`): `route.ts` and `title.ts` (ACAR and Guyart), `starts.ts`, `session.ts`, `steering.ts`, `flight.ts` and `places.ts` (where things are, from the served TOURCRAFT content), with the same roles as Damocles's.

## What the harness reads

The harness reads only what the page publishes; it never reaches into the session.

- **Damocles:** the `data-*` attributes on `#frame`, written by `expose` in `src/damocles/boot.ts` (the `root['…']` assignments), and the panel's `[data-field]` and `[data-panel-control]` elements.
- **Dion:** the `data-*` attributes on `#screen`, written by `draw` in `src/dion/boot.ts`; keys are in `src/dion/controls.ts` and `src/shell/input.ts`.

A new readout goes in that block first, then the harness reads it with `attribute(page, name)`.

Payload documents are typed by their loaders in `src/` ([`payload/README.md`](../../payload/README.md)); import those types rather than redeclaring a shape.

## Reading a result

A chapter fails its test only on a **Step Regression**: a step the committed baseline records as passed that this run did not complete (`core/baseline.ts`). A chapter the baseline does not hold yet cannot regress, so on its first run every failed step is a Gap and the test passes, even if no step passed. Read the summary line each chapter prints (`<chapter>: n/m passed; …; no baseline yet`) or the ledger JSON before calling a run green. Write the baseline with `bun run playthrough:ledger`.

## Checking a complete run

From the repository root run `scripts/remote-run.sh --pull -- env PLAYTHROUGH_UNBROKEN=1 bun run test:playthrough` to include chapter starts and Unbroken Runs together. Archive `web/playthrough-results/ledger/` before any retry. Keep the Playwright result as well, since the two Damocles steering tests write no chapter ledger.

From `web/`, run `bun run playthrough:verify` or pass an archived ledger directory as the argument. The [verifier](../tools/verify-playthrough.ts) reads every registered Title and requires exactly the committed chapters, each step in order with its recorded outcome, and no page errors. It prints a SHA-256 digest per Title over chapter and step outcomes in default JavaScript filename order. Avoid array-index step IDs such as `2` or `10` because object keys would lose their original order. The verifier exits unsuccessfully even for an improvement, so review any change explicitly. It never writes the baseline. Continue using the normal Step Regression check for partial runs.
