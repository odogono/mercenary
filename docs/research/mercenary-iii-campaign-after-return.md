# Mercenary III: the campaign scripts after the TOURCRAFT return

Research for [#1255](https://github.com/odogono/mercenary/issues/1255), 2026-12-09. [#1250](mercenary-iii-tolosa-onward-services.md#question-2-the-tourcraft-return) flew the TOURCRAFT back from TOLOSA to METIS and stopped at 27,705 s, before the time trigger `$5A3D0` could fire. [R6's campaign closure](mercenary-iii-tourcraft-campaign.md) argued over a player who stays on TOLOSA, and its original-engine controls supplied the seconds at each threshold synthetically. This report continues the return, with no further input, until both thresholds have passed with the player on METIS.

Each claim is marked **observed** (seen in a run of the original under Hatari) or **static** (read from code or data in captured RAM). RAM, logs, screenshots and probe scripts are Restricted Material under `restricted/mercenary-iii-1255/` in the main checkout ([ADR 0002](../adr/0002-separate-rom-research-from-implementation.md)). Paths below are relative to that directory unless they name another. No runtime, payload or glossary change accompanies this report.

## Answers

1. **Only the default campaign closure fires, and it runs as R6 recorded it.** Election `$77` starts at 32,400 s, and its two timed continuations follow. They show eight newsflash texts, set flags 9 and 23 and leave flag 13 set, write encounter request `$FFDB`, and leave cash alone. Mining `$13` starts at 61,200 s, and its continuation sets cash to zero. No other script starts, and no resident's state byte changes (**observed**).
2. **Yes, mining comes due later in the same idle wait, at 61,200 s** (about 9.4 hours of game time after the election, all on foot). Neither `$13` nor `$77`, nor any of their continuations, reads the current Body, cell or location. Their only tests are flags `$0A` and `$16` (**static**). The METIS run matches R6's controls in every effect and message (**observed**).
3. **No. The closure does not need to grow.** The return adds no script, flag, branch or effect to the five routines R6 admitted. Dion's threshold reader already ignores the Body. No new campaign rule is needed for a player on METIS. One regression test is worth adding (see [Port tasks](#port-tasks)).

## The run

The run restores #1250's on-foot TOLOSA checkpoint `restricted/mercenary-iii-1250/runs/checkpoint/end.sav` (SHA-256 `4f7625fad0441726d60160c463f2333caef19b5443f67dca1d5924a7e0e1295d`). It presses B (key `$30`) at on-foot frame 952, as #1250's return run did, and then writes nothing more. It runs in five segments, `runs/s1` to `runs/s5`. Each segment ends with a whole-machine statesave that the next one restores. The pinned Hatari 2.6.1 build (`47de9d76…`) ran on almere, at the ordinary cadence (not #1269's strict harness), with `probe/seg.py`.

The probe makes no memory writes. It logs these through debugger breakpoints:

- ordinary script start `$55A1A` (`d1` = script number) and direct start `$55A3C` (`d1` = bank offset);
- packed text `$52AC0`, ID message `$52D58` and account set `$52C3A`, each with the script PC `$6EDA`;
- Body-entry actor clear `$5A202`;
- a VBL-keyed sample, every 5,000 or 10,000 VBL, of elapsed `$6FCE`, flags `$7270`, cash `$72DE`, queue `$711C`, timer `$727E/$7280`, availability `$7352..$73D1`, encounter request `$6FF48`, the paired programme `$6E50` and object state bytes `$641E..$681D`.

`probe/parse.py` and `probe/summary.py` reduce the logs to `runs/ledger.txt`.

| Segment | VBL span | Ends at | Notes |
| --- | --- | --- | --- |
| `s1` | checkpoint (34,030) → 150,000 | 29,785 s | The return: script `$2A` starts at VBL 34,042, and Body-entry clear fires at VBL 37,892 (27,543 s). On foot on METIS by VBL 45,000 |
| `s2` | → 560,000 | 37,985 s | Election chain |
| `s3`, `s4` | → 1,000,000, → 1,400,000 | 46,785 s, 54,785 s | Idle |
| `s5` | → 1,740,000 | 61,585 s | Mining chain, with screenshots |
| `e2` | `s1`'s statesave → 290,000 | 32,585 s | A repeat of the election window, with screenshots |

Every segment ends at the same pose: Body `$3C` (METIS), group 3, cell 2, region 5, selector 1, eye `[165771672, 63, 69893131]`. The panel reads METIS SPACEPORT `02-00` (**observed**). On foot, the clock advances one second per 50 VBL (**observed**). The return leaves 4,695 s to the election threshold: VBL 45,983 at 27,705 s to VBL 280,728 at 32,400 s.

## Question 1: what fires on METIS

The ledger shows three accepted script starts: `$2A` (the return pilot), `$77` and `$13`. It also shows four direct starts and the message requests below (**observed**). The same VBLs come back when the election window is repeated from `s1`'s statesave (`runs/e2-ledger.txt`). The screenshots in `runs/election-montage.png` and `runs/mining-montage.png` show each text in the message bar, over the METIS panel (**observed**).

| VBL | Elapsed | Event | Script PC | Effect |
| --- | --- | --- | --- | --- |
| 280,728 | 32,400 | `$55A1A` `d1 = $77` | — | Availability `$77` `$A0` → `$20`; `$05`, `$06` → `$00` |
| 280,772 | 32,400 | packed text | `$759DC` | NEWSFLASH - ELECTION RESULT DECLARED. Flags `0000A000` → `00008240` (9 and 6 set, 13 cleared) |
| 281,002 | 32,405 | packed text | `$759F5` | P C BIL ELECTED PRESIDENT UNOPPOSED! Flag 23 is set next (`00808240`) |
| 281,246; 281,370 | | ID message 50 (blank) ×2 | `$76717`, `$766C6` | Timer armed: `$7280 = $5CD2`, 1,500 ticks |
| 282,840 | 32,442 | direct start `$5CD2` | — | |
| 282,850 → 283,372 | | packed ×3, blank ×1 | `$75A18`, `$75A2C`, `$75A42` | NEWSFLASH - DION MINING TO PROCEED / PRESIDENT BIL ENDORSES CONSENT / OPERATIONS TO MINE DION NORTH BEGIN IN 8 HOURS |
| 283,796; 283,940 | | blank ×2 | | Timer armed: `$7280 = $5E18`, 750 ticks |
| 284,649 | 32,478 | direct start `$5E18` | — | |
| 284,659 → 285,187 | | packed ×3, blank ×1 | `$75B5E`, `$75B74`, `$75B8A` | NEWSFLASH - DAMOCLES HERO DISCREDITED / PRESIDENT BIL ISSUES MERCENARY EDICT / MERCENARY DECLARED 'ENEMY OF STATE'. Request `$FFDB` is written |
| 285,442 | 32,494 | closing blank | `$766C6` | Script idle; flags `0080A200`. Request word reads 1 (passive OBSERVER) |
| by 305,000 | 32,885 | sample | — | Request word 0: the passive programme has expired. Programme `$6E50..$6E7F` unchanged, so no kill advanced it |
| 1,720,736 | 61,200 | `$55A1A` `d1 = $13` | — | Availability `$13` `$A0` → `$20` |
| 1,720,747 → 1,721,904 | | packed ×6, blank ×1 | `$75A79` … `$75AFF` | NEWSFLASH - DION MINING COMMENCED / P C BIL BRINGS ECONOMIC MIRACLE / SAYS CLAIMS OF DION DESECRATION ARE ALARMIST / - - - CONTINUES - - - / WE ARE PROUD TO ANNOUNCE THAT THIS NEWS AGENCY: / IS NOW UNDER THE OWNERSHIP OF PRESIDENT BIL |
| 1,722,157 | 61,228 | closing blank | `$766C6` | Timer armed: `$7280 = $5DE0`, 750 ticks |
| 1,722,872 | 61,242 | direct start `$5DE0` | — | NEWSFLASH - PRESIDENTIAL DECREE, then the 150-VBL wait |
| 1,723,279 | 61,251 | account set `$52C3A` | `$75B34` | Cash `005100900000` → `000000000000` (panel 051,009,000.00 → 000,000,000.00) |
| 1,723,292 → 1,723,536 | | packed, closing blank | `$75B3C` | ASSETS OF 'ENEMY OF STATE' MERCENARY SEIZED; script idle |

Counts: the election chain makes eight packed requests and seven blanks, and the mining chain eight and three. These match R6's sequential controls exactly ([R6](mercenary-iii-tourcraft-campaign.md#original-engine-probes-and-encounter-closure)) (**observed**).

After each threshold script has started, `$5A3D0` keeps trying it. Every attempt is refused, because availability is already `$20`. `$77` is tried twice more before flag 9 switches the reader to mining. `$13` is tried on every frame after 61,200 s: 1,654 refused attempts by VBL 1,740,000. None queues or starts anything (**observed**). This is the "availability consumption prevents repeating" rule R6 recorded.

**Final state at VBL 1,740,000 (`runs/s5/end.ram`):** flags `0080A200 00000000`; cash zero; availability `$29` `$C0`, `$2A` `$C0`, `$77` `$20`, `$13` `$20`; request word 0; queue 0; timer target 0; on foot on METIS (**observed**). The flags and the zero cash equal the end state of R6's on-foot election-then-mining controls.

**Residents.** Across `s2`–`s5`, no object state byte in `$641E..$681D` changes, apart from object 16's byte 1. That byte toggles between `$00` and `$02` throughout the idle wait, before, between and after the scripts, so it belongs to a moving resident, not a campaign effect (**observed**). The default chain has no `object_bit` (`$20`) or model-swap (`$27`/`$28`) opcode (**static**). The state-byte changes in `s1` at VBL 45,000 (objects 6 and 10–14) are the return's own landing writes, recorded in [the return timing report](mercenary-iii-tourcraft-return-timing.md).

## Question 2: mining and the Body

The election sets flag 9, so mining comes due at 61,200 s by `$5A3D0` without any further action, in the same idle wait. On foot that is 28,800 s, or 1,440,000 VBL, after the election (**observed**). Nothing after the return brings it closer: the player is on foot, and only accelerated space flight moves the clock faster ([clock report](mercenary-iii-tourcraft-clock.md)).

Decoding `$77`, `$13` and their continuations `$75A16`, `$75B5C` and `$75B24` with `m3lab.scripts` gives these tests (`static/default-chain.txt`, read from `restricted/mercenary-iii-1250/runs/tourcraft-return/end.ram`) (**static**):

- `$77`: flags `$0A` and `$16`, both clear on this path, so the default text follows.
- `$13`: flag `$16`, clear.
- The continuations: no conditional except the unsigned wait `$07` in the shared helper `$766ED`.

None uses `if_cell` (`$06`), `if_72D8_is_71F4` (`$1F`), the passenger test (`$2B`) or any other location test. `$5A3D0` compares only the seconds field and flag 9 ([R6](mercenary-iii-tourcraft-campaign.md#scheduler-overwriteable-queue-and-signed-timer)). Neither threshold therefore depends on the current Body. The METIS run's effects, texts and message counts are the same as those R6 recorded, which supports this (**observed**).

One part of the outcome does depend on where the player stands: the encounter the final election continuation requests. Request `$FFDB` selects the passive OBSERVER programme (model 320, residents 56–58). That programme runs on foot and on a surface craft, and is suspended in space ([R6](mercenary-iii-tourcraft-campaign.md#passive-encounter-programme-and-phase-ownership)). Here the player stands on foot on METIS. The request word reads 1 after the chain and 0 by 32,885 s, and the paired programme counts do not change, so the programme expired without reaching its hostile phase (**observed**). R6's on-foot controls were also on METIS (near boarding), so this case was already inside the closure.

## Question 3: the closure

R6's closure is the five routines, the threshold-then-timer scheduler, the overwriteable queue, the signed timer and the passive OBSERVER programme. The return adds nothing to it:

- **No new script.** Only `$2A`, `$77`, `$13` and the three direct continuations start (**observed**).
- **No new flag or branch.** On the return path, flags `$0A` and `$16` stay clear: `$2A` writes neither, and the flags are `0000A000` before and after the flight ([#1269](mercenary-iii-tourcraft-return-timing.md)). The excluded targets `$75BA6` and `$75C01` therefore stay unreachable (**observed** flags; **static** writers).
- **No Body-dependent effect.** See Question 2.
- **The thresholds still apply at the same seconds.** The return leaves the clock at 27,440 s (strict) or 27,705 s (ordinary). That is below 32,400 s, so the election comes after the return, at the 32,400 s threshold, exactly as on TOLOSA (**observed**).

Two consequences are already inside the closure but now meet the return's state:

- Zero cash after mining refuses a second outward flight. R6's `late-foot-mining` control saw B on METIS refused through `$0C` with zero cash. The second outward flight #1254 restores is subject to the same cash test.
- The second outward flight's script `$29` is repeatable but not queueable (`$C0`). If campaign dialogue is active when B is pressed, playback is admitted but the pilot script is refused, as R6's `late-active-mining-board` control showed.

## Dion

[`tourcraftNarrative.ts`](../../web/src/dion/tourcraftNarrative.ts) `top(seconds)` already applies the threshold rule from flag 9 and the seconds alone, with no Body argument. Its timed dispatch follows R6. [`dion-tourcraft-waiting.test.ts`](../../web/test/dion-tourcraft-waiting.test.ts) waits through both thresholds from a New Game on METIS. **No new campaign rule is needed for a player on METIS after the return.**

### Port tasks

1. **Test only:** add a regression to `dion-tourcraft-return.test.ts` (or the waiting test). It flies the return, waits on foot on METIS past 61,200 s, and checks the observed end state: flags 9, 13, 15 and 23 set and the rest clear; availability `$77` and `$13` `$20`, `$29` and `$2A` `$C0`; cash zero; the encounter request back to 0. It also checks that a B at the TOURCRAFT is then refused for cash. Optionally, check the message order against the table above.

No other task follows from this research.

## Gaps

- The run uses the ordinary cadence, not #1269's strict atomic harness. The threshold VBLs are ordinary-run coordinates. Tick-exact timing between scripts is already pinned by R6's strict controls.
- The player stands still on METIS SPACEPORT `02-00` throughout. Walking, riding METIS's taxi or flying again during the chains was not tried. R6's flight and active-boarding controls cover the scheduler interactions those would exercise.
- OBSERVER actor slots 50–63 were not logged; only the request word and programme counts were.

## Evidence

Paths are relative to `restricted/mercenary-iii-1255/` unless they name another directory.

| Artifact | SHA-256 |
| --- | --- |
| `restricted/mercenary-iii-1250/runs/checkpoint/end.sav` (start) | `4f7625fad0441726d60160c463f2333caef19b5443f67dca1d5924a7e0e1295d` |
| `restricted/mercenary-iii-1250/runs/tourcraft-return/end.ram` (static decode source) | `d925d13408a2919b860c3432a0101945b9ff76faa928fc03a7d18db30511732f` |
| `runs/s1/end.sav` | `c4817e7e888a67514c5034a78cfce9b8ecc19ea0183e6bde816bae019074c1fa` |
| `runs/s2/end.sav` | `ca037bf45e1836a9f5e5484a7dcd6c9faf9501399ccbcce26cf37e7cab8808e7` |
| `runs/s3/end.sav` | `10578ec2241107175e9b2b237aef3316837f3f3cf26d602de9c64af693a36bef` |
| `runs/s4/end.sav` | `543e4bb940668a3fc7902a2bc918d1e8928f5ecfedd13ea54805e961a1bd625a` |
| `runs/s5/end.sav` | `ea909c7a080e7b838422bbeb30c9505fc87a381fe07ee7f87833f7bac7e909ff` |
| `runs/s2/end.ram` (after the election) | `f64fdda913bcb146042db8d9558dde08b25b36a70f30ac4912fbdb9ed3c070ff` |
| `runs/s5/end.ram` (after mining) | `248745dcfc0ff7bd79dbbacec903cb163068374a5e399699fd7264289ebfefd2` |
| `runs/e2/end.ram` (election repeat) | `7d4a2b38ced76d995df704aac4284ff7bfe21db5ea9fe75ebdcee7abcc72f224` |
| `runs/ledger.txt` | `c5a60bc98adfc87270bce003bbcd33a7cd98a068f8e58fbe2b629b76b836f72f` |
| `runs/e2-ledger.txt` | `fd461eaf003674fc8c971f1e85452830839f589ca751e19f728af503e19c5895` |
| `runs/election-montage.png` | `5a4117aa45d37fd935c6c8f2a514d3edeba2f576fea2c2fc381b51c47992c946` |
| `runs/mining-montage.png` | `aa71a0310db705b55efc106238e20bc9fca0d42a4f0a152332a33b618edb46c1` |
| `static/default-chain.txt` | `e94bfcb8bfcbbb8430e6a19d543e7246530f0d0d8857e9dfec2632bbaf5a1315` |
| `probe/seg.py` | `ba41737187c1363e793023e441f90e75d661409a07c7602fdb40caffc1ab9009` |
| `probe/parse.py` | `257143cdd6b050dac9788170471abe30057186413966e9142466c3a4552b8332` |
| `probe/summary.py` | `80cbec9c3ffb7b947f8e97d8c74d1ec98001aa8a558e1c41be592657c9a78e45` |
| `probe/dump.py` | `fdc8ae5b9da9b8f34428a5a806885063fbb59a055af57fd2ed00d63c9169690f` |

`probe/seg.py` imports #1250's `probe/seq.py` and `lab/m3lab` from `restricted/mercenary-iii-1250/`, with that directory's `env.sh`.

Reproduce on almere, from `restricted/mercenary-iii-1255/probe`. Each command runs in under ten minutes:

```sh
source ../../mercenary-iii-1250/env.sh; export PYTHONPATH=$PYTHONPATH:$PWD
$PY seg.py s1 checkpoint 34100 150000 5000
$PY seg.py s2 s1 150010 560000 5000
$PY seg.py s3 s2 560010 1000000 10000
$PY seg.py s4 s3 1000010 1400000 10000
$PY seg.py s5 s4 1400010 1740000 10000 --cap <VBLs>
for s in s1 s2 s3 s4 s5; do $PY parse.py ../runs/$s --json ../runs/$s.json > /dev/null; done
$PY summary.py s1 s2 s3 s4 s5 > ../runs/ledger.txt
```
