"""Drive a played route through the original under Hatari, keyed by game frame.

Promoted from the #1065 probe (`restricted/mercenary-iii-1065/probe/`), which flew
the manual Body Landing on ERIS; #1084 reused it for VESTA.

Two Hatari behaviours shape it:

- **Key inputs by game frame, never by VBL.** Hatari seeds the IKBD clock from the
  host, so the 200 Hz timer and the game's frame boundaries drift against VBLs from
  run to run, and a mailbox write at a fixed VBL can be read a frame early or late.
  Every in-game input is written at the main-loop top `$5A41A` of a numbered game
  frame (`$7180`), before that frame reads it. Only the boot's Enter is VBL-timed,
  before the frame counter runs.
- **`statesave` also writes the live breakpoints** to `<memstate>.debug`, and a
  restore re-arms them. `segment` deletes that file after saving, and a continuation
  arms its own first breakpoint there.

Only the key mailbox `$56726` and the stick copy `$7056` are ever written, as in
`m3lab.boot`, so every run is an open-loop replay of ordinary inputs. `Planner`
closes the loop between runs: each probe replays the whole input list from a cold
boot, reads the loop-top track, and fixes the frame at which the next input ends.

    from m3lab.route import Planner
    p = Planner('eris', root=Path('restricted/mercenary-iii-<issue>/runs'))
    p.press(0x72)                                  # Enter, at the cursor frame
    p.hold(0x01, lambda s: s['contact'] == 0)      # stick up until airborne
    p.save('eris-airborne')                        # resume later with Planner.load

`frames.run` with `pc_captures` saves RAM the first time a PC executes, for
read-only observation of a routine.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Callable, Iterable

from m3lab import boot

KEY, STICK = boot.KEY_MAILBOX, boot.STICK_COPY
TOP = 0x5A41A  # main-loop top
FRAME = 0x7180  # game frame counter, word
# Windows the loop-top breakpoint dumps: the held byte, Body Rotation and the pose block.
DUMPS = [(0x66F2, 0x66F4), (0x5786, 0x578A), (0x6FA8, 0x7260)]

State = dict
Input = Iterable  # [frame or vbl, 'key' | 'stick', value]


def hatari_args(pins: dict, config: Path, script: Path, memstate: Path | None = None) -> list[str]:
    """The pinned machine of `m3lab.boot.run`, optionally restoring a memstate."""
    args = [str(pins['hatari']), '--configfile', str(config), '--tos', str(pins['tos']),
            '--machine', 'st', '--memsize', '1', '--cpulevel', '0', '--cpuclock', '8',
            '--compatible', 'true', '--cpu-exact', 'true', '--addr24', 'true',
            '--fpu', 'none', '--blitter', 'false', '--monitor', 'rgb',
            '--video-timing', 'ws3', '--timer-d', 'false', '--fast-boot', 'false',
            '--fastfdc', 'false', '--disk-a', str(pins['disk']), '--disk-b', 'none',
            '--drive-b', 'false', '--protect-floppy', 'on', '--sound', 'off',
            '--statusbar', 'false', '--drive-led', 'false', '--crop', 'true',
            '--screenshot-format', 'png', '--fast-forward', 'true',
            '--confirm-quit', 'false', '--alert-level', 'fatal', '--log-level', 'warn']
    if memstate:
        args += ['--memstate', str(memstate)]
    return args + ['--parse', str(script)]


def _pins() -> dict:
    """`boot.pinned_inputs`, accepting `M3_HATARI_SHA256` for an unpinned build (see the README)."""
    if digest := os.environ.get('M3_HATARI_SHA256'):
        boot.BASELINE['emulator'] = {**boot.BASELINE['emulator'], 'sha256': digest}
    return boot.pinned_inputs()


def _clear_end(out: Path) -> None:
    """Remove a previous run's final capture, so `end.ram` can only come from this run."""
    for name in ('end.ram', 'end.png'):
        (out / name).unlink(missing_ok=True)


def _hatari(args: list[str], out: Path, timeout: int) -> None:
    (out / 'command.json').write_text(json.dumps(args, indent=1) + '\n')
    with (out / 'hatari.log').open('w') as log:
        subprocess.run(args, stdout=log, stderr=log, check=True, timeout=timeout,
                       stdin=subprocess.DEVNULL,
                       env={**os.environ, 'SDL_VIDEODRIVER': 'dummy', 'SDL_AUDIODRIVER': 'dummy'})


