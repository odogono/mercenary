#!/usr/bin/env python3
"""Build and score island land/sea sweeps for any Damocles body (#395).

``island-classification-probe.py`` writes a point into the body position and
reads back what the engine selected (``$7894``) and classified (``$78A6``). This
script supplies both ends of that: it generates the point set for a body from
the Damocles Catalogue's ``islands`` collection, and it scores a probe run
against a transcription of the nearest-record search at ``$056490`` and the
classifier at ``$0560F2``--``$0563F2``.

The point set is the one the Eris sweep (#391) used, per record: the core, four
offshore points six cells beyond the extent box on each axis, and a pair three
cells either side of the midpoint of every coastline edge. On a body with more
than one record it adds *contest* points, where the record nearest the position
is not the record whose coastline the position stands inside or near:

- ``steal`` -- a position inside one record's coastline polygon whose nearest
  record is another, so the engine classifies it against the other's coast.
- ``metric`` -- a position where Euclidean, Manhattan and Chebyshev distance
  pick different records. ``$056490``'s metric is undecoded; these points are
  the ones where the published ``$7894`` tells the candidates apart.
- ``bisector`` -- a pair either side of the Euclidean bisector of two records
  whose origins are within 128 cells.

Run from the repository root:

  python3 research/damocles-st/scripts/island-points.py generate \\
      --body body-4 --out research/damocles-st/scenarios/dion-island-points.json

  python3 research/damocles-st/scripts/island-points.py score \\
      --points research/damocles-st/scenarios/dion-island-points.json \\
      --observed observed.json            # the probe's --json output, or its run dir

The transcription reads the catalogue's boxes, vertices and edge words verbatim;
it is the same staged test as ``classifyPosition`` in ``web/src/coast/islands.ts``.
"""
from __future__ import annotations

import argparse
import json
import math
import struct
import sys
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[3]
CATALOGUE = REPO / "payload" / "damocles" / "catalogue.json"
SURFACE = 4096
CLASS_WORD = {"core": 0x0000, "land": 0x0001, "sea": 0xFFFF}
WORD_CLASS = {word: kind for kind, word in CLASS_WORD.items()}
# On a body whose per-body word $794A has a zero high byte -- no sea barrier, as on
# Lachesis and Lucan -- $059694's `and.b $794a, $78a6` clears the answer's high
# byte, so sea reads $00FF once that pass has run (#1211).
WORD_CLASS[0x00FF] = "sea"


def wrap(v: float) -> float:
    return v % SURFACE


def offset(v: float, origin: float) -> float:
    """Signed torus offset of v from origin, in (-2048, 2048]."""
    gap = (v - origin) % SURFACE
    return gap - SURFACE if gap >= SURFACE / 2 else gap


def span(a: float, b: float) -> float:
    gap = (a - b) % SURFACE
    return min(gap, SURFACE - gap)


METRICS = {
    "euclidean": lambda dx, dz: dx * dx + dz * dz,
    "manhattan": lambda dx, dz: dx + dz,
    "chebyshev": lambda dx, dz: max(dx, dz),
}


def nearest(islands: list[dict], x: float, z: float, metric: str = "euclidean") -> dict:
    """The record ``$056490`` keeps: nearest origin, measured from the sub-cell position.

    The #395 Dion sweep settled the reading. From the whole cell, Euclidean distance
    ties at four of its points and the engine still picks one record; from the
    position itself it matches ``$7894`` at all 92, and Manhattan and Chebyshev miss
    at a dozen. A strict ``<`` keeps the first record on an exact tie, which the
    sweep never met.
    """
    cx, cz = wrap(x), wrap(z)
    measure = METRICS[metric]
    best, winner = math.inf, islands[0]
    for island in islands:
        d = measure(span(cx, island["origin"][0]), span(cz, island["origin"][1]))
        if d < best:
            best, winner = d, island
    return winner


def local(island: dict, x: float, z: float) -> tuple[float, float]:
    return offset(x, island["origin"][0]), offset(z, island["origin"][1])


def in_box(box: dict, px: float, pz: float) -> bool:
    return box["x"][0] <= px < box["x"][1] and box["z"][0] <= pz < box["z"][1]


def edges(island: dict) -> list[tuple[list[int], list[int]]]:
    vertices = island["coastline"]["vertices"]
    pairs = []
    for word in island["coastline"]["edges"]:
        a = (((word >> 6) & 0xFC) - 4) // 4
        b = ((word & 0xFF) - 4) // 4
        pairs.append((vertices[a], vertices[b]))
    return pairs


