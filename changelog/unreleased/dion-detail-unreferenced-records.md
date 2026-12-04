---
type: fix
scope: dion
section: fixed
---

**Enhanced scenes on DION no longer crash on unreferenced building detail records.** `captureDionParts` now captures only detail records listed by a structure's visibility groups, skipping dead ROM records whose vertex references exceed the vertex table (such as `ARTHUR'S COTTAGE` and `OLD JOAN'S COTTAGE` on DION) (#1163).