def _write(kind: str, value: int) -> str:
    return f'w ${KEY if kind == "key" else STICK:x} ${value:02x}'


def state(ram: bytes) -> State:
    """The pose, selection and flight words a route steers by, from a whole RAM image."""
    def w(a): return int.from_bytes(ram[a:a + 2], 'big')
    def l(a): return int.from_bytes(ram[a:a + 4], 'big')
    def sl(a): return int.from_bytes(ram[a:a + 4], 'big', signed=True)
    return {
        'eye': [sl(0x7146), sl(0x714A), sl(0x714E)], 'body': w(0x715A), 'bodyLong': l(0x715A),
        'heading': w(0x7136), 'craftYaw': w(0x7156), 'pitch': w(0x7154), 'roll': w(0x7152),
        'selector': w(0x7142), 'selector2': w(0x7122), 'contact': w(0x715E),
        'throttle': l(0x7248), 'speed': l(0x700A), 'turn': l(0x7000),
        'group': w(0x6FDE), 'cell': w(0x71F4), 'region': w(0x7194), 'frame': w(FRAME),
        'stick': ram[STICK], 'key': w(KEY), 'held181': ram[0x66F2],
        'system': [sl(0x702A), sl(0x702E), sl(0x7032)], 'bodySel': w(0x715C),
        'nearest': l(0x6FB6), 'range': l(0x6FAE), 'hold': w(0x71A2), 'arrival': w(0x70BE),
        'playback': w(0x70A2), 'slot': w(0x7144),
    }


def parse_tops(log: Path) -> dict[int, State]:
    """The loop-top dumps a persistent `top.ini` breakpoint printed: {vbl: state}."""
    track: dict[int, bytearray] = {}
    cur: bytearray | None = None
    vbl = None
    for line in log.read_text(errors='replace').splitlines():
        if m := re.match(r'^= .*\$([0-9a-f]+) \(hex\)', line):
            if cur is not None and vbl is not None:
                track[vbl] = cur
            vbl, cur = int(m.group(1), 16), bytearray(0x8000)
            continue
        if cur is not None and (m := re.match(r'^([0-9A-F]{8}): ((?:[0-9a-f]{2} )+)', line)):
            at = int(m.group(1), 16)
            data = bytes.fromhex(m.group(2).replace(' ', ''))
            if at + len(data) <= 0x8000:
                cur[at:at + len(data)] = data
    if cur is not None and vbl is not None:
        track[vbl] = cur
    out = {}
    for v, buf in track.items():
        s = state(bytes(buf) + bytes(0x100000 - 0x8000))
        s.pop('key')
        s['rotation'] = int.from_bytes(buf[0x5786:0x578A], 'big')
        out[v] = s
    return out


