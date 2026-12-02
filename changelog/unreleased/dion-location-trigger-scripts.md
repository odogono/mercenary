---
type: feat
scope: dion
section: added
---

**Location Trigger scripts across all admitted Bodies are exported by rule.**
METIS, TOLOSA, VESTA, and ERIS buildings now run their Location Trigger scripts
directly from each group's table (including Dooberrys Solicitors, P C Bil HQ,
ERIS media/election agencies, and reception notices), implementing opcodes `$1C`
(clear key latch `$71FB`) and `$27` (P C Bil HQ standing model swap), while
gating hostile `$2A` encounter triggers (`$88`, `$8C`) until hostile encounters
are ported. Availability bytes are exported by rule; older Dion Saves are
refused (#1131).