def classify_against(island: dict, x: float, z: float) -> str:
    """``$0560F2`` against one record: extent, core, exclusions, then the edge scan."""
    px, pz = local(island, x, z)
    extent, core, *exclusions = island["boxes"]
    if not in_box(extent, px, pz):
        return "sea"
    if in_box(core, px, pz):
        return "core"
    if any(in_box(box, px, pz) for box in exclusions):
        return "sea"
    for a, b in edges(island):
        if (min(a[0], b[0]) <= px <= max(a[0], b[0])
                and min(a[1], b[1]) <= pz <= max(a[1], b[1])):
            side = (b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0])
            return "land" if side > 0 else "sea"
    return "land"


def inside_polygon(island: dict, x: float, z: float) -> bool:
    px, pz = local(island, x, z)
    vertices = island["coastline"]["vertices"]
    inside = False
    for i, (ax, az) in enumerate(vertices):
        bx, bz = vertices[i - 1]
        if (az > pz) != (bz > pz) and px < ax + (bx - ax) * (pz - az) / (bz - az):
            inside = not inside
    return inside


def predict(islands: list[dict], x: float, z: float) -> dict[str, Any]:
    island = nearest(islands, x, z)
    return {"record": island["sourceAddress"], "island": island["id"],
            "origin": island["origin"], "kind": classify_against(island, x, z),
            "byMetric": {m: nearest(islands, x, z, m)["sourceAddress"] for m in METRICS}}


def slug(island: dict) -> str:
    name = island.get("areaName") or f"record-{island['sourceAddress']:06x}"
    return name.lower().replace(" ", "-")


def point(pid: str, x: float, z: float, kind: str) -> dict[str, Any]:
    return {"id": pid, "x": round(wrap(x), 4), "z": round(wrap(z), 4), "kind": kind}


def record_points(island: dict) -> list[dict[str, Any]]:
    ox, oz = island["origin"]
    name = slug(island)
    extent = island["boxes"][0]
    x0, x1 = ox + extent["x"][0], ox + extent["x"][1]
    z0, z1 = oz + extent["z"][0], oz + extent["z"][1]
    mx, mz = (x0 + x1) // 2 + 0.5, (z0 + z1) // 2 + 0.5
    out = [point(f"{name}-core", ox + 8, oz + 8, "core"),
           point(f"{name}-offshore-w", x0 - 5.5, mz, "offshore"),
           point(f"{name}-offshore-e", x1 + 6.5, mz, "offshore"),
           point(f"{name}-offshore-n", mx, z0 - 5.5, "offshore"),
           point(f"{name}-offshore-s", mx, z1 + 6.5, "offshore")]
    vertices = island["coastline"]["vertices"]
    for i, a in enumerate(vertices):
        b = vertices[(i + 1) % len(vertices)]
        cx, cz = (a[0] + b[0]) / 2 + 0.5, (a[1] + b[1]) / 2 + 0.5
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        nx, nz = -(b[1] - a[1]) / length * 3, (b[0] - a[0]) / length * 3
        one, two = (ox + cx + nx, oz + cz + nz), (ox + cx - nx, oz + cz - nz)
        if not inside_polygon(island, *one):
            one, two = two, one
        out.append(point(f"{name}-edge{i:02d}-in", *one, "edge"))
        out.append(point(f"{name}-edge{i:02d}-out", *two, "edge"))
    return out