def run(out: Path, spec: dict, end_frame: int, track_from: int | None = None,
        full_frames: Iterable[int] = (), pc_captures: Iterable[tuple[int, str]] = (),
        arm_frame: int | None = None, timeout: int = 3600,
        frame_commands: Iterable[tuple[int, list[str]]] = ()) -> dict:
    """Cold-boot and replay `spec` to `end_frame`.

    spec: {'boot': [[vbl, kind, value]], 'inputs': [[frame, kind, value]]}.
    track_from: dump the pose at every loop top from that frame into the track.
    full_frames: save f<N>.ram and f<N>.png at those frames.
    pc_captures: [(pc, name)], armed at arm_frame; each saves name.ram the first time
    its PC executes.
    frame_commands: [(frame, debugger lines)] run at that frame's loop top, after its
    inputs and full-frame saves; probes use them for writes and breakpoints (#1291).
    Returns {'end': state at end_frame, 'track': {frame: state}}.
    """
    pins = _pins()
    out.mkdir(parents=True, exist_ok=True)
    _clear_end(out)
    vsteps: dict[int, list[str]] = {}
    for vbl, kind, value in spec.get('boot', []):
        vsteps.setdefault(vbl, []).append(_write(kind, value))
    fsteps: dict[int, list[str]] = {}
    for frame, kind, value in spec.get('inputs', []):
        fsteps.setdefault(frame, []).append(_write(kind, value))
    for f in full_frames:
        fsteps.setdefault(f, []).extend([f'savebin {out}/f{f}.ram 0 $100000', f'screenshot {out}/f{f}.png'])
    for f, lines in frame_commands:
        fsteps.setdefault(f, []).extend(lines)
    for pc, name in pc_captures:
        (out / f'{name}.ini').write_text(f'r\nsavebin {out}/{name}.ram 0 $100000\n')
        fsteps.setdefault(arm_frame if arm_frame is not None else 0, []).append(
            f'b pc = ${pc:x} :trace :once :file {out}/{name}.ini')
    if track_from is not None:
        (out / 'top.ini').write_text('\n'.join(['e VBL'] + [f'm ${a:x}-${b:x}' for a, b in DUMPS]) + '\n')
        fsteps.setdefault(track_from, []).append(f'b pc = ${TOP:x} :trace :quiet :file {out}/top.ini')
    fsteps.setdefault(end_frame, []).extend([f'savebin {out}/end.ram 0 $100000',
                                            f'screenshot {out}/end.png', 'quit'])
    if max(fsteps) != end_frame:
        raise SystemExit('frame steps beyond the end')

    def vbp(vbl: int, name: str) -> str:
        return f'b VBL = {vbl} :trace :once :quiet :file {out}/{name}.ini'

    def fbp(frame: int, name: str) -> str:
        return f'b pc = ${TOP:x} && (${FRAME:x}).w = {frame} :trace :once :quiet :file {out}/{name}.ini'

    chain = [('v', v, vsteps[v]) for v in sorted(vsteps)] + [('f', f, fsteps[f]) for f in sorted(fsteps)]
    for i, (_, _, lines) in enumerate(chain):
        if i + 1 < len(chain):
            kind, at, _ = chain[i + 1]
            lines = lines + [vbp(at, f's{i + 1}') if kind == 'v' else fbp(at, f's{i + 1}')]
        (out / f's{i}.ini').write_text('\n'.join(lines) + '\n')
    kind, at, _ = chain[0]
    script = out / 'boot.ini'
    script.write_text((vbp(at, 's0') if kind == 'v' else fbp(at, 's0')) + '\nc\n')
    config = out / 'empty.cfg'
    config.write_text('')
    (out / 'route.json').write_text(json.dumps({**spec, 'endFrame': end_frame,
                                                'hatariSha256': boot.BASELINE['emulator']['sha256']}) + '\n')
    _hatari(hatari_args(pins, config, script), out, timeout)
    if not (out / 'end.ram').exists():
        raise SystemExit(f'{out}: no end.ram; see hatari.log')
    track = {}
    if track_from is not None:
        for v, s in parse_tops(out / 'hatari.log').items():
            track[s['frame']] = {**s, 'vbl': v}
    return {'end': state((out / 'end.ram').read_bytes()), 'track': track}


def segment(out: Path, end: int, inputs: Iterable[Input] = (), memstate: Path | None = None,
            captures: Iterable[int] = (), timeout: int = 1800) -> Path:
    """Run to VBL `end` from a cold boot or a memstate, saving end.ram/png/sav.

    VBL-keyed, so only for spans with no in-game input (see the module note); a
    continuation from `end.sav` saves re-booting a long route.
    """
    pins = _pins()
    out.mkdir(parents=True, exist_ok=True)
    _clear_end(out)
    steps: dict[int, list[str]] = {}
    for vbl, kind, value in inputs:
        steps.setdefault(vbl, []).append(_write(kind, value))
    for vbl in captures:
        steps.setdefault(vbl, []).extend([f'savebin {out}/v{vbl}.ram 0 $100000', f'screenshot {out}/v{vbl}.png'])
    steps.setdefault(end, []).extend([f'savebin {out}/end.ram 0 $100000', f'screenshot {out}/end.png',
                                      f'statesave {out}/end.sav'])
    ordered = sorted(steps)
    if ordered[-1] != end:
        raise SystemExit('steps beyond end')

    def bp(vbl: int, name: str) -> str:
        return f'b VBL = {vbl} :trace :once :quiet :file {out}/{name}.ini'

    for i, vbl in enumerate(ordered):
        tail = [bp(ordered[i + 1], f'step-{i + 1}')] if i + 1 < len(ordered) else ['quit']
        (out / f'step-{i}.ini').write_text('\n'.join(steps[vbl] + tail) + '\n')
    script = out / 'boot.ini'
    script.write_text(bp(ordered[0], 'step-0') + '\nc\n')
    config = out / 'empty.cfg'
    config.write_text('')
    if memstate:
        # Restoring drops the breakpoints armed before it and reads `<memstate>.debug`.
        start = out / 'start.sav'
        start.write_bytes(Path(memstate).read_bytes())
        (out / 'start.sav.debug').write_text(bp(ordered[0], 'step-0') + '\n')
        memstate = start
    _hatari(hatari_args(pins, config, script, memstate), out, timeout)
    (out / 'end.sav.debug').unlink(missing_ok=True)
    if not (out / 'end.ram').exists():
        raise SystemExit(f'{out}: no end.ram; see hatari.log')
    return out


