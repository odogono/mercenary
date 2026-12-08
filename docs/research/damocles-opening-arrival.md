# Damocles opening Arrival: script070110, the replayed flight, and the hand-over

Working-Authority Evidence for [#1210](https://github.com/odogono/mercenary/issues/1210), part of
[#1206](https://github.com/odogono/mercenary/issues/1206), recovered 2026-12-08 on Hatari 2.6.1.
[ADR 0099](../adr/0099-keep-damocles-arrival-outside-save-state.md) keeps Damocles's recovered
Arrival outside Save state and requires that watching it and skipping it reach the same `02-47-28`
hand-over. This note records what the Arrival is on the ST, from the title screen to the moment the
player has control, and what state the hand-over carries. Authoritative Evidence remains bound to
the C64 Reference Build. This note records decoded ST facts only and does not translate the program
into a new model ([ADR 0002](../adr/0002-separate-rom-research-from-implementation.md)). RAM,
captures and screenshots stay ignored Restricted Material under `restricted/damocles-1210/`.

## What was found

1. **The "automatic pilot" is a recorded input stream.** New Game (`$051052`) sets the replay flag
   `$7A0C` to 1 and the replay pointer `$7A08` to `$06FD80`. The table there holds 4-byte
   `(frame, word)` records keyed on the frame counter `$7AE8`. A word with bit 15 set is a
   joystick byte, which the three craft-control passes copy into `$79C3` in place of the live
   joystick. Any other word is a scancode, which the key poll `$05544A` hands to the ordinary key
   dispatcher. The ship is flown, throttled, stopped and left by the same paths a player uses.
2. **`script070110` only talks.** Its 40 instructions are 15 inline messages, 8 indexed blank
   lines, 11 calls into 7 timed-wait subroutines, 5 writes to two bank words, and the jump-to-self
   at `$0703FC`. It reads no input, sets no flag in `$7BD8`, touches no counter or record, and
   does not move the ship. It reaches `$0703FC` at `02-47-45`, 17 seconds before the hand-over.
3. **The hand-over is the replay's own `L` at frame 1808.** The key dispatcher sends scancode `$26`
   to the leave path `$05449C`, which sets occupancy `$7AAE` to on foot. `$058F78` copies it to the
   walk flag `$7A8E` in the same frame, at **`02-47-28`** (`-10048`). The replay then presses
   keypad Enter at frame 1810. `$04D3D2` clears `$7A0C`, restores the palette and resets the
   draw-reach table `$915A`. Only from that point does live input reach the game.
4. **Nothing the player does before the replay ends changes the result.** The title starts New
   Game by itself, whether Space is pressed or not. While `$7A0C` is set, the dispatcher sends
   every live key except Return to the replay (`$0555CC`), and the craft passes ignore the live
   joystick. Nine cold boots, with Space at 0.5, 2, 3 or 4 host seconds or never, all started the script
   1,680–1,692 VBLs after the title checkpoint. The six that ran long enough all handed over at
   frame 1808 and `02-47-28`. Measured from the script's start, the last pair agree to the VBL. Across
   two pairs of runs, the whole 1 MiB of RAM at the leave, at the walk-flag copy and at the
   replay's release differs only in free stack below the live stack pointer.
5. **The hand-over pointer is word 1,052, not 1,041.** The noise pointer `$7E18` steps once a pass.
   Word 1,041 ([ADR 0054](../adr/0054-step-the-damocles-noise-pointer-on-foot-and-seed-it-where-the-arrival-leaves-it.md),
   `NEW_GAME_NOISE`) is where it stands when the ship comes to rest, at frame 1797–1798. The
   replay waits aboard ten more passes before `L`. The walk flag turns on with the pointer at word
   1,052 (`$077838`), and the replay releases control at word 1,054 (`$07783C`).

## Reproduce

| Item | Value |
| --- | --- |
| Working Authority | the pinned Damocles STX and TOS (`research/damocles-st/config`), `lab doctor` ok on almere |
| Probe | `research/damocles-st/scripts/arrival-sequence-probe.py`, tests in `tests/test_arrival_sequence.py` |
| Static decode | `damocleslab.script.decode_scripts` over the pinned first-world RAM `observe-first-world-20260818T101013Z-c5a32b7d/observed.ram` (SHA-256 `b019301e…a9c967`) |
| Evidence | `restricted/damocles-1210/` |

The probe cold-boots to the title checkpoint and then stops on every VBL. At each stop it saves
`$6000`–`$7F00`, the bank words `$070100`–`$070110` and the sound vectors `$04BF50`–`$04BF60`.
CPU breakpoints save all of RAM at the leave routine `$055BA6`, at the walk-flag copy
`$058F78` once `$7AAE` is 1, and at `$04D3EA` once the replay flag is clear. Mark breakpoints
log the VBL of New Game, the script start, the descent's end, the leave path and the replay's end.
Run it on almere:

```sh
scripts/remote-run.sh -- sh -c 'cd ../research/damocles-st && \
  python3 scripts/arrival-sequence-probe.py --count 9100 --no-space --screenshot-every 250 && \
  python3 scripts/arrival-sequence-probe.py --count 9100 --space-delay 3 --screenshot-every 0'
# copy the two run directories back, then:
research/damocles-st/.venv/bin/python research/damocles-st/scripts/arrival-sequence-probe.py \
  --compare research/damocles-st/work/<run A> research/damocles-st/work/<run B>
research/damocles-st/.venv/bin/python -m unittest discover -s research/damocles-st/tests
```

| Run in `restricted/damocles-1210/` | Space | New Game | Leave | Release |
| --- | --- | ---: | ---: | ---: |
| `arrival-sequence-nospace-9100-20261208T063100Z-211341a2` | none | sample 1,677 | 9,009 | 9,032 |
| `arrival-sequence-space3-9100-20261208T063114Z-dd297b5f` | 3 s | 1,674 | 9,006 | 9,029 |
| `arrival-sequence-space0.5-11000-20261208T062501Z-d108ba9a` | 0.5 s | — | walk flag at sample 9,010 | — |
| `arrival-sequence-nospace-11000-20261208T062515Z-e85bfe1c` | none | — | walk flag at sample 9,019 | — |

Sample numbers count VBLs from the title checkpoint, so they differ by a few VBLs between runs.
Measured from New Game, the two 9,100-VBL runs agree on every event to the VBL.
`compare-*.json` holds the two RAM diffs, and `arrival-montage.png` holds twelve frames of the
no-Space run. The 11,000-VBL pair predates the mark and release breakpoints.

## script070110

The decoder walks `$070110` with no undecodable address: 40 instructions, then the seven
timed-wait subroutines. The table below is the measured run of the stream, generated from the
no-Space run's per-VBL samples. The space3 run gives the same table to the VBL. Each row is one
resting point of the script PC `$781E`, so it names the instruction that has *just* run. A
message's row lasts as long as the message presents: the message opcodes raise the gate `$7BA0`,
and the dispatcher at `$05193E` returns at once until [the reveal](damocles-message-reveal.md)
lowers it. VBLs count from the script's first instruction.

| PC rests at | Just executed | From VBL | For VBLs | Clock |
| --- | --- | ---: | ---: | --- |
| `$070110` | New Game sets the PC (`$051168`) | 1 | 4 | 04-19-20 |
| `$070116` | `bank.write $0102 $0096` | 5 | 1 | 04-19-20 |
| `$070136` | message `GOOD MORNING` | 6 | 151 | 04-19-20 |
| `$070166` | message `ARRIVING CONSIDERABLY LATER THAN FORECAST` | 157 | 151 | 04-19-17 |
| `$072CD6` | entered `$072CD6` from the call | 308 | 1 | 04-19-14 |
| `$072CD8` | `reset.wait`; `if.wait $0032` spins here | 309 | 50 | 04-19-14 |
| `$072CDE` | the wait is over | 359 | 1 | 04-19-13 |
| `$07016A` | `return` from the wait | 360 | 1 | 04-19-13 |
| `$070170` | `bank.write $0100 $8000` | 361 | 1 | 04-19-13 |
| `$070196` | message `DISENGAGING NOVADRIVE` | 362 | 151 | 04-19-13 |
| `$072CE0` | entered `$072CE0` from the call | 513 | 1 | 04-19-10 |
| `$072CE2` | `reset.wait`; `if.wait $0064` spins here | 514 | 101 | 04-19-10 |
| `$072CE8` | the wait is over | 615 | 3 | 04-19-08 |
| `$07019A` | `return` from the wait | 618 | 3 | 04-19-08 |
| `$0701C2` | message `ENTERING THE GAMMA SYSTEM` | 621 | 152 | 04-19-08 |
| `$0701F2` | message `ON COURSE FOR GAMMA FIVE - THE PLANET ERIS` | 773 | 152 | 04-19-05 |
| `$0701F8` | `bank.write $0102 $0032` | 925 | 4 | 04-19-02 |
| `$0701FC` | blank line (`message.indexed $0032`) | 929 | 52 | 04-19-02 |
| `$070202` | `bank.write $0102 $0096` | 981 | 4 | 04-19-00 |
| `$070228` | message `ECLIPTIC PLANE LOCK ON` | 985 | 153 | 04-19-00 |
| `$07022C` | blank line (`message.indexed $0032`) | 1,138 | 151 | 03-34-57 |
| `$070254` | message `ENTERING ERIS ATMOSPHERE` | 1,289 | 151 | 03-02-52 |
| `$070258` | blank line (`message.indexed $0032`) | 1,440 | 152 | 02-49-40 |
| `$070284` | message `PROCEEDING UNDER AUTOMATIC PILOT` | 1,592 | 152 | 02-49-23 |
| `$072CF4` | entered `$072CF4` from the call | 1,744 | 4 | 02-49-20 |
| `$072CF6` | `reset.wait`; `if.wait $00C8` spins here | 1,748 | 204 | 02-49-20 |
| `$072CFC` | the wait is over | 1,952 | 5 | 02-49-16 |
| `$070288` | `return` from the wait | 1,957 | 5 | 02-49-16 |
| `$0702BC` | message `ARRIVING 1 MIN 20 SECONDS CAPITAL CITY SPACEPORT` | 1,962 | 151 | 02-49-16 |
| `$072CEA` | entered `$072CEA` from the call | 2,113 | 4 | 02-49-13 |
| `$072CEC` | `reset.wait`; `if.wait $0096` spins here | 2,117 | 152 | 02-49-13 |
| `$072CF2` | the wait is over | 2,269 | 4 | 02-49-10 |
| `$0702C0` | `return` from the wait | 2,273 | 4 | 02-49-10 |
| `$0702C4` | blank line (`message.indexed $0032`) | 2,277 | 155 | 02-49-09 |
| `$072D08` | entered `$072D08` from the call | 2,432 | 6 | 02-49-06 |
| `$072D0A` | `reset.wait`; `if.wait $01F4` spins here | 2,438 | 501 | 02-49-06 |
| `$072D10` | the wait is over | 2,939 | 4 | 02-48-56 |
| `$0702C8` | `return` from the wait | 2,943 | 4 | 02-48-56 |
| `$0702FA` | message `MESSAGE RECEIVED FROM STATE PRESIDENTS OFFICE:` | 2,947 | 154 | 02-48-56 |
| `$0702FE` | blank line (`message.indexed $0032`) | 3,101 | 153 | 02-48-53 |
| `$07032E` | message `ON ARRIVAL PLEASE PROCEED BY CAR PROVIDED` | 3,254 | 154 | 02-48-50 |
| `$070360` | message `THE KEY IS HELD FOR YOU IN SPACEPORT RECEPTION` | 3,408 | 153 | 02-48-47 |
| `$072CE0` | entered `$072CE0` from the call | 3,561 | 4 | 02-48-44 |
| `$072CE2` | `reset.wait`; `if.wait $0064` spins here | 3,565 | 101 | 02-48-44 |
| `$072CE8` | the wait is over | 3,666 | 8 | 02-48-42 |
| `$070364` | `return` from the wait | 3,674 | 8 | 02-48-42 |
| `$070368` | blank line (`message.indexed $0032`) | 3,682 | 152 | 02-48-41 |
| `$072D12` | entered `$072D12` from the call | 3,834 | 6 | 02-48-38 |
| `$072D14` | `reset.wait`; `if.wait $02EE` spins here | 3,840 | 752 | 02-48-38 |
| `$072D1A` | the wait is over | 4,592 | 3 | 02-48-23 |
| `$07036C` | `return` from the wait | 4,595 | 3 | 02-48-23 |
| `$070396` | message `CAPITAL CITY SPACEPORT AHEAD` | 4,598 | 153 | 02-48-23 |
| `$072CFE` | entered `$072CFE` from the call | 4,751 | 8 | 02-48-20 |
| `$072D00` | `reset.wait`; `if.wait $00FA` spins here | 4,759 | 252 | 02-48-20 |
| `$072D06` | the wait is over | 5,011 | 3 | 02-48-15 |
| `$07039A` | `return` from the wait | 5,014 | 3 | 02-48-15 |
| `$072CE0` | entered `$072CE0` from the call | 5,017 | 3 | 02-48-15 |
| `$072CE2` | `reset.wait`; `if.wait $0064` spins here | 5,020 | 103 | 02-48-15 |
| `$072CE8` | the wait is over | 5,123 | 5 | 02-48-13 |
| `$07039E` | `return` from the wait | 5,128 | 5 | 02-48-12 |
| `$0703A2` | blank line (`message.indexed $0032`) | 5,133 | 152 | 02-48-12 |
| `$072D08` | entered `$072D08` from the call | 5,285 | 5 | 02-48-09 |
| `$072D0A` | `reset.wait`; `if.wait $01F4` spins here | 5,290 | 506 | 02-48-09 |
| `$072D10` | the wait is over | 5,796 | 10 | 02-47-59 |
| `$0703A6` | `return` from the wait | 5,806 | 10 | 02-47-59 |
| `$0703CA` | message `LANDING COMPLETED` | 5,816 | 160 | 02-47-59 |
| `$072CEA` | entered `$072CEA` from the call | 5,976 | 10 | 02-47-55 |
| `$072CEC` | `reset.wait`; `if.wait $0096` spins here | 5,986 | 150 | 02-47-55 |
| `$072CF2` | the wait is over | 6,136 | 10 | 02-47-52 |
| `$0703CE` | `return` from the wait | 6,146 | 10 | 02-47-52 |
| `$0703F2` | message `YOU ARE DISEMBARKED` | 6,156 | 160 | 02-47-52 |
| `$0703F6` | blank line (`message.indexed $0032`) | 6,316 | 160 | 02-47-49 |
| `$0703FC` | `bank.write $0102 $00C8` | 6,476 | to the end | 02-47-45 |

The message texts are recorded with their padding in `payload/damocles/strings.json`; the table
trims it.

The seven subroutines at `$072CD6`–`$072D1A` share one shape: `reset.wait` clears `$7B9C`, then
`if.wait n` branches to itself until `$7B9C` reaches `n`, then `return`. `$7B9C` counts VBLs
([the reveal note](damocles-message-reveal.md#what-the-duration-divides-between)), so each wait is
`n` VBLs, 50, 100, 150, 200, 250, 500 or 750. The dispatcher runs once a pass, so every step
waits for the next pass. The waits measured 0 to 6 VBLs past `n`, and the messages 1 to 10 VBLs
past their 150 frames. The steps between take up to 10 VBLs once the craft is on Eris, where a
pass takes longer. Messages are the same: 150 frames each, or
50 for the one blank line at `$0701F8`, plus up to a pass.

**The two bank words.** `$070102` is the message duration every script message reads
([the reveal note](damocles-message-reveal.md#who-raises-the-gate)). The Arrival runs at 150
frames instead of the resident 200, and restores 200 before parking. `$070100` takes `$8000` at
`$07016A` and keeps it until the leave path clears it at `$055BBC`. Its other writers are New Game
(`$051160`, 0), the launch and occupancy routines at `$055974` and `$055A3C` (0), and the Save
load (`$0552DA`), and the Save (`$055402`) copies it. No absolute-address reader exists in the
image. The script opcodes that read bank words (`$18`) add `$070000` at `$051BFE`/`$051C12`, and
no reachable `if.bank.word` names `$0100`. What reads the `$8000`, if anything, is unresolved.

**The idle loop.** From `$0703FC` the PC never moves again in any run. `$781E` holds `$000703FC`
through the hand-over and into play, as [the ISA note](damocles-script-isa.md#live-script-program-counter)
found in every on-foot capture.

## The sequence

All times come from the no-Space 9,100-VBL run. Frames are the counter `$7AE8`, which the replay is keyed on.
VBLs count from the title checkpoint.

| VBL | Frame | Clock | What happens | Evidence |
| ---: | ---: | --- | --- | --- |
| 778–780 | — | `-15560` installed | ~2 KB of the Save region is rewritten in three VBLs. The clock reads `-15560`, `$7A8E`/`$7AAE` read 2 (space), and `$7A08` reads `$06FD80`. The writer is not identified. | window diff |
| 940–1,107 | — | — | the script bank's words at `$070100` change four times and settle at `0`/`$0096` | bank window |
| 1,663–1,674 | — | 04-19-20 | the channel C vector holds `$051E86`, an `rts`: silence | sound window |
| 1,677 | 1 | 04-19-20 | **New Game** `$051052`: replay on, pointer `$06FD80`, clock `-15560`, noise pointer word 0, script PC `$070110` (`$051168`, 5 VBLs later) | marks |
| 1,677–2,284 | 1–601 | 04-19-20 → 04-19-08 | **the descent**: streaks, one frame a VBL, the clock at its ordinary rate ([the noise note](damocles-noise-draws.md#the-descents-streaks-0514760516ca)) | marks, `$7AE8` |
| 2,284 | 601 | 04-19-08 | `jmp $5942E`: the main loop begins, in space (`$7AAE` = 2) | mark `$051220` |
| 2,680–3,190 | 704–822 | 04-19-00 → 02-49-25 | **the sweep**: `$7876` jumps to `$7FFF` and decays to 251. The clock gains γ seconds per 50 VBLs ([the panel note](damocles-panel-aboard.md#the-impact-clock)), `-15540` to `-10165` in 510 VBLs | `$7876`, `$793C` |
| 3,189 | 822 | 02-49-25 | **Body Landing on Eris**: `$7AAE` and `$7A8E` go from 2 to 0 (aboard), and the Body `$7AA8` from `$FFFF` to `$2C` (Eris) | `$7AA8` |
| 3,971 | 1,008 | — | first throttle key (scancode `$0B`, digit `0`): `$7BAC` from `$E` to `$D` | `$7BAC` |
| 4,648–6,250 | 1,136–1,427 | 02-48-56 → | low flight over Eris: eye Y from about 13,000 down to 2,600, up to 8,300 and down again. The ground class `$7A38` changes under the craft | `$7A96`, `$7A38` |
| 8,668 | 1,770 | 02-47-35 | **touchdown**: ground contact `$7ACA` = `$3F`, eye Y = 63 | `$7ACA` |
| 8,875 | 1,793 | 02-47-31 | Space (scancode `$39`) at frames 1793, 1798 and 1799: `$7BAC` = `$FF00` | `$7BAC` |
| ~8,910 | 1,797–1,798 | 02-47-30 | **rest**: the eye stops on the runway at X 4,681,905, Z 8,940,589. Noise word 1,041 | `$7A92`–`$7A9A` |
| 9,009–9,011 | 1,808 | 02-47-28 | **`L`** (`$26`): leave path, `$7AAE` = 1 and `$070100` = 0. The walk flag `$7A8E` = 1 the same frame. Noise word 1,052 | mark `$0544D2`, RAM |
| 9,032 | 1,810 | 02-47-28 | keypad Enter (`$72`): `$7A0C` = 0, `$915A` from `03030303` to `00010203`, palette from `$7C1C`. Then Open, with nothing carried (the panel reads `EMPTY`). **Live input from here** | mark `$04D3D8`, RAM |

The end-of-table record is `(2223, $8000)`, which the replay never reaches.

### The replay table

The ship is flown by 155 records from `$06FD80` to `$06FFE8`, closed by the end record at `$06FFEC`. The joystick records (`$80xx`) use
bits 1, 2, 4 and 8 of the low byte for the four directions. They start at frame 825, three frames
after the Body Landing, and end at frame 1760. The key records are:

| Frame | Scancode | Key | Effect seen |
| ---: | --- | --- | --- |
| 1,008 | `$0B` | `0` | throttle `$7BAC` `$E` → `$D` |
| 1,119 | `$09` | `8` | → `$B` |
| 1,165 | `$08` | `7` | → `$A` |
| 1,533 | `$06` | `5` | → `$8` |
| 1,654 | `$05` | `4` | → `$7` |
| 1,680 | `$04` | `3` | → `$6` |
| 1,793, 1,798, 1,799 | `$39` | Space | → `$FF00` |
| 1,808 | `$26` | `L` | leave: the hand-over |
| 1,810 | `$72` | keypad Enter | ends the replay |

The digits are the scancode-indexed throttle ([the arrival routes note](damocles-arrival-routes.md#the-throttle-is-7bac-from-a-scancode-indexed-table)).
The space-flight half of the Arrival, from the main loop's start to the Body Landing, has no
records. New Game writes the throttle `$7BAC` as `$0010`. It becomes `$E` during the sweep (the
writer was not identified), and the course comes from New Game's writes and the space pass.

### What the replay locks out

Read from the code; only the Space and no-Space cases were run.

- **Keys.** `$0555B8` handles Return (`$1C`) first. It sets the pause `$7A26` and waits at
  `$0554BC` for another key. Every other key falls to `$0555CC`, which goes back to the replay
  while `$7A0C` is set. So live keys are dropped, and pause is the one key that still works.
- **Joystick.** `$057F4C`, `$0587DC` and `$058D02` each load the live `$79C2` and then, while
  `$7A0C` is set, replace it with `$79C3`, the replay's latched byte.
- **Native messages.** `$054848`, the system-string helper, returns at once while `$7A0C` is set.

### Panel and audio

The montage shows the panel during the whole sequence. The message row sits above the panel. The
NAVIGATION cell names the nearest Body: `DAMOCLES` in the first messages, then `SAPPHIRE`,
`LOGOS`, `METIS` and `ERIS` across the sweep. The cell beside it reads `016-283` and `07-08` on
the runway. The inventory reads `EMPTY`. The altitude window reads `000000` at the release frame.

Hatari runs with sound off, so no audio was recorded. The vectors and the code show where
sound comes from:

- **Channel A** gets [the reveal's](damocles-message-reveal.md) per-character tone for each of the
  15 messages and 8 blank lines.
- **Channels B and C** get the descent drone. New Game calls `$051274` at `$051198`, and the
  descent loop calls `$051340` every frame
  ([the sound note](damocles-sound-programmes.md#decision)).
- **The channel C vector** `$04BF58` holds the idle engine `$04C250` from frame 1 to the end. It
  drops to `$04C220` for one VBL at frames 601 and 703.
- **The channel B vector** `$04BF54` holds `$051E86` throughout. No programme is armed on
  channel B, so there is no splash, blast or bump.

## The Skip invariant

[ADR 0099](../adr/0099-keep-damocles-arrival-outside-save-state.md) asks whether watching and
skipping can produce the same New Game Save Snapshot.

**On the ST, the hand-over state is a constant.** It does not depend on the title wait or on input.
New Game always starts in the same place in the replay. The replay is keyed on frames, and each
frame's work depends only on state the replay itself set up. The two diffs in
`restricted/damocles-1210/compare-*.json` find no difference anywhere outside free stack.

| Image | Bytes differing | Range | Stack pointer A7 |
| --- | ---: | --- | --- |
| leave `$055BA6` | 53 | `$07FF0E`–`$07FF81` | `$07FFBA` |
| walk-flag copy `$058F78` | 34 | `$07FF0E`–`$07FFA1` | `$07FFFA` |
| release `$04D3EA` | 40 | `$07FF0E`–`$07FFE9` | `$07FFFA` |

Every differing byte lies below A7, which is the same in both runs. That memory is free, and a
push writes it before anything reads it. The diff therefore says that both runs hand over the
same state. The registers printed at each breakpoint match across runs too.

**What the hand-over carries that a port start must match.** Comparing RAM just before New Game
(sample 1,676) with the release image shows 439 changed bytes in the Save region. Most of them are
the working state of a craft that has flown and landed. The fields a port's start snapshot reads,
or that a Skip has to set, are these:

| State | At the walk flag (frame 1808) | At release (frame 1810) | Port today |
| --- | --- | --- | --- |
| Impact Clock `$793C` | `-10048`, `02-47-28` | the same | `02-47-28` |
| Body, occupancy, walk | Eris `$2C`, `$7AAE`/`$7AB0` = `1`/`$FFFF`, `$7A8E` = 1 | the same | on foot on Eris |
| Eye | X 4,681,905, Y 63, Z 8,940,589 on the runway, `016-283` | the same | the start pose |
| Rotation accumulators `$62EA`… | zeroed by New Game; Eris starts turning after the hand-over ([start turn](damocles-day-night-terminator.md#the-start-turn)) | the same | the reset's zero |
| Noise pointer `$7E18` | word 1,052 (`$077838`) | word 1,054 (`$07783C`) | **1,041** (ADR 0054) |
| Frame counter `$7AE8` | 1,808 | 1,810 | not modelled |
| Script PC `$781E` | `$0703FC` | the same | idle |
| Message duration `$070102` | `$00C8` | the same | 200 |
| Bank word `$070100` | 0 (the leave path clears the script's `$8000`) | 0 | — |
| Flags `$7BD8`, counter `$7BD2`, records `$7482` | unchanged since New Game | unchanged | — |
| Last key `$7B60`/`$7B61` | `$26` (`L`) | `$72` (keypad Enter) | — |
| Draw-reach table `$915A` | `03030303`, held by the replay | `00010203` | the canonical table |
| Replay `$7A0C`/`$7A08` | 1 / `$06FFE8` | 0 / `$06FFEC` | — |

Two of these matter for the port.

- **The noise pointer.** ADR 0054 seeds New Game at word 1,041, where the ship comes to rest. The
  ST hands control to the player at word 1,052 when the walk flag turns, or 1,054 when the replay
  lets go. ADR 0054 already counted the passes after rest as the player's own choice. But in the
  Arrival those passes belong to the replay, ten of them before `L` and two more before Enter. The
  port follows the ST only if it starts at 1,054, the first word a player's own pass can draw.
  That is a recommendation, not a decision of this note.
- **The last key `$7B61`.** It is `$72` when control is released. An empty mailbox does not clear
  it ([the first-offer note](damocles-first-offer.md)). A script `if.key $72` would therefore match
  until a key arrives. No script reachable from the hand-over was checked for one.

## Named gaps

- **The start-state writer at VBLs 778–780.** About 2 KB of the Save region, including the
  `-15560` clock that [#368](damocles-script-motion-time.md) saw land at 1400 + 780, is installed
  before the bank loads and before `$051052`. The routine is not identified. New Game later writes
  the same clock, so the hand-over does not depend on it.
- **The `$072CC8` PC.** For 9 VBLs before New Game, `$781E` reads `$072CC8`, the body of the
  `bank.write $0102 $00C8` near the bank's end. Who set it is unresolved. It is overwritten by
  `$051168` before any script instruction runs.
- **What reads `$070100 = $8000`.** No reader was found (see above).
- **Space on the title.** New Game started about 1,675 VBLs after the checkpoint whether Space was
  pressed or not. No run pressed it early enough to prove that the title reads it at all.
  `$05100A`, the key wait beside New Game, was never hit after the checkpoint.
- **Pause during the replay.** Return should pause and resume without changing the frame-keyed
  outcome. That is read from the code and was not run.
- **Audio.** Sound was off. The cues above come from the driver vectors and static reading, not
  recordings.
- **The space half's course.** The space pass flies from New Game's writes with no joystick
  records. How it aims at Eris was not decoded; see [space flight](damocles-space-flight.md).

## Confirmed, derived and unresolved

**Confirmed by probe and disassembly:** the 40-instruction decode and its timing. The replay table,
its consumers and its end. The hand-over through `L` at frame 1808 and `02-47-28`, and release
through keypad Enter at frame 1810. The sweep, the Body Landing, touchdown and rest. The
noise-pointer words at rest, at the walk flag and at release. The RAM equality outside free stack
across runs with and without Space.

**Derived from instructions only:** that Return pauses during the replay and other keys are dropped,
that live joystick input is replaced, and the audio cues.

**Unresolved:** the named gaps above.
