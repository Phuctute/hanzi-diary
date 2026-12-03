import glob
import gzip
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SEMVER_RE = re.compile(r"(?<![\d.])[23]\.\d+\.\d+(?![\d.])")


def replace_ver(rel_path: str, new_ver: str) -> None:
    p = ROOT / rel_path
    if not p.exists():
        return
    raw = p.read_bytes().replace(b"\r\n", b"\n").decode("utf-8")
    updated = SEMVER_RE.sub(new_ver, raw)
    if "HanziDiary.cs" in rel_path:
        updated = re.sub(r'Assembly(File)?Version\("[23]\.\d+\.\d+\.\d+"\)', f'Assembly\\1Version("{new_ver}.0")', updated)
    p.write_bytes(updated.encode("utf-8"))
    print(f"Updated {rel_path} -> {new_ver}")


def main() -> None:
    if len(sys.argv) != 2 or not re.fullmatch(r"\d+\.\d+\.\d+", sys.argv[1]):
        print("Usage: python scripts/bump_version.py <X.Y.Z>")
        sys.exit(1)

    new_ver = sys.argv[1]

    for rel in [
        "templates/index.html",
        "sw.js",
        "static/js/offline-store.js",
        "static/manifest.json",
        "manifest.json",
        "app.py",
        "desktop_app/HanziDiary.cs",
    ]:
        replace_ver(rel, new_ver)

    shutil.copy2(ROOT / "sw.js", ROOT / "static/sw.js")
    print("Synced static/sw.js == sw.js")

    for jp in sorted(glob.glob(str(ROOT / "data" / "offline_*.json"))):
        with open(jp, "r", encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and "version" in d:
            d["version"] = new_ver
            raw = json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            pathlib.Path(jp).write_bytes(raw)
            with gzip.open(jp + ".gz", "wb", compresslevel=6) as gz:
                gz.write(raw)
            print(f"Updated {pathlib.Path(jp).name} (.gz) -> {new_ver}")

    subprocess.run([sys.executable, str(ROOT / "desktop_app" / "build_exe.py")], check=True)
    print(f"All components bumped to {new_ver}.")


if __name__ == "__main__":
    main()
