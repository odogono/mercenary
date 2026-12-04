r"""#1172: live Hatari probes for Mercenary III's Timed Detonator, DION NORTH mine-site
destruction, Bil's hostile pursuit after the 2nd mine site, and the Blow it up ending.

Run on almere via `scripts/remote-run.sh` (never locally):
  scripts/remote-run.sh -- bash -c '
    M3_HATARI=/opt/homebrew/bin/hatari \
    M3_HATARI_SHA256=$(shasum -a 256 /opt/homebrew/bin/hatari | awk "{print \$1}") \
    M3_ROM_ROOT=../roms \
    PYTHONPATH=../research/mercenary-iii-st \
    python3 ../research/mercenary-iii-st/scripts/endgame-probe.py all
  '

Captures are written under `restricted/mercenary-iii-1172/runs/` (gitignored).
"""
from __future__ import annotations

import json
import os
import struct
import sys
from pathlib import Path

from m3lab import boot
from m3lab.boot import Plan, run
from m3lab.scene import ENTER, LOOP_CALL, poke, pose_pokes

if os.environ.get('M3_HATARI_SHA256'):
    boot.BASELINE['emulator'] = {
        **boot.BASELINE['emulator'],
        'sha256': os.environ['M3_HATARI_SHA256'],
    }

REPO = Path(__file__).resolve().parents[3]
RUNS = REPO / 'restricted' / 'mercenary-iii-1172' / 'runs'

# Atari ST scancodes
OPEN = 0x72        # Keypad Enter
DROP = 0x50        # Down arrow
ROTATE_R = 0x4D    # Right arrow
KP_PLUS = 0x4E     # Keypad +
KP_MINUS = 0x4A    # Keypad -
KP_STAR = 0x66     # Keypad *
KP_4 = 0x6A        # Keypad 4 (charge 4)
ESCAPE = 0x01      # Escape (leave planet for space)

DION = 16
# DION NORTH (group 27) mine-site cell origins (world 32-bit X, Z):
#   27:34 (No 1, scale -3,-3, extent z in [-1350,-150]): start at originZ - 80, step +Z 12 VBLs -> gap ~150 < 256
#   27:53 (No 2, scale +3,+3, extent z in [+150,+1350]): start at originZ + 80, step -Z 12 VBLs -> gap ~150 < 256
#   27:26 (No 6, scale -3,-3, extent z in [-1350,-150]): start at originZ - 80, step +Z 12 VBLs -> gap ~150 < 256
SITE1_XZ = (3320 * 65536 + 32768, 1381 * 65536 + 32018 - 80)  # 27:34
SITE2_XZ = (3319 * 65536 + 32768, 1383 * 65536 + 33518 + 80)  # 27:53
SITE6_XZ = (3322 * 65536 + 32768, 1380 * 65536 + 32018 - 80)  # 27:26


def idle_script_pokes(flags32: int = 0x00002000) -> list[str]:
    """Silence the opening prison script so our probes start with a clean idle VM and message bar.
    Bit 13 ($0D = $2000) keeps normal display/input active; bit 6 ($06 = $40) is cleared."""
    return [
        poke(0x6EDA, 0x6FF54, 4),   # scripts.IDLE
        poke(0x6EE0, 0, 2),
        poke(0x723A, 0, 2),         # clear sysmsg lock
        poke(0x7270, flags32 | (1 << 13), 4),
    ]


def carry_pokes(slots: list[int]) -> list[str]:
    """Place `slots` into the carried stack ($563C/$563E) and mark each carried."""
    cmds = [poke(0x563C, len(slots), 2)]
    for i, s in enumerate(slots):
        cmds.append(poke(0x563E + i, s, 1))
        cmds.append(poke(0x641E + s * 4, 0x85, 1))
        cmds.append(poke(0x681C + s * 4, 0x78000000, 4))
    return cmds


