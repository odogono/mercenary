---
type: fix
scope: targ
section: fixed
---

**An Authored Asset must record its Creative Changes.** `bun run check` and the
game now refuse an Authored Targ asset whose Change Ledger is empty or holds a
change that isn't Creative. The Blender add-on warns about an empty ledger and
refuses a non-Creative change (#987).