BOOT = [[5204, 'key', 0x72]]  # Enter at the title, before the frame counter runs


def heading_error(a: int, b: int) -> int:
    """Signed difference of two 1024-step headings."""
    return (a - b + 512) % 1024 - 512


class Planner:
    """Closed-loop route planning by cold-boot replay; each probe is a fresh run."""

    def __init__(self, name: str, root: Path, inputs: Iterable[Input] = (), cursor: int = 60,
                 boot_inputs: list = BOOT):
        self.name, self.root, self.boot = name, Path(root), boot_inputs
        self.inputs, self.cursor = [list(i) for i in inputs], cursor
        self.n, self.last = 0, None

    def spec(self, extra: Iterable[Input] = ()) -> dict:
        return {'boot': self.boot,
                'inputs': sorted(self.inputs + [list(e) for e in extra], key=lambda i: i[0])}

    def probe(self, extra: Iterable[Input], span: int, track_from: int | None = None) -> dict[int, State]:
        self.n += 1
        out = self.root / f'{self.name}-{self.n:03d}'
        shutil.rmtree(out, ignore_errors=True)
        r = run(out, self.spec(extra), self.cursor + span,
                self.cursor if track_from is None else track_from)
        return r['track']

    def note(self, label: str, f: int, s: State) -> None:
        print(f'{label}: frame {f} vbl {s["vbl"]} eye {s["eye"]} sys {s["system"]} yaw {s["craftYaw"]} '
              f'head {s["heading"]} sel {s["selector"]} body {s["bodySel"]} contact {s["contact"]} '
              f'held {s["held181"]:#x} region {s["region"]}', flush=True)

    def press(self, code: int, settle: int = 3) -> None:
        self.inputs.append([self.cursor, 'key', code])
        self.cursor += settle

    def _until(self, extra, span: int, start: int, until: Callable[[State], bool], label: str) -> State:
        track = self.probe(extra, span)
        for f in sorted(track):
            if f >= start and until(track[f]):
                self.cursor, self.last = f, track[f]
                self.note(label, f, track[f])
                return track[f]
        raise SystemExit(f'{label}: not reached; last {json.dumps(track[max(track)]) if track else None}')

    def hold(self, stick: int, until: Callable[[State], bool], span: int = 400, label: str = '') -> State:
        """Hold the stick from the cursor until `until` holds, then release it there."""
        start = self.cursor
        s = self._until([[start, 'stick', stick]], span, start + 1, until, label or f'hold {stick}')
        self.inputs += [[start, 'stick', stick], [self.cursor, 'stick', 0]]
        return s

    def wait(self, until: Callable[[State], bool], span: int = 400, label: str = 'wait') -> State:
        return self._until([], span, self.cursor, until, label)

    def turn_to(self, target: int, stick: int, label: str = '') -> State:
        return self.hold(stick, lambda s: abs(heading_error(s['heading'] & 1023, target)) <= 8,
                         span=200, label=label or f'turn->{target}')

    def save(self, name: str) -> None:
        (self.root / f'{name}.json').write_text(json.dumps(
            {'boot': self.boot, 'inputs': self.inputs, 'cursor': self.cursor}) + '\n')

    @classmethod
    def load(cls, name: str, root: Path, new_name: str) -> 'Planner':
        d = json.loads((Path(root) / f'{name}.json').read_text())
        return cls(new_name, root, d['inputs'], d['cursor'], d['boot'])
