---
type: fix
scope: dion
section: fixed
---

**Dropping objects on foot on empty workspace cells now works in Mercenary III.** Empty workspace cells (such as an unbuilt building site) previously reported indoor region flags and refused on-foot Drop with `NO ROOM`; they now report exterior flags so items such as the `INSTANT PRISON` can be dropped there (#1191).
