---
type: feat
scope: dion
section: added
---

**Mercenary III implements the Timed Detonator, DION NORTH mine-site destruction, Bil's hostile pursuit, and the *Blow it up* game-won ending.** The Timed Detonator (mode 3, slot 145) arms and disarms `EXPLOSIVE` charges (`75..81`) with `0..9` charge and `0..595` s fuse controls, counts down in real time, removes destroyed structures from the scene, tracks the six `DION NORTH` mine sites (`$6E90`), triggers Bil's `ATTACK SHIP` pursuit after the second site (with incoming shots, `SHIELD` charges, space-launch clear, and win suppression), and runs Script `$7A` (`model_swap_b`, State Hero and Election Default branches) on the sixth site (#1173).
