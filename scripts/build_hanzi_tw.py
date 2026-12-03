import argparse
import gzip
import json
import math
import os
import tarfile


def _fmt(v: float) -> str:
    return str(int(round(v)))


def _tx(x: float) -> str:
    return _fmt(float(x) / 2.0)


def _ty(y: float) -> str:
    return _fmt(900.0 - float(y) / 2.0)


def _resample5(pts: list) -> list[tuple[float, float]]:
    if not pts:
        return [(0.0, 0.0)] * 5
    if len(pts) == 1:
        p = (float(pts[0][0]), float(pts[0][1]))
        return [p] * 5
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total = cum[-1]
    if total < 1e-6:
        p = (float(pts[0][0]), float(pts[0][1]))
        return [p] * 5
    out = []
    for t in (0.0, 0.25, 0.5, 0.75, 1.0):
        target = t * total
        for idx in range(len(cum) - 1):
            if cum[idx + 1] >= target or idx == len(cum) - 2:
                seg = cum[idx + 1] - cum[idx]
                u = (target - cum[idx]) / seg if seg > 1e-6 else 0.0
                out.append((
                    pts[idx][0] + u * (pts[idx + 1][0] - pts[idx][0]),
                    pts[idx][1] + u * (pts[idx + 1][1] - pts[idx][1]),
                ))
                break
    return out


def _sdist(p5: list[tuple[float, float]], q5: list[tuple[float, float]]) -> float:
    return sum(math.hypot(a[0] - b[0], a[1] - b[1]) for a, b in zip(p5, q5)) / 5.0


def map_rad_strokes(pack: dict, mmah_tgz: str) -> int:
    """Attach radical stroke indices (radStrokes) via 5-point median matching."""
    mmah = {}
    with tarfile.open(mmah_tgz, "r:gz") as tf:
        for m in tf.getmembers():
            if not m.isfile() or not m.name.endswith(".json"):
                continue
            base = os.path.basename(m.name)[:-5]
            if len(base) == 1 and base in pack:
                mmah[base] = json.load(tf.extractfile(m))

    matched = 0
    for ch, obj in pack.items():
        m = mmah.get(ch)
        if not m or m.get("radStrokes") is None:
            continue
        m_meds = m.get("medians") or []
        rad_set = {i for i in m["radStrokes"] if 0 <= i < len(m_meds)}
        if not rad_set:
            continue
        moe_meds = obj["medians"]
        if len(rad_set) == len(m_meds):
            obj["radStrokes"] = list(range(len(moe_meds)))
            matched += 1
            continue
        non_set = [i for i in range(len(m_meds)) if i not in rad_set]
        m_sig = [_resample5(pt) for pt in m_meds]
        moe_sig = [_resample5(pt) for pt in moe_meds]
        if len(moe_meds) == len(m_meds):
            pairs = sorted((_sdist(ms, qs), i, j) for i, ms in enumerate(moe_sig) for j, qs in enumerate(m_sig))
            used_i, used_j, rad_out = set(), set(), []
            for _, i, j in pairs:
                if i in used_i or j in used_j:
                    continue
                used_i.add(i)
                used_j.add(j)
                if j in rad_set:
                    rad_out.append(i)
            obj["radStrokes"] = sorted(rad_out)
        else:
            rad_sigs = [m_sig[j] for j in rad_set]
            non_sigs = [m_sig[j] for j in non_set]
            obj["radStrokes"] = [
                i for i, ms in enumerate(moe_sig)
                if min(_sdist(ms, rs) for rs in rad_sigs) < min(_sdist(ms, ns) for ns in non_sigs)
            ]
        matched += 1
    return matched


def convert_char(arr: list) -> dict | None:
    """Convert a zh-stroke-data MOE outline/track array into HanziWriter 1024x1024 JSON."""
    strokes = []
    medians = []
    for st in arr:
        parts = []
        for cmd in st.get("outline", []):
            t = cmd.get("type")
            if t == "M":
                parts.append(f"M {_tx(cmd['x'])} {_ty(cmd['y'])}")
            elif t == "L":
                parts.append(f"L {_tx(cmd['x'])} {_ty(cmd['y'])}")
            elif t == "Q":
                b, e = cmd["begin"], cmd["end"]
                parts.append(f"Q {_tx(b['x'])} {_ty(b['y'])} {_tx(e['x'])} {_ty(e['y'])}")
            elif t == "C":
                b, m, e = cmd["begin"], cmd["mid"], cmd["end"]
                parts.append(f"C {_tx(b['x'])} {_ty(b['y'])} {_tx(m['x'])} {_ty(m['y'])} {_tx(e['x'])} {_ty(e['y'])}")
        if parts:
            parts.append("Z")
            strokes.append(" ".join(parts))
            tr = [[int(round(float(pt["x"]) / 2.0)), int(round(900.0 - float(pt["y"]) / 2.0))] for pt in st.get("track", [])]
            medians.append(tr)
    if not strokes or len(strokes) != len(medians):
        return None
    return {"strokes": strokes, "medians": medians}


def build_pack(input_dirs: list[str], out_gz: str, mmah_tgz: str | None = None) -> int:
    pack = {}
    for folder in input_dirs:
        if not os.path.isdir(folder):
            continue
        for fname in sorted(os.listdir(folder)):
            if not fname.endswith(".json"):
                continue
            hx = os.path.splitext(fname)[0].lower()
            try:
                ch = chr(int(hx, 16))
            except Exception:
                continue
            if len(ch) != 1:
                continue
            with open(os.path.join(folder, fname), "r", encoding="utf-8") as f:
                conv = convert_char(json.load(f))
            if conv:
                pack[ch] = conv
    rad_cnt = map_rad_strokes(pack, mmah_tgz) if mmah_tgz else 0
    raw = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with gzip.open(out_gz, "wb", compresslevel=9) as gz:
        gz.write(raw)
    print(f"Built {out_gz}: {len(pack)} chars (radStrokes={rad_cnt}, {len(raw)/1024/1024:.2f} MB -> {os.path.getsize(out_gz)/1024/1024:.2f} MB gz)")
    return len(pack)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("out_gz")
    p.add_argument("input_dirs", nargs="+")
    p.add_argument("--mmah-tgz", default=None, help="Optional hanzi-writer-data .tgz to attach radStrokes")
    args = p.parse_args()
    build_pack(args.input_dirs, args.out_gz, args.mmah_tgz)