def contest_points(islands: list[dict], per_kind: int) -> list[dict[str, Any]]:
    """Positions where the nearest record is not the obvious one.

    The scan covers each record's extent box and eight cells around it, wrapped
    onto the torus, so records far apart or across the seam (Lucan's ring, Eris)
    are scanned where they are rather than through one box spanning them all.
    Records with no coastline have no polygon to steal from and are skipped.
    """
    cells: set[tuple[int, int]] = set()
    for island in islands:
        if not island["coastline"]["vertices"]:
            continue
        extent = island["boxes"][0]
        ox, oz = island["origin"]
        for gx in range(ox + extent["x"][0] - 8, ox + extent["x"][1] + 8):
            for gz in range(oz + extent["z"][0] - 8, oz + extent["z"][1] + 8):
                cells.add((gx % SURFACE, gz % SURFACE))
    steals: dict[tuple[int, int], list] = {}
    metrics: dict[tuple, list] = {}
    for gx, gz in sorted(cells):
        x, z = gx + 0.5, gz + 0.5
        winner = nearest(islands, x, z)
        for owner in islands:
            if (owner is not winner and owner["coastline"]["vertices"]
                    and inside_polygon(owner, x, z)):
                steals.setdefault((owner["sourceAddress"], winner["sourceAddress"]),
                                  []).append((x, z))
        picks = tuple(nearest(islands, x, z, m)["sourceAddress"] for m in METRICS)
        if len(set(picks)) > 1:
            metrics.setdefault(picks, []).append((x, z))

    def spread(cells: list, n: int) -> list:
        if len(cells) <= n:
            return cells
        step = (len(cells) - 1) / (n - 1) if n > 1 else 0
        return [cells[round(i * step)] for i in range(n)]

    by_address = {i["sourceAddress"]: i for i in islands}
    out = []
    for (owner, winner), cells in sorted(steals.items()):
        for k, (x, z) in enumerate(spread(cells, per_kind)):
            out.append(point(f"steal-{slug(by_address[owner])}-by-"
                             f"{slug(by_address[winner])}-{k}", x, z, "steal"))
    for picks, cells in sorted(metrics.items()):
        tag = "-".join(f"{m[0]}{slug(by_address[a]).split('-')[-1]}"
                       for m, a in zip(METRICS, picks))
        for k, (x, z) in enumerate(spread(cells, per_kind)):
            out.append(point(f"metric-{tag}-{k}", x, z, "metric"))
    for i, a in enumerate(islands):
        for b in islands[i + 1:]:
            ax, az = a["origin"]
            dx, dz = offset(b["origin"][0], ax), offset(b["origin"][1], az)
            length = math.hypot(dx, dz)
            # Only neighbours compete: past 128 cells apart no coast lies near the
            # bisector, and every pair on a twelve-record body would swamp the set.
            if length > 128:
                continue
            ux, uz = dx / length, dz / length
            mid = (ax + dx / 2, az + dz / 2)
            name = f"{slug(a)}-{slug(b)}"
            for t in (-12, 0, 12):
                cx, cz = mid[0] - uz * t, mid[1] + ux * t
                out.append(point(f"bisector-{name}-{t:+d}-a", cx - ux * 1.5, cz - uz * 1.5,
                                 "bisector"))
                out.append(point(f"bisector-{name}-{t:+d}-b", cx + ux * 1.5, cz + uz * 1.5,
                                 "bisector"))
    return out


def body_islands(catalogue: Path, body: str) -> list[dict]:
    islands = [i for i in json.loads(catalogue.read_text())["islands"] if i["body"] == body]
    if not islands:
        raise SystemExit(f"no island records for {body}")
    return islands


def generate(args: argparse.Namespace) -> int:
    islands = body_islands(args.catalogue, args.body)
    points = [p for island in islands for p in record_points(island)]
    if len(islands) > 1:
        points += contest_points(islands, args.per_kind)
    for p in points:
        p["expect"] = predict(islands, p["x"], p["z"])
    body = {
        "description": (
            f"Island land/sea classification points for {args.body} (#395), generated by "
            "island-points.py from payload/damocles/catalogue.json. Each point is a body "
            "surface position in Surface Cells; `expect` is the transcription's nearest "
            "record by Euclidean distance and its $0560F2 answer, and `byMetric` the record "
            "each candidate distance would pick."),
        "body": args.body,
        "points": points,
    }
    args.out.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
    kinds: dict[str, int] = {}
    for p in points:
        kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1
    print(f"{len(points)} points -> {args.out}  {kinds}", file=sys.stderr)
    return 0


def run_observations(run: Path) -> list[dict[str, Any]]:
    """Re-read a probe run directory's own captures, for runs whose --json is lost.

    The probe keeps each point's ``$7890`` and ``$7A16`` windows; the last attempt
    at a point overwrites the earlier ones, which is the attempt it accepted.
    """
    rows = []
    for observe in sorted(run.glob("*.observe.bin")):
        pid = observe.name[:-len(".observe.bin")]
        state = run / f"{pid}.state.bin"
        if not state.is_file():
            continue
        obs, st = observe.read_bytes(), state.read_bytes()
        rows.append({
            "id": pid,
            "nearestRecord": struct.unpack_from(">I", obs, 0x7894 - 0x7890)[0],
            "originX": struct.unpack_from(">H", obs, 0x789A - 0x7890)[0],
            "originZ": struct.unpack_from(">H", obs, 0x789E - 0x7890)[0],
            "classification": struct.unpack_from(">H", obs, 0x78A6 - 0x7890)[0],
            "bodyX": struct.unpack_from(">I", st, 0x7A92 - 0x7A16)[0] / 0x10000,
            "bodyZ": struct.unpack_from(">I", st, 0x7A9A - 0x7A16)[0] / 0x10000,
        })
    return rows


