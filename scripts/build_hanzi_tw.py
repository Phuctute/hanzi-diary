import gzip
import json
import os
import sys


def _fmt(v: float) -> str:
    return str(int(round(v)))


def _tx(x: float) -> str:
    return _fmt(float(x) / 2.0)


def _ty(y: float) -> str:
    return _fmt(900.0 - float(y) / 2.0)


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


def build_pack(input_dirs: list[str], out_gz: str) -> int:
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
    raw = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with gzip.open(out_gz, "wb", compresslevel=9) as gz:
        gz.write(raw)
    print(f"Built {out_gz}: {len(pack)} chars ({len(raw)/1024/1024:.2f} MB raw -> {os.path.getsize(out_gz)/1024/1024:.2f} MB gz)")
    return len(pack)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python scripts/build_hanzi_tw.py <out.json.gz> <input_dir> [<input_dir2> ...]")
        sys.exit(1)
    build_pack(sys.argv[2:], sys.argv[1])
