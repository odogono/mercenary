---
type: fix
scope: damocles
section: fixed
---

**Damocles and Dion pick the nearest island the way the engine does, on the line between two islands.**
The search at `$056490` compares a sum of squares in the program's own log-table arithmetic, not exact
distance. Within about a hundredth of a cell of the line halfway between two island origins, the two
can bind different islands, and with them different land and sea. A Hatari sweep of DION's strips
matched the engine's choice at 12 of 12 points (#1286).
