# Mercenary III: the TOURCRAFT return under the strict atomic cadence

Research for [#1254](https://github.com/odogono/mercenary/issues/1254), 2026-12-09. [#1250](mercenary-iii-tolosa-onward-services.md#question-2-the-tourcraft-return) observed the TOURCRAFT return (TOLOSA → METIS: service row `$51AEE`, stream `$66E4E`, pilot script `$2A`) in an ordinary Hatari run. This report measures the same flight under the strict atomic cadence that [the #707 follow-up](mercenary-iii-tourcraft-followup.md#new-probe-results) used for the outward flight. Under [ADR 0058](../adr/0058-run-mercenary-iii-at-50-hz-with-a-confirmed-fixed-frame-cadence.md), Dion runs eleven ticks per atomic frame, with zero-tick loop reentries as subpasses. The port in #1254 is held to these numbers.

Each claim is marked **observed** (seen in a run of the original under Hatari) or **static** (read from code or data in captured RAM). RAM, logs, screenshots and the harness are Restricted Material under `restricted/mercenary-iii-1254/` in the main checkout ([ADR 0002](../adr/0002-separate-rom-research-from-implementation.md)). Paths below are relative to that directory. No runtime, payload or glossary change accompanies this report.

## Numbers for Dion's tests

Frames are playback frames `$7180`, counted from the launch `$52742`. B is delivered at the loop top of on-foot frame 952, and the launch runs later in that same frame. Ticks are logical game ticks since the launch. Both strict runs (32 and 16 MHz) give every value below (**observed**).

| Quantity | Strict value |
| --- | --- |
| Admission `$55522`, script start `$55A1A` (`d1 = $2A`), launch `$52742` | All in on-foot frame 952, after B is read; no cash refusal (`$5544C` not reached) |
| First script fetch | Frame 2 (`$708BF`) |
| Surface → space `$56B28` | Frame 100 (tick 1,100). The reentry top at 100 has zero ticks; its interpreter invocation is busy-suppressed (see [below](#the-space-entry-frame)) |
| Body Landing `$5A15E` and Body Entry | Frame 351 (tick 3,861): nearest Body `$3C`, latch `$70BE = $FFFF`; `$4EF3C` reads playback 1 with `d0 = $02F1` (753), so the rotation subtraction is skipped. The top of 351 already has Body `$3C`, group 3, System `[240000,64,727200]`, playback 1 |
| Contact | First nonzero at the top of frame 820 (contact 63, eye `[165771693,63,69891632]`) |
| Recorded Leave `$26` (`$5569E`) and residence writer `$55970` | Frame 856, tick **9,416** (`856 × 11`) |
| First on-foot top | Frame **857**, tick 9,427 |
| Actions consumed | **113**; cursor `$709A` = `$66F46` |
| Exit pose | `[$09E17998,$0000003F,$042A7C0B]`, yaw `$7136` = `$FDF5`; Body `$3C`, group 3, cell `$02`, region 5; selector 1, slot `$FFFF`, playback 0, passenger 0, contact 63 |
| Elapsed `$6FCE` at B (top of 952) | 14,877 s (rate/period/fraction `32/1600/947`) |
| Elapsed at the Body Landing (frame 351) | 27,329 s (`35/1600/584`) |
| Elapsed at the recorded Leave and at the first on-foot top | 27,440 s (fraction 424 at Leave, 72 at the top) |
| **Clock gain, B → first on-foot top** | **+12,563 s** (3 h 29 min 23 s); +12,452 s to the landing |
| Cash `$72DE` | `005100900000` before and after |
| Script flags `$7270` | `0000A000` before and after (flag 6 set while `$2A` runs) |
| Availability `$29` / `$2A` | `$C0` / `$C0` before and after |
| Resident 13 (offset `$34`) | `$681C` Body `$64` → `$3C`; `$681F` cell `$01` → `$02`; `$641F` `$08` → `$00`; `$6C1C` `$5E` → `$7D`; position `[179475394,0,102992879]` → `[165771672,0,69893131]` (the exit point with Y 0) |
| Script idle | Closing return `$766D1` at frame 622; idle PC `$766DC` from frame 623 |

### Pilot script `$2A` requests

The interpreter fetch is logged at `$5287E`. Each request is the frame on which the text (`$25`) or blank (`$14`) opcode is fetched and executed (**observed**). Text addresses are those of the [#1250 static decode](mercenary-iii-tolosa-onward-services.md#pilot-script-2a-static-text-start-observed).

| # | Frame | Script PC | Request | Ordinary #1250 frame |
| ---: | ---: | --- | --- | ---: |
| 1 | 16 | `$708C7` | "WELCOME ABOARD …" | 16 |
| 2 | 38 | `$76717` | blank (gap helper, hold 50) | 36 |
| 3 | 81 | `$708F6` | "I UNDERSTAND THAT …" | 97 |
| 4 | 100 | `$7091C` | "AS A MATTER OF COURTESY …" | 116 |
| 5 | 122 | `$76717` | blank | 137 |
| 6 | 180 | `$7094A` | "OUR FLIGHT TIME WILL BE 3 HOURS 10 MINUTES" | 189 |
| 7 | 202 | `$76717` | blank | 209 |
| 8 | 456 | `$70983` | "WE ARE NOW ON SPACEPORT APPROACH" | 511 |
| 9 | 475 | `$7099D` | "AND SHALL BE LANDING SHORTLY" | 539 |
| 10 | 497 | `$76717` | blank | 565 |
| 11 | 554 | `$709BA` | "MR BIL HAS ASKED ME …" | 629 |
| 12 | 573 | `$709DB` | "SINCERE COMPLIMENTS …" | 649 |
| 13 | 592 | `$709FA` | "HAVE ENJOYED YOUR FLIGHT …" | 669 |
| 14 | 614 | `$766C6` | blank (closing epilogue) | 693 |

The closing epilogue `$766BF..$766D1` runs one instruction per frame, 612–622, but waits five frames for the blank at 614 (hold 50): `$766BF` 612, `$766C1` 613, `$766C6` 614, `$766C8` 619, `$766CD` 620, `$766CF` 621 (clears flag 6), `$766D1` 622. There are 14 requests: nine texts and five blanks.

## Method

The harness `harness/atomic.py` rebuilds the lost #707 follow-up instrumentation (`restricted/mercenary-iii-707-followup/atomic.py`) from [its documented recipe](mercenary-iii-tourcraft-followup.md#reproduction-evidence-pins-and-validation):

- **Wait (static and observed).** The original frame-end wait `$5A952..$5A95F` reads tick word `$53096` and spins until it changes. The harness replaces it with `jsr $C0000` and four NOPs. The routine at `$C0000` is 114 bytes in RAM that is zero and unused on this 1 MiB machine. It unmasks to the game's own level (SR `$2300`, read at the wait) and spins until the original unpaused VBL handler has advanced `$53096` eleven times past a private boundary word. Then it masks (SR `$2700`), advances the boundary by eleven, and sets `$5301C` to now − 11. The original tail `$5A960..$5A976` therefore increments `$7180` and sets substep count `$5301E` to 11. The boundary word is private, so it survives the launch reset at `$5A372`.
- **Masking.** A loop-top breakpoint at `$5A41A` logs SR and then forces `$2700`. Every top, every zero-tick reentry and every post-wait tail (space scan, Body setup) runs masked, so only the wait delivers ticks. SR at all 859 tops was `$2704`/`$2708` (**observed**). No wait delivered other than eleven ticks: the error counter is 0, and post-launch top intervals are only 11 and 0.
- **What is unchanged.** Script, control playback, Mover, Body, message, queue and clock code. Only key mailbox `$56726` is written (B = `$30` at the top of on-foot frame 952, as #1250 did). No wait, busy, clock, pose or cash field is forced.
- **Input.** #1250's on-foot TOLOSA checkpoint `../mercenary-iii-1250/runs/checkpoint/end.sav`, restored with emulator phase intact. The boundary is seeded at the first wait after restore, two frames before B. As in #707, these are logical game ticks, not physical Hatari VBLs (about twelve physical VBLs per frame here).
- **CPU control.** The runs set `--cpuclock` to 32 MHz (`runs/strict32/`) and 16 MHz (`runs/strict16/`) at restore. Both ran on almere with the Homebrew Hatari 2.6.1 build (SHA-256 `47de9d76…2e52331`) that #1250 used.

### Independent checks

- **Script model (observed agreement).** `harness/model.py` reduces `$2A` from the static decode and the [R6 rules](mercenary-iii-tourcraft-clock.md): eleven ticks before each frame, first fetch at frame 2, one opcode per non-busy invocation, failed wait tests stay put, and a request is busy for hold + 1 ticks. It uses no observed timings. It predicts all **439** fetches (frame and PC) through the closing return at 622. Both runs match it exactly (`runs/strict{32,16}.model.txt`). With or without a second invocation at frame 100, the prediction is the same.
- **Clock (observed agreement).** `harness/clockcheck.py` re-applies the signed 16-bit subtract/refill rule over every logged interval, using the rate at the following top. It reproduces seconds and fraction for all 857 post-launch intervals in both runs. Rates run from 32 up to 22,184 in space. The single zero-tick interval leaves the clock unchanged.
- **Run agreement (observed).** `harness/analyze.py` gives identical summaries for both runs (`runs/analysis.txt`: `AGREE`). Full RAM at the first on-foot top differs only in dead stack `$7FFA3..$7FFAF`, below SP `$7FFFE`, where interrupt frames land at CPU-speed-dependent points. With `$7FF00..$7FFF9` excluded, the two images hash to `a884598d04de0eb0af9fab1e3c331acf2f66a39a20e93f4e79d587320d951150`. The #707 outward runs were byte-identical in full. Here the 16 MHz control runs at 16 MHz throughout, not only from playback start.

### The space-entry frame

At frame 100, the loop-top interpreter invocation is idle (T2's 200-hold expired at tick 1,092), so it fetches and requests T3 `$7091C`. The surface pass then reaches `$5A70C` → `$56B28`, and the reentry branch returns to `$5A41A` with zero ticks. The second invocation finds message busy `$723A` = 1 from T3's request and executes nothing (**observed**: `$5287E` order and `$723A` in `runs/strict32/records.json`). The outward flight's frame-139 reentry also had two invocations, but there the second one executed (it reset W100). Dion must still run both invocations at frame 100. The busy test of the second one decides the outcome, so a port that requests T3 after the space transfer, or that skips the second invocation, would match this run only by coincidence.

The Body Landing at 351 needs no reentry. The space pass calls the frame-end helper `$5A87C` first. The nearest-Body scan then sets latch `$70BE`, and `$5A8E8` calls Body setup `$5A15E` in frame 351's post-wait tail. After that comes the single interpreter-bearing top of 351 (**observed**), which is the outward TOLOSA setup pattern at 462.

## Comparison with #1250's ordinary run

Both runs start from the same checkpoint with B at on-foot frame 952. The ordinary run is `../mercenary-iii-1250/runs/tourcraft-return/track.json`, SHA-256 `9d69f718…1ceb2`.

| Figure | Ordinary (#1250) | Strict (this report) | Same? |
| --- | --- | --- | --- |
| Space entry, Body Landing, contact, Leave, first on-foot top | 100, 351, 820, 856, 857 | 100, 351, 820, 856, 857 | Yes |
| Eye, yaw, System, selector, Body, group, stream cursor at every post-launch top (frames 2–857) | — | — | Yes: identical at all 856 common tops |
| Exit pose, cash, flags, availability, resident 13 | as above | as above | Yes |
| Elapsed at the Body Landing (frame 351 top) | 27,543 s | 27,329 s | **No** (−214) |
| Elapsed at the first on-foot top | 27,639 s | 27,440 s | **No** (−199) |
| Clock gain | +12,762 s | **+12,563 s** | **No** (−199) |
| Script requests | 16 … 693; return 702, idle 703 | 16 … 614; return 622, idle 623 | **No** from request 2 on (table above) |
| Ticks per frame | Variable, following render time: about 8.6 physical VBLs per frame over TOLOSA (frames 2–100), 11.9 in space (100–351), 9.5 over METIS (351–857) | Exactly 11 | — |

As outward, the playback path does not depend on cadence. The control stream is keyed by frame, and the Mover reaches the same pose at every frame under either cadence (**observed**). The clock and the script do depend on it, because both advance per tick. The ordinary run delivers more ticks per frame in space, where the clock rate is accelerated, so its clock gains more. It delivers fewer over both surfaces, where most of the script waits run, so its messages fall later. The outward flight showed the same split: ordinary 14,495 s against strict 13,832 s.

**Consequence for #1254.** The issue's acceptance criteria take the frames and the exit pose from #1250, and these hold. Its "+12,762 s" should become **+12,563 s**, and any message-frame assertions should use the strict request table. The pilot's "3 HOURS 10 MINUTES" (11,400 s) still differs from the actual gain.

## Gaps

- Single boarding: B at on-foot frame 952 from the #1250 checkpoint. Late boarding, a busy message bar, zero cash and repeated returns are not measured here.
- The campaign thresholds (`$5A3D0`, 32,400 s) are not crossed: the run ends at 27,440 s.
- The ordinary-run request frames are read from #1250's per-top script PC, not from a fetch hook. They are exact for single-invocation frames.
- Sound was off. Screenshots `before-b.png` and `first-foot.png` were taken only in `runs/strict32/` (16 MHz writes RAM captures only) and were not compared with Dion.

## Reproduction and artifacts

On almere, with `../mercenary-iii-1250/env.sh` (Homebrew Hatari and its hash, ROM root, `PYTHONPATH` = that report's `lab:probe`):

```sh
source ~/work/odgn/mercenary/restricted/mercenary-iii-1250/env.sh
cd ~/work/odgn/mercenary/restricted/mercenary-iii-1254
$PY harness/atomic.py $PWD/runs/strict32 32 60000
$PY harness/atomic.py $PWD/runs/strict16 16 60000
PYTHONPATH=$PYTHONPATH:harness $PY harness/analyze.py runs/strict32 runs/strict16
$PY harness/model.py 100 runs/strict32/records.json
$PY harness/clockcheck.py runs/strict32/records.json
```

The original frame-end routine `$5A8F2..$5A996` in the #1250 `before-b.ram` hashes to `0a3bcf5df87527bd86a2f814dd3d7de3ac018555f9a69f97f26ca9e4750c11bf`. The replaced bytes are `$5A952` = `303900053096b07900053096 67f8`.

| Artifact | SHA-256 |
| --- | --- |
| `harness/atomic.py` | `a7843f8eb17460c875c31a00366a94e4c752fb03d880373bf6f4cac2d2a04ea2` |
| `harness/model.py` | `98565597aa3dedd0a9c80b9942aeaa23eb8b2d2572d3feb529c15d861e95c4f1` |
| `harness/clockcheck.py` | `23ebf15cf241ff2d1c670c85e329daffbe1f814ede6c109dd6e9b8362e30a247` |
| `harness/analyze.py` | `a68093f24e509ca66aa5930054368aa65b0a883652e46af1c4d8cbc9ac17962f` |
| `../mercenary-iii-1250/runs/checkpoint/end.sav` (input) | `4f7625fad0441726d60160c463f2333caef19b5443f67dca1d5924a7e0e1295d` |
| `runs/strict32/hatari.log` | `cdb8b55d5e424bc581ccd10b81321e35cc54679234f8233161e56f2007d74594` |
| `runs/strict16/hatari.log` | `e226702e79d100c95e682a1628e8d30101517088b198622125096c689c85ad12` |
| `runs/strict32/records.json` | `a12db9af7ba4d99ee1f4d2d357c64c7b2e64258fefb3db269fcdaea1b172a6de` |
| `runs/strict16/records.json` | `790bb2e111f725291b7cb5d57b419d5a8ed51dc6b3d656bac34038987c2a0f2d` |
| `runs/strict32/first-foot.ram` | `cdcc0207c0aa6aaeebcb4376210645a8836d857591771ce4760dbd6c932b309b` |
| `runs/strict16/first-foot.ram` | `7f3edbe29d44d40b29b6470d26ecacf916b14a19a652a345c6424c6934c469a7` |
| `runs/strict{32,16}/space-entry.ram` | `8f617dbab67ffd86b5db18d9091e33070b294111c19ed3385626276084e9657a` |
| `runs/strict{32,16}/residence-writer.ram` | `82fb0474acf5081a89a445ff84988cdf9bebae17da8db2b4ddee11f5bb1aea52` |
| `runs/strict32/landing-entry.ram` | `966810575986013ed9bee328c24b0fd922c3daacede44c7a5db0cf4c88eeadd1` |
| `runs/strict32/leave.ram` | `d6f51ae7496aab9c4a3c574fb02bba05a43c29afb726d5a3e28b950f85979e1f` |
| `runs/strict{32,16}.model.txt` | `5c332f628f82c210e615358ff928df8f4618c9399b9f137a69ddf49797b05154` |
| `runs/strict{32,16}.clock.txt` | `1ec6bada32b8244d6c61ad66ffdae3aaab81c77254968843f267a9293a45ad6d` |
| `runs/analysis.txt` | `ec069c63a06c98963ef048b86b1377f7f72515ac0383b4468dfc0720230b00c9` |