def damage_pokes(destroyed_cells: list[int], remaining: int) -> list[str]:
    """Seed `$57DA` damage table (after opening entry 0 = 08:32) and `$6E90` counter."""
    cmds: list[str] = []
    for idx, cell in enumerate(destroyed_cells, start=1):
        addr = 0x57DA + idx * 6
        cmds.append(poke(addr, (0x1B << 8) | cell, 2))
        cmds.append(poke(addr + 2, 0, 4))
    cmds.append(poke(0x6E90, remaining, 2))
    return cmds


def read_summary(ram_path: Path) -> dict:
    """Read key detonator, damage, encounter, and endgame fields from a RAM capture."""
    data = ram_path.read_bytes()
    u8 = lambda a: data[a]
    u16 = lambda a: struct.unpack_from('>H', data, a)[0]
    u32 = lambda a: struct.unpack_from('>I', data, a)[0]

    damage = []
    for i in range(9):
        a = 0x57DA + i * 6
        grp, cell = u8(a), u8(a + 1)
        if grp != 0:
            damage.append({'index': i, 'group': grp, 'cell': f'${cell:02X}', 'word2': f'${u16(a + 2):04X}'})

    a0_model = u32(0x4BD10)
    model_slots = {
        s: f'${u16(a0_model + s * 2):04X}'
        for s in (56, 57, 58, 75, 76, 77, 80, 97, 218)
    }

    # Current message line buffer ($52A8A..$52AB8 in M3 text renderer or $52A60? Read $52A60..$52AD0 ascii)
    # Better: also read $6FF48, $6E86, $6E88, $6E8D, $6E62, $6E90, $7270, $70F8
    actors = {}
    for slot in (56, 57, 58, 59):
        off = slot * 4
        actors[slot] = {
            'life': u16(0x5492 + off),
            'body': u8(0x681C + off),
        }
    shots = {}
    for slot in (53, 54, 55):
        off = slot * 4
        shots[slot] = {
            'life': u16(0x5492 + off),
            'body': u8(0x681C + off),
        }

    # Check workspace cells for the 6 mine sites on group 27 ($4CF0 + cell*4)
    group = u16(0x6FDE)
    mine_cells_ws = {}
    if group == 27:
        for c in (0x34, 0x53, 0x62, 0x45, 0x46, 0x26):
            mine_cells_ws[f'${c:02X}'] = f'${u16(0x4CF0 + c * 4):04X}'

    # Read message bar text from $52A3C..$52A69? Let's check text.BUFFER ($52A3C or similar)
    from m3lab import text as text_mod
    msg_lo = text_mod.BUFFER
    msg_bar = data[msg_lo:msg_lo + text_mod.BAR_WIDTH].decode('ascii', errors='replace').rstrip('\x00')

    return {
        'vbl': ram_path.stem,
        'body': u16(0x713C),
        'group': group,
        'cell': f'${u8(0x71F5):02X}',
        'eyeXZ': [u32(0x7146), u32(0x714E)],
        'charge': u8(0x6F16),
        'deadline': u16(0x6F18),
        'fuse': u16(0x6F1A),
        'clockSec': u16(0x6FD0),
        'armed': u16(0x70EA),
        'regionBlast': f'${u16(0x70F0):04X}',
        'armedSlot4': f'${u16(0x70F4):04X}',
        'blastPending': f'${u16(0x6EE4):04X}',
        'dead': u16(0x70F8),
        'flash': f'${u16(0x53020):04X}',
        'soundProg': f'${u32(0x4BF54):06X}',
        'soundPrio': u16(0x7110),
        'mineRemaining': u16(0x6E90),
        'flags32': f'${u32(0x7270):08X}',
        'flag09_pres': bool(u32(0x7270) & (1 << 9)),
        'flag0A_cand': bool(u32(0x7270) & (1 << 10)),
        'flag11_blowup': bool(u32(0x7270) & (1 << 17)),
        'flag16_won': bool(u32(0x7270) & (1 << 22)),
        'flag19_site1': bool(u32(0x7270) & (1 << 25)),
        'encReq': f'${u16(0x6FF48):04X}',
        'encTimer': f'${u16(0x6E86):04X}',
        'encCursor': f'${u32(0x6E88):06X}',
        'encBudget': u8(0x6E8D),
        'pair18Count': u8(0x6E62),
        'actors': actors,
        'shots': shots,
        'damage': damage,
        'mineCellsWs': mine_cells_ws,
        'models': model_slots,
        'exp75Body': u8(0x681C + 75 * 4),
        'exp76Body': u8(0x681C + 76 * 4),
        'exp80Body': u8(0x681C + 80 * 4),
        'msgBar': msg_bar,
    }


