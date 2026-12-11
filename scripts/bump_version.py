import glob
import gzip
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent

# Targeted patterns avoid corrupting third-party 2.x/3.x library strings and support 4.0.0+.
TARGETED_PATTERNS = [
    (re.compile(r"(?<!cn_vi\.json)([?&']v=)\d+\.\d+\.\d+"), lambda v: rf"\g<1>{v}"),
    (re.compile(r"((?:CURRENT_APP_VER|CURRENT_VERSION)\s*=\s*['\"])\d+\.\d+\.\d+(['\"])"), lambda v: rf"\g<1>{v}\g<2>"),
    (re.compile(r"(hanzi-(?:pwa|api|audio)-v)\d+\.\d+\.\d+"), lambda v: rf"\g<1>{v}"),
    (re.compile(r'(id="app-version-badge"[^>]*>v)\d+\.\d+\.\d+'), lambda v: rf"\g<1>{v}"),
    (re.compile(r"(Cập nhật phiên bản ứng dụng lên v)\d+\.\d+\.\d+"), lambda v: rf"\g<1>{v}"),
    (re.compile(r"(Offline Data Engine \(v)\d+\.\d+\.\d+(\))"), lambda v: rf"\g<1>{v}\g<2>"),
    (re.compile(r'("version":\s*")\d+\.\d+\.\d+(")'), lambda v: rf"\g<1>{v}\g<2>"),
    (re.compile(r'(RuntimeVersion\s*=\s*")\d+\.\d+\.\d+(")'), lambda v: rf"\g<1>{v}\g<2>"),
    (re.compile(r"(HanziDiaryDesktop/)\d+\.\d+\.\d+"), lambda v: rf"\g<1>{v}"),
    (re.compile(r'(Assembly(?:File)?Version\(")\d+\.\d+\.\d+\.\d+("\))'), lambda v: rf"\g<1>{v}.0\g<2>"),
]


def bump_text(raw: str, new_ver: str) -> str:
    """Apply targeted version replacements without touching third-party library versions."""
    updated = raw
    for pattern, repl_fn in TARGETED_PATTERNS:
        updated = pattern.sub(repl_fn(new_ver), updated)
    return updated


def replace_ver(rel_path: str, new_ver: str) -> None:
    p = ROOT / rel_path
    if not p.exists():
        return
    raw = p.read_bytes().replace(b"\r\n", b"\n").decode("utf-8")
    updated = bump_text(raw, new_ver)
    p.write_bytes(updated.encode("utf-8"))
    print(f"Updated {rel_path} -> {new_ver}")


DATA_VERSION_RE = re.compile(r"(DATA_VERSION\s*=\s*['\"])\d+\.\d+\.\d+(['\"])")


def main() -> None:
    args = sys.argv[1:]
    bump_data = "--bump-data" in args
    pos = [a for a in args if a != "--bump-data"]
    if len(pos) != 1 or not re.fullmatch(r"\d+\.\d+\.\d+", pos[0]):
        print("Usage: python scripts/bump_version.py <X.Y.Z> [--bump-data]")
        sys.exit(1)

    new_ver = pos[0]

    for rel in [
        "templates/index.html",
        "static/js/app-core.js",
        "sw.js",
        "static/js/offline-store.js",
        "static/manifest.json",
        "manifest.json",
        "app.py",
        "desktop_app/HanziDiary.cs",
    ]:
        replace_ver(rel, new_ver)

    shutil.copy2(ROOT / "templates/index.html", ROOT / "index.html")
    print("Synced index.html == templates/index.html")
    shutil.copy2(ROOT / "sw.js", ROOT / "static/sw.js")
    print("Synced static/sw.js == sw.js")
    shutil.copy2(ROOT / "static/manifest.json", ROOT / "manifest.json")
    print("Synced manifest.json == static/manifest.json")

    if bump_data:
        os_path = ROOT / "static/js/offline-store.js"
        raw_os = os_path.read_bytes().replace(b"\r\n", b"\n").decode("utf-8")
        os_path.write_bytes(DATA_VERSION_RE.sub(rf"\g<1>{new_ver}\g<2>", raw_os).encode("utf-8"))
        print(f"Updated DATA_VERSION in static/js/offline-store.js -> {new_ver}")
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
    else:
        print("Skipped data/offline_*.json(.gz) (pass --bump-data when lesson/dict data changes).")

    subprocess.run([sys.executable, str(ROOT / "desktop_app" / "build_exe.py")], check=True)
    print(f"All components bumped to {new_ver}.")


if __name__ == "__main__":
    main()