def score(args: argparse.Namespace) -> int:
    spec = json.loads(args.points.read_text())
    islands = body_islands(args.catalogue, args.body or spec["body"])
    by_address = {i["sourceAddress"]: i for i in islands}
    observed = {}
    for path in args.observed:
        rows = (run_observations(path) if path.is_dir()
                else json.loads(path.read_text())["observations"])
        for row in rows:
            if "unobserved" not in row:
                observed[row["id"]] = row
    rows, missing = [], []
    for p in spec["points"]:
        row = observed.get(p["id"])
        if row is None:
            missing.append(p["id"])
            continue
        # Predict from the position the engine published, not the one asked for:
        # the probe accepts a point within its tolerance, and the classifier
        # answers for where the player actually is.
        x, z = row["bodyX"], row["bodyZ"]
        want = predict(islands, x, z)
        # $056490 keeps its running best in $7894 while it walks the list, so a
        # capture that stops the main loop mid-walk reads an early record there
        # (#395: 4 of 211 Lachesis points, 1 of 324 Lucan, none reproducible).
        # The origin $789A/$789E is published only once the walk ends, so the
        # record that owns it is the one the engine selected.
        published = [row["originX"], row["originZ"]]
        owner = next((i for i in islands
                      if [c & 0xFFFF for c in i["sourceOrigin"]] == published), None)
        selected = owner["sourceAddress"] if owner else row["nearestRecord"]
        engine_record = by_address.get(selected)
        got = WORD_CLASS.get(row["classification"], f"${row['classification']:04X}")
        rows.append({
            "id": p["id"], "kind": p.get("kind", "edge" if "-edge" in p["id"] else "other"), "x": x, "z": z,
            "engineRecord": engine_record["id"] if engine_record else hex(row["nearestRecord"]),
            "engineOrigin": published,
            "midWalk": selected != row["nearestRecord"],
            "engineKind": got,
            "predictedRecord": want["island"], "predictedKind": want["kind"],
            "recordAgrees": selected == want["record"],
            "kindAgrees": got == want["kind"],
            "metrics": {m: a == selected for m, a in want["byMetric"].items()},
        })
    if args.json:
        print(json.dumps({"rows": rows, "missing": missing}, indent=2))
        return 0
    for r in rows:
        if not (r["recordAgrees"] and r["kindAgrees"]) or args.all:
            print(f"{r['id']:<52} {r['x']:9.2f},{r['z']:8.2f}  engine {r['engineRecord']}"
                  f"/{r['engineKind']}  predicted {r['predictedRecord']}/{r['predictedKind']}")
    groups: dict[str, list] = {}
    for r in rows:
        groups.setdefault(r["kind"], []).append(r)
    print(f"\n{'group':<28}{'pts':>5}{'core':>6}{'land':>6}{'sea':>6}"
          f"{'record ok':>11}{'kind ok':>9}")
    for name, items in sorted(groups.items()):
        count = {k: sum(r["engineKind"] == k for r in items) for k in ("core", "land", "sea")}
        print(f"{name:<28}{len(items):>5}{count['core']:>6}{count['land']:>6}{count['sea']:>6}"
              f"{sum(r['recordAgrees'] for r in items):>11}{sum(r['kindAgrees'] for r in items):>9}")
    for metric in METRICS:
        print(f"{metric:<10} matches the selected record at {sum(r['metrics'][metric] for r in rows)}"
              f" of {len(rows)}")
    walks = [r["id"] for r in rows if r["midWalk"]]
    print(f"$7894 read mid-walk (judged by the published origin): {walks or 'none'}")
    print(f"observed {len(rows)} of {len(spec['points'])}; missing: {missing or 'none'}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--catalogue", type=Path, default=CATALOGUE)
    sub = parser.add_subparsers(dest="command", required=True)
    gen = sub.add_parser("generate")
    gen.add_argument("--body", required=True, help="catalogue body id, e.g. body-4 for DION")
    gen.add_argument("--out", type=Path, required=True)
    gen.add_argument("--per-kind", type=int, default=3,
                     help="contest points kept for each steal pair and metric split")
    sc = sub.add_parser("score")
    sc.add_argument("--points", type=Path, required=True)
    sc.add_argument("--observed", type=Path, nargs="+", required=True,
                    help="the probe's --json output, or a probe run directory")
    sc.add_argument("--body", help="catalogue body id, for a point file that names none")
    sc.add_argument("--all", action="store_true", help="print every row, not only disagreements")
    sc.add_argument("--json", action="store_true")
    args = parser.parse_args()
    return generate(args) if args.command == "generate" else score(args)


if __name__ == "__main__":
    raise SystemExit(main())