def run_detonator_and_site1() -> Path:
    """Arm/disarm/re-arm Timed Detonator, verify move.l model bug, drop at 27:34, walk safe, detonate."""
    x, z = SITE1_XZ
    setup = idle_script_pokes(0) + carry_pokes([145, 75, 76]) + pose_pokes(DION, x, z, 512)
    inputs = [
        (6000, ('key', ENTER)),
        # Step slightly off POSE_SLOT (still within gap < 256 of 27:34 extent)
        (6520, ('stick', 0x01)),
        (6532, ('stick', 0x00)),
        # Open TIMED DETONATOR (head=145), set fuse=10s (two +), charge=4, try arming on non-explosive
        (6580, ('key', OPEN)),
        (6660, ('key', KP_PLUS)),
        (6700, ('key', KP_PLUS)),
        (6740, ('key', KP_4)),
        (6780, ('key', KP_STAR)),     # error msg $0D (head is 145, not explosive)
        # Rotate to EXPLOSIVE 76 (rotate right moves tail to head), arm, disarm, re-arm
        (6830, ('key', ROTATE_R)),
        (6940, ('key', KP_STAR)),     # arm 76 -> $70EA=1, $2EAB8+76*2=$2DAC, +77*2=$0308!
        (7000, ('key', KP_STAR)),     # disarm 76 -> $70EA=0, +76*2=$2D54, +77*2=$2DAC!
        (7060, ('key', KP_STAR)),     # re-arm 76 (~9s left = ~450 VBLs)
        (7120, ('key', DROP)),        # drop 76 at 27:34 -> $70F0=$FF00
        # Walk south (+Z, heading 512) away from blast (> 1,500 units > blastRadius 1,024)
        (7160, ('stick', 0x01)),
        (7420, ('stick', 0x00)),
    ]
    captures = [6560, 6810, 6970, 7030, 7090, 7150, 7450, 7650, 7800, 8000]
    plan = Plan(
        name='detonator-and-site1',
        inputs=sorted(inputs),
        captures=sorted(captures),
        loop_top=True,
        pc_commands=[(6500, LOOP_CALL, setup)],
    )
    return run(plan, RUNS, timeout=1800)


def run_too_close() -> Path:
    """Drop armed EXPLOSIVE 75 (charge 4, fuse 5s) at 27:34 and stay within blastRadius."""
    x, z = SITE1_XZ
    setup = idle_script_pokes(0) + carry_pokes([145, 75]) + pose_pokes(DION, x, z, 512)
    inputs = [
        (6000, ('key', ENTER)),
        (6520, ('stick', 0x01)),
        (6532, ('stick', 0x00)),
        (6580, ('key', OPEN)),
        (6660, ('key', KP_PLUS)),
        (6710, ('key', KP_4)),
        (6760, ('key', ROTATE_R)),
        (6880, ('key', KP_STAR)),
        (6940, ('key', DROP)),
    ]
    # loop_top=False so we still capture after the player enters the death loop ($70F8=1)
    captures = [6910, 6980, 7250, 7350]
    plan = Plan(
        name='too-close',
        inputs=sorted(inputs),
        captures=sorted(captures),
        loop_top=False,
        pc_commands=[(6500, LOOP_CALL, setup)],
    )
    return run(plan, RUNS, timeout=1800)


def run_site2_and_pursuit() -> Path:
    """Destroy mine site #2 (27:53) with site #1 already destroyed -> Bil's hostile pursuit ($2A $EF)."""
    x, z = SITE2_XZ
    # Site 1 (27:34) already destroyed: remaining=5, flag $19 set (1<<25 = 0x02000000)
    setup = (
        idle_script_pokes(1 << 25)
        + carry_pokes([145, 76])
        + damage_pokes([0x34], remaining=5)
        + pose_pokes(DION, x, z, 0)
    )
    inputs = [
        (6000, ('key', ENTER)),
        (6520, ('stick', 0x01)),
        (6532, ('stick', 0x00)),
        (6580, ('key', OPEN)),
        (6660, ('key', KP_PLUS)),
        (6700, ('key', KP_PLUS)),
        (6740, ('key', KP_4)),
        (6790, ('key', ROTATE_R)),
        (6900, ('key', KP_STAR)),
        (6960, ('key', DROP)),
        # Walk north (-Z, heading 0) away from scale=+3,+3 extent (> 1,500 units)
        (7000, ('stick', 0x01)),
        (7260, ('stick', 0x00)),
    ]
    captures = [6560, 6990, 7350, 7550, 7750, 8000, 8300]
    plan = Plan(
        name='site2-and-pursuit',
        inputs=sorted(inputs),
        captures=sorted(captures),
        loop_top=True,
        pc_commands=[(6500, LOOP_CALL, setup)],
    )
    return run(plan, RUNS, timeout=1800)


def run_site6_win(candidate: bool) -> Path:
    """Destroy mine site #6 (27:26) with sites 1..5 destroyed -> Blow it up ending (Script $7A)."""
    x, z = SITE6_XZ
    flags32 = (1 << 25) | ((1 << 10) if candidate else 0)
    setup = (
        idle_script_pokes(flags32)
        + carry_pokes([145, 80])
        + damage_pokes([0x34, 0x53, 0x62, 0x45, 0x46], remaining=1)
        + pose_pokes(DION, x, z, 512)
    )
    inputs = [
        (6000, ('key', ENTER)),
        (6520, ('stick', 0x01)),
        (6532, ('stick', 0x00)),
        (6580, ('key', OPEN)),
        (6660, ('key', KP_PLUS)),
        (6700, ('key', KP_PLUS)),
        (6740, ('key', KP_4)),
        (6790, ('key', ROTATE_R)),
        (6900, ('key', KP_STAR)),
        (6960, ('key', DROP)),
        (7000, ('stick', 0x01)),
        (7260, ('stick', 0x00)),
    ]
    captures = [6560, 6990, 7450, 7650, 7950, 8300, 8700, 9100]
    name = 'site6-win-president' if candidate else 'site6-win-hero'
    plan = Plan(
        name=name,
        inputs=sorted(inputs),
        captures=sorted(captures),
        loop_top=True,
        pc_commands=[(6500, LOOP_CALL, setup)],
    )
    return run(plan, RUNS, timeout=1800)


def dump_run(run_dir: Path) -> None:
    print(f'\n=== {run_dir.name} ({run_dir}) ===')
    for ram_path in sorted(run_dir.glob('v*.ram')):
        s = read_summary(ram_path)
        print(json.dumps(s))


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if mode in ('all', 'site1'):
        dump_run(run_detonator_and_site1())
    if mode in ('all', 'too_close'):
        dump_run(run_too_close())
    if mode in ('all', 'site2'):
        dump_run(run_site2_and_pursuit())
    if mode in ('all', 'win_hero'):
        dump_run(run_site6_win(candidate=False))
    if mode in ('all', 'win_pres'):
        dump_run(run_site6_win(candidate=True))
